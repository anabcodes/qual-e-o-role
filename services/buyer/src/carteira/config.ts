import type { Regras } from './politica.js';

export interface ConfigPagamento {
  tabelaOrcamento: string;
  chaveCarteiraId: string;
  regras: Regras;
}

const ENDERECO = /^0x[0-9a-fA-F]{40}$/;
const ENDERECO_ZERO = `0x${'0'.repeat(40)}`;

/**
 * Configuração da Lambda de pagamento, só do ambiente (CDK). Nada vem do agente: o teto fica no
 * orçamento, e o destinatário e os sellers permitidos ficam aqui.
 */
export function lerConfigPagamento(env: Record<string, string | undefined>): ConfigPagamento {
  const tabelaOrcamento = env.TABELA_ORCAMENTO?.trim() ?? '';
  const chaveCarteiraId = env.CHAVE_CARTEIRA_ID?.trim() ?? '';
  const payTo = env.SELLER_PAY_TO?.trim() ?? '';
  const sellers = (env.SELLERS_PERMITIDOS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');

  if (tabelaOrcamento === '') throw new Error('TABELA_ORCAMENTO não configurada.');
  if (chaveCarteiraId === '') throw new Error('CHAVE_CARTEIRA_ID não configurada.');
  if (!ENDERECO.test(payTo) || payTo.toLowerCase() === ENDERECO_ZERO) {
    throw new Error('SELLER_PAY_TO precisa ser o endereço da carteira do seller (não o zero).');
  }
  if (sellers.length === 0) throw new Error('SELLERS_PERMITIDOS não configurado.');
  for (const seller of sellers) {
    const url = new URL(seller);
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
      throw new Error(`Seller permitido sem HTTPS: ${seller}`);
    }
  }
  return { tabelaOrcamento, chaveCarteiraId, regras: { payTo, sellers } };
}
