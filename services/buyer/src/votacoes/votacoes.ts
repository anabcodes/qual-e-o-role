import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';

/**
 * Votação do rolê (M9): a pessoa põe as opções de uma resposta em votação e manda o link para o
 * grupo. Quem tem o link vota sem conta. Tudo some em 24 horas: o TTL do DynamoDB (`expiraEm`)
 * apaga os itens, e o código confere o prazo (`terminaEm`), porque o TTL pode atrasar.
 *
 * A votação guarda só o que a página mostra: nome, tipo, endereço e o link do Maps de cada
 * opção, e os créditos da fonte. Nada da mensagem, da posição ou da distância (RNF-06). Os votos
 * são contagens por aparelho, sem nome.
 */
export interface OpcaoDaVotacao {
  nome: string;
  tipo: string;
  endereco?: string;
  /** "Ver no Maps", montado pela api a partir do nome e do endereço (M4). */
  mapa: string;
}

export interface Votacao {
  id: string;
  /** O `sub` de quem criou: nunca vai para a página. */
  dono: string;
  criadaEm: string;
  terminaEm: string;
  opcoes: OpcaoDaVotacao[];
  creditos: string[];
}

/** Quanto tempo a votação vale (decisão da Ana, 14/12/2026). */
export const DURACAO_DA_VOTACAO_MS = 24 * 60 * 60_000;
/** Quantas votações cada pessoa cria por dia (UTC). */
export const VOTACOES_POR_DIA = 20;
/** Quantos aparelhos votam numa votação. */
export const LIMITE_DE_VOTANTES = 50;
/** Quantas opções a votação mostra: as da resposta, até este número. */
export const OPCOES_NA_VOTACAO = 5;

export type ResultadoDoVoto = 'votado' | 'cheia';

export interface RepositorioDeVotacoes {
  /** Cria a votação, se a pessoa ainda não chegou ao limite do dia. */
  criar(votacao: Votacao): Promise<'criada' | 'limite'>;
  /** A votação, mesmo depois do prazo (quem decide se terminou é a api, pelo `terminaEm`). */
  ler(id: string): Promise<Votacao | undefined>;
  /** Os votos: de cada aparelho, a opção escolhida. */
  votos(id: string): Promise<Map<string, number>>;
  /** Grava ou troca o voto do aparelho. Um aparelho novo além do limite não entra. */
  votar(votacao: Votacao, votante: string, opcao: number): Promise<ResultadoDoVoto>;
}

/** Um dia depois do fim da votação: o TTL apaga com folga, e a api já responde 410 antes. */
const expiraEm = (terminaEm: string) =>
  Math.floor(new Date(terminaEm).getTime() / 1000) + 24 * 60 * 60;

const diaDe = (data: string) => data.slice(0, 10);

/** A contagem de cada opção, na ordem das opções. */
export function placarDe(votacao: Votacao, votos: ReadonlyMap<string, number>): number[] {
  const placar = votacao.opcoes.map(() => 0);
  for (const opcao of votos.values()) {
    if (opcao >= 0 && opcao < placar.length) placar[opcao] = (placar[opcao] ?? 0) + 1;
  }
  return placar;
}

function paraVotacao(item: Record<string, unknown>): Votacao {
  const v = item as unknown as Votacao;
  return {
    id: v.id,
    dono: v.dono,
    criadaEm: v.criadaEm,
    terminaEm: v.terminaEm,
    opcoes: v.opcoes.map((o) => ({
      nome: o.nome,
      tipo: o.tipo,
      ...(o.endereco !== undefined && { endereco: o.endereco }),
      mapa: o.mapa,
    })),
    creditos: [...v.creditos],
  };
}

export class VotacoesDynamo implements RepositorioDeVotacoes {
  private readonly documentos: DynamoDBDocumentClient;

  constructor(
    private readonly tabela: string,
    cliente = new DynamoDBClient({}),
    private readonly limites = { porDia: VOTACOES_POR_DIA, votantes: LIMITE_DE_VOTANTES },
  ) {
    this.documentos = DynamoDBDocumentClient.from(cliente, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async criar(votacao: Votacao): Promise<'criada' | 'limite'> {
    // O contador do dia é conferido e somado numa escrita só: duas criações ao mesmo tempo
    // não passam do limite.
    try {
      await this.documentos.send(
        new UpdateCommand({
          TableName: this.tabela,
          Key: { pk: `criador#${votacao.dono}`, sk: `dia#${diaDe(votacao.criadaEm)}` },
          UpdateExpression: 'ADD criadas :um SET expiraEm = :expira',
          ConditionExpression: 'attribute_not_exists(criadas) OR criadas < :limite',
          ExpressionAttributeValues: {
            ':um': 1,
            ':limite': this.limites.porDia,
            ':expira': expiraEm(votacao.terminaEm),
          },
        }),
      );
    } catch (erro) {
      if (erro instanceof ConditionalCheckFailedException) return 'limite';
      throw erro;
    }
    await this.documentos.send(
      new PutCommand({
        TableName: this.tabela,
        Item: {
          pk: `votacao#${votacao.id}`,
          sk: 'votacao',
          ...votacao,
          expiraEm: expiraEm(votacao.terminaEm),
        },
        ConditionExpression: 'attribute_not_exists(pk)',
      }),
    );
    return 'criada';
  }

  async ler(id: string): Promise<Votacao | undefined> {
    const { Item } = await this.documentos.send(
      new GetCommand({ TableName: this.tabela, Key: { pk: `votacao#${id}`, sk: 'votacao' } }),
    );
    return Item ? paraVotacao(Item) : undefined;
  }

  async votos(id: string): Promise<Map<string, number>> {
    const votos = new Map<string, number>();
    let inicio: Record<string, unknown> | undefined;
    do {
      const { Items, LastEvaluatedKey } = await this.documentos.send(
        new QueryCommand({
          TableName: this.tabela,
          KeyConditionExpression: 'pk = :pk AND begins_with(sk, :voto)',
          ExpressionAttributeValues: { ':pk': `votacao#${id}`, ':voto': 'voto#' },
          ...(inicio && { ExclusiveStartKey: inicio }),
        }),
      );
      for (const item of Items ?? []) {
        votos.set(String(item.sk).slice('voto#'.length), Number(item.opcao));
      }
      inicio = LastEvaluatedKey;
    } while (inicio);
    return votos;
  }

  async votar(votacao: Votacao, votante: string, opcao: number): Promise<ResultadoDoVoto> {
    const votos = await this.votos(votacao.id);
    // O limite é conferido na leitura: dois votos novos ao mesmo tempo podem passar dele por um
    // ou dois, o que não muda o custo nem o resultado.
    if (!votos.has(votante) && votos.size >= this.limites.votantes) return 'cheia';
    await this.documentos.send(
      new PutCommand({
        TableName: this.tabela,
        Item: {
          pk: `votacao#${votacao.id}`,
          sk: `voto#${votante}`,
          opcao,
          expiraEm: expiraEm(votacao.terminaEm),
        },
      }),
    );
    return 'votado';
  }
}

/** Para testes e para o servidor local: as mesmas regras, na memória. */
export class VotacoesEmMemoria implements RepositorioDeVotacoes {
  readonly votacoes = new Map<string, Votacao>();
  readonly votosPorVotacao = new Map<string, Map<string, number>>();
  readonly criadasPorDia = new Map<string, number>();

  constructor(
    private readonly limites = { porDia: VOTACOES_POR_DIA, votantes: LIMITE_DE_VOTANTES },
  ) {}

  criar(votacao: Votacao): Promise<'criada' | 'limite'> {
    const dia = `${votacao.dono}|${diaDe(votacao.criadaEm)}`;
    const criadas = this.criadasPorDia.get(dia) ?? 0;
    if (criadas >= this.limites.porDia) return Promise.resolve('limite');
    this.criadasPorDia.set(dia, criadas + 1);
    this.votacoes.set(votacao.id, structuredClone(votacao));
    return Promise.resolve('criada');
  }

  ler(id: string): Promise<Votacao | undefined> {
    const votacao = this.votacoes.get(id);
    return Promise.resolve(votacao && structuredClone(votacao));
  }

  votos(id: string): Promise<Map<string, number>> {
    return Promise.resolve(new Map(this.votosPorVotacao.get(id)));
  }

  votar(votacao: Votacao, votante: string, opcao: number): Promise<ResultadoDoVoto> {
    const votos = this.votosPorVotacao.get(votacao.id) ?? new Map<string, number>();
    if (!votos.has(votante) && votos.size >= this.limites.votantes) {
      return Promise.resolve('cheia');
    }
    votos.set(votante, opcao);
    this.votosPorVotacao.set(votacao.id, votos);
    return Promise.resolve('votado');
  }
}

/**
 * "Ver no Maps" (M4), montado no servidor: a busca pelo nome, o endereço e a cidade, pelo Maps
 * URLs do Google, sem chave (https://developers.google.com/maps/documentation/urls/get-started).
 */
export function linkDoMaps(nome: string, endereco: string | undefined, cidade?: string): string {
  const daCidade = cidade?.replace(/\s*\(([^)]+)\)$/, ' - $1');
  const consulta = [nome, endereco, daCidade].filter((p) => p !== undefined && p !== '').join(', ');
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: consulta }).toString()}`;
}
