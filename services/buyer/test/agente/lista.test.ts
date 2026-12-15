import { describe, expect, it } from 'vitest';
import { comOsQueroIr, LIMITES } from '../../src/agente/ferramentas.js';
import { promptDeSistema } from '../../src/agente/prompt.js';
import { executarTarefa } from '../../src/agente/tarefa.js';
import { buscarLugares, meSurpreenda, periodoDe, type Resultado } from '../../src/lugares/busca.js';
import { type LugarDaLista, listaParaOAgente, NA_LISTA } from '../../src/lugares/lista.js';
import type { LugarSalvo } from '../../src/lugares/salvos.js';
import { GRAVADO_EM } from '../../../seller/test/ajuda.js';
import { CIDADE, montar, PERTO_DO_PARQUE, TAREFA } from './ajuda.js';
import { responder, usar } from './roteiro.js';

/** A busca sem filtro perto do parque, na ordem do código: a mesma que a ferramenta faz. */
const ORDENADOS = buscarLugares(CIDADE, {
  posicao: PERTO_DO_PARQUE,
  periodo: periodoDe(GRAVADO_EM),
  limite: Number.MAX_SAFE_INTEGER,
});
const lugar = (indice: number): Resultado => {
  const achado = ORDENADOS[indice];
  if (!achado) throw new Error(`Sem o lugar ${String(indice)} no recorte.`);
  return achado;
};
const naLista = (l: Resultado, estado: LugarDaLista['estado']): LugarDaLista => ({
  id: l.id,
  nome: l.nome,
  tipo: l.nomeDoTipo,
  estado,
});

/** Um "Quero ir" que não fica entre os 10 primeiros e um "Já fui" que fica. */
const QUERO_IR = lugar(15);
const JA_FUI = lugar(0);
const LISTA = [naLista(QUERO_IR, 'quero_ir'), naLista(JA_FUI, 'ja_fui')];

interface LugarParaModelo {
  id: string;
  salvo?: string;
}

describe('Quero ir e Já fui no agente (M10)', () => {
  it('a busca marca os salvos e traz um Quero ir que combina, mesmo fora dos primeiros', async () => {
    const { dependencias, modelo } = await montar([
      usar('buscar_lugares'),
      responder('Achei lugares.'),
    ]);
    await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'O que fazer?', posicao: PERTO_DO_PARQUE, salvos: LISTA },
      dependencias,
    );

    const { lugares } = modelo.resultadosDa(1)[0] as { lugares: LugarParaModelo[] };
    expect(lugares).toHaveLength(LIMITES.resultados + 1);
    expect(lugares.at(-1)).toMatchObject({ id: QUERO_IR.id, salvo: 'quero_ir' });
    expect(lugares[0]).toMatchObject({ id: JA_FUI.id, salvo: 'ja_fui' });
    expect(lugares.filter((l) => l.salvo === undefined)).toHaveLength(LIMITES.resultados - 1);
  });

  it('sem lista, a busca é a de sempre e o prompt não tem a seção', async () => {
    const { dependencias, modelo } = await montar([
      usar('buscar_lugares'),
      responder('Achei lugares.'),
    ]);
    await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'O que fazer?', posicao: PERTO_DO_PARQUE },
      dependencias,
    );
    const { lugares } = modelo.resultadosDa(1)[0] as { lugares: LugarParaModelo[] };
    expect(lugares).toHaveLength(LIMITES.resultados);
    expect(lugares.some((l) => 'salvo' in l)).toBe(false);
    expect(String(modelo.chamadas[0]?.sistema)).not.toContain('# Lista da pessoa');
  });

  it('o prompt manda usar a lista e traz os nomes do Quero ir', async () => {
    const { dependencias, modelo } = await montar([responder('Oi!')]);
    await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Oi', posicao: PERTO_DO_PARQUE, salvos: LISTA },
      dependencias,
    );
    const sistema = String(modelo.chamadas[0]?.sistema);
    expect(sistema).toContain('# Lista da pessoa');
    expect(sistema).toContain('1 em "Quero ir" e 1 em "Já fui"');
    expect(sistema).toContain(`Quero ir: ${QUERO_IR.nome} (${QUERO_IR.nomeDoTipo}).`);
    expect(sistema).toContain('você salvou para ir');
    expect(sistema).toContain('você já foi; que tal voltar?');
    // O nome de um Já fui não vai ao prompt: só a marca nos resultados.
    expect(sistema).not.toContain(JA_FUI.nome);
  });

  it('a recomendação que prefere um Quero ir conta na linha Considerei', async () => {
    const { dependencias } = await montar([
      usar('buscar_lugares'),
      (resultados) => {
        const { lugares } = resultados[0] as { lugares: LugarParaModelo[] };
        const queroIr = lugares.find((l) => l.salvo === 'quero_ir');
        const jaFui = lugares.find((l) => l.salvo === 'ja_fui');
        const novo = lugares.find((l) => l.salvo === undefined);
        return usar('mostrar_lugares', { ids: [queroIr?.id, novo?.id, jaFui?.id] });
      },
      responder(
        `**${QUERO_IR.nome}**: você salvou para ir. **${JA_FUI.nome}**: você já foi; que tal voltar?`,
      ),
    ]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'O que fazer?', posicao: PERTO_DO_PARQUE, salvos: LISTA },
      dependencias,
    );

    expect(resposta.lugares.map((l) => l.id)[0]).toBe(QUERO_IR.id);
    expect(resposta.lugares).toHaveLength(3);
    expect(resposta.padroes).toContain('1 da sua lista Quero ir');
    expect(resposta.texto).toContain('que tal voltar?');
  });

  it('Me surpreenda sorteia um lugar novo, não um Já fui', async () => {
    // Sem lista, o sorteio (que sempre pega o primeiro) dá este lugar.
    const semLista = await montar([usar('me_surpreenda'), responder('Surpresa!')]);
    await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Me surpreenda', posicao: PERTO_DO_PARQUE },
      semLista.dependencias,
    );
    const { lugar: sorteado } = semLista.modelo.resultadosDa(1)[0] as { lugar: Resultado };

    const comLista = await montar([usar('me_surpreenda'), responder('Surpresa!')]);
    await executarTarefa(
      {
        tarefaId: TAREFA,
        mensagem: 'Me surpreenda',
        posicao: PERTO_DO_PARQUE,
        salvos: [naLista(sorteado, 'ja_fui')],
      },
      comLista.dependencias,
    );
    const { lugar: outro } = comLista.modelo.resultadosDa(1)[0] as { lugar: LugarParaModelo };
    expect(outro.id).not.toBe(sorteado.id);
    expect(outro).not.toHaveProperty('salvo');
  });
});

describe('peças do M10', () => {
  it('Me surpreenda só sorteia um Já fui quando não há outro', () => {
    const contexto = { posicao: PERTO_DO_PARQUE, periodo: periodoDe(GRAVADO_EM) };
    const todos = new Set(ORDENADOS.map((l) => l.id));
    expect(meSurpreenda(CIDADE, contexto, () => 0, todos)).toEqual(
      meSurpreenda(CIDADE, contexto, () => 0),
    );
  });

  it('comOsQueroIr limita os extras e ignora os Já fui', () => {
    const salvos = new Map(
      ORDENADOS.slice(10).map((l, i) => [l.id, i % 2 === 0 ? 'quero_ir' : 'ja_fui'] as const),
    );
    const lista = comOsQueroIr(ORDENADOS, salvos);
    expect(lista).toHaveLength(LIMITES.resultados + LIMITES.queroIrAMais);
    expect(lista.slice(LIMITES.resultados).every((l) => salvos.get(l.id) === 'quero_ir')).toBe(
      true,
    );
  });

  it('a lista para o agente leva os mais recentes de cada estado, até o limite', () => {
    const salvo = (i: number, estado: LugarSalvo['estado']): LugarSalvo => ({
      id: `l${String(i)}`,
      nome: `Lugar ${String(i)}`,
      tipo: 'Parque',
      lat: 0,
      lon: 0,
      estado,
      salvoEm: '2026-12-14T00:00:00Z',
    });
    const salvos = [
      ...Array.from({ length: 40 }, (_, i) => salvo(i, 'quero_ir')),
      ...Array.from({ length: 120 }, (_, i) => salvo(100 + i, 'ja_fui')),
    ];
    const lista = listaParaOAgente(salvos);
    expect(lista.filter((l) => l.estado === 'quero_ir')).toHaveLength(NA_LISTA.quero_ir);
    expect(lista.filter((l) => l.estado === 'ja_fui')).toHaveLength(NA_LISTA.ja_fui);
    expect(lista[0]).toEqual({ id: 'l0', nome: 'Lugar 0', tipo: 'Parque', estado: 'quero_ir' });
  });

  it('com só Já fui, o prompt diz que o Quero ir está vazio', () => {
    const prompt = promptDeSistema({
      hora: '19:00',
      periodo: 'noite',
      posicao: 'conhecida',
      queroIr: [],
      jaFui: 3,
    });
    expect(prompt).toContain('0 em "Quero ir" e 3 em "Já fui"');
    expect(prompt).toContain('A lista Quero ir está vazia.');
  });
});
