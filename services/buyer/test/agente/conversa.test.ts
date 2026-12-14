import { describe, expect, it, vi } from 'vitest';
import { executarTarefa } from '../../src/agente/tarefa.js';
import { FORA_DA_COBERTURA, montar, PERTO_DO_PARQUE, TAREFA } from './ajuda.js';
import { responder, usar } from './roteiro.js';

describe('localização e perguntas (RF-04, RF-05, RF-10)', () => {
  it('sem localização, a busca é bloqueada e o agente pergunta de onde a pessoa sai', async () => {
    const { dependencias, modelo } = await montar([
      usar('buscar_lugares'),
      usar('perguntar', {
        pergunta: 'De onde você quer sair?',
        opcoes: ['Centro', 'Parque das Nações Indígenas'],
      }),
      responder('Me conta de onde você sai?'),
    ]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Quero comer algo' },
      dependencias,
    );

    expect(modelo.resultadosDa(1)[0]).toMatchObject({ estado: 'bloqueado' });
    expect(resposta.pergunta).toEqual({
      texto: 'De onde você quer sair?',
      opcoes: ['Centro', 'Parque das Nações Indígenas'],
    });
    expect(String(modelo.chamadas[0]?.sistema)).toContain('localização da pessoa é desconhecida');
  });

  it('pelo nome de um lugar conhecido, a partida muda e a busca usa a nova posição', async () => {
    const { dependencias, modelo } = await montar([
      usar('localizar_por_nome', { nome: 'Kiwi Burger' }),
      usar('buscar_lugares', { categoria: 'comer' }),
      responder('Achei lugares para comer perto do Kiwi Burger.'),
    ]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Estou no Kiwi Burger, onde comer por perto?' },
      dependencias,
    );

    expect(modelo.resultadosDa(1)[0]).toMatchObject({ status: 'um' });
    expect(resposta.partida).toMatchObject({ nome: 'Kiwi Burger' });
    const busca = modelo.resultadosDa(2)[0] as { lugares: { distanciaKm: number }[] };
    expect(busca.lugares.length).toBeGreaterThan(0);
    expect(busca.lugares[0]?.distanciaKm).toBeLessThan(1);
  });

  it('com vários lugares de mesmo nome, devolve as opções; sem nenhum, diz que não achou', async () => {
    const { dependencias, modelo } = await montar([
      usar('localizar_por_nome', { nome: 'Parque das Nações' }),
      usar('localizar_por_nome', { nome: 'Lugar Que Não Existe' }),
      responder('Qual deles?'),
    ]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Estou perto do Parque das Nações' },
      dependencias,
    );

    const varios = modelo.resultadosDa(1)[0] as { status: string; opcoes: unknown[] };
    expect(varios.status).toBe('varios');
    expect(varios.opcoes.length).toBeGreaterThan(1);
    expect(modelo.resultadosDa(2)[0]).toEqual({ status: 'nenhum' });
    expect(resposta.partida).toBeUndefined();
  });

  it('fora das cidades cobertas, avisa e não busca', async () => {
    const { dependencias, modelo } = await montar([
      usar('buscar_lugares'),
      usar('me_surpreenda'),
      responder('Ainda não cobrimos a sua região.'),
    ]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Lugares perto de mim', posicao: FORA_DA_COBERTURA },
      dependencias,
    );

    expect(modelo.resultadosDa(1)[0]).toMatchObject({ estado: 'bloqueado' });
    expect(modelo.resultadosDa(2)[0]).toMatchObject({ estado: 'bloqueado' });
    expect(resposta.avisos).toEqual(['Sua localização está fora das cidades cobertas pelo app.']);
    expect(String(modelo.chamadas[0]?.sistema)).toContain('fora das cidades cobertas');
  });

  it('no máximo 2 perguntas por pedido', async () => {
    const pergunta = { pergunta: 'Que tipo de rolê?', opcoes: ['Comer', 'Noite'] };
    const { dependencias, modelo } = await montar([
      usar('perguntar', pergunta),
      usar('perguntar', pergunta),
      usar('perguntar', pergunta),
      responder('Me diz o tipo de rolê.'),
    ]);
    await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Não sei', posicao: PERTO_DO_PARQUE },
      dependencias,
    );

    expect(modelo.resultadosDa(1)[0]).toMatchObject({ estado: 'ok' });
    expect(modelo.resultadosDa(2)[0]).toMatchObject({ estado: 'ok' });
    expect(modelo.resultadosDa(3)[0]).toMatchObject({ estado: 'bloqueado' });
  });

  it('Me surpreenda sorteia um lugar de tipo raro no raio', async () => {
    const { dependencias } = await montar([
      usar('me_surpreenda', { modo: 'carro' }),
      (resultados) =>
        usar('mostrar_lugares', { ids: [(resultados[0] as { lugar: { id: string } }).lugar.id] }),
      responder('Que tal este?'),
    ]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Me surpreenda', posicao: PERTO_DO_PARQUE },
      dependencias,
    );

    expect(resposta.lugares).toHaveLength(1);
    expect(resposta.padroes).toEqual([expect.stringMatching(/^agora/) as unknown]);
  });
});

describe('histórico e falhas', () => {
  it('o histórico vira mensagens alternadas, começando pela pessoa', async () => {
    const { dependencias, modelo } = await montar([responder('Combinado.')]);
    await executarTarefa(
      {
        tarefaId: TAREFA,
        mensagem: 'A segunda',
        posicao: PERTO_DO_PARQUE,
        historico: [
          { papel: 'agente', texto: 'Oi! O que você quer fazer?' },
          { papel: 'pessoa', texto: 'Comer' },
          { papel: 'pessoa', texto: 'Algo barato' },
          { papel: 'agente', texto: 'Pizza ou hambúrguer?' },
          { papel: 'pessoa', texto: 'Hum' },
        ],
      },
      dependencias,
    );

    const mensagens = modelo.chamadas[0]?.mensagens ?? [];
    expect(mensagens.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(JSON.stringify(mensagens[0]?.content)).toContain('Comer\\n\\nAlgo barato');
    expect(JSON.stringify(mensagens[2]?.content)).toContain('Hum\\n\\nA segunda');
  });

  it('se o modelo falha, a resposta avisa e ainda traz o extrato do código', async () => {
    const { dependencias } = await montar([new Error('Bedrock fora do ar')]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Lugares perto de mim', posicao: PERTO_DO_PARQUE },
      dependencias,
    );

    expect(resposta.texto).toMatch(/Não consegui terminar/);
    expect(resposta.compras).toEqual([]);
    expect(resposta.total.teto).toBe('0.05');
  });

  it('se a carteira ou o catálogo não respondem, a ferramenta devolve "falhou"', async () => {
    const { dependencias, modelo } = await montar([
      usar('ver_catalogo'),
      usar('comprar_clima', { motivo: 'Ver se chove na região.' }),
      responder('Sem clima agora.'),
    ]);
    dependencias.catalogo = () => Promise.reject(new Error('fora do ar'));
    dependencias.pagar = vi.fn(() => Promise.reject(new Error('timeout')));
    await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Vai chover?', posicao: PERTO_DO_PARQUE },
      dependencias,
    );

    expect(modelo.resultadosDa(1)[0]).toMatchObject({ estado: 'falhou' });
    expect(modelo.resultadosDa(2)[0]).toMatchObject({ estado: 'falhou' });
    // Sem lugar, o clima vai com a região da pessoa, com 2 casas (RNF-06).
    expect(dependencias.pagar).toHaveBeenCalledWith({
      tarefaId: TAREFA,
      url: 'https://seller.example/clima-e-ceu?lat=-20.46&lon=-54.56',
    });
  });

  it('clima sem lugar e sem localização, ou Ficha sem lugar: nada chega à carteira', async () => {
    const { dependencias, modelo, pagar } = await montar([
      usar('comprar_clima', { motivo: 'Ver se chove.' }),
      usar('comprar_ficha', { motivo: 'Saber o que é.' }),
      responder('Preciso saber onde você está.'),
    ]);
    await executarTarefa({ tarefaId: TAREFA, mensagem: 'Vai chover?' }, dependencias);

    expect(modelo.resultadosDa(1)[0]).toMatchObject({ estado: 'bloqueado' });
    // A Ficha exige o lugar: a validação da entrada barra antes da ferramenta rodar.
    expect(String(modelo.resultadosDa(2)[0])).toContain('lugarId');
    expect(pagar).not.toHaveBeenCalled();
  });
});
