import { describe, expect, it } from 'vitest';
import { agente, api, pagamento } from '../src/handlers.js';

describe('handlers do buyer', () => {
  it('a api exige a configuração do ambiente', async () => {
    await expect(api({ routeKey: 'GET /config' })).rejects.toThrow('não configurada');
  });

  it('o agente recusa um evento inválido antes de ler a configuração', async () => {
    await expect(agente({ tarefaId: 'tarefa-123', mensagem: 'oi', teto: 1 })).rejects.toThrow(
      'Evento do agente inválido.',
    );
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
