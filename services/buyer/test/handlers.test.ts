import { describe, expect, it } from 'vitest';
import { agente, api, pagamento } from '../src/handlers.js';

describe('handlers do buyer (provisórios)', () => {
  it('a api responde 501 até o P9', async () => {
    const resposta = await api();
    expect(resposta.statusCode).toBe(501);
  });

  it('o agente e o pagamento falham até os passos deles', async () => {
    await expect(agente()).rejects.toThrow('P8');
    await expect(pagamento()).rejects.toThrow('P7');
  });
});
