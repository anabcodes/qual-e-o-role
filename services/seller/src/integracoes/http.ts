import type { z } from 'zod';

/** Falha ao falar com uma integração externa. `status` 0 significa sem resposta (rede ou timeout). */
export class ErroIntegracao extends Error {
  constructor(
    readonly fonte: string,
    readonly status: number,
    mensagem: string,
  ) {
    super(`${fonte}: ${mensagem}`);
    this.name = 'ErroIntegracao';
  }
}

export type Buscar = typeof fetch;

export interface OpcoesJson<T extends z.ZodType> {
  fonte: string;
  esquema: T;
  buscar?: Buscar | undefined;
  init?: RequestInit;
  timeoutMs?: number;
  /** Novas tentativas em 429/502/503/504, com espera dobrando a cada vez (ex.: Overpass lotado). */
  tentativas?: number;
  esperaMs?: number;
}

const TRANSITORIOS = new Set([429, 502, 503, 504]);
const esperar = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** GET/POST com timeout, que só devolve dados que passaram pelo esquema. */
export async function buscarJson<T extends z.ZodType>(
  url: string,
  opcoes: OpcoesJson<T>,
): Promise<z.infer<T>> {
  const { fonte, esquema, buscar = fetch, init = {}, timeoutMs = 10_000 } = opcoes;
  const { tentativas = 1, esperaMs = 5_000 } = opcoes;
  let resposta: Response | undefined;
  for (let i = 0; i < tentativas; i++) {
    if (i > 0) await esperar(esperaMs * 2 ** (i - 1));
    try {
      resposta = await buscar(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (erro) {
      if (i === tentativas - 1) {
        throw new ErroIntegracao(fonte, 0, erro instanceof Error ? erro.message : 'sem resposta');
      }
      continue;
    }
    if (!TRANSITORIOS.has(resposta.status)) break;
  }
  if (!resposta) throw new ErroIntegracao(fonte, 0, 'sem resposta');
  if (!resposta.ok) {
    throw new ErroIntegracao(fonte, resposta.status, `HTTP ${String(resposta.status)}`);
  }
  const corpo: unknown = await resposta.json().catch(() => undefined);
  const resultado = esquema.safeParse(corpo);
  if (!resultado.success) {
    throw new ErroIntegracao(fonte, resposta.status, 'resposta fora do formato esperado');
  }
  return resultado.data;
}
