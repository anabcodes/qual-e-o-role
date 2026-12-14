import type { ClienteHttp } from '../http.js';

/** Uma foto do Wikimedia Commons, sempre com autor e licença (seção 5 dos requisitos). */
export interface Foto {
  titulo: string;
  url: string;
  largura: number;
  altura: number;
  /** Página do arquivo no Commons, com os detalhes da licença. */
  pagina: string;
  autor: string;
  licenca: string;
  licencaUrl?: string;
}

const API = 'https://commons.wikimedia.org/w/api.php';
const CATEGORIA_DIREITOS_DE_IMAGEM = 'Category:Personality rights warning';
const LARGURA = 800;
const FORMATOS = new Set(['image/jpeg', 'image/png', 'image/webp']);
/** Licenças só não comerciais ou sem derivados não servem: as rotas vendem o que entregam. */
const LICENCA_RESTRITA = /\b(NC|ND)\b/i;

interface Metadado {
  value?: unknown;
}

interface PaginaCommons {
  title: string;
  missing?: boolean;
  categories?: { title: string }[];
  imageinfo?: {
    thumburl?: string;
    thumbwidth?: number;
    thumbheight?: number;
    descriptionurl?: string;
    mime?: string;
    extmetadata?: Record<string, Metadado | undefined>;
  }[];
}

interface RespostaCommons {
  query?: {
    normalized?: { from: string; to: string }[];
    pages?: PaginaCommons[];
  };
}

/** "Ficheiro:X.jpg" (Wikipedia em português) ou "X.jpg" (Wikidata) viram "File:X.jpg". */
export function tituloDeArquivo(nome: string): string {
  return `File:${nome.replace(/^(Ficheiro|Arquivo|Imagem|File|Image):/i, '').replace(/_/g, ' ')}`;
}

/**
 * Busca no Commons até `maximo` fotos utilizáveis, na ordem dos títulos. Ficam de fora: arquivos
 * que não estão no Commons, formatos que não são foto, licenças NC ou ND, arquivos sem autor ou
 * licença e fotos marcadas com "Personality rights warning" (decisão do P2).
 */
export async function fotosDoCommons(
  http: ClienteHttp,
  nomes: readonly string[],
  maximo: number,
): Promise<Foto[]> {
  const titulos = [...new Set(nomes.map(tituloDeArquivo))].slice(0, 20);
  if (titulos.length === 0 || maximo <= 0) return [];

  const parametros = new URLSearchParams({
    action: 'query',
    titles: titulos.join('|'),
    prop: 'imageinfo|categories',
    iiprop: 'url|extmetadata|mime',
    iiurlwidth: LARGURA.toString(),
    iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|Restrictions',
    clcategories: CATEGORIA_DIREITOS_DE_IMAGEM,
    format: 'json',
    formatversion: '2',
  });
  const resposta = (await http.json(`${API}?${parametros.toString()}`)) as RespostaCommons;
  const normalizado = new Map(resposta.query?.normalized?.map((n) => [n.from, n.to]));
  const porTitulo = new Map(resposta.query?.pages?.map((p) => [p.title, p]));

  const fotos: Foto[] = [];
  for (const titulo of titulos) {
    const pagina = porTitulo.get(normalizado.get(titulo) ?? titulo);
    const foto = pagina ? paraFoto(pagina) : undefined;
    if (foto) fotos.push(foto);
    if (fotos.length >= maximo) break;
  }
  return fotos;
}

function paraFoto(pagina: PaginaCommons): Foto | undefined {
  const info = pagina.imageinfo?.[0];
  if (pagina.missing || !info?.thumburl || !info.descriptionurl) return undefined;
  if (!FORMATOS.has(info.mime ?? '')) return undefined;
  if (pagina.categories?.some((c) => c.title === CATEGORIA_DIREITOS_DE_IMAGEM)) return undefined;

  const meta = info.extmetadata ?? {};
  if (texto(meta.Restrictions).includes('personality')) return undefined;
  const licenca = texto(meta.LicenseShortName);
  const autor = semHtml(texto(meta.Artist));
  if (licenca === '' || autor === '' || LICENCA_RESTRITA.test(licenca)) return undefined;

  const licencaUrl = texto(meta.LicenseUrl);
  return {
    titulo: pagina.title,
    url: semRastreio(info.thumburl),
    largura: info.thumbwidth ?? LARGURA,
    altura: info.thumbheight ?? LARGURA,
    pagina: info.descriptionurl,
    autor,
    licenca,
    ...(licencaUrl ? { licencaUrl } : {}),
  };
}

function texto(metadado: Metadado | undefined): string {
  return typeof metadado?.value === 'string' ? metadado.value.trim() : '';
}

/**
 * O autor vem em HTML (link para a página do usuário): fica só o texto. O resultado é texto puro
 * em JSON, nunca HTML; mesmo assim, nenhum `<` ou `>` sobra, e o `&amp;` é decodificado por último
 * para não decodificar duas vezes.
 */
export function semHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A URL da miniatura vem com parâmetros `utm_*`, que não fazem falta. */
function semRastreio(url: string): string {
  const u = new URL(url);
  for (const chave of [...u.searchParams.keys()]) {
    if (chave.startsWith('utm_')) u.searchParams.delete(chave);
  }
  return u.toString();
}
