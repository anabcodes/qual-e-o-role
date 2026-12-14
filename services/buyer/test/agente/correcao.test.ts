import { describe, expect, it } from 'vitest';
import { executarTarefa } from '../../src/agente/tarefa.js';
import { montar, PERTO_DO_PARQUE, TAREFA } from './ajuda.js';
import { responder, usar } from './roteiro.js';

/** O texto da última mensagem da pessoa que o modelo recebeu na chamada `indice`. */
function ultimaFala(
  modelo: { chamadas: { mensagens: { content: unknown[] }[] }[] },
  indice: number,
) {
  const mensagem = modelo.chamadas[indice]?.mensagens.at(-1);
  return JSON.stringify(mensagem?.content ?? []);
}

function idsDa(resultado: unknown): string[] {
  return (resultado as { lugares: { id: string }[] }).lugares.map((l) => l.id);
}

describe('o código confere a resposta e pede uma correção (RF-04, RF-05, 2.7)', () => {
  it('lugares sugeridos sem busca: o agente busca e mostra os cartões', async () => {
    const { dependencias, modelo } = await montar([
      responder('Vá ao Shopping Campo Grande ou ao Museu das Culturas.'),
      usar('buscar_lugares', { modo: 'carro' }),
      (resultados) => usar('mostrar_lugares', { ids: idsDa(resultados[0]).slice(0, 2) }),
      responder('Separei dois lugares fechados.'),
    ]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Queria um lugar fechado', posicao: PERTO_DO_PARQUE },
      dependencias,
    );

    expect(ultimaFala(modelo, 1)).toContain('[Aviso do app, não da pessoa]');
    expect(ultimaFala(modelo, 1)).toContain('Você respondeu sem buscar lugares');
    expect(resposta.texto).toBe('Separei dois lugares fechados.');
    expect(resposta.lugares).toHaveLength(2);
  });

  it('pergunta escrita só no texto: o agente refaz com perguntar e as opções', async () => {
    const opcoes = ['Esperar a chuva passar', 'Um lugar coberto', 'Ir mesmo assim'];
    const { dependencias, modelo } = await montar([
      usar('buscar_lugares', { categoria: 'ar_livre' }),
      responder('Vai chover. Prefere esperar, um lugar coberto ou ir mesmo assim?'),
      usar('perguntar', { pergunta: 'Vai chover. O que prefere?', opcoes }),
      responder('Vai chover. O que prefere?'),
    ]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Ar livre', posicao: PERTO_DO_PARQUE },
      dependencias,
    );

    expect(ultimaFala(modelo, 2)).toContain('pergunta escrita só no texto');
    expect(ultimaFala(modelo, 2)).not.toContain('sem buscar lugares');
    expect(resposta.pergunta).toEqual({ texto: 'Vai chover. O que prefere?', opcoes });
  });

  it('corrige uma vez só, e uma conversa sem pedido de lugar segue como está', async () => {
    const { dependencias, modelo } = await montar([
      responder('De nada!'),
      responder('De nada! Boa diversão.'),
      responder('nunca chega aqui'),
    ]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Obrigada!', posicao: PERTO_DO_PARQUE },
      dependencias,
    );

    expect(modelo.chamadas).toHaveLength(2);
    expect(resposta.texto).toBe('De nada! Boa diversão.');
  });

  it('se a correção vier sem texto, fica a primeira resposta', async () => {
    const { dependencias } = await montar([responder('Quer mais alguma coisa?'), responder('')]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Valeu', posicao: PERTO_DO_PARQUE },
      dependencias,
    );

    expect(resposta.texto).toBe('Quer mais alguma coisa?');
  });

  it('a resposta certa não passa por correção', async () => {
    const { dependencias, modelo } = await montar([
      usar('buscar_lugares'),
      (resultados) => usar('mostrar_lugares', { ids: idsDa(resultados[0]).slice(0, 1) }),
      responder('Separei um lugar.'),
    ]);
    await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Perto de mim', posicao: PERTO_DO_PARQUE },
      dependencias,
    );

    expect(modelo.chamadas).toHaveLength(3);
  });
});
