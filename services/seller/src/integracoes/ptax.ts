import { z } from 'zod';
import { type Buscar, buscarJson, ErroIntegracao } from './http.js';

const resposta = z.object({
  value: z.array(
    z.object({ cotacaoVenda: z.number(), dataHoraCotacao: z.string(), tipoBoletim: z.string() }),
  ),
});

export interface Cotacao {
  moeda: string;
  /** Reais por 1 unidade da moeda (PTAX de venda, boletim de fechamento). */
  reais: number;
  dataHora: string;
}

const dataBcb = (d: Date): string =>
  `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCFullYear())}`;

/** PTAX do Banco Central (Olinda): fonte oficial e gratuita para converter para reais (RNF11). */
export class ClientePtax {
  constructor(private readonly buscar?: Buscar) {}

  async cotacao(moeda: string, hoje: Date): Promise<Cotacao> {
    // Os últimos 10 dias cobrem fins de semana e feriados; vale o fechamento mais recente.
    const inicio = new Date(hoje.getTime() - 10 * 86_400_000);
    const url =
      'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/' +
      'CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)' +
      `?@moeda='${encodeURIComponent(moeda)}'&@dataInicial='${dataBcb(inicio)}'` +
      `&@dataFinalCotacao='${dataBcb(hoje)}'&$format=json` +
      '&$select=cotacaoVenda,dataHoraCotacao,tipoBoletim';
    const { value } = await buscarJson(url, {
      fonte: 'ptax',
      esquema: resposta,
      buscar: this.buscar,
    });
    const fechamento = value.filter((v) => v.tipoBoletim === 'Fechamento').at(-1);
    if (!fechamento) throw new ErroIntegracao('ptax', 200, `sem fechamento recente para ${moeda}`);
    return { moeda, reais: fechamento.cotacaoVenda, dataHora: fechamento.dataHoraCotacao };
  }
}
