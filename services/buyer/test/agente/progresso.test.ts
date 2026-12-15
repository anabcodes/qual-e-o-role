import { describe, expect, it, vi } from 'vitest';
import {
  MAXIMO_DE_PASSOS,
  type Passo,
  passoAoChamar,
  passoAoTerminar,
  Progresso,
} from '../../src/agente/progresso.js';
import { executarTarefa } from '../../src/agente/tarefa.js';
import { montar, PARQUE, PERTO_DO_PARQUE, TAREFA } from './ajuda.js';
import { responder, usar } from './roteiro.js';

const PARQUE_NOME = 'Parque das Nações Indígenas';

describe('textos dos passos (M17)', () => {
  it('as ferramentas grátis têm um texto enquanto rodam e outro depois', () => {
    expect(passoAoChamar('buscar_lugares')).toBe('Procurando lugares perto');
    expect(passoAoTerminar('buscar_lugares', { lugares: [] })).toEqual({
      texto: 'Procurei lugares perto',
      estado: 'feito',
    });
    expect(passoAoChamar('mostrar_lugares')).toBe('Separando as melhores opções');
    expect(passoAoChamar('ferramenta_desconhecida')).toBeUndefined();
    expect(passoAoTerminar('ferramenta_desconhecida', undefined)).toEqual({
      texto: 'Pronto',
      estado: 'feito',
    });
  });

  it('as compras dizem o dado, o lugar e o valor, pelo resultado do código', () => {
    expect(passoAoChamar('comprar_guia', PARQUE_NOME)).toBe(`Comprando o Guia de ${PARQUE_NOME}`);
    expect(passoAoChamar('comprar_ficha', 'Bar X')).toBe('Comprando a Ficha de Bar X');
    expect(passoAoChamar('comprar_clima')).toBe('Comprando o Clima e céu');
    expect(passoAoChamar('comprar_clima', PARQUE_NOME)).toBe(
      `Comprando o Clima e céu perto de ${PARQUE_NOME}`,
    );

    const fim = (resultado: unknown) => passoAoTerminar('comprar_guia', resultado, PARQUE_NOME);
    expect(fim({ estado: 'comprado', valor: '0.03' })).toEqual({
      texto: `Comprei o Guia de ${PARQUE_NOME} (0,03)`,
      estado: 'feito',
    });
    expect(fim({ estado: 'comprado' }).texto).toBe(`Comprei o Guia de ${PARQUE_NOME}`);
    expect(fim({ estado: 'ja_comprado' }).texto).toBe(`Usei o Guia de ${PARQUE_NOME} que já tinha`);
    expect(fim({ estado: 'sem_informacao' }).texto).toBe(
      `Guia de ${PARQUE_NOME}: a fonte não tem informação`,
    );
    expect(fim({ estado: 'bloqueado', motivo: 'Teto insuficiente: …' })).toEqual({
      texto: `Não comprei o Guia de ${PARQUE_NOME}: passaria do teto`,
      estado: 'bloqueado',
    });
    expect(fim({ estado: 'bloqueado', motivo: 'Cota de hoje insuficiente: …' }).texto).toBe(
      `Não comprei o Guia de ${PARQUE_NOME}: passaria da cota de hoje`,
    );
    expect(fim({ estado: 'bloqueado', motivo: 'Outro motivo' }).texto).toBe(
      `Não comprei o Guia de ${PARQUE_NOME}`,
    );
    expect(fim({ estado: 'falhou' })).toEqual({
      texto: `Não deu para comprar o Guia de ${PARQUE_NOME}`,
      estado: 'bloqueado',
    });
    expect(fim(null).estado).toBe('bloqueado');
  });
});

describe('Progresso (M17)', () => {
  it('grava uma vez de cada vez e a última gravação leva a lista mais nova', async () => {
    const gravados: Passo[][] = [];
    let liberar: () => void = () => undefined;
    const gravar = vi.fn((passos: Passo[]) => {
      gravados.push(passos);
      return new Promise<void>((pronto) => {
        liberar = pronto;
      });
    });
    const progresso = new Progresso(gravar);
    progresso.iniciar('a', 'Procurando lugares perto');
    progresso.terminar('a', { texto: 'Procurei lugares perto', estado: 'feito' });
    progresso.iniciar('b', 'Comprando o Clima e céu');
    // Só a primeira foi enviada; as outras esperam e viram uma gravação só.
    expect(gravar).toHaveBeenCalledTimes(1);
    liberar();
    await vi.waitFor(() => {
      expect(gravar).toHaveBeenCalledTimes(2);
    });
    liberar();
    await progresso.esperar();
    expect(gravados.at(-1)).toEqual([
      { texto: 'Procurei lugares perto', estado: 'feito' },
      { texto: 'Comprando o Clima e céu', estado: 'andamento' },
    ]);
  });

  it('ignora passos repetidos, desconhecidos e acima do limite', async () => {
    const gravar = vi.fn(() => Promise.resolve());
    const progresso = new Progresso(gravar);
    for (let i = 0; i < MAXIMO_DE_PASSOS + 5; i++)
      progresso.iniciar(String(i), `Passo ${String(i)}`);
    progresso.iniciar('0', 'De novo');
    progresso.terminar('nao-existe', { texto: 'x', estado: 'feito' });
    await progresso.esperar();
    expect(progresso.lista()).toHaveLength(MAXIMO_DE_PASSOS);
    expect(progresso.lista()[0]?.texto).toBe('Passo 0');
  });

  it('uma falha ao gravar vai para o log e não para a tarefa', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const progresso = new Progresso(() => Promise.reject(new Error('DynamoDB fora')), TAREFA);
    progresso.iniciar('a', 'Procurando lugares perto');
    await progresso.esperar();
    expect(erro).toHaveBeenCalledWith(expect.stringContaining('passos_nao_gravados'));
    erro.mockRestore();
  });
});

describe('passos ao vivo com o modelo roteirizado (M17)', () => {
  it('grava cada ferramenta com o texto do código, inclusive a compra barrada pelo teto', async () => {
    const { dependencias } = await montar(
      [
        usar('buscar_lugares', { tipos: ['parque'] }),
        usar('comprar_clima', { lugarId: PARQUE, motivo: 'Saber se vai chover no parque.' }),
        usar('comprar_guia', { lugarId: PARQUE, motivo: 'Saber o que o parque tem.' }),
        usar('mostrar_lugares', { ids: [PARQUE] }),
        responder('O Parque das Nações Indígenas é uma boa.'),
      ],
      { teto: 30_000 },
    );
    const gravados: Passo[][] = [];
    await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'Quero um parque', posicao: PERTO_DO_PARQUE },
      {
        ...dependencias,
        registrarPassos: (_id, passos) => {
          gravados.push(passos);
          return Promise.resolve();
        },
      },
    );

    expect(gravados.at(-1)).toEqual([
      { texto: 'Procurei lugares perto', estado: 'feito' },
      { texto: `Comprei o Clima e céu perto de ${PARQUE_NOME} (0,02)`, estado: 'feito' },
      { texto: `Não comprei o Guia de ${PARQUE_NOME}: passaria do teto`, estado: 'bloqueado' },
      { texto: 'Separei as melhores opções', estado: 'feito' },
    ]);
    // Antes de terminar, cada passo apareceu em andamento.
    expect(gravados).toContainEqual([{ texto: 'Procurando lugares perto', estado: 'andamento' }]);
  });

  it('sem registrarPassos, a tarefa roda como antes', async () => {
    const { dependencias } = await montar([responder('Oi! Me diga o que quer fazer.')]);
    const resposta = await executarTarefa(
      { tarefaId: TAREFA, mensagem: 'oi', posicao: PERTO_DO_PARQUE },
      dependencias,
    );
    expect(resposta.texto).toContain('Oi!');
  });
});
