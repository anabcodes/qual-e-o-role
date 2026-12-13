import { z } from 'zod';
import { type Buscar, buscarJson } from './http.js';

// Viator Partner API v2, nível Basic (afiliado). Só consultas individuais, nunca em lote (RNF14).
// Os esquemas seguem a documentação pública e aceitam campos a mais. Assim que existir a chave
// (P2), as respostas reais são gravadas nos testes e os esquemas conferidos contra elas (P5b).

const BASE = 'https://api.viator.com/partner';
export const ATRIBUICAO_VIATOR = 'Atrações e preços por Viator';

const coordenadas = z.object({ latitude: z.number(), longitude: z.number() });

const destinos = z.object({
  destinations: z.array(
    z.object({
      destinationId: z.coerce.string(),
      name: z.string(),
      type: z.string(),
      parentDestinationId: z.coerce.string().optional(),
      lookupId: z.string().optional(),
      center: coordenadas.optional(),
    }),
  ),
});
export type Destino = z.infer<typeof destinos>['destinations'][number];

const busca = z.object({
  products: z
    .array(
      z.object({
        productCode: z.string(),
        title: z.string(),
        productUrl: z.string(),
        reviews: z.object({ totalReviews: z.number() }).optional(),
        pricing: z
          .object({
            summary: z.object({ fromPrice: z.number() }).optional(),
            currency: z.string().optional(),
          })
          .optional(),
      }),
    )
    .default([]),
});
export type ProdutoResumo = z.infer<typeof busca>['products'][number];

const produto = z.object({
  productCode: z.string(),
  title: z.string(),
  productUrl: z.string().optional(),
  pricingInfo: z
    .object({ ageBands: z.array(z.object({ ageBand: z.string() })).default([]) })
    .optional(),
  logistics: z
    .object({ start: z.array(z.object({ location: z.object({ ref: z.string() }) })).default([]) })
    .optional(),
});
export type Produto = z.infer<typeof produto>;

const locais = z.object({
  locations: z
    .array(z.object({ reference: z.string(), center: coordenadas.optional() }))
    .default([]),
});

const datasIndisponiveis = z.array(z.object({ date: z.string() })).default([]);
const agenda = z.object({
  productCode: z.string(),
  currency: z.string(),
  bookableItems: z.array(
    z.object({
      productOptionCode: z.string().optional(),
      seasons: z.array(
        z.object({
          startDate: z.string(),
          endDate: z.string().optional(),
          pricingRecords: z.array(
            z.object({
              daysOfWeek: z.array(z.string()).default([]),
              timedEntries: z
                .array(z.object({ startTime: z.string(), unavailableDates: datasIndisponiveis }))
                .optional(),
              unavailableDates: datasIndisponiveis,
              pricingDetails: z.array(
                z.object({
                  pricingPackageType: z.string().optional(),
                  ageBand: z.string(),
                  price: z.object({
                    original: z.object({ recommendedRetailPrice: z.number() }),
                  }),
                }),
              ),
            }),
          ),
        }),
      ),
    }),
  ),
});
export type AgendaViator = z.infer<typeof agenda>;

export class ClienteViator {
  constructor(
    private readonly chave: string,
    private readonly buscar?: Buscar,
  ) {}

  private cabecalhos(): Record<string, string> {
    return {
      'exp-api-key': this.chave,
      accept: 'application/json;version=2.0',
      'accept-language': 'pt-BR',
      'content-type': 'application/json',
    };
  }

  private obter<T extends z.ZodType>(caminho: string, esquema: T): Promise<z.infer<T>> {
    return buscarJson(`${BASE}${caminho}`, {
      fonte: 'viator',
      esquema,
      buscar: this.buscar,
      init: { headers: this.cabecalhos() },
    });
  }

  private enviar<T extends z.ZodType>(
    caminho: string,
    corpo: unknown,
    esquema: T,
  ): Promise<z.infer<T>> {
    return buscarJson(`${BASE}${caminho}`, {
      fonte: 'viator',
      esquema,
      buscar: this.buscar,
      init: { method: 'POST', headers: this.cabecalhos(), body: JSON.stringify(corpo) },
    });
  }

  async destinos(): Promise<Destino[]> {
    return (await this.obter('/destinations', destinos)).destinations;
  }

  /** Atrações de um destino, das mais bem avaliadas, numa página só (sem varrer o catálogo). */
  async buscarProdutos(destinoId: string, quantidade: number): Promise<ProdutoResumo[]> {
    const r = await this.enviar(
      '/products/search',
      {
        filtering: { destination: destinoId },
        sorting: { sort: 'TRAVELER_RATING', order: 'DESCENDING' },
        pagination: { start: 1, count: quantidade },
        currency: 'BRL',
      },
      busca,
    );
    return r.products;
  }

  produto(codigo: string): Promise<Produto> {
    return this.obter(`/products/${encodeURIComponent(codigo)}`, produto);
  }

  async coordenadas(referencia: string): Promise<{ lat: number; lon: number } | null> {
    const r = await this.enviar('/locations/bulk', { locations: [referencia] }, locais);
    const centro = r.locations.find((l) => l.reference === referencia)?.center;
    return centro ? { lat: centro.latitude, lon: centro.longitude } : null;
  }

  agenda(codigo: string): Promise<AgendaViator> {
    return this.obter(`/availability/schedules/${encodeURIComponent(codigo)}`, agenda);
  }
}
