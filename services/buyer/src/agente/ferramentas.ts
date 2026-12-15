import { unidadesParaUsdc } from '@projeto/shared';
import { tool } from '@strands-agents/sdk';
import { z } from 'zod';
import type { PedidoDeCompra, ResultadoDaCompra } from '../carteira/compra.js';
import type { Saldo } from '../carteira/orcamento.js';
import {
  buscarLugares,
  type Contexto,
  localizarPorNome,
  meSurpreenda,
  type Modo,
  periodoDe,
  type Posicao,
  RAIO_POR_MODO,
  type Resultado,
} from '../lugares/busca.js';
import { type Cidade, cidadeQueCobre } from '../lugares/cidade.js';
import type { EstadoDoLugar } from '../lugares/salvos.js';
import { CATEGORIAS, COMPANHIAS, PERIODOS, type Periodo, TIPOS } from '../lugares/tipos.js';
import { aindaVale, type Comprada } from './memoria.js';
import { catalogoParaModelo, entregaParaModelo, horaLocal } from './resumo.js';

/** Limites por tarefa, garantidos no código (RNF-05) e não no prompt. */
export const LIMITES = {
  /** Chamadas de ferramentas, grátis e pagas, somadas. */
  chamadas: 16,
  /** Turnos do modelo (uma chamada ao modelo e as ferramentas que ela pede). */
  turnos: 12,
  /** Perguntas por pedido (RF-04): o agente recomenda antes de perguntar. */
  perguntas: 1,
  /** Lugares mostrados na resposta. */
  lugares: 5,
  /** Lugares que uma busca devolve ao modelo. */
  resultados: 10,
  /** "Quero ir" da pessoa que entram numa busca além dos resultados, se combinam com ela (M10). */
  queroIrAMais: 3,
} as const;

export type IdDaOferta = 'ficha' | 'guia' | 'clima';

const ROTAS: Record<IdDaOferta, string> = {
  ficha: '/lugar/ficha',
  guia: '/lugar/guia',
  clima: '/clima-e-ceu',
};

export function ofertaDaUrl(url: string): IdDaOferta | undefined {
  const caminho = new URL(url).pathname;
  return (Object.keys(ROTAS) as IdDaOferta[]).find((id) => ROTAS[id] === caminho);
}

export interface Pergunta {
  texto: string;
  opcoes: string[];
}

/** Um dado comprado (ou pago sem informação) nesta tarefa, para os cartões da tela. */
export interface Entrega {
  oferta: IdDaOferta;
  url: string;
  lugarId?: string;
  estado: 'comprado' | 'sem_informacao';
  dados: unknown;
}

export interface DependenciasDasFerramentas {
  /** Chama a Lambda de pagamento. O pedido leva só a tarefa e a URL (RF-30). */
  pagar: (pedido: PedidoDeCompra) => Promise<ResultadoDaCompra>;
  catalogo: () => Promise<unknown>;
  saldo: (tarefaId: string) => Promise<Saldo | undefined>;
  sellerUrl: string;
  agora: () => Date;
  sortear?: () => number;
}

/**
 * O que acontece numa tarefa, registrado pelo código: os lugares que as ferramentas devolveram,
 * os escolhidos, a pergunta, os motivos das compras e os dados entregues. A resposta final é
 * montada daqui e do extrato do orçamento, nunca do texto do modelo (RF-27).
 */
export class Sessao {
  readonly vistos = new Map<string, Resultado>();
  mostrados: string[] = [];
  pergunta: Pergunta | undefined;
  perguntas = 0;
  chamadas = 0;
  /** Buscas grátis feitas nesta tarefa (buscar, surpreender e localizar). */
  buscas = 0;
  /** Motivo de cada compra, pela URL, como o agente o declarou ao comprar. */
  readonly motivos = new Map<string, string>();
  readonly entregas: Entrega[] = [];
  /** Dados de pedidos anteriores da conversa usados de novo, sem nova cobrança (M1.1). */
  readonly reaproveitados: Comprada[] = [];
  /**
   * Padrões usados no lugar do que a pessoa não disse (RF-03), pela busca que trouxe cada lugar.
   * A resposta mostra só os padrões dos lugares que aparecem nela.
   */
  readonly padroesDoLugar = new Map<string, readonly string[]>();
  readonly avisos = new Set<string>();
  /** Lugar escolhido pela pessoa como ponto de partida (RF-10). */
  partida: { nome: string; lat: number; lon: number } | undefined;

  constructor(
    readonly tarefaId: string,
    public posicao: Posicao | undefined,
    readonly cidades: readonly Cidade[],
    /** O que pedidos anteriores da conversa já compraram e ainda vale (M1.1). */
    readonly anteriores: readonly Comprada[] = [],
    /** Quero ir e Já fui (M10): o estado de cada lugar salvo pela pessoa, pelo id. */
    readonly salvos: ReadonlyMap<string, EstadoDoLugar> = new Map(),
  ) {}

  /** Os ids dos lugares onde a pessoa já foi. */
  jaFui(): ReadonlySet<string> {
    return new Set([...this.salvos].flatMap(([id, estado]) => (estado === 'ja_fui' ? [id] : [])));
  }

  /** Um dado já comprado antes nesta conversa, pela URL ou pelo lugar, que ainda vale agora. */
  compradaAntes(oferta: IdDaOferta, chave: { url?: string; lugarId?: string }, agora: Date) {
    return this.anteriores.findLast(
      (c) =>
        c.oferta === oferta &&
        ((chave.url !== undefined && c.url === chave.url) ||
          (chave.lugarId !== undefined && c.lugarId === chave.lugarId)) &&
        aindaVale(c, agora),
    );
  }

  /** A cidade coberta onde a pessoa está, se houver. */
  cidadeAtual(): Cidade | undefined {
    if (!this.posicao) return undefined;
    const definicao = cidadeQueCobre(this.posicao);
    return definicao && this.cidades.find((c) => c.id === definicao.id);
  }

  /** Conta uma chamada de ferramenta; devolve falso quando o limite da tarefa já foi usado. */
  contar(): boolean {
    this.chamadas += 1;
    return this.chamadas <= LIMITES.chamadas;
  }
}

const LIMITE_ATINGIDO = {
  estado: 'bloqueado',
  motivo:
    'Limite de chamadas de ferramentas desta tarefa atingido. Responda agora com o que já tem.',
} as const;

const IDS_DOS_TIPOS = TIPOS.map((t) => t.id) as [string, ...string[]];
const MODOS = Object.keys(RAIO_POR_MODO) as [Modo, ...Modo[]];

const NOME_DO_MODO: Record<Modo, string> = {
  a_pe: 'a pé',
  bicicleta: 'de bicicleta',
  carro: 'de carro',
};
const NOME_DO_PERIODO: Record<Periodo, string> = { manha: 'manhã', tarde: 'tarde', noite: 'noite' };

const contextoDaBusca = z.object({
  modo: z.enum(MODOS).optional().describe('Como a pessoa vai. Sem isso: a pé (raio de 2 km).'),
  periodo: z.enum(PERIODOS).optional().describe('Quando. Sem isso: o período de agora.'),
  companhia: z.enum(COMPANHIAS).optional().describe('Com quem a pessoa vai.'),
  grupoGrande: z.boolean().optional().describe('Verdadeiro para grupos de 6 pessoas ou mais.'),
});

/**
 * O que o modelo vê de um lugar: só o necessário para escolher, e se a pessoa salvou o lugar
 * como Quero ir ou Já fui (M10).
 */
function lugarParaModelo(lugar: Resultado, salvos: ReadonlyMap<string, EstadoDoLugar>) {
  const salvo = salvos.get(lugar.id);
  return {
    id: lugar.id,
    nome: lugar.nome,
    tipo: lugar.nomeDoTipo,
    distanciaKm: lugar.distanciaKm,
    arLivre: lugar.arLivre,
    ...(salvo !== undefined && { salvo }),
  };
}

/**
 * Os melhores resultados da busca e, depois deles, os "Quero ir" da pessoa que também combinam
 * com a busca (no raio, no tipo e no período), para o agente poder sugerir o que ela quer
 * conhecer mesmo quando o lugar não ficou entre os primeiros (M10).
 */
export function comOsQueroIr(
  ordenados: readonly Resultado[],
  salvos: ReadonlyMap<string, EstadoDoLugar>,
): Resultado[] {
  const primeiros = ordenados.slice(0, LIMITES.resultados);
  const aMais = ordenados
    .slice(LIMITES.resultados)
    .filter((l) => salvos.get(l.id) === 'quero_ir')
    .slice(0, LIMITES.queroIrAMais);
  return [...primeiros, ...aMais];
}

function usdc(unidades: number): string {
  return unidadesParaUsdc(BigInt(unidades));
}

function saldoParaModelo(saldo: Saldo | undefined) {
  return saldo && { teto: usdc(saldo.teto), disponivel: usdc(saldo.disponivel) };
}

/** Coordenada da pessoa com 2 casas (cerca de 1 km), que basta para o clima (RNF-06). */
function aproximar(posicao: Posicao): Posicao {
  return { lat: Math.round(posicao.lat * 100) / 100, lon: Math.round(posicao.lon * 100) / 100 };
}

interface BloqueioDaFerramenta {
  estado: 'bloqueado';
  motivo: string;
}

/** As ferramentas do agente para uma tarefa. Todas as regras de gasto e limite ficam aqui. */
export function criarFerramentas(sessao: Sessao, dependencias: DependenciasDasFerramentas) {
  const ondeBuscar = (): { cidade: Cidade; posicao: Posicao } | BloqueioDaFerramenta => {
    if (!sessao.posicao) {
      return {
        estado: 'bloqueado',
        motivo:
          'Localização desconhecida. Use localizar_por_nome se a pessoa disse de onde sai; se ' +
          'não, pergunte "De onde você quer sair?" com perguntar.',
      };
    }
    const cidade = sessao.cidadeAtual();
    if (!cidade) {
      sessao.avisos.add('Sua localização está fora das cidades cobertas pelo app.');
      return {
        estado: 'bloqueado',
        motivo: 'A localização está fora das cidades cobertas. Avise a pessoa.',
      };
    }
    return { cidade, posicao: sessao.posicao };
  };

  const contexto = (
    entrada: z.infer<typeof contextoDaBusca>,
    posicao: Posicao,
  ): { filtro: Contexto; padroes: string[] } => {
    const periodo = entrada.periodo ?? periodoDe(dependencias.agora());
    const padroes = [
      ...(entrada.modo === undefined ? [`a pé (até ${String(RAIO_POR_MODO.a_pe)} km)`] : []),
      ...(entrada.periodo === undefined ? [`agora (${NOME_DO_PERIODO[periodo]})`] : []),
    ];
    const filtro: Contexto = {
      posicao,
      periodo,
      ...(entrada.modo !== undefined && { modo: entrada.modo }),
      ...(entrada.companhia !== undefined && { companhia: entrada.companhia }),
      ...(entrada.grupoGrande !== undefined && { grupoGrande: entrada.grupoGrande }),
    };
    return { filtro, padroes };
  };

  /** Guarda os lugares devolvidos e, se vieram de uma busca, os padrões que ela supôs. */
  const registrar = (lugares: readonly Resultado[], padroes?: readonly string[]) => {
    for (const lugar of lugares) {
      sessao.vistos.set(lugar.id, lugar);
      if (padroes) sessao.padroesDoLugar.set(lugar.id, padroes);
    }
  };

  const buscar = tool({
    name: 'buscar_lugares',
    description:
      'Grátis. Busca lugares perto da pessoa, no raio do modo (a pé 2 km, bicicleta 5 km, carro ' +
      '10 km), ordenados pelo que combina com o período e a companhia. Filtre por categoria ou ' +
      'por tipos. O banco não tem horário de funcionamento.',
    inputSchema: contextoDaBusca.extend({
      categoria: z.enum(CATEGORIAS).optional().describe('Categoria do rolê.'),
      tipos: z.array(z.enum(IDS_DOS_TIPOS)).max(10).optional().describe('Tipos de lugar.'),
    }),
    callback: (entrada) => {
      if (!sessao.contar()) return LIMITE_ATINGIDO;
      sessao.buscas += 1;
      const onde = ondeBuscar();
      if ('estado' in onde) return onde;
      const { filtro, padroes } = contexto(entrada, onde.posicao);
      const lugares = comOsQueroIr(
        buscarLugares(onde.cidade, {
          ...filtro,
          ...(entrada.categoria !== undefined && { categoria: entrada.categoria }),
          ...(entrada.tipos !== undefined && { tipos: entrada.tipos }),
          limite: Number.MAX_SAFE_INTEGER,
        }),
        sessao.salvos,
      );
      registrar(lugares, padroes);
      const modo = filtro.modo ?? 'a_pe';
      return {
        raioKm: RAIO_POR_MODO[modo],
        modo: NOME_DO_MODO[modo],
        lugares: lugares.map((l) => lugarParaModelo(l, sessao.salvos)),
        ...(lugares.length === 0 && {
          dica: 'Nenhum lugar no raio. Tente outro tipo, outra categoria ou um modo com raio maior.',
        }),
      };
    },
  });

  const surpreender = tool({
    name: 'me_surpreenda',
    description:
      'Grátis. Sorteia, no raio, um lugar de um tipo raro na cidade. Use quando a pessoa pedir ' +
      'para ser surpreendida ou não souber o que quer.',
    inputSchema: contextoDaBusca,
    callback: (entrada) => {
      if (!sessao.contar()) return LIMITE_ATINGIDO;
      sessao.buscas += 1;
      const onde = ondeBuscar();
      if ('estado' in onde) return onde;
      const { filtro, padroes } = contexto(entrada, onde.posicao);
      // A surpresa é um lugar novo para a pessoa: um "Já fui" só sai se não houver outro (M10).
      const lugar = meSurpreenda(onde.cidade, filtro, dependencias.sortear, sessao.jaFui());
      if (!lugar) return { lugar: null, dica: 'Nada no raio. Tente um modo com raio maior.' };
      registrar([lugar], padroes);
      return { lugar: lugarParaModelo(lugar, sessao.salvos) };
    },
  });

  const localizar = tool({
    name: 'localizar_por_nome',
    description:
      'Grátis. Procura, pelo nome, um lugar das cidades cobertas para usar como ponto de partida ' +
      '("perto do Parque das Nações"). Achou um: a localização passa a ser esse lugar. Achou ' +
      'vários: pergunte qual com perguntar. Não achou: peça outro nome ou que a pessoa marque ' +
      'no mapa pelo botão "Mudar localização".',
    inputSchema: z.object({ nome: z.string().min(3).max(120).describe('Nome do lugar.') }),
    callback: ({ nome }) => {
      if (!sessao.contar()) return LIMITE_ATINGIDO;
      sessao.buscas += 1;
      const achados = sessao.cidades.map((cidade) => localizarPorNome(cidade, nome));
      const opcoes = achados.flatMap((a) =>
        a.status === 'um' ? [a.lugar] : a.status === 'varios' ? a.opcoes : [],
      );
      registrar(opcoes);
      const [unico] = opcoes;
      if (opcoes.length === 1 && unico) {
        sessao.posicao = { lat: unico.lat, lon: unico.lon };
        sessao.partida = { nome: unico.nome, lat: unico.lat, lon: unico.lon };
        return {
          status: 'um',
          partida: { id: unico.id, nome: unico.nome, tipo: unico.nomeDoTipo },
        };
      }
      if (opcoes.length === 0) return { status: 'nenhum' };
      return {
        status: 'varios',
        opcoes: opcoes.map((o) => ({ id: o.id, nome: o.nome, tipo: o.nomeDoTipo })),
      };
    },
  });

  const verCatalogo = tool({
    name: 'ver_catalogo',
    description:
      'Grátis. Mostra as ofertas pagas do seller (preço, o que entregam, cobertura) e o saldo ' +
      'desta tarefa.',
    inputSchema: z.object({}),
    callback: async () => {
      if (!sessao.contar()) return LIMITE_ATINGIDO;
      const saldo = saldoParaModelo(await dependencias.saldo(sessao.tarefaId));
      try {
        const ofertas = catalogoParaModelo(await dependencias.catalogo());
        return { ofertas: ofertas as never, saldo: saldo ?? null };
      } catch {
        return { estado: 'falhou', motivo: 'O catálogo não respondeu.', saldo: saldo ?? null };
      }
    },
  });

  /** Devolve um dado de um pedido anterior da conversa, sem pagar de novo. */
  const reaproveitar = (oferta: IdDaOferta, anterior: Comprada) => {
    if (!sessao.reaproveitados.includes(anterior)) sessao.reaproveitados.push(anterior);
    return {
      estado: 'ja_comprado',
      motivo:
        `Comprado num pedido anterior desta conversa (consulta das ` +
        `${horaLocal(anterior.consultadoEm)}). Sem nova cobrança.`,
      dados: entregaParaModelo(oferta, anterior.dados) as never,
    };
  };

  const comprar = async (oferta: IdDaOferta, lugarId: string | undefined, motivo: string) => {
    if (!sessao.contar()) return LIMITE_ATINGIDO;
    const agora = dependencias.agora();
    const destino = new URL(ROTAS[oferta], dependencias.sellerUrl);
    let lugar: Resultado | undefined;
    if (lugarId === undefined) {
      if (oferta !== 'clima' || !sessao.posicao) {
        return { estado: 'bloqueado', motivo: 'Informe o id de um lugar devolvido pela busca.' };
      }
      const perto = aproximar(sessao.posicao);
      destino.searchParams.set('lat', perto.lat.toString());
      destino.searchParams.set('lon', perto.lon.toString());
    } else {
      lugar = sessao.vistos.get(lugarId);
      if (!lugar) {
        // Um lugar de um pedido anterior: o dado já comprado vale, sem buscar de novo.
        const anterior = sessao.compradaAntes(oferta, { lugarId }, agora);
        if (anterior) return reaproveitar(oferta, anterior);
        return {
          estado: 'bloqueado',
          motivo: 'Lugar desconhecido nesta tarefa: use um id devolvido pelas ferramentas grátis.',
        };
      }
      if (oferta !== 'clima') destino.searchParams.set('nome', lugar.nome);
      // O seller arredonda para 4 casas antes de chamar a MET Norway (termos de uso).
      const lat = oferta === 'clima' ? Math.round(lugar.lat * 1e4) / 1e4 : lugar.lat;
      const lon = oferta === 'clima' ? Math.round(lugar.lon * 1e4) / 1e4 : lugar.lon;
      destino.searchParams.set('lat', lat.toString());
      destino.searchParams.set('lon', lon.toString());
    }

    const url = destino.href;
    const anterior = sessao.entregas.find((e) => e.url === url);
    if (anterior) {
      return {
        estado: 'ja_comprado',
        motivo: 'Já comprado nesta tarefa.',
        dados: entregaParaModelo(oferta, anterior.dados) as never,
      };
    }
    const compradaAntes = sessao.compradaAntes(
      oferta,
      { url, ...(lugar && { lugarId: lugar.id }) },
      agora,
    );
    if (compradaAntes) return reaproveitar(oferta, compradaAntes);
    if (!sessao.motivos.has(url)) sessao.motivos.set(url, motivo);

    let resultado: ResultadoDaCompra;
    try {
      resultado = await dependencias.pagar({ tarefaId: sessao.tarefaId, url });
    } catch {
      return { estado: 'falhou', motivo: 'A carteira não respondeu. Siga sem este dado.' };
    }
    const saldo = saldoParaModelo(resultado.saldo) ?? null;
    switch (resultado.estado) {
      case 'comprado':
      case 'sem_informacao':
        sessao.entregas.push({
          oferta,
          url,
          ...(lugar && { lugarId: lugar.id }),
          estado: resultado.estado,
          dados: resultado.dados,
        });
        return resultado.estado === 'comprado'
          ? {
              estado: 'comprado',
              valor: resultado.valor,
              dados: entregaParaModelo(oferta, resultado.dados) as never,
              saldo,
            }
          : { estado: 'sem_informacao', motivo: resultado.motivo, saldo };
      case 'bloqueado':
      case 'falhou':
        return { estado: resultado.estado, motivo: resultado.motivo, saldo };
    }
  };

  const motivo = z
    .string()
    .min(5)
    .max(200)
    .describe('Numa frase: o que esta compra pode mudar na resposta.');
  const lugarId = z
    .string()
    .min(1)
    .max(100)
    .describe('Id do lugar, como as ferramentas grátis devolveram.');

  const comprarFicha = tool({
    name: 'comprar_ficha',
    description:
      'Pago (veja o preço no catálogo). Ficha do Wikidata: o que o lugar é, desde quando existe, ' +
      'se é patrimônio, site oficial, se tem artigo na Wikipedia e uma foto. Ampla e barata.',
    inputSchema: z.object({ lugarId, motivo }),
    callback: (entrada) => comprar('ficha', entrada.lugarId, entrada.motivo),
  });

  const comprarGuia = tool({
    name: 'comprar_guia',
    description:
      'Pago (veja o preço no catálogo). Guia da Wikipedia: resumo, o que há para ver e fazer e ' +
      'até 3 fotos. Só para lugares conhecidos, com artigo na Wikipedia.',
    inputSchema: z.object({ lugarId, motivo }),
    callback: (entrada) => comprar('guia', entrada.lugarId, entrada.motivo),
  });

  const comprarClima = tool({
    name: 'comprar_clima',
    description:
      'Pago (veja o preço no catálogo). Chuva e temperatura por hora nas próximas 12 h, pôr do ' +
      'sol e fase da lua, da MET Norway. Sem lugarId, usa a região da pessoa.',
    inputSchema: z.object({ lugarId: lugarId.optional(), motivo }),
    callback: (entrada) => comprar('clima', entrada.lugarId, entrada.motivo),
  });

  const mostrar = tool({
    name: 'mostrar_lugares',
    description:
      `Grátis. Escolhe os lugares (de 1 a ${String(LIMITES.lugares)}, do melhor para o pior) que ` +
      'aparecem como cartões na resposta. Use só ids devolvidos pelas ferramentas.',
    inputSchema: z.object({ ids: z.array(z.string().min(1).max(100)).min(1).max(LIMITES.lugares) }),
    callback: ({ ids }) => {
      if (!sessao.contar()) return LIMITE_ATINGIDO;
      const desconhecidos = ids.filter((id) => !sessao.vistos.has(id));
      if (desconhecidos.length > 0) {
        return {
          estado: 'bloqueado',
          motivo: `Ids que nenhuma ferramenta devolveu: ${desconhecidos.join(', ')}.`,
        };
      }
      sessao.mostrados = [...new Set(ids)];
      return { estado: 'ok', mostrados: sessao.mostrados.length };
    },
  });

  const perguntar = tool({
    name: 'perguntar',
    description:
      'Grátis. Faz uma pergunta à pessoa com opções clicáveis (ela também pode escrever). Uma ' +
      'por pedido. Antes de recomendar, só para a localização, para escolher entre lugares com ' +
      'o mesmo nome ou para chuva num pedido ao ar livre. Depois de recomendar, chamada junto ' +
      'com mostrar_lugares, para afinar a busca.',
    inputSchema: z.object({
      pergunta: z.string().min(3).max(200),
      opcoes: z.array(z.string().min(1).max(60)).min(2).max(6),
    }),
    callback: ({ pergunta, opcoes }) => {
      if (!sessao.contar()) return LIMITE_ATINGIDO;
      if (sessao.perguntas >= LIMITES.perguntas) {
        return {
          estado: 'bloqueado',
          motivo: 'Limite de perguntas atingido. Recomende com o que já sabe e diga o que supôs.',
        };
      }
      sessao.perguntas += 1;
      sessao.pergunta = { texto: pergunta, opcoes };
      return {
        estado: 'ok',
        instrucao:
          'A pergunta vai para a tela com as opções, depois dos lugares. Se você mostrou lugares, ' +
          'escreva agora a recomendação, sem repetir a pergunta. Se não, termine com uma frase curta.',
      };
    },
  });

  return [
    buscar,
    surpreender,
    localizar,
    verCatalogo,
    comprarFicha,
    comprarGuia,
    comprarClima,
    mostrar,
    perguntar,
  ];
}
