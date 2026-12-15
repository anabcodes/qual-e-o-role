import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type { Passo } from './progresso.js';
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
  /** A conversa da tarefa (M8): o agente grava a resposta nela ao terminar. */
  conversaId?: string;
  estado: EstadoDaTarefa;
  criadaEm: string;
  concluidaEm?: string;
  resposta?: Resposta;
  /** O que o agente está fazendo, enquanto a tarefa roda (M17). */
  passos?: Passo[];
  /** A votação criada a partir desta resposta (M13): pedir de novo devolve o mesmo link. */
  votacao?: VotacaoDaTarefa;
}

export interface VotacaoDaTarefa {
  id: string;
  terminaEm: string;
}

export type NovaTarefa = Pick<Tarefa, 'id' | 'dono' | 'criadaEm' | 'conversaId'>;

export interface RepositorioDeTarefas {
  /** Cria a tarefa em andamento. Falha se o id já existe. */
  criar(tarefa: NovaTarefa, expiraEm: Date): Promise<void>;
  ler(tarefaId: string): Promise<Tarefa | undefined>;
  /** Grava a resposta do agente. Só numa tarefa que a api criou. Devolve a tarefa concluída. */
  concluir(tarefaId: string, resposta: Resposta, agora: Date): Promise<Tarefa>;
  /** Guarda na tarefa a votação criada a partir dela (M13). */
  marcarVotacao(tarefaId: string, votacao: VotacaoDaTarefa): Promise<void>;
  /** Troca os passos de uma tarefa em andamento (M17). Numa tarefa concluída, não faz nada. */
  registrarPassos(tarefaId: string, passos: Passo[]): Promise<void>;
}

/** Quanto tempo uma tarefa fica na tabela antes de o TTL do DynamoDB apagar. */
export const VALIDADE_DA_TAREFA_DIAS = 7;

export const chaveDaTarefa = (tarefaId: string) => ({ pk: `tarefa#${tarefaId}`, sk: 'tarefa' });

function paraTarefa(item: Record<string, unknown>): Tarefa {
  const tarefa = item as unknown as Tarefa;
  return {
    id: tarefa.id,
    dono: tarefa.dono,
    ...(tarefa.conversaId !== undefined && { conversaId: tarefa.conversaId }),
    estado: tarefa.estado,
    criadaEm: tarefa.criadaEm,
    ...(tarefa.concluidaEm !== undefined && { concluidaEm: tarefa.concluidaEm }),
    ...(tarefa.resposta !== undefined && { resposta: tarefa.resposta }),
    ...(tarefa.passos !== undefined && {
      passos: tarefa.passos.map((p) => ({ texto: p.texto, estado: p.estado })),
    }),
    ...(tarefa.votacao !== undefined && {
      votacao: { id: tarefa.votacao.id, terminaEm: tarefa.votacao.terminaEm },
    }),
  };
}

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

  async criar(tarefa: NovaTarefa, expiraEm: Date): Promise<void> {
    await this.documentos.send(
      new PutCommand({
        TableName: this.tabela,
        Item: {
          ...chaveDaTarefa(tarefa.id),
          id: tarefa.id,
          dono: tarefa.dono,
          ...(tarefa.conversaId !== undefined && { conversaId: tarefa.conversaId }),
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
    return Item ? paraTarefa(Item) : undefined;
  }

  async concluir(tarefaId: string, resposta: Resposta, agora: Date): Promise<Tarefa> {
    try {
      const { Attributes } = await this.documentos.send(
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
          ReturnValues: 'ALL_NEW',
        }),
      );
      if (!Attributes) throw new Error(`A tarefa ${tarefaId} não voltou do DynamoDB.`);
      return paraTarefa(Attributes);
    } catch (erro) {
      if (erro instanceof ConditionalCheckFailedException) {
        throw new Error(`A tarefa ${tarefaId} não existe.`, { cause: erro });
      }
      throw erro;
    }
  }

  async marcarVotacao(tarefaId: string, votacao: VotacaoDaTarefa): Promise<void> {
    await this.documentos.send(
      new UpdateCommand({
        TableName: this.tabela,
        Key: chaveDaTarefa(tarefaId),
        UpdateExpression: 'SET votacao = :votacao',
        ConditionExpression: 'attribute_exists(pk)',
        ExpressionAttributeValues: { ':votacao': votacao },
      }),
    );
  }

  async registrarPassos(tarefaId: string, passos: Passo[]): Promise<void> {
    try {
      await this.documentos.send(
        new UpdateCommand({
          TableName: this.tabela,
          Key: chaveDaTarefa(tarefaId),
          UpdateExpression: 'SET passos = :passos',
          // Depois da resposta, os passos não mudam mais: a gravação atrasada é ignorada.
          ConditionExpression: 'estado = :andamento',
          ExpressionAttributeValues: { ':passos': passos, ':andamento': 'em_andamento' },
        }),
      );
    } catch (erro) {
      if (erro instanceof ConditionalCheckFailedException) return;
      throw erro;
    }
  }
}

/** Para testes e para o servidor local: as mesmas regras, na memória. */
export class TarefasEmMemoria implements RepositorioDeTarefas {
  readonly tarefas = new Map<string, Tarefa>();

  criar(tarefa: NovaTarefa): Promise<void> {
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

  concluir(tarefaId: string, resposta: Resposta, agora: Date): Promise<Tarefa> {
    const tarefa = this.tarefas.get(tarefaId);
    if (!tarefa) return Promise.reject(new Error(`A tarefa ${tarefaId} não existe.`));
    const concluida: Tarefa = {
      ...tarefa,
      estado: 'concluida',
      resposta,
      concluidaEm: agora.toISOString(),
    };
    this.tarefas.set(tarefaId, concluida);
    return Promise.resolve(structuredClone(concluida));
  }

  marcarVotacao(tarefaId: string, votacao: VotacaoDaTarefa): Promise<void> {
    const tarefa = this.tarefas.get(tarefaId);
    if (!tarefa) return Promise.reject(new Error(`A tarefa ${tarefaId} não existe.`));
    this.tarefas.set(tarefaId, { ...tarefa, votacao: { ...votacao } });
    return Promise.resolve();
  }

  registrarPassos(tarefaId: string, passos: Passo[]): Promise<void> {
    const tarefa = this.tarefas.get(tarefaId);
    if (tarefa?.estado === 'em_andamento') {
      this.tarefas.set(tarefaId, { ...tarefa, passos: structuredClone(passos) });
    }
    return Promise.resolve();
  }
}
