import { randomUUID } from 'node:crypto';
import { DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';

/** Teto padrão por tarefa (RF-29): 0,05 USDC de teste, em unidades (6 casas). */
export const TETO_PADRAO = 50_000;

/**
 * O saldo de uma tarefa (RF-31). Tudo em unidades de USDC. Vale sempre:
 * `disponivel = teto - gasto - reservado`.
 */
export interface Saldo {
  teto: number;
  disponivel: number;
  reservado: number;
  gasto: number;
}

export type EstadoDaCompra = 'reservada' | 'confirmada' | 'liberada';

export interface Compra {
  id: string;
  url: string;
  valor: number;
  estado: EstadoDaCompra;
  criadaEm: string;
  transacao?: string;
  motivo?: string;
}

export interface Bloqueio {
  url: string;
  motivo: string;
  valor?: number;
  em: string;
}

/** O que o código registra de uma tarefa: o agente lê, mas quem monta é o código (RF-27). */
export interface Extrato {
  saldo: Saldo;
  compras: Compra[];
  bloqueios: Bloqueio[];
}

export type ResultadoDaReserva = { ok: true } | { ok: false; saldo: Saldo };

/**
 * O orçamento das tarefas (RF-29 a RF-33): o teto é copiado da configuração quando a tarefa
 * abre e não muda depois; cada compra é reservada antes de assinar e depois confirmada ou
 * liberada. Nenhuma operação deixa o gasto mais as reservas passarem do teto.
 */
export interface Orcamento {
  /** O teto configurado para as próximas tarefas (o comando de linha de comando o muda). */
  tetoConfigurado(): Promise<number>;
  definirTeto(unidades: number): Promise<void>;
  /** Abre o orçamento da tarefa com o teto configurado agora. Abrir de novo não muda nada. */
  abrir(tarefaId: string, agora: Date): Promise<Saldo>;
  saldo(tarefaId: string): Promise<Saldo | undefined>;
  reservar(
    tarefaId: string,
    compra: Omit<Compra, 'estado' | 'transacao' | 'motivo'>,
  ): Promise<ResultadoDaReserva>;
  confirmar(tarefaId: string, compraId: string, transacao: string): Promise<void>;
  liberar(tarefaId: string, compraId: string, motivo: string): Promise<void>;
  bloquear(tarefaId: string, bloqueio: Bloqueio): Promise<void>;
  extrato(tarefaId: string): Promise<Extrato | undefined>;
}

export function validarTeto(unidades: number): void {
  if (!Number.isSafeInteger(unidades) || unidades < 0) {
    throw new Error('O teto deve ser um número inteiro de unidades, zero ou mais.');
  }
}

/** Orçamento na memória: o servidor local e os testes. Segue as mesmas regras do DynamoDB. */
export class OrcamentoEmMemoria implements Orcamento {
  private teto = TETO_PADRAO;
  private readonly tarefas = new Map<
    string,
    { saldo: Saldo; abertaEm: string; compras: Map<string, Compra>; bloqueios: Bloqueio[] }
  >();

  tetoConfigurado(): Promise<number> {
    return Promise.resolve(this.teto);
  }

  definirTeto(unidades: number): Promise<void> {
    validarTeto(unidades);
    this.teto = unidades;
    return Promise.resolve();
  }

  abrir(tarefaId: string, agora: Date = new Date()): Promise<Saldo> {
    let tarefa = this.tarefas.get(tarefaId);
    if (!tarefa) {
      tarefa = {
        saldo: { teto: this.teto, disponivel: this.teto, reservado: 0, gasto: 0 },
        abertaEm: agora.toISOString(),
        compras: new Map(),
        bloqueios: [],
      };
      this.tarefas.set(tarefaId, tarefa);
    }
    return Promise.resolve({ ...tarefa.saldo });
  }

  saldo(tarefaId: string): Promise<Saldo | undefined> {
    const tarefa = this.tarefas.get(tarefaId);
    return Promise.resolve(tarefa ? { ...tarefa.saldo } : undefined);
  }

  reservar(
    tarefaId: string,
    compra: Omit<Compra, 'estado' | 'transacao' | 'motivo'>,
  ): Promise<ResultadoDaReserva> {
    const tarefa = this.tarefas.get(tarefaId);
    if (!tarefa) return Promise.reject(new Error(`Tarefa sem orçamento: ${tarefaId}`));
    if (tarefa.compras.has(compra.id)) {
      return Promise.reject(new Error(`Compra repetida: ${compra.id}`));
    }
    if (tarefa.saldo.disponivel < compra.valor) {
      return Promise.resolve({ ok: false, saldo: { ...tarefa.saldo } });
    }
    tarefa.saldo.disponivel -= compra.valor;
    tarefa.saldo.reservado += compra.valor;
    tarefa.compras.set(compra.id, { ...compra, estado: 'reservada' });
    return Promise.resolve({ ok: true });
  }

  confirmar(tarefaId: string, compraId: string, transacao: string): Promise<void> {
    return Promise.resolve().then(() => {
      const { tarefa, compra } = this.reservada(tarefaId, compraId);
      tarefa.saldo.reservado -= compra.valor;
      tarefa.saldo.gasto += compra.valor;
      compra.estado = 'confirmada';
      compra.transacao = transacao;
    });
  }

  liberar(tarefaId: string, compraId: string, motivo: string): Promise<void> {
    return Promise.resolve().then(() => {
      const { tarefa, compra } = this.reservada(tarefaId, compraId);
      tarefa.saldo.reservado -= compra.valor;
      tarefa.saldo.disponivel += compra.valor;
      compra.estado = 'liberada';
      compra.motivo = motivo;
    });
  }

  bloquear(tarefaId: string, bloqueio: Bloqueio): Promise<void> {
    this.tarefas.get(tarefaId)?.bloqueios.push({ ...bloqueio });
    return Promise.resolve();
  }

  extrato(tarefaId: string): Promise<Extrato | undefined> {
    const tarefa = this.tarefas.get(tarefaId);
    if (!tarefa) return Promise.resolve(undefined);
    return Promise.resolve({
      saldo: { ...tarefa.saldo },
      compras: [...tarefa.compras.values()].map((c) => ({ ...c })),
      bloqueios: tarefa.bloqueios.map((b) => ({ ...b })),
    });
  }

  private reservada(tarefaId: string, compraId: string) {
    const tarefa = this.tarefas.get(tarefaId);
    const compra = tarefa?.compras.get(compraId);
    if (!tarefa || compra?.estado !== 'reservada') {
      throw new Error(`Compra não está reservada: ${compraId}`);
    }
    return { tarefa, compra };
  }
}

const CONFIG = { pk: 'config', sk: 'teto' } as const;
const tarefa = (id: string) => `tarefa#${id}`;
const SALDO = 'saldo';
const compraSk = (id: string) => `compra#${id}`;

/**
 * Orçamento na tabela `Orcamento` do DynamoDB (P4). O saldo da tarefa guarda `disponivel`
 * pronto, porque uma condição do DynamoDB não faz contas: a reserva só passa com
 * `disponivel >= valor`, na mesma transação que grava a compra.
 */
export class OrcamentoDynamo implements Orcamento {
  private readonly doc: DynamoDBDocumentClient;

  constructor(
    private readonly tabela: string,
    cliente: DynamoDBClient = new DynamoDBClient({}),
  ) {
    this.doc = DynamoDBDocumentClient.from(cliente);
  }

  async tetoConfigurado(): Promise<number> {
    const { Item } = await this.doc.send(new GetCommand({ TableName: this.tabela, Key: CONFIG }));
    const unidades: unknown = Item?.unidades;
    return typeof unidades === 'number' ? unidades : TETO_PADRAO;
  }

  async definirTeto(unidades: number): Promise<void> {
    validarTeto(unidades);
    await this.doc.send(
      new PutCommand({
        TableName: this.tabela,
        Item: { ...CONFIG, unidades, atualizadoEm: new Date().toISOString() },
      }),
    );
  }

  async abrir(tarefaId: string, agora: Date): Promise<Saldo> {
    const teto = await this.tetoConfigurado();
    try {
      await this.doc.send(
        new PutCommand({
          TableName: this.tabela,
          Item: {
            pk: tarefa(tarefaId),
            sk: SALDO,
            teto,
            disponivel: teto,
            reservado: 0,
            gasto: 0,
            abertoEm: agora.toISOString(),
          },
          ConditionExpression: 'attribute_not_exists(pk)',
        }),
      );
    } catch (erro) {
      if (!(erro instanceof Error && erro.name === 'ConditionalCheckFailedException')) throw erro;
    }
    const saldo = await this.saldo(tarefaId);
    if (!saldo) throw new Error(`Orçamento da tarefa não encontrado: ${tarefaId}`);
    return saldo;
  }

  async saldo(tarefaId: string): Promise<Saldo | undefined> {
    const { Item } = await this.doc.send(
      new GetCommand({
        TableName: this.tabela,
        Key: { pk: tarefa(tarefaId), sk: SALDO },
        ConsistentRead: true,
      }),
    );
    return Item ? paraSaldo(Item) : undefined;
  }

  async reservar(
    tarefaId: string,
    compra: Omit<Compra, 'estado' | 'transacao' | 'motivo'>,
  ): Promise<ResultadoDaReserva> {
    try {
      await this.doc.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.tabela,
                Key: { pk: tarefa(tarefaId), sk: SALDO },
                UpdateExpression: 'SET disponivel = disponivel - :v, reservado = reservado + :v',
                ConditionExpression: 'attribute_exists(pk) AND disponivel >= :v',
                ExpressionAttributeValues: { ':v': compra.valor },
              },
            },
            {
              Put: {
                TableName: this.tabela,
                Item: {
                  pk: tarefa(tarefaId),
                  sk: compraSk(compra.id),
                  ...compra,
                  estado: 'reservada',
                },
                ConditionExpression: 'attribute_not_exists(sk)',
              },
            },
          ],
        }),
      );
      return { ok: true };
    } catch (erro) {
      const [doSaldo] =
        erro instanceof TransactionCanceledException ? (erro.CancellationReasons ?? []) : [];
      if (doSaldo?.Code !== 'ConditionalCheckFailed') throw erro;
      const saldo = await this.saldo(tarefaId);
      if (!saldo) throw new Error(`Tarefa sem orçamento: ${tarefaId}`, { cause: erro });
      return { ok: false, saldo };
    }
  }

  async confirmar(tarefaId: string, compraId: string, transacao: string): Promise<void> {
    await this.encerrar(tarefaId, compraId, {
      estado: 'confirmada',
      extra: { transacao },
      saldo: 'SET reservado = reservado - :v, gasto = gasto + :v',
    });
  }

  async liberar(tarefaId: string, compraId: string, motivo: string): Promise<void> {
    await this.encerrar(tarefaId, compraId, {
      estado: 'liberada',
      extra: { motivo },
      saldo: 'SET reservado = reservado - :v, disponivel = disponivel + :v',
    });
  }

  async bloquear(tarefaId: string, bloqueio: Bloqueio): Promise<void> {
    await this.doc.send(
      new PutCommand({
        TableName: this.tabela,
        Item: {
          pk: tarefa(tarefaId),
          sk: `bloqueio#${bloqueio.em}#${randomUUID()}`,
          ...bloqueio,
        },
      }),
    );
  }

  async extrato(tarefaId: string): Promise<Extrato | undefined> {
    const { Items = [] } = await this.doc.send(
      new QueryCommand({
        TableName: this.tabela,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': tarefa(tarefaId) },
        ConsistentRead: true,
      }),
    );
    const saldo = Items.find((i) => i.sk === SALDO);
    if (!saldo) return undefined;
    const semChaves = (item: Record<string, unknown>): Record<string, unknown> =>
      Object.fromEntries(
        Object.entries(item).filter(([campo]) => campo !== 'pk' && campo !== 'sk'),
      );
    return {
      saldo: paraSaldo(saldo),
      compras: Items.filter((i) => String(i.sk).startsWith('compra#')).map(
        (i) => semChaves(i) as unknown as Compra,
      ),
      bloqueios: Items.filter((i) => String(i.sk).startsWith('bloqueio#')).map(
        (i) => semChaves(i) as unknown as Bloqueio,
      ),
    };
  }

  /** Confirma ou libera: só uma compra ainda reservada muda, e o saldo muda junto. */
  private async encerrar(
    tarefaId: string,
    compraId: string,
    mudanca: { estado: EstadoDaCompra; extra: Record<string, string>; saldo: string },
  ): Promise<void> {
    const { Item } = await this.doc.send(
      new GetCommand({
        TableName: this.tabela,
        Key: { pk: tarefa(tarefaId), sk: compraSk(compraId) },
        ConsistentRead: true,
      }),
    );
    const valor: unknown = Item?.valor;
    if (Item?.estado !== 'reservada' || typeof valor !== 'number') {
      throw new Error(`Compra não está reservada: ${compraId}`);
    }
    const [campo, conteudo] = Object.entries(mudanca.extra)[0] ?? ['motivo', ''];
    await this.doc.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: this.tabela,
              Key: { pk: tarefa(tarefaId), sk: compraSk(compraId) },
              UpdateExpression: 'SET estado = :novo, #campo = :conteudo',
              ConditionExpression: 'estado = :reservada',
              ExpressionAttributeNames: { '#campo': campo },
              ExpressionAttributeValues: {
                ':novo': mudanca.estado,
                ':conteudo': conteudo,
                ':reservada': 'reservada',
              },
            },
          },
          {
            Update: {
              TableName: this.tabela,
              Key: { pk: tarefa(tarefaId), sk: SALDO },
              UpdateExpression: mudanca.saldo,
              ConditionExpression: 'reservado >= :v',
              ExpressionAttributeValues: { ':v': valor },
            },
          },
        ],
      }),
    );
  }
}

function paraSaldo(item: Record<string, unknown>): Saldo {
  const numero = (campo: string): number => {
    const valor = item[campo];
    if (typeof valor !== 'number') throw new Error(`Saldo malformado: ${campo}`);
    return valor;
  };
  return {
    teto: numero('teto'),
    disponivel: numero('disponivel'),
    reservado: numero('reservado'),
    gasto: numero('gasto'),
  };
}
