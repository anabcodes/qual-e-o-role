import { describe, expect, it } from 'vitest';
import { unidadesParaUsdc, usdcParaUnidades } from '../src/index.js';

describe('usdcParaUnidades', () => {
  it.each([
    ['0.01', 10_000n],
    ['0.03', 30_000n],
    ['0.05', 50_000n],
    ['1', 1_000_000n],
    ['12.345678', 12_345_678n],
    ['0', 0n],
  ])('converte "%s" em %s unidades', (valor, esperado) => {
    expect(usdcParaUnidades(valor)).toBe(esperado);
  });

  it.each(['', '-1', '0.1234567', '1,5', 'abc', '.5', '1.'])(
    'recusa o valor inválido "%s"',
    (valor) => {
      expect(() => usdcParaUnidades(valor)).toThrow('Valor USDC inválido');
    },
  );
});

describe('unidadesParaUsdc', () => {
  it.each([
    [10_000n, '0.01'],
    [1_000_000n, '1'],
    [12_345_678n, '12.345678'],
    [0n, '0'],
  ])('converte %s unidades em "%s"', (unidades, esperado) => {
    expect(unidadesParaUsdc(unidades)).toBe(esperado);
  });

  it('recusa valores negativos', () => {
    expect(() => unidadesParaUsdc(-1n)).toThrow('negativa');
  });

  it('é o inverso de usdcParaUnidades', () => {
    for (const valor of ['0.01', '0.02', '0.03', '0.05', '7.5']) {
      expect(unidadesParaUsdc(usdcParaUnidades(valor))).toBe(valor);
    }
  });
});
