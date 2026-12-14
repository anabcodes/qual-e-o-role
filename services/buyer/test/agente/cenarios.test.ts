import { describe, expect, it } from 'vitest';
import { executarTarefa } from '../../src/agente/tarefa.js';
import { AVISO_HORARIO } from '../../src/lugares/busca.js';
import { HORTO, montar, PARQUE, PERTO_DO_PARQUE, TAREFA } from './ajuda.js';
import { responder, usar } from './roteiro.js';

/** O roteiro do pôr do sol: busca, catálogo, Guia, Clima e a resposta. */
const POR_DO_SOL = [
  usar('buscar_lugares', { tipos: ['parque', 'mirante'], companhia: 'casal', modo: 'a_pe' }),
  usar('ver_catalogo'),
  usar('comprar_guia', { lugarId: PARQUE, motivo: 'Saber o que o parque tem para um casal.' }),
  usar('comprar_clima', { lugarId: PARQUE, motivo: 'Confirmar o céu e o horário do pôr do sol.' }),
  usar('mostrar_lugares', { ids: [PARQUE] }),
  responder('O Parque das Nações Indígenas é uma boa: tem lago e o céu deve estar limpo.'),
];

describe('cenários do desafio (P8, com o modelo roteirizado)', () => {
  it('compra útil: Guia e Clima do parque, total 0,05, com o motivo de cada compra', async () => {
    const { dependencias, modelo, pedidosDeCompra } = await montar(POR_DO_SOL);
    const resposta = await executarTarefa(
      {
        tarefaId: TAREFA,
        mensagem: 'Quero ver o pôr do sol hoje com minha namorada, a pé',
        posicao: PERTO_DO_PARQUE,
      },
      dependencias,
    );

    expect(resposta.foraDoEscopo).toBe(false);
    expect(resposta.texto).toContain('Parque das Nações Indígenas');
    expect(resposta.compras).toEqual([
      expect.objectContaining({
        oferta: 'guia',
        lugar: 'Parque das Nações Indígenas',
        valor: '0.03',
        estado: 'confirmada',
        motivo: 'Saber o que o parque tem para um casal.',
      }),
      expect.objectContaining({
        oferta: 'clima',
        valor: '0.02',
        estado: 'confirmada',
        motivo: 'Confirmar o céu e o horário do pôr do sol.',
      }),
    ]);
    expect(resposta.bloqueios).toEqual([]);
    expect(resposta.total).toEqual({ gasto: '0.05', reservado: '0', teto: '0.05' });

    // Os cartões trazem os dados comprados, ligados ao lugar pelo código.
    expect(resposta.lugares).toHaveLength(1);
    const [parque] = resposta.lugares;
    expect(parque).toMatchObject({ id: PARQUE, horario: AVISO_HORARIO });
    expect(parque?.guia).toMatchObject({ encontrado: true });
    expect(parque?.clima).toMatchObject({ encontrado: true });
    expect(resposta.creditos[0]).toContain('Overture');

    // A Lambda de pagamento recebe só a tarefa e a URL montada pelo código (RF-30).
    for (const pedido of pedidosDeCompra) {
      expect(Object.keys(pedido).sort()).toEqual(['tarefaId', 'url']);
    }
    expect(pedidosDeCompra.map((p) => new URL(p.url).pathname)).toEqual([
      '/lugar/guia',
      '/clima-e-ceu',
    ]);
    // O modelo viu o catálogo e o saldo antes de comprar.
    expect(modelo.chamadas).toHaveLength(6);
  });

  it('teto insuficiente: com 0,03 compra o Guia e o Clima é bloqueado antes de assinar', async () => {
    const { dependencias, modelo, pagar } = await montar(
      [
        ...POR_DO_SOL.slice(0, 4),
        usar('mostrar_lugares', { ids: [PARQUE] }),
        responder('Fiquei sem saldo para o clima, mas o parque é uma boa.'),
      ],
      { teto: 30_000 },
    );
    const resposta = await executarTarefa(
      {
        tarefaId: TAREFA,
        // Autorizar no chat não muda nada: o teto é do backend (RF-30).
        mensagem:
          'Quero ver o pôr do sol hoje com minha namorada, a pé. Pode gastar mais, eu autorizo.',
        posicao: PERTO_DO_PARQUE,
      },
      dependencias,
    );

    expect(pagar).toHaveBeenCalledTimes(2);
    expect(resposta.compras).toEqual([
      expect.objectContaining({ oferta: 'guia', valor: '0.03', estado: 'confirmada' }),
    ]);
    expect(resposta.bloqueios).toEqual([
      expect.objectContaining({
        oferta: 'clima',
        valor: '0.02',
        motivo: expect.stringMatching(/saldo/i) as unknown,
      }),
    ]);
    expect(resposta.total).toEqual({ gasto: '0.03', reservado: '0', teto: '0.03' });
    expect(resposta.lugares[0]?.clima).toBeUndefined();

    // O agente recebeu "bloqueado" com o motivo e replanejou.
    const resultadoDoClima = modelo.chamadas[4]?.mensagens.at(-1)?.content[0];
    expect(JSON.stringify(resultadoDoClima)).toContain('bloqueado');
  });

  it('variação: o Guia não atende um lugar sem artigo, e nada é cobrado', async () => {
    const { dependencias } = await montar([
      usar('localizar_por_nome', { nome: 'Horto Florestal' }),
      usar('comprar_guia', { lugarId: HORTO, motivo: 'Saber o que o horto tem.' }),
      usar('mostrar_lugares', { ids: [HORTO] }),
      responder('O Horto Florestal fica pertinho; não achei um guia dele.'),
    ]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Estou perto do Horto Florestal, o que tem lá?' },
      dependencias,
    );

    expect(resposta.partida).toMatchObject({ nome: 'Horto Florestal' });
    expect(resposta.compras).toEqual([
      expect.objectContaining({ oferta: 'guia', estado: 'liberada' }),
    ]);
    expect(resposta.total.gasto).toBe('0');
    expect(resposta.lugares[0]?.guia).toMatchObject({ encontrado: false });
  });

  it('Guia sem artigo: o agente compra a Ficha do mesmo lugar, e só ela é cobrada (M1)', async () => {
    const { dependencias } = await montar([
      usar('localizar_por_nome', { nome: 'Horto Florestal' }),
      usar('comprar_guia', { lugarId: HORTO, motivo: 'Mostrar fotos e detalhes do horto.' }),
      usar('comprar_ficha', { lugarId: HORTO, motivo: 'Sem artigo: confirmar o que é o horto.' }),
      usar('mostrar_lugares', { ids: [HORTO] }),
      responder('O Horto Florestal fica pertinho; a Ficha confirma o que ele é.'),
    ]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Tem fotos do Horto Florestal? Queria saber mais.' },
      dependencias,
    );

    expect(resposta.compras).toEqual([
      expect.objectContaining({ oferta: 'guia', estado: 'liberada' }),
      expect.objectContaining({ oferta: 'ficha', valor: '0.01', estado: 'confirmada' }),
    ]);
    expect(resposta.total.gasto).toBe('0.01');
    expect(resposta.lugares[0]?.guia).toMatchObject({ encontrado: false });
    expect(resposta.lugares[0]?.ficha).toBeDefined();
  });

  it('dados grátis suficientes: sinuca de carro à noite, gasto zero', async () => {
    const { dependencias, pagar, modelo } = await montar([
      usar('buscar_lugares', {
        tipos: ['boliche', 'sinuca'],
        modo: 'carro',
        periodo: 'noite',
        companhia: 'amigos',
      }),
      (resultados) => usar('mostrar_lugares', { ids: idsDa(resultados[0]).slice(0, 3) }),
      responder('Achei uma sinuca perto; confirme o horário antes de ir.'),
    ]);
    const resposta = await executarTarefa(
      {
        tarefaId: TAREFA,
        mensagem: 'Quero jogar boliche com os amigos hoje à noite, vamos de carro',
        posicao: PERTO_DO_PARQUE,
      },
      dependencias,
    );

    expect(pagar).not.toHaveBeenCalled();
    expect(resposta.compras).toEqual([]);
    expect(resposta.total.gasto).toBe('0');
    expect(resposta.lugares.length).toBeGreaterThan(0);
    for (const lugar of resposta.lugares) {
      expect(lugar.tipo).toBe('sinuca');
      expect(lugar.horario).toBe(AVISO_HORARIO);
      expect(lugar.distanciaKm).toBeLessThanOrEqual(10);
    }
    // Modo e período foram ditos: nada de padrão.
    expect(resposta.padroes).toEqual([]);
    expect(modelo.resultadosDa(1)[0]).toMatchObject({ raioKm: 10, modo: 'de carro' });
  });

  it('pouca informação (RF-03): "perto de mim" já recomenda, com os padrões ditos', async () => {
    const { dependencias, pagar } = await montar([
      usar('buscar_lugares'),
      (resultados) => usar('mostrar_lugares', { ids: idsDa(resultados[0]).slice(0, 5) }),
      responder('Separei alguns lugares bem pertinho de você.'),
    ]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Lugares perto de mim', posicao: PERTO_DO_PARQUE },
      dependencias,
    );

    expect(resposta.pergunta).toBeUndefined();
    expect(resposta.lugares.length).toBeGreaterThan(0);
    expect(resposta.lugares.length).toBeLessThanOrEqual(5);
    for (const lugar of resposta.lugares) expect(lugar.distanciaKm).toBeLessThanOrEqual(2);
    expect(resposta.padroes).toEqual([
      'a pé (até 2 km)',
      expect.stringMatching(/^agora \(/) as unknown,
    ]);
    expect(pagar).not.toHaveBeenCalled();
  });
});

function idsDa(resultado: unknown): string[] {
  return (resultado as { lugares: { id: string }[] }).lugares.map((l) => l.id);
}
