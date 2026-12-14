import { readFileSync } from 'node:fs';
import { vi } from 'vitest';
import { catalogo } from '../../../seller/src/ofertas.js';
import { CENARIOS, GRAVADO_EM } from '../../../seller/test/ajuda.js';
import type { Passo } from './roteiro.js';
import { Roteiro } from './roteiro.js';
import { comprar, type PedidoDeCompra } from '../../src/carteira/compra.js';
import { carteiraKms } from '../../src/carteira/kms.js';
import { OrcamentoEmMemoria } from '../../src/carteira/orcamento.js';
import type { DependenciasDoAgente } from '../../src/agente/tarefa.js';
import { lerCidade } from '../../src/lugares/arquivo.js';
import type { Cidade } from '../../src/lugares/cidade.js';
import { kmsFalso } from '../carteira/kms-falso.js';
import {
  facilitadorQueConfere,
  PAY_TO,
  SELLER,
  sellerNaMemoria,
} from '../carteira/seller-na-memoria.js';

export const TAREFA = 'tarefa-agente-0001';

/**
 * O recorte real de Campo Grande (P5) mais os dois lugares das gravações do seller (P6), com o
 * nome e a coordenada do Wikidata, para as compras baterem com as respostas gravadas.
 */
export const PARQUE = 'teste-parque';
export const HORTO = 'teste-horto';
const recorte = lerCidade(
  readFileSync(new URL('../fixtures/campo-grande-ms-recorte.json.gz', import.meta.url)),
);
export const CIDADE: Cidade = {
  ...recorte,
  lugares: [
    ...recorte.lugares,
    {
      id: PARQUE,
      nome: CENARIOS.parque.nome,
      tipo: 'parque',
      ...CENARIOS.parque.posicao,
      fontes: [],
    },
    {
      id: HORTO,
      nome: CENARIOS.semArtigo.nome,
      tipo: 'parque',
      ...CENARIOS.semArtigo.posicao,
      fontes: [],
    },
  ],
};

/** A cerca de 1,8 km do parque: a pé, ele entra no raio de 2 km. */
export const PERTO_DO_PARQUE = { lat: -20.46, lon: -54.56 };
/** Avenida Paulista, em São Paulo: fora das cidades cobertas. */
export const FORA_DA_COBERTURA = { lat: -23.5614, lon: -46.6559 };

/**
 * Monta o agente com o modelo roteirizado e a compra de verdade do P7: orçamento na memória,
 * carteira com chave descartável e o seller do P6 na memória, com as fontes gravadas.
 */
export async function montar(passos: Passo[], opcoes: { teto?: number } = {}) {
  const orcamento = new OrcamentoEmMemoria();
  if (opcoes.teto !== undefined) await orcamento.definirTeto(opcoes.teto);
  await orcamento.abrir(TAREFA, GRAVADO_EM);
  const falso = kmsFalso();
  const { facilitador } = facilitadorQueConfere();
  const { buscar } = sellerNaMemoria(facilitador);

  const pedidosDeCompra: PedidoDeCompra[] = [];
  const pagar = vi.fn((pedido: PedidoDeCompra) => {
    pedidosDeCompra.push(pedido);
    return comprar(pedido, {
      orcamento,
      carteira: () => carteiraKms(falso.kms, 'chave-teste'),
      regras: { sellers: [SELLER], payTo: PAY_TO },
      fetch: buscar,
      agora: () => GRAVADO_EM,
    });
  });

  const modelo = new Roteiro(passos);
  const dependencias: DependenciasDoAgente = {
    modelo,
    cidades: () => Promise.resolve([CIDADE]),
    pagar,
    catalogo: () => Promise.resolve(catalogo(PAY_TO)),
    saldo: (id) => orcamento.saldo(id),
    extrato: (id) => orcamento.extrato(id),
    sellerUrl: SELLER,
    agora: () => GRAVADO_EM,
    sortear: () => 0,
  };
  return { dependencias, modelo, orcamento, pagar, pedidosDeCompra };
}
