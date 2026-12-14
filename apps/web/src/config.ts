/** O config.json que o site lê ao abrir: local em public/, na AWS gerado pelo CDK (P10). */
export interface ConfigDoSite {
  api: string;
  seller: string;
  auth:
    | { modo: 'cognito'; userPoolId: string; clienteId: string }
    /** Login que existe só no servidor local do buyer (npm run local -w services/buyer). */
    | { modo: 'local' };
}

function texto(valor: unknown): valor is string {
  return typeof valor === 'string' && valor.trim() !== '';
}

export function lerConfigDoSite(valor: unknown): ConfigDoSite {
  const invalido = new Error('O config.json do site está incompleto.');
  if (typeof valor !== 'object' || valor === null) throw invalido;
  const { api, seller, auth } = valor as Record<string, unknown>;
  if (!texto(api) || !texto(seller) || typeof auth !== 'object' || auth === null) throw invalido;
  const { modo, userPoolId, clienteId } = auth as Record<string, unknown>;
  if (modo === 'local') return { api, seller, auth: { modo } };
  if (modo === 'cognito' && texto(userPoolId) && texto(clienteId)) {
    return { api, seller, auth: { modo, userPoolId, clienteId } };
  }
  throw invalido;
}

export async function carregarConfig(buscar: typeof fetch = fetch): Promise<ConfigDoSite> {
  const resposta = await buscar('/config.json', { cache: 'no-store' });
  if (!resposta.ok) throw new Error('Não achei o config.json do site.');
  return lerConfigDoSite(await resposta.json());
}
