import { z } from 'zod';
import { type Buscar, buscarJson } from './http.js';

export const ATRIBUICAO_OPEN_METEO = 'Dados do tempo por Open-Meteo.com (CC BY 4.0)';

const diario = z.object({
  daily: z.object({
    time: z.array(z.string()),
    weather_code: z.array(z.number().nullable()),
    temperature_2m_max: z.array(z.number().nullable()),
    temperature_2m_min: z.array(z.number().nullable()),
    precipitation_sum: z.array(z.number().nullable()).optional(),
  }),
});
export type Diario = z.infer<typeof diario>['daily'];

/** Open-Meteo: previsão (até 16 dias) e histórico diário. Grátis, sem chave, uso não comercial. */
export class ClienteOpenMeteo {
  constructor(private readonly buscar?: Buscar) {}

  async previsao(lat: number, lon: number): Promise<Diario> {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${String(lat)}&longitude=${String(lon)}` +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum' +
      '&timezone=America%2FSao_Paulo&forecast_days=16';
    const r = await buscarJson(url, {
      fonte: 'open-meteo',
      esquema: diario,
      buscar: this.buscar,
      timeoutMs: 20_000,
      tentativas: 2,
    });
    return r.daily;
  }

  async historico(lat: number, lon: number, inicio: string, fim: string): Promise<Diario> {
    const url =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${String(lat)}&longitude=${String(lon)}` +
      `&start_date=${inicio}&end_date=${fim}` +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum' +
      '&timezone=America%2FSao_Paulo';
    const r = await buscarJson(url, {
      fonte: 'open-meteo',
      esquema: diario,
      buscar: this.buscar,
      timeoutMs: 30_000,
      tentativas: 2,
    });
    return r.daily;
  }
}
