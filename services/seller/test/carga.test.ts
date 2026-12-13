import { describe, expect, it, vi } from 'vitest';
import { RepositorioMemoria } from '../src/banco/memoria.js';
import type { Cidade } from '../src/banco/repositorio.js';
import { cadastrarAtracoes, cidadeId } from '../src/carga/cadastro.js';
import { CAPITAIS, ehCapital, garantirCapitais } from '../src/carga/capitais.js';
import { acharDestino, cargaOsm, cargaViator } from '../src/carga/rotinas.js';
import type { ClienteOverpass, ElementoOsm } from '../src/integracoes/overpass.js';
import type { ClienteViator, Destino } from '../src/integracoes/viator.js';
import { gravacao } from './apoio.js';

const AGORA = new Date('2027-01-08T05:00:00Z');
const agora = (): Date => AGORA;
const esperar = (): Promise<void> => Promise.resolve();
const ibgeFalso = () => ({
  municipio: vi.fn((nome: string, uf: string) =>
    Promise.resolve({ codigo: 1, nome, uf, lat: -10, lon: -40 }),
  ),
});
const cidade = (extra: Partial<Cidade> = {}): Cidade => ({
  id: 'florianopolis-sc',
  nome: 'Florianópolis',
  uf: 'SC',
  lat: -27.5954,
  lon: -48.548,
  capital: true,
  viatorDestinoId: null,
  ultimaConsulta: null,
  ...extra,
});

describe('capitais', () => {
  it('são 27, uma por UF', () => {
    expect(CAPITAIS).toHaveLength(27);
    expect(new Set(CAPITAIS.map((c) => c.uf)).size).toBe(27);
  });

  it('id e reconhecimento de capital ignoram acento e caixa', () => {
    expect(cidadeId('São Luís', 'MA')).toBe('sao-luis-ma');
    expect(ehCapital('sao luis', 'ma')).toBe(true);
    expect(ehCapital('Paraty', 'RJ')).toBe(false);
  });

  it('cadastra as que faltam pelo IBGE, registra falhas e corrige a marca de capital', async () => {
    const repo = new RepositorioMemoria();
    await repo.salvarCidade(cidade({ capital: false }));
    const ibge = ibgeFalso();
    ibge.municipio.mockRejectedValueOnce(new Error('fora do ar'));
    const log = vi.fn();
    await garantirCapitais(repo, ibge, log);
    expect(await repo.listarCidades()).toHaveLength(26);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('rio-branco-ac'));
    expect((await repo.obterCidade('florianopolis-sc'))?.capital).toBe(true);
  });
});

describe('carga do OSM (semanal)', () => {
  const overpass = (elementos: ElementoOsm[] | Error) => ({
    pontos: vi.fn(() =>
      elementos instanceof Error ? Promise.reject(elementos) : Promise.resolve(elementos),
    ),
  });

  it('grava os pontos reais por cidade, com raio maior para capital, e registra a carga', async () => {
    const repo = new RepositorioMemoria();
    for (const c of CAPITAIS)
      await repo.salvarCidade(cidade({ id: cidadeId(c.nome, c.uf), nome: c.nome, uf: c.uf }));
    await repo.salvarCidade(
      cidade({ id: 'paraty-rj', capital: false, ultimaConsulta: AGORA.toISOString() }),
    );
    const elementos = (gravacao('overpass-florianopolis') as { elements: ElementoOsm[] }).elements;
    const op = overpass(elementos);
    const esperas = vi.fn(esperar);
    const r = await cargaOsm({
      repo,
      ibge: ibgeFalso(),
      overpass: op as unknown as ClienteOverpass,
      agora,
      esperar: esperas,
    });
    expect(r.cidades).toBe(28);
    expect(r.falhas).toEqual([]);
    expect(op.pontos).toHaveBeenCalledWith(-27.5954, -48.548, 20_000);
    expect(op.pontos).toHaveBeenLastCalledWith(-27.5954, -48.548, 10_000);
    expect(esperas).toHaveBeenCalledTimes(27);
    expect((await repo.listarPontos('paraty-rj')).length).toBeGreaterThan(10);
    expect(await repo.ultimaCarga('osm')).toBe(AGORA.toISOString());
  });

  it('falha numa cidade não para a carga; cidade sem consulta há 30 dias sai', async () => {
    const repo = new RepositorioMemoria();
    await repo.salvarCidade(
      cidade({ id: 'velha-rj', capital: false, ultimaConsulta: '2026-11-01T00:00:00Z' }),
    );
    await repo.salvarCidade(cidade({ id: 'nunca-rj', capital: false, ultimaConsulta: null }));
    const r = await cargaOsm({
      repo,
      ibge: ibgeFalso(),
      overpass: overpass(new Error('lotado')) as unknown as ClienteOverpass,
      agora,
      esperar,
      log: vi.fn(),
    });
    expect(r.removidas).toEqual(['velha-rj', 'nunca-rj']);
    expect(r.falhas).toHaveLength(27);
    expect(r.falhas[0]).toContain('lotado');
  });
});

describe('carga da Viator (diária, só catálogo)', () => {
  const destinos: Destino[] = [
    { destinationId: '77', name: 'Brazil', type: 'COUNTRY', lookupId: '8.77' },
    { destinationId: '900', name: 'Florianópolis', type: 'CITY', lookupId: '8.77.900' },
    { destinationId: '901', name: 'Florianopolis', type: 'CITY', lookupId: '9.1.901' },
  ];

  it('acha o destino da cidade dentro do Brasil', () => {
    expect(acharDestino(cidade(), destinos)?.destinationId).toBe('900');
    expect(acharDestino(cidade({ nome: 'Recife' }), destinos)).toBeUndefined();
    expect(acharDestino(cidade(), destinos.slice(1))?.destinationId).toBe('900');
  });

  const viatorFalso = () => ({
    destinos: vi.fn().mockResolvedValue(destinos),
    buscarProdutos: vi.fn().mockResolvedValue([
      {
        productCode: 'P1',
        title: 'Passeio',
        productUrl: 'https://v/p1',
        reviews: { totalReviews: 50 },
        pricing: { summary: { fromPrice: 120 }, currency: 'BRL' },
      },
      { productCode: 'P2', title: 'Trilha', productUrl: 'https://v/p2' },
    ]),
    produto: vi.fn().mockResolvedValue({
      productCode: 'P1',
      title: 'Passeio',
      pricingInfo: { ageBands: [{ ageBand: 'ADULT' }, { ageBand: 'CHILD' }] },
      logistics: { start: [{ location: { ref: 'LOC' } }] },
    }),
    coordenadas: vi.fn().mockResolvedValue({ lat: -27.6, lon: -48.5 }),
  });

  it('guarda até 30 atrações por cidade, com detalhes só das novas', async () => {
    const repo = new RepositorioMemoria();
    const viator = viatorFalso();
    const c = cidade({ viatorDestinoId: '900' });
    expect(
      await cadastrarAtracoes(c, {
        repo,
        viator: viator as unknown as ClienteViator,
        agora,
        esperar,
      }),
    ).toBe(2);
    expect(viator.buscarProdutos).toHaveBeenCalledWith('900', 30);
    expect(await repo.obterAtracao('P1')).toMatchObject({
      faixas: ['ADULT', 'CHILD'],
      lat: -27.6,
      avaliacoes: 50,
      aPartirDe: { valor: 120, moeda: 'BRL' },
    });
    expect((await repo.obterAtracao('P2'))?.aPartirDe).toBeNull();
    viator.produto.mockClear();
    await cadastrarAtracoes(c, {
      repo,
      viator: viator as unknown as ClienteViator,
      agora,
      esperar,
    });
    expect(viator.produto).not.toHaveBeenCalled();
    expect(
      await cadastrarAtracoes(cidade(), {
        repo,
        viator: viator as unknown as ClienteViator,
        agora,
      }),
    ).toBe(0);
  });

  it('produto sem local de partida fica sem coordenadas', async () => {
    const repo = new RepositorioMemoria();
    const viator = viatorFalso();
    viator.produto.mockResolvedValue({ productCode: 'P1', title: 'Passeio' });
    await cadastrarAtracoes(cidade({ viatorDestinoId: '900' }), {
      repo,
      viator: viator as unknown as ClienteViator,
      agora,
      esperar,
    });
    expect(await repo.obterAtracao('P1')).toMatchObject({ lat: null, faixas: [] });
    expect(viator.coordenadas).not.toHaveBeenCalled();
  });

  it('associa o destino, cadastra, registra falhas e a data da carga', async () => {
    const repo = new RepositorioMemoria();
    const viator = viatorFalso();
    const r = await cargaViator({
      repo,
      ibge: ibgeFalso(),
      viator: viator as unknown as ClienteViator,
      agora,
      esperar,
      log: vi.fn(),
    });
    expect(r.cidades).toBe(1); // só Florianópolis tem destino nesta lista
    expect(r.falhas).toHaveLength(26);
    expect((await repo.obterCidade('florianopolis-sc'))?.viatorDestinoId).toBe('900');
    expect(await repo.ultimaCarga('viator')).toBe(AGORA.toISOString());
    viator.buscarProdutos.mockRejectedValue(new Error('401'));
    const r2 = await cargaViator({
      repo,
      ibge: ibgeFalso(),
      viator: viator as unknown as ClienteViator,
      agora,
      esperar,
      log: vi.fn(),
    });
    expect(r2.falhas).toContain('florianopolis-sc: 401');
  });
});
