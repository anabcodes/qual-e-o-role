import type { ClienteHttp } from '../http.js';
import { distanciaKm, type Posicao } from '../geo.js';
import { fotosDoCommons, type Foto } from './commons.js';

const API = 'https://www.wikidata.org/w/api.php';
/**
 * Até quanto a coordenada do item pode ficar da informada. A busca já filtra pelo nome; o raio só
 * descarta homônimos de outras cidades. É folgado porque a posição do Overture de um parque
 * grande pode cair a quilômetros da do Wikidata.
 */
export const RAIO_DE_CONFIRMACAO_KM = 5;

interface Snak {
  datavalue?: { value?: unknown };
}

interface Afirmacao {
  mainsnak?: Snak;
  rank?: string;
}

export interface Entidade {
  id: string;
  missing?: string;
  labels?: Record<string, { value: string } | undefined>;
  descriptions?: Record<string, { value: string } | undefined>;
  claims?: Record<string, Afirmacao[] | undefined>;
  sitelinks?: Record<string, { title: string; url?: string } | undefined>;
}

interface RespostaBusca {
  search?: { id: string }[];
}

interface RespostaEntidades {
  entities?: Record<string, Entidade | undefined>;
}

/** O item do Wikidata do lugar, confirmado pela coordenada. */
export interface ItemDoLugar {
  entidade: Entidade;
  posicao: Posicao;
  distanciaKm: number;
}

/**
 * Acha o item do lugar pelo nome (`wbsearchentities`) e confirma pela coordenada (`P625`), como
 * decidido no P2 (sem SPARQL). Entre os candidatos no raio, fica o mais perto.
 */
export async function identificarItem(
  http: ClienteHttp,
  nome: string,
  posicao: Posicao,
): Promise<ItemDoLugar | undefined> {
  const busca = (await http.json(
    url({
      action: 'wbsearchentities',
      search: nome,
      language: 'pt',
      uselang: 'pt',
      type: 'item',
      limit: '10',
    }),
  )) as RespostaBusca;
  const ids = (busca.search ?? []).map((r) => r.id);
  if (ids.length === 0) return undefined;

  const entidades = await obterEntidades(http, ids, 'labels|descriptions|claims|sitelinks/urls');
  let melhor: ItemDoLugar | undefined;
  for (const entidade of entidades) {
    const ponto = coordenada(entidade);
    if (!ponto) continue;
    const distancia = distanciaKm(posicao, ponto);
    if (distancia <= RAIO_DE_CONFIRMACAO_KM && (!melhor || distancia < melhor.distanciaKm)) {
      melhor = { entidade, posicao: ponto, distanciaKm: distancia };
    }
  }
  return melhor;
}

export interface Ficha {
  wikidata: string;
  nome: string;
  descricao?: string;
  /** "instância de" (P31), por exemplo "parque urbano". */
  tipos: string[];
  /** Ano de fundação ou inauguração (P571). */
  desde?: number;
  /** Proteção de patrimônio (P1435), por exemplo "patrimônio tombado". */
  patrimonio: string[];
  site?: string;
  /** Se o lugar tem artigo na Wikipedia em português, ou seja, se o Guia existe para ele. */
  temArtigoNaWikipedia: boolean;
  posicao: Posicao;
  distanciaKm: number;
  foto?: Foto;
}

export async function montarFicha(http: ClienteHttp, item: ItemDoLugar): Promise<Ficha> {
  const { entidade } = item;
  const idsDeTipo = itens(entidade, 'P31');
  const idsDePatrimonio = itens(entidade, 'P1435');
  const rotulos = new Map(
    (await obterEntidades(http, [...idsDeTipo, ...idsDePatrimonio], 'labels')).map((e) => [
      e.id,
      rotulo(e),
    ]),
  );
  const nomes = (ids: string[]): string[] =>
    ids.map((id) => rotulos.get(id)).filter((r): r is string => r !== undefined);

  const [imagem] = textos(entidade, 'P18');
  const [foto] = imagem ? await fotosDoCommons(http, [imagem], 1) : [];
  const [site] = textos(entidade, 'P856');
  const descricao = traduzido(entidade.descriptions);
  const desde = ano(entidade);

  return {
    wikidata: entidade.id,
    nome: rotulo(entidade) ?? entidade.id,
    ...(descricao ? { descricao } : {}),
    tipos: nomes(idsDeTipo),
    ...(desde === undefined ? {} : { desde }),
    patrimonio: nomes(idsDePatrimonio),
    ...(site ? { site } : {}),
    temArtigoNaWikipedia: entidade.sitelinks?.ptwiki !== undefined,
    posicao: item.posicao,
    distanciaKm: Math.round(item.distanciaKm * 10) / 10,
    ...(foto ? { foto } : {}),
  };
}

export function linkDoItem(id: string): string {
  return `https://www.wikidata.org/wiki/${id}`;
}

async function obterEntidades(
  http: ClienteHttp,
  ids: readonly string[],
  props: string,
): Promise<Entidade[]> {
  const unicos = [...new Set(ids)].slice(0, 50);
  if (unicos.length === 0) return [];
  const resposta = (await http.json(
    url({
      action: 'wbgetentities',
      ids: unicos.join('|'),
      props,
      languages: 'pt|en',
      sitefilter: 'ptwiki',
    }),
  )) as RespostaEntidades;
  return unicos
    .map((id) => resposta.entities?.[id])
    .filter((e): e is Entidade => e !== undefined && e.missing === undefined);
}

function url(parametros: Record<string, string>): string {
  return `${API}?${new URLSearchParams({ ...parametros, format: 'json' }).toString()}`;
}

/** Afirmações válidas: a preferida, se houver; senão, as normais (nunca as obsoletas). */
function afirmacoes(entidade: Entidade, propriedade: string): Afirmacao[] {
  const todas = (entidade.claims?.[propriedade] ?? []).filter((a) => a.rank !== 'deprecated');
  const preferidas = todas.filter((a) => a.rank === 'preferred');
  return preferidas.length > 0 ? preferidas : todas;
}

function valores(entidade: Entidade, propriedade: string): unknown[] {
  return afirmacoes(entidade, propriedade)
    .map((a) => a.mainsnak?.datavalue?.value)
    .filter((v) => v !== undefined);
}

function itens(entidade: Entidade, propriedade: string): string[] {
  return valores(entidade, propriedade)
    .map((v) => (v as { id?: unknown }).id)
    .filter((id): id is string => typeof id === 'string');
}

function textos(entidade: Entidade, propriedade: string): string[] {
  return valores(entidade, propriedade).filter((v): v is string => typeof v === 'string');
}

function coordenada(entidade: Entidade): Posicao | undefined {
  const [valor] = valores(entidade, 'P625') as { latitude?: unknown; longitude?: unknown }[];
  if (typeof valor?.latitude !== 'number' || typeof valor.longitude !== 'number') return undefined;
  return { lat: valor.latitude, lon: valor.longitude };
}

/** "+1993-00-00T00:00:00Z" → 1993. Datas antes de Cristo ou sem ano ficam de fora. */
function ano(entidade: Entidade): number | undefined {
  const [valor] = valores(entidade, 'P571') as { time?: unknown }[];
  const partes = typeof valor?.time === 'string' ? /^\+(\d{1,4})-/.exec(valor.time) : null;
  return partes?.[1] ? Number(partes[1]) : undefined;
}

function traduzido(
  campo: Record<string, { value: string } | undefined> | undefined,
): string | undefined {
  return campo?.pt?.value ?? campo?.en?.value;
}

function rotulo(entidade: Entidade): string | undefined {
  return traduzido(entidade.labels);
}
