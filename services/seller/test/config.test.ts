import { describe, expect, it, vi } from 'vitest';
import { RepositorioDynamo } from '../src/banco/dynamo.js';
import { RepositorioMemoria } from '../src/banco/memoria.js';
import { configurar } from '../src/config.js';
import { carga } from '../src/handlers.js';

describe('configurar', () => {
  it('local: banco em memória, sem chave quando o .env tem o placeholder', async () => {
    const cfg = await configurar({
      VIATOR_API_KEY: 'troque-aqui',
      TOMTOM_API_KEY: ' ',
      SELLER_PAY_TO: '0xabc',
    });
    expect(cfg.deps.repo).toBeInstanceOf(RepositorioMemoria);
    expect(cfg.deps.viator).toBeNull();
    expect(cfg.deps.tomtom).toBeNull();
    expect(cfg.deps.limiteDiarioTomTom).toBe(2000);
    expect(cfg.facilitadorUrl).toBe('https://x402.org/facilitator');
    expect(cfg.payTo).toBe('0xabc');
  });

  it('Lambda: DynamoDB e chaves lidas do Secrets Manager pelo ARN', async () => {
    const lerSegredo = vi.fn((arn: string) =>
      Promise.resolve(arn.endsWith('viator') ? 'chave-v' : 'chave-t'),
    );
    const cfg = await configurar(
      {
        TABELA_CATALOGO: 'Catalogo',
        VIATOR_SECRET_ARN: 'arn:segredo:viator',
        TOMTOM_SECRET_ARN: 'arn:segredo:tomtom',
        TOMTOM_LIMITE_DIARIO: '1500',
        FACILITADOR_URL: 'https://outro',
      },
      { lerSegredo },
    );
    expect(cfg.deps.repo).toBeInstanceOf(RepositorioDynamo);
    expect(cfg.deps.viator).not.toBeNull();
    expect(cfg.deps.tomtom).not.toBeNull();
    expect(cfg.deps.limiteDiarioTomTom).toBe(1500);
    expect(cfg.facilitadorUrl).toBe('https://outro');
    expect(lerSegredo).toHaveBeenCalledTimes(2);
  });
});

describe('handler de carga', () => {
  it('recusa fonte desconhecida e a carga da Viator sem chave', async () => {
    await expect(carga({ fonte: 'x' }, {})).rejects.toThrow('fonte desconhecida');
    await expect(carga({ fonte: 'viator' }, {})).rejects.toThrow('chave da Viator');
  });
});
