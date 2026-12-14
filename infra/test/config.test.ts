import { describe, expect, it } from 'vitest';
import { CONTATO_DO_SYNTH, lerConfig, PAY_TO_DO_SYNTH } from '../lib/config.js';

const BASE = {
  modeloId: 'us.anthropic.claude-haiku-4-5-20251001-v1:0',
  facilitadorUrl: 'https://x402.org/facilitator',
};
const de =
  (valores: Record<string, unknown>) =>
  (chave: string): unknown =>
    valores[chave];

describe('lerConfig', () => {
  it('no synth, usa os placeholders e deixa o CloudFront desligado', () => {
    expect(lerConfig(de(BASE), false)).toEqual({
      ...BASE,
      sellerPayTo: PAY_TO_DO_SYNTH,
      contatoUserAgent: CONTATO_DO_SYNTH,
      cloudfront: false,
    });
  });

  it('pela CLI, exige o endereço do seller e o contato', () => {
    expect(() => lerConfig(de(BASE), true)).toThrow('sellerPayTo');
    expect(() => lerConfig(de({ ...BASE, sellerPayTo: `0x${'a'.repeat(40)}` }), true)).toThrow(
      'contatoUserAgent',
    );
  });

  it('aceita o CloudFront como booleano (cdk.json) ou texto (-c cloudfront=true)', () => {
    expect(lerConfig(de({ ...BASE, cloudfront: true }), false).cloudfront).toBe(true);
    expect(lerConfig(de({ ...BASE, cloudfront: 'true' }), false).cloudfront).toBe(true);
    expect(lerConfig(de({ ...BASE, cloudfront: 'false' }), false).cloudfront).toBe(false);
  });

  it('recusa um endereço de seller inválido e um modelo vazio', () => {
    expect(() => lerConfig(de({ ...BASE, sellerPayTo: '0x123' }), false)).toThrow('0x');
    expect(() => lerConfig(de({ ...BASE, modeloId: '' }), false)).toThrow('modeloId');
  });
});
