import type {
  EstadoDoLugar,
  ConfigDoBuyer,
  ConversaGravada,
  LugarSalvo,
  Posicao,
  ResumoDaConversa,
  Tarefa,
} from './tipos.js';

/** A api respondeu com erro. 401 quer dizer que a sessão acabou. */
export class ErroDaApi extends Error {
  constructor(
    readonly status: number,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = 'ErroDaApi';
  }
}

/** Nem chegou na api: sem internet, ou a api fora do ar. */
export class SemConexao extends Error {
  constructor() {
    super('Sem conexão com a api.');
    this.name = 'SemConexao';
  }
}

export interface PedidoDeTarefa {
  mensagem: string;
  /** O que a pessoa vê na tela, quando é diferente da mensagem que vai ao agente. */
  texto?: string;
  posicao?: Posicao;
  /**
   * A conversa que continua (M8). Sem ela, a api começa uma nova. O histórico e as compras
   * anteriores a api lê da conversa gravada, nunca do navegador.
   */
  conversaId?: string;
}

export interface TarefaIniciada {
  id: string;
  conversaId: string;
}

/** O lugar conhecido mais perto de uma posição, para a pílula ("perto de …", M3). */
export interface LugarPerto {
  nome: string;
  tipo: string;
  distanciaKm: number;
}

/** Um lugar achado pelo nome no Mudar localização (M3). */
export interface LugarAchado extends Posicao {
  id: string;
  nome: string;
  tipo: string;
}

export interface ApiDoBuyer {
  iniciarTarefa(pedido: PedidoDeTarefa): Promise<TarefaIniciada>;
  lerTarefa(id: string): Promise<Tarefa>;
  lerConfig(): Promise<ConfigDoBuyer>;
  definirTeto(teto: string): Promise<void>;
  lugarPerto(posicao: Posicao): Promise<LugarPerto | null>;
  localizar(nome: string): Promise<LugarAchado[]>;
  /** Meus lugares (M6), na conta da pessoa. */
  meusLugares(): Promise<LugarSalvo[]>;
  /**
   * Salva pelo id: a api lê os dados do lugar no arquivo da cidade. Com o estado, marca o lugar
   * como Quero ir ou Já fui (M10).
   */
  salvarLugar(id: string, estado?: EstadoDoLugar): Promise<LugarSalvo>;
  removerLugar(id: string): Promise<void>;
  /** Minhas conversas (M8), na conta da pessoa. */
  conversas(): Promise<ResumoDaConversa[]>;
  lerConversa(id: string): Promise<ConversaGravada>;
  apagarConversa(id: string): Promise<void>;
  /** Votação do rolê (M9): a api lê as opções da tarefa gravada, nunca do navegador. */
  criarVotacao(tarefaId: string): Promise<{ id: string; url: string; expiraEm: string }>;
}

/** O cliente da api do buyer (contrato do P9), sempre com o token de acesso. */
export function criarApi(
  base: string,
  token: () => Promise<string | undefined>,
  buscar: typeof fetch = fetch,
): ApiDoBuyer {
  async function chamar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
    const acesso = await token();
    let resposta: Response;
    try {
      resposta = await buscar(new URL(caminho, base), {
        method: metodo,
        headers: {
          ...(acesso !== undefined && { authorization: `Bearer ${acesso}` }),
          ...(corpo !== undefined && { 'content-type': 'application/json' }),
        },
        ...(corpo !== undefined && { body: JSON.stringify(corpo) }),
      });
    } catch {
      throw new SemConexao();
    }
    const dados = (await resposta.json().catch(() => ({}))) as unknown;
    if (!resposta.ok) {
      const mensagem =
        typeof dados === 'object' && dados !== null && 'erro' in dados
          ? String(dados.erro)
          : 'Algo deu errado. Tente de novo.';
      throw new ErroDaApi(resposta.status, mensagem);
    }
    return dados as T;
  }

  return {
    async iniciarTarefa(pedido) {
      const { id, conversaId } = await chamar<TarefaIniciada>('POST', '/tarefas', pedido);
      return { id, conversaId };
    },
    lerTarefa: (id) => chamar<Tarefa>('GET', `/tarefas/${encodeURIComponent(id)}`),
    lerConfig: () => chamar<ConfigDoBuyer>('GET', '/config'),
    async definirTeto(teto) {
      await chamar('PUT', '/config/teto', { teto });
    },
    async lugarPerto({ lat, lon }) {
      const consulta = new URLSearchParams({ lat: String(lat), lon: String(lon) });
      const { lugar } = await chamar<{ lugar: LugarPerto | null }>(
        'GET',
        `/lugares/perto?${consulta.toString()}`,
      );
      return lugar;
    },
    async localizar(nome) {
      const consulta = new URLSearchParams({ nome });
      const { opcoes } = await chamar<{ opcoes: LugarAchado[] }>(
        'GET',
        `/lugares/localizar?${consulta.toString()}`,
      );
      return opcoes;
    },
    async meusLugares() {
      const { lugares } = await chamar<{ lugares: LugarSalvo[] }>('GET', '/meus-lugares');
      return lugares;
    },
    async salvarLugar(id, estado) {
      const { lugar } = await chamar<{ lugar: LugarSalvo }>(
        'PUT',
        `/meus-lugares/${encodeURIComponent(id)}`,
        estado === undefined ? undefined : { estado },
      );
      return lugar;
    },
    async removerLugar(id) {
      await chamar('DELETE', `/meus-lugares/${encodeURIComponent(id)}`);
    },
    async conversas() {
      const { conversas } = await chamar<{ conversas: ResumoDaConversa[] }>('GET', '/conversas');
      return conversas;
    },
    lerConversa: (id) => chamar<ConversaGravada>('GET', `/conversas/${encodeURIComponent(id)}`),
    async apagarConversa(id) {
      await chamar('DELETE', `/conversas/${encodeURIComponent(id)}`);
    },
    criarVotacao: (tarefaId) =>
      chamar<{ id: string; url: string; expiraEm: string }>('POST', '/votacoes', { tarefaId }),
  };
}
