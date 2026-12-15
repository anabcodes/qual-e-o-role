import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TarefasDynamo, TarefasEmMemoria } from '../../src/agente/tarefas.js';
import {
  api,
  dependenciasDaAws,
  enderecoPeloKms,
  iniciarPelaLambda,
  lerConfigApi,
  lerEnderecoDoSite,
} from '../../src/api/lambda.js';
import { kmsFalso } from '../carteira/kms-falso.js';
import { CLIENTE_ID, USER_POOL_ID } from './cognito-falso.js';

const AMBIENTE = {
  TABELA_TAREFAS: 'tarefas',
  TABELA_ORCAMENTO: 'orcamento',
  FUNCAO_AGENTE: 'agente',
  CHAVE_CARTEIRA_ID: 'chave',
  USER_POOL_ID,
  CLIENTE_WEB_ID: CLIENTE_ID,
  BUCKET_CIDADES: 'cidades',
  TABELA_MEUS_LUGARES: 'meus-lugares',
  TABELA_CONVERSAS: 'conversas',
  TABELA_VOTACOES: 'votacoes',
};

const lambda = mockClient(LambdaClient);
const dynamo = mockClient(DynamoDBDocumentClient);

describe('Lambda da api do buyer', () => {
  afterEach(() => {
    lambda.reset();
    dynamo.reset();
    vi.unstubAllEnvs();
  });

  it('lê a configuração e monta as dependências sem chamar a AWS', () => {
    expect(lerConfigApi(AMBIENTE)).toMatchObject({
      funcaoAgente: 'agente',
      userPoolId: USER_POOL_ID,
    });
    expect(() => lerConfigApi({ ...AMBIENTE, FUNCAO_AGENTE: '' })).toThrow('FUNCAO_AGENTE');
    const dependencias = dependenciasDaAws(lerConfigApi(AMBIENTE));
    expect(dependencias.tarefas).toBeInstanceOf(TarefasDynamo);
  });

  it('o endereço do site (M15) é opcional e só aceita https sem caminho', () => {
    expect(lerEnderecoDoSite({})).toBeUndefined();
    expect(lerEnderecoDoSite({ ENDERECO_DO_SITE: ' ' })).toBeUndefined();
    const site = 'https://main.d1abc.amplifyapp.com';
    expect(lerEnderecoDoSite({ ENDERECO_DO_SITE: site })).toBe(site);
    expect(dependenciasDaAws(lerConfigApi(AMBIENTE), site).enderecoDoSite).toBe(site);
    expect(dependenciasDaAws(lerConfigApi(AMBIENTE)).enderecoDoSite).toBeUndefined();
    for (const ruim of ['http://site.com', 'https://site.com/v', 'https://a.com?x=1']) {
      expect(() => lerEnderecoDoSite({ ENDERECO_DO_SITE: ruim })).toThrow('ENDERECO_DO_SITE');
    }
  });

  it('sem token, o handler responde 401 antes de falar com a AWS', async () => {
    for (const [nome, valor] of Object.entries(AMBIENTE)) vi.stubEnv(nome, valor);
    const resposta = await api({ routeKey: 'POST /tarefas', body: '{"mensagem":"oi"}' });
    expect(resposta.statusCode).toBe(401);
    expect(lambda.calls()).toHaveLength(0);
    expect(dynamo.calls()).toHaveLength(0);
  });

  it('dispara o agente de forma assíncrona e falha se a Lambda não aceita', async () => {
    lambda.on(InvokeCommand).resolvesOnce({ StatusCode: 202 }).resolvesOnce({ StatusCode: 500 });
    const iniciar = iniciarPelaLambda(new LambdaClient({}), 'agente');
    const evento = { tarefaId: 'tarefa-0001', mensagem: 'oi' };

    await iniciar(evento);
    const entrada = lambda.commandCalls(InvokeCommand)[0]?.args[0].input;
    expect(entrada).toMatchObject({ FunctionName: 'agente', InvocationType: 'Event' });
    expect(JSON.parse(new TextDecoder().decode(entrada?.Payload as Uint8Array))).toEqual(evento);
    await expect(iniciar(evento)).rejects.toThrow('500');
  });

  it('o endereço da carteira vem da chave pública do KMS, uma vez por instância', async () => {
    const falso = kmsFalso();
    const endereco = enderecoPeloKms(falso.kms, 'chave');
    await expect(endereco()).resolves.toBe(falso.endereco);
    await expect(endereco()).resolves.toBe(falso.endereco);
    expect(falso.assinaturas()).toBe(0);
  });

  it('se o KMS falha, tenta de novo na próxima vez', async () => {
    const kms = { send: vi.fn().mockRejectedValueOnce(new Error('KMS')) };
    const endereco = enderecoPeloKms(kms as never, 'chave');
    await expect(endereco()).rejects.toThrow('KMS');
    await expect(endereco()).rejects.toThrow();
    expect(kms.send).toHaveBeenCalledTimes(2);
  });
});

describe('repositório de tarefas', () => {
  afterEach(() => dynamo.reset());
  const em = new Date('2026-12-14T20:00:00Z');

  it('no DynamoDB: cria sem sobrescrever, com TTL, e lê com leitura consistente', async () => {
    dynamo
      .on(PutCommand)
      .resolvesOnce({})
      .rejectsOnce(new ConditionalCheckFailedException({ message: 'x', $metadata: {} }));
    dynamo
      .on(GetCommand)
      .resolvesOnce({
        Item: {
          pk: 'tarefa#tarefa-0001',
          sk: 'tarefa',
          id: 'tarefa-0001',
          dono: 'sub-ana',
          estado: 'concluida',
          criadaEm: em.toISOString(),
          concluidaEm: em.toISOString(),
          resposta: { texto: 'oi' },
          expiraEm: 123,
        },
      })
      .resolvesOnce({});
    const tarefas = new TarefasDynamo('tarefas', new DynamoDBClient({}));
    const tarefa = { id: 'tarefa-0001', dono: 'sub-ana', criadaEm: em.toISOString() };

    await tarefas.criar(tarefa, new Date('2026-12-21T20:00:00Z'));
    expect(dynamo.commandCalls(PutCommand)[0]?.args[0].input).toEqual({
      TableName: 'tarefas',
      Item: {
        pk: 'tarefa#tarefa-0001',
        sk: 'tarefa',
        ...tarefa,
        estado: 'em_andamento',
        expiraEm: Math.floor(new Date('2026-12-21T20:00:00Z').getTime() / 1000),
      },
      ConditionExpression: 'attribute_not_exists(pk)',
    });
    await expect(tarefas.criar(tarefa, em)).rejects.toThrow();

    await expect(tarefas.ler('tarefa-0001')).resolves.toEqual({
      id: 'tarefa-0001',
      dono: 'sub-ana',
      estado: 'concluida',
      criadaEm: em.toISOString(),
      concluidaEm: em.toISOString(),
      resposta: { texto: 'oi' },
    });
    expect(dynamo.commandCalls(GetCommand)[0]?.args[0].input.ConsistentRead).toBe(true);
    await expect(tarefas.ler('tarefa-0002')).resolves.toBeUndefined();
  });

  it('na memória: as mesmas regras', async () => {
    const tarefas = new TarefasEmMemoria();
    const tarefa = { id: 'tarefa-0001', dono: 'sub-ana', criadaEm: em.toISOString() };
    await tarefas.criar(tarefa);
    await expect(tarefas.criar(tarefa)).rejects.toThrow('já existe');
    await expect(tarefas.concluir('tarefa-0002', { texto: 'x' } as never, em)).rejects.toThrow(
      'não existe',
    );
    await tarefas.concluir('tarefa-0001', { texto: 'oi' } as never, em);
    await expect(tarefas.ler('tarefa-0001')).resolves.toMatchObject({
      estado: 'concluida',
      resposta: { texto: 'oi' },
    });
    await expect(tarefas.ler('tarefa-0002')).resolves.toBeUndefined();
  });
});
