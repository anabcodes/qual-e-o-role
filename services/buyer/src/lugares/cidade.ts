import { tipoDaCategoriaOverture } from './tipos.js';

/** Versão (release) do Overture Maps usada para gerar os arquivos de cidade (P2, P5). */
export const VERSAO_OVERTURE = '2026-11-18.0';

/** Confiança mínima do Overture para um lugar entrar no arquivo. */
export const CONFIANCA_MINIMA = 0.5;

/** Distância abaixo da qual dois lugares com o mesmo nome e tipo são o mesmo lugar. */
const DUPLICADO_EM_METROS = 50;

export interface DefinicaoDeCidade {
  id: string;
  nome: string;
  /** Retângulo da busca no Overture, em graus. */
  bbox: { oeste: number; sul: number; leste: number; norte: number };
}

/** Cidades cobertas (RF-17). Só entram por decisão da Ana. */
export const CIDADES: readonly DefinicaoDeCidade[] = [
  {
    id: 'campo-grande-ms',
    nome: 'Campo Grande (MS)',
    bbox: { oeste: -54.8, sul: -20.62, leste: -54.45, norte: -20.33 },
  },
];

/** A cidade coberta que contém a posição, ou nada: fora delas, o app avisa (RF-17). */
export function cidadeQueCobre(posicao: {
  lat: number;
  lon: number;
}): DefinicaoDeCidade | undefined {
  return CIDADES.find(
    ({ bbox }) =>
      posicao.lon >= bbox.oeste &&
      posicao.lon <= bbox.leste &&
      posicao.lat >= bbox.sul &&
      posicao.lat <= bbox.norte,
  );
}

export interface Fonte {
  /** Conjunto de dados de origem, como o Overture o informa (por exemplo, `meta`). */
  dataset: string;
  licenca: string;
}

export interface Lugar {
  /** Id do Overture (GERS), estável entre versões. */
  id: string;
  nome: string;
  /** Id do tipo do app (tipos.ts). */
  tipo: string;
  lat: number;
  lon: number;
  /** Rua e número, como o Overture traz no próprio lugar (M4); nem todo lugar tem. */
  endereco?: string;
  fontes: Fonte[];
}

export interface Cidade {
  id: string;
  nome: string;
  versaoOverture: string;
  geradoEm: string;
  /** Crédito exigido pelas licenças dos dados (RF-37). */
  atribuicao: string;
  lugares: Lugar[];
}

/** Uma linha do tema `places` do Overture, só com os campos que o app usa. */
export interface LinhaOverture {
  id: string;
  nome: string | null;
  categoria: string | null;
  confianca: number | null;
  lat: number;
  lon: number;
  /** O primeiro endereço do lugar (`addresses[1].freeform`), com a mesma licença do lugar. */
  endereco?: string | null;
  fontes: { dataset: string | null; license: string | null }[];
}

export const ATRIBUICAO_OVERTURE =
  'Lugares: Overture Maps Foundation (overturemaps.org), com dados sob CDLA Permissive 2.0, ' +
  'Apache 2.0 e CC0, conforme a fonte de cada lugar.';

const RAIO_DA_TERRA_KM = 6371;

/** Distância em linha reta (haversine), em quilômetros. */
export function distanciaKm(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * RAIO_DA_TERRA_KM * Math.asin(Math.sqrt(h));
}

/** Nome sem acento, em minúsculas e com espaços simples: base da busca por nome. */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Monta o arquivo de uma cidade a partir das linhas do Overture: só os tipos que o app usa,
 * só com confiança suficiente e sem duplicados (mesmo nome e tipo a menos de 50 m).
 */
export function montarCidade(
  definicao: DefinicaoDeCidade,
  linhas: readonly LinhaOverture[],
  geradoEm: Date,
): Cidade {
  const ordenadas = [...linhas].sort((a, b) => (b.confianca ?? 0) - (a.confianca ?? 0));
  const lugares: Lugar[] = [];

  for (const linha of ordenadas) {
    const tipo = tipoDaCategoriaOverture(linha.categoria);
    const nome = linha.nome?.trim();
    if (!tipo || !nome || (linha.confianca ?? 0) < CONFIANCA_MINIMA) continue;

    const chave = normalizar(nome);
    const duplicado = lugares.some(
      (l) =>
        l.tipo === tipo.id &&
        normalizar(l.nome) === chave &&
        distanciaKm(l, linha) * 1000 < DUPLICADO_EM_METROS,
    );
    if (duplicado) continue;

    const fontes = new Map<string, Fonte>();
    for (const f of linha.fontes) {
      // O próprio "Overture" aparece como fonte de todo lugar; o crédito vai para quem deu o dado.
      if (f.dataset && f.license && f.dataset !== 'Overture') {
        fontes.set(f.dataset, { dataset: f.dataset, licenca: f.license });
      }
    }

    const endereco = linha.endereco?.replace(/\s+/g, ' ').trim();
    lugares.push({
      id: linha.id,
      nome,
      tipo: tipo.id,
      lat: arredondar(linha.lat),
      lon: arredondar(linha.lon),
      ...(endereco && { endereco }),
      fontes: [...fontes.values()],
    });
  }

  lugares.sort((a, b) => a.id.localeCompare(b.id));
  return {
    id: definicao.id,
    nome: definicao.nome,
    versaoOverture: VERSAO_OVERTURE,
    geradoEm: geradoEm.toISOString(),
    atribuicao: ATRIBUICAO_OVERTURE,
    lugares,
  };
}

/** Seis casas decimais: cerca de 10 cm, mais do que basta e deixa o arquivo menor. */
function arredondar(grau: number): number {
  return Math.round(grau * 1e6) / 1e6;
}
