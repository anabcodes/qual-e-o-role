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
  COTA_PADRAO,
  diaDaCota,
  TETO_PADRAO,
  validarTeto,
} from '../../src/carteira/orcamento.js';
import { executarCota } from '../../scripts/cota.js';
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
      motivo: 'teto',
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

describe('cota diária por pessoa (RF-41, na memória)', () => {
  it('soma as compras de todas as tarefas da pessoa no dia e barra o que passa da cota', async () => {
    const orcamento = new OrcamentoEmMemoria(() => AGORA);
    expect(await orcamento.cotaConfigurada()).toBe(COTA_PADRAO);
    await orcamento.definirCota(50_000);
    await orcamento.abrir('t1', AGORA, 'ana');
    await orcamento.abrir('t2', AGORA, 'ana');
    await orcamento.abrir('t3', AGORA, 'bia');

    expect(await orcamento.reservar('t1', compra('a', 30_000))).toEqual({ ok: true });
    // Outra tarefa, mesma pessoa: o teto da tarefa deixa, a cota do dia não.
    expect(await orcamento.reservar('t2', compra('b', 30_000))).toEqual({
      ok: false,
      motivo: 'cota',
      saldo: { teto: 50_000, disponivel: 50_000, reservado: 0, gasto: 0 },
      cota: { cota: 50_000, usado: 30_000 },
    });
    // A cota é de cada pessoa.
    expect(await orcamento.reservar('t3', compra('c', 30_000))).toEqual({ ok: true });
    expect(await orcamento.usoDaCota('ana', AGORA)).toEqual({ cota: 50_000, usado: 30_000 });

    // Liberar devolve a cota; confirmar não muda o que foi usado.
    await orcamento.liberar('t1', 'a', 'sem informação');
    expect(await orcamento.usoDaCota('ana', AGORA)).toEqual({ cota: 50_000, usado: 0 });
    expect(await orcamento.reservar('t2', compra('d', 30_000))).toEqual({ ok: true });
    await orcamento.confirmar('t2', 'd', '0xabc');
    expect((await orcamento.usoDaCota('ana', AGORA)).usado).toBe(30_000);
    // No dia seguinte, a cota volta inteira.
    expect(await orcamento.usoDaCota('ana', new Date('2026-12-15T12:00:00Z'))).toEqual({
      cota: 50_000,
      usado: 0,
    });
    await expect(orcamento.definirCota(-1)).rejects.toThrow();
  });

  it('tarefa sem dono não conta em cota nenhuma', async () => {
    const orcamento = new OrcamentoEmMemoria(() => AGORA);
    await orcamento.definirCota(0);
    await orcamento.abrir('t', AGORA);
    expect(await orcamento.reservar('t', compra('a', 10_000))).toEqual({ ok: true });
  });

  it('o dia da cota é o de Campo Grande', () => {
    // 02h UTC do dia 15 ainda é dia 14 em Campo Grande (UTC−4).
    expect(diaDaCota(new Date('2026-12-15T02:00:00Z'))).toBe('2026-12-14');
    expect(diaDaCota(new Date('2026-12-15T05:00:00Z'))).toBe('2026-12-15');
  });
});

describe('orçamento no DynamoDB', () => {
  const dynamo = mockClient(DynamoDBDocumentClient);
  afterEach(() => dynamo.reset());
  const criar = () =>
    new OrcamentoDynamo('Orcamento', new DynamoDBClient({ region: 'us-east-1' }), () => AGORA);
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
    dynamo.on(GetCommand).resolves({ Item: SALDO });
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
      // dono da tarefa (sem dono), depois o saldo
      .resolvesOnce({ Item: SALDO })
      .resolvesOnce({ Item: { ...SALDO, disponivel: 5_000, reservado: 25_000 } })
      .resolvesOnce({ Item: SALDO })
      .resolvesOnce({})
      .resolves({ Item: SALDO });
    const orcamento = criar();

    expect(await orcamento.reservar('t', compra('a', 10_000))).toEqual({
      ok: false,
      motivo: 'teto',
      saldo: { teto: 30_000, disponivel: 5_000, reservado: 25_000, gasto: 0 },
    });
    await expect(orcamento.reservar('t', compra('b', 10_000))).rejects.toThrow(/sem orçamento/);
    await expect(orcamento.reservar('t', compra('c', 10_000))).rejects.toThrow('cancelada');
  });

  it('com dono, a reserva também soma na cota do dia, na mesma transação (RF-41)', async () => {
    const COM_DONO = { ...SALDO, dono: 'ana' };
    dynamo.on(GetCommand, { Key: { pk: 'tarefa#t', sk: 'saldo' } }).resolves({ Item: COM_DONO });
    dynamo
      .on(GetCommand, { Key: { pk: 'config', sk: 'cota' } })
      .resolves({ Item: { unidades: 50_000 } });
    dynamo
      .on(GetCommand, { Key: { pk: 'cota#ana', sk: 'dia#2026-12-14' } })
      .resolves({ Item: { usado: 45_000 } });
    const cancelada = new TransactionCanceledException({
      message: 'cancelada',
      $metadata: {},
      CancellationReasons: [{ Code: 'None' }, { Code: 'None' }, { Code: 'ConditionalCheckFailed' }],
    });
    dynamo.on(TransactWriteCommand).resolvesOnce({}).rejectsOnce(cancelada);
    const orcamento = criar();

    expect(await orcamento.reservar('t', compra('a', 10_000))).toEqual({ ok: true });
    const [, nova, cota] =
      dynamo.commandCalls(TransactWriteCommand)[0]?.args[0].input.TransactItems ?? [];
    expect(nova?.Put?.Item).toMatchObject({ sk: 'compra#a', dia: '2026-12-14' });
    expect(cota?.Update).toMatchObject({
      Key: { pk: 'cota#ana', sk: 'dia#2026-12-14' },
      UpdateExpression: 'SET usado = if_not_exists(usado, :zero) + :v',
      ConditionExpression: 'attribute_not_exists(usado) OR usado <= :limite',
      ExpressionAttributeValues: { ':v': 10_000, ':zero': 0, ':limite': 40_000 },
    });

    // A cota recusou: a reserva volta com o uso de hoje.
    expect(await orcamento.reservar('t', compra('b', 10_000))).toEqual({
      ok: false,
      motivo: 'cota',
      saldo: { teto: 30_000, disponivel: 30_000, reservado: 0, gasto: 0 },
      cota: { cota: 50_000, usado: 45_000 },
    });
    // Uma compra maior que a cota inteira nem tenta a transação.
    expect(await orcamento.reservar('t', compra('c', 60_000))).toMatchObject({ motivo: 'cota' });
    expect(dynamo.commandCalls(TransactWriteCommand)).toHaveLength(2);
    expect(await orcamento.usoDaCota('ana', AGORA)).toEqual({ cota: 50_000, usado: 45_000 });
  });

  it('liberar devolve a cota ao dia da reserva; confirmar não mexe nela', async () => {
    dynamo
      .on(GetCommand, { Key: { pk: 'tarefa#t', sk: 'compra#a' } })
      .resolves({ Item: { valor: 10_000, estado: 'reservada', dia: '2026-12-13' } });
    dynamo
      .on(GetCommand, { Key: { pk: 'tarefa#t', sk: 'saldo' } })
      .resolves({ Item: { ...SALDO, dono: 'ana' } });
    dynamo.on(TransactWriteCommand).resolves({});
    const orcamento = criar();

    await orcamento.liberar('t', 'a', 'sem informação');
    await orcamento.confirmar('t', 'a', '0xabc');
    const [liberar, confirmar] = dynamo
      .commandCalls(TransactWriteCommand)
      .map((c) => c.args[0].input.TransactItems ?? []);
    expect(liberar?.[0]?.Update).toMatchObject({
      Key: { pk: 'cota#ana', sk: 'dia#2026-12-13' },
      UpdateExpression: 'SET usado = usado - :v',
      ExpressionAttributeValues: { ':v': 10_000 },
    });
    expect(liberar).toHaveLength(3);
    expect(confirmar).toHaveLength(2);
  });

  it('lê a cota configurada ou usa o padrão, e grava uma cota válida', async () => {
    dynamo
      .on(GetCommand, { Key: { pk: 'config', sk: 'cota' } })
      .resolvesOnce({})
      .resolvesOnce({ Item: { unidades: 0 } });
    dynamo.on(GetCommand, { Key: { pk: 'cota#ana', sk: 'dia#2026-12-14' } }).resolves({});
    dynamo.on(PutCommand).resolves({});
    const orcamento = criar();
    expect(await orcamento.cotaConfigurada()).toBe(COTA_PADRAO);
    expect(await orcamento.usoDaCota('ana', AGORA)).toEqual({ cota: 0, usado: 0 });
    await orcamento.definirCota(500_000);
    expect(dynamo.commandCalls(PutCommand)[0]?.args[0].input.Item).toMatchObject({
      pk: 'config',
      sk: 'cota',
      unidades: 500_000,
    });
    await expect(orcamento.definirCota(1.5)).rejects.toThrow();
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

describe('comando da cota (fora do chat, RF-41)', () => {
  it('mostra, muda e desliga a cota', async () => {
    const orcamento = new OrcamentoEmMemoria();
    const linhas: string[] = [];
    const escrever = (linha: string) => linhas.push(linha);

    await executarCota(orcamento, undefined, escrever);
    await executarCota(orcamento, '0,50', escrever);
    await executarCota(orcamento, '0', escrever);
    expect(linhas).toEqual([
      'Cota diária por pessoa: 0.3 USDC de teste.',
      'Cota diária por pessoa: 0.5 USDC de teste.',
      'Cota diária por pessoa: 0 USDC (compras desligadas).',
    ]);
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
