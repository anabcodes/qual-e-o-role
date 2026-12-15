import { z } from 'zod';
import { ESTADOS_DO_LUGAR, type EstadoDoLugar, type LugarSalvo } from './salvos.js';

/**
 * Quero ir e Já fui (M10): a parte de Meus lugares que vai ao agente, lida pela api na conta da
 * pessoa, nunca do navegador. Só o id, o nome, o tipo e o estado de cada lugar.
 */
export interface LugarDaLista {
  id: string;
  nome: string;
  tipo: string;
  estado: EstadoDoLugar;
}

/** Quantos de cada estado vão ao agente: os mais recentes primeiro. */
export const NA_LISTA = { quero_ir: 30, ja_fui: 100 } as const;

export const ESQUEMA_DA_LISTA = z
  .array(
    z.strictObject({
      id: z.string().min(1).max(100),
      nome: z.string().max(300),
      tipo: z.string().max(100),
      estado: z.enum(ESTADOS_DO_LUGAR),
    }),
  )
  .max(NA_LISTA.quero_ir + NA_LISTA.ja_fui);

/** A lista para o agente, a partir dos lugares salvos (já do mais novo para o mais antigo). */
export function listaParaOAgente(salvos: readonly LugarSalvo[]): LugarDaLista[] {
  return ESTADOS_DO_LUGAR.flatMap((estado) =>
    salvos
      .filter((l) => l.estado === estado)
      .slice(0, NA_LISTA[estado])
      .map((l) => ({ id: l.id, nome: l.nome, tipo: l.tipo, estado })),
  );
}
