import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RepositorioMemoria } from '../src/banco/memoria.js';
import type { Atracao, Cidade } from '../src/banco/repositorio.js';
import { ErroIntegracao } from '../src/integracoes/http.js';
import type { ClienteIbge } from '../src/integracoes/ibge.js';
import type { ClienteOpenMeteo, Diario } from '../src/integracoes/openmeteo.js';
import type { ClientePtax } from '../src/integracoes/ptax.js';
import type { ClienteTomTom } from '../src/integracoes/tomtom.js';
import type { ClienteViator } from '../src/integracoes/viator.js';
import { type DependenciasSeller, ErroDeEntrada, hojeEmBrasilia, Seller } from '../src/servicos.js';
import { agendaDeTeste } from './agenda-de-teste.js';
import { gravacao } from './apoio.js';

// 2027-01-08 12:00 em Brasília (15:00 UTC). A agenda de teste cobre janeiro de 2027.
const AGORA = new Date('2027-01-08T15:00:00Z');

const cidade = (extra: Partial<Cidade> = {}): Cidade => ({
  id: 'florianopolis-sc',
  nome: 'Florianópolis',
  uf: 'SC',
  lat: -27.5954,
  lon: -48.548,
  capital: true,
  viatorDestinoId: '100',
  ultimaConsulta: null,
  ...extra,
});

const atracao = (extra: Partial<Atracao> = {}): Atracao => ({
  codigo: 'P1',
  cidadeId: 'florianopolis-sc',
  nome: 'Passeio de barco',
  lat: -27.59,
  lon: -48.55,
  faixas: ['ADULT', 'CHILD'],
  link: 'https://www.viator.com/p1?pid=afiliado',
  avaliacoes: 10,
  aPartirDe: { valor: 30, moeda: 'USD' },
  atualizadoEm: AGORA.toISOString(),
  ...extra,
});

function montar(extra: Partial<DependenciasSeller> = {}) {
  const repo = new RepositorioMemoria();
  const viator = {
    agenda: vi.fn().mockResolvedValue(agendaDeTeste()),
    produto: vi
      .fn()
      .mockResolvedValue({ productCode: 'P1', title: 'Passeio', productUrl: 'https://v/p1' }),
    destinos: vi.fn().mockResolvedValue([]),
    buscarProdutos: vi.fn().mockResolvedValue([]),
    coordenadas: vi.fn().mockResolvedValue(null),
  };
  const tomtom = {
    rota: vi.fn().mockResolvedValue({ metros: 5300, segundos: 960, saida: 's', chegada: 'c' }),
    ajustarAVia: vi.fn().mockImplementation((p: unknown) => Promise.resolve(p)),
  };
  const openMeteo = {
    previsao: vi
      .fn()
      .mockResolvedValue((gravacao('openmeteo-previsao') as { daily: Diario }).daily),
    historico: vi
      .fn()
      .mockResolvedValue((gravacao('openmeteo-historico') as { daily: Diario }).daily),
  };
  const ptax = { cotacao: vi.fn().mockResolvedValue({ moeda: 'USD', reais: 5, dataHora: '' }) };
  const ibge = {
    municipio: vi
      .fn()
      .mockResolvedValue({ codigo: 1, nome: 'Paraty', uf: 'RJ', lat: -23.2, lon: -44.7 }),
  };
  const deps: DependenciasSeller = {
    repo,
    viator: viator as unknown as ClienteViator,
    tomtom: tomtom as unknown as ClienteTomTom,
    // Os falsos imitam só os métodos usados; a conversão é o contrato do teste.
    /* eslint-disable @typescript-eslint/no-unnecessary-type-assertion */
    openMeteo: openMeteo as unknown as ClienteOpenMeteo,
    ptax: ptax as unknown as ClientePtax,
    ibge: ibge as unknown as ClienteIbge,
    /* eslint-enable @typescript-eslint/no-unnecessary-type-assertion */
    agora: () => AGORA,
    limiteDiarioTomTom: 100,
    esperar: () => Promise.resolve(),
    ...extra,
  };
  return { seller: new Seller(deps), repo, viator, tomtom, openMeteo, ptax, ibge };
}

describe('hojeEmBrasilia', () => {
  it('usa UTC−3', () => {
    expect(hojeEmBrasilia(new Date('2027-01-09T02:00:00Z'))).toBe('2027-01-08');
  });
});

describe('agenda (RF01)', () => {
  it('devolve só os dias com sessão, com fonte, horário da consulta e aviso', async () => {
    const { seller } = montar();
    const r = await seller.agenda({ atracao: 'P1', de: '2027-01-10', ate: '2027-01-12' });
    expect(r.dias.map((d) => d.data)).toEqual(['2027-01-10', '2027-01-11', '2027-01-12']);
    expect(r.dias[1]?.sessoes[1]).toEqual({
      horario: '09:00',
      opcao: 'MANHA',
      aPartirDe: { valor: 150, moeda: 'BRL', convertido: false },
    });
    expect(r).toMatchObject({ fonte: 'viator', obtidoEm: AGORA.toISOString() });
    expect(r.aviso).toContain('Confirme antes de comprar');
  });

  it('usa o cache de 1 hora: a segunda consulta não chama a Viator', async () => {
    const { seller, viator } = montar();
    await seller.agenda({ atracao: 'P1', de: '2027-01-10', ate: '2027-01-10' });
    await seller.agenda({ atracao: 'P1', de: '2027-01-11', ate: '2027-01-11' });
    expect(viator.agenda).toHaveBeenCalledTimes(1);
  });

  it('converte pela PTAX quando a agenda não está em reais', async () => {
    const { seller, viator } = montar();
    viator.agenda.mockResolvedValue(agendaDeTeste('USD'));
    const r = await seller.agenda({ atracao: 'P1', de: '2027-01-11', ate: '2027-01-11' });
    expect(r.dias[0]?.sessoes[0]?.aPartirDe).toEqual({
      valor: 1000,
      moeda: 'BRL',
      convertido: true,
    });
  });

  it('recusa datas passadas ou além de 60 dias', async () => {
    const { seller } = montar();
    await expect(
      seller.agenda({ atracao: 'P1', de: '2027-01-07', ate: '2027-01-08' }),
    ).rejects.toThrow(ErroDeEntrada);
    await expect(
      seller.agenda({ atracao: 'P1', de: '2027-01-08', ate: '2027-03-30' }),
    ).rejects.toThrow('60 dias');
  });

  it('sem chave da Viator, responde 503', async () => {
    const { seller } = montar({ viator: null });
    await expect(
      seller.agenda({ atracao: 'P1', de: '2027-01-10', ate: '2027-01-10' }),
    ).rejects.toMatchObject({
      status: 503,
    });
  });
});

describe('bilheteria (RF02)', () => {
  it('total do grupo por sessão, com o link de afiliado do banco', async () => {
    const { seller, repo, viator } = montar();
    await repo.salvarAtracao(atracao());
    const r = await seller.bilheteria({
      atracao: 'P1',
      data: '2027-01-11',
      grupo: { ADULT: 2, CHILD: 1 },
    });
    // A opção "DIA" não vende CHILD: fica de fora.
    expect(r.sessoes.map((s) => [s.horario, s.total.valor])).toEqual([
      ['09:00', 375],
      ['11:00', 375],
    ]);
    expect(r.linkDeCompra).toBe('https://www.viator.com/p1?pid=afiliado');
    expect(r.aviso).toContain('estimado');
    expect(viator.produto).not.toHaveBeenCalled();
  });

  it('atração fora do banco: o link vem do produto na Viator', async () => {
    const { seller } = montar();
    const r = await seller.bilheteria({ atracao: 'P1', data: '2027-01-11', grupo: { ADULT: 1 } });
    expect(r.linkDeCompra).toBe('https://v/p1');
  });

  it('consulta sempre na hora, mesmo com cache', async () => {
    const { seller, viator } = montar();
    await seller.bilheteria({ atracao: 'P1', data: '2027-01-11', grupo: { ADULT: 1 } });
    await seller.bilheteria({ atracao: 'P1', data: '2027-01-11', grupo: { ADULT: 1 } });
    expect(viator.agenda).toHaveBeenCalledTimes(2);
  });

  it('se a Viator falhar, usa a última agenda e avisa', async () => {
    const { seller, viator } = montar();
    await seller.agenda({ atracao: 'P1', de: '2027-01-11', ate: '2027-01-11' });
    viator.agenda.mockRejectedValue(new ErroIntegracao('viator', 503, 'fora do ar'));
    const r = await seller.bilheteria({ atracao: 'P1', data: '2027-01-11', grupo: { ADULT: 1 } });
    expect(r.aviso).toContain('Não foi possível confirmar agora');
    expect(r.sessoes.length).toBeGreaterThan(0);
  });

  it('se a Viator falhar e não houver cache, o erro sobe', async () => {
    const { seller, viator } = montar();
    viator.agenda.mockRejectedValue(new ErroIntegracao('viator', 503, 'fora do ar'));
    await expect(
      seller.bilheteria({ atracao: 'P1', data: '2027-01-11', grupo: { ADULT: 1 } }),
    ).rejects.toThrow(ErroIntegracao);
  });
});

describe('trajeto (RF03)', () => {
  const consulta = { origem: '-27.59,-48.54', destino: '-27.6,-48.5', meio: 'carro' as const };

  it('usa a TomTom e conta a cota do dia', async () => {
    const { seller, repo } = montar();
    const r = await seller.trajeto({ ...consulta, saida: '2027-01-10T09:00:00-03:00' });
    expect(r).toMatchObject({ fonte: 'tomtom', duracaoMinutos: 16, distanciaKm: 5.3 });
    await expect(repo.consumirCota('tomtom#2027-01-08', 2)).resolves.toBe(true);
    await expect(repo.consumirCota('tomtom#2027-01-08', 2)).resolves.toBe(false);
  });

  it('sem rota, tenta de novo com os pontos ajustados à via', async () => {
    const { seller, tomtom } = montar();
    tomtom.rota.mockRejectedValueOnce(new ErroIntegracao('tomtom', 400, 'NO_ROUTE_FOUND'));
    const r = await seller.trajeto(consulta);
    expect(r.fonte).toBe('tomtom');
    expect(tomtom.ajustarAVia).toHaveBeenCalledTimes(2);
  });

  it('se ainda falhar, estima e avisa', async () => {
    const { seller, tomtom } = montar();
    tomtom.rota.mockRejectedValue(new ErroIntegracao('tomtom', 400, 'NO_ROUTE_FOUND'));
    const r = await seller.trajeto({ ...consulta, chegada: '2027-01-10T10:00:00-03:00' });
    expect(r).toMatchObject({ fonte: 'estimativa', aviso: 'Tempo aproximado, sem dados de rota.' });
    expect(r.chegada).toBe('2027-01-10T13:00:00.000Z');
  });

  it('TomTom fora do ar (5xx) vai direto para a estimativa', async () => {
    const { seller, tomtom } = montar();
    tomtom.rota.mockRejectedValue(new ErroIntegracao('tomtom', 503, 'fora'));
    expect((await seller.trajeto(consulta)).fonte).toBe('estimativa');
    expect(tomtom.ajustarAVia).not.toHaveBeenCalled();
  });

  it('cota esgotada ou sem chave: estimativa, sem chamar a TomTom', async () => {
    const semCota = montar({ limiteDiarioTomTom: 0 });
    expect((await semCota.seller.trajeto(consulta)).fonte).toBe('estimativa');
    expect(semCota.tomtom.rota).not.toHaveBeenCalled();
    const semChave = montar({ tomtom: null });
    const r = await semChave.seller.trajeto({ ...consulta, saida: '2027-01-10T09:00:00-03:00' });
    expect(r.saida).toBe('2027-01-10T12:00:00.000Z');
  });

  it('cota esgotada no meio da nova tentativa: estimativa', async () => {
    const { seller, tomtom } = montar({ limiteDiarioTomTom: 1 });
    tomtom.rota.mockRejectedValueOnce(new ErroIntegracao('tomtom', 404, 'sem rota'));
    expect((await seller.trajeto(consulta)).fonte).toBe('estimativa');
  });

  it('aceita ids de atração e de ponto do banco', async () => {
    const { seller, repo } = montar({ tomtom: null });
    await repo.salvarAtracao(atracao());
    await repo.substituirPontos('florianopolis-sc', [
      {
        id: 'osm:florianopolis-sc:node/1',
        cidadeId: 'florianopolis-sc',
        nome: 'Praça XV',
        tipo: 'praça',
        etiqueta: 'gratuito',
        lat: -27.596,
        lon: -48.549,
        horario: null,
        site: null,
        bairro: null,
        atualizadoEm: '',
      },
    ]);
    const r = await seller.trajeto({
      origem: 'viator:P1',
      destino: 'osm:florianopolis-sc:node/1',
      meio: 'a-pe',
    });
    expect(r.distanciaKm).toBeGreaterThan(0);
    await expect(
      seller.trajeto({ origem: 'viator:NAO', destino: '-27,-48', meio: 'a-pe' }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      seller.trajeto({ origem: 'osm:x:node/9', destino: '-27,-48', meio: 'a-pe' }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe('clima (RF06)', () => {
  it('até 15 dias, previsão (com cache de 1 hora)', async () => {
    const { seller, openMeteo } = montar({ agora: () => new Date('2026-12-12T15:00:00Z') });
    const previsao = (gravacao('openmeteo-previsao') as { daily: Diario }).daily;
    const data = previsao.time[2] ?? '';
    const r = await seller.clima({ lat: -27.5954, lon: -48.548, data });
    expect(r).toMatchObject({
      tipo: 'previsao',
      fonte: 'open-meteo',
      temperaturaMax: previsao.temperature_2m_max[2],
    });
    expect(r.atribuicao).toContain('Open-Meteo');
    await seller.clima({ lat: -27.5954, lon: -48.548, data });
    expect(openMeteo.previsao).toHaveBeenCalledTimes(1);
  });

  it('além de 15 dias, clima típico do mês (com cache)', async () => {
    const { seller, openMeteo } = montar();
    const r = await seller.clima({ lat: -27.5954, lon: -48.548, data: '2027-02-20' });
    expect(r).toMatchObject({
      tipo: 'tipico',
      aviso: expect.stringContaining('Clima típico') as unknown,
    });
    await seller.clima({ lat: -27.5954, lon: -48.548, data: '2027-02-21' });
    expect(openMeteo.historico).toHaveBeenCalledTimes(1);
  });

  it('dia que a previsão não traz cai no clima típico', async () => {
    const { seller } = montar();
    expect((await seller.clima({ lat: -27.5954, lon: -48.548, data: '2027-01-10' })).tipo).toBe(
      'tipico',
    );
  });

  it('data passada é recusada; histórico vazio dá 503', async () => {
    const { seller, openMeteo } = montar();
    await expect(seller.clima({ lat: 0, lon: 0, data: '2027-01-01' })).rejects.toMatchObject({
      status: 400,
    });
    openMeteo.historico.mockResolvedValue({
      time: [],
      weather_code: [],
      temperature_2m_max: [],
      temperature_2m_min: [],
    });
    await expect(seller.clima({ lat: 0, lon: 0, data: '2027-03-01' })).rejects.toMatchObject({
      status: 503,
    });
  });
});

describe('pontos (RF05) e perto de mim (RF07)', () => {
  let ctx: ReturnType<typeof montar>;
  beforeEach(async () => {
    ctx = montar();
    await ctx.repo.salvarCidade(cidade());
    await ctx.repo.salvarAtracao(atracao());
    await ctx.repo.substituirPontos('florianopolis-sc', [
      {
        id: 'osm:florianopolis-sc:node/1',
        cidadeId: 'florianopolis-sc',
        nome: 'Passeio de Barco',
        tipo: 'atração',
        etiqueta: 'gratuito',
        lat: -27.5901,
        lon: -48.5501,
        horario: null,
        site: null,
        bairro: null,
        atualizadoEm: '',
      },
      {
        id: 'osm:florianopolis-sc:node/2',
        cidadeId: 'florianopolis-sc',
        nome: 'Museu Histórico',
        tipo: 'museu',
        etiqueta: 'site-oficial',
        lat: -27.596,
        lon: -48.549,
        horario: 'Tu-Su 10:00-18:00',
        site: 'https://museu',
        bairro: 'Centro',
        atualizadoEm: '',
      },
    ]);
    await ctx.repo.registrarCarga('osm', '2027-01-03T04:00:00.000Z');
  });

  it('junta Viator e OSM sem duplicar, com etiquetas, preço em reais e atribuições', async () => {
    const r = await ctx.seller.pontos('florianopolis-sc');
    expect(r.lugares.map((l) => [l.id, l.etiqueta])).toEqual([
      ['viator:P1', 'viator'],
      ['osm:florianopolis-sc:node/2', 'site-oficial'],
    ]);
    expect(r.lugares[0]?.aPartirDe).toEqual({ valor: 150, moeda: 'BRL', convertido: true });
    expect(r.atribuicao).toContain('OpenStreetMap');
    expect(r.obtidoEm).toBe('2027-01-03T04:00:00.000Z');
  });

  it('sem horário cadastrado mostra "verifique o horário no local"', async () => {
    await ctx.repo.substituirPontos('florianopolis-sc', [
      {
        id: 'osm:florianopolis-sc:node/3',
        cidadeId: 'florianopolis-sc',
        nome: 'Praia',
        tipo: 'praia',
        etiqueta: 'gratuito',
        lat: 1,
        lon: 1,
        horario: null,
        site: null,
        bairro: null,
        atualizadoEm: '',
      },
    ]);
    const r = await ctx.seller.pontos('florianopolis-sc');
    expect(r.lugares.find((l) => l.nome === 'Praia')?.horario).toBe('verifique o horário no local');
  });

  it('cidade nova: cadastra pelo IBGE, busca na Viator e marca a consulta', async () => {
    const r = await ctx.seller.pontos('paraty-rj');
    expect(ctx.ibge.municipio).toHaveBeenCalledWith('paraty', 'RJ');
    expect(r.cidade).toMatchObject({
      id: 'paraty-rj',
      capital: false,
      ultimaConsulta: AGORA.toISOString(),
    });
    expect(await ctx.repo.obterCidade('paraty-rj')).not.toBeNull();
  });

  it('cidade nova que é capital entra como capital', async () => {
    ctx.ibge.municipio.mockResolvedValue({
      codigo: 2,
      nome: 'Recife',
      uf: 'PE',
      lat: -8,
      lon: -34.9,
    });
    expect((await ctx.seller.pontos('recife-pe')).cidade.capital).toBe(true);
  });

  it('cidade fora das capitais atualiza a última consulta', async () => {
    await ctx.repo.salvarCidade(
      cidade({ id: 'paraty-rj', capital: false, ultimaConsulta: '2026-01-01T00:00:00Z' }),
    );
    await ctx.seller.pontos('paraty-rj');
    expect((await ctx.repo.obterCidade('paraty-rj'))?.ultimaConsulta).toBe(AGORA.toISOString());
  });

  it('id inválido dá 400; cidade inexistente dá 404; outras falhas sobem', async () => {
    await expect(ctx.seller.pontos('paraty')).rejects.toMatchObject({ status: 400 });
    ctx.ibge.municipio.mockRejectedValueOnce(new ErroIntegracao('ibge', 404, 'não encontrado'));
    await expect(ctx.seller.pontos('atlantida-sc')).rejects.toMatchObject({ status: 404 });
    ctx.ibge.municipio.mockRejectedValueOnce(new ErroIntegracao('ibge', 500, 'fora'));
    await expect(ctx.seller.pontos('atlantida-sc')).rejects.toBeInstanceOf(ErroIntegracao);
  });

  it('sem Viator, a cidade nova entra só com o IBGE', async () => {
    const { seller } = montar({ viator: null });
    expect((await seller.pontos('paraty-rj')).lugares).toEqual([]);
  });

  it('perto de mim: cidade mais próxima e lugares do mais perto ao mais longe', async () => {
    await ctx.repo.salvarCidade(
      cidade({ id: 'sao-paulo-sp', nome: 'São Paulo', uf: 'SP', lat: -23.55, lon: -46.63 }),
    );
    const r = await ctx.seller.proximas(-27.596, -48.549);
    expect(r.cidade.id).toBe('florianopolis-sc');
    expect(r.lugares[0]?.nome).toBe('Museu Histórico');
    expect(r.lugares[0]?.distanciaKm).toBe(0);
  });

  it('perto de mim sem cidades cadastradas dá 404', async () => {
    await expect(montar().seller.proximas(0, 0)).rejects.toMatchObject({ status: 404 });
  });
});

describe('ofertas (RF04)', () => {
  it('lista as três rotas com preço, cobertura e atualização', async () => {
    const { seller, repo } = montar();
    await repo.salvarCidade(cidade());
    await repo.salvarAtracao(atracao());
    await repo.registrarCarga('viator', '2027-01-08T05:00:00.000Z');
    const r = (await seller.ofertas()) as {
      rede: string;
      ofertas: {
        id: string;
        precoUsdc: string;
        cobertura: unknown;
        atualizacao: Record<string, unknown>;
      }[];
    };
    expect(r.rede).toBe('eip155:84532');
    expect(r.ofertas.map((o) => [o.id, o.precoUsdc])).toEqual([
      ['agenda', '0.01'],
      ['bilheteria', '0.03'],
      ['mobilidade', '0.02'],
    ]);
    expect(r.ofertas[0]?.cobertura).toMatchObject({ totalDeAtracoes: 1 });
    expect(r.ofertas[0]?.atualizacao.ultimaAtualizacaoDoCatalogo).toBe('2027-01-08T05:00:00.000Z');
  });
});
