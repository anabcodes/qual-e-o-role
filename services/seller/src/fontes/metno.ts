import type { ClienteHttp } from '../http.js';
import { quatroCasas, type Posicao } from '../geo.js';

const API = 'https://api.met.no/weatherapi';
const HORAS = 12;
/** A partir de quanto a hora conta como "com chuva" (mm na hora). */
const CHUVA_MINIMA_MM = 0.1;

export interface Hora {
  hora: string;
  temperaturaC?: number;
  chuvaMm?: number;
  /** Código do símbolo da MET Norway, por exemplo "rain" ou "partlycloudy_night". */
  simbolo?: string;
}

export interface ClimaECeu {
  posicao: Posicao;
  previsaoAtualizadaEm?: string;
  horas: Hora[];
  chuva: { totalMm: number; horasComChuva: number; vaiChover: boolean };
  sol: { nascer?: string; por?: string };
  lua?: { fase: string; graus: number };
}

interface RespostaPrevisao {
  properties?: {
    meta?: { updated_at?: string };
    timeseries?: {
      time: string;
      data?: {
        instant?: { details?: { air_temperature?: number } };
        next_1_hours?: {
          summary?: { symbol_code?: string };
          details?: { precipitation_amount?: number };
        };
      };
    }[];
  };
}

interface RespostaSol {
  properties?: { sunrise?: { time?: string }; sunset?: { time?: string } };
}

interface RespostaLua {
  properties?: { moonphase?: number };
}

/**
 * Previsão das próximas 12 h, nascer e pôr do sol e fase da lua, da MET Norway. A coordenada vai
 * com 4 casas e o cache segue o `Expires` (termos de uso, RNF-04).
 */
export async function climaECeu(
  http: ClienteHttp,
  posicao: Posicao,
  agora: Date,
): Promise<ClimaECeu> {
  const ponto = { lat: quatroCasas(posicao.lat), lon: quatroCasas(posicao.lon) };
  const coordenadas = `lat=${ponto.lat.toString()}&lon=${ponto.lon.toString()}`;

  const previsao = (await http.json(
    `${API}/locationforecast/2.0/compact?${coordenadas}`,
  )) as RespostaPrevisao;
  const horas = proximasHoras(previsao, agora);

  const offset = offsetAproximado(ponto.lon);
  const dia = diaLocal(agora, offset);
  const sol = (await http.json(
    `${API}/sunrise/3.0/sun?${coordenadas}&date=${dia}&offset=${offset}`,
  )) as RespostaSol;
  const lua = (await http.json(
    `${API}/sunrise/3.0/moon?${coordenadas}&date=${dia}&offset=${offset}`,
  )) as RespostaLua;

  const comChuva = horas.filter((h) => (h.chuvaMm ?? 0) >= CHUVA_MINIMA_MM);
  const totalMm = horas.reduce((soma, h) => soma + (h.chuvaMm ?? 0), 0);
  const graus = lua.properties?.moonphase;
  const atualizada = previsao.properties?.meta?.updated_at;

  return {
    posicao: ponto,
    ...(atualizada ? { previsaoAtualizadaEm: atualizada } : {}),
    horas,
    chuva: {
      totalMm: Math.round(totalMm * 10) / 10,
      horasComChuva: comChuva.length,
      vaiChover: comChuva.length > 0,
    },
    sol: {
      ...(sol.properties?.sunrise?.time ? { nascer: sol.properties.sunrise.time } : {}),
      ...(sol.properties?.sunset?.time ? { por: sol.properties.sunset.time } : {}),
    },
    ...(typeof graus === 'number' ? { lua: { fase: faseDaLua(graus), graus } } : {}),
  };
}

/** As 12 horas a partir da hora cheia atual. */
function proximasHoras(previsao: RespostaPrevisao, agora: Date): Hora[] {
  const inicio = Math.floor(agora.getTime() / 3_600_000) * 3_600_000;
  return (previsao.properties?.timeseries ?? [])
    .filter((p) => Date.parse(p.time) >= inicio)
    .slice(0, HORAS)
    .map((p) => {
      const temperatura = p.data?.instant?.details?.air_temperature;
      const chuva = p.data?.next_1_hours?.details?.precipitation_amount;
      const simbolo = p.data?.next_1_hours?.summary?.symbol_code;
      return {
        hora: p.time,
        ...(temperatura === undefined ? {} : { temperaturaC: temperatura }),
        ...(chuva === undefined ? {} : { chuvaMm: chuva }),
        ...(simbolo ? { simbolo } : {}),
      };
    });
}

/**
 * O fuso pela longitude (15° por hora), só para escolher o dia certo do sol e da lua: os
 * horários vêm da MET Norway. Em Campo Grande (-54,6°) dá -04:00, o fuso de lá.
 */
export function offsetAproximado(lon: number): string {
  const horas = Math.max(-12, Math.min(14, Math.round(lon / 15)));
  const sinal = horas < 0 ? '-' : '+';
  return `${sinal}${Math.abs(horas).toString().padStart(2, '0')}:00`;
}

function diaLocal(agora: Date, offset: string): string {
  const horas = Number(offset.slice(0, 3));
  return new Date(agora.getTime() + horas * 3_600_000).toISOString().slice(0, 10);
}

/** 0° é lua nova, 90° quarto crescente, 180° cheia e 270° quarto minguante. */
export function faseDaLua(graus: number): string {
  const fases = [
    'nova',
    'crescente',
    'quarto crescente',
    'crescente gibosa',
    'cheia',
    'minguante gibosa',
    'quarto minguante',
    'minguante',
  ];
  const indice = Math.round((((graus % 360) + 360) % 360) / 45) % 8;
  return fases[indice] ?? 'nova';
}
