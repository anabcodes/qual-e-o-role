import type { ClienteHttp } from '../http.js';
import { fotosDoCommons, type Foto } from './commons.js';
import type { ItemDoLugar } from './wikidata.js';

const API = 'https://pt.wikipedia.org/w/api.php';
const MAXIMO_DE_FOTOS = 3;
const MAXIMO_DE_SECOES = 4;
const TAMANHO_DO_RESUMO = 1200;
const TAMANHO_DA_SECAO = 700;
/** Seções que não descrevem o lugar. */
const SECOES_IGNORADAS = new Set([
  'referências',
  'referencias',
  'ligações externas',
  'ver também',
  'bibliografia',
  'notas',
  'galeria',
  'fontes',
  'leitura adicional',
]);
const EXTENSOES_DE_FOTO = /\.(jpe?g|png|webp)$/i;

export interface Secao {
  titulo: string;
  texto: string;
}

export interface Guia {
  titulo: string;
  artigo: string;
  resumo: string;
  secoes: Secao[];
  fotos: Foto[];
}

interface PaginaWikipedia {
  title: string;
  missing?: boolean;
  fullurl?: string;
  extract?: string;
  images?: { title: string }[];
}

interface RespostaWikipedia {
  query?: { pages?: PaginaWikipedia[] };
}

/**
 * O Guia sai do artigo da Wikipedia em português ligado ao item do Wikidata. A busca por
 * proximidade da Wikipedia não serve: muitos artigos (o do Parque das Nações Indígenas, por
 * exemplo) não têm coordenada.
 */
export async function montarGuia(http: ClienteHttp, item: ItemDoLugar): Promise<Guia | undefined> {
  const titulo = item.entidade.sitelinks?.ptwiki?.title;
  if (!titulo) return undefined;

  const parametros = new URLSearchParams({
    action: 'query',
    titles: titulo,
    prop: 'extracts|images|info',
    inprop: 'url',
    explaintext: '1',
    exsectionformat: 'wiki',
    imlimit: '50',
    redirects: '1',
    format: 'json',
    formatversion: '2',
  });
  const resposta = (await http.json(`${API}?${parametros.toString()}`)) as RespostaWikipedia;
  const pagina = resposta.query?.pages?.[0];
  if (!pagina || pagina.missing || !pagina.extract?.trim()) return undefined;

  const { resumo, secoes } = dividirArtigo(pagina.extract);
  const imagemDoItem = item.entidade.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
  const nomesDeFotos = [
    ...(typeof imagemDoItem === 'string' ? [imagemDoItem] : []),
    ...(pagina.images ?? []).map((i) => i.title).filter((t) => EXTENSOES_DE_FOTO.test(t)),
  ];

  return {
    titulo: pagina.title,
    artigo: pagina.fullurl ?? `https://pt.wikipedia.org/wiki/${encodeURIComponent(pagina.title)}`,
    resumo: encurtar(resumo, TAMANHO_DO_RESUMO),
    secoes,
    fotos: await fotosDoCommons(http, nomesDeFotos, MAXIMO_DE_FOTOS),
  };
}

/**
 * Separa a introdução e as seções de primeiro nível do texto puro do artigo ("== Título =="). As
 * subseções entram no texto da seção de cima, e cada trecho é encurtado.
 */
export function dividirArtigo(texto: string): { resumo: string; secoes: Secao[] } {
  const partes = `\n${texto}`.split(/\n== *([^=\n]+?) *==\n/);
  const resumo = (partes[0] ?? '').trim();
  const secoes: Secao[] = [];
  for (let i = 1; i + 1 < partes.length && secoes.length < MAXIMO_DE_SECOES; i += 2) {
    const titulo = (partes[i] ?? '').trim();
    const corpo = (partes[i + 1] ?? '').replace(/\n=+ *[^=\n]+? *=+\n/g, '\n').trim();
    if (corpo === '' || SECOES_IGNORADAS.has(titulo.toLowerCase())) continue;
    secoes.push({ titulo, texto: encurtar(corpo, TAMANHO_DA_SECAO) });
  }
  return { resumo, secoes };
}

/** Corta no fim da última frase que cabe; sem frase inteira, na última palavra, com "…". */
export function encurtar(texto: string, maximo: number): string {
  const limpo = texto.replace(/\n{2,}/g, '\n').trim();
  if (limpo.length <= maximo) return limpo;
  const trecho = limpo.slice(0, maximo);
  const fimDeFrase = Math.max(trecho.lastIndexOf('. '), trecho.lastIndexOf('.\n'));
  if (fimDeFrase > maximo / 2) return trecho.slice(0, fimDeFrase + 1);
  const espaco = trecho.lastIndexOf(' ');
  return `${trecho.slice(0, espaco > 0 ? espaco : maximo)}…`;
}
