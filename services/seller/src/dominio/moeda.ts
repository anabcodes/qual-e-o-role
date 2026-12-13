import type { Preco } from '@roteiro/shared';
import type { ClientePtax } from '../integracoes/ptax.js';

/** Converte para reais pela PTAX (RNF11). Em reais, só arredonda. */
export async function emReais(
  valor: number,
  moeda: string,
  ptax: Pick<ClientePtax, 'cotacao'>,
  hoje: Date,
): Promise<Preco> {
  if (moeda === 'BRL')
    return { valor: Math.round(valor * 100) / 100, moeda: 'BRL', convertido: false };
  const cotacao = await ptax.cotacao(moeda, hoje);
  return { valor: Math.round(valor * cotacao.reais * 100) / 100, moeda: 'BRL', convertido: true };
}
