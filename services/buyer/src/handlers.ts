/**
 * Pontos de entrada das Lambdas do buyer. O pagamento chegou no P7, o agente no P8; a api chega
 * no P9.
 */
export { pagamento } from './carteira/lambda.js';
export { agente } from './agente/lambda.js';

export interface RespostaHttp {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export function api(): Promise<RespostaHttp> {
  return Promise.resolve({
    statusCode: 501,
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ erro: 'Ainda não implementado (passo P9).' }),
  });
}
