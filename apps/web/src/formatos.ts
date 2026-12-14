import type { DadoComprado } from './tipos.js';

const FUSO = 'America/Campo_Grande';

/** "650 m" abaixo de 1 km; "2,4 km" a partir dele (RF-13). */
export function distancia(km: number): string {
  if (km < 1) return `${String(Math.max(10, Math.round((km * 1000) / 10) * 10))} m`;
  return `${km.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
}

/** "0.05" vira "0,05": valores em USDC de teste, com duas casas no mínimo. */
export function usdc(valor: string): string {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return valor;
  return numero.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 6 });
}

/** A hora em Campo Grande: "18h" ou "18h40". */
export function hora(iso: string): string {
  const partes = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: FUSO,
  }).formatToParts(new Date(iso));
  const h = partes.find((p) => p.type === 'hour')?.value ?? '';
  const m = partes.find((p) => p.type === 'minute')?.value ?? '00';
  return m === '00' ? `${String(Number(h))}h` : `${String(Number(h))}h${m}`;
}

/** Data e hora da consulta de um dado, para a pessoa saber de quando ele é (RNF-03). */
export function consultadoEm(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: FUSO,
  }).format(new Date(iso));
}

/** Lê um dado comprado que veio como `unknown` na resposta do agente. */
export function dadoComprado<T>(valor: unknown): DadoComprado<T> | undefined {
  if (typeof valor !== 'object' || valor === null || !('encontrado' in valor)) return undefined;
  return valor as DadoComprado<T>;
}

export const NOME_DA_OFERTA = {
  ficha: 'Ficha',
  guia: 'Guia',
  clima: 'Clima e céu',
  outra: 'Outra informação',
} as const;
