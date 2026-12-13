import { describe, expect, it, vi } from 'vitest';
import { aPartirDe, datasEntre, sessoesDoDia, totalDoGrupo } from '../src/dominio/agenda.js';
import { climaTipico, condicaoDoCodigo, diaDaPrevisao } from '../src/dominio/clima.js';
import { distanciaKm, normalizarNome } from '../src/dominio/geo.js';
import { emReais } from '../src/dominio/moeda.js';
import { pontoDoOsm, semDuplicarViator } from '../src/dominio/pontos.js';
import { estimarTrajeto } from '../src/dominio/trajeto.js';
import type { Atracao } from '../src/banco/repositorio.js';
import type { Diario } from '../src/integracoes/openmeteo.js';
import type { ElementoOsm } from '../src/integracoes/overpass.js';
import { agendaDeTeste } from './agenda-de-teste.js';
import { gravacao } from './apoio.js';

describe('agenda da Viator', () => {
  const agenda = agendaDeTeste();

  it('lista as datas do intervalo, inclusive', () => {
    expect(datasEntre('2027-01-30', '2027-02-02')).toEqual([
      '2027-01-30',
      '2027-01-31',
      '2027-02-01',
      '2027-02-02',
    ]);
  });

  it('numa segunda, mostra os horários e a opção do dia todo, em ordem', () => {
    const s = sessoesDoDia(agenda, '2027-01-11');
    expect(s.map((x) => [x.opcao, x.horario])).toEqual([
      ['DIA', null],
      ['MANHA', '09:00'],
      ['MANHA', '11:00'],
    ]);
  });

  it('descarta o horário indisponível e o dia indisponível', () => {
    expect(sessoesDoDia(agenda, '2027-01-12').map((x) => x.horario)).toEqual([null, '09:00']);
    expect(sessoesDoDia(agenda, '2027-01-13').map((x) => x.opcao)).toEqual(['DIA']);
  });

  it('respeita o dia da semana e o fim da temporada', () => {
    expect(sessoesDoDia(agenda, '2027-01-10').map((x) => x.opcao)).toEqual(['DIA']); // domingo
    expect(sessoesDoDia(agenda, '2027-02-01').map((x) => x.opcao)).toEqual(['DIA']); // fora da temporada
    expect(sessoesDoDia(agenda, '2026-12-31')).toEqual([]); // antes de tudo
  });

  it('preço "a partir de" é o de adulto; sem adulto, o menor', () => {
    expect(aPartirDe({ horario: null, opcao: null, precos: { ADULT: 150, CHILD: 75 } })).toBe(150);
    expect(aPartirDe({ horario: null, opcao: null, precos: { SENIOR: 90, YOUTH: 80 } })).toBe(80);
  });

  it('total do grupo soma as faixas; faixa não vendida exclui a sessão', () => {
    const sessao = { horario: '09:00', opcao: 'MANHA', precos: { ADULT: 150.1, CHILD: 75.05 } };
    expect(totalDoGrupo(sessao, { ADULT: 2, CHILD: 1 })).toBe(375.25);
    expect(totalDoGrupo(sessao, { ADULT: 1, INFANT: 0 })).toBe(150.1);
    expect(totalDoGrupo(sessao, { ADULT: 1, SENIOR: 1 })).toBeNull();
  });

  it('registro sem preço não vira sessão', () => {
    const semPreco = agendaDeTeste();
    const registro = semPreco.bookableItems[1]?.seasons[0]?.pricingRecords[0];
    if (registro) registro.pricingDetails = [];
    expect(sessoesDoDia(semPreco, '2027-01-10')).toEqual([]);
  });
});

describe('trajeto estimado (plano B)', () => {
  it('linha reta × 1,35 dividida pela velocidade do meio', () => {
    const a = { lat: -27.5954, lon: -48.548 };
    const b = { lat: -27.6054, lon: -48.548 }; // ~1,11 km ao sul
    const ape = estimarTrajeto(a, b, 'a-pe');
    expect(ape.distanciaKm).toBe(1.5);
    expect(ape.duracaoMinutos).toBe(18);
    expect(estimarTrajeto(a, b, 'bicicleta').duracaoMinutos).toBe(6);
    expect(estimarTrajeto(a, b, 'carro').duracaoMinutos).toBe(3);
    expect(estimarTrajeto(a, a, 'carro').duracaoMinutos).toBe(1);
  });
});

describe('geo', () => {
  it('distância Florianópolis–São Paulo perto de 490 km', () => {
    expect(
      distanciaKm({ lat: -27.5954, lon: -48.548 }, { lat: -23.5505, lon: -46.6333 }),
    ).toBeCloseTo(490, -1);
  });
  it('normaliza nomes de fontes diferentes', () => {
    expect(normalizarNome('  São Luís — Centro! ')).toBe('sao luis centro');
  });
});

describe('clima', () => {
  it('códigos WMO viram sol, nuvens ou chuva', () => {
    expect([0, 1, 2, 45, 51, 95].map(condicaoDoCodigo)).toEqual([
      'sol',
      'sol',
      'nuvens',
      'nuvens',
      'chuva',
      'chuva',
    ]);
  });

  it('acha o dia na previsão real gravada', () => {
    const previsao = (gravacao('openmeteo-previsao') as { daily: Diario }).daily;
    const data = previsao.time[3] ?? '';
    const dia = diaDaPrevisao(previsao, data);
    expect(dia?.temperaturaMax).toBe(previsao.temperature_2m_max[3]);
    expect(diaDaPrevisao(previsao, '1999-01-01')).toBeNull();
  });

  it('clima típico de janeiro e julho pelo histórico real gravado', () => {
    const historico = (gravacao('openmeteo-historico') as { daily: Diario }).daily;
    const janeiro = climaTipico(historico, 1);
    const julho = climaTipico(historico, 7);
    expect(janeiro && julho).toBeTruthy();
    expect(janeiro?.temperaturaMax ?? 0).toBeGreaterThan(julho?.temperaturaMax ?? 99);
  });

  it('decide a condição típica pela fração de dias com chuva', () => {
    const base = (chuva: number[]): Diario => ({
      time: chuva.map((_, i) => `2025-03-${String(i + 1).padStart(2, '0')}`),
      weather_code: chuva.map(() => 0),
      temperature_2m_max: chuva.map(() => 30),
      temperature_2m_min: chuva.map(() => 20),
      precipitation_sum: chuva,
    });
    expect(climaTipico(base([5, 5, 5, 0]), 3)?.condicao).toBe('chuva');
    expect(climaTipico(base([5, 5, 0, 0, 0]), 3)?.condicao).toBe('nuvens');
    expect(climaTipico(base([5, 0, 0, 0, 0]), 3)?.condicao).toBe('sol');
    expect(climaTipico(base([5]), 4)).toBeNull();
  });
});

describe('pontos do OSM', () => {
  const elementos = (gravacao('overpass-florianopolis') as { elements: ElementoOsm[] }).elements;
  const agora = '2026-12-12T00:00:00.000Z';

  it('converte os elementos reais gravados em pontos com id da cidade', () => {
    const pontos = elementos.flatMap((e) => pontoDoOsm(e, 'florianopolis-sc', agora) ?? []);
    expect(pontos.length).toBeGreaterThan(10);
    expect(pontos.every((p) => p.id.startsWith('osm:florianopolis-sc:'))).toBe(true);
  });

  it('museu é "site oficial", salvo fee=no; praça é gratuita, salvo fee=yes', () => {
    const el = (tags: Record<string, string>): ElementoOsm => ({
      type: 'node',
      id: 1,
      lat: 1,
      lon: 2,
      tags: { name: 'X', ...tags },
    });
    expect(pontoDoOsm(el({ tourism: 'museum' }), 'c', agora)?.etiqueta).toBe('site-oficial');
    expect(pontoDoOsm(el({ tourism: 'museum', fee: 'no' }), 'c', agora)?.etiqueta).toBe('gratuito');
    expect(pontoDoOsm(el({ leisure: 'park' }), 'c', agora)).toMatchObject({
      etiqueta: 'gratuito',
      tipo: 'parque',
    });
    expect(pontoDoOsm(el({ leisure: 'park', fee: 'yes' }), 'c', agora)?.etiqueta).toBe(
      'site-oficial',
    );
    expect(
      pontoDoOsm(
        el({ shop: 'x', opening_hours: 'Mo-Fr 09:00-17:00', website: 'https://x' }),
        'c',
        agora,
      ),
    ).toMatchObject({
      tipo: 'ponto turístico',
      horario: 'Mo-Fr 09:00-17:00',
      site: 'https://x',
    });
  });

  it('usa o centro de vias e áreas, e ignora quem não tem nome ou posição', () => {
    const via: ElementoOsm = {
      type: 'way',
      id: 7,
      center: { lat: 3, lon: 4 },
      tags: { name: 'Praia', natural: 'beach' },
    };
    expect(pontoDoOsm(via, 'c', agora)).toMatchObject({
      id: 'osm:c:way/7',
      lat: 3,
      lon: 4,
      tipo: 'praia',
    });
    expect(
      pontoDoOsm({ type: 'node', id: 1, tags: { name: 'Sem posição' } }, 'c', agora),
    ).toBeNull();
    expect(pontoDoOsm({ type: 'node', id: 1, lat: 1, lon: 1, tags: {} }, 'c', agora)).toBeNull();
  });

  it('a Viator vence quando o nome é igual e o lugar está a menos de 300 m', () => {
    const p = pontoDoOsm(
      { type: 'node', id: 1, lat: -27.5954, lon: -48.548, tags: { name: 'Mercado Público' } },
      'c',
      agora,
    );
    const longe = pontoDoOsm(
      { type: 'node', id: 2, lat: -27.7, lon: -48.548, tags: { name: 'Mercado Público' } },
      'c',
      agora,
    );
    const atracao = (lat: number | null): Atracao => ({
      codigo: 'A',
      cidadeId: 'c',
      nome: 'Mercado Publico',
      lat,
      lon: lat === null ? null : -48.5481,
      faixas: [],
      link: '',
      avaliacoes: 0,
      aPartirDe: null,
      atualizadoEm: agora,
    });
    if (!p || !longe) throw new Error('pontos de teste inválidos');
    expect(semDuplicarViator([p, longe], [atracao(-27.5955)]).map((x) => x.id)).toEqual([longe.id]);
    expect(semDuplicarViator([p], [atracao(null)])).toEqual([]);
  });
});

describe('moeda', () => {
  it('em reais só arredonda; em outra moeda converte pela PTAX e marca', async () => {
    const ptax = { cotacao: vi.fn().mockResolvedValue({ moeda: 'USD', reais: 5.5, dataHora: '' }) };
    await expect(emReais(10.005, 'BRL', ptax, new Date())).resolves.toEqual({
      valor: 10.01,
      moeda: 'BRL',
      convertido: false,
    });
    await expect(emReais(10, 'USD', ptax, new Date())).resolves.toEqual({
      valor: 55,
      moeda: 'BRL',
      convertido: true,
    });
    expect(ptax.cotacao).toHaveBeenCalledTimes(1);
  });
});
