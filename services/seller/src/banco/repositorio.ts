import type { Etiqueta } from '@roteiro/shared';

/** Cidade com dados no banco: as 27 capitais e as cidades que alguém pediu (RF08). */
export interface Cidade {
  id: string;
  nome: string;
  uf: string;
  lat: number;
  lon: number;
  capital: boolean;
  viatorDestinoId: string | null;
  /** Última vez que alguém consultou a cidade. Fora das capitais, decide a limpeza (30 dias). */
  ultimaConsulta: string | null;
}

/** Atração da Viator: só o catálogo, sem agenda (os termos do nível Basic limitam o cache). */
export interface Atracao {
  codigo: string;
  cidadeId: string;
  nome: string;
  lat: number | null;
  lon: number | null;
  faixas: string[];
  link: string;
  avaliacoes: number;
  aPartirDe: { valor: number; moeda: string } | null;
  atualizadoEm: string;
}

/** Ponto do OpenStreetMap (RF05). O id inclui a cidade: `osm:<cidade>:<tipo>/<id>`. */
export interface Ponto {
  id: string;
  cidadeId: string;
  nome: string;
  tipo: string;
  etiqueta: Exclude<Etiqueta, 'viator'>;
  lat: number;
  lon: number;
  horario: string | null;
  site: string | null;
  bairro: string | null;
  atualizadoEm: string;
}

export type Fonte = 'viator' | 'osm';

export interface Repositorio {
  listarCidades(): Promise<Cidade[]>;
  obterCidade(id: string): Promise<Cidade | null>;
  salvarCidade(cidade: Cidade): Promise<void>;
  removerCidade(id: string): Promise<void>;

  listarAtracoes(cidadeId: string): Promise<Atracao[]>;
  obterAtracao(codigo: string): Promise<Atracao | null>;
  salvarAtracao(atracao: Atracao): Promise<void>;

  listarPontos(cidadeId: string): Promise<Ponto[]>;
  obterPonto(id: string): Promise<Ponto | null>;
  /** Troca todos os pontos da cidade pelos da carga nova. */
  substituirPontos(cidadeId: string, pontos: Ponto[]): Promise<void>;

  /** Cache com prazo (agenda da Viator por até 1 h, clima típico por dias). */
  lerCache(chave: string, agora: Date): Promise<unknown>;
  gravarCache(chave: string, valor: unknown, expiraEm: Date): Promise<void>;

  /** Soma 1 ao contador do dia se ainda estiver abaixo do limite. Devolve se somou. */
  consumirCota(chave: string, limite: number): Promise<boolean>;

  registrarCarga(fonte: Fonte, quando: string): Promise<void>;
  ultimaCarga(fonte: Fonte): Promise<string | null>;
}
