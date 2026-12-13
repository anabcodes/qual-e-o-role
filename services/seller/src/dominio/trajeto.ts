import type { Meio } from '@roteiro/shared';
import { type Coordenadas, distanciaKm } from './geo.js';

/** Plano B do RF03: linha reta × 1,35 dividida pela velocidade média do meio. */
export const FATOR_DE_DESVIO = 1.35;
export const VELOCIDADE_KMH: Record<Meio, number> = { 'a-pe': 5, bicicleta: 15, carro: 30 };

export function estimarTrajeto(
  origem: Coordenadas,
  destino: Coordenadas,
  meio: Meio,
): { distanciaKm: number; duracaoMinutos: number } {
  const km = distanciaKm(origem, destino) * FATOR_DE_DESVIO;
  return {
    distanciaKm: Math.round(km * 10) / 10,
    duracaoMinutos: Math.max(1, Math.round((km / VELOCIDADE_KMH[meio]) * 60)),
  };
}
