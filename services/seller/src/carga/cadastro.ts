import type { Cidade, Repositorio } from '../banco/repositorio.js';
import { normalizarNome } from '../dominio/geo.js';
import type { ClienteViator } from '../integracoes/viator.js';

/** Até 30 atrações por cidade (RF08), as mais bem avaliadas. */
export const ATRACOES_POR_CIDADE = 30;
/** Pausa entre chamadas à Viator, para não pesar na API (RNF14). */
export const PAUSA_VIATOR_MS = 1_000;

export const esperarDeVerdade = (ms: number): Promise<void> =>
  new Promise((r) => setTimeout(r, ms));

/** Id estável da cidade: nome sem acento, com hífens, e a UF. Ex.: `rio-de-janeiro-rj`. */
export function cidadeId(nome: string, uf: string): string {
  return `${normalizarNome(nome).replaceAll(' ', '-')}-${uf.toLowerCase()}`;
}

export interface DepsCadastro {
  repo: Repositorio;
  viator: ClienteViator;
  agora: () => Date;
  esperar?: ((ms: number) => Promise<void>) | undefined;
}

/**
 * Busca as atrações da cidade na Viator e guarda só o catálogo (sem agenda). Detalhes e
 * coordenadas só são pedidos para atrações novas, para gastar o mínimo de chamadas.
 */
export async function cadastrarAtracoes(cidade: Cidade, deps: DepsCadastro): Promise<number> {
  const { repo, viator, agora, esperar = esperarDeVerdade } = deps;
  if (!cidade.viatorDestinoId) return 0;
  const produtos = await viator.buscarProdutos(cidade.viatorDestinoId, ATRACOES_POR_CIDADE);
  for (const p of produtos) {
    const existente = await repo.obterAtracao(p.productCode);
    let detalhes = existente
      ? { faixas: existente.faixas, lat: existente.lat, lon: existente.lon }
      : { faixas: [] as string[], lat: null as number | null, lon: null as number | null };
    if (!existente) {
      await esperar(PAUSA_VIATOR_MS);
      const produto = await viator.produto(p.productCode);
      const ref = produto.logistics?.start[0]?.location.ref;
      const centro = ref ? await viator.coordenadas(ref) : null;
      detalhes = {
        faixas: produto.pricingInfo?.ageBands.map((b) => b.ageBand) ?? [],
        lat: centro?.lat ?? null,
        lon: centro?.lon ?? null,
      };
    }
    const preco = p.pricing?.summary?.fromPrice;
    await repo.salvarAtracao({
      codigo: p.productCode,
      cidadeId: cidade.id,
      nome: p.title,
      ...detalhes,
      link: p.productUrl,
      avaliacoes: p.reviews?.totalReviews ?? 0,
      aPartirDe: preco === undefined ? null : { valor: preco, moeda: p.pricing?.currency ?? 'BRL' },
      atualizadoEm: agora().toISOString(),
    });
  }
  return produtos.length;
}
