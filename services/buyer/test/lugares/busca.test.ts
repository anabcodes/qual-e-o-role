import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lerCidade } from '../../src/lugares/arquivo.js';
import {
  AVISO_HORARIO,
  buscarLugares,
  localizarPorNome,
  lugarMaisPerto,
  lugarPorId,
  meSurpreenda,
  periodoDe,
  RAIO_POR_MODO,
} from '../../src/lugares/busca.js';
import { cidadeQueCobre, distanciaKm } from '../../src/lugares/cidade.js';
import { tipoPorId } from '../../src/lugares/tipos.js';

// Recorte real de Campo Grande (Overture 2026-11-18.0), 1,5 km em volta do Parque das Nações
// Indígenas, gerado pelo `npm run gerar-cidade -- campo-grande-ms --recorte=...`.
const cidade = lerCidade(
  readFileSync(new URL('../fixtures/campo-grande-ms-recorte.json.gz', import.meta.url)),
);
const PARQUE = { lat: -20.456, lon: -54.572 };

describe('buscarLugares', () => {
  it('traz só os tipos pedidos, dentro do raio a pé, com distância e "confirme o horário"', () => {
    const resultados = buscarLugares(cidade, { posicao: PARQUE, tipos: ['museu'] });
    expect(resultados.length).toBeGreaterThan(0);
    for (const r of resultados) {
      expect(r.tipo).toBe('museu');
      expect(r.distanciaKm).toBeLessThanOrEqual(RAIO_POR_MODO.a_pe);
      expect(r.horario).toBe(AVISO_HORARIO);
      expect(r.fontes.length).toBeGreaterThan(0);
    }
    expect(resultados.map((r) => r.nome)).toContain('Museu das Culturas Dom Bosco');
  });

  it('leva o endereço do arquivo da cidade, quando o lugar tem (M4)', () => {
    const resultados = buscarLugares(cidade, { posicao: PARQUE, limite: 500 });
    const museu = resultados.find((r) => r.nome === 'Museu das Culturas Dom Bosco');
    expect(museu?.endereco).toBe('Pq. das Nações Indígenas');
    const semEndereco = resultados.find((r) => r.nome === 'Praça Flamboyant');
    expect(semEndereco).toBeDefined();
    expect(semEndereco).not.toHaveProperty('endereco');
  });

  it('o raio muda com o modo de ir', () => {
    const longe = { lat: -20.47, lon: -54.6 };
    const aPe = buscarLugares(cidade, { posicao: longe, limite: 500 });
    const deCarro = buscarLugares(cidade, { posicao: longe, modo: 'carro', limite: 500 });
    expect(deCarro.length).toBeGreaterThan(aPe.length);
    for (const r of aPe) expect(r.distanciaKm).toBeLessThanOrEqual(2);
  });

  it('filtra por categoria da tela', () => {
    const resultados = buscarLugares(cidade, { posicao: PARQUE, categoria: 'cultura', limite: 50 });
    expect(resultados.length).toBeGreaterThan(0);
    for (const r of resultados) expect(tipoPorId(r.tipo)?.categorias).toContain('cultura');
  });

  it('com crianças, tira bar e balada', () => {
    const comAdultos = buscarLugares(cidade, { posicao: PARQUE, tipos: ['bar'], limite: 50 });
    expect(comAdultos.length).toBeGreaterThan(0);
    expect(
      buscarLugares(cidade, { posicao: PARQUE, tipos: ['bar'], companhia: 'familia' }),
    ).toEqual([]);
  });

  it('o período típico só ordena: à noite, o bar vem antes do café, e o café continua', () => {
    const tipos = ['bar', 'cafe'];
    const noite = buscarLugares(cidade, { posicao: PARQUE, tipos, periodo: 'noite', limite: 50 });
    const manha = buscarLugares(cidade, { posicao: PARQUE, tipos, periodo: 'manha', limite: 50 });
    expect(noite[0]?.tipo).toBe('bar');
    expect(manha[0]?.tipo).toBe('cafe');
    expect(noite.some((r) => r.tipo === 'cafe')).toBe(true);
  });

  it('companhia e grupo grande mudam a ordem', () => {
    const tipos = ['sinuca', 'museu'];
    const amigos = buscarLugares(cidade, {
      posicao: PARQUE,
      tipos,
      companhia: 'amigos',
      grupoGrande: true,
    });
    const sozinho = buscarLugares(cidade, { posicao: PARQUE, tipos, companhia: 'sozinho' });
    expect(amigos[0]?.tipo).toBe('sinuca');
    expect(sozinho[0]?.tipo).toBe('museu');
  });

  it('respeita o limite e, com a mesma pontuação, ordena pela distância', () => {
    const resultados = buscarLugares(cidade, {
      posicao: PARQUE,
      tipos: ['restaurante'],
      limite: 3,
    });
    expect(resultados).toHaveLength(3);
    const distancias = resultados.map((r) => r.distanciaKm);
    expect([...distancias].sort((a, b) => a - b)).toEqual(distancias);
  });
});

describe('localizarPorNome', () => {
  it('acha um lugar só, sem acento e sem caixa, mesmo com várias entradas no mapa', () => {
    const r = localizarPorNome(cidade, 'parque das nacoes indigenas');
    expect(r.status).toBe('um');
    if (r.status === 'um') expect(r.lugar.nome).toBe('Parque das Nações Indígenas');
  });

  it('com mais de um lugar possível, devolve as opções', () => {
    const r = localizarPorNome(cidade, 'museu');
    expect(r.status).toBe('varios');
    if (r.status === 'varios') expect(r.opcoes.length).toBeGreaterThan(1);
  });

  it('sem nada parecido, ou com texto curto demais, não chuta', () => {
    expect(localizarPorNome(cidade, 'Ibirapuera')).toEqual({ status: 'nenhum' });
    expect(localizarPorNome(cidade, 'pq')).toEqual({ status: 'nenhum' });
  });
});

describe('lugarMaisPerto (M3)', () => {
  it('dá o lugar conhecido mais perto, dentro do raio', () => {
    const lugar = lugarMaisPerto(cidade, PARQUE);
    expect(lugar).toBeDefined();
    const maisPerto = Math.min(
      ...cidade.lugares.filter((l) => tipoPorId(l.tipo)).map((l) => distanciaKm(PARQUE, l)),
    );
    expect(lugar?.distanciaKm).toBe(Math.round(maisPerto * 10) / 10);
    expect(lugar?.distanciaKm).toBeLessThanOrEqual(1);
  });

  it('sem lugar no raio, não dá nome', () => {
    expect(lugarMaisPerto(cidade, PARQUE, 0)).toBeUndefined();
    expect(lugarMaisPerto(cidade, { lat: 0, lon: 0 })).toBeUndefined();
  });
});

describe('lugarPorId (M6)', () => {
  it('acha o lugar pelo id em qualquer cidade, e nada para um id desconhecido', () => {
    const museu = cidade.lugares.find((l) => l.nome === 'Museu das Culturas Dom Bosco');
    if (!museu) throw new Error('Sem o museu no recorte.');
    expect(lugarPorId([cidade], museu.id)).toMatchObject({
      id: museu.id,
      nomeDoTipo: 'Museu',
      endereco: 'Pq. das Nações Indígenas',
    });
    expect(lugarPorId([cidade], 'nao-existe')).toBeUndefined();
    expect(lugarPorId([], museu.id)).toBeUndefined();
  });
});

describe('meSurpreenda', () => {
  it('sorteia um lugar de um tipo raro na cidade, dentro do raio', () => {
    const contagem = new Map<string, number>();
    for (const l of cidade.lugares) contagem.set(l.tipo, (contagem.get(l.tipo) ?? 0) + 1);

    const escolhido = meSurpreenda(cidade, { posicao: PARQUE }, () => 0);
    expect(escolhido).toBeDefined();
    if (!escolhido) return;
    expect(distanciaKm(PARQUE, escolhido)).toBeLessThanOrEqual(2);
    // Nunca o tipo mais comum (restaurante tem 22 no recorte).
    expect(contagem.get(escolhido.tipo)).toBeLessThan(contagem.get('restaurante') ?? 0);
  });

  it('o sorteio muda o lugar, e o valor máximo não passa do fim da lista', () => {
    const primeiro = meSurpreenda(cidade, { posicao: PARQUE }, () => 0);
    const ultimo = meSurpreenda(cidade, { posicao: PARQUE }, () => 0.999999);
    expect(primeiro?.id).not.toBe(ultimo?.id);
    expect(meSurpreenda(cidade, { posicao: PARQUE }, () => 1)).toEqual(ultimo);
  });

  it('sem nada no raio, não sorteia', () => {
    expect(meSurpreenda(cidade, { posicao: { lat: -20.9, lon: -55.5 } })).toBeUndefined();
  });
});

describe('periodoDe e cidadeQueCobre', () => {
  it('usa o horário de Campo Grande (UTC−4)', () => {
    expect(periodoDe(new Date('2026-12-13T13:00:00Z'))).toBe('manha'); // 9h
    expect(periodoDe(new Date('2026-12-13T19:00:00Z'))).toBe('tarde'); // 15h
    expect(periodoDe(new Date('2026-12-13T23:30:00Z'))).toBe('noite'); // 19h30
    expect(periodoDe(new Date('2026-12-13T06:00:00Z'))).toBe('noite'); // 2h
  });

  it('sabe se a posição está numa cidade coberta', () => {
    expect(cidadeQueCobre(PARQUE)?.id).toBe('campo-grande-ms');
    expect(cidadeQueCobre({ lat: -23.55, lon: -46.63 })).toBeUndefined();
  });
});
