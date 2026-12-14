import { REDE_X402, USDC_BASE_SEPOLIA } from '@projeto/shared';
import type { PaymentRequirements } from '@x402/core/types';

/** As rotas pagas do seller (P6). Nenhuma outra URL é comprada. */
export const ROTAS_PAGAS = ['/lugar/ficha', '/lugar/guia', '/clima-e-ceu'] as const;

/** Limite por compra, independente do teto: nenhuma rota do produto custa mais que isso. */
export const MAXIMO_POR_COMPRA = 1_000_000;
/** Prazo máximo que aceitamos para a autorização de pagamento ficar válida. */
const PRAZO_MAXIMO_S = 600;
/** Domínio EIP-712 do USDC na Base Sepolia: assinar com outro seria assinar para outro contrato. */
const DOMINIO_USDC = { name: 'USDC', version: '2' };

export interface Regras {
  /** Endereços base dos sellers permitidos (SELLERS_PERMITIDOS). */
  sellers: readonly string[];
  /** O único destinatário aceito (SELLER_PAY_TO). */
  payTo: string;
}

export type Decisao<T> = { ok: true; valor: T } | { ok: false; motivo: string };

/** A URL tem de ser de um seller permitido e de uma das rotas pagas. */
export function validarUrl(url: string, regras: Regras): Decisao<URL> {
  let alvo: URL;
  try {
    alvo = new URL(url);
  } catch {
    return { ok: false, motivo: 'URL inválida.' };
  }
  for (const base of regras.sellers) {
    const permitido = new URL(base);
    const prefixo = permitido.pathname.replace(/\/+$/, '');
    if (alvo.origin !== permitido.origin || !alvo.pathname.startsWith(`${prefixo}/`)) continue;
    const rota = alvo.pathname.slice(prefixo.length);
    if (alvo.username || alvo.password || alvo.hash) break;
    if ((ROTAS_PAGAS as readonly string[]).includes(rota)) return { ok: true, valor: alvo };
    return { ok: false, motivo: `A rota ${rota} não é uma das rotas pagas do seller.` };
  }
  return { ok: false, motivo: 'Seller não permitido.' };
}

/**
 * Escolhe, entre as ofertas do 402, a que passa em todas as regras (RF-31): esquema `exact`, rede
 * Base Sepolia, ativo USDC de teste com o domínio certo, destinatário permitido, valor inteiro
 * positivo e abaixo do limite por compra. O saldo é conferido depois, na reserva.
 */
export function escolherOferta(
  ofertas: readonly PaymentRequirements[],
  regras: Regras,
): Decisao<PaymentRequirements> {
  let motivo = 'O seller não fez nenhuma oferta.';
  for (const oferta of ofertas) {
    const problema = problemaDaOferta(oferta, regras);
    if (!problema) return { ok: true, valor: oferta };
    motivo = problema;
  }
  return { ok: false, motivo };
}

function problemaDaOferta(oferta: PaymentRequirements, regras: Regras): string | undefined {
  if (oferta.scheme !== 'exact') return `Esquema ${oferta.scheme} não aceito.`;
  if (oferta.network !== REDE_X402) return `Rede ${oferta.network} não aceita (só Base Sepolia).`;
  if (oferta.asset.toLowerCase() !== USDC_BASE_SEPOLIA.toLowerCase()) {
    return 'Ativo não aceito (só USDC de teste).';
  }
  if (oferta.payTo.toLowerCase() !== regras.payTo.toLowerCase()) {
    return 'Destinatário do pagamento não é o seller permitido.';
  }
  if (!/^[1-9]\d{0,15}$/.test(oferta.amount)) return 'Valor da oferta inválido.';
  if (Number(oferta.amount) > MAXIMO_POR_COMPRA) return 'Valor acima do limite por compra.';
  if (oferta.maxTimeoutSeconds <= 0 || oferta.maxTimeoutSeconds > PRAZO_MAXIMO_S) {
    return 'Prazo do pagamento fora do aceito.';
  }
  const { name, version } = oferta.extra;
  if (name !== DOMINIO_USDC.name || version !== DOMINIO_USDC.version) {
    return 'Domínio de assinatura do USDC inesperado.';
  }
  return undefined;
}
