/**
 * Pontos de entrada das Lambdas do buyer. Por enquanto só existem para o CDK empacotar as
 * funções (P4): o pagamento chega no P7, o agente no P8 e a api no P9.
 */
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

export function agente(): Promise<never> {
  return Promise.reject(new Error('Ainda não implementado (passo P8).'));
}

export function pagamento(): Promise<never> {
  return Promise.reject(new Error('Ainda não implementado (passo P7).'));
}
