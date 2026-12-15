import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { afterEach, describe, expect, it } from 'vitest';
import { escapar, paginaDaVotacao, tempoRestante } from '../../src/votacoes/pagina.js';
import {
  linkDoMaps,
  placarDe,
  type Votacao,
  VotacoesDynamo,
  VotacoesEmMemoria,
} from '../../src/votacoes/votacoes.js';

const dynamo = mockClient(DynamoDBDocumentClient);
afterEach(() => {
  dynamo.reset();
});

const VOTACAO: Votacao = {
  id: 'votacao-0001',
  dono: 'sub-ana',
  criadaEm: '2026-12-14T20:00:00.000Z',
  terminaEm: '2026-12-15T20:00:00.000Z',
  opcoes: [
    { nome: 'Parque', tipo: 'Parque', endereco: 'Rua A, 1', mapa: 'https://maps/a' },
    { nome: 'Orla', tipo: 'Praça', mapa: 'https://maps/b' },
  ],
  creditos: ['Lugares: Overture Maps Foundation'],
};
/** Um dia depois do fim, em segundos. */
const EXPIRA = Date.parse('2026-12-16T20:00:00.000Z') / 1000;

const novo = (limites = { porDia: 2, votantes: 2 }) =>
  new VotacoesDynamo('votacoes', new DynamoDBClient({}), limites);

describe('VotacoesDynamo', () => {
  it('cria: soma o contador do dia com condição e grava a votação com o TTL', async () => {
    dynamo.on(UpdateCommand).resolves({}).on(PutCommand).resolves({});
    expect(await novo().criar(VOTACAO)).toBe('criada');

    const contador = dynamo.commandCalls(UpdateCommand)[0]?.args[0].input;
    expect(contador).toMatchObject({
      Key: { pk: 'criador#sub-ana', sk: 'dia#2026-12-14' },
      ConditionExpression: 'attribute_not_exists(criadas) OR criadas < :limite',
      ExpressionAttributeValues: { ':um': 1, ':limite': 2, ':expira': EXPIRA },
    });
    const item = dynamo.commandCalls(PutCommand)[0]?.args[0].input;
    expect(item).toMatchObject({
      Item: { pk: 'votacao#votacao-0001', sk: 'votacao', dono: 'sub-ana', expiraEm: EXPIRA },
      ConditionExpression: 'attribute_not_exists(pk)',
    });
  });

  it('no limite do dia, não grava a votação', async () => {
    dynamo
      .on(UpdateCommand)
      .rejects(new ConditionalCheckFailedException({ message: 'limite', $metadata: {} }));
    expect(await novo().criar(VOTACAO)).toBe('limite');
    expect(dynamo.commandCalls(PutCommand)).toHaveLength(0);
  });

  it('outros erros do contador sobem', async () => {
    dynamo.on(UpdateCommand).rejects(new Error('fora do ar'));
    await expect(novo().criar(VOTACAO)).rejects.toThrow('fora do ar');
  });

  it('lê a votação, ou nada', async () => {
    dynamo
      .on(GetCommand)
      .resolvesOnce({
        Item: { pk: 'votacao#votacao-0001', sk: 'votacao', ...VOTACAO, expiraEm: 1 },
      })
      .resolvesOnce({});
    expect(await novo().ler('votacao-0001')).toEqual(VOTACAO);
    expect(await novo().ler('votacao-0002')).toBeUndefined();
  });

  it('lê os votos em páginas', async () => {
    dynamo
      .on(QueryCommand)
      .resolvesOnce({ Items: [{ sk: 'voto#a', opcao: 0 }], LastEvaluatedKey: { pk: 'x' } })
      .resolvesOnce({ Items: [{ sk: 'voto#b', opcao: 1 }] });
    const votos = await novo().votos('votacao-0001');
    expect([...votos]).toEqual([
      ['a', 0],
      ['b', 1],
    ]);
    expect(dynamo.commandCalls(QueryCommand)[1]?.args[0].input.ExclusiveStartKey).toEqual({
      pk: 'x',
    });
  });

  it('vota e troca o voto; um aparelho novo além do limite não entra', async () => {
    dynamo.on(QueryCommand).resolves({
      Items: [
        { sk: 'voto#a', opcao: 0 },
        { sk: 'voto#b', opcao: 1 },
      ],
    });
    dynamo.on(PutCommand).resolves({});
    const repositorio = novo();

    expect(await repositorio.votar(VOTACAO, 'a', 1)).toBe('votado');
    expect(dynamo.commandCalls(PutCommand)[0]?.args[0].input.Item).toEqual({
      pk: 'votacao#votacao-0001',
      sk: 'voto#a',
      opcao: 1,
      expiraEm: EXPIRA,
    });
    expect(await repositorio.votar(VOTACAO, 'c', 0)).toBe('cheia');
    expect(dynamo.commandCalls(PutCommand)).toHaveLength(1);
  });
});

describe('VotacoesEmMemoria', () => {
  it('segue as mesmas regras', async () => {
    const repositorio = new VotacoesEmMemoria({ porDia: 1, votantes: 1 });
    expect(await repositorio.criar(VOTACAO)).toBe('criada');
    expect(await repositorio.criar({ ...VOTACAO, id: 'votacao-0002' })).toBe('limite');
    expect(await repositorio.ler('votacao-0001')).toEqual(VOTACAO);
    expect(await repositorio.ler('votacao-0002')).toBeUndefined();
    expect(await repositorio.votar(VOTACAO, 'a', 0)).toBe('votado');
    expect(await repositorio.votar(VOTACAO, 'b', 0)).toBe('cheia');
    expect(await repositorio.votar(VOTACAO, 'a', 1)).toBe('votado');
    expect([...(await repositorio.votos('votacao-0001'))]).toEqual([['a', 1]]);
  });
});

describe('placar, link e página', () => {
  it('conta os votos por opção e ignora opções que não existem', () => {
    const votos = new Map([
      ['a', 1],
      ['b', 1],
      ['c', 0],
      ['d', 7],
    ]);
    expect(placarDe(VOTACAO, votos)).toEqual([1, 2]);
  });

  it('o link do Maps leva nome, endereço e cidade', () => {
    expect(linkDoMaps('Parque', 'Rua A, 1', 'Campo Grande (MS)')).toBe(
      'https://www.google.com/maps/search/?api=1&query=Parque%2C+Rua+A%2C+1%2C+Campo+Grande+-+MS',
    );
    expect(linkDoMaps('Parque', undefined)).toBe(
      'https://www.google.com/maps/search/?api=1&query=Parque',
    );
  });

  it('escapa o texto e mostra o tempo no horário de Campo Grande', () => {
    expect(escapar(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
    const agora = new Date('2026-12-15T17:30:00.000Z');
    // 20h00 UTC é 16h00 em Campo Grande (UTC−4).
    expect(tempoRestante(VOTACAO.terminaEm, agora)).toBe('Termina em 2 h (às 16h00).');
  });

  it('com o placar, uma opção sem endereço e um aviso', () => {
    const html = paginaDaVotacao({
      votacao: VOTACAO,
      agora: new Date(VOTACAO.criadaEm),
      meuVoto: 1,
      placar: [2, 1],
      aviso: 'Algo <deu> errado',
    });
    expect(html).toContain('3 pessoas votaram');
    expect(html).toContain('2 votos');
    expect(html).toContain('1 voto<');
    expect(html).toContain('Mudar para esta');
    expect(html).toContain('Algo &lt;deu&gt; errado');
    // A barra de cada opção e quem está na frente.
    expect(html).toContain('aria-label="67% dos votos"><span class="l67">');
    expect(html).toContain('aria-label="33% dos votos"><span class="l33">');
    expect(html.match(/Na frente/g)).toHaveLength(1);
    expect(html).not.toContain('Voto na urna!');
    const empate = paginaDaVotacao({
      votacao: VOTACAO,
      agora: new Date(VOTACAO.criadaEm),
      meuVoto: 0,
      placar: [1, 1],
      acabouDeVotar: true,
    });
    expect(empate.match(/Empate/g)).toHaveLength(2);
    expect(empate).toContain('Voto na urna!');
    expect(html.match(/class="endereco"/g)).toHaveLength(1);
  });
});
