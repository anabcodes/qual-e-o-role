/** Configuração do seller, lida das variáveis de ambiente (Lambda ou servidor local). */
export interface ConfigSeller {
  /** Endereço que recebe os pagamentos. */
  payTo: string;
  facilitadorUrl: string;
  /** Contato do User-Agent (e-mail ou site), exigido pela MET Norway e pela Wikimedia. */
  contato: string;
  /** Tabela do cache no DynamoDB. Sem ela (servidor local), o cache fica na memória. */
  tabelaCache?: string;
}

const ENDERECO = /^0x[0-9a-fA-F]{40}$/;
const ENDERECO_ZERO = `0x${'0'.repeat(40)}`;
/** Placeholder do synth do CDK (`infra/lib/config.ts`): nunca serve como contato de verdade. */
const CONTATO_DO_SYNTH = 'contato@exemplo.com';

export const FACILITADOR_PADRAO = 'https://x402.org/facilitator';

export function nomeDoUserAgent(contato: string): string {
  return `QualEORole/1.0 (${contato})`;
}

/**
 * Lê e valida a configuração. Recusa subir com o endereço zero (o placeholder do synth), que
 * queimaria os pagamentos, e sem um contato real no User-Agent (termos da MET Norway).
 */
export function lerConfig(env: Record<string, string | undefined>): ConfigSeller {
  const payTo = env.SELLER_PAY_TO?.trim() ?? '';
  if (!ENDERECO.test(payTo)) {
    throw new Error('SELLER_PAY_TO precisa ser um endereço 0x com 40 dígitos hexadecimais.');
  }
  if (payTo.toLowerCase() === ENDERECO_ZERO) {
    throw new Error('SELLER_PAY_TO é o endereço zero (placeholder do synth): informe a carteira.');
  }
  const contato = env.CONTATO_USER_AGENT?.trim() ?? '';
  if (contato === '' || contato === CONTATO_DO_SYNTH) {
    throw new Error('CONTATO_USER_AGENT precisa ter um contato real (e-mail ou site).');
  }
  const tabelaCache = env.TABELA_CACHE?.trim();
  const facilitadorUrl = env.FACILITADOR_URL?.trim() ?? '';
  return {
    payTo,
    facilitadorUrl: facilitadorUrl === '' ? FACILITADOR_PADRAO : facilitadorUrl,
    contato,
    ...(tabelaCache ? { tabelaCache } : {}),
  };
}
