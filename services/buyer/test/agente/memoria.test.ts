import { describe, expect, it, vi } from 'vitest';
import {
  compradasQueValem,
  type Comprada,
  VALIDADE_DO_CLIMA_MS,
} from '../../src/agente/memoria.js';
import { executarTarefa } from '../../src/agente/tarefa.js';
import { SELLER } from '../carteira/seller-na-memoria.js';
import { montar, PARQUE, PERTO_DO_PARQUE, TAREFA } from './ajuda.js';
import { responder, usar } from './roteiro.js';

const AR_LIVRE = 'Quero um rolê ao ar livre';

/** Primeiro pedido da conversa: compra o Clima e o Guia do parque. */
async function primeiroPedido() {
  const { dependencias } = await montar([
    usar('buscar_lugares', { tipos: ['parque'] }),
    [
      {
        nome: 'comprar_clima',
        entrada: { lugarId: PARQUE, motivo: 'Ver se chove no rolê ao ar livre.' },
      },
      { nome: 'comprar_guia', entrada: { lugarId: PARQUE, motivo: 'Saber o que o parque tem.' } },
    ],
    usar('mostrar_lugares', { ids: [PARQUE] }),
    responder('O parque é uma boa.'),
  ]);
  const resposta = await executarTarefa(
    { tarefaId: TAREFA, mensagem: AR_LIVRE, posicao: PERTO_DO_PARQUE },
    dependencias,
  );
  return resposta.compradas ?? [];
}

describe('memória das compras na conversa (M1.1)', () => {
  it('a resposta guarda o que a tarefa comprou, com a URL e o horário da consulta', async () => {
    const compradas = await primeiroPedido();
    expect(compradas.map((c) => c.oferta)).toEqual(['clima', 'guia']);
    const [clima, guia] = compradas;
    expect(clima).toMatchObject({ url: expect.stringContaining('/clima-e-ceu?') as string });
    expect(clima).toMatchObject({ lugarId: PARQUE });
    expect(guia).toMatchObject({ lugarId: PARQUE, lugar: 'Parque das Nações Indígenas' });
    expect(clima?.consultadoEm).toBe((clima?.dados as { consultadoEm: string }).consultadoEm);
  });

  it('"agora mesmo" depois de "ar livre": usa o Clima já comprado, sem pagar de novo', async () => {
    const compradas = await primeiroPedido();
    const { dependencias, modelo, pagar } = await montar([
      usar('buscar_lugares', { tipos: ['parque'] }),
      usar('comprar_clima', { lugarId: PARQUE, motivo: 'Ver se chove agora.' }),
      usar('mostrar_lugares', { ids: [PARQUE] }),
      responder('O céu segue firme.'),
    ]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'agora mesmo', posicao: PERTO_DO_PARQUE, compradas },
      dependencias,
    );

    expect(pagar).not.toHaveBeenCalled();
    expect(modelo.resultadosDa(2)).toEqual([
      expect.objectContaining({
        estado: 'ja_comprado',
        dados: expect.objectContaining({
          dados: expect.objectContaining({ porHora: expect.any(Array) as unknown }) as unknown,
        }) as unknown,
      }),
    ]);
    expect(resposta.compras).toEqual([]);
    expect(resposta.total.gasto).toBe('0');
    // A tela não mostra a previsão de novo: só uma linha dizendo que usou a anterior.
    expect(resposta.lugares[0]).not.toHaveProperty('clima');
    expect(resposta.reaproveitados).toEqual([
      {
        oferta: 'clima',
        lugar: 'Parque das Nações Indígenas',
        consultadoEm: compradas[0]?.consultadoEm,
      },
    ]);
    // E não guarda de novo o que não comprou.
    expect(resposta).not.toHaveProperty('compradas');
    // O prompt lista o que já foi comprado.
    const sistema = JSON.stringify(modelo.chamadas[0]?.sistema);
    expect(sistema).toContain('# Já comprado nesta conversa');
    expect(sistema).toContain(`Clima de Parque das Nações Indígenas (lugarId ${PARQUE})`);
    expect(sistema).toContain(`Guia de Parque das Nações Indígenas (lugarId ${PARQUE})`);
  });

  it('o Clima da região vale para a mesma posição, sem lugarId', async () => {
    const [climaDoParque] = await primeiroPedido();
    if (!climaDoParque) throw new Error('Sem clima no primeiro pedido.');
    const daRegiao: Comprada = {
      oferta: 'clima',
      url: `${SELLER}/clima-e-ceu?lat=-20.46&lon=-54.56`,
      dados: climaDoParque.dados,
      consultadoEm: climaDoParque.consultadoEm,
    };
    const { dependencias, modelo, pagar } = await montar([
      usar('comprar_clima', { motivo: 'Ver se chove agora.' }),
      responder('O céu segue firme.'),
    ]);
    const resposta = await executarTarefa(
      {
        tarefaId: TAREFA,
        mensagem: 'agora mesmo',
        posicao: PERTO_DO_PARQUE,
        compradas: [daRegiao],
      },
      dependencias,
    );
    expect(pagar).not.toHaveBeenCalled();
    expect(resposta).not.toHaveProperty('climaDaRegiao');
    expect(resposta.reaproveitados).toEqual([
      { oferta: 'clima', consultadoEm: daRegiao.consultadoEm },
    ]);
    expect(JSON.stringify(modelo.chamadas[0]?.sistema)).toContain('Clima da região da pessoa');
  });

  it('o Guia de um lugar de um pedido anterior vale sem buscar o lugar de novo', async () => {
    const compradas = await primeiroPedido();
    const { dependencias, pagar } = await montar([
      usar('comprar_guia', { lugarId: PARQUE, motivo: 'A pessoa pediu mais detalhes.' }),
      responder('O parque tem lago e museus.'),
    ]);
    const resposta = await executarTarefa(
      {
        tarefaId: TAREFA,
        mensagem: 'me conta mais do parque',
        posicao: PERTO_DO_PARQUE,
        compradas,
      },
      dependencias,
    );
    expect(pagar).not.toHaveBeenCalled();
    expect(resposta.reaproveitados).toEqual([
      {
        oferta: 'guia',
        lugar: 'Parque das Nações Indígenas',
        consultadoEm: compradas[1]?.consultadoEm,
      },
    ]);
  });

  it('o Clima com mais de 1 hora é comprado de novo', async () => {
    const compradas = await primeiroPedido();
    const { dependencias, pagar } = await montar([
      usar('comprar_clima', { motivo: 'Ver se chove agora.' }),
      responder('Pronto.'),
    ]);
    const depois = new Date(
      new Date(compradas[0]?.consultadoEm ?? 0).getTime() + VALIDADE_DO_CLIMA_MS + 1,
    );
    dependencias.agora = () => depois;
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'e agora?', posicao: PERTO_DO_PARQUE, compradas },
      dependencias,
    );
    expect(pagar).toHaveBeenCalledOnce();
    expect(resposta).not.toHaveProperty('reaproveitados');
  });

  it('registra os tokens e as chamadas ao modelo de cada tarefa', async () => {
    const { dependencias } = await montar([responder('Oi!')]);
    const registrarUso = vi.fn();
    dependencias.registrarUso = registrarUso;
    await executarTarefa({ tarefaId: TAREFA, mensagem: 'oi' }, dependencias);
    expect(registrarUso).toHaveBeenCalledWith(
      expect.objectContaining({ tarefaId: TAREFA, chamadas: 1 }),
    );
  });
});

describe('compradasQueValem', () => {
  const em = (minutos: number) => new Date(Date.UTC(2026, 11, 14, 12, minutos)).toISOString();
  const item = (oferta: Comprada['oferta'], url: string, minutos: number): Comprada => ({
    oferta,
    url,
    dados: {},
    consultadoEm: em(minutos),
  });
  const agora = new Date(Date.UTC(2026, 11, 14, 13, 5));

  it('fica a compra mais nova de cada URL e tira o Clima vencido', () => {
    const resultado = compradasQueValem(
      [
        [item('clima', 'https://s/c1', 0), item('ficha', 'https://s/f', 1)],
        [item('ficha', 'https://s/f', 30), item('clima', 'https://s/c2', 20)],
      ],
      agora,
    );
    expect(resultado).toEqual([
      item('ficha', 'https://s/f', 30),
      item('clima', 'https://s/c2', 20),
    ]);
  });

  it('manda no máximo 8, as mais novas', () => {
    const muitas = Array.from({ length: 12 }, (_, i) => item('ficha', `https://s/${String(i)}`, i));
    const resultado = compradasQueValem([muitas], agora);
    expect(resultado).toHaveLength(8);
    expect(resultado[0]?.url).toBe('https://s/4');
  });

  it('um Clima com data no futuro não vale', () => {
    expect(compradasQueValem([[item('clima', 'https://s/c', 90)]], agora)).toEqual([]);
  });
});
