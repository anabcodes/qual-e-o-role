import { DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { afterEach, describe, expect, it } from 'vitest';
import type { Resposta } from '../../src/agente/tarefa.js';
import {
  type Conversa,
  ConversasDynamo,
  ConversasEmMemoria,
  type FalaGravada,
  respostaParaGuardar,
  type RepositorioDeConversas,
  tituloDe,
} from '../../src/conversas/conversas.js';
import { historicoDe, tarefasAnteriores, textoDaResposta } from '../../src/conversas/historico.js';

const dynamo = mockClient(DynamoDBDocumentClient);
afterEach(() => {
  dynamo.reset();
});

const conversa = (id: string, atualizadaEm: string): Conversa => ({
  id,
  titulo: `Conversa ${id}`,
  criadaEm: '2026-12-14T10:00:00.000Z',
  atualizadaEm,
});

const RESPOSTA = {
  texto: 'Vá ao Parque das Nações Indígenas.',
  foraDoEscopo: false,
  lugares: [],
  padroes: [],
  avisos: [],
  compras: [],
  bloqueios: [],
  total: { gasto: '0', reservado: '0', teto: '0.05' },
  creditos: [],
} satisfies Resposta;

const pessoa = (tarefaId: string, em: string, mensagem = 'Quero um parque'): FalaGravada => ({
  papel: 'pessoa',
  tarefaId,
  texto: mensagem,
  mensagem,
  em,
});
const agente = (tarefaId: string, em: string, resposta = RESPOSTA): FalaGravada => ({
  papel: 'agente',
  tarefaId,
  resposta,
  em,
});

describe('título e resposta guardada', () => {
  it('o título é a primeira mensagem, numa linha e cortada em 60 caracteres', () => {
    expect(tituloDe('  um parque\n  perto  ')).toBe('um parque perto');
    const longo = tituloDe('quero '.repeat(20));
    expect(longo).toHaveLength(60);
    expect(longo.endsWith('…')).toBe(true);
  });

  it('a resposta guardada não tem compradas nem a posição do Clima da região', () => {
    const guardada = respostaParaGuardar({
      ...RESPOSTA,
      climaDaRegiao: {
        encontrado: true,
        posicao: { lat: -20.46, lon: -54.56 },
        dados: { posicao: { lat: -20.46, lon: -54.56 }, horas: [{ hora: 'x' }] },
      },
      compradas: [],
    });
    expect(guardada).toEqual({
      ...RESPOSTA,
      climaDaRegiao: { encontrado: true, dados: { horas: [{ hora: 'x' }] } },
    });
    expect(respostaParaGuardar({ ...RESPOSTA, climaDaRegiao: 'sem dados' }).climaDaRegiao).toBe(
      'sem dados',
    );
    expect(
      respostaParaGuardar({ ...RESPOSTA, climaDaRegiao: { encontrado: false } }).climaDaRegiao,
    ).toEqual({ encontrado: false });
  });
});

describe('histórico montado no servidor', () => {
  it('a pessoa vai pela mensagem, o agente pelo texto com as opções da pergunta', () => {
    const comPergunta = {
      ...RESPOSTA,
      pergunta: { texto: 'Vai chover. Prefere coberto?', opcoes: ['Sim', 'Não'] },
    };
    expect(
      historicoDe([
        {
          papel: 'pessoa',
          tarefaId: 't1',
          texto: 'Parque',
          mensagem: 'Vou sair de perto de: Parque',
          em: '1',
        },
        agente('t1', '2', comPergunta),
      ]),
    ).toEqual([
      { papel: 'pessoa', texto: 'Vou sair de perto de: Parque' },
      {
        papel: 'agente',
        texto: `${RESPOSTA.texto}\nVai chover. Prefere coberto?\nOpções: Sim | Não`,
      },
    ]);
    expect(textoDaResposta({ texto: 'Qual?', pergunta: { texto: 'Qual?', opcoes: ['A'] } })).toBe(
      'Qual?\nOpções: A',
    );
  });

  it('fica com as 12 últimas falas, de até 4000 caracteres, e os 10 últimos pedidos', () => {
    const falas = Array.from({ length: 15 }, (_, i) => [
      pessoa(`t${String(i)}`, `${String(i)}a`, 'x'.repeat(5000)),
      agente(`t${String(i)}`, `${String(i)}b`),
    ]).flat();
    const historico = historicoDe(falas);
    expect(historico).toHaveLength(12);
    expect(historico[0]?.texto).toHaveLength(4000);
    expect(tarefasAnteriores(falas)).toEqual(
      Array.from({ length: 10 }, (_, i) => `t${String(i + 5)}`),
    );
  });
});

describe.each<[string, () => RepositorioDeConversas]>([
  ['na memória', () => new ConversasEmMemoria(3)],
])('regras do repositório (%s)', (_, criar) => {
  it('lista da mais recente, lê em ordem e cada pessoa só vê as suas', async () => {
    const repositorio = criar();
    await repositorio.criar('ana', conversa('c1', '2026-12-14T10:00:00.000Z'));
    await repositorio.criar('ana', conversa('c2', '2026-12-14T11:00:00.000Z'));
    await repositorio.criar('bia', conversa('c3', '2026-12-14T12:00:00.000Z'));
    expect(
      await repositorio.acrescentar('ana', 'c1', agente('t1', '2026-12-14T12:00:01.000Z')),
    ).toBe(true);
    await repositorio.acrescentar('ana', 'c1', pessoa('t1', '2026-12-14T12:00:00.000Z'));

    expect((await repositorio.listar('ana')).map((c) => c.id)).toEqual(['c1', 'c2']);
    expect((await repositorio.ler('ana', 'c1'))?.falas.map((f) => f.papel)).toEqual([
      'pessoa',
      'agente',
    ]);
    expect(await repositorio.ler('bia', 'c1')).toBeUndefined();
    expect(await repositorio.acrescentar('bia', 'c1', pessoa('t2', '3'))).toBe(false);
    expect(await repositorio.apagar('bia', 'c1')).toBe(false);
    expect(await repositorio.ler('ana', 'c1')).toBeDefined();
  });

  it('no limite, a conversa nova tira a mais antiga', async () => {
    const repositorio = criar();
    for (const [i, hora] of ['10', '12', '11'].entries()) {
      await repositorio.criar('ana', conversa(`c${String(i)}`, `2026-12-14T${hora}:00:00.000Z`));
    }
    await repositorio.criar('ana', conversa('nova', '2026-12-14T13:00:00.000Z'));
    expect((await repositorio.listar('ana')).map((c) => c.id)).toEqual(['nova', 'c1', 'c2']);
  });

  it('apagar tira a conversa e as falas; depois disso, nada é acrescentado', async () => {
    const repositorio = criar();
    await repositorio.criar('ana', conversa('c1', '2026-12-14T10:00:00.000Z'));
    await repositorio.acrescentar('ana', 'c1', pessoa('t1', '1'));
    expect(await repositorio.apagar('ana', 'c1')).toBe(true);
    expect(await repositorio.ler('ana', 'c1')).toBeUndefined();
    expect(await repositorio.acrescentar('ana', 'c1', agente('t1', '2'))).toBe(false);
    expect(await repositorio.apagar('ana', 'c1')).toBe(false);
  });
});

describe('ConversasDynamo', () => {
  const repositorio = (limite?: number) =>
    new ConversasDynamo('conversas', new DynamoDBClient({}), limite);

  it('lista pela chave da pessoa, com páginas, da mais recente', async () => {
    dynamo
      .on(QueryCommand)
      .resolvesOnce({
        Items: [{ pk: 'usuario#ana', sk: 'conversa#c1', ...conversa('c1', '1') }],
        LastEvaluatedKey: { pk: 'x' },
      })
      .resolvesOnce({ Items: [{ pk: 'usuario#ana', sk: 'conversa#c2', ...conversa('c2', '2') }] });

    expect(await repositorio().listar('ana')).toEqual([conversa('c2', '2'), conversa('c1', '1')]);
    const consultas = dynamo.commandCalls(QueryCommand).map((c) => c.args[0].input);
    expect(consultas[0]).toMatchObject({
      TableName: 'conversas',
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :conversa)',
      ExpressionAttributeValues: { ':pk': 'usuario#ana', ':conversa': 'conversa#' },
    });
    expect(consultas[1]).toMatchObject({ ExclusiveStartKey: { pk: 'x' } });
  });

  it('lê a conversa e as falas pela chave que começa pela pessoa', async () => {
    dynamo
      .on(GetCommand)
      .resolvesOnce({})
      .resolves({
        Item: { pk: 'usuario#ana', sk: 'conversa#c1', ...conversa('c1', '1') },
      });
    dynamo.on(QueryCommand).resolves({
      Items: [
        { pk: 'p', sk: 's', ...pessoa('t1', '1') },
        { pk: 'p', sk: 's', ...agente('t1', '2') },
      ],
    });

    expect(await repositorio().ler('ana', 'outra')).toBeUndefined();
    expect(await repositorio().ler('ana', 'c1')).toEqual({
      conversa: conversa('c1', '1'),
      falas: [pessoa('t1', '1'), agente('t1', '2')],
    });
    expect(dynamo.commandCalls(GetCommand)[1]?.args[0].input).toMatchObject({
      Key: { pk: 'usuario#ana', sk: 'conversa#c1' },
      ConsistentRead: true,
    });
    expect(dynamo.commandCalls(QueryCommand)[0]?.args[0].input).toMatchObject({
      ExpressionAttributeValues: { ':pk': 'usuario#ana#conversa#c1' },
    });
  });

  it('cria sem sobrescrever e, no limite, apaga a mais antiga antes', async () => {
    dynamo.on(QueryCommand).resolves({
      Items: [
        { pk: 'usuario#ana', sk: 'conversa#velha', ...conversa('velha', '1') },
        { pk: 'usuario#ana', sk: 'conversa#nova', ...conversa('nova', '2') },
      ],
    });
    dynamo.on(DeleteCommand).resolves({ Attributes: { pk: 'usuario#ana' } });
    dynamo.on(BatchWriteCommand).resolves({});
    dynamo.on(PutCommand).resolves({});

    await repositorio(2).criar('ana', conversa('c3', '3'));
    expect(dynamo.commandCalls(DeleteCommand)[0]?.args[0].input).toMatchObject({
      Key: { pk: 'usuario#ana', sk: 'conversa#velha' },
    });
    expect(dynamo.commandCalls(PutCommand)[0]?.args[0].input).toMatchObject({
      Item: { pk: 'usuario#ana', sk: 'conversa#c3', id: 'c3' },
      ConditionExpression: 'attribute_not_exists(pk)',
    });
  });

  it('acrescenta numa transação que exige a conversa', async () => {
    dynamo
      .on(TransactWriteCommand)
      .resolvesOnce({})
      .rejectsOnce(
        new TransactionCanceledException({
          message: 'x',
          $metadata: {},
          CancellationReasons: [{ Code: 'ConditionalCheckFailed' }, { Code: 'None' }],
        }),
      )
      .rejectsOnce(new Error('throttled'));
    const fala = pessoa('t1', '2026-12-14T10:00:00.000Z');

    expect(await repositorio().acrescentar('ana', 'c1', fala)).toBe(true);
    const [atualizar, gravar] =
      dynamo.commandCalls(TransactWriteCommand)[0]?.args[0].input.TransactItems ?? [];
    expect(atualizar?.Update).toMatchObject({
      Key: { pk: 'usuario#ana', sk: 'conversa#c1' },
      ConditionExpression: 'attribute_exists(pk)',
    });
    expect(gravar?.Put?.Item).toMatchObject({
      pk: 'usuario#ana#conversa#c1',
      sk: 'fala#2026-12-14T10:00:00.000Z#t1#1',
      texto: 'Quero um parque',
    });
    expect(await repositorio().acrescentar('ana', 'c1', fala)).toBe(false);
    await expect(repositorio().acrescentar('ana', 'c1', fala)).rejects.toThrow('throttled');
  });

  it('apaga as falas em lotes de 25 e repete o que não foi processado', async () => {
    dynamo
      .on(DeleteCommand)
      .resolvesOnce({})
      .resolves({ Attributes: { pk: 'x' } });
    dynamo.on(QueryCommand).resolves({
      Items: Array.from({ length: 30 }, (_, i) => ({ pk: 'p', sk: `fala#${String(i)}` })),
    });
    dynamo
      .on(BatchWriteCommand)
      .resolvesOnce({
        UnprocessedItems: { conversas: [{ DeleteRequest: { Key: { pk: 'p', sk: 'fala#0' } } }] },
      })
      .resolves({});

    expect(await repositorio().apagar('ana', 'nao-existe')).toBe(false);
    expect(dynamo.commandCalls(QueryCommand)).toHaveLength(0);
    expect(await repositorio().apagar('ana', 'c1')).toBe(true);
    const lotes = dynamo
      .commandCalls(BatchWriteCommand)
      .map((c) => c.args[0].input.RequestItems?.conversas?.length);
    expect(lotes).toEqual([25, 1, 5]);
  });

  it('desiste de um lote que nunca é processado', async () => {
    dynamo.on(DeleteCommand).resolves({ Attributes: { pk: 'x' } });
    dynamo.on(QueryCommand).resolves({ Items: [{ pk: 'p', sk: 'fala#0' }] });
    dynamo.on(BatchWriteCommand).resolves({
      UnprocessedItems: { conversas: [{ DeleteRequest: { Key: { pk: 'p', sk: 'fala#0' } } }] },
    });
    await expect(repositorio().apagar('ana', 'c1')).rejects.toThrow('falas');
  });
});
