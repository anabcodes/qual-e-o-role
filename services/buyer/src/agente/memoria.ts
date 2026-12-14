import { z } from 'zod';
import type { IdDaOferta } from './ferramentas.js';

/**
 * Memória das compras na conversa (M1.1): o que já foi comprado em pedidos anteriores da mesma
 * conversa e pode ser usado de novo sem nova cobrança. Os dados vêm das tarefas gravadas no
 * DynamoDB, da própria pessoa; nunca do navegador.
 */

/** Um dado comprado numa tarefa, guardado com ela para os pedidos seguintes. */
export interface Comprada {
  oferta: IdDaOferta;
  /** A URL da compra, montada pelo código: a mesma compra tem sempre a mesma URL. */
  url: string;
  lugarId?: string | undefined;
  /** Nome do lugar, para o prompt e para a tela. */
  lugar?: string | undefined;
  /** O corpo que o seller entregou. */
  dados: unknown;
  /** Quando a fonte foi consultada (ISO). */
  consultadoEm: string;
}

/** O Clima vale por 1 hora; a Ficha e o Guia não mudam numa conversa. */
export const VALIDADE_DO_CLIMA_MS = 60 * 60_000;
/** Quantos pedidos anteriores a api lê, e quantos dados no máximo vão para o agente. */
export const PEDIDOS_ANTERIORES = 10;
export const COMPRADAS_NO_MAXIMO = 8;

export const ESQUEMA_DA_COMPRADA = z.strictObject({
  oferta: z.enum(['ficha', 'guia', 'clima']),
  url: z.url().max(2000),
  lugarId: z.string().min(1).max(100).optional(),
  lugar: z.string().min(1).max(200).optional(),
  dados: z.unknown(),
  consultadoEm: z.iso.datetime(),
});

/** Ainda vale usar este dado agora? */
export function aindaVale(comprada: Pick<Comprada, 'oferta' | 'consultadoEm'>, agora: Date) {
  if (comprada.oferta !== 'clima') return true;
  const idade = agora.getTime() - new Date(comprada.consultadoEm).getTime();
  return idade >= 0 && idade <= VALIDADE_DO_CLIMA_MS;
}

/**
 * Junta as compras dos pedidos anteriores (do mais antigo para o mais novo): fica a mais nova de
 * cada URL, só as que ainda valem, e no máximo `COMPRADAS_NO_MAXIMO`, as mais novas.
 */
export function compradasQueValem(
  porPedido: readonly (readonly Comprada[])[],
  agora: Date,
): Comprada[] {
  const porUrl = new Map<string, Comprada>();
  for (const compradas of porPedido) {
    for (const comprada of compradas) {
      porUrl.delete(comprada.url);
      porUrl.set(comprada.url, comprada);
    }
  }
  return [...porUrl.values()].filter((c) => aindaVale(c, agora)).slice(-COMPRADAS_NO_MAXIMO);
}

/** O horário da consulta que veio no corpo do seller, ou `agora` se não veio. */
export function consultadoEm(dados: unknown, agora: Date): string {
  const lido = z.object({ consultadoEm: z.iso.datetime() }).safeParse(dados);
  return lido.success ? lido.data.consultadoEm : agora.toISOString();
}
