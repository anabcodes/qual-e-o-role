import { randomUUID } from 'node:crypto';
import { REDE_X402, unidadesParaUsdc } from '@projeto/shared';
import { x402Client } from '@x402/core/client';
import {
  decodePaymentRequiredHeader,
  decodePaymentResponseHeader,
  encodePaymentSignatureHeader,
} from '@x402/core/http';
import { ExactEvmScheme } from '@x402/evm/exact/client';
import type { Assinante } from './kms.js';
import type { Orcamento, Saldo } from './orcamento.js';
import { escolherOferta, validarUrl, type Regras } from './politica.js';

/** O pedido de compra. Só isso: o agente não manda teto, valor nem destinatário (RF-30). */
export interface PedidoDeCompra {
  tarefaId: string;
  url: string;
}

/**
 * O resultado que volta para o agente. A lista de compras e o total são do código (RF-27):
 * `saldo` é o da tarefa depois desta compra.
 */
export type ResultadoDaCompra =
  | { estado: 'comprado'; valor: string; transacao: string; dados: unknown; saldo: Saldo }
  | { estado: 'sem_informacao'; motivo: string; dados: unknown; saldo: Saldo }
  | { estado: 'bloqueado'; motivo: string; saldo?: Saldo }
  | { estado: 'falhou'; motivo: string; saldo?: Saldo };

export interface DependenciasDaCompra {
  orcamento: Orcamento;
  carteira: () => Promise<Assinante>;
  regras: Regras;
  fetch?: typeof fetch;
  agora?: () => Date;
  novoId?: () => string;
  timeoutMs?: number;
}

const ID_DA_TAREFA = /^[A-Za-z0-9-]{8,64}$/;

/**
 * Compra um dado do seller por x402, dentro do teto da tarefa. Ordem das garantias: URL de
 * seller permitido → orçamento aberto → oferta válida (rede, ativo, destinatário, valor) →
 * reserva no saldo → assinatura no KMS → confirmação só com o recibo da liquidação. Se o seller
 * não liquidou, a reserva é liberada; se não dá para saber, ela fica reservada (nunca se gasta
 * além do teto por engano).
 */
export async function comprar(
  pedido: PedidoDeCompra,
  dependencias: DependenciasDaCompra,
): Promise<ResultadoDaCompra> {
  const { orcamento, regras } = dependencias;
  const buscar = dependencias.fetch ?? globalThis.fetch;
  const agora = dependencias.agora ?? (() => new Date());
  const timeoutMs = dependencias.timeoutMs ?? 15_000;

  if (!ID_DA_TAREFA.test(pedido.tarefaId))
    return { estado: 'bloqueado', motivo: 'Tarefa inválida.' };
  const saldo = await orcamento.saldo(pedido.tarefaId);
  if (!saldo) return { estado: 'bloqueado', motivo: 'Tarefa sem orçamento aberto.' };

  const bloquear = async (motivo: string, valor?: number): Promise<ResultadoDaCompra> => {
    await orcamento.bloquear(pedido.tarefaId, {
      url: pedido.url,
      motivo,
      em: agora().toISOString(),
      ...(valor === undefined ? {} : { valor }),
    });
    return {
      estado: 'bloqueado',
      motivo,
      saldo: (await orcamento.saldo(pedido.tarefaId)) ?? saldo,
    };
  };

  const url = validarUrl(pedido.url, regras);
  if (!url.ok) return bloquear(url.motivo);
  if (saldo.teto === 0) return bloquear('Compras desligadas: o teto desta tarefa é zero.');

  // 1. Sem pagamento, o seller responde 402 com as ofertas.
  let exigido;
  try {
    const oferta = await buscar(url.valor, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const cabecalho = oferta.headers.get('payment-required');
    if (oferta.status === 400) {
      return {
        estado: 'falhou',
        motivo: `O seller recusou o pedido: ${await oferta.text()}`,
        saldo,
      };
    }
    if (oferta.status !== 402 || !cabecalho) {
      return {
        estado: 'falhou',
        motivo: `O seller não fez uma oferta (HTTP ${oferta.status.toString()}).`,
        saldo,
      };
    }
    exigido = decodePaymentRequiredHeader(cabecalho);
  } catch {
    return { estado: 'falhou', motivo: 'O seller não respondeu com uma oferta válida.', saldo };
  }

  // 2. A oferta passa nas regras antes de qualquer coisa ser reservada ou assinada.
  const escolha = escolherOferta(exigido.accepts, regras);
  if (!escolha.ok) return bloquear(escolha.motivo);
  const valor = Number(escolha.valor.amount);

  // 3. Reserva no saldo e na cota do dia da pessoa: o gasto mais as reservas nunca passam do
  //    teto da tarefa nem da cota diária (RF-41).
  const compraId = (dependencias.novoId ?? randomUUID)();
  const reserva = await orcamento.reservar(pedido.tarefaId, {
    id: compraId,
    url: url.valor.href,
    valor,
    criadaEm: agora().toISOString(),
  });
  if (!reserva.ok && reserva.motivo === 'cota') {
    const resta = Math.max(0, reserva.cota.cota - reserva.cota.usado);
    return bloquear(
      `Cota de hoje insuficiente: a compra custa ${unidadesParaUsdc(BigInt(valor))} USDC e ` +
        `restam ${unidadesParaUsdc(BigInt(resta))} USDC da cota diária de ` +
        `${unidadesParaUsdc(BigInt(reserva.cota.cota))} USDC.`,
      valor,
    );
  }
  if (!reserva.ok) {
    return bloquear(
      `Teto insuficiente: a compra custa ${unidadesParaUsdc(BigInt(valor))} USDC e o saldo da ` +
        `tarefa é ${unidadesParaUsdc(BigInt(reserva.saldo.disponivel))} USDC.`,
      valor,
    );
  }
  const liberar = async (motivo: string): Promise<Saldo> => {
    await orcamento.liberar(pedido.tarefaId, compraId, motivo);
    return (await orcamento.saldo(pedido.tarefaId)) ?? saldo;
  };

  // 4. Assinatura no KMS, só da oferta aprovada.
  let assinatura: string;
  try {
    const cliente = new x402Client().register(
      REDE_X402,
      new ExactEvmScheme(await dependencias.carteira()),
    );
    const pagamento = await cliente.createPaymentPayload({ ...exigido, accepts: [escolha.valor] });
    assinatura = encodePaymentSignatureHeader(pagamento);
  } catch {
    return {
      estado: 'falhou',
      motivo: 'Não foi possível assinar o pagamento.',
      saldo: await liberar('falha ao assinar'),
    };
  }

  // 5. Com o pagamento, o seller entrega e liquida. Só o recibo confirma o gasto.
  let resposta: Response;
  let corpo: string;
  try {
    resposta = await buscar(url.valor, {
      headers: { accept: 'application/json', 'payment-signature': assinatura },
      signal: AbortSignal.timeout(timeoutMs),
    });
    corpo = await resposta.text();
  } catch {
    return {
      estado: 'falhou',
      motivo: 'O seller não respondeu depois do pagamento; a reserva fica pendente até conferir.',
      saldo: (await orcamento.saldo(pedido.tarefaId)) ?? saldo,
    };
  }

  const recibo = lerRecibo(resposta.headers.get('payment-response'));
  if (resposta.ok && recibo?.success && recibo.transaction) {
    await orcamento.confirmar(pedido.tarefaId, compraId, recibo.transaction);
    return {
      estado: 'comprado',
      valor: unidadesParaUsdc(BigInt(valor)),
      transacao: recibo.transaction,
      dados: lerJson(corpo),
      saldo: (await orcamento.saldo(pedido.tarefaId)) ?? saldo,
    };
  }
  if (resposta.ok) {
    return {
      estado: 'falhou',
      motivo: 'O seller entregou sem recibo de liquidação; a reserva fica pendente até conferir.',
      saldo: (await orcamento.saldo(pedido.tarefaId)) ?? saldo,
    };
  }
  if (resposta.status === 404) {
    return {
      estado: 'sem_informacao',
      motivo: 'A fonte não tem esse dado; nada foi cobrado.',
      dados: lerJson(corpo),
      saldo: await liberar('sem informação na fonte'),
    };
  }
  return {
    estado: 'falhou',
    motivo: `O seller não entregou (HTTP ${resposta.status.toString()}); nada foi cobrado.`,
    saldo: await liberar(`seller respondeu HTTP ${resposta.status.toString()}`),
  };
}

function lerRecibo(
  cabecalho: string | null,
): { success: boolean; transaction?: string } | undefined {
  if (!cabecalho) return undefined;
  try {
    return decodePaymentResponseHeader(cabecalho);
  } catch {
    return undefined;
  }
}

function lerJson(corpo: string): unknown {
  try {
    return JSON.parse(corpo);
  } catch {
    return undefined;
  }
}
