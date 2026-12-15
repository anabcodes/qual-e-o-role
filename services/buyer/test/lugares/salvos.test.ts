import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { afterEach, describe, expect, it } from 'vitest';
import {
  type LugarSalvo,
  LugaresSalvosDynamo,
  LugaresSalvosEmMemoria,
} from '../../src/lugares/salvos.js';

const dynamo = mockClient(DynamoDBDocumentClient);
afterEach(() => {
  dynamo.reset();
});

const lugar = (id: string, salvoEm: string): LugarSalvo => ({
  id,
  nome: `Lugar ${id}`,
  tipo: 'Museu',
  lat: -20.45,
  lon: -54.57,
  estado: 'quero_ir',
  salvoEm,
});

describe('LugaresSalvosDynamo (M6)', () => {
  it('lista só a partição da pessoa, em páginas, do mais novo para o mais antigo', async () => {
    dynamo
      .on(QueryCommand)
      .resolvesOnce({
        Items: [{ pk: 'usuario#ana', sk: 'lugar#a', ...lugar('a', '2026-12-14T10:00:00Z') }],
        LastEvaluatedKey: { pk: 'usuario#ana', sk: 'lugar#a' },
      })
      .resolvesOnce({
        Items: [
          {
            pk: 'usuario#ana',
            sk: 'lugar#b',
            ...lugar('b', '2026-12-14T11:00:00Z'),
            endereco: 'Rua X, 1',
          },
        ],
      });
    const repositorio = new LugaresSalvosDynamo('meus-lugares', new DynamoDBClient({}));
    const lista = await repositorio.listar('ana');
    expect(lista.map((l) => l.id)).toEqual(['b', 'a']);
    expect(lista[0]).toEqual({ ...lugar('b', '2026-12-14T11:00:00Z'), endereco: 'Rua X, 1' });
    expect(lista[1]).not.toHaveProperty('pk');
    const chamadas = dynamo.commandCalls(QueryCommand);
    expect(chamadas[0]?.args[0].input).toMatchObject({
      TableName: 'meus-lugares',
      ExpressionAttributeValues: { ':pk': 'usuario#ana', ':lugar': 'lugar#' },
    });
    expect(chamadas[1]?.args[0].input.ExclusiveStartKey).toEqual({
      pk: 'usuario#ana',
      sk: 'lugar#a',
    });
  });

  it('um lugar salvo antes do M10, sem estado, conta como Quero ir; o Já fui se mantém', async () => {
    const semEstado: Partial<LugarSalvo> = lugar('a', '2026-12-14T10:00:00Z');
    delete semEstado.estado;
    dynamo.on(QueryCommand).resolves({
      Items: [
        { pk: 'usuario#ana', sk: 'lugar#a', ...semEstado },
        {
          pk: 'usuario#ana',
          sk: 'lugar#b',
          ...lugar('b', '2026-12-14T09:00:00Z'),
          estado: 'ja_fui',
        },
      ],
    });
    const lista = await new LugaresSalvosDynamo('meus-lugares', new DynamoDBClient({})).listar(
      'ana',
    );
    expect(lista.map((l) => l.estado)).toEqual(['quero_ir', 'ja_fui']);
  });

  it('grava com a chave da pessoa e para no limite, mas atualiza um que já existe', async () => {
    dynamo.on(QueryCommand).resolves({ Items: [lugar('a', '2026-12-14T10:00:00Z')] });
    dynamo.on(PutCommand).resolves({});
    const repositorio = new LugaresSalvosDynamo('meus-lugares', new DynamoDBClient({}), 1);
    await expect(repositorio.salvar('ana', lugar('b', 'x'))).resolves.toBe('cheio');
    expect(dynamo.commandCalls(PutCommand)).toHaveLength(0);
    await expect(repositorio.salvar('ana', lugar('a', 'y'))).resolves.toBe('salvo');
    expect(dynamo.commandCalls(PutCommand)[0]?.args[0].input.Item).toMatchObject({
      pk: 'usuario#ana',
      sk: 'lugar#a',
      salvoEm: 'y',
    });
  });

  it('apaga só na partição da pessoa e diz se o lugar existia', async () => {
    dynamo
      .on(DeleteCommand)
      .resolvesOnce({ Attributes: { id: 'a' } })
      .resolvesOnce({});
    const repositorio = new LugaresSalvosDynamo('meus-lugares', new DynamoDBClient({}));
    await expect(repositorio.remover('ana', 'a')).resolves.toBe(true);
    await expect(repositorio.remover('ana', 'a')).resolves.toBe(false);
    expect(dynamo.commandCalls(DeleteCommand)[0]?.args[0].input.Key).toEqual({
      pk: 'usuario#ana',
      sk: 'lugar#a',
    });
  });
});

describe('LugaresSalvosEmMemoria (M6)', () => {
  it('separa as pessoas e respeita o limite', async () => {
    const repositorio = new LugaresSalvosEmMemoria(1);
    await repositorio.salvar('ana', lugar('a', '1'));
    await expect(repositorio.salvar('ana', lugar('b', '2'))).resolves.toBe('cheio');
    await expect(repositorio.salvar('bia', lugar('b', '2'))).resolves.toBe('salvo');
    expect((await repositorio.listar('ana')).map((l) => l.id)).toEqual(['a']);
    await expect(repositorio.remover('ana', 'b')).resolves.toBe(false);
  });
});
