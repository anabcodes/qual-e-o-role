import type { AgendaViator } from '../integracoes/viator.js';

const DIAS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

export interface SessaoDoDia {
  horario: string | null;
  opcao: string | null;
  /** Preço por pessoa em cada faixa (ADULT, CHILD...), na moeda da agenda. */
  precos: Record<string, number>;
}

/** Datas AAAA-MM-DD de `de` até `ate`, inclusive. */
export function datasEntre(de: string, ate: string): string[] {
  const datas: string[] = [];
  for (let d = new Date(`${de}T00:00:00Z`); d <= new Date(`${ate}T00:00:00Z`);) {
    datas.push(d.toISOString().slice(0, 10));
    d = new Date(d.getTime() + 86_400_000);
  }
  return datas;
}

/**
 * Sessões disponíveis numa data, lidas da agenda da Viator. A Viator informa temporadas e as
 * datas indisponíveis (não as disponíveis): uma sessão vale se a temporada cobre a data, o dia da
 * semana está no registro de preço e a data não está entre as indisponíveis.
 */
export function sessoesDoDia(agenda: AgendaViator, data: string): SessaoDoDia[] {
  const diaDaSemana = DIAS[new Date(`${data}T00:00:00Z`).getUTCDay()] ?? '';
  const sessoes = new Map<string, SessaoDoDia>();

  for (const item of agenda.bookableItems) {
    for (const temporada of item.seasons) {
      if (data < temporada.startDate || (temporada.endDate && data > temporada.endDate)) continue;
      for (const registro of temporada.pricingRecords) {
        if (registro.daysOfWeek.length > 0 && !registro.daysOfWeek.includes(diaDaSemana)) continue;
        if (registro.unavailableDates.some((u) => u.date === data)) continue;

        const precos: Record<string, number> = {};
        for (const detalhe of registro.pricingDetails) {
          const valor = detalhe.price.original.recommendedRetailPrice;
          const atual = precos[detalhe.ageBand];
          precos[detalhe.ageBand] = atual === undefined ? valor : Math.min(atual, valor);
        }
        if (Object.keys(precos).length === 0) continue;

        const horarios = registro.timedEntries
          ? registro.timedEntries
              .filter((t) => !t.unavailableDates.some((u) => u.date === data))
              .map((t) => t.startTime)
          : [null];
        for (const horario of horarios) {
          const opcao = item.productOptionCode ?? null;
          sessoes.set(`${opcao ?? ''}|${horario ?? ''}`, { horario, opcao, precos });
        }
      }
    }
  }
  return [...sessoes.values()].sort((a, b) => (a.horario ?? '').localeCompare(b.horario ?? ''));
}

/** Preço "a partir de" por pessoa: o menor preço de adulto, ou o menor de qualquer faixa. */
export function aPartirDe(sessao: SessaoDoDia): number {
  return sessao.precos.ADULT ?? Math.min(...Object.values(sessao.precos));
}

/** Total do grupo numa sessão, ou null se a sessão não vende alguma faixa do grupo. */
export function totalDoGrupo(sessao: SessaoDoDia, grupo: Record<string, number>): number | null {
  let total = 0;
  for (const [faixa, quantidade] of Object.entries(grupo)) {
    if (quantidade === 0) continue;
    const preco = sessao.precos[faixa];
    if (preco === undefined) return null;
    total += preco * quantidade;
  }
  return Math.round(total * 100) / 100;
}
