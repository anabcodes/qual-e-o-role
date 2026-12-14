import { describe, expect, it } from 'vitest';
import { agente, api, pagamento } from '../src/handlers.js';

describe('handlers do buyer (provisórios)', () => {
  it('a api responde 501 até o P9', async () => {
    const resposta = await api();
    expect(resposta.statusCode).toBe(501);
  });

  it('o agente falha até o P8', async () => {
    await expect(agente()).rejects.toThrow('P8');
  });

  it('o pagamento recusa um pedido com campos além de tarefaId e url (RF-30)', async () => {
    await expect(
      pagamento({ tarefaId: 'tarefa-123', url: 'https://x/y', teto: 1 }),
    ).resolves.toEqual({
      estado: 'bloqueado',
      motivo: 'Campos não aceitos no pedido de compra: teto.',
    });
  });
});
