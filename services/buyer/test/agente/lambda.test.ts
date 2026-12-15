import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { DynamoDBDocumentClient, GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lerConfigAgente } from '../../src/agente/config.js';
import {
  agente,
  catalogoDoSeller,
  cidadesDoBucket,
  concluirTarefa,
  dependenciasDaAws,
  lerEvento,
  pagarPelaLambda,
} from '../../src/agente/lambda.js';
import type { Resposta } from '../../src/agente/tarefa.js';
import { TarefasDynamo, TarefasEmMemoria } from '../../src/agente/tarefas.js';
import { ConversasDynamo, ConversasEmMemoria } from '../../src/conversas/conversas.js';

const AMBIENTE = {
  TABELA_TAREFAS: 'tarefas',
  TABELA_ORCAMENTO: 'orcamento',
  TABELA_CONVERSAS: 'conversas',
  BUCKET_CIDADES: 'cidades',
  FUNCAO_PAGAMENTO: 'pagamento',
  MODELO_ID: 'us.anthropic.claude-haiku-4-5-20251001-v1:0',
  GUARDRAIL_ID: 'abc123',
  GUARDRAIL_VERSAO: '1',
  SELLER_URL: 'https://seller.example',
};

const RESPOSTA: Resposta = {
  texto: 'Oi',
  foraDoEscopo: false,
  lugares: [],
  padroes: [],
  avisos: [],
  compras: [],
  bloqueios: [],
  total: { gasto: '0', reservado: '0', teto: '0.05' },
  creditos: [],
};

describe('configuração do agente', () => {
  it('lê todas as variáveis e exige HTTPS no seller e Guardrail publicado', () => {
    expect(lerConfigAgente(AMBIENTE)).toMatchObject({
      tabelaTarefas: 'tarefas',
      sellerUrl: 'https://seller.example',
      guardrailVersao: '1',
    });
    expect(lerConfigAgente({ ...AMBIENTE, SELLER_URL: 'http://localhost:4021' }).sellerUrl).toBe(
      'http://localhost:4021',
    );
    expect(() => lerConfigAgente({ ...AMBIENTE, MODELO_ID: ' ' })).toThrow('MODELO_ID');
    expect(() => lerConfigAgente({ ...AMBIENTE, SELLER_URL: 'http://seller.example' })).toThrow(
      'HTTPS',
    );
    expect(() => lerConfigAgente({ ...AMBIENTE, GUARDRAIL_VERSAO: 'DRAFT' })).toThrow('DRAFT');
  });

  it('monta as dependências da AWS sem chamar a AWS', () => {
    const {
      agente: dependencias,
      tarefas,
      conversas,
    } = dependenciasDaAws(lerConfigAgente(AMBIENTE));
    expect(dependencias.modelo.getConfig()).toMatchObject({ modelId: AMBIENTE.MODELO_ID });
    expect(dependencias.sellerUrl).toBe(AMBIENTE.SELLER_URL);
    expect(dependencias.agora()).toBeInstanceOf(Date);
    expect(tarefas).toBeInstanceOf(TarefasDynamo);
    expect(conversas).toBeInstanceOf(ConversasDynamo);
  });
});

describe('a resposta vai para a conversa (M8)', () => {
  const EM = new Date('2026-12-14T20:01:00Z');
  const CONVERSA = {
    id: 'conversa-1',
    titulo: 'Pôr do sol',
    criadaEm: '2026-12-14T20:00:00.000Z',
    atualizadaEm: '2026-12-14T20:00:00.000Z',
  };
  const COM_CLIMA: Resposta = {
    ...RESPOSTA,
    climaDaRegiao: {
      encontrado: true,
      dados: { posicao: { lat: -20.46, lon: -54.56 }, horas: [] },
    },
    compradas: [],
  };

  async function montar(conversaId?: string) {
    const tarefas = new TarefasEmMemoria();
    const conversas = new ConversasEmMemoria();
    await conversas.criar('sub-ana', CONVERSA);
    await tarefas.criar({
      id: 'tarefa-123',
      dono: 'sub-ana',
      criadaEm: '2026-12-14T20:00:00.000Z',
      ...(conversaId !== undefined && { conversaId }),
    });
    return { tarefas, conversas };
  }

  it('grava a fala do agente na conversa da tarefa, sem compradas e sem a posição', async () => {
    const repositorios = await montar('conversa-1');
    await concluirTarefa('tarefa-123', COM_CLIMA, EM, repositorios);

    const lida = await repositorios.conversas.ler('sub-ana', 'conversa-1');
    expect(lida?.conversa.atualizadaEm).toBe(EM.toISOString());
    expect(lida?.falas).toEqual([
      {
        papel: 'agente',
        tarefaId: 'tarefa-123',
        em: EM.toISOString(),
        resposta: { ...RESPOSTA, climaDaRegiao: { encontrado: true, dados: { horas: [] } } },
      },
    ]);
    expect((await repositorios.tarefas.ler('tarefa-123'))?.resposta).toEqual(COM_CLIMA);
  });

  it('uma tarefa sem conversa só é concluída', async () => {
    const repositorios = await montar();
    await concluirTarefa('tarefa-123', RESPOSTA, EM, repositorios);
    expect((await repositorios.conversas.ler('sub-ana', 'conversa-1'))?.falas).toEqual([]);
    expect((await repositorios.tarefas.ler('tarefa-123'))?.estado).toBe('concluida');
  });

  it('se a conversa falha, a tarefa continua concluída', async () => {
    const repositorios = await montar('conversa-1');
    vi.spyOn(repositorios.conversas, 'acrescentar').mockRejectedValue(new Error('throttled'));
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(concluirTarefa('tarefa-123', RESPOSTA, EM, repositorios)).resolves.toBeUndefined();
    expect((await repositorios.tarefas.ler('tarefa-123'))?.estado).toBe('concluida');
    expect(erro).toHaveBeenCalledWith(expect.stringContaining('conversa_nao_gravada'));
    erro.mockRestore();
  });
});

describe('evento do agente', () => {
  it('aceita só tarefa, mensagem, posição e histórico', () => {
    expect(
      lerEvento({
        tarefaId: 'tarefa-123',
        mensagem: ' Um bar ',
        posicao: { lat: -20.46, lon: -54.56 },
        historico: [{ papel: 'pessoa', texto: 'oi' }],
      }),
    ).toEqual({
      tarefaId: 'tarefa-123',
      mensagem: 'Um bar',
      posicao: { lat: -20.46, lon: -54.56 },
      historico: [{ papel: 'pessoa', texto: 'oi' }],
    });
    expect(lerEvento({ tarefaId: 'tarefa-123', mensagem: 'oi' })).toEqual({
      tarefaId: 'tarefa-123',
      mensagem: 'oi',
    });
    for (const invalido of [
      null,
      { tarefaId: 'x', mensagem: 'oi' },
      { tarefaId: 'tarefa-123', mensagem: '' },
      { tarefaId: 'tarefa-123', mensagem: 'oi', teto: 1 },
      { tarefaId: 'tarefa-123', mensagem: 'oi', posicao: { lat: 100, lon: 0 } },
      { tarefaId: 'tarefa-123', mensagem: 'oi', historico: [{ papel: 'sistema', texto: 'x' }] },
      // Os ids de pedidos anteriores ficam na api: o agente recebe só os dados já lidos.
      { tarefaId: 'tarefa-123', mensagem: 'oi', anteriores: ['tarefa-001'] },
      { tarefaId: 'tarefa-123', mensagem: 'oi', compradas: [{ oferta: 'outra', url: 'x' }] },
    ]) {
      expect(lerEvento(invalido)).toBeUndefined();
    }
  });

  it('aceita os dados comprados em pedidos anteriores (M1.1)', () => {
    const comprada = {
      oferta: 'clima',
      url: 'https://seller.example/clima-e-ceu?lat=-20.46&lon=-54.56',
      dados: { encontrado: true },
      consultadoEm: '2026-12-14T12:00:00.000Z',
    };
    expect(lerEvento({ tarefaId: 'tarefa-123', mensagem: 'oi', compradas: [comprada] })).toEqual({
      tarefaId: 'tarefa-123',
      mensagem: 'oi',
      compradas: [comprada],
    });
    expect(lerEvento({ tarefaId: 'tarefa-123', mensagem: 'oi', compradas: [] })).toEqual({
      tarefaId: 'tarefa-123',
      mensagem: 'oi',
    });
  });

  it('o handler recusa evento inválido e exige a configuração', async () => {
    await expect(agente({ mensagem: 'oi' })).rejects.toThrow('inválido');
    await expect(agente({ tarefaId: 'tarefa-123', mensagem: 'oi' })).rejects.toThrow(
      'não configurada',
    );
  });
});

describe('integrações da Lambda do agente', () => {
  const s3 = mockClient(S3Client);
  const lambda = mockClient(LambdaClient);
  const dynamo = mockClient(DynamoDBDocumentClient);
  afterEach(() => {
    s3.reset();
    lambda.reset();
    dynamo.reset();
  });

  it('lê o arquivo da cidade do bucket uma vez e tenta de novo depois de uma falha', async () => {
    const arquivo = readFileSync(
      new URL('../fixtures/campo-grande-ms-recorte.json.gz', import.meta.url),
    );
    s3.on(GetObjectCommand)
      .rejectsOnce(new Error('sem rede'))
      .resolves({
        Body: { transformToByteArray: () => Promise.resolve(new Uint8Array(arquivo)) } as never,
      });
    const cidades = cidadesDoBucket(new S3Client({}), 'cidades');

    await expect(cidades()).rejects.toThrow('sem rede');
    const [cidade] = await cidades();
    expect(cidade?.id).toBe('campo-grande-ms');
    await cidades();
    expect(s3.commandCalls(GetObjectCommand)).toHaveLength(2);
    expect(s3.commandCalls(GetObjectCommand)[1]?.args[0].input).toEqual({
      Bucket: 'cidades',
      Key: 'campo-grande-ms.json.gz',
    });
  });

  it('recusa um arquivo de cidade vazio', async () => {
    s3.on(GetObjectCommand).resolves({});
    await expect(cidadesDoBucket(new S3Client({}), 'cidades')()).rejects.toThrow('vazio');
  });

  it('chama a Lambda de pagamento só com tarefaId e url', async () => {
    const comprado = { estado: 'comprado', valor: '0.01' };
    lambda
      .on(InvokeCommand)
      .resolvesOnce({ Payload: new TextEncoder().encode(JSON.stringify(comprado)) as never })
      .resolvesOnce({ FunctionError: 'Unhandled' });
    const pagar = pagarPelaLambda(new LambdaClient({}), 'pagamento');

    await expect(pagar({ tarefaId: 'tarefa-123', url: 'https://s/lugar/ficha' })).resolves.toEqual(
      comprado,
    );
    await expect(pagar({ tarefaId: 'tarefa-123', url: 'https://s/lugar/ficha' })).resolves.toEqual({
      estado: 'falhou',
      motivo: 'A Lambda de pagamento falhou.',
    });
    const entrada = lambda.commandCalls(InvokeCommand)[0]?.args[0].input;
    expect(entrada?.FunctionName).toBe('pagamento');
    expect(JSON.parse(new TextDecoder().decode(entrada?.Payload as Uint8Array))).toEqual({
      tarefaId: 'tarefa-123',
      url: 'https://s/lugar/ficha',
    });
  });

  it('guarda o catálogo por 5 minutos e falha com status de erro', async () => {
    let agora = 0;
    const buscar = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ ofertas: [1] }))
      .mockResolvedValueOnce(new Response('', { status: 500 }));
    const catalogo = catalogoDoSeller('https://seller.example', buscar, () => agora);

    await expect(catalogo()).resolves.toEqual({ ofertas: [1] });
    await expect(catalogo()).resolves.toEqual({ ofertas: [1] });
    expect(buscar).toHaveBeenCalledTimes(1);
    expect((buscar.mock.calls[0]?.[0] as URL).href).toBe('https://seller.example/catalogo');
    agora = 5 * 60_000 + 1;
    await expect(catalogo()).rejects.toThrow('500');
  });

  it('grava a resposta só numa tarefa que a api criou, sem a posição', async () => {
    dynamo
      .on(UpdateCommand)
      .resolvesOnce({
        Attributes: {
          pk: 'tarefa#tarefa-123',
          sk: 'tarefa',
          id: 'tarefa-123',
          dono: 'sub-ana',
          conversaId: 'conversa-1',
          estado: 'concluida',
          criadaEm: '2026-12-13T21:59:00.000Z',
          concluidaEm: '2026-12-13T22:00:00.000Z',
          resposta: RESPOSTA,
          expiraEm: 1,
        },
      })
      .resolvesOnce({})
      .rejectsOnce(new ConditionalCheckFailedException({ message: 'x', $metadata: {} }))
      .rejectsOnce(new Error('throttled'));
    const tarefas = new TarefasDynamo('tarefas', new DynamoDBClient({}));
    const em = new Date('2026-12-13T22:00:00Z');

    await expect(tarefas.concluir('tarefa-123', RESPOSTA, em)).resolves.toEqual({
      id: 'tarefa-123',
      dono: 'sub-ana',
      conversaId: 'conversa-1',
      estado: 'concluida',
      criadaEm: '2026-12-13T21:59:00.000Z',
      concluidaEm: '2026-12-13T22:00:00.000Z',
      resposta: RESPOSTA,
    });
    expect(dynamo.commandCalls(UpdateCommand)[0]?.args[0].input).toMatchObject({
      TableName: 'tarefas',
      Key: { pk: 'tarefa#tarefa-123', sk: 'tarefa' },
      ConditionExpression: 'attribute_exists(pk)',
      ExpressionAttributeValues: { ':estado': 'concluida', ':resposta': RESPOSTA },
      ReturnValues: 'ALL_NEW',
    });
    await expect(tarefas.concluir('tarefa-123', RESPOSTA, em)).rejects.toThrow('não voltou');
    await expect(tarefas.concluir('tarefa-404', RESPOSTA, em)).rejects.toThrow('não existe');
    await expect(tarefas.concluir('tarefa-123', RESPOSTA, em)).rejects.toThrow('throttled');
  });

  it('guarda na tarefa a votação criada e a devolve ao ler (M13)', async () => {
    dynamo.on(UpdateCommand).resolves({});
    dynamo.on(GetCommand).resolves({
      Item: {
        pk: 'tarefa#tarefa-123',
        sk: 'tarefa',
        id: 'tarefa-123',
        dono: 'sub-ana',
        estado: 'concluida',
        criadaEm: '2026-12-13T21:59:00.000Z',
        votacao: { id: 'votacao-1', terminaEm: '2026-12-14T22:00:00.000Z' },
      },
    });
    const tarefas = new TarefasDynamo('tarefas', new DynamoDBClient({}));
    const votacao = { id: 'votacao-1', terminaEm: '2026-12-14T22:00:00.000Z' };
    await tarefas.marcarVotacao('tarefa-123', votacao);
    expect(dynamo.commandCalls(UpdateCommand)[0]?.args[0].input).toMatchObject({
      Key: { pk: 'tarefa#tarefa-123', sk: 'tarefa' },
      UpdateExpression: 'SET votacao = :votacao',
      ConditionExpression: 'attribute_exists(pk)',
      ExpressionAttributeValues: { ':votacao': votacao },
    });
    expect((await tarefas.ler('tarefa-123'))?.votacao).toEqual(votacao);
    const memoria = new TarefasEmMemoria();
    await expect(memoria.marcarVotacao('nao-existe', votacao)).rejects.toThrow('não existe');
  });

  it('grava os passos só numa tarefa em andamento e os devolve ao ler (M17)', async () => {
    const passos = [{ texto: 'Procurei lugares perto', estado: 'feito' as const }];
    dynamo
      .on(UpdateCommand)
      .resolvesOnce({})
      .rejectsOnce(new ConditionalCheckFailedException({ message: 'x', $metadata: {} }))
      .rejectsOnce(new Error('throttled'));
    dynamo.on(GetCommand).resolves({
      Item: {
        pk: 'tarefa#tarefa-123',
        sk: 'tarefa',
        id: 'tarefa-123',
        dono: 'sub-ana',
        estado: 'em_andamento',
        criadaEm: '2026-12-13T21:59:00.000Z',
        passos: [{ ...passos[0], extra: 'fica de fora' }],
      },
    });
    const tarefas = new TarefasDynamo('tarefas', new DynamoDBClient({}));
    await tarefas.registrarPassos('tarefa-123', passos);
    expect(dynamo.commandCalls(UpdateCommand)[0]?.args[0].input).toMatchObject({
      Key: { pk: 'tarefa#tarefa-123', sk: 'tarefa' },
      UpdateExpression: 'SET passos = :passos',
      ConditionExpression: 'estado = :andamento',
      ExpressionAttributeValues: { ':passos': passos, ':andamento': 'em_andamento' },
    });
    // A tarefa já concluída: a gravação atrasada é ignorada, sem erro.
    await tarefas.registrarPassos('tarefa-123', passos);
    await expect(tarefas.registrarPassos('tarefa-123', passos)).rejects.toThrow('throttled');
    expect((await tarefas.ler('tarefa-123'))?.passos).toEqual(passos);

    const memoria = new TarefasEmMemoria();
    await memoria.criar({ id: 't1', dono: 'sub-ana', criadaEm: '2026-12-13T21:59:00.000Z' });
    await memoria.registrarPassos('t1', passos);
    expect((await memoria.ler('t1'))?.passos).toEqual(passos);
    await memoria.concluir('t1', RESPOSTA, new Date());
    await memoria.registrarPassos('t1', []);
    expect((await memoria.ler('t1'))?.passos).toEqual(passos);
    await memoria.registrarPassos('nao-existe', passos);
  });
});
