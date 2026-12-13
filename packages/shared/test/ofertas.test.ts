import { describe, expect, it } from 'vitest';
import { ROTAS_PAGAS, TETO_PADRAO_USDC, usdcParaUnidades } from '../src/index.js';

describe('ROTAS_PAGAS', () => {
  it('tem as três rotas com os preços combinados', () => {
    expect(ROTAS_PAGAS.map((r) => [r.caminho, r.precoUsdc])).toEqual([
      ['/agenda/cotacoes', '0.01'],
      ['/bilheteria/cotacoes', '0.03'],
      ['/mobilidade/tempo-de-trajeto', '0.02'],
    ]);
  });

  it('tem preços válidos em USDC', () => {
    for (const rota of ROTAS_PAGAS) {
      expect(usdcParaUnidades(rota.precoUsdc)).toBeGreaterThan(0n);
    }
  });
});

describe('TETO_PADRAO_USDC', () => {
  it('é 0,05 USDC', () => {
    expect(usdcParaUnidades(TETO_PADRAO_USDC)).toBe(50_000n);
  });
});
