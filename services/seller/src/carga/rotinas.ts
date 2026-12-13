import type { Cidade, Repositorio } from '../banco/repositorio.js';
import { normalizarNome } from '../dominio/geo.js';
import { pontoDoOsm, semDuplicarViator } from '../dominio/pontos.js';
import type { ClienteIbge } from '../integracoes/ibge.js';
import type { ClienteOverpass } from '../integracoes/overpass.js';
import type { ClienteViator, Destino } from '../integracoes/viator.js';
import { cadastrarAtracoes, esperarDeVerdade, PAUSA_VIATOR_MS } from './cadastro.js';
import { garantirCapitais } from './capitais.js';

/** Fora das capitais, cidade sem consulta há 30 dias sai das cargas (RF08). */
export const DIAS_PARA_LIMPEZA = 30;
/** Pausa entre cidades no Overpass: instância pública, sem garantia (RNF14). */
export const PAUSA_OSM_MS = 10_000;
export const RAIO_CAPITAL_M = 20_000;
export const RAIO_CIDADE_M = 10_000;

export interface DepsCarga {
  repo: Repositorio;
  ibge: Pick<ClienteIbge, 'municipio'>;
  agora: () => Date;
  esperar?: ((ms: number) => Promise<void>) | undefined;
  log?: (mensagem: string) => void;
}

export interface Resumo {
  cidades: number;
  itens: number;
  falhas: string[];
  removidas: string[];
}

async function limpar(repo: Repositorio, agora: Date): Promise<string[]> {
  const limite = agora.getTime() - DIAS_PARA_LIMPEZA * 86_400_000;
  const removidas: string[] = [];
  for (const c of await repo.listarCidades()) {
    if (!c.capital && (!c.ultimaConsulta || new Date(c.ultimaConsulta).getTime() < limite)) {
      await repo.removerCidade(c.id);
      removidas.push(c.id);
    }
  }
  return removidas;
}

/** Destino da Viator com o mesmo nome da cidade, dentro do Brasil. */
export function acharDestino(cidade: Cidade, destinos: Destino[]): Destino | undefined {
  const brasil = destinos.find((d) => d.type === 'COUNTRY' && /^bra[sz]il$/i.test(d.name));
  const prefixo = brasil?.lookupId ? `${brasil.lookupId}.` : undefined;
  const alvo = normalizarNome(cidade.nome);
  return destinos.find(
    (d) =>
      d.type === 'CITY' &&
      normalizarNome(d.name) === alvo &&
      (prefixo === undefined || (d.lookupId ?? '').startsWith(prefixo)),
  );
}

/** Carga diária da Viator: capitais e cidades consultadas, só catálogo (sem agenda). */
export async function cargaViator(deps: DepsCarga & { viator: ClienteViator }): Promise<Resumo> {
  const { repo, viator, agora, esperar = esperarDeVerdade, log = console.warn } = deps;
  const removidas = await limpar(repo, agora());
  await garantirCapitais(repo, deps.ibge, log);
  const destinos = await viator.destinos();
  const resumo: Resumo = { cidades: 0, itens: 0, falhas: [], removidas };
  for (let cidade of await repo.listarCidades()) {
    try {
      if (!cidade.viatorDestinoId) {
        const destino = acharDestino(cidade, destinos);
        if (!destino) {
          resumo.falhas.push(`${cidade.id}: sem destino na Viator`);
          continue;
        }
        cidade = { ...cidade, viatorDestinoId: destino.destinationId };
        await repo.salvarCidade(cidade);
      }
      await esperar(PAUSA_VIATOR_MS);
      resumo.itens += await cadastrarAtracoes(cidade, { repo, viator, agora, esperar });
      resumo.cidades++;
    } catch (erro) {
      resumo.falhas.push(`${cidade.id}: ${erro instanceof Error ? erro.message : String(erro)}`);
    }
  }
  await repo.registrarCarga('viator', agora().toISOString());
  return resumo;
}

/** Carga semanal do OSM: pontos de cada cidade, sem duplicar as atrações da Viator. */
export async function cargaOsm(deps: DepsCarga & { overpass: ClienteOverpass }): Promise<Resumo> {
  const { repo, overpass, agora, esperar = esperarDeVerdade, log = console.warn } = deps;
  const removidas = await limpar(repo, agora());
  await garantirCapitais(repo, deps.ibge, log);
  const resumo: Resumo = { cidades: 0, itens: 0, falhas: [], removidas };
  const cidades = await repo.listarCidades();
  for (const [i, cidade] of cidades.entries()) {
    if (i > 0) await esperar(PAUSA_OSM_MS);
    try {
      const raio = cidade.capital ? RAIO_CAPITAL_M : RAIO_CIDADE_M;
      const quando = agora().toISOString();
      const pontos = (await overpass.pontos(cidade.lat, cidade.lon, raio)).flatMap((e) => {
        const p = pontoDoOsm(e, cidade.id, quando);
        return p ? [p] : [];
      });
      const unicos = semDuplicarViator(pontos, await repo.listarAtracoes(cidade.id));
      await repo.substituirPontos(cidade.id, unicos);
      resumo.cidades++;
      resumo.itens += unicos.length;
    } catch (erro) {
      resumo.falhas.push(`${cidade.id}: ${erro instanceof Error ? erro.message : String(erro)}`);
    }
  }
  await repo.registrarCarga('osm', agora().toISOString());
  return resumo;
}
