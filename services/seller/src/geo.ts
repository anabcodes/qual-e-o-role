export interface Posicao {
  lat: number;
  lon: number;
}

const RAIO_DA_TERRA_KM = 6371;

/** Distância em linha reta (haversine), em km. */
export function distanciaKm(a: Posicao, b: Posicao): number {
  const rad = (graus: number): number => (graus * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * RAIO_DA_TERRA_KM * Math.asin(Math.sqrt(h));
}

/** A MET Norway pede no máximo 4 casas na coordenada (termos de uso). */
export function quatroCasas(valor: number): number {
  return Math.round(valor * 10_000) / 10_000;
}
