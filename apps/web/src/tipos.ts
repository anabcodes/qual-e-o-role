/**
 * Os contratos que o site desenha. Vêm do código do buyer e do seller (só tipos): assim a tela
 * quebra no typecheck se a resposta mudar.
 */
import type { Resposta } from '../../../services/buyer/src/agente/tarefa.js';

export type {
  BloqueioDaResposta,
  CompraDaResposta,
  LugarDaResposta,
  Resposta,
} from '../../../services/buyer/src/agente/tarefa.js';
export type { Pergunta } from '../../../services/buyer/src/agente/ferramentas.js';
export type { EstadoDoLugar, LugarSalvo } from '../../../services/buyer/src/lugares/salvos.js';
export type { ClimaECeu, Hora } from '../../../services/seller/src/fontes/metno.js';
export type { Ficha } from '../../../services/seller/src/fontes/wikidata.js';
export type { Guia } from '../../../services/seller/src/fontes/wikipedia.js';
export type { Foto } from '../../../services/seller/src/fontes/commons.js';

export interface Posicao {
  lat: number;
  lon: number;
}

/** O crédito que o seller manda junto com cada dado (RF-37). */
export interface Credito {
  fonte: string;
  licenca: string;
  url: string;
  aviso?: string;
}

/** O corpo que o seller entrega numa compra: o dado, ou o motivo de não haver informação. */
export type DadoComprado<T> =
  | { encontrado: true; consultadoEm: string; dados: T; creditos: Credito[] }
  | { encontrado: false; consultadoEm: string; motivo: string };

/** Um passo do agente enquanto a tarefa roda (M17), escrito pelo código, não pelo modelo. */
export interface Passo {
  texto: string;
  estado: 'andamento' | 'feito' | 'bloqueado';
}

/** O que `GET /tarefas/{id}` devolve. */
export interface Tarefa {
  id: string;
  estado: 'em_andamento' | 'concluida' | 'falhou';
  criadaEm: string;
  concluidaEm?: string;
  resposta?: Resposta;
  /** O que o agente está fazendo, só enquanto a tarefa está em andamento (M17). */
  passos?: Passo[];
  /** Quando a tarefa passou do prazo sem resposta. */
  motivo?: string;
}

/** O que `GET /config` devolve. */
export interface ConfigDoBuyer {
  teto: string;
  tetoPadrao: string;
  tetoMaximo: string;
  /** Só quem administra o app (grupo admin do Cognito) muda o teto pela tela (RF-41). */
  podeMudarTeto: boolean;
  /** A cota diária da pessoa e quanto ela já usou hoje, em USDC (RF-41). */
  cota: { diaria: string; usada: string; resta: string };
  carteira: string | null;
  rede: string;
}

/** Uma conversa na lista (M8): o título é a primeira mensagem. */
export interface ResumoDaConversa {
  id: string;
  titulo: string;
  criadaEm: string;
  atualizadaEm: string;
}

/**
 * Uma fala gravada, como `GET /conversas/{id}` devolve (M8). Um pedido sem resposta gravada
 * vem com o estado da tarefa.
 */
export type FalaGravada =
  | { papel: 'pessoa'; tarefaId: string; texto: string; mensagem: string; em: string }
  | { papel: 'agente'; tarefaId: string; resposta: Resposta; em: string }
  | { papel: 'agente'; tarefaId: string; estado: 'em_andamento' }
  | { papel: 'agente'; tarefaId: string; estado: 'falhou'; motivo: string };

export interface ConversaGravada {
  conversa: ResumoDaConversa;
  falas: FalaGravada[];
}
