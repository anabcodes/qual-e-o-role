import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { RepositorioDynamo } from '../src/banco/dynamo.js';
import { RepositorioMemoria } from '../src/banco/memoria.js';
import type { Atracao, Cidade, Ponto } from '../src/banco/repositorio.js';

const cidade: Cidade = {
  id: 'c-sc',
  nome: 'C',
  uf: 'SC',
  lat: 1,
  lon: 2,
  capital: true,
  viatorDestinoId: null,
  ultimaConsulta: null,
};
const atracao: Atracao = {
  codigo: 'P1',
  cidadeId: 'c-sc',
  nome: 'A',
  lat: null,
  lon: null,
  faixas: [],
  link: 'l',
  avaliacoes: 0,
  aPartirDe: null,
  atualizadoEm: '',
};
const ponto = (n: number): Ponto => ({
  id: `osm:c-sc:node/${String(n)}`,
  cidadeId: 'c-sc',
  nome: `P${String(n)}`,
  tipo: 'praia',
  etiqueta: 'gratuito',
  lat: 1,
  lon: 2,
  horario: null,
  site: null,
  bairro: null,
  atualizadoEm: '',
});

describe('RepositorioMemoria', () => {
  it('guarda e lista cidades, atrações e pontos; remover a cidade leva tudo junto', async () => {
    const repo = new RepositorioMemoria();
    await repo.salvarCidade(cidade);
    await repo.salvarAtracao(atracao);
    await repo.substituirPontos('c-sc', [ponto(1), ponto(2)]);
    await repo.substituirPontos('c-sc', [ponto(2)]);
    expect(await repo.listarCidades()).toHaveLength(1);
    expect(await repo.listarAtracoes('c-sc')).toEqual([atracao]);
    expect((await repo.listarPontos('c-sc')).map((p) => p.id)).toEqual([ponto(2).id]);
    expect(await repo.obterPonto(ponto(2).id)).toEqual(ponto(2));
    await repo.removerCidade('c-sc');
    expect(await repo.obterCidade('c-sc')).toBeNull();
    expect(await repo.obterAtracao('P1')).toBeNull();
    expect(await repo.listarPontos('c-sc')).toEqual([]);
  });

  it('cache vence no prazo; cota para no limite; registra cargas', async () => {
    const repo = new RepositorioMemoria();
    const agora = new Date('2027-01-01T00:00:00Z');
    await repo.gravarCache('k', { v: 1 }, new Date('2027-01-01T01:00:00Z'));
    expect(await repo.lerCache('k', agora)).toEqual({ v: 1 });
    expect(await repo.lerCache('k', new Date('2027-01-01T01:00:00Z'))).toBeUndefined();
    expect(await repo.consumirCota('t', 1)).toBe(true);
    expect(await repo.consumirCota('t', 1)).toBe(false);
    expect(await repo.ultimaCarga('osm')).toBeNull();
    await repo.registrarCarga('osm', 'x');
    expect(await repo.ultimaCarga('osm')).toBe('x');
  });

  it('com arquivo, dois processos enxergam os dados um do outro', async () => {
    const arquivo = join(mkdtempSync(join(tmpdir(), 'repo-')), 'dados.json');
    const servidor = new RepositorioMemoria(arquivo);
    const carga = new RepositorioMemoria(arquivo);
    await servidor.gravarCache('k', 1, new Date('2099-01-01'));
    await new Promise((r) => setTimeout(r, 20)); // garante mtime diferente
    await carga.salvarCidade(cidade);
    expect(await servidor.obterCidade('c-sc')).toEqual(cidade);
    expect(await new RepositorioMemoria(arquivo).lerCache('k', new Date())).toBe(1);
  });
});

describe('RepositorioDynamo', () => {
  const ddb = mockClient(DynamoDBDocumentClient);
  const repo = new RepositorioDynamo(
    DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-1' })),
    'Catalogo',
  );
  beforeEach(() => ddb.reset());

  it('grava a cidade em CIDADES/<id> e lê de volta', async () => {
    ddb.on(GetCommand).resolves({});
    ddb.on(GetCommand, { Key: { pk: 'CIDADES', sk: 'c-sc' } }).resolves({ Item: { dado: cidade } });
    await repo.salvarCidade(cidade);
    expect(ddb.commandCalls(PutCommand)[0]?.args[0].input.Item).toMatchObject({
      pk: 'CIDADES',
      sk: 'c-sc',
    });
    expect(await repo.obterCidade('c-sc')).toEqual(cidade);
    expect(await repo.obterCidade('outra')).toBeNull();
  });

  it('atração vai em dois itens: por código e por cidade', async () => {
    ddb.on(BatchWriteCommand).resolves({});
    await repo.salvarAtracao(atracao);
    const itens: { PutRequest?: { Item?: Record<string, unknown> | undefined } | undefined }[] =
      ddb.commandCalls(BatchWriteCommand)[0]?.args[0].input.RequestItems?.Catalogo ?? [];
    expect(itens.map((i) => [i.PutRequest?.Item?.pk, i.PutRequest?.Item?.sk])).toEqual([
      ['ATRACAO#P1', 'META'],
      ['CIDADE#c-sc', 'ATRACAO#P1'],
    ]);
  });

  it('lista por prefixo seguindo a paginação', async () => {
    ddb
      .on(QueryCommand)
      .resolvesOnce({ Items: [{ sk: 'ATRACAO#P1', dado: atracao }], LastEvaluatedKey: { pk: 'x' } })
      .resolvesOnce({ Items: [{ sk: 'ATRACAO#P2', dado: { ...atracao, codigo: 'P2' } }] });
    expect((await repo.listarAtracoes('c-sc')).map((a) => a.codigo)).toEqual(['P1', 'P2']);
    expect(ddb.commandCalls(QueryCommand)[0]?.args[0].input.ExpressionAttributeValues).toEqual({
      ':pk': 'CIDADE#c-sc',
      ':prefixo': 'ATRACAO#',
    });
  });

  it('substituir pontos apaga os que saíram e grava os novos, em lotes de 25, repetindo os não processados', async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ sk: `PONTO#${ponto(0).id}`, dado: ponto(0) }] });
    ddb
      .on(BatchWriteCommand)
      .resolvesOnce({
        UnprocessedItems: { Catalogo: [{ DeleteRequest: { Key: { pk: 'a', sk: 'b' } } }] },
      })
      .resolves({});
    await repo.substituirPontos(
      'c-sc',
      Array.from({ length: 30 }, (_, i) => ponto(i + 1)),
    );
    const chamadas = ddb.commandCalls(BatchWriteCommand);
    expect(chamadas).toHaveLength(3);
    expect(chamadas[0]?.args[0].input.RequestItems?.Catalogo?.[0]?.DeleteRequest?.Key).toEqual({
      pk: 'CIDADE#c-sc',
      sk: `PONTO#${ponto(0).id}`,
    });
  });

  it('obterPonto acha a cidade pelo id; listarPontos e listarCidades leem por prefixo', async () => {
    ddb.on(GetCommand).resolves({ Item: { dado: ponto(1) } });
    ddb.on(QueryCommand).resolves({ Items: [{ sk: 's', dado: ponto(1) }] });
    expect(await repo.obterPonto(ponto(1).id)).toEqual(ponto(1));
    expect(ddb.commandCalls(GetCommand)[0]?.args[0].input.Key).toEqual({
      pk: 'CIDADE#c-sc',
      sk: `PONTO#${ponto(1).id}`,
    });
    expect(await repo.listarPontos('c-sc')).toHaveLength(1);
    expect(await repo.listarCidades()).toHaveLength(1);
  });

  it('remover a cidade apaga a cidade, os filhos e as atrações por código', async () => {
    ddb.on(QueryCommand).resolves({
      Items: [
        { sk: 'ATRACAO#P1', dado: atracao },
        { sk: 'PONTO#x', dado: {} },
      ],
    });
    ddb.on(BatchWriteCommand).resolves({});
    await repo.removerCidade('c-sc');
    const chaves = ddb
      .commandCalls(BatchWriteCommand)[0]
      ?.args[0].input.RequestItems?.Catalogo?.map((i) => i.DeleteRequest?.Key);
    expect(chaves).toEqual([
      { pk: 'CIDADES', sk: 'c-sc' },
      { pk: 'CIDADE#c-sc', sk: 'ATRACAO#P1' },
      { pk: 'CIDADE#c-sc', sk: 'PONTO#x' },
      { pk: 'ATRACAO#P1', sk: 'META' },
    ]);
  });

  it('cache respeita o prazo', async () => {
    const agora = new Date('2027-01-01T00:00:00Z');
    ddb
      .on(GetCommand)
      .resolvesOnce({ Item: { dado: 1, expiraEm: '2027-01-01T01:00:00Z' } })
      .resolvesOnce({ Item: { dado: 1, expiraEm: '2026-12-31T00:00:00Z' } })
      .resolvesOnce({});
    expect(await repo.lerCache('k', agora)).toBe(1);
    expect(await repo.lerCache('k', agora)).toBeUndefined();
    expect(await repo.lerCache('k', agora)).toBeUndefined();
    ddb.on(PutCommand).resolves({});
    await repo.gravarCache('k', 1, new Date('2027-01-01T01:00:00Z'));
    expect(ddb.commandCalls(PutCommand)[0]?.args[0].input.Item).toMatchObject({
      pk: 'CACHE#k',
      expiraEm: '2027-01-01T01:00:00.000Z',
    });
  });

  it('cota usa escrita condicional: no limite, devolve false; outro erro sobe', async () => {
    ddb
      .on(UpdateCommand)
      .resolvesOnce({})
      .rejectsOnce(new ConditionalCheckFailedException({ message: 'limite', $metadata: {} }))
      .rejectsOnce(new Error('rede'));
    expect(await repo.consumirCota('tomtom#d', 10)).toBe(true);
    expect(ddb.commandCalls(UpdateCommand)[0]?.args[0].input.ConditionExpression).toContain(
      'contador < :limite',
    );
    expect(await repo.consumirCota('tomtom#d', 10)).toBe(false);
    await expect(repo.consumirCota('tomtom#d', 10)).rejects.toThrow('rede');
  });

  it('registra e lê a última carga', async () => {
    ddb.on(PutCommand).resolves({});
    ddb.on(GetCommand).resolves({ Item: { dado: '2027-01-01' } });
    await repo.registrarCarga('viator', '2027-01-01');
    expect(await repo.ultimaCarga('viator')).toBe('2027-01-01');
  });
});
