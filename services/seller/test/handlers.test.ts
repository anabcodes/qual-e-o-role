import { describe, expect, it } from 'vitest';
import { api, carga } from '../src/handlers.js';

describe('handlers provisórios do seller', () => {
  it('a api responde 501 sem devolver dado', async () => {
    const resposta = await api();
    expect(resposta.statusCode).toBe(501);
    expect(JSON.parse(resposta.body)).toEqual({ erro: 'nao_implementado', parte: 'seller/api' });
  });

  it('a carga falha em vez de gravar qualquer coisa', async () => {
    await expect(carga()).rejects.toThrow('não implementado');
  });
});
