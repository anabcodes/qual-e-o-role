/** O USDC tem 6 casas decimais: 1 USDC = 1_000_000 unidades. */
export const USDC_DECIMAIS = 6;

const FATOR = 10n ** BigInt(USDC_DECIMAIS);
const FORMATO = /^(\d+)(?:\.(\d{1,6}))?$/;

/**
 * Converte um valor em USDC escrito em texto ("0.01") para unidades inteiras (10000n).
 * Usa bigint para nunca perder precisão com ponto flutuante.
 */
export function usdcParaUnidades(valor: string): bigint {
  const partes = FORMATO.exec(valor);
  if (!partes) {
    throw new Error(`Valor USDC inválido: "${valor}"`);
  }
  const [, inteiro = '0', fracao = ''] = partes;
  return BigInt(inteiro) * FATOR + BigInt(fracao.padEnd(USDC_DECIMAIS, '0'));
}

/** Converte unidades inteiras (10000n) de volta para texto em USDC ("0.01"). */
export function unidadesParaUsdc(unidades: bigint): string {
  if (unidades < 0n) {
    throw new Error(`Quantidade de unidades negativa: ${unidades.toString()}`);
  }
  const inteiro = unidades / FATOR;
  const fracao = (unidades % FATOR).toString().padStart(USDC_DECIMAIS, '0').replace(/0+$/, '');
  return fracao === '' ? inteiro.toString() : `${inteiro.toString()}.${fracao}`;
}
