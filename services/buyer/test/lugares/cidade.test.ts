import { describe, expect, it } from 'vitest';
import { gravarCidade, lerCidade, nomeDoArquivo } from '../../src/lugares/arquivo.js';
import {
  ATRIBUICAO_OVERTURE,
  CIDADES,
  distanciaKm,
  type LinhaOverture,
  montarCidade,
  normalizar,
  VERSAO_OVERTURE,
} from '../../src/lugares/cidade.js';
import { TIPOS, tipoDaCategoriaOverture, tipoPorId } from '../../src/lugares/tipos.js';

const CAMPO_GRANDE = CIDADES[0];
if (!CAMPO_GRANDE) throw new Error('Falta Campo Grande na lista de cidades');

function linha(extra: Partial<LinhaOverture>): LinhaOverture {
  return {
    id: 'id-1',
    nome: 'Parque das Nações Indígenas',
    categoria: 'park',
    confianca: 0.9,
    lat: -20.4556,
    lon: -54.5713,
    fontes: [
      { dataset: 'Overture', license: 'CDLA-Permissive-2.0' },
      { dataset: 'meta', license: 'CDLA-Permissive-2.0' },
    ],
    ...extra,
  };
}

describe('tabela de tipos', () => {
  it('cada categoria do Overture vira um tipo só', () => {
    const categorias = TIPOS.flatMap((t) => t.overture);
    expect(new Set(categorias).size).toBe(categorias.length);
  });

  it('ids únicos, e todo tipo tem período, companhia e categoria', () => {
    expect(new Set(TIPOS.map((t) => t.id)).size).toBe(TIPOS.length);
    for (const t of TIPOS) {
      expect(t.periodos.length).toBeGreaterThan(0);
      expect(t.boaPara.length).toBeGreaterThan(0);
      expect(t.categorias.length).toBeGreaterThan(0);
    }
  });

  it('bar e balada são só para adultos; categorias ruidosas ficam de fora', () => {
    expect(tipoPorId('bar')?.soAdultos).toBe(true);
    expect(tipoPorId('balada')?.soAdultos).toBe(true);
    expect(tipoDaCategoriaOverture('historic_site')).toBeUndefined();
    expect(tipoDaCategoriaOverture(null)).toBeUndefined();
    expect(tipoDaCategoriaOverture('bowling_alley')?.id).toBe('boliche');
  });
});

describe('montarCidade', () => {
  const agora = new Date('2026-12-13T12:00:00Z');

  it('guarda o lugar com o tipo do app, a fonte e a atribuição', () => {
    const cidade = montarCidade(CAMPO_GRANDE, [linha({})], agora);
    expect(cidade).toMatchObject({
      id: 'campo-grande-ms',
      versaoOverture: VERSAO_OVERTURE,
      geradoEm: '2026-12-13T12:00:00.000Z',
      atribuicao: ATRIBUICAO_OVERTURE,
    });
    expect(cidade.lugares).toEqual([
      {
        id: 'id-1',
        nome: 'Parque das Nações Indígenas',
        tipo: 'parque',
        lat: -20.4556,
        lon: -54.5713,
        fontes: [{ dataset: 'meta', licenca: 'CDLA-Permissive-2.0' }],
      },
    ]);
  });

  it('guarda o endereço do lugar, sem espaços sobrando, e só quando existe (M4)', () => {
    const cidade = montarCidade(
      CAMPO_GRANDE,
      [
        linha({ id: 'com', endereco: '  Av. Afonso   Pena, 601 ' }),
        linha({ id: 'vazio', nome: 'Outro', endereco: '   ' }),
        linha({ id: 'nulo', nome: 'Mais um', endereco: null }),
      ],
      agora,
    );
    const porId = new Map(cidade.lugares.map((l) => [l.id, l]));
    expect(porId.get('com')?.endereco).toBe('Av. Afonso Pena, 601');
    expect(porId.get('vazio')).not.toHaveProperty('endereco');
    expect(porId.get('nulo')).not.toHaveProperty('endereco');
    expect(lerCidade(gravarCidade(cidade))).toEqual(cidade);
  });

  it('descarta categoria fora da tabela, sem nome ou com confiança baixa', () => {
    const cidade = montarCidade(
      CAMPO_GRANDE,
      [
        linha({ id: 'a', categoria: 'historic_site' }),
        linha({ id: 'b', nome: '   ' }),
        linha({ id: 'c', nome: null }),
        linha({ id: 'd', confianca: 0.3 }),
        linha({ id: 'e', confianca: null }),
      ],
      agora,
    );
    expect(cidade.lugares).toEqual([]);
  });

  it('junta duplicados (mesmo nome e tipo a menos de 50 m) e fica com o mais confiável', () => {
    const cidade = montarCidade(
      CAMPO_GRANDE,
      [
        linha({ id: 'fraco', nome: 'Espetos do Guera', categoria: 'beer_garden', confianca: 0.6 }),
        linha({
          id: 'forte',
          nome: 'ESPETOS DO GUERÁ',
          categoria: 'bar',
          confianca: 0.95,
          lat: -20.45562,
        }),
        // Mesmo nome, mas a 1 km: é outro lugar.
        linha({ id: 'longe', nome: 'Espetos do Guera', categoria: 'bar', lat: -20.4646 }),
      ],
      agora,
    );
    expect(cidade.lugares.map((l) => l.id).sort()).toEqual(['forte', 'longe']);
  });

  it('ignora fontes sem nome ou sem licença', () => {
    const cidade = montarCidade(
      CAMPO_GRANDE,
      [
        linha({
          fontes: [
            { dataset: null, license: 'CC0-1.0' },
            { dataset: 'meta', license: null },
          ],
        }),
      ],
      agora,
    );
    expect(cidade.lugares[0]?.fontes).toEqual([]);
  });
});

describe('arquivo da cidade', () => {
  it('grava e lê de volta o mesmo conteúdo', () => {
    const cidade = montarCidade(CAMPO_GRANDE, [linha({})], new Date());
    expect(lerCidade(gravarCidade(cidade))).toEqual(cidade);
    expect(nomeDoArquivo('campo-grande-ms')).toBe('campo-grande-ms.json.gz');
  });

  it('recusa um arquivo fora do formato', () => {
    const errado = gravarCidade({ id: 1 } as never);
    expect(() => lerCidade(errado)).toThrow('formato inesperado');
    expect(() => lerCidade(gravarCidade(null as never))).toThrow('formato inesperado');
    const lugarRuim = gravarCidade({
      ...montarCidade(CAMPO_GRANDE, [], new Date()),
      lugares: [{ id: 'x', nome: 'y', tipo: 'bar', lat: 'a', lon: 1, fontes: [] }],
    } as never);
    expect(() => lerCidade(lugarRuim)).toThrow('formato inesperado');
    const enderecoRuim = gravarCidade({
      ...montarCidade(CAMPO_GRANDE, [], new Date()),
      lugares: [{ id: 'x', nome: 'y', tipo: 'bar', lat: 1, lon: 1, endereco: 3, fontes: [] }],
    } as never);
    expect(() => lerCidade(enderecoRuim)).toThrow('formato inesperado');
  });
});

describe('utilitários', () => {
  it('distância em linha reta de cerca de 1,1 km por centésimo de grau de latitude', () => {
    expect(distanciaKm({ lat: -20.45, lon: -54.57 }, { lat: -20.46, lon: -54.57 })).toBeCloseTo(
      1.112,
      2,
    );
  });

  it('normaliza acento, caixa e espaços', () => {
    expect(normalizar('  Praça   Ary  COELHO ')).toBe('praca ary coelho');
  });
});
