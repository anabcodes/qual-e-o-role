import type { Diario } from '../integracoes/openmeteo.js';

export type Condicao = 'sol' | 'nuvens' | 'chuva';
/** Até 15 dias à frente vale a previsão; depois, o clima típico do mês (RF06). */
export const DIAS_DE_PREVISAO = 15;

/** Código WMO do Open-Meteo para a condição mostrada na tela. */
export function condicaoDoCodigo(codigo: number): Condicao {
  if (codigo <= 1) return 'sol';
  if (codigo <= 48) return 'nuvens';
  return 'chuva';
}

export interface DiaDeClima {
  condicao: Condicao;
  temperaturaMax: number;
  temperaturaMin: number;
}

/** O dia da previsão, se a data estiver nela e com todos os valores. */
export function diaDaPrevisao(previsao: Diario, data: string): DiaDeClima | null {
  const i = previsao.time.indexOf(data);
  const codigo = previsao.weather_code[i];
  const max = previsao.temperature_2m_max[i];
  const min = previsao.temperature_2m_min[i];
  if (i < 0 || codigo == null || max == null || min == null) return null;
  return { condicao: condicaoDoCodigo(codigo), temperaturaMax: max, temperaturaMin: min };
}

const media = (valores: number[]): number =>
  Math.round((valores.reduce((a, b) => a + b, 0) / valores.length) * 10) / 10;

/**
 * Clima típico de um mês pelo histórico: médias das máximas e mínimas, e a condição pela
 * fração de dias com chuva (≥ 1 mm): mais da metade é "chuva", mais de 30% é "nuvens".
 */
export function climaTipico(historico: Diario, mes: number): DiaDeClima | null {
  const max: number[] = [];
  const min: number[] = [];
  let diasComChuva = 0;
  let dias = 0;
  historico.time.forEach((data, i) => {
    if (Number(data.slice(5, 7)) !== mes) return;
    const tMax = historico.temperature_2m_max[i];
    const tMin = historico.temperature_2m_min[i];
    if (tMax == null || tMin == null) return;
    max.push(tMax);
    min.push(tMin);
    dias++;
    if ((historico.precipitation_sum?.[i] ?? 0) >= 1) diasComChuva++;
  });
  if (dias === 0) return null;
  const fracao = diasComChuva / dias;
  return {
    condicao: fracao > 0.5 ? 'chuva' : fracao > 0.3 ? 'nuvens' : 'sol',
    temperaturaMax: media(max),
    temperaturaMin: media(min),
  };
}
