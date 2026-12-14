import { KMSClient } from '@aws-sdk/client-kms';
import { comprar, type DependenciasDaCompra, type ResultadoDaCompra } from './compra.js';
import { lerConfigPagamento } from './config.js';
import { carteiraKms, type Assinante } from './kms.js';
import { OrcamentoDynamo } from './orcamento.js';

/**
 * Lê o evento da Lambda de pagamento. Aceita só `{ tarefaId, url }`: qualquer outro campo (um
 * teto, um valor, um destinatário) é recusado, para o agente não conseguir mudar as regras.
 */
export function lerPedido(
  evento: unknown,
): { ok: true; tarefaId: string; url: string } | { ok: false; motivo: string } {
  if (typeof evento !== 'object' || evento === null || Array.isArray(evento)) {
    return { ok: false, motivo: 'Pedido de compra inválido.' };
  }
  const extras = Object.keys(evento).filter((c) => c !== 'tarefaId' && c !== 'url');
  if (extras.length > 0) {
    return { ok: false, motivo: `Campos não aceitos no pedido de compra: ${extras.join(', ')}.` };
  }
  const { tarefaId, url } = evento as Record<string, unknown>;
  if (typeof tarefaId !== 'string' || typeof url !== 'string') {
    return { ok: false, motivo: 'O pedido de compra precisa de tarefaId e url.' };
  }
  return { ok: true, tarefaId, url };
}

let dependencias: DependenciasDaCompra | undefined;
let carteira: Promise<Assinante> | undefined;

/** A carteira é lida do KMS uma vez por instância; se falhar, tenta de novo na próxima. */
function carteiraDaInstancia(kms: KMSClient, chaveId: string): Promise<Assinante> {
  carteira ??= carteiraKms(kms, chaveId).catch((erro: unknown) => {
    carteira = undefined;
    throw erro;
  });
  return carteira;
}

export async function pagamento(evento: unknown): Promise<ResultadoDaCompra> {
  const pedido = lerPedido(evento);
  if (!pedido.ok) return { estado: 'bloqueado', motivo: pedido.motivo };
  if (!dependencias) {
    const config = lerConfigPagamento(process.env);
    const kms = new KMSClient({});
    dependencias = {
      orcamento: new OrcamentoDynamo(config.tabelaOrcamento),
      carteira: () => carteiraDaInstancia(kms, config.chaveCarteiraId),
      regras: config.regras,
    };
  }
  return comprar({ tarefaId: pedido.tarefaId, url: pedido.url }, dependencias);
}
