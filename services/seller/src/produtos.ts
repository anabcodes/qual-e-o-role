import type { ClienteHttp } from './http.js';
import type { Posicao } from './geo.js';
import type { Foto } from './fontes/commons.js';
import { climaECeu } from './fontes/metno.js';
import { identificarItem, linkDoItem, montarFicha } from './fontes/wikidata.js';
import { montarGuia } from './fontes/wikipedia.js';

/** O que a rota entrega: o dado (200) ou "não há informação" (404, sem cobrança, RF-23). */
export interface Entrega {
  status: 200 | 404;
  corpo: Record<string, unknown>;
}

export interface PedidoDeLugar {
  nome: string;
  posicao: Posicao;
}

interface Credito {
  fonte: string;
  licenca: string;
  url: string;
  aviso?: string;
}

function semInformacao(motivo: string, consultadoEm: Date): Entrega {
  return {
    status: 404,
    corpo: { encontrado: false, motivo, consultadoEm: consultadoEm.toISOString() },
  };
}

function entregue(dados: unknown, creditos: Credito[], consultadoEm: Date): Entrega {
  return {
    status: 200,
    corpo: { encontrado: true, consultadoEm: consultadoEm.toISOString(), dados, creditos },
  };
}

function creditosDasFotos(fotos: readonly Foto[]): Credito[] {
  return fotos.map((f) => ({
    fonte: `Wikimedia Commons, foto de ${f.autor}`,
    licenca: f.licenca,
    url: f.pagina,
  }));
}

/** Ficha do lugar (0,01): Wikidata e, se houver, uma foto do Commons. */
export async function ficha(
  http: ClienteHttp,
  pedido: PedidoDeLugar,
  agora: Date,
): Promise<Entrega> {
  const item = await identificarItem(http, pedido.nome, pedido.posicao);
  if (!item) {
    return semInformacao('Nenhum item do Wikidata com esse nome perto dessa posição.', agora);
  }
  const dados = await montarFicha(http, item);
  return entregue(
    dados,
    [
      { fonte: 'Wikidata', licenca: 'CC0 1.0', url: linkDoItem(dados.wikidata) },
      ...creditosDasFotos(dados.foto ? [dados.foto] : []),
    ],
    agora,
  );
}

/** Guia do lugar (0,03): artigo da Wikipedia em português e até 3 fotos do Commons. */
export async function guia(
  http: ClienteHttp,
  pedido: PedidoDeLugar,
  agora: Date,
): Promise<Entrega> {
  const item = await identificarItem(http, pedido.nome, pedido.posicao);
  if (!item) {
    return semInformacao('Nenhum item do Wikidata com esse nome perto dessa posição.', agora);
  }
  const dados = await montarGuia(http, item);
  if (!dados) {
    return semInformacao('O lugar não tem artigo na Wikipedia em português.', agora);
  }
  return entregue(
    dados,
    [
      {
        fonte: `Wikipedia, artigo "${dados.titulo}"`,
        licenca: 'CC BY-SA 4.0',
        url: dados.artigo,
        aviso: 'Trechos resumidos do artigo; o texto entregue continua sob CC BY-SA 4.0.',
      },
      ...creditosDasFotos(dados.fotos),
    ],
    agora,
  );
}

/** Clima e céu (0,02): previsão, sol e lua da MET Norway. */
export async function clima(http: ClienteHttp, posicao: Posicao, agora: Date): Promise<Entrega> {
  const dados = await climaECeu(http, posicao, agora);
  if (dados.horas.length === 0) {
    return semInformacao('A MET Norway não tem previsão para as próximas horas.', agora);
  }
  return entregue(
    dados,
    [
      {
        fonte: 'Dados da MET Norway',
        licenca: 'NLOD 2.0 e CC BY 4.0',
        url: 'https://api.met.no/doc/License',
        aviso: 'Dados processados pelo Qual é o rolê? (resumo das próximas 12 h).',
      },
    ],
    agora,
  );
}
