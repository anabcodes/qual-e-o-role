import { z } from 'zod';
import { type Buscar, buscarJson, ErroIntegracao } from './http.js';

export const ATRIBUICAO_OSM = '© colaboradores do OpenStreetMap (ODbL)';
const URL_OVERPASS = 'https://overpass-api.de/api/interpreter';

const elemento = z.object({
  type: z.enum(['node', 'way', 'relation']),
  id: z.number(),
  lat: z.number().optional(),
  lon: z.number().optional(),
  center: z.object({ lat: z.number(), lon: z.number() }).optional(),
  tags: z.record(z.string(), z.string()).default({}),
});
const resposta = z.object({ elements: z.array(elemento), remark: z.string().optional() });
export type ElementoOsm = z.infer<typeof elemento>;

const CABECALHOS = {
  'content-type': 'application/x-www-form-urlencoded',
  'user-agent': 'roteiro-de-viagens/0.1 (projeto academico; carga semanal)',
};

/** Consultas ao Overpass: só na carga semanal (RNF14), nunca a cada pedido. */
export class ClienteOverpass {
  constructor(
    private readonly buscar?: Buscar,
    private readonly tentativas = 4,
  ) {}

  private async consultar(query: string): Promise<ElementoOsm[]> {
    const r = await buscarJson(URL_OVERPASS, {
      fonte: 'openstreetmap',
      esquema: resposta,
      buscar: this.buscar,
      timeoutMs: 90_000,
      tentativas: this.tentativas,
      esperaMs: 15_000,
      init: { method: 'POST', headers: CABECALHOS, body: `data=${encodeURIComponent(query)}` },
    });
    // O Overpass devolve 200 com resultado parcial quando estoura tempo ou memória: não serve.
    if (r.remark && /error/i.test(r.remark))
      throw new ErroIntegracao('openstreetmap', 200, r.remark);
    return r.elements;
  }

  /** Pontos turísticos com nome num raio (m) em volta de um centro. */
  pontos(lat: number, lon: number, raioM: number): Promise<ElementoOsm[]> {
    const perto = `(around:${String(raioM)},${String(lat)},${String(lon)})`;
    return this.consultar(
      `[out:json][timeout:80];(` +
        `nwr${perto}["tourism"~"^(attraction|viewpoint|museum|gallery|artwork|zoo|theme_park|aquarium)$"]["name"];` +
        `nwr${perto}["leisure"~"^(park|nature_reserve|garden)$"]["name"];` +
        `nwr${perto}["natural"="beach"]["name"];` +
        `nwr${perto}["historic"~"^(monument|memorial|castle|fort|ruins|church)$"]["name"];` +
        `nwr${perto}["amenity"="place_of_worship"]["historic"]["name"];` +
        `);out center tags;`,
    );
  }
}
