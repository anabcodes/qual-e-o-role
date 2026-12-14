import { describe, expect, it } from 'vitest';
import { api } from '../src/handlers.js';

describe('handlers do seller (provisórios)', () => {
  it('a api responde 501 até o P6', async () => {
    const resposta = await api();
    expect(resposta.statusCode).toBe(501);
    expect(JSON.parse(resposta.body)).toEqual({ erro: 'Ainda não implementado (passo P6).' });
  });
});
