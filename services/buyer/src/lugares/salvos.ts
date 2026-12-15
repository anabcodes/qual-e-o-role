import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';

/**
 * Meus lugares (M6): os lugares que a pessoa salvou, na conta dela. Os dados vêm do arquivo da
 * cidade no momento de salvar (nunca do navegador); a pessoa só escolhe o id.
 */
/**
 * Quero ir ou Já fui (M10). Ao salvar, o lugar fica em "Quero ir"; os lugares salvos antes do
 * M10, sem o campo, também contam como "Quero ir".
 */
export const ESTADOS_DO_LUGAR = ['quero_ir', 'ja_fui'] as const;
export type EstadoDoLugar = (typeof ESTADOS_DO_LUGAR)[number];

export interface LugarSalvo {
  id: string;
  nome: string;
  /** Nome do tipo para a tela ("Museu"). */
  tipo: string;
  lat: number;
  lon: number;
  endereco?: string;
  estado: EstadoDoLugar;
  salvoEm: string;
}

/** Quantos lugares cada pessoa pode guardar. */
export const LIMITE_DE_LUGARES = 200;

export type ResultadoDeSalvar = 'salvo' | 'cheio';

export interface RepositorioDeLugaresSalvos {
  /** Os lugares da pessoa, do mais novo para o mais antigo. */
  listar(dono: string): Promise<LugarSalvo[]>;
  /** Salva (ou atualiza, como na troca de Quero ir para Já fui) um lugar. Um lugar novo além do limite não entra. */
  salvar(dono: string, lugar: LugarSalvo): Promise<ResultadoDeSalvar>;
  /** Apaga um lugar da própria pessoa. Devolve se ele existia. */
  remover(dono: string, lugarId: string): Promise<boolean>;
}

/** A chave começa pela pessoa: uma consulta nunca alcança os lugares de outra. */
const chave = (dono: string, lugarId: string) => ({
  pk: `usuario#${dono}`,
  sk: `lugar#${lugarId}`,
});

const maisNovoPrimeiro = (a: LugarSalvo, b: LugarSalvo) => b.salvoEm.localeCompare(a.salvoEm);

function paraLugar(item: Record<string, unknown>): LugarSalvo {
  const lugar = item as unknown as LugarSalvo;
  return {
    id: lugar.id,
    nome: lugar.nome,
    tipo: lugar.tipo,
    lat: lugar.lat,
    lon: lugar.lon,
    ...(lugar.endereco !== undefined && { endereco: lugar.endereco }),
    estado: lugar.estado === 'ja_fui' ? 'ja_fui' : 'quero_ir',
    salvoEm: lugar.salvoEm,
  };
}

export class LugaresSalvosDynamo implements RepositorioDeLugaresSalvos {
  private readonly documentos: DynamoDBDocumentClient;

  constructor(
    private readonly tabela: string,
    cliente = new DynamoDBClient({}),
    private readonly limite = LIMITE_DE_LUGARES,
  ) {
    this.documentos = DynamoDBDocumentClient.from(cliente, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async listar(dono: string): Promise<LugarSalvo[]> {
    const lugares: LugarSalvo[] = [];
    let inicio: Record<string, unknown> | undefined;
    do {
      const { Items, LastEvaluatedKey } = await this.documentos.send(
        new QueryCommand({
          TableName: this.tabela,
          KeyConditionExpression: 'pk = :pk AND begins_with(sk, :lugar)',
          ExpressionAttributeValues: { ':pk': `usuario#${dono}`, ':lugar': 'lugar#' },
          ...(inicio && { ExclusiveStartKey: inicio }),
        }),
      );
      lugares.push(...(Items ?? []).map(paraLugar));
      inicio = LastEvaluatedKey;
    } while (inicio);
    return lugares.sort(maisNovoPrimeiro);
  }

  async salvar(dono: string, lugar: LugarSalvo): Promise<ResultadoDeSalvar> {
    const atuais = await this.listar(dono);
    const novo = !atuais.some((l) => l.id === lugar.id);
    // O limite é conferido na leitura: duas gravações ao mesmo tempo podem passar dele por um
    // ou dois itens, o que não muda nada para o custo nem para a tela.
    if (novo && atuais.length >= this.limite) return 'cheio';
    await this.documentos.send(
      new PutCommand({
        TableName: this.tabela,
        Item: { ...chave(dono, lugar.id), ...lugar },
      }),
    );
    return 'salvo';
  }

  async remover(dono: string, lugarId: string): Promise<boolean> {
    const { Attributes } = await this.documentos.send(
      new DeleteCommand({
        TableName: this.tabela,
        Key: chave(dono, lugarId),
        ReturnValues: 'ALL_OLD',
      }),
    );
    return Attributes !== undefined;
  }
}

/** Para testes e para o servidor local: as mesmas regras, na memória. */
export class LugaresSalvosEmMemoria implements RepositorioDeLugaresSalvos {
  readonly itens = new Map<string, LugarSalvo>();

  constructor(private readonly limite = LIMITE_DE_LUGARES) {}

  listar(dono: string): Promise<LugarSalvo[]> {
    const prefixo = `usuario#${dono}|`;
    return Promise.resolve(
      [...this.itens.entries()]
        .filter(([k]) => k.startsWith(prefixo))
        .map(([, l]) => structuredClone(l))
        .sort(maisNovoPrimeiro),
    );
  }

  async salvar(dono: string, lugar: LugarSalvo): Promise<ResultadoDeSalvar> {
    const atuais = await this.listar(dono);
    if (!atuais.some((l) => l.id === lugar.id) && atuais.length >= this.limite) return 'cheio';
    this.itens.set(`usuario#${dono}|${lugar.id}`, structuredClone(lugar));
    return 'salvo';
  }

  remover(dono: string, lugarId: string): Promise<boolean> {
    return Promise.resolve(this.itens.delete(`usuario#${dono}|${lugarId}`));
  }
}
