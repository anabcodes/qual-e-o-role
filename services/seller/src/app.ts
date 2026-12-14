import { HTTPFacilitatorClient, type FacilitatorClient } from '@x402/core/server';
import { CacheDynamo, CacheEmMemoria, type Cache } from './cache.js';
import { nomeDoUserAgent, type ConfigSeller } from './config.js';
import { ClienteHttp, ErroDeFonte } from './http.js';
import { catalogo, ofertaDaRota, type Oferta } from './ofertas.js';
import { Cobranca } from './pagamento.js';
import { clima, ficha, guia, type Entrega } from './produtos.js';
import { json, lerLugar, lerPosicao, type Requisicao, type Resposta } from './requisicao.js';

export interface Dependencias {
  cache?: Cache;
  facilitador?: FacilitatorClient;
  fetch?: typeof fetch;
  agora?: () => Date;
}

export type Seller = (requisicao: Requisicao) => Promise<Resposta>;

/**
 * O seller: o catálogo grátis (RF-20) e as três rotas pagas (RF-18), sem login (RF-22). O pedido
 * é validado antes da cobrança, então um pedido inválido recebe 400, nunca o 402.
 */
export function criarSeller(config: ConfigSeller, dependencias: Dependencias = {}): Seller {
  const agora = dependencias.agora ?? (() => new Date());
  const cache =
    dependencias.cache ??
    (config.tabelaCache ? new CacheDynamo(config.tabelaCache) : new CacheEmMemoria());
  const http = new ClienteHttp({
    userAgent: nomeDoUserAgent(config.contato),
    cache,
    ...(dependencias.fetch ? { fetch: dependencias.fetch } : {}),
    agora: () => agora().getTime(),
  });
  const cobranca = new Cobranca(
    config.payTo,
    dependencias.facilitador ?? new HTTPFacilitatorClient({ url: config.facilitadorUrl }),
  );

  return async (requisicao) => {
    if (requisicao.metodo === 'GET' && requisicao.caminho === '/catalogo') {
      return json(200, catalogo(config.payTo), { 'cache-control': 'public, max-age=300' });
    }
    const oferta = ofertaDaRota(requisicao.caminho);
    if (!oferta) return json(404, { erro: 'Rota não encontrada. Veja GET /catalogo.' });
    if (requisicao.metodo !== 'GET') {
      return json(405, { erro: 'Use GET.' }, { allow: 'GET' });
    }

    const entrega = preparar(oferta, requisicao, http, agora);
    if (typeof entrega === 'string') return json(400, { erro: entrega });
    return cobranca.cobrar(requisicao, async () => {
      try {
        const { status, corpo } = await entrega();
        return json(status, corpo);
      } catch (erro) {
        if (erro instanceof ErroDeFonte) {
          return json(502, { erro: 'A fonte do dado não respondeu agora. Nada foi cobrado.' });
        }
        throw erro;
      }
    });
  };
}

/** Valida o pedido e devolve a função que entrega o dado, ou a mensagem de erro. */
function preparar(
  oferta: Oferta,
  requisicao: Requisicao,
  http: ClienteHttp,
  agora: () => Date,
): (() => Promise<Entrega>) | string {
  if (oferta.id === 'clima') {
    const posicao = lerPosicao(requisicao.query);
    return posicao.ok ? () => clima(http, posicao.valor, agora()) : posicao.erro;
  }
  const lugar = lerLugar(requisicao.query);
  if (!lugar.ok) return lugar.erro;
  const produto = oferta.id === 'ficha' ? ficha : guia;
  return () => produto(http, lugar.valor, agora());
}
