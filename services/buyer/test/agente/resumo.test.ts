import { describe, expect, it } from 'vitest';
import { catalogo } from '../../../seller/src/ofertas.js';
import { catalogoParaModelo, entregaParaModelo, horaLocal } from '../../src/agente/resumo.js';
import { PAY_TO } from '../carteira/seller-na-memoria.js';

const CONSULTA = '2026-12-14T15:10:00.000Z';
const FOTO = { titulo: 'File:x.jpg', url: 'https://u', autor: 'A', licenca: 'CC BY 4.0' };

describe('o que o modelo vê (revisão de desempenho do M1.1)', () => {
  it('o catálogo vira o preço e a entrega de cada ferramenta, sem rede, contrato nem destinatário', () => {
    const resumo = catalogoParaModelo(catalogo(PAY_TO));
    expect(resumo).toEqual([
      expect.objectContaining({
        ferramenta: 'comprar_ficha',
        precoUsdc: '0.01',
        concorreCom: 'comprar_guia',
      }),
      expect.objectContaining({ ferramenta: 'comprar_guia', precoUsdc: '0.03' }),
      expect.objectContaining({ ferramenta: 'comprar_clima', precoUsdc: '0.02' }),
    ]);
    expect(JSON.stringify(resumo)).not.toContain(PAY_TO);
    expect(catalogoParaModelo({ outro: 1 })).toEqual({ outro: 1 });
  });

  it('a Ficha vai sem a foto, a posição e os créditos', () => {
    const corpo = {
      encontrado: true,
      consultadoEm: CONSULTA,
      dados: {
        wikidata: 'Q1',
        nome: 'Parque',
        tipos: ['parque'],
        patrimonio: [],
        temArtigoNaWikipedia: true,
        posicao: { lat: 1, lon: 2 },
        distanciaKm: 0.1,
        foto: FOTO,
      },
      creditos: [{ fonte: 'Wikidata' }],
    };
    expect(entregaParaModelo('ficha', corpo)).toEqual({
      consultadoAs: '11:10',
      dados: {
        nome: 'Parque',
        tipos: ['parque'],
        patrimonio: [],
        temArtigoNaWikipedia: true,
        distanciaKm: 0.1,
        temFoto: true,
      },
    });
  });

  it('o Guia vai com o texto e só o número de fotos', () => {
    const corpo = {
      encontrado: true,
      consultadoEm: CONSULTA,
      dados: {
        titulo: 'Parque',
        artigo: 'https://pt.wikipedia.org/wiki/Parque',
        resumo: 'Um parque.',
        secoes: [{ titulo: 'História', texto: 'Antigo.' }],
        fotos: [FOTO, FOTO],
      },
      creditos: [],
    };
    expect(entregaParaModelo('guia', corpo)).toEqual({
      consultadoAs: '11:10',
      dados: {
        titulo: 'Parque',
        resumo: 'Um parque.',
        secoes: [{ titulo: 'História', texto: 'Antigo.' }],
        fotos: 2,
      },
    });
  });

  it('o Clima vai por hora, no horário local, com o sol e a lua', () => {
    const corpo = {
      encontrado: true,
      consultadoEm: CONSULTA,
      dados: {
        posicao: { lat: 1, lon: 2 },
        horas: [
          { hora: '2026-12-14T22:00:00Z', temperaturaC: 25, chuvaMm: 0.4, simbolo: 'rain' },
          { hora: '2026-12-14T23:00:00Z' },
        ],
        chuva: { totalMm: 0.4, horasComChuva: 1, vaiChover: true },
        sol: { nascer: '2026-12-14T04:51-04:00', por: '2026-12-14T18:13-04:00' },
        lua: { fase: 'crescente', graus: 44 },
      },
      creditos: [],
    };
    expect(entregaParaModelo('clima', corpo)).toEqual({
      consultadoAs: '11:10',
      dados: {
        porHora: ['18:00, 25 °C, 0.4 mm, rain', '19:00'],
        chuva: { totalMm: 0.4, horasComChuva: 1, vaiChover: true },
        sol: { nascer: '04:51', por: '18:13' },
        lua: 'crescente',
      },
    });
  });

  it('um formato inesperado vai como veio, sem perder dado', () => {
    const semInformacao = { encontrado: false, motivo: 'Sem artigo.' };
    expect(entregaParaModelo('guia', semInformacao)).toEqual(semInformacao);
    const outro = { encontrado: true, consultadoEm: CONSULTA, dados: { x: 1 } };
    for (const oferta of ['ficha', 'guia', 'clima'] as const) {
      expect(entregaParaModelo(oferta, outro)).toEqual({ consultadoAs: '11:10', dados: { x: 1 } });
    }
    expect(horaLocal('não é data')).toBe('não é data');
  });
});
