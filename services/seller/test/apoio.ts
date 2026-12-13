import { readFileSync } from 'node:fs';
import type { Buscar } from '../src/integracoes/http.js';

/** Corpo de uma resposta real gravada por `npm run gravar`. */
export function gravacao(nome: string): unknown {
  const arquivo = new URL(`./gravacoes/${nome}.json`, import.meta.url);
  return (JSON.parse(readFileSync(arquivo, 'utf8')) as { corpo: unknown }).corpo;
}

export interface Chamada {
  url: string;
  init: RequestInit | undefined;
}

/** `fetch` falso: escolhe a resposta pelo trecho da URL e guarda as chamadas feitas. */
export function buscarFalso(rotas: Record<string, unknown>): Buscar & {
  chamadas: Chamada[];
} {
  const chamadas: Chamada[] = [];
  const buscar = ((entrada: string | URL | Request, init?: RequestInit) => {
    const url = String(entrada instanceof Request ? entrada.url : entrada);
    chamadas.push({ url, init });
    const chave = Object.keys(rotas).find((k) => url.includes(k));
    if (chave === undefined)
      return Promise.resolve(new Response('não encontrado', { status: 404 }));
    const r = rotas[chave];
    return Promise.resolve(typeof r === 'function' ? (r as () => Response)() : Response.json(r));
  }) as Buscar & { chamadas: Chamada[] };
  buscar.chamadas = chamadas;
  return buscar;
}
