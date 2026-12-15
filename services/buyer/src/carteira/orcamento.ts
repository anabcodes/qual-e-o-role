import { randomUUID } from 'node:crypto';
import { DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';

/** Teto padrão por tarefa (RF-29): 0,05 USDC de teste, em unidades (6 casas). */
export const TETO_PADRAO = 50_000;

/**
 * Cota padrão por pessoa e por dia (RF-41): 0,30 USDC de teste. A carteira é uma só, do app:
 * a cota impede que uma conta gaste a parte das outras.
 */
export const COTA_PADRAO = 300_000;

/** O fuso do dia da cota: o da cidade coberta. */
const FUSO = 'America/Campo_Grande';

/** O dia da cota (AAAA-MM-DD), no fuso de Campo Grande. */
export function diaDaCota(agora: Date): string {
  return agora.toLocaleDateString('en-CA', { timeZone: FUSO });
}

/** Quanto uma pessoa já usou da cota de hoje (gasto mais reservas), em unidades. */
export interface UsoDaCota {
  cota: number;
  usado: number;
}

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
  /** O dia da cota em que a compra foi reservada (RF-41): liberar devolve a esse dia. */
  dia?: string;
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

export type ResultadoDaReserva =
  | { ok: true }
  | { ok: false; motivo: 'teto'; saldo: Saldo }
  | { ok: false; motivo: 'cota'; saldo: Saldo; cota: UsoDaCota };

type CompraNova = Omit<Compra, 'estado' | 'transacao' | 'motivo' | 'dia'>;

/**
 * O orçamento das tarefas (RF-29 a RF-33): o teto é copiado da configuração quando a tarefa
 * abre e não muda depois; cada compra é reservada antes de assinar e depois confirmada ou
 * liberada. Nenhuma operação deixa o gasto mais as reservas passarem do teto.
 */
export interface Orcamento {
  /** O teto configurado para as próximas tarefas (o comando de linha de comando o muda). */
  tetoConfigurado(): Promise<number>;
  definirTeto(unidades: number): Promise<void>;
  /** A cota por pessoa e por dia (RF-41); o comando de linha de comando a muda. */
  cotaConfigurada(): Promise<number>;
  definirCota(unidades: number): Promise<void>;
  /** A cota de hoje da pessoa e quanto ela já usou. */
  usoDaCota(dono: string, agora: Date): Promise<UsoDaCota>;
  /**
   * Abre o orçamento da tarefa com o teto configurado agora. Abrir de novo não muda nada. Com o
   * `dono`, as compras da tarefa contam também na cota diária dele.
   */
  abrir(tarefaId: string, agora: Date, dono?: string): Promise<Saldo>;
  saldo(tarefaId: string): Promise<Saldo | undefined>;
  /**
   * Reserva no saldo da tarefa e, se ela tem dono, na cota do dia dele, tudo ou nada: nunca um
   * sem o outro.
   */
  reservar(tarefaId: string, compra: CompraNova): Promise<ResultadoDaReserva>;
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

export function validarCota(unidades: number): void {
  if (!Number.isSafeInteger(unidades) || unidades < 0) {
    throw new Error('A cota deve ser um número inteiro de unidades, zero ou mais.');
  }
}

/** Orçamento na memória: o servidor local e os testes. Segue as mesmas regras do DynamoDB. */
export class OrcamentoEmMemoria implements Orcamento {
  private teto = TETO_PADRAO;
  private cota = COTA_PADRAO;
  /** O uso da cota por `dono|dia`. */
  private readonly usos = new Map<string, number>();
  private readonly tarefas = new Map<
    string,
    {
      saldo: Saldo;
      abertaEm: string;
      dono?: string;
      compras: Map<string, Compra>;
      bloqueios: Bloqueio[];
    }
  >();

  constructor(private readonly relogio: () => Date = () => new Date()) {}

  tetoConfigurado(): Promise<number> {
    return Promise.resolve(this.teto);
  }

  definirTeto(unidades: number): Promise<void> {
    validarTeto(unidades);
    this.teto = unidades;
    return Promise.resolve();
  }

  cotaConfigurada(): Promise<number> {
    return Promise.resolve(this.cota);
  }

  definirCota(unidades: number): Promise<void> {
    return Promise.resolve().then(() => {
      validarCota(unidades);
      this.cota = unidades;
    });
  }

  usoDaCota(dono: string, agora: Date): Promise<UsoDaCota> {
    return Promise.resolve({
      cota: this.cota,
      usado: this.usos.get(`${dono}|${diaDaCota(agora)}`) ?? 0,
    });
  }

  abrir(tarefaId: string, agora: Date = new Date(), dono?: string): Promise<Saldo> {
    let tarefa = this.tarefas.get(tarefaId);
    if (!tarefa) {
      tarefa = {
        saldo: { teto: this.teto, disponivel: this.teto, reservado: 0, gasto: 0 },
        abertaEm: agora.toISOString(),
        ...(dono === undefined ? {} : { dono }),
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

  reservar(tarefaId: string, compra: CompraNova): Promise<ResultadoDaReserva> {
    const tarefa = this.tarefas.get(tarefaId);
    if (!tarefa) return Promise.reject(new Error(`Tarefa sem orçamento: ${tarefaId}`));
    if (tarefa.compras.has(compra.id)) {
      return Promise.reject(new Error(`Compra repetida: ${compra.id}`));
    }
    if (tarefa.saldo.disponivel < compra.valor) {
      return Promise.resolve({ ok: false, motivo: 'teto', saldo: { ...tarefa.saldo } });
    }
    const dia = diaDaCota(this.relogio());
    const chave = tarefa.dono === undefined ? undefined : `${tarefa.dono}|${dia}`;
    if (chave !== undefined) {
      const usado = this.usos.get(chave) ?? 0;
      if (usado + compra.valor > this.cota) {
        return Promise.resolve({
          ok: false,
          motivo: 'cota',
          saldo: { ...tarefa.saldo },
          cota: { cota: this.cota, usado },
        });
      }
      this.usos.set(chave, usado + compra.valor);
    }
    tarefa.saldo.disponivel -= compra.valor;
    tarefa.saldo.reservado += compra.valor;
    tarefa.compras.set(compra.id, {
      ...compra,
      estado: 'reservada',
      ...(chave === undefined ? {} : { dia }),
    });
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
      // A reserva liberada volta para a cota do dia em que foi feita.
      if (tarefa.dono !== undefined && compra.dia !== undefined) {
        const chave = `${tarefa.dono}|${compra.dia}`;
        this.usos.set(chave, (this.usos.get(chave) ?? 0) - compra.valor);
      }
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
const CONFIG_DA_COTA = { pk: 'config', sk: 'cota' } as const;
const tarefa = (id: string) => `tarefa#${id}`;
/** A cota de uma pessoa num dia: `usado` é o gasto mais as reservas desse dia. */
const chaveDaCota = (dono: string, dia: string) => ({ pk: `cota#${dono}`, sk: `dia#${dia}` });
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
    private readonly relogio: () => Date = () => new Date(),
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

  async cotaConfigurada(): Promise<number> {
    const { Item } = await this.doc.send(
      new GetCommand({ TableName: this.tabela, Key: CONFIG_DA_COTA }),
    );
    const unidades: unknown = Item?.unidades;
    return typeof unidades === 'number' ? unidades : COTA_PADRAO;
  }

  async definirCota(unidades: number): Promise<void> {
    validarCota(unidades);
    await this.doc.send(
      new PutCommand({
        TableName: this.tabela,
        Item: { ...CONFIG_DA_COTA, unidades, atualizadoEm: new Date().toISOString() },
      }),
    );
  }

  async usoDaCota(dono: string, agora: Date): Promise<UsoDaCota> {
    const [cota, { Item }] = await Promise.all([
      this.cotaConfigurada(),
      this.doc.send(
        new GetCommand({
          TableName: this.tabela,
          Key: chaveDaCota(dono, diaDaCota(agora)),
          ConsistentRead: true,
        }),
      ),
    ]);
    const usado: unknown = Item?.usado;
    return { cota, usado: typeof usado === 'number' ? usado : 0 };
  }

  async abrir(tarefaId: string, agora: Date, dono?: string): Promise<Saldo> {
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
            ...(dono === undefined ? {} : { dono }),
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

  async reservar(tarefaId: string, compra: CompraNova): Promise<ResultadoDaReserva> {
    const dono = await this.donoDa(tarefaId);
    const dia = diaDaCota(this.relogio());
    const cota = dono === undefined ? undefined : await this.cotaConfigurada();
    const semCota = async (): Promise<ResultadoDaReserva> => {
      const saldo = await this.saldo(tarefaId);
      if (!saldo || dono === undefined) throw new Error(`Tarefa sem orçamento: ${tarefaId}`);
      return { ok: false, motivo: 'cota', saldo, cota: await this.usoDaCota(dono, this.relogio()) };
    };
    // Uma condição do DynamoDB não faz contas: o limite de `usado` sai pronto daqui.
    if (cota !== undefined && compra.valor > cota) return semCota();

    const itens: NonNullable<TransactWriteCommandInput['TransactItems']> = [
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
            ...(dono === undefined ? {} : { dia }),
          },
          ConditionExpression: 'attribute_not_exists(sk)',
        },
      },
    ];
    if (dono !== undefined && cota !== undefined) {
      itens.push({
        Update: {
          TableName: this.tabela,
          Key: chaveDaCota(dono, dia),
          UpdateExpression: 'SET usado = if_not_exists(usado, :zero) + :v',
          ConditionExpression: 'attribute_not_exists(usado) OR usado <= :limite',
          ExpressionAttributeValues: {
            ':v': compra.valor,
            ':zero': 0,
            ':limite': cota - compra.valor,
          },
        },
      });
    }
    try {
      await this.doc.send(new TransactWriteCommand({ TransactItems: itens }));
      return { ok: true };
    } catch (erro) {
      const [doSaldo, , daCota] =
        erro instanceof TransactionCanceledException ? (erro.CancellationReasons ?? []) : [];
      if (doSaldo?.Code === 'ConditionalCheckFailed') {
        const saldo = await this.saldo(tarefaId);
        if (!saldo) throw new Error(`Tarefa sem orçamento: ${tarefaId}`, { cause: erro });
        return { ok: false, motivo: 'teto', saldo };
      }
      if (daCota?.Code === 'ConditionalCheckFailed') return semCota();
      throw erro;
    }
  }

  /** De quem é a tarefa, para a cota (RF-41). Tarefas sem dono não contam em cota nenhuma. */
  private async donoDa(tarefaId: string): Promise<string | undefined> {
    const { Item } = await this.doc.send(
      new GetCommand({
        TableName: this.tabela,
        Key: { pk: tarefa(tarefaId), sk: SALDO },
        ConsistentRead: true,
      }),
    );
    const dono: unknown = Item?.dono;
    return typeof dono === 'string' && dono !== '' ? dono : undefined;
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
      devolverCota: true,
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
    mudanca: {
      estado: EstadoDaCompra;
      extra: Record<string, string>;
      saldo: string;
      devolverCota?: boolean;
    },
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
    // A reserva liberada volta para a cota do dia em que foi feita (RF-41).
    const dia: unknown = Item.dia;
    const dono =
      mudanca.devolverCota && typeof dia === 'string' ? await this.donoDa(tarefaId) : undefined;
    const devolucao: NonNullable<TransactWriteCommandInput['TransactItems']> =
      dono === undefined || typeof dia !== 'string'
        ? []
        : [
            {
              Update: {
                TableName: this.tabela,
                Key: chaveDaCota(dono, dia),
                UpdateExpression: 'SET usado = usado - :v',
                ConditionExpression: 'usado >= :v',
                ExpressionAttributeValues: { ':v': valor },
              },
            },
          ];
    await this.doc.send(
      new TransactWriteCommand({
        TransactItems: [
          ...devolucao,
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
