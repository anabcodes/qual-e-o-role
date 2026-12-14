import { describe, expect, it } from 'vitest';
import { fotosDoCommons, semHtml, tituloDeArquivo } from '../src/fontes/commons.js';
import { faseDaLua, offsetAproximado } from '../src/fontes/metno.js';
import { dividirArtigo, encurtar } from '../src/fontes/wikipedia.js';
import { clima, ficha, guia } from '../src/produtos.js';
import { CENARIOS, GRAVADO_EM, clienteFixo, clienteGravado } from './ajuda.js';

describe('Ficha do lugar (Wikidata, respostas reais)', () => {
  it('acha o parque pelo nome e confirma pela coordenada, com foto e créditos', async () => {
    const { http, chamadas } = clienteGravado();
    const entrega = await ficha(http, CENARIOS.parque, GRAVADO_EM);

    expect(entrega.status).toBe(200);
    expect(entrega.corpo).toMatchObject({
      encontrado: true,
      consultadoEm: GRAVADO_EM.toISOString(),
      dados: {
        wikidata: 'Q10345475',
        nome: 'Parque das Nações Indígenas',
        tipos: ['parque'],
        temArtigoNaWikipedia: true,
        foto: { autor: 'Giovanni Gabas Coelho', licenca: 'CC BY-SA 3.0' },
      },
      creditos: [
        { fonte: 'Wikidata', licenca: 'CC0 1.0', url: 'https://www.wikidata.org/wiki/Q10345475' },
        { fonte: 'Wikimedia Commons, foto de Giovanni Gabas Coelho', licenca: 'CC BY-SA 3.0' },
      ],
    });
    // A posição do Overture fica a ~3 km da do Wikidata: o raio de confirmação é folgado.
    expect((entrega.corpo.dados as { distanciaKm: number }).distanciaKm).toBeCloseTo(3.3, 1);
    // Toda chamada leva o User-Agent do app (termos da Wikimedia).
    expect(chamadas.every((c) => c.cabecalhos['user-agent'] === 'QualEORole/1.0 (teste)')).toBe(
      true,
    );
  });

  it('responde que não há informação quando o Wikidata não tem o lugar (RF-23)', async () => {
    const { http } = clienteGravado();
    const entrega = await ficha(http, CENARIOS.semItem, GRAVADO_EM);
    expect(entrega).toEqual({
      status: 404,
      corpo: {
        encontrado: false,
        motivo: 'Nenhum item do Wikidata com esse nome perto dessa posição.',
        consultadoEm: GRAVADO_EM.toISOString(),
      },
    });
  });

  it('descarta um homônimo longe da posição informada', async () => {
    const { http } = clienteGravado();
    const longe = { ...CENARIOS.parque, posicao: { lat: -23.5874, lon: -46.6576 } };
    const entrega = await ficha(http, longe, GRAVADO_EM);
    expect(entrega.status).toBe(404);
  });
});

describe('Guia do lugar (Wikipedia e Commons, respostas reais)', () => {
  it('entrega resumo, seções e até 3 fotos com autor e licença', async () => {
    const { http } = clienteGravado();
    const entrega = await guia(http, CENARIOS.parque, GRAVADO_EM);
    expect(entrega.status).toBe(200);

    const dados = entrega.corpo.dados as {
      titulo: string;
      resumo: string;
      secoes: { titulo: string; texto: string }[];
      fotos: { autor: string; licenca: string }[];
    };
    expect(dados.titulo).toBe('Parque das Nações Indígenas');
    expect(dados.resumo).toMatch(/^O Parque das Nações Indígenas é um parque urbano/);
    expect(dados.resumo.length).toBeLessThanOrEqual(1200);
    expect(dados.secoes.map((s) => s.titulo)).toEqual([
      'Horário de funcionamento e normas',
      'Conjunto arquitetônico',
      'Eventos',
      'História',
    ]);
    expect(dados.fotos).toHaveLength(3);
    for (const foto of dados.fotos) {
      expect(foto.autor).not.toBe('');
      expect(foto.licenca).not.toBe('');
    }
    expect(entrega.corpo.creditos).toContainEqual({
      fonte: 'Wikipedia, artigo "Parque das Nações Indígenas"',
      licenca: 'CC BY-SA 4.0',
      url: 'https://pt.wikipedia.org/wiki/Parque_das_Na%C3%A7%C3%B5es_Ind%C3%ADgenas',
      aviso: 'Trechos resumidos do artigo; o texto entregue continua sob CC BY-SA 4.0.',
    });
  });

  it('responde que não há artigo quando o item não tem página na Wikipedia (RF-23)', async () => {
    const { http } = clienteGravado();
    const entrega = await guia(http, CENARIOS.semArtigo, GRAVADO_EM);
    expect(entrega.status).toBe(404);
    expect(entrega.corpo.motivo).toBe('O lugar não tem artigo na Wikipedia em português.');
  });

  it('responde que não há informação quando nem o item existe', async () => {
    const { http } = clienteGravado();
    expect((await guia(http, CENARIOS.semItem, GRAVADO_EM)).status).toBe(404);
  });
});

describe('Clima e céu (MET Norway, respostas reais)', () => {
  it('entrega 12 horas, chuva, sol e lua, com a coordenada em 4 casas', async () => {
    const { http, chamadas } = clienteGravado();
    const entrega = await clima(
      http,
      { lat: CENARIOS.clima.lat + 0.000049, lon: CENARIOS.clima.lon },
      GRAVADO_EM,
    );
    expect(entrega.status).toBe(200);

    const dados = entrega.corpo.dados as {
      posicao: { lat: number; lon: number };
      horas: { hora: string }[];
      chuva: { vaiChover: boolean; horasComChuva: number };
      sol: { por?: string };
      lua?: { fase: string };
    };
    expect(dados.posicao).toEqual(CENARIOS.clima);
    expect(dados.horas).toHaveLength(12);
    expect(Date.parse(dados.horas[0]?.hora ?? '')).toBeLessThanOrEqual(GRAVADO_EM.getTime());
    expect(dados.chuva.vaiChover).toBe(dados.chuva.horasComChuva > 0);
    expect(dados.sol.por).toMatch(/-04:00$/);
    expect(dados.lua?.fase).toBe('crescente');
    expect(chamadas.every((c) => !/\d\.\d{5}/.test(c.url))).toBe(true);
    expect(entrega.corpo.creditos).toEqual([
      expect.objectContaining({ fonte: 'Dados da MET Norway', licenca: 'NLOD 2.0 e CC BY 4.0' }),
    ]);
  });

  it('sem previsão para as próximas horas, responde que não há informação', async () => {
    const http = clienteFixo({ properties: { timeseries: [] } });
    const entrega = await clima(http, CENARIOS.clima, GRAVADO_EM);
    expect(entrega.status).toBe(404);
    expect(entrega.corpo.motivo).toBe('A MET Norway não tem previsão para as próximas horas.');
  });

  it('o fuso aproximado escolhe o dia certo e a fase da lua tem nome', () => {
    expect(offsetAproximado(-54.6)).toBe('-04:00');
    expect(offsetAproximado(10.7)).toBe('+01:00');
    expect(offsetAproximado(0)).toBe('+00:00');
    expect(offsetAproximado(179.9)).toBe('+12:00');
    expect(faseDaLua(0)).toBe('nova');
    expect(faseDaLua(90)).toBe('quarto crescente');
    expect(faseDaLua(180)).toBe('cheia');
    expect(faseDaLua(270)).toBe('quarto minguante');
    expect(faseDaLua(355)).toBe('nova');
    expect(faseDaLua(-45)).toBe('minguante');
  });
});

describe('fotos do Commons', () => {
  const pagina = (titulo: string, extra: Record<string, unknown> = {}): unknown => ({
    title: titulo,
    imageinfo: [
      {
        thumburl: `https://upload.example/${titulo}?utm_source=x&w=1`,
        thumbwidth: 800,
        thumbheight: 600,
        descriptionurl: `https://commons.example/${titulo}`,
        mime: 'image/jpeg',
        extmetadata: {
          Artist: { value: '<a href="//x">Fulana &amp; Cia</a>' },
          LicenseShortName: { value: 'CC BY 4.0' },
          Restrictions: { value: '' },
        },
      },
    ],
    ...extra,
  });

  it('deixa de fora direito de imagem, NC/ND, sem autor, formato errado e arquivo ausente', async () => {
    const http = clienteFixo({
      query: {
        normalized: [{ from: 'File:boa_foto.jpg', to: 'File:boa foto.jpg' }],
        pages: [
          pagina('File:boa foto.jpg'),
          pagina('File:pessoa.jpg', {
            categories: [{ title: 'Category:Personality rights warning' }],
          }),
          {
            ...(pagina('File:restrita.jpg') as object),
            imageinfo: [
              {
                thumburl: 'https://u/r.jpg',
                descriptionurl: 'https://c/r',
                mime: 'image/jpeg',
                extmetadata: {
                  Artist: { value: 'A' },
                  LicenseShortName: { value: 'CC BY 4.0' },
                  Restrictions: { value: 'personality' },
                },
              },
            ],
          },
          {
            title: 'File:nc.jpg',
            imageinfo: [
              {
                thumburl: 'https://u/nc.jpg',
                descriptionurl: 'https://c/nc',
                mime: 'image/jpeg',
                extmetadata: {
                  Artist: { value: 'A' },
                  LicenseShortName: { value: 'CC BY-NC 2.0' },
                },
              },
            ],
          },
          {
            title: 'File:sem-autor.jpg',
            imageinfo: [
              {
                thumburl: 'https://u/s.jpg',
                descriptionurl: 'https://c/s',
                mime: 'image/jpeg',
                extmetadata: { LicenseShortName: { value: 'CC0' } },
              },
            ],
          },
          { ...(pagina('File:mapa.svg') as object), imageinfo: [{ mime: 'image/svg+xml' }] },
          { title: 'File:ausente.jpg', missing: true },
        ],
      },
    });
    const fotos = await fotosDoCommons(
      http,
      [
        'boa_foto.jpg',
        'pessoa.jpg',
        'restrita.jpg',
        'nc.jpg',
        'sem-autor.jpg',
        'mapa.svg',
        'ausente.jpg',
      ],
      5,
    );
    expect(fotos).toEqual([
      {
        titulo: 'File:boa foto.jpg',
        url: 'https://upload.example/File:boa%20foto.jpg?w=1',
        largura: 800,
        altura: 600,
        pagina: 'https://commons.example/File:boa foto.jpg',
        autor: 'Fulana & Cia',
        licenca: 'CC BY 4.0',
      },
    ]);
  });

  it('para no máximo pedido e não consulta nada sem títulos', async () => {
    const http = clienteFixo({ query: { pages: [pagina('File:a.jpg'), pagina('File:b.jpg')] } });
    expect(await fotosDoCommons(http, ['a.jpg', 'b.jpg'], 1)).toHaveLength(1);
    expect(await fotosDoCommons(http, [], 3)).toEqual([]);
    expect(await fotosDoCommons(http, ['a.jpg'], 0)).toEqual([]);
  });

  it('normaliza títulos e tira o HTML do autor', () => {
    expect(tituloDeArquivo('Ficheiro:Museu_Dom Bosco.jpg')).toBe('File:Museu Dom Bosco.jpg');
    expect(tituloDeArquivo('Foto.jpg')).toBe('File:Foto.jpg');
    expect(semHtml('<span>Ana &quot;B&quot;</span> &#39;C&#039; &nbsp; <b>D</b>')).toBe(
      'Ana "B" \'C\' D',
    );
    expect(semHtml('a <script')).toBe('a script');
  });
});

describe('texto do artigo', () => {
  it('separa a introdução e as seções, sem as de referência, e junta as subseções', () => {
    const texto =
      'Intro do lugar.\n\n== História ==\nFundado em 1993.\n=== Obras ===\nReforma em 2010.\n' +
      '== Vazia ==\n\n== Referências ==\nLivro.\n== Ver também ==\nOutro.';
    expect(dividirArtigo(texto)).toEqual({
      resumo: 'Intro do lugar.',
      secoes: [{ titulo: 'História', texto: 'Fundado em 1993.\nReforma em 2010.' }],
    });
  });

  it('encurta no fim de uma frase ou, sem frase, na última palavra', () => {
    expect(encurtar('Curto.', 100)).toBe('Curto.');
    expect(encurtar('Primeira frase longa. Segunda frase que passa do limite.', 30)).toBe(
      'Primeira frase longa.',
    );
    expect(encurtar('palavra '.repeat(10), 20)).toBe('palavra palavra…');
    expect(encurtar('x'.repeat(30), 10)).toBe(`${'x'.repeat(10)}…`);
  });
});
