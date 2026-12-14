import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { BedrockModel } from '@strands-agents/sdk/models/bedrock';
import type { PedidoDeCompra, ResultadoDaCompra } from '../carteira/compra.js';
import { OrcamentoDynamo } from '../carteira/orcamento.js';
import { lerCidade, nomeDoArquivo } from '../lugares/arquivo.js';
import { type Cidade, CIDADES } from '../lugares/cidade.js';
import { type ConfigAgente, lerConfigAgente } from './config.js';
import { type DependenciasDoAgente, executarTarefa, type PedidoDaTarefa } from './tarefa.js';
import { ESQUEMA_DO_EVENTO } from './pedido.js';
import { type RepositorioDeTarefas, TarefasDynamo } from './tarefas.js';

export function lerEvento(evento: unknown): PedidoDaTarefa | undefined {
  const lido = ESQUEMA_DO_EVENTO.safeParse(evento);
  if (!lido.success) return undefined;
  const { tarefaId, mensagem, posicao, historico, compradas } = lido.data;
  return {
    tarefaId,
    mensagem,
    ...(posicao && { posicao }),
    ...(historico && { historico }),
    ...(compradas && compradas.length > 0 && { compradas }),
  };
}

const TIMEOUT_DO_CATALOGO_MS = 5_000;

/** Lê os arquivos das cidades cobertas do bucket, uma vez por instância. */
export function cidadesDoBucket(s3: S3Client, bucket: string): () => Promise<readonly Cidade[]> {
  let cidades: Promise<readonly Cidade[]> | undefined;
  return () => {
    cidades ??= Promise.all(
      CIDADES.map(async ({ id }) => {
        const objeto = await s3.send(
          new GetObjectCommand({ Bucket: bucket, Key: nomeDoArquivo(id) }),
        );
        if (!objeto.Body) throw new Error(`Arquivo da cidade ${id} vazio.`);
        return lerCidade(await objeto.Body.transformToByteArray());
      }),
    ).catch((erro: unknown) => {
      cidades = undefined;
      throw erro;
    });
    return cidades;
  };
}

/** Chama a Lambda de pagamento só com `{ tarefaId, url }` (RF-30). */
export function pagarPelaLambda(
  lambda: LambdaClient,
  funcao: string,
): (pedido: PedidoDeCompra) => Promise<ResultadoDaCompra> {
  return async ({ tarefaId, url }) => {
    const resposta = await lambda.send(
      new InvokeCommand({
        FunctionName: funcao,
        Payload: new TextEncoder().encode(JSON.stringify({ tarefaId, url })),
      }),
    );
    if (resposta.FunctionError !== undefined || !resposta.Payload) {
      return { estado: 'falhou', motivo: 'A Lambda de pagamento falhou.' };
    }
    return JSON.parse(new TextDecoder().decode(resposta.Payload)) as ResultadoDaCompra;
  };
}

/** O catálogo grátis do seller, guardado por 5 minutos (o mesmo `max-age` do seller). */
export function catalogoDoSeller(
  sellerUrl: string,
  buscar: typeof fetch = globalThis.fetch,
  agora: () => number = Date.now,
): () => Promise<unknown> {
  let guardado: { valor: unknown; ate: number } | undefined;
  return async () => {
    if (guardado && guardado.ate > agora()) return guardado.valor;
    const resposta = await buscar(new URL('/catalogo', sellerUrl), {
      signal: AbortSignal.timeout(TIMEOUT_DO_CATALOGO_MS),
    });
    if (!resposta.ok) throw new Error(`Catálogo respondeu ${String(resposta.status)}.`);
    const valor: unknown = await resposta.json();
    guardado = { valor, ate: agora() + 5 * 60_000 };
    return valor;
  };
}

export function dependenciasDaAws(config: ConfigAgente): {
  agente: DependenciasDoAgente;
  tarefas: RepositorioDeTarefas;
} {
  const orcamento = new OrcamentoDynamo(config.tabelaOrcamento);
  return {
    agente: {
      modelo: new BedrockModel({
        region: 'us-east-1',
        modelId: config.modeloId,
        maxTokens: 1024,
        temperature: 0.2,
        // Cache do prompt no Bedrock: as definições das ferramentas, o prompt de sistema e a
        // conversa até a última mensagem são relidos a 10% do preço nas chamadas seguintes da
        // mesma tarefa (revisão de desempenho do M1.1).
        cacheConfig: { strategy: 'auto' },
        guardrailConfig: {
          guardrailIdentifier: config.guardrailId,
          guardrailVersion: config.guardrailVersao,
          trace: 'disabled',
          // O Guardrail avalia só a mensagem nova da pessoa, não a conversa inteira e os
          // resultados das ferramentas a cada chamada: é cobrado por texto avaliado, e as falas
          // anteriores já foram avaliadas quando eram a nova.
          guardLatestUserMessage: true,
        },
      }),
      cidades: cidadesDoBucket(new S3Client({}), config.bucketCidades),
      pagar: pagarPelaLambda(new LambdaClient({}), config.funcaoPagamento),
      catalogo: catalogoDoSeller(config.sellerUrl),
      saldo: (tarefaId) => orcamento.saldo(tarefaId),
      extrato: (tarefaId) => orcamento.extrato(tarefaId),
      sellerUrl: config.sellerUrl,
      agora: () => new Date(),
      registrarUso: (uso) => {
        console.info(JSON.stringify({ evento: 'uso_do_modelo', ...uso }));
      },
    },
    tarefas: new TarefasDynamo(config.tabelaTarefas),
  };
}

let instancia: ReturnType<typeof dependenciasDaAws> | undefined;

/** Lambda do agente: executa a tarefa e grava a resposta. Chamada de forma assíncrona pela api. */
export async function agente(evento: unknown): Promise<void> {
  const pedido = lerEvento(evento);
  if (!pedido) throw new Error('Evento do agente inválido.');
  instancia ??= dependenciasDaAws(lerConfigAgente(process.env));
  const resposta = await executarTarefa(pedido, instancia.agente);
  await instancia.tarefas.concluir(pedido.tarefaId, resposta, instancia.agente.agora());
}
