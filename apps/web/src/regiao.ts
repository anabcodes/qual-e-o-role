import { CIDADES, cidadeQueCobre } from '../../../services/buyer/src/lugares/cidade.js';
import type { Posicao } from './tipos.js';

/** A mesma lista de cidades que o agente usa (RF-17): fora dela, o app avisa. */
export function estaCoberta(posicao: Posicao): boolean {
  return cidadeQueCobre(posicao) !== undefined;
}

const [PRIMEIRA] = CIDADES;
if (!PRIMEIRA) throw new Error('Nenhuma cidade coberta.');

/** Nome da cidade coberta, para os textos ("Campo Grande (MS)"). */
export const NOME_DA_CIDADE = PRIMEIRA.nome;

/** Centro do retângulo da cidade: onde o mapa abre quando ainda não há posição. */
export const CENTRO_DA_CIDADE: Posicao = {
  lat: (PRIMEIRA.bbox.sul + PRIMEIRA.bbox.norte) / 2,
  lon: (PRIMEIRA.bbox.oeste + PRIMEIRA.bbox.leste) / 2,
};
