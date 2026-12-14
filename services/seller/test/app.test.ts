import {
  decodePaymentRequiredHeader,
  decodePaymentResponseHeader,
  encodePaymentSignatureHeader,
} from '@x402/core/http';
import type { FacilitatorClient } from '@x402/core/server';
import { describe, expect, it, vi } from 'vitest';
import { criarSeller } from '../src/app.js';
import { CacheEmMemoria } from '../src/cache.js';
import { api, paraRequisicao, type EventoHttp } from '../src/handlers.js';
import type { Requisicao } from '../src/requisicao.js';
import { CENARIOS, GRAVADO_EM, fetchGravado } from './ajuda.js';

const PAY_TO = '0x2222222222222222222222222222222222222222';
const PAGADOR = '0x3333333333333333333333333333333333333333';
const TRANSACAO = `0x${'ab'.repeat(32)}`;

/** Um facilitador falso: suporta o `exact` na Base Sepolia e aprova ou recusa conforme o teste. */
function facilitadorFalso(opcoes: { valido?: boolean; liquida?: boolean } = {}) {
  const { valido = true, liquida = true } = opcoes;
  return {
    getSupported: vi.fn(() =>
      Promise.resolve({
        kinds: [{ x402Version: 2, scheme: 'exact', network: 'eip155:84532' as const }],
        extensions: [],
        signers: {},
      }),
    ),
    verify: vi.fn(() =>
      Promise.resolve(
        valido
          ? { isValid: true, payer: PAGADOR }
          : { isValid: false, invalidReason: 'insufficient_funds', payer: PAGADOR },
      ),
    ),
    settle: vi.fn(() =>
      Promise.resolve(
        liquida
          ? {
              success: true,
              transaction: TRANSACAO,
              network: 'eip155:84532' as const,
              payer: PAGADOR,
            }
          : {
              success: false,
              errorReason: 'transaction_failed',
              transaction: '',
              network: 'eip155:84532' as const,
            },
      ),
    ),
  } satisfies FacilitatorClient;
}

function montar(opcoes: Parameters<typeof facilitadorFalso>[0] = {}, fetch = fetchGravado().fetch) {
  const facilitador = facilitadorFalso(opcoes);
  const seller = criarSeller(
    { payTo: PAY_TO, facilitadorUrl: 'https://facilitador.example', contato: 'teste' },
    { facilitador, fetch, cache: new CacheEmMemoria(), agora: () => GRAVADO_EM },
  );
  return { seller, facilitador };
}

function pedido(caminho: string, query: Record<string, string> = {}, cabecalhos = {}): Requisicao {
  const busca = new URLSearchParams(query).toString();
  return {
    metodo: 'GET',
    caminho,
    url: `https://seller.example${caminho}${busca ? `?${busca}` : ''}`,
    query,
    cabecalhos: { accept: 'application/json', ...cabecalhos },
  };
}

const DO_PARQUE = {
  nome: CENARIOS.parque.nome,
  lat: CENARIOS.parque.posicao.lat.toString(),
  lon: CENARIOS.parque.posicao.lon.toString(),
};

/** Pede sem pagar, lê a oferta do 402 e devolve o cabeçalho de pagamento que a aceita. */
async function pagarPela(
  seller: ReturnType<typeof montar>['seller'],
  caminho: string,
  query: Record<string, string>,
) {
  const oferta = await seller(pedido(caminho, query));
  const exigido = decodePaymentRequiredHeader(oferta.cabecalhos['payment-required'] ?? '');
  const [aceito] = exigido.accepts;
  if (!aceito) throw new Error('402 sem oferta');
  const assinatura = encodePaymentSignatureHeader({
    x402Version: 2,
    resource: exigido.resource,
    accepted: aceito,
    payload: { signature: '0xassinatura', authorization: { from: PAGADOR } },
  });
  return seller(pedido(caminho, query, { 'payment-signature': assinatura }));
}

describe('catálogo grátis (RF-20, RF-22)', () => {
  it('responde sem pagamento e sem login', async () => {
    const { seller, facilitador } = montar();
    const resposta = await seller(pedido('/catalogo'));
    expect(resposta.status).toBe(200);
    expect(JSON.parse(resposta.corpo)).toMatchObject({ payTo: PAY_TO, rede: 'eip155:84532' });
    expect(facilitador.getSupported).not.toHaveBeenCalled();
  });

  it('rota desconhecida dá 404 e outro método dá 405', async () => {
    const { seller } = montar();
    expect((await seller(pedido('/nada'))).status).toBe(404);
    const post = await seller({ ...pedido('/clima-e-ceu'), metodo: 'POST' });
    expect(post.status).toBe(405);
    expect(post.cabecalhos.allow).toBe('GET');
  });
});

describe('rotas pagas com x402 v2 (RF-18, RF-19)', () => {
  it.each([
    ['/lugar/ficha', DO_PARQUE, '10000'],
    ['/lugar/guia', DO_PARQUE, '30000'],
    ['/clima-e-ceu', { lat: '-20.4695', lon: '-54.5462' }, '20000'],
  ])('sem pagamento, %s responde 402 com a oferta', async (caminho, query, unidades) => {
    const { seller, facilitador } = montar();
    const resposta = await seller(pedido(caminho, query));

    expect(resposta.status).toBe(402);
    const exigido = decodePaymentRequiredHeader(resposta.cabecalhos['payment-required'] ?? '');
    expect(exigido.x402Version).toBe(2);
    expect(exigido.accepts).toEqual([
      {
        scheme: 'exact',
        network: 'eip155:84532',
        asset: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
        amount: unidades,
        payTo: PAY_TO,
        maxTimeoutSeconds: 120,
        extra: { name: 'USDC', version: '2' },
      },
    ]);
    expect(exigido.resource.url).toContain(caminho);
    expect(facilitador.verify).not.toHaveBeenCalled();
  });

  it('pedido inválido responde 400 antes de qualquer cobrança', async () => {
    const { seller, facilitador } = montar();
    const resposta = await seller(pedido('/lugar/ficha', { nome: 'Parque' }));
    expect(resposta.status).toBe(400);
    expect(facilitador.getSupported).not.toHaveBeenCalled();
    expect((await seller(pedido('/clima-e-ceu', { lat: 'x' }))).status).toBe(400);
  });

  it('com pagamento válido, entrega o dado, liquida e devolve o recibo', async () => {
    const { seller, facilitador } = montar();
    const resposta = await pagarPela(seller, '/lugar/ficha', DO_PARQUE);

    expect(resposta.status).toBe(200);
    expect(JSON.parse(resposta.corpo)).toMatchObject({
      encontrado: true,
      dados: { wikidata: 'Q10345475' },
    });
    expect(facilitador.verify).toHaveBeenCalledTimes(1);
    expect(facilitador.settle).toHaveBeenCalledTimes(1);
    const recibo = decodePaymentResponseHeader(resposta.cabecalhos['payment-response'] ?? '');
    expect(recibo).toMatchObject({ success: true, transaction: TRANSACAO, payer: PAGADOR });
    expect(resposta.cabecalhos['cache-control']).toMatch(/private/);
  });

  it('o Clima e céu pago entrega a previsão', async () => {
    const { seller, facilitador } = montar();
    const resposta = await pagarPela(seller, '/clima-e-ceu', { lat: '-20.4695', lon: '-54.5462' });
    expect(resposta.status).toBe(200);
    expect(facilitador.settle).toHaveBeenCalledTimes(1);
  });

  it('sem informação na fonte, responde 404 e não liquida (RF-23)', async () => {
    const { seller, facilitador } = montar();
    const semArtigo = {
      nome: CENARIOS.semArtigo.nome,
      lat: CENARIOS.semArtigo.posicao.lat.toString(),
      lon: CENARIOS.semArtigo.posicao.lon.toString(),
    };
    const resposta = await pagarPela(seller, '/lugar/guia', semArtigo);

    expect(resposta.status).toBe(404);
    expect(JSON.parse(resposta.corpo)).toMatchObject({ encontrado: false });
    expect(facilitador.verify).toHaveBeenCalledTimes(1);
    expect(facilitador.settle).not.toHaveBeenCalled();
  });

  it('se a fonte falhar, responde 502 e não liquida', async () => {
    const semRede: typeof fetch = () => Promise.reject(new Error('fora do ar'));
    const { seller, facilitador } = montar({}, semRede);
    const resposta = await pagarPela(seller, '/clima-e-ceu', { lat: '1', lon: '2' });
    expect(resposta.status).toBe(502);
    expect(JSON.parse(resposta.corpo)).toEqual({
      erro: 'A fonte do dado não respondeu agora. Nada foi cobrado.',
    });
    expect(facilitador.settle).not.toHaveBeenCalled();
  });

  it('pagamento recusado pelo facilitador volta ao 402 sem buscar o dado', async () => {
    const { fetch, chamadas } = fetchGravado();
    const { seller, facilitador } = montar({ valido: false }, fetch);
    const resposta = await pagarPela(seller, '/lugar/ficha', DO_PARQUE);
    expect(resposta.status).toBe(402);
    expect(chamadas).toHaveLength(0);
    expect(facilitador.settle).not.toHaveBeenCalled();
  });

  it('se a liquidação falhar, o dado não é entregue', async () => {
    const { seller } = montar({ liquida: false });
    const resposta = await pagarPela(seller, '/lugar/ficha', DO_PARQUE);
    expect(resposta.status).toBe(402);
    expect(resposta.corpo).not.toContain('Q10345475');
  });

  it('facilitador fora do ar responde 502 e tenta de novo no pedido seguinte', async () => {
    const { seller, facilitador } = montar();
    const { FacilitatorResponseError } = await import('@x402/core/server');
    facilitador.getSupported.mockRejectedValueOnce(new FacilitatorResponseError('fora do ar'));

    const primeira = await seller(pedido('/clima-e-ceu', { lat: '1', lon: '2' }));
    expect(primeira.status).toBe(502);
    const segunda = await seller(pedido('/clima-e-ceu', { lat: '1', lon: '2' }));
    expect(segunda.status).toBe(402);
    expect(facilitador.getSupported).toHaveBeenCalledTimes(2);
  });

  it('um erro inesperado do x402 não vira resposta silenciosa', async () => {
    const { seller, facilitador } = montar();
    facilitador.getSupported.mockRejectedValueOnce(new Error('bug'));
    await expect(seller(pedido('/clima-e-ceu', { lat: '1', lon: '2' }))).rejects.toThrow(
      /Failed to initialize/,
    );
  });
});

describe('Lambda do seller', () => {
  const evento: EventoHttp = {
    rawPath: '/lugar/ficha',
    rawQueryString: 'nome=Parque&lat=1&lon=2',
    headers: { Accept: 'application/json', 'X-Vazio': undefined },
    queryStringParameters: { nome: 'Parque', lat: '1', lon: '2', vazio: undefined },
    requestContext: { http: { method: 'get' }, domainName: 'api.example' },
  };

  it('converte o evento do API Gateway na requisição do seller', () => {
    expect(paraRequisicao(evento)).toEqual({
      metodo: 'GET',
      caminho: '/lugar/ficha',
      url: 'https://api.example/lugar/ficha?nome=Parque&lat=1&lon=2',
      query: { nome: 'Parque', lat: '1', lon: '2' },
      cabecalhos: { accept: 'application/json' },
    });
    expect(
      paraRequisicao({ rawPath: '/catalogo', requestContext: { http: { method: 'GET' } } }).url,
    ).toBe('https://localhost/catalogo');
  });

  it('lê a configuração do ambiente e responde o catálogo', async () => {
    vi.stubEnv('SELLER_PAY_TO', PAY_TO);
    vi.stubEnv('CONTATO_USER_AGENT', 'https://exemplo.org/contato');
    vi.stubEnv('TABELA_CACHE', '');
    try {
      const resposta = await api({
        rawPath: '/catalogo',
        requestContext: { http: { method: 'GET' } },
      });
      expect(resposta.statusCode).toBe(200);
      expect(JSON.parse(resposta.body)).toMatchObject({ payTo: PAY_TO });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
