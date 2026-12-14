import { criarSeller, type Seller } from './app.js';
import { lerConfig } from './config.js';
import type { Requisicao } from './requisicao.js';

/** O evento do API Gateway (HTTP API, formato 2.0), só com o que o seller usa. */
export interface EventoHttp {
  rawPath: string;
  rawQueryString?: string;
  headers?: Record<string, string | undefined>;
  queryStringParameters?: Record<string, string | undefined>;
  requestContext: { http: { method: string }; domainName?: string };
}

export interface RespostaHttp {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export function paraRequisicao(evento: EventoHttp): Requisicao {
  const cabecalhos: Record<string, string> = {};
  for (const [nome, valor] of Object.entries(evento.headers ?? {})) {
    if (valor !== undefined) cabecalhos[nome.toLowerCase()] = valor;
  }
  const query: Record<string, string> = {};
  for (const [nome, valor] of Object.entries(evento.queryStringParameters ?? {})) {
    if (valor !== undefined) query[nome] = valor;
  }
  const host = evento.requestContext.domainName ?? cabecalhos.host ?? 'localhost';
  const busca = evento.rawQueryString ? `?${evento.rawQueryString}` : '';
  return {
    metodo: evento.requestContext.http.method.toUpperCase(),
    caminho: evento.rawPath,
    url: `https://${host}${evento.rawPath}${busca}`,
    query,
    cabecalhos,
  };
}

let seller: Seller | undefined;

/**
 * Lambda do seller. A configuração é lida na primeira chamada: sem a carteira ou o contato, a
 * função falha em vez de cobrar para o endereço zero.
 */
export async function api(evento: EventoHttp): Promise<RespostaHttp> {
  seller ??= criarSeller(lerConfig(process.env));
  const resposta = await seller(paraRequisicao(evento));
  return { statusCode: resposta.status, headers: resposta.cabecalhos, body: resposta.corpo };
}
