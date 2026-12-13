import type { FacilitatorClient } from '@x402/core/server';
import { describe, expect, it, vi } from 'vitest';
import { criarApp, REDE } from '../src/http/app.js';
import { ErroIntegracao } from '../src/integracoes/http.js';
import { ErroDeEntrada, type Seller } from '../src/servicos.js';

const PAY_TO = '0x000000000000000000000000000000000000dEaD';

/** Facilitador falso: anuncia o esquema "exact" na Base Sepolia e nunca é chamado para pagar. */
function facilitadorFalso(): FacilitatorClient {
  return {
    getSupported: vi.fn().mockResolvedValue({
      kinds: [{ x402Version: 2, scheme: 'exact', network: REDE }],
      extensions: [],
      signers: {},
    }),
    verify: vi.fn(),
    settle: vi.fn(),
  };
}

function montar(seller: Partial<Record<keyof Seller, unknown>> = {}) {
  const s = {
    agenda: vi.fn(),
    bilheteria: vi.fn(),
    trajeto: vi.fn(),
    ofertas: vi.fn().mockResolvedValue({ ofertas: [] }),
    clima: vi.fn().mockResolvedValue({ tipo: 'previsao' }),
    pontos: vi.fn().mockResolvedValue({ lugares: [] }),
    proximas: vi.fn().mockResolvedValue({ lugares: [] }),
    ...seller,
  };
  const facilitador = facilitadorFalso();
  const app = criarApp({ seller: s as unknown as Seller, payTo: PAY_TO, facilitador });
  return { app, s, facilitador };
}

interface Oferta {
  x402Version: number;
  accepts: { scheme: string; network: string; amount: string; payTo: string }[];
}
const lerOferta = (r: Response): Oferta =>
  JSON.parse(
    Buffer.from(r.headers.get('payment-required') ?? '', 'base64').toString('utf8'),
  ) as Oferta;

describe('rotas pagas (x402 v2, RNF05)', () => {
  it.each([
    ['/agenda/cotacoes?atracao=P1&de=2027-01-10&ate=2027-01-12', '10000'],
    ['/bilheteria/cotacoes?atracao=P1&data=2027-01-10&grupo=ADULT:2', '30000'],
    ['/mobilidade/tempo-de-trajeto?origem=-27.59,-48.54&destino=-27.6,-48.5&meio=carro', '20000'],
  ])('%s sem pagamento: 402 com a oferta, e o dado não é gerado', async (caminho, valor) => {
    const { app, s } = montar();
    const r = await app.request(caminho);
    expect(r.status).toBe(402);
    const oferta = lerOferta(r);
    expect(oferta.x402Version).toBe(2);
    expect(oferta.accepts[0]).toMatchObject({
      scheme: 'exact',
      network: 'eip155:84532',
      amount: valor,
      payTo: PAY_TO,
    });
    expect(s.agenda).not.toHaveBeenCalled();
    expect(s.bilheteria).not.toHaveBeenCalled();
    expect(s.trajeto).not.toHaveBeenCalled();
  });

  it('entrada inválida responde 400 antes de pedir pagamento', async () => {
    const { app } = montar();
    const r = await app.request('/agenda/cotacoes?atracao=P1&de=10/01/2027');
    expect(r.status).toBe(400);
    expect(r.headers.get('payment-required')).toBeNull();
    const corpo = (await r.json()) as { erro: string; detalhes: string[] };
    expect(corpo.erro).toBe('entrada_invalida');
    expect(corpo.detalhes.join(' ')).toContain('de:');
  });

  it('pagamento inválido não libera o dado', async () => {
    const { app, s } = montar();
    const r = await app.request('/agenda/cotacoes?atracao=P1&de=2027-01-10&ate=2027-01-12', {
      headers: { 'payment-signature': Buffer.from('{"lixo":true}').toString('base64') },
    });
    expect(r.status).toBe(402);
    expect(s.agenda).not.toHaveBeenCalled();
  });
});

describe('rotas gratuitas', () => {
  it('ofertas, clima, pontos e perto de mim respondem 200 sem pagamento', async () => {
    const { app, s } = montar();
    for (const caminho of [
      '/ofertas',
      '/clima?lat=-27.6&lon=-48.5&data=2027-01-10',
      '/pontos?cidade=florianopolis-sc',
      '/cidades/proximas?lat=-27.6&lon=-48.5',
    ]) {
      expect((await app.request(caminho)).status).toBe(200);
    }
    expect(s.clima).toHaveBeenCalledWith({ lat: -27.6, lon: -48.5, data: '2027-01-10' });
    expect(s.pontos).toHaveBeenCalledWith('florianopolis-sc');
    expect(s.proximas).toHaveBeenCalledWith(-27.6, -48.5);
  });

  it('clima com latitude fora da faixa: 400', async () => {
    const { app } = montar();
    expect((await app.request('/clima?lat=-200&lon=0&data=2027-01-10')).status).toBe(400);
  });
});

describe('erros', () => {
  it('ErroDeEntrada vira o status dele; falha de integração vira 502; o resto, 500', async () => {
    const { app } = montar({
      pontos: vi.fn().mockRejectedValue(new ErroDeEntrada(404, 'Cidade não encontrada: x-sc')),
      clima: vi.fn().mockRejectedValue(new ErroIntegracao('open-meteo', 0, 'timeout')),
      proximas: vi.fn().mockRejectedValue(new Error('inesperado')),
    });
    const silencio = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const nao = await app.request('/pontos?cidade=x-sc');
    expect(nao.status).toBe(404);
    expect(await nao.json()).toEqual({ erro: 'Cidade não encontrada: x-sc' });
    const integracao = await app.request('/clima?lat=0&lon=0&data=2027-01-10');
    expect(integracao.status).toBe(502);
    expect(await integracao.json()).toEqual({
      erro: 'Falha ao consultar open-meteo. Tente de novo.',
    });
    expect((await app.request('/cidades/proximas?lat=0&lon=0')).status).toBe(500);
    silencio.mockRestore();
  });

  it.each(['troque-aqui', `0x${'0'.repeat(40)}`])(
    'sem um payTo válido (%s), o servidor não sobe',
    (payTo) => {
      expect(() =>
        criarApp({
          seller: undefined as unknown as Seller,
          payTo,
          facilitador: facilitadorFalso(),
        }),
      ).toThrow('SELLER_PAY_TO');
    },
  );
});
