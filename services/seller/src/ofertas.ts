import { REDE_X402, USDC_BASE_SEPOLIA, usdcParaUnidades } from '@projeto/shared';

/**
 * As três ofertas pagas do seller (RF-18) e o que o catálogo grátis publica sobre cada uma (RF-20).
 * O preço sai daqui para o 402 e para o catálogo, então os dois nunca divergem.
 */
export interface Oferta {
  id: 'ficha' | 'guia' | 'clima';
  rota: '/lugar/ficha' | '/lugar/guia' | '/clima-e-ceu';
  /** Preço em USDC de teste, em texto ("0.01"). */
  preco: string;
  nome: string;
  entrega: string;
  cobertura: string;
  atualizacao: string;
  parametros: Record<string, string>;
  fontes: readonly string[];
  concorreCom?: Oferta['id'];
}

const PARAMETROS_DO_LUGAR = {
  nome: 'nome do lugar, como aparece na busca grátis',
  lat: 'latitude do lugar (graus decimais)',
  lon: 'longitude do lugar (graus decimais)',
};

export const OFERTAS: readonly Oferta[] = [
  {
    id: 'ficha',
    rota: '/lugar/ficha',
    preco: '0.01',
    nome: 'Ficha do lugar',
    entrega:
      'Ficha objetiva do Wikidata: o que é o lugar, desde quando existe, se é patrimônio, site ' +
      'oficial, se há artigo na Wikipedia e uma foto com autor e licença.',
    cobertura: 'Ampla: qualquer lugar com item no Wikidata e coordenada até 5 km da informada.',
    atualizacao: 'Consulta na hora (com cache de até 1 dia).',
    parametros: PARAMETROS_DO_LUGAR,
    fontes: ['Wikidata (CC0)', 'Wikimedia Commons (licença de cada foto)'],
    concorreCom: 'guia',
  },
  {
    id: 'guia',
    rota: '/lugar/guia',
    preco: '0.03',
    nome: 'Guia do lugar',
    entrega:
      'Guia da Wikipedia em português: resumo do lugar, trechos das seções (o que há para ver e ' +
      'fazer, história) e até 3 fotos do Wikimedia Commons, cada uma com autor e licença.',
    cobertura: 'Estreita: só lugares com artigo na Wikipedia em português.',
    atualizacao: 'Consulta na hora (com cache de até 1 dia).',
    parametros: PARAMETROS_DO_LUGAR,
    fontes: ['Wikipedia em português (CC BY-SA 4.0)', 'Wikimedia Commons (licença de cada foto)'],
    concorreCom: 'ficha',
  },
  {
    id: 'clima',
    rota: '/clima-e-ceu',
    preco: '0.02',
    nome: 'Clima e céu',
    entrega:
      'Chuva e temperatura por hora nas próximas 12 h, nascer e pôr do sol e fase da lua para a ' +
      'posição informada.',
    cobertura: 'Qualquer coordenada; previsão de até 9 dias.',
    atualizacao: 'Conforme o cabeçalho Expires da MET Norway.',
    parametros: {
      lat: 'latitude (graus decimais; usamos até 4 casas)',
      lon: 'longitude (graus decimais; usamos até 4 casas)',
    },
    fontes: ['MET Norway (NLOD 2.0 e CC BY 4.0)'],
  },
];

/** Nome e versão do contrato do USDC na Base Sepolia, usados na assinatura EIP-712. */
export const DOMINIO_USDC = { name: 'USDC', version: '2' } as const;

/** Tempo máximo, em segundos, para o pagamento ser liquidado depois de assinado. */
export const PRAZO_DO_PAGAMENTO_S = 120;

export function ofertaDaRota(rota: string): Oferta | undefined {
  return OFERTAS.find((o) => o.rota === rota);
}

/** O catálogo grátis (RF-20): preço, rede, ativo, destinatário, cobertura e atualização. */
export function catalogo(payTo: string): unknown {
  return {
    servico: 'Qual é o rolê? · seller',
    protocolo: 'x402 v2',
    rede: REDE_X402,
    ativo: { simbolo: 'USDC', contrato: USDC_BASE_SEPOLIA, decimais: 6 },
    payTo,
    ofertas: OFERTAS.map((o) => ({
      id: o.id,
      metodo: 'GET',
      rota: o.rota,
      nome: o.nome,
      preco: { usdc: o.preco, unidades: usdcParaUnidades(o.preco).toString() },
      entrega: o.entrega,
      cobertura: o.cobertura,
      atualizacao: o.atualizacao,
      parametros: o.parametros,
      fontes: o.fontes,
      ...(o.concorreCom ? { concorreCom: o.concorreCom } : {}),
    })),
    semInformacao:
      'Quando a fonte não tem o dado, a rota responde 404 e o pagamento não é liquidado (RF-23).',
  };
}
