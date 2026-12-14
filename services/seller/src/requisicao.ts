import type { Posicao } from './geo.js';

/** A requisição HTTP, igual para a Lambda e o servidor local. Cabeçalhos em minúsculas. */
export interface Requisicao {
  metodo: string;
  caminho: string;
  url: string;
  query: Record<string, string>;
  cabecalhos: Record<string, string>;
}

export interface Resposta {
  status: number;
  cabecalhos: Record<string, string>;
  corpo: string;
}

export function json(
  status: number,
  corpo: unknown,
  cabecalhos: Record<string, string> = {},
): Resposta {
  return {
    status,
    cabecalhos: { 'content-type': 'application/json; charset=utf-8', ...cabecalhos },
    corpo: JSON.stringify(corpo),
  };
}

export type Validacao<T> = { ok: true; valor: T } | { ok: false; erro: string };

const NUMERO = /^-?\d{1,3}(\.\d+)?$/;

/** Lê `lat` e `lon` da query. Antes de cobrar: um pedido inválido nunca recebe o 402. */
export function lerPosicao(query: Record<string, string>): Validacao<Posicao> {
  const { lat, lon } = query;
  if (!lat || !lon || !NUMERO.test(lat) || !NUMERO.test(lon)) {
    return { ok: false, erro: 'Informe lat e lon em graus decimais (por exemplo, lat=-20.4537).' };
  }
  const posicao = { lat: Number(lat), lon: Number(lon) };
  if (Math.abs(posicao.lat) > 90 || Math.abs(posicao.lon) > 180) {
    return { ok: false, erro: 'lat vai de -90 a 90 e lon de -180 a 180.' };
  }
  return { ok: true, valor: posicao };
}

export function lerLugar(
  query: Record<string, string>,
): Validacao<{ nome: string; posicao: Posicao }> {
  const nome = query.nome?.trim() ?? '';
  if (nome.length < 2 || nome.length > 120) {
    return { ok: false, erro: 'Informe o nome do lugar (de 2 a 120 caracteres).' };
  }
  const posicao = lerPosicao(query);
  return posicao.ok ? { ok: true, valor: { nome, posicao: posicao.valor } } : posicao;
}
