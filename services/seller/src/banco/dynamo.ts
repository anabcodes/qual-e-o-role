import {
  BatchWriteCommand,
  type DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import type { Atracao, Cidade, Fonte, Ponto, Repositorio } from './repositorio.js';

interface Item<T> {
  sk: string;
  dado: T;
}

/**
 * Banco na tabela "Catalogo" (uma tabela, chaves pk/sk):
 *   CIDADES / <id>                  cidade
 *   CIDADE#<id> / ATRACAO#<código>  atração, para listar por cidade
 *   ATRACAO#<código> / META         atração, para achar pelo código
 *   CIDADE#<id> / PONTO#<id>        ponto do OSM
 *   CACHE#<chave> / META            valor com prazo
 *   COTA#<chave> / META             contador de uso (ex.: TomTom por dia)
 *   CARGA#<fonte> / META            data da última carga
 */
export class RepositorioDynamo implements Repositorio {
  constructor(
    private readonly db: DynamoDBDocumentClient,
    private readonly tabela: string,
  ) {}

  private async obter<T>(pk: string, sk: string): Promise<T | null> {
    const { Item } = await this.db.send(
      new GetCommand({ TableName: this.tabela, Key: { pk, sk } }),
    );
    return (Item?.dado as T | undefined) ?? null;
  }

  private async gravar(pk: string, sk: string, dado: unknown, extra: object = {}): Promise<void> {
    await this.db.send(
      new PutCommand({ TableName: this.tabela, Item: { pk, sk, dado, ...extra } }),
    );
  }

  private async consultar<T>(pk: string, prefixo: string): Promise<Item<T>[]> {
    const itens: Item<T>[] = [];
    let inicio: Record<string, unknown> | undefined;
    do {
      const pagina = await this.db.send(
        new QueryCommand({
          TableName: this.tabela,
          KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefixo)',
          ExpressionAttributeValues: { ':pk': pk, ':prefixo': prefixo },
          ExclusiveStartKey: inicio,
        }),
      );
      itens.push(...((pagina.Items ?? []) as Item<T>[]));
      inicio = pagina.LastEvaluatedKey;
    } while (inicio);
    return itens;
  }

  private async escreverEmLote(
    pedidos: ({ Put: Record<string, unknown> } | { Delete: { pk: string; sk: string } })[],
  ): Promise<void> {
    for (let i = 0; i < pedidos.length; i += 25) {
      const lote = pedidos
        .slice(i, i + 25)
        .map((p) =>
          'Put' in p ? { PutRequest: { Item: p.Put } } : { DeleteRequest: { Key: p.Delete } },
        );
      let pendentes: typeof lote | undefined = lote;
      for (let tentativa = 0; pendentes?.length && tentativa < 5; tentativa++) {
        const r = await this.db.send(
          new BatchWriteCommand({ RequestItems: { [this.tabela]: pendentes } }),
        );
        pendentes = r.UnprocessedItems?.[this.tabela] as typeof lote | undefined;
      }
    }
  }

  async listarCidades(): Promise<Cidade[]> {
    return (await this.consultar<Cidade>('CIDADES', '')).map((i) => i.dado);
  }
  obterCidade(id: string): Promise<Cidade | null> {
    return this.obter('CIDADES', id);
  }
  salvarCidade(cidade: Cidade): Promise<void> {
    return this.gravar('CIDADES', cidade.id, cidade);
  }
  async removerCidade(id: string): Promise<void> {
    const filhos = await this.consultar<Atracao>(`CIDADE#${id}`, '');
    await this.escreverEmLote([
      { Delete: { pk: 'CIDADES', sk: id } },
      ...filhos.map((f) => ({ Delete: { pk: `CIDADE#${id}`, sk: f.sk } })),
      ...filhos
        .filter((f) => f.sk.startsWith('ATRACAO#'))
        .map((f) => ({ Delete: { pk: f.sk, sk: 'META' } })),
    ]);
  }

  async listarAtracoes(cidadeId: string): Promise<Atracao[]> {
    return (await this.consultar<Atracao>(`CIDADE#${cidadeId}`, 'ATRACAO#')).map((i) => i.dado);
  }
  obterAtracao(codigo: string): Promise<Atracao | null> {
    return this.obter(`ATRACAO#${codigo}`, 'META');
  }
  async salvarAtracao(atracao: Atracao): Promise<void> {
    await this.escreverEmLote([
      { Put: { pk: `ATRACAO#${atracao.codigo}`, sk: 'META', dado: atracao } },
      { Put: { pk: `CIDADE#${atracao.cidadeId}`, sk: `ATRACAO#${atracao.codigo}`, dado: atracao } },
    ]);
  }

  async listarPontos(cidadeId: string): Promise<Ponto[]> {
    return (await this.consultar<Ponto>(`CIDADE#${cidadeId}`, 'PONTO#')).map((i) => i.dado);
  }
  obterPonto(id: string): Promise<Ponto | null> {
    const cidadeId = id.split(':')[1] ?? '';
    return this.obter(`CIDADE#${cidadeId}`, `PONTO#${id}`);
  }
  async substituirPontos(cidadeId: string, pontos: Ponto[]): Promise<void> {
    const antigos = await this.consultar<Ponto>(`CIDADE#${cidadeId}`, 'PONTO#');
    const novos = new Set(pontos.map((p) => `PONTO#${p.id}`));
    await this.escreverEmLote([
      ...antigos
        .filter((a) => !novos.has(a.sk))
        .map((a) => ({ Delete: { pk: `CIDADE#${cidadeId}`, sk: a.sk } })),
      ...pontos.map((p) => ({ Put: { pk: `CIDADE#${cidadeId}`, sk: `PONTO#${p.id}`, dado: p } })),
    ]);
  }

  async lerCache(chave: string, agora: Date): Promise<unknown> {
    const { Item } = await this.db.send(
      new GetCommand({ TableName: this.tabela, Key: { pk: `CACHE#${chave}`, sk: 'META' } }),
    );
    if (!Item || typeof Item.expiraEm !== 'string' || new Date(Item.expiraEm) <= agora) {
      return undefined;
    }
    return Item.dado;
  }
  gravarCache(chave: string, valor: unknown, expiraEm: Date): Promise<void> {
    return this.gravar(`CACHE#${chave}`, 'META', valor, { expiraEm: expiraEm.toISOString() });
  }

  async consumirCota(chave: string, limite: number): Promise<boolean> {
    try {
      await this.db.send(
        new UpdateCommand({
          TableName: this.tabela,
          Key: { pk: `COTA#${chave}`, sk: 'META' },
          UpdateExpression: 'ADD contador :um',
          ConditionExpression: 'attribute_not_exists(contador) OR contador < :limite',
          ExpressionAttributeValues: { ':um': 1, ':limite': limite },
        }),
      );
      return true;
    } catch (erro) {
      if (erro instanceof ConditionalCheckFailedException) return false;
      throw erro;
    }
  }

  registrarCarga(fonte: Fonte, quando: string): Promise<void> {
    return this.gravar(`CARGA#${fonte}`, 'META', quando);
  }
  ultimaCarga(fonte: Fonte): Promise<string | null> {
    return this.obter(`CARGA#${fonte}`, 'META');
  }
}
