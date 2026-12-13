import { describe, expect, it, vi } from 'vitest';
import { buscarJson, ErroIntegracao } from '../src/integracoes/http.js';
import { ClienteIbge } from '../src/integracoes/ibge.js';
import { ClienteOpenMeteo } from '../src/integracoes/openmeteo.js';
import { ClienteOverpass } from '../src/integracoes/overpass.js';
import { ClientePtax } from '../src/integracoes/ptax.js';
import { ClienteTomTom } from '../src/integracoes/tomtom.js';
import { ClienteViator } from '../src/integracoes/viator.js';
import { z } from 'zod';
import { buscarFalso, gravacao } from './apoio.js';

describe('buscarJson', () => {
  const esquema = z.object({ ok: z.boolean() });

  it('devolve o corpo validado', async () => {
    const buscar = buscarFalso({ '/x': { ok: true } });
    await expect(buscarJson('https://a/x', { fonte: 'f', esquema, buscar })).resolves.toEqual({
      ok: true,
    });
  });

  it('erro HTTP vira ErroIntegracao com o status', async () => {
    const buscar = buscarFalso({ '/x': () => new Response('', { status: 500 }) });
    await expect(buscarJson('https://a/x', { fonte: 'f', esquema, buscar })).rejects.toMatchObject({
      fonte: 'f',
      status: 500,
    });
  });

  it('resposta fora do esquema é recusada', async () => {
    const buscar = buscarFalso({ '/x': { ok: 'sim' } });
    await expect(buscarJson('https://a/x', { fonte: 'f', esquema, buscar })).rejects.toThrow(
      'fora do formato',
    );
  });

  it('falha de rede vira status 0', async () => {
    const buscar = vi.fn().mockRejectedValue(new Error('timeout'));
    const erro = await buscarJson('https://a/x', { fonte: 'f', esquema, buscar }).catch(
      (e: unknown) => e,
    );
    expect(erro).toBeInstanceOf(ErroIntegracao);
    expect((erro as ErroIntegracao).status).toBe(0);
  });

  it('tenta de novo em 502 e aceita a resposta seguinte', async () => {
    let vez = 0;
    const buscar = buscarFalso({
      '/x': () => (vez++ === 0 ? new Response('', { status: 502 }) : Response.json({ ok: true })),
    });
    const r = await buscarJson('https://a/x', {
      fonte: 'f',
      esquema,
      buscar,
      tentativas: 2,
      esperaMs: 0,
    });
    expect(r).toEqual({ ok: true });
    expect(buscar.chamadas).toHaveLength(2);
  });

  it('tenta de novo após falha de rede', async () => {
    const buscar = vi
      .fn()
      .mockRejectedValueOnce(new Error('rede'))
      .mockResolvedValueOnce(Response.json({ ok: true }));
    const r = await buscarJson('https://a/x', {
      fonte: 'f',
      esquema,
      buscar,
      tentativas: 2,
      esperaMs: 0,
    });
    expect(r).toEqual({ ok: true });
  });
});

describe('Open-Meteo (respostas reais gravadas)', () => {
  const buscar = buscarFalso({
    // A ordem importa: "archive-api.open-meteo.com" também contém "api.open-meteo.com".
    'archive-api.open-meteo.com': gravacao('openmeteo-historico'),
    'api.open-meteo.com': gravacao('openmeteo-previsao'),
  });
  const cliente = new ClienteOpenMeteo(buscar);

  it('lê a previsão de 16 dias', async () => {
    const p = await cliente.previsao(-27.5954, -48.548);
    expect(p.time).toHaveLength(16);
    expect(p.temperature_2m_max).toHaveLength(16);
    expect(buscar.chamadas[0]?.url).toContain('forecast_days=16');
  });

  it('lê o histórico diário de 5 anos', async () => {
    const h = await cliente.historico(-27.5954, -48.548, '2021-01-01', '2025-12-31');
    expect(h.time.length).toBeGreaterThan(1800);
  });
});

describe('PTAX (resposta real gravada)', () => {
  it('usa o fechamento mais recente, cotação de venda', async () => {
    const corpo = gravacao('ptax-usd') as {
      value: { cotacaoVenda: number; tipoBoletim: string }[];
    };
    const esperado = corpo.value.filter((v) => v.tipoBoletim === 'Fechamento').at(-1);
    const c = await new ClientePtax(buscarFalso({ olinda: corpo })).cotacao('USD', new Date());
    expect(c.reais).toBe(esperado?.cotacaoVenda);
    expect(c.moeda).toBe('USD');
  });

  it('sem fechamento no período, falha', async () => {
    const buscar = buscarFalso({ olinda: { value: [] } });
    await expect(new ClientePtax(buscar).cotacao('USD', new Date())).rejects.toThrow(
      'sem fechamento',
    );
  });
});

describe('IBGE (respostas reais gravadas)', () => {
  const buscar = buscarFalso({
    'estados/SC/municipios': gravacao('ibge-municipios-sc'),
    '/metadados': gravacao('ibge-metadados-florianopolis'),
  });

  it('acha o município pelo nome sem acento e devolve o centróide oficial', async () => {
    const m = await new ClienteIbge(buscar).municipio('florianopolis', 'SC');
    expect(m).toMatchObject({ codigo: 4205407, nome: 'Florianópolis', uf: 'SC' });
    expect(m.lat).toBeCloseTo(-27.58, 1);
  });

  it('município inexistente dá 404', async () => {
    await expect(new ClienteIbge(buscar).municipio('Atlântida', 'SC')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('sem centróide dá 404', async () => {
    const vazio = buscarFalso({
      'estados/SC/municipios': gravacao('ibge-municipios-sc'),
      '/metadados': [],
    });
    await expect(new ClienteIbge(vazio).municipio('Florianópolis', 'SC')).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe('Overpass (resposta real gravada)', () => {
  it('lê os elementos e manda a query com User-Agent identificado', async () => {
    const buscar = buscarFalso({ 'overpass-api.de': gravacao('overpass-florianopolis') });
    const elementos = await new ClienteOverpass(buscar, 1).pontos(-27.5954, -48.548, 3000);
    expect(elementos.length).toBeGreaterThan(10);
    const init = buscar.chamadas[0]?.init;
    expect(init?.method).toBe('POST');
    expect(init?.body as string).toContain('around%3A3000');
    expect((init?.headers as Record<string, string>)['user-agent']).toContain('roteiro-de-viagens');
  });

  it('recusa resultado parcial (remark com erro)', async () => {
    const buscar = buscarFalso({
      'overpass-api.de': { elements: [], remark: 'runtime error: Query timed out' },
    });
    await expect(new ClienteOverpass(buscar, 1).pontos(0, 0, 10)).rejects.toThrow('timed out');
  });
});

// Viator e TomTom: respostas montadas pelo formato da documentação até existir a chave (P5b),
// quando são trocadas por gravações reais. São dados de teste, nunca do produto.
describe('TomTom', () => {
  const rota = {
    routes: [
      {
        summary: {
          lengthInMeters: 5300,
          travelTimeInSeconds: 960,
          departureTime: '2027-01-10T09:00:00-03:00',
          arrivalTime: '2027-01-10T09:16:00-03:00',
        },
      },
    ],
  };

  it('pede a rota com o modo, o trânsito e o horário de saída', async () => {
    const buscar = buscarFalso({ calculateRoute: rota });
    const r = await new ClienteTomTom('chave-de-teste', buscar).rota(
      { lat: -27.59, lon: -48.54 },
      { lat: -27.6, lon: -48.5 },
      'carro',
      { saida: '2027-01-10T09:00:00-03:00' },
    );
    expect(r).toEqual({
      metros: 5300,
      segundos: 960,
      saida: rota.routes[0]?.summary.departureTime,
      chegada: rota.routes[0]?.summary.arrivalTime,
    });
    const url = buscar.chamadas[0]?.url ?? '';
    expect(url).toContain('travelMode=car');
    expect(url).toContain('traffic=true');
    expect(url).toContain('departAt=');
  });

  it('a pé usa pedestrian, sem trânsito, e chegada vira arriveAt', async () => {
    const buscar = buscarFalso({ calculateRoute: rota });
    await new ClienteTomTom('k', buscar).rota({ lat: 0, lon: 0 }, { lat: 1, lon: 1 }, 'a-pe', {
      chegada: '2027-01-10T10:00:00-03:00',
    });
    const url = buscar.chamadas[0]?.url ?? '';
    expect(url).toContain('travelMode=pedestrian');
    expect(url).toContain('traffic=false');
    expect(url).toContain('arriveAt=');
  });

  it('ajusta o ponto para a via pela geocodificação reversa', async () => {
    const buscar = buscarFalso({
      reverseGeocode: { addresses: [{ position: '-27.5901,-48.5402' }] },
    });
    await expect(
      new ClienteTomTom('k', buscar).ajustarAVia({ lat: -27.59, lon: -48.54 }),
    ).resolves.toEqual({
      lat: -27.5901,
      lon: -48.5402,
    });
  });
});

describe('Viator', () => {
  it('manda a chave e a versão 2.0 nos cabeçalhos', async () => {
    const buscar = buscarFalso({ '/destinations': { destinations: [] } });
    await new ClienteViator('chave-de-teste', buscar).destinos();
    const h = buscar.chamadas[0]?.init?.headers as Record<string, string>;
    expect(h['exp-api-key']).toBe('chave-de-teste');
    expect(h.accept).toBe('application/json;version=2.0');
  });

  it('busca uma página de produtos do destino, em reais, das mais bem avaliadas', async () => {
    const buscar = buscarFalso({
      '/products/search': {
        products: [{ productCode: 'P1', title: 'Passeio', productUrl: 'https://v/p1' }],
      },
    });
    const produtos = await new ClienteViator('k', buscar).buscarProdutos('123', 30);
    expect(produtos).toHaveLength(1);
    const corpo = JSON.parse(buscar.chamadas[0]?.init?.body as string) as Record<string, unknown>;
    expect(corpo).toMatchObject({ currency: 'BRL', pagination: { start: 1, count: 30 } });
  });

  it('lê produto, coordenadas e agenda', async () => {
    const buscar = buscarFalso({
      '/products/P1': {
        productCode: 'P1',
        title: 'Passeio',
        logistics: { start: [{ location: { ref: 'LOC-1' } }] },
      },
      '/locations/bulk': {
        locations: [{ reference: 'LOC-1', center: { latitude: -22.9, longitude: -43.2 } }],
      },
      '/availability/schedules/P1': { productCode: 'P1', currency: 'BRL', bookableItems: [] },
    });
    const v = new ClienteViator('k', buscar);
    expect((await v.produto('P1')).logistics?.start[0]?.location.ref).toBe('LOC-1');
    await expect(v.coordenadas('LOC-1')).resolves.toEqual({ lat: -22.9, lon: -43.2 });
    await expect(v.coordenadas('OUTRO')).resolves.toBeNull();
    expect((await v.agenda('P1')).currency).toBe('BRL');
  });
});
