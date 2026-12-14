import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ArquivoDeGravacoes } from '../scripts/gravar.js';
import { CacheEmMemoria } from '../src/cache.js';
import { ClienteHttp } from '../src/http.js';

export { CENARIOS } from '../scripts/gravar.js';

/** Respostas reais das fontes, gravadas pelo `npm run gravar -w services/seller`. */
export const GRAVACOES = JSON.parse(
  readFileSync(fileURLToPath(new URL('fixtures/fontes.json', import.meta.url)), 'utf8'),
) as ArquivoDeGravacoes;

export const GRAVADO_EM = new Date(GRAVACOES.gravadoEm);

export interface FetchFalso {
  fetch: typeof fetch;
  chamadas: { url: string; cabecalhos: Record<string, string> }[];
}

/** Um `fetch` que responde com as gravações e anota cada chamada. URL sem gravação é erro. */
export function fetchGravado(): FetchFalso {
  const chamadas: FetchFalso['chamadas'] = [];
  const falso: typeof fetch = (entrada, init) => {
    const url = entrada instanceof Request ? entrada.url : entrada.toString();
    chamadas.push({ url, cabecalhos: { ...(init?.headers as Record<string, string>) } });
    const gravacao = GRAVACOES.respostas[url];
    if (!gravacao) return Promise.reject(new Error(`Sem gravação para ${url}`));
    return Promise.resolve(
      new Response(gravacao.corpo, { status: gravacao.status, headers: gravacao.cabecalhos }),
    );
  };
  return { fetch: falso, chamadas };
}

export function clienteGravado(): { http: ClienteHttp } & FetchFalso {
  const falso = fetchGravado();
  const http = new ClienteHttp({
    userAgent: 'QualEORole/1.0 (teste)',
    cache: new CacheEmMemoria(),
    fetch: falso.fetch,
    agora: () => GRAVADO_EM.getTime(),
  });
  return { http, ...falso };
}

/** Um cliente cujo `fetch` responde sempre o mesmo JSON. */
export function clienteFixo(corpo: unknown): ClienteHttp {
  return new ClienteHttp({
    userAgent: 'QualEORole/1.0 (teste)',
    cache: new CacheEmMemoria(),
    fetch: () => Promise.resolve(new Response(JSON.stringify(corpo), { status: 200 })),
  });
}
