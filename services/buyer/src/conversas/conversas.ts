import { DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import type { Resposta } from '../agente/tarefa.js';

/**
 * Minhas conversas (M8): as conversas de cada pessoa, guardadas na conta até ela apagar. Cada
 * conversa tem um item com o título e as datas e um item por fala, para nenhum item chegar perto
 * do limite de 400 KB do DynamoDB. A posição da pessoa nunca é gravada (RNF-06).
 */
export interface Conversa {
  id: string;
  /** A primeira mensagem da pessoa, cortada: o título sai do texto dela, sem IA. */
  titulo: string;
  criadaEm: string;
  atualizadaEm: string;
}

/** A resposta como fica guardada na conversa: sem os dados para os próximos pedidos. */
export type RespostaGuardada = Omit<Resposta, 'compradas'>;

export type FalaGravada =
  | { papel: 'pessoa'; tarefaId: string; texto: string; mensagem: string; em: string }
  | { papel: 'agente'; tarefaId: string; resposta: RespostaGuardada; em: string };

export interface ConversaComFalas {
  conversa: Conversa;
  /** Em ordem, da mais antiga para a mais nova. */
  falas: FalaGravada[];
}

export interface RepositorioDeConversas {
  /** As conversas da pessoa, da atualizada mais recentemente para a mais antiga. */
  listar(dono: string): Promise<Conversa[]>;
  /** A conversa e as falas, ou nada se ela não é da pessoa ou não existe. */
  ler(dono: string, conversaId: string): Promise<ConversaComFalas | undefined>;
  /** Cria a conversa. Se a pessoa chegou ao limite, a conversa mais antiga sai antes. */
  criar(dono: string, conversa: Conversa): Promise<void>;
  /** Grava uma fala e atualiza a data da conversa. Devolve `false` se a conversa não existe mais. */
  acrescentar(dono: string, conversaId: string, fala: FalaGravada): Promise<boolean>;
  /** Apaga a conversa e as falas. Devolve se ela existia. */
  apagar(dono: string, conversaId: string): Promise<boolean>;
}

/** Quantas conversas cada pessoa guarda: ao passar disso, a mais antiga sai. */
export const LIMITE_DE_CONVERSAS = 100;
/** O tamanho do título, tirado da primeira mensagem. */
export const TAMANHO_DO_TITULO = 60;

/** O título da conversa: a primeira mensagem, numa linha só e cortada. */
export function tituloDe(texto: string): string {
  const linha = texto.replace(/\s+/g, ' ').trim();
  if (linha.length <= TAMANHO_DO_TITULO) return linha;
  return `${linha.slice(0, TAMANHO_DO_TITULO - 1).trimEnd()}…`;
}

/**
 * A resposta pronta para guardar na conversa. Sai o que é só para os próximos pedidos
 * (`compradas`, que fica na tarefa) e a posição do Clima da região, que é a da pessoa, em 2
 * casas (RNF-06): a tela não usa essa posição.
 */
export function respostaParaGuardar(resposta: Resposta): RespostaGuardada {
  const guardada: Partial<Resposta> = { ...resposta };
  delete guardada.compradas;
  if (resposta.climaDaRegiao !== undefined) {
    guardada.climaDaRegiao = semPosicao(resposta.climaDaRegiao);
  }
  return guardada as RespostaGuardada;
}

function semPosicao(clima: unknown): unknown {
  if (typeof clima !== 'object' || clima === null) return clima;
  const copia = { ...(clima as Record<string, unknown>) };
  delete copia.posicao;
  if (typeof copia.dados === 'object' && copia.dados !== null) {
    const dados = { ...(copia.dados as Record<string, unknown>) };
    delete dados.posicao;
    copia.dados = dados;
  }
  return copia;
}

const maisRecentePrimeiro = (a: Conversa, b: Conversa) =>
  b.atualizadaEm.localeCompare(a.atualizadaEm);

/** A chave começa pela pessoa: uma consulta nunca alcança a conversa de outra. */
const chaveDaConversa = (dono: string, conversaId: string) => ({
  pk: `usuario#${dono}`,
  sk: `conversa#${conversaId}`,
});
const pkDasFalas = (dono: string, conversaId: string) => `usuario#${dono}#conversa#${conversaId}`;
/** Ordena pelas datas; na mesma tarefa, a fala da pessoa vem antes da resposta. */
const skDaFala = (fala: FalaGravada) =>
  `fala#${fala.em}#${fala.tarefaId}#${fala.papel === 'pessoa' ? '1' : '2'}`;

function paraConversa(item: Record<string, unknown>): Conversa {
  const conversa = item as unknown as Conversa;
  return {
    id: conversa.id,
    titulo: conversa.titulo,
    criadaEm: conversa.criadaEm,
    atualizadaEm: conversa.atualizadaEm,
  };
}

function paraFala(item: Record<string, unknown>): FalaGravada {
  const fala = item as unknown as FalaGravada;
  return fala.papel === 'pessoa'
    ? {
        papel: 'pessoa',
        tarefaId: fala.tarefaId,
        texto: fala.texto,
        mensagem: fala.mensagem,
        em: fala.em,
      }
    : { papel: 'agente', tarefaId: fala.tarefaId, resposta: fala.resposta, em: fala.em };
}

const LOTE = 25;
const TENTATIVAS_DO_LOTE = 5;

export class ConversasDynamo implements RepositorioDeConversas {
  private readonly documentos: DynamoDBDocumentClient;

  constructor(
    private readonly tabela: string,
    cliente = new DynamoDBClient({}),
    private readonly limite = LIMITE_DE_CONVERSAS,
  ) {
    this.documentos = DynamoDBDocumentClient.from(cliente, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async listar(dono: string): Promise<Conversa[]> {
    const itens = await this.consultarTudo({
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :conversa)',
      ExpressionAttributeValues: { ':pk': `usuario#${dono}`, ':conversa': 'conversa#' },
    });
    return itens.map(paraConversa).sort(maisRecentePrimeiro);
  }

  async ler(dono: string, conversaId: string): Promise<ConversaComFalas | undefined> {
    const { Item } = await this.documentos.send(
      new GetCommand({
        TableName: this.tabela,
        Key: chaveDaConversa(dono, conversaId),
        ConsistentRead: true,
      }),
    );
    if (!Item) return undefined;
    const falas = await this.consultarTudo({
      KeyConditionExpression: 'pk = :pk',
      ExpressionAttributeValues: { ':pk': pkDasFalas(dono, conversaId) },
      ConsistentRead: true,
    });
    return { conversa: paraConversa(Item), falas: falas.map(paraFala) };
  }

  async criar(dono: string, conversa: Conversa): Promise<void> {
    const atuais = await this.listar(dono);
    // As mais antigas saem antes, para a nova caber no limite.
    for (const antiga of atuais.slice(Math.max(0, this.limite - 1))) {
      await this.apagar(dono, antiga.id);
    }
    await this.documentos.send(
      new PutCommand({
        TableName: this.tabela,
        Item: { ...chaveDaConversa(dono, conversa.id), ...conversa },
        ConditionExpression: 'attribute_not_exists(pk)',
      }),
    );
  }

  async acrescentar(dono: string, conversaId: string, fala: FalaGravada): Promise<boolean> {
    try {
      await this.documentos.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tabela,
                Key: chaveDaConversa(dono, conversaId),
                UpdateExpression: 'SET atualizadaEm = :em',
                // Uma conversa apagada não ganha falas de uma tarefa que ainda estava rodando.
                ConditionExpression: 'attribute_exists(pk)',
                ExpressionAttributeValues: { ':em': fala.em },
              },
            },
            {
              Put: {
                TableName: this.tabela,
                Item: { pk: pkDasFalas(dono, conversaId), sk: skDaFala(fala), ...fala },
              },
            },
          ],
        }),
      );
      return true;
    } catch (erro) {
      const motivo = erro instanceof TransactionCanceledException && erro.CancellationReasons?.[0];
      if (motivo && motivo.Code === 'ConditionalCheckFailed') return false;
      throw erro;
    }
  }

  async apagar(dono: string, conversaId: string): Promise<boolean> {
    const { Attributes } = await this.documentos.send(
      new DeleteCommand({
        TableName: this.tabela,
        Key: chaveDaConversa(dono, conversaId),
        ReturnValues: 'ALL_OLD',
      }),
    );
    if (Attributes === undefined) return false;
    const falas = await this.consultarTudo({
      KeyConditionExpression: 'pk = :pk',
      ExpressionAttributeValues: { ':pk': pkDasFalas(dono, conversaId) },
      ProjectionExpression: 'pk, sk',
    });
    for (let inicio = 0; inicio < falas.length; inicio += LOTE) {
      await this.apagarLote(falas.slice(inicio, inicio + LOTE).map(({ pk, sk }) => ({ pk, sk })));
    }
    return true;
  }

  /** Apaga até 25 itens, repetindo os que o DynamoDB devolver sem processar. */
  private async apagarLote(chaves: Record<string, unknown>[]): Promise<void> {
    let pedidos: { DeleteRequest: { Key: Record<string, unknown> } }[] = chaves.map((Key) => ({
      DeleteRequest: { Key },
    }));
    for (let tentativa = 0; pedidos.length > 0; tentativa++) {
      if (tentativa >= TENTATIVAS_DO_LOTE) throw new Error('Não consegui apagar as falas.');
      const { UnprocessedItems } = await this.documentos.send(
        new BatchWriteCommand({ RequestItems: { [this.tabela]: pedidos } }),
      );
      pedidos = (UnprocessedItems?.[this.tabela] ?? []) as typeof pedidos;
    }
  }

  private async consultarTudo(
    consulta: Omit<ConstructorParameters<typeof QueryCommand>[0], 'TableName'>,
  ): Promise<Record<string, unknown>[]> {
    const itens: Record<string, unknown>[] = [];
    let inicio: Record<string, unknown> | undefined;
    do {
      const { Items, LastEvaluatedKey } = await this.documentos.send(
        new QueryCommand({
          TableName: this.tabela,
          ...consulta,
          ...(inicio && { ExclusiveStartKey: inicio }),
        }),
      );
      itens.push(...(Items ?? []));
      inicio = LastEvaluatedKey;
    } while (inicio);
    return itens;
  }
}

/** Para testes e para o servidor local: as mesmas regras, na memória. */
export class ConversasEmMemoria implements RepositorioDeConversas {
  readonly conversas = new Map<string, Conversa>();
  readonly falas = new Map<string, FalaGravada[]>();

  constructor(private readonly limite = LIMITE_DE_CONVERSAS) {}

  private chave(dono: string, conversaId: string) {
    return `${dono}|${conversaId}`;
  }

  listar(dono: string): Promise<Conversa[]> {
    const prefixo = `${dono}|`;
    return Promise.resolve(
      [...this.conversas.entries()]
        .filter(([k]) => k.startsWith(prefixo))
        .map(([, c]) => structuredClone(c))
        .sort(maisRecentePrimeiro),
    );
  }

  ler(dono: string, conversaId: string): Promise<ConversaComFalas | undefined> {
    const chave = this.chave(dono, conversaId);
    const conversa = this.conversas.get(chave);
    if (!conversa) return Promise.resolve(undefined);
    const falas = [...(this.falas.get(chave) ?? [])].sort((a, b) =>
      skDaFala(a).localeCompare(skDaFala(b)),
    );
    return Promise.resolve(structuredClone({ conversa, falas }));
  }

  async criar(dono: string, conversa: Conversa): Promise<void> {
    const atuais = await this.listar(dono);
    for (const antiga of atuais.slice(Math.max(0, this.limite - 1))) {
      await this.apagar(dono, antiga.id);
    }
    const chave = this.chave(dono, conversa.id);
    if (this.conversas.has(chave)) throw new Error(`A conversa ${conversa.id} já existe.`);
    this.conversas.set(chave, structuredClone(conversa));
  }

  acrescentar(dono: string, conversaId: string, fala: FalaGravada): Promise<boolean> {
    const chave = this.chave(dono, conversaId);
    const conversa = this.conversas.get(chave);
    if (!conversa) return Promise.resolve(false);
    this.conversas.set(chave, { ...conversa, atualizadaEm: fala.em });
    this.falas.set(chave, [...(this.falas.get(chave) ?? []), structuredClone(fala)]);
    return Promise.resolve(true);
  }

  apagar(dono: string, conversaId: string): Promise<boolean> {
    const chave = this.chave(dono, conversaId);
    this.falas.delete(chave);
    return Promise.resolve(this.conversas.delete(chave));
  }
}
