import { z } from 'zod';
import { type Buscar, buscarJson, ErroIntegracao } from './http.js';
import { normalizarNome } from '../dominio/geo.js';

const municipios = z.array(z.object({ id: z.number(), nome: z.string() }));
const metadados = z.array(
  z.object({ centroide: z.object({ latitude: z.number(), longitude: z.number() }) }),
);

export interface Municipio {
  codigo: number;
  nome: string;
  uf: string;
  lat: number;
  lon: number;
}

/** IBGE (dados abertos, sem chave): código oficial e centróide de cada município. */
export class ClienteIbge {
  constructor(private readonly buscar?: Buscar) {}

  async municipio(nome: string, uf: string): Promise<Municipio> {
    const base = 'https://servicodados.ibge.gov.br/api';
    const lista = await buscarJson(`${base}/v1/localidades/estados/${uf}/municipios`, {
      fonte: 'ibge',
      esquema: municipios,
      buscar: this.buscar,
    });
    const alvo = normalizarNome(nome);
    const achado = lista.find((m) => normalizarNome(m.nome) === alvo);
    if (!achado) throw new ErroIntegracao('ibge', 404, `município ${nome}-${uf} não encontrado`);
    const [meta] = await buscarJson(`${base}/v3/malhas/municipios/${String(achado.id)}/metadados`, {
      fonte: 'ibge',
      esquema: metadados,
      buscar: this.buscar,
    });
    if (!meta) throw new ErroIntegracao('ibge', 404, `sem centróide para ${nome}-${uf}`);
    return {
      codigo: achado.id,
      nome: achado.nome,
      uf,
      lat: meta.centroide.latitude,
      lon: meta.centroide.longitude,
    };
  }
}
