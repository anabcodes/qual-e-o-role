import type { Posicao } from './tipos.js';

/**
 * Bairro e cidade da posição atual do aparelho, pela API grátis da BigDataCloud para o navegador
 * (M3). Os termos dela pedem que a chamada saia do próprio navegador e só com a posição atual do
 * aparelho, vinda da Geolocation API: nunca com um ponto marcado no mapa, nem guardado, nem pelo
 * servidor. Ela não exige crédito e proíbe usar o nome dela no site. Usada só fora da cobertura,
 * para a tela dizer onde a pessoa está; o resultado não é guardado.
 */
const ENDERECO = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
const TEMPO_MAXIMO_MS = 5_000;

export interface LocalDoAparelho {
  /** "Bela Vista, São Paulo", ou só a cidade. */
  texto: string;
  cidade?: string;
}

export type Geocodificar = (posicao: Posicao) => Promise<LocalDoAparelho | undefined>;

function texto(valor: unknown): string | undefined {
  return typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : undefined;
}

export function geocodificador(buscar: typeof fetch = fetch): Geocodificar {
  return async ({ lat, lon }) => {
    const url = new URL(ENDERECO);
    url.searchParams.set('latitude', String(lat));
    url.searchParams.set('longitude', String(lon));
    url.searchParams.set('localityLanguage', 'pt');
    try {
      const resposta = await buscar(url, { signal: AbortSignal.timeout(TEMPO_MAXIMO_MS) });
      if (!resposta.ok) return undefined;
      const dados = (await resposta.json()) as Record<string, unknown>;
      const cidade = texto(dados.city) ?? texto(dados.principalSubdivision);
      const bairro = texto(dados.locality);
      const partes = [bairro, cidade].filter((p, i, todas) => p && todas.indexOf(p) === i);
      if (partes.length === 0) return undefined;
      return { texto: partes.join(', '), ...(cidade !== undefined && { cidade }) };
    } catch {
      return undefined;
    }
  };
}
