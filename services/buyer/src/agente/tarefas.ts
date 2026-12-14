import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type { Resposta } from './tarefa.js';

export type EstadoDaTarefa = 'em_andamento' | 'concluida';

/**
 * Uma tarefa (cada pedido da pessoa, RF-29). A api cria; o agente conclui com a resposta. Não
 * guarda a mensagem nem a posição da pessoa (RNF-06): elas vão só no evento para o agente.
 */
export interface Tarefa {
  id: string;
  /** O `sub` do Cognito de quem pediu: só essa pessoa lê a tarefa. */
  dono: string;
  estado: EstadoDaTarefa;
  criadaEm: string;
  concluidaEm?: string;
  resposta?: Resposta;
}

export interface RepositorioDeTarefas {
  /** Cria a tarefa em andamento. Falha se o id já existe. */
  criar(tarefa: Pick<Tarefa, 'id' | 'dono' | 'criadaEm'>, expiraEm: Date): Promise<void>;
  ler(tarefaId: string): Promise<Tarefa | undefined>;
  /** Grava a resposta do agente. Só numa tarefa que a api criou. */
  concluir(tarefaId: string, resposta: Resposta, agora: Date): Promise<void>;
}

/** Quanto tempo uma tarefa fica na tabela antes de o TTL do DynamoDB apagar. */
export const VALIDADE_DA_TAREFA_DIAS = 7;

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

  async criar(tarefa: Pick<Tarefa, 'id' | 'dono' | 'criadaEm'>, expiraEm: Date): Promise<void> {
    await this.documentos.send(
      new PutCommand({
        TableName: this.tabela,
        Item: {
          ...chaveDaTarefa(tarefa.id),
          id: tarefa.id,
          dono: tarefa.dono,
          estado: 'em_andamento',
          criadaEm: tarefa.criadaEm,
          expiraEm: Math.floor(expiraEm.getTime() / 1000),
        },
        ConditionExpression: 'attribute_not_exists(pk)',
      }),
    );
  }

  async ler(tarefaId: string): Promise<Tarefa | undefined> {
    const { Item } = await this.documentos.send(
      new GetCommand({
        TableName: this.tabela,
        Key: chaveDaTarefa(tarefaId),
        ConsistentRead: true,
      }),
    );
    if (!Item) return undefined;
    const item = Item as Tarefa;
    return {
      id: item.id,
      dono: item.dono,
      estado: item.estado,
      criadaEm: item.criadaEm,
      ...(item.concluidaEm !== undefined && { concluidaEm: item.concluidaEm }),
      ...(item.resposta !== undefined && { resposta: item.resposta }),
    };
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

/** Para testes e para o servidor local: as mesmas regras, na memória. */
export class TarefasEmMemoria implements RepositorioDeTarefas {
  readonly tarefas = new Map<string, Tarefa>();

  criar(tarefa: Pick<Tarefa, 'id' | 'dono' | 'criadaEm'>): Promise<void> {
    if (this.tarefas.has(tarefa.id)) {
      return Promise.reject(new Error(`A tarefa ${tarefa.id} já existe.`));
    }
    this.tarefas.set(tarefa.id, { ...tarefa, estado: 'em_andamento' });
    return Promise.resolve();
  }

  ler(tarefaId: string): Promise<Tarefa | undefined> {
    const tarefa = this.tarefas.get(tarefaId);
    return Promise.resolve(tarefa && structuredClone(tarefa));
  }

  concluir(tarefaId: string, resposta: Resposta, agora: Date): Promise<void> {
    const tarefa = this.tarefas.get(tarefaId);
    if (!tarefa) return Promise.reject(new Error(`A tarefa ${tarefaId} não existe.`));
    this.tarefas.set(tarefaId, {
      ...tarefa,
      estado: 'concluida',
      resposta,
      concluidaEm: agora.toISOString(),
    });
    return Promise.resolve();
  }
}
