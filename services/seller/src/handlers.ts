// Handlers provisórios: existem para a infra (P4) ter o que empacotar.
// A lógica de verdade chega no P5. Nenhum deles devolve dado: só "não implementado".

export interface RespostaHttp {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

function naoImplementado(parte: string): RespostaHttp {
  return {
    statusCode: 501,
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ erro: 'nao_implementado', parte }),
  };
}

/** Rotas HTTP do seller: catálogo gratuito e as três rotas pagas (x402). */
export function api(): Promise<RespostaHttp> {
  return Promise.resolve(naoImplementado('seller/api'));
}

/** Carga agendada do banco (Viator diária, OSM semanal). */
export function carga(): Promise<never> {
  return Promise.reject(new Error('seller/carga: não implementado'));
}
