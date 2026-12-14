import {
  ConditionalCheckFailedException,
  DynamoDBClient,
  TransactionCanceledException,
} from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { afterEach, describe, expect, it } from 'vitest';
import {
  OrcamentoDynamo,
  OrcamentoEmMemoria,
  TETO_PADRAO,
  validarTeto,
} from '../../src/carteira/orcamento.js';
import { executarTeto } from '../../scripts/teto.js';

const AGORA = new Date('2026-12-14T12:00:00Z');
const compra = (id: string, valor: number) => ({
  id,
  url: 'https://s/lugar/ficha',
  valor,
  criadaEm: AGORA.toISOString(),
});

describe('orçamento por tarefa (regras, na memória)', () => {
  it('abre com o teto configurado na hora e não muda depois (RF-29)', async () => {
    const orcamento = new OrcamentoEmMemoria();
    expect(await orcamento.tetoConfigurado()).toBe(TETO_PADRAO);
    expect(await orcamento.abrir('t1', AGORA)).toEqual({
      teto: 50_000,
      disponivel: 50_000,
      reservado: 0,
      gasto: 0,
    });
    await orcamento.definirTeto(10_000);
    expect((await orcamento.abrir('t1', AGORA)).teto).toBe(50_000);
    expect((await orcamento.abrir('t2', AGORA)).teto).toBe(10_000);
  });

  it('reserva até o teto e recusa o que passa, contando as reservas pendentes (RF-31)', async () => {
    const orcamento = new OrcamentoEmMemoria();
    await orcamento.abrir('t', AGORA);
    expect(await orcamento.reservar('t', compra('a', 30_000))).toEqual({ ok: true });
    expect(await orcamento.reservar('t', compra('b', 30_000))).toEqual({
      ok: false,
      saldo: { teto: 50_000, disponivel: 20_000, reservado: 30_000, gasto: 0 },
    });
    expect(await orcamento.reservar('t', compra('c', 20_000))).toEqual({ ok: true });
  });

  it('confirma ou libera uma vez só, e o saldo fecha a conta (RF-33)', async () => {
    const orcamento = new OrcamentoEmMemoria();
    await orcamento.abrir('t', AGORA);
    await orcamento.reservar('t', compra('a', 10_000));
    await orcamento.reservar('t', compra('b', 30_000));
    await orcamento.confirmar('t', 'a', '0xabc');
    await orcamento.liberar('t', 'b', 'sem informação');

    expect(await orcamento.saldo('t')).toEqual({
      teto: 50_000,
      disponivel: 40_000,
      reservado: 0,
      gasto: 10_000,
    });
    await expect(orcamento.confirmar('t', 'a', '0xabc')).rejects.toThrow(/não está reservada/);
    await expect(orcamento.liberar('t', 'b', 'de novo')).rejects.toThrow(/não está reservada/);
    await expect(orcamento.reservar('t', compra('a', 1))).rejects.toThrow(/repetida/);
    await expect(orcamento.reservar('x', compra('z', 1))).rejects.toThrow(/sem orçamento/);
    expect(await orcamento.saldo('x')).toBeUndefined();
    expect(await orcamento.extrato('x')).toBeUndefined();

    await orcamento.bloquear('t', { url: 'u', motivo: 'teto', em: AGORA.toISOString() });
    const extrato = await orcamento.extrato('t');
    expect(extrato?.compras.map((c) => c.estado)).toEqual(['confirmada', 'liberada']);
    expect(extrato?.bloqueios).toEqual([{ url: 'u', motivo: 'teto', em: AGORA.toISOString() }]);
  });

  it('o teto é um inteiro de unidades, zero ou mais', () => {
    expect(() => {
      validarTeto(-1);
    }).toThrow();
    expect(() => {
      validarTeto(0.5);
    }).toThrow();
    expect(() => {
      validarTeto(0);
    }).not.toThrow();
  });
});

describe('orçamento no DynamoDB', () => {
  const dynamo = mockClient(DynamoDBDocumentClient);
  afterEach(() => dynamo.reset());
  const criar = () => new OrcamentoDynamo('Orcamento', new DynamoDBClient({ region: 'us-east-1' }));
  const SALDO = {
    pk: 'tarefa#t',
    sk: 'saldo',
    teto: 30_000,
    disponivel: 30_000,
    reservado: 0,
    gasto: 0,
  };

  it('lê o teto configurado ou usa o padrão, e grava um teto válido', async () => {
    dynamo
      .on(GetCommand)
      .resolvesOnce({})
      .resolvesOnce({ Item: { unidades: 0 } });
    dynamo.on(PutCommand).resolves({});
    const orcamento = criar();
    expect(await orcamento.tetoConfigurado()).toBe(TETO_PADRAO);
    expect(await orcamento.tetoConfigurado()).toBe(0);
    await orcamento.definirTeto(20_000);
    expect(dynamo.commandCalls(PutCommand)[0]?.args[0].input.Item).toMatchObject({
      pk: 'config',
      sk: 'teto',
      unidades: 20_000,
    });
    await expect(orcamento.definirTeto(-5)).rejects.toThrow();
  });

  it('abre a tarefa só se ela não existe, com escrita condicional', async () => {
    dynamo
      .on(GetCommand, { Key: { pk: 'config', sk: 'teto' } })
      .resolves({ Item: { unidades: 30_000 } });
    dynamo.on(GetCommand, { Key: { pk: 'tarefa#t', sk: 'saldo' } }).resolves({ Item: SALDO });
    dynamo
      .on(PutCommand)
      .resolvesOnce({})
      .rejectsOnce(new ConditionalCheckFailedException({ message: 'existe', $metadata: {} }));
    const orcamento = criar();

    expect(await orcamento.abrir('t', AGORA)).toEqual({
      teto: 30_000,
      disponivel: 30_000,
      reservado: 0,
      gasto: 0,
    });
    expect(await orcamento.abrir('t', AGORA)).toMatchObject({ teto: 30_000 });
    expect(dynamo.commandCalls(PutCommand)[0]?.args[0].input).toMatchObject({
      ConditionExpression: 'attribute_not_exists(pk)',
      Item: { pk: 'tarefa#t', sk: 'saldo', teto: 30_000, disponivel: 30_000 },
    });

    dynamo.on(PutCommand).rejects(new Error('outro erro'));
    await expect(orcamento.abrir('t', AGORA)).rejects.toThrow('outro erro');
  });

  it('a reserva só passa com saldo, na mesma transação que grava a compra', async () => {
    dynamo.on(TransactWriteCommand).resolvesOnce({});
    const orcamento = criar();
    expect(await orcamento.reservar('t', compra('a', 10_000))).toEqual({ ok: true });

    const [saldo, nova] =
      dynamo.commandCalls(TransactWriteCommand)[0]?.args[0].input.TransactItems ?? [];
    expect(saldo?.Update).toMatchObject({
      Key: { pk: 'tarefa#t', sk: 'saldo' },
      UpdateExpression: 'SET disponivel = disponivel - :v, reservado = reservado + :v',
      ConditionExpression: 'attribute_exists(pk) AND disponivel >= :v',
      ExpressionAttributeValues: { ':v': 10_000 },
    });
    expect(nova?.Put).toMatchObject({
      Item: { pk: 'tarefa#t', sk: 'compra#a', valor: 10_000, estado: 'reservada' },
      ConditionExpression: 'attribute_not_exists(sk)',
    });
  });

  it('sem saldo, a transação é cancelada e a reserva volta recusada com o saldo', async () => {
    const cancelada = (codigo: string) =>
      new TransactionCanceledException({
        message: 'cancelada',
        $metadata: {},
        CancellationReasons: [{ Code: codigo }, { Code: 'None' }],
      });
    dynamo
      .on(TransactWriteCommand)
      .rejectsOnce(cancelada('ConditionalCheckFailed'))
      .rejectsOnce(cancelada('ConditionalCheckFailed'))
      .rejectsOnce(cancelada('TransactionConflict'));
    dynamo
      .on(GetCommand)
      .resolvesOnce({ Item: { ...SALDO, disponivel: 5_000, reservado: 25_000 } })
      .resolvesOnce({});
    const orcamento = criar();

    expect(await orcamento.reservar('t', compra('a', 10_000))).toEqual({
      ok: false,
      saldo: { teto: 30_000, disponivel: 5_000, reservado: 25_000, gasto: 0 },
    });
    await expect(orcamento.reservar('t', compra('b', 10_000))).rejects.toThrow(/sem orçamento/);
    await expect(orcamento.reservar('t', compra('c', 10_000))).rejects.toThrow('cancelada');
  });

  it('confirma e libera só compras reservadas, ajustando o saldo junto', async () => {
    dynamo
      .on(GetCommand)
      .resolves({ Item: { pk: 'tarefa#t', sk: 'compra#a', valor: 10_000, estado: 'reservada' } });
    dynamo.on(TransactWriteCommand).resolves({});
    const orcamento = criar();

    await orcamento.confirmar('t', 'a', '0xabc');
    await orcamento.liberar('t', 'a', 'sem informação');
    const [confirmar, liberar] = dynamo
      .commandCalls(TransactWriteCommand)
      .map((c) => c.args[0].input.TransactItems ?? []);
    expect(confirmar?.[0]?.Update).toMatchObject({
      ConditionExpression: 'estado = :reservada',
      ExpressionAttributeNames: { '#campo': 'transacao' },
      ExpressionAttributeValues: { ':novo': 'confirmada', ':conteudo': '0xabc' },
    });
    expect(confirmar?.[1]?.Update?.UpdateExpression).toBe(
      'SET reservado = reservado - :v, gasto = gasto + :v',
    );
    expect(liberar?.[0]?.Update?.ExpressionAttributeValues).toMatchObject({ ':novo': 'liberada' });
    expect(liberar?.[1]?.Update?.UpdateExpression).toBe(
      'SET reservado = reservado - :v, disponivel = disponivel + :v',
    );

    dynamo.on(GetCommand).resolves({ Item: { estado: 'confirmada', valor: 1 } });
    await expect(orcamento.confirmar('t', 'a', '0x')).rejects.toThrow(/não está reservada/);
  });

  it('registra bloqueios e monta o extrato da tarefa', async () => {
    dynamo.on(PutCommand).resolves({});
    dynamo
      .on(QueryCommand)
      .resolvesOnce({
        Items: [
          SALDO,
          { pk: 'tarefa#t', sk: 'compra#a', id: 'a', valor: 1, estado: 'confirmada' },
          { pk: 'tarefa#t', sk: 'bloqueio#x', url: 'u', motivo: 'teto', em: 'agora' },
        ],
      })
      .resolvesOnce({ Items: [] });
    const orcamento = criar();

    await orcamento.bloquear('t', { url: 'u', motivo: 'teto', em: AGORA.toISOString() });
    expect(dynamo.commandCalls(PutCommand)[0]?.args[0].input.Item?.sk).toMatch(
      /^bloqueio#2026-12-14T12:00:00.000Z#/,
    );
    expect(await orcamento.extrato('t')).toEqual({
      saldo: { teto: 30_000, disponivel: 30_000, reservado: 0, gasto: 0 },
      compras: [{ id: 'a', valor: 1, estado: 'confirmada' }],
      bloqueios: [{ url: 'u', motivo: 'teto', em: 'agora' }],
    });
    expect(await orcamento.extrato('t')).toBeUndefined();
  });

  it('recusa um saldo malformado', async () => {
    dynamo.on(GetCommand).resolves({ Item: { teto: '1' } });
    await expect(criar().saldo('t')).rejects.toThrow(/malformado/);
  });
});

describe('comando do teto (fora do chat, RF-29)', () => {
  it('mostra, muda e desliga o teto', async () => {
    const orcamento = new OrcamentoEmMemoria();
    const linhas: string[] = [];
    const escrever = (linha: string) => linhas.push(linha);

    await executarTeto(orcamento, undefined, escrever);
    await executarTeto(orcamento, '0,10', escrever);
    await executarTeto(orcamento, '0', escrever);
    expect(linhas).toEqual([
      'Teto por tarefa: 0.05 USDC de teste.',
      'Teto por tarefa: 0.1 USDC de teste.',
      'Teto por tarefa: 0 USDC (compras desligadas).',
    ]);
    await expect(executarTeto(orcamento, '-1', escrever)).rejects.toThrow();
  });
});
