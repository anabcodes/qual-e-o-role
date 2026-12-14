import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { Resposta } from './tarefa.js';

/**
 * Onde a Lambda do agente grava o resultado. A api (P9) cria o item da tarefa antes de chamar
 * o agente (`pk = tarefa#<id>`, `sk = tarefa`, com o dono e o `expiraEm`) e lê este resultado
 * no `GET /tarefas/{id}`. A posição da pessoa nunca é gravada (RNF-06).
 */
export interface RepositorioDeTarefas {
  concluir(tarefaId: string, resposta: Resposta, agora: Date): Promise<void>;
}

export const chaveDaTarefa = (tarefaId: string) => ({ pk: `tarefa#${tarefaId}`, sk: 'tarefa' });

export class TarefasDynamo implements RepositorioDeTarefas {
  private readonly documentos: DynamoDBDocumentClient;

  constructor(
    private readonly tabela: string,
    cliente = new DynamoDBClient({}),
  ) {
    this.documentos = DynamoDBDocumentClient.from(cliente, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async concluir(tarefaId: string, resposta: Resposta, agora: Date): Promise<void> {
    try {
      await this.documentos.send(
        new UpdateCommand({
          TableName: this.tabela,
          Key: chaveDaTarefa(tarefaId),
          UpdateExpression: 'SET estado = :estado, resposta = :resposta, concluidaEm = :em',
          // Só a api cria tarefas: um evento com um id que ela não criou não grava nada.
          ConditionExpression: 'attribute_exists(pk)',
          ExpressionAttributeValues: {
            ':estado': 'concluida',
            ':resposta': resposta,
            ':em': agora.toISOString(),
          },
        }),
      );
    } catch (erro) {
      if (erro instanceof ConditionalCheckFailedException) {
        throw new Error(`A tarefa ${tarefaId} não existe.`, { cause: erro });
      }
      throw erro;
    }
  }
}

/** Para testes e para o servidor local: guarda as respostas na memória. */
export class TarefasEmMemoria implements RepositorioDeTarefas {
  readonly respostas = new Map<string, Resposta>();

  concluir(tarefaId: string, resposta: Resposta): Promise<void> {
    this.respostas.set(tarefaId, resposta);
    return Promise.resolve();
  }
}
