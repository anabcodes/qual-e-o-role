import { describe, expect, it } from 'vitest';
import { agente, api, pagamento } from '../src/handlers.js';

describe('handlers provisórios do buyer', () => {
  it('a api responde 501 sem criar tarefa', async () => {
    const resposta = await api();
    expect(resposta.statusCode).toBe(501);
    expect(JSON.parse(resposta.body)).toEqual({ erro: 'nao_implementado', parte: 'buyer/api' });
  });

  it('o agente e o pagamento falham em vez de agir', async () => {
    await expect(agente()).rejects.toThrow('não implementado');
    await expect(pagamento()).rejects.toThrow('não implementado');
  });
});
