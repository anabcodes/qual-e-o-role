import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { afterEach, describe, expect, it } from 'vitest';
import { CacheDynamo, CacheEmMemoria, TAMANHO_MAXIMO } from '../src/cache.js';
import { FACILITADOR_PADRAO, lerConfig, nomeDoUserAgent } from '../src/config.js';
import { ClienteHttp, ErroDeFonte } from '../src/http.js';
import { catalogo, ofertaDaRota, OFERTAS } from '../src/ofertas.js';
import { lerLugar, lerPosicao } from '../src/requisicao.js';

const PAY_TO = '0x1111111111111111111111111111111111111111';

describe('configuração do seller', () => {
  const valida = { SELLER_PAY_TO: PAY_TO, CONTATO_USER_AGENT: 'https://exemplo.org/contato' };

  it('lê a carteira, o contato, o facilitador e a tabela', () => {
    expect(lerConfig(valida)).toEqual({
      payTo: PAY_TO,
      contato: 'https://exemplo.org/contato',
      facilitadorUrl: FACILITADOR_PADRAO,
    });
    expect(
      lerConfig({ ...valida, FACILITADOR_URL: 'https://f.example', TABELA_CACHE: 'Cache' }),
    ).toMatchObject({ facilitadorUrl: 'https://f.example', tabelaCache: 'Cache' });
    expect(nomeDoUserAgent('x@y.z')).toBe('QualEORole/1.0 (x@y.z)');
  });

  it('recusa o endereço zero do synth e endereços inválidos', () => {
    expect(() => lerConfig({ ...valida, SELLER_PAY_TO: `0x${'0'.repeat(40)}` })).toThrow(
      /endereço zero/,
    );
    expect(() => lerConfig({ ...valida, SELLER_PAY_TO: '0x123' })).toThrow(/40 dígitos/);
    expect(() => lerConfig({ CONTATO_USER_AGENT: 'a@b.c' })).toThrow(/SELLER_PAY_TO/);
  });

  it('recusa subir sem contato real no User-Agent', () => {
    expect(() => lerConfig({ SELLER_PAY_TO: PAY_TO })).toThrow(/CONTATO_USER_AGENT/);
    expect(() =>
      lerConfig({ SELLER_PAY_TO: PAY_TO, CONTATO_USER_AGENT: 'contato@exemplo.com' }),
    ).toThrow(/CONTATO_USER_AGENT/);
  });
});

describe('catálogo e ofertas', () => {
  it('publica as três ofertas com o preço em USDC e em unidades (RF-20)', () => {
    const publicado = catalogo(PAY_TO) as {
      rede: string;
      payTo: string;
      ofertas: { id: string; rota: string; preco: { usdc: string; unidades: string } }[];
    };
    expect(publicado.rede).toBe('eip155:84532');
    expect(publicado.payTo).toBe(PAY_TO);
    expect(publicado.ofertas.map((o) => [o.rota, o.preco])).toEqual([
      ['/lugar/ficha', { usdc: '0.01', unidades: '10000' }],
      ['/lugar/guia', { usdc: '0.03', unidades: '30000' }],
      ['/clima-e-ceu', { usdc: '0.02', unidades: '20000' }],
    ]);
  });

  it('a Ficha e o Guia concorrem; o Clima é complementar', () => {
    expect(ofertaDaRota('/lugar/ficha')?.concorreCom).toBe('guia');
    expect(ofertaDaRota('/lugar/guia')?.concorreCom).toBe('ficha');
    expect(ofertaDaRota('/clima-e-ceu')?.concorreCom).toBeUndefined();
    expect(ofertaDaRota('/outra')).toBeUndefined();
    expect(OFERTAS).toHaveLength(3);
  });
});

describe('validação do pedido', () => {
  it('aceita lat e lon em graus decimais', () => {
    expect(lerPosicao({ lat: '-20.4537', lon: '-54.5736' })).toEqual({
      ok: true,
      valor: { lat: -20.4537, lon: -54.5736 },
    });
  });

  it('recusa posição ausente, malformada ou fora do globo', () => {
    expect(lerPosicao({}).ok).toBe(false);
    expect(lerPosicao({ lat: '1e3', lon: '0' }).ok).toBe(false);
    expect(lerPosicao({ lat: '91', lon: '0' }).ok).toBe(false);
    expect(lerPosicao({ lat: '0', lon: '-181' }).ok).toBe(false);
  });

  it('exige o nome do lugar e uma posição válida', () => {
    expect(lerLugar({ nome: ' Parque ', lat: '1', lon: '2' })).toEqual({
      ok: true,
      valor: { nome: 'Parque', posicao: { lat: 1, lon: 2 } },
    });
    expect(lerLugar({ nome: 'x', lat: '1', lon: '2' }).ok).toBe(false);
    expect(lerLugar({ nome: 'x'.repeat(121), lat: '1', lon: '2' }).ok).toBe(false);
    expect(lerLugar({ nome: 'Parque' }).ok).toBe(false);
  });
});

describe('cliente HTTP das fontes', () => {
  const URL_FONTE = 'https://fonte.example/dado';

  function montar(respostas: (() => Response | Promise<Response>)[], agora = { ms: 1_000 }) {
    const cache = new CacheEmMemoria();
    const pedidos: Record<string, string>[] = [];
    const http = new ClienteHttp({
      userAgent: 'QualEORole/1.0 (teste)',
      cache,
      agora: () => agora.ms,
      validadePadraoMs: 500,
      fetch: (_url, init) => {
        pedidos.push({ ...(init?.headers as Record<string, string>) });
        const proxima = respostas.shift();
        return proxima ? Promise.resolve(proxima()) : Promise.reject(new Error('sem rede'));
      },
    });
    return { http, cache, pedidos, agora };
  }

  it('usa o cache até o Expires e revalida com If-Modified-Since (RNF-04)', async () => {
    const relogio = { ms: Date.parse('2026-12-14T00:00:00Z') };
    const { http, pedidos } = montar(
      [
        () =>
          new Response('{"v":1}', {
            headers: {
              expires: 'Mon, 14 Dec 2026 00:30:00 GMT',
              'last-modified': 'Sun, 13 Dec 2026 23:00:00 GMT',
            },
          }),
        () =>
          new Response(null, {
            status: 304,
            headers: { expires: 'Mon, 14 Dec 2026 01:30:00 GMT' },
          }),
      ],
      relogio,
    );

    expect(await http.json(URL_FONTE)).toEqual({ v: 1 });
    relogio.ms += 10 * 60_000;
    expect(await http.json(URL_FONTE)).toEqual({ v: 1 });
    expect(pedidos).toHaveLength(1);

    relogio.ms += 30 * 60_000;
    expect(await http.json(URL_FONTE)).toEqual({ v: 1 });
    expect(pedidos).toHaveLength(2);
    expect(pedidos[1]?.['if-modified-since']).toBe('Sun, 13 Dec 2026 23:00:00 GMT');
    expect(pedidos[0]?.['user-agent']).toBe('QualEORole/1.0 (teste)');

    relogio.ms += 30 * 60_000;
    expect(await http.json(URL_FONTE)).toEqual({ v: 1 });
    expect(pedidos).toHaveLength(2);
  });

  it('sem Expires, usa a validade padrão', async () => {
    const { http, pedidos, agora } = montar([
      () => new Response('{"v":1}'),
      () => new Response('{"v":2}'),
    ]);
    await http.json(URL_FONTE);
    agora.ms += 499;
    expect(await http.json(URL_FONTE)).toEqual({ v: 1 });
    agora.ms += 2;
    expect(await http.json(URL_FONTE)).toEqual({ v: 2 });
    expect(pedidos).toHaveLength(2);
  });

  it('erro HTTP, JSON inválido ou falta de rede viram ErroDeFonte', async () => {
    const { http } = montar([
      () => new Response('limite', { status: 429 }),
      () => new Response('<html>'),
    ]);
    await expect(http.json(URL_FONTE)).rejects.toMatchObject({ status: 429 });
    await expect(http.json(URL_FONTE)).rejects.toBeInstanceOf(ErroDeFonte);
    await expect(http.json(URL_FONTE)).rejects.toThrow(/sem resposta/);
  });
});

describe('cache no DynamoDB', () => {
  const dynamo = mockClient(DynamoDBDocumentClient);
  afterEach(() => dynamo.reset());

  it('grava pela hash da URL, com o TTL um dia depois da validade', async () => {
    dynamo.on(PutCommand).resolves({});
    const cache = new CacheDynamo('Cache', new DynamoDBClient({ region: 'us-east-1' }));
    await cache.gravar({ url: 'https://a/b', corpo: '{}', validoAte: 1_000_000 });

    const [chamada] = dynamo.commandCalls(PutCommand);
    const item = chamada?.args[0].input.Item as Record<string, unknown>;
    expect(chamada?.args[0].input.TableName).toBe('Cache');
    expect(item.pk).toMatch(/^http#[0-9a-f]{64}$/);
    expect(item.sk).toBe('resposta');
    expect(item.expiraEm).toBe(1_000 + 86_400);
  });

  it('não grava respostas grandes demais para um item', async () => {
    dynamo.on(PutCommand).resolves({});
    const cache = new CacheDynamo('Cache', new DynamoDBClient({ region: 'us-east-1' }));
    await cache.gravar({ url: 'u', corpo: 'x'.repeat(TAMANHO_MAXIMO + 1), validoAte: 1 });
    expect(dynamo.commandCalls(PutCommand)).toHaveLength(0);
  });

  it('lê o item da mesma URL e ignora ausentes ou malformados', async () => {
    const cache = new CacheDynamo('Cache', new DynamoDBClient({ region: 'us-east-1' }));
    dynamo
      .on(GetCommand)
      .resolvesOnce({
        Item: { url: 'u', corpo: '{}', validoAte: 5, ultimaModificacao: 'ontem' },
      })
      .resolvesOnce({ Item: { url: 'u', corpo: '{}', validoAte: 5 } })
      .resolvesOnce({})
      .resolvesOnce({ Item: { url: 'outra', corpo: '{}', validoAte: 5 } })
      .resolvesOnce({ Item: { url: 'u', corpo: 1, validoAte: 5 } });

    expect(await cache.ler('u')).toEqual({
      url: 'u',
      corpo: '{}',
      validoAte: 5,
      ultimaModificacao: 'ontem',
    });
    expect(await cache.ler('u')).toEqual({ url: 'u', corpo: '{}', validoAte: 5 });
    expect(await cache.ler('u')).toBeUndefined();
    expect(await cache.ler('u')).toBeUndefined();
    expect(await cache.ler('u')).toBeUndefined();
  });
});
