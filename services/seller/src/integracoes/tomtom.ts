import { z } from 'zod';
import type { Meio } from '@roteiro/shared';
import type { Coordenadas } from '../dominio/geo.js';
import { type Buscar, buscarJson } from './http.js';

const rota = z.object({
  routes: z
    .array(
      z.object({
        summary: z.object({
          lengthInMeters: z.number(),
          travelTimeInSeconds: z.number(),
          departureTime: z.string(),
          arrivalTime: z.string(),
        }),
      }),
    )
    .min(1),
});

const endereco = z.object({
  addresses: z.array(z.object({ position: z.string() })).min(1),
});

const MODO: Record<Meio, string> = { carro: 'car', 'a-pe': 'pedestrian', bicicleta: 'bicycle' };

export interface RotaTomTom {
  metros: number;
  segundos: number;
  saida: string;
  chegada: string;
}

const par = (c: Coordenadas): string => `${String(c.lat)},${String(c.lon)}`;

/** TomTom Routing (plano Freemium): rota por meio, com trânsito típico para o horário. */
export class ClienteTomTom {
  constructor(
    private readonly chave: string,
    private readonly buscar?: Buscar,
  ) {}

  async rota(
    origem: Coordenadas,
    destino: Coordenadas,
    meio: Meio,
    horario: { saida?: string | undefined; chegada?: string | undefined },
  ): Promise<RotaTomTom> {
    const params = new URLSearchParams({
      key: this.chave,
      travelMode: MODO[meio],
      routeType: 'fastest',
      traffic: meio === 'carro' ? 'true' : 'false',
    });
    if (horario.chegada) params.set('arriveAt', horario.chegada);
    else if (horario.saida) params.set('departAt', horario.saida);
    const url =
      `https://api.tomtom.com/routing/1/calculateRoute/${par(origem)}:${par(destino)}/json?` +
      params.toString();
    const { routes } = await buscarJson(url, {
      fonte: 'tomtom',
      esquema: rota,
      buscar: this.buscar,
    });
    // O esquema exige ao menos uma rota.
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const resumo = routes[0]!.summary;
    return {
      metros: resumo.lengthInMeters,
      segundos: resumo.travelTimeInSeconds,
      saida: resumo.departureTime,
      chegada: resumo.arrivalTime,
    };
  }

  /** Ajusta um ponto para a via mais próxima (geocodificação reversa da TomTom). */
  async ajustarAVia(ponto: Coordenadas): Promise<Coordenadas> {
    const url =
      `https://api.tomtom.com/search/2/reverseGeocode/${par(ponto)}.json?` +
      new URLSearchParams({ key: this.chave }).toString();
    const { addresses } = await buscarJson(url, {
      fonte: 'tomtom',
      esquema: endereco,
      buscar: this.buscar,
    });
    const [lat = Number.NaN, lon = Number.NaN] = (addresses[0]?.position ?? '')
      .split(',')
      .map(Number);
    return { lat, lon };
  }
}
