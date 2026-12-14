/**
 * Ponto de entrada das Lambdas do seller. Por enquanto só existe para o CDK empacotar a função
 * (P4): as rotas de verdade chegam no P6.
 */
export interface RespostaHttp {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export function naoImplementado(passo: string): RespostaHttp {
  return {
    statusCode: 501,
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ erro: `Ainda não implementado (passo ${passo}).` }),
  };
}

export function api(): Promise<RespostaHttp> {
  return Promise.resolve(naoImplementado('P6'));
}
