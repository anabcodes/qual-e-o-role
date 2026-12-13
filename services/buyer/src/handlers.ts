// Handlers provisórios: existem para a infra (P4) ter o que empacotar.
// A lógica de verdade chega nos passos P6 (pagamento), P7 (agente) e P8 (api).

export interface RespostaHttp {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

/** Rotas HTTP do buyer, atrás do token do Cognito: /tarefas e /config/teto. */
export function api(): Promise<RespostaHttp> {
  return Promise.resolve({
    statusCode: 501,
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ erro: 'nao_implementado', parte: 'buyer/api' }),
  });
}

/** Agente autônomo (Strands + Bedrock), iniciado de forma assíncrona pela api. */
export function agente(): Promise<never> {
  return Promise.reject(new Error('buyer/agente: não implementado'));
}

/** Única função que pode assinar com a chave da carteira (KMS). */
export function pagamento(): Promise<never> {
  return Promise.reject(new Error('buyer/pagamento: não implementado'));
}
