import { unidadesParaUsdc } from '@projeto/shared';
import {
  AfterToolCallEvent,
  Agent,
  BeforeToolCallEvent,
  type MessageData,
  type Model,
  type ToolResultBlock,
} from '@strands-agents/sdk';
import type { EstadoDaCompra, Extrato } from '../carteira/orcamento.js';
import { periodoDe, type Posicao, type Resultado } from '../lugares/busca.js';
import { type Cidade, cidadeQueCobre } from '../lugares/cidade.js';
import type { LugarDaLista } from '../lugares/lista.js';
import {
  criarFerramentas,
  type DependenciasDasFerramentas,
  type IdDaOferta,
  LIMITES,
  ofertaDaUrl,
  type Pergunta,
  Sessao,
} from './ferramentas.js';
import { type Comprada, consultadoEm } from './memoria.js';
import { type Passo, passoAoChamar, passoAoTerminar, Progresso } from './progresso.js';
import { MENSAGEM_FORA_DO_ESCOPO, promptDeSistema } from './prompt.js';

/** Uma fala anterior da conversa, para o agente entender respostas como "a segunda opção". */
export interface Fala {
  papel: 'pessoa' | 'agente';
  texto: string;
}

/** O pedido de uma tarefa, como a api (P9) manda para a Lambda do agente. */
export interface PedidoDaTarefa {
  tarefaId: string;
  mensagem: string;
  /** Usada só durante a tarefa; não é gravada (RNF-06). */
  posicao?: Posicao;
  historico?: Fala[];
  /** Dados comprados em pedidos anteriores da conversa, lidos pela api do DynamoDB (M1.1). */
  compradas?: Comprada[];
  /** Quero ir e Já fui (M10): a lista de Meus lugares da pessoa, lida pela api. */
  salvos?: LugarDaLista[];
}

export interface DependenciasDoAgente extends DependenciasDasFerramentas {
  modelo: Model;
  /** Os arquivos das cidades cobertas, lidos uma vez por instância. */
  cidades: () => Promise<readonly Cidade[]>;
  extrato: (tarefaId: string) => Promise<Extrato | undefined>;
  /** Recebe os tokens e as chamadas ao modelo de cada tarefa, para acompanhar o custo. */
  registrarUso?: (uso: UsoDoModelo) => void;
  /** Grava os passos na tarefa enquanto ela roda, para a tela mostrar (M17). */
  registrarPassos?: (tarefaId: string, passos: Passo[]) => Promise<void>;
}

/** Tokens e chamadas ao modelo numa tarefa. Não leva o texto da pessoa nem a posição. */
export interface UsoDoModelo {
  tarefaId: string;
  chamadas: number;
  entrada: number;
  saida: number;
  lidosDoCache: number;
  gravadosNoCache: number;
}

export interface LugarDaResposta extends Resultado {
  ficha?: unknown;
  guia?: unknown;
  clima?: unknown;
}

export interface CompraDaResposta {
  oferta: IdDaOferta | 'outra';
  lugar?: string;
  valor: string;
  estado: EstadoDaCompra;
  transacao?: string;
  /** O que a compra podia mudar, como o agente declarou ao comprar. */
  motivo?: string;
  em: string;
}

export interface BloqueioDaResposta {
  oferta: IdDaOferta | 'outra';
  lugar?: string;
  valor?: string;
  motivo: string;
  em: string;
}

/**
 * A resposta de uma tarefa (RF-27). Só `texto` vem do modelo; o resto é do código: os lugares
 * vêm das ferramentas grátis, os dados das compras, e as compras, os bloqueios e o total vêm
 * do extrato do orçamento.
 */
export interface Resposta {
  texto: string;
  foraDoEscopo: boolean;
  pergunta?: Pergunta;
  lugares: LugarDaResposta[];
  /** Clima comprado para a região da pessoa, sem um lugar. */
  climaDaRegiao?: unknown;
  /** Lugar que passou a ser o ponto de partida (RF-10). */
  partida?: { nome: string; lat: number; lon: number };
  /** O que o agente supôs no lugar do que a pessoa não disse (RF-03). */
  padroes: string[];
  avisos: string[];
  compras: CompraDaResposta[];
  bloqueios: BloqueioDaResposta[];
  /** Em USDC de teste: gasto confirmado, reservas pendentes e teto da tarefa. */
  total: { gasto: string; reservado: string; teto: string };
  creditos: string[];
  /** Dados de pedidos anteriores usados de novo, sem nova cobrança: a tela mostra uma linha. */
  reaproveitados?: { oferta: IdDaOferta; lugar?: string; consultadoEm: string }[];
  /**
   * O que esta tarefa comprou, guardado com ela para os próximos pedidos da conversa (M1.1). A
   * api não devolve este campo ao site.
   */
  compradas?: Comprada[];
}

const FUSO = 'America/Campo_Grande';
const FALHA = 'Não consegui terminar este pedido agora. Tente de novo daqui a pouco.';
const LIMITE = 'Cheguei ao limite de passos deste pedido. Mostro o que encontrei até aqui.';

/** Junta falas seguidas do mesmo papel e começa pela pessoa, como o Bedrock exige. */
function mensagensDoHistorico(historico: readonly Fala[], mensagem: string) {
  const mensagens: { role: 'user' | 'assistant'; textos: string[] }[] = [];
  for (const fala of historico) {
    const role = fala.papel === 'pessoa' ? 'user' : 'assistant';
    const ultima = mensagens.at(-1);
    if (ultima?.role === role) ultima.textos.push(fala.texto);
    else if (mensagens.length > 0 || role === 'user')
      mensagens.push({ role, textos: [fala.texto] });
  }
  // A mensagem nova entra como fala da pessoa: se a última já é dela, as duas viram uma só.
  let prompt = mensagem;
  if (mensagens.at(-1)?.role === 'user')
    prompt = [...(mensagens.pop()?.textos ?? []), mensagem].join('\n\n');
  const anteriores: MessageData[] = mensagens.map((m) => ({
    role: m.role,
    content: [{ text: m.textos.join('\n\n') }],
  }));
  return { anteriores, prompt };
}

function horaLocal(agora: Date): string {
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: FUSO,
  }).format(agora);
}

function textoFinal(mensagem: { content: readonly unknown[] } | undefined): string {
  return (mensagem?.content ?? [])
    .flatMap((bloco) =>
      typeof bloco === 'object' &&
      bloco !== null &&
      'text' in bloco &&
      typeof bloco.text === 'string'
        ? [bloco.text]
        : [],
    )
    .join('\n')
    .trim();
}

/** O que a ferramenta devolveu, lido do bloco de resultado (JSON ou texto com JSON). */
function conteudoDoResultado(resultado: ToolResultBlock): unknown {
  for (const bloco of resultado.content) {
    if ('json' in bloco) return bloco.json;
    if ('text' in bloco) {
      try {
        return JSON.parse(bloco.text) as unknown;
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** O nome do lugar de uma compra, pelo id que o modelo mandou e o que a busca devolveu. */
function lugarDaChamada(sessao: Sessao, entrada: unknown): string | undefined {
  if (typeof entrada !== 'object' || entrada === null || !('lugarId' in entrada)) return undefined;
  const { lugarId } = entrada;
  return typeof lugarId === 'string' ? sessao.vistos.get(lugarId)?.nome : undefined;
}

/** Liga os passos do agente às chamadas de ferramentas (M17). */
function acompanharPassos(agente: Agent, sessao: Sessao, progresso: Progresso): void {
  agente.addHook(BeforeToolCallEvent, (evento) => {
    const { name, toolUseId, input } = evento.toolUse;
    const texto = passoAoChamar(name, lugarDaChamada(sessao, input));
    if (texto !== undefined) progresso.iniciar(toolUseId, texto);
  });
  agente.addHook(AfterToolCallEvent, (evento) => {
    const { name, toolUseId, input } = evento.toolUse;
    progresso.terminar(
      toolUseId,
      passoAoTerminar(name, conteudoDoResultado(evento.result), lugarDaChamada(sessao, input)),
    );
  });
}

function usdc(unidades: number): string {
  return unidadesParaUsdc(BigInt(unidades));
}

function descreverUrl(url: string): { oferta: IdDaOferta | 'outra'; lugar?: string } {
  try {
    const lugar = new URL(url).searchParams.get('nome');
    return { oferta: ofertaDaUrl(url) ?? 'outra', ...(lugar !== null && { lugar }) };
  } catch {
    return { oferta: 'outra' };
  }
}

/**
 * Executa uma tarefa: o modelo decide quais ferramentas chamar, em que ordem e quando parar
 * (RF-24). O código só fixa as ferramentas, os limites e monta a resposta.
 */
export async function executarTarefa(
  pedido: PedidoDaTarefa,
  dependencias: DependenciasDoAgente,
): Promise<Resposta> {
  const agora = dependencias.agora();
  const cidades = await dependencias.cidades();
  const compradasAntes = pedido.compradas ?? [];
  const lista = pedido.salvos ?? [];
  const sessao = new Sessao(
    pedido.tarefaId,
    pedido.posicao,
    cidades,
    compradasAntes,
    new Map(lista.map((l) => [l.id, l.estado])),
  );
  const coberta = pedido.posicao && cidadeQueCobre(pedido.posicao);
  if (pedido.posicao && !coberta) {
    sessao.avisos.add('Sua localização está fora das cidades cobertas pelo app.');
  }

  const { anteriores, prompt } = mensagensDoHistorico(pedido.historico ?? [], pedido.mensagem);
  const agente = new Agent({
    model: dependencias.modelo,
    messages: anteriores,
    tools: criarFerramentas(sessao, dependencias),
    systemPrompt: promptDeSistema({
      hora: horaLocal(agora),
      periodo: periodoDe(agora),
      ...(coberta && { cidade: coberta.nome }),
      posicao: !pedido.posicao ? 'desconhecida' : coberta ? 'conhecida' : 'fora_da_cobertura',
      jaComprado: compradasAntes.map((c) => ({
        oferta: c.oferta,
        consultadoAs: horaLocal(new Date(c.consultadoEm)),
        ...(c.lugar !== undefined && { lugar: c.lugar }),
        ...(c.lugarId !== undefined && { lugarId: c.lugarId }),
      })),
      queroIr: lista.filter((l) => l.estado === 'quero_ir').map((l) => `${l.nome} (${l.tipo})`),
      jaFui: lista.filter((l) => l.estado === 'ja_fui').length,
    }),
    printer: false,
  });
  const { registrarPassos } = dependencias;
  const progresso =
    registrarPassos &&
    new Progresso((passos) => registrarPassos(pedido.tarefaId, passos), pedido.tarefaId);
  if (progresso) acompanharPassos(agente, sessao, progresso);

  let texto: string;
  let foraDoEscopo = false;
  try {
    let resultado = await agente.invoke(prompt, { limits: { turns: LIMITES.turnos } });
    const primeiroTexto = textoFinal(resultado.lastMessage);
    // O código confere a resposta e, se faltou buscar ou a pergunta ficou só no texto, pede ao
    // modelo que corrija, uma vez só (RF-04, RF-05, 2.7).
    const correcao =
      resultado.stopReason === 'endTurn' ? correcaoNecessaria(sessao, primeiroTexto) : undefined;
    if (correcao !== undefined) {
      const usados = resultado.metrics?.cycleCount ?? 0;
      resultado = await agente.invoke(correcao, {
        limits: { turns: Math.max(1, LIMITES.turnos - usados) },
      });
    }
    // As métricas do agente somam todas as chamadas da tarefa, com ou sem a correção.
    const metricas = resultado.metrics;
    if (metricas) {
      const uso = metricas.accumulatedUsage;
      dependencias.registrarUso?.({
        tarefaId: pedido.tarefaId,
        chamadas: metricas.cycleCount,
        entrada: uso.inputTokens,
        saida: uso.outputTokens,
        lidosDoCache: uso.cacheReadInputTokens ?? 0,
        gravadosNoCache: uso.cacheWriteInputTokens ?? 0,
      });
    }
    // Se a correção não trouxe texto, fica o da primeira resposta.
    texto = textoFinal(resultado.lastMessage) || primeiroTexto;
    if (resultado.stopReason === 'guardrailIntervened') {
      texto = MENSAGEM_FORA_DO_ESCOPO;
    } else if (resultado.stopReason.startsWith('limit')) {
      sessao.avisos.add(LIMITE);
      if (texto === '') texto = LIMITE;
    }
    foraDoEscopo = texto === MENSAGEM_FORA_DO_ESCOPO;
  } catch (erro) {
    // Só o tipo e a mensagem do erro, nunca o pedido da pessoa: para achar a causa no log.
    console.error(
      JSON.stringify({
        evento: 'falha_do_agente',
        tarefaId: pedido.tarefaId,
        erro: erro instanceof Error ? erro.name : 'desconhecido',
        mensagem: erro instanceof Error ? erro.message.slice(0, 500) : '',
      }),
    );
    texto = FALHA;
    sessao.avisos.add(FALHA);
  }
  await progresso?.esperar();

  return montarResposta(
    sessao,
    texto,
    foraDoEscopo,
    await dependencias.extrato(pedido.tarefaId),
    agora,
  );
}

/**
 * Confere a resposta do modelo e devolve o aviso de correção, ou undefined se ela está certa.
 * Pega dois erros que o prompt sozinho não evita: sugerir lugares sem buscá-los (inventados ou
 * lembrados do histórico, sem cartão) e escrever a pergunta no texto, sem as opções clicáveis.
 */
export function correcaoNecessaria(sessao: Sessao, texto: string): string | undefined {
  if (texto === MENSAGEM_FORA_DO_ESCOPO) return undefined;
  const problemas: string[] = [];
  const semBusca =
    sessao.buscas === 0 &&
    sessao.mostrados.length === 0 &&
    !sessao.pergunta &&
    sessao.cidadeAtual() !== undefined;
  if (semBusca) {
    problemas.push(
      'Você respondeu sem buscar lugares. Se a mensagem pede um rolê ou muda o pedido, busque ' +
        'com buscar_lugares (ou me_surpreenda) e mostre com mostrar_lugares. Cite só lugares que ' +
        'vieram da busca desta resposta.',
    );
  }
  if (!sessao.pergunta && /\?\s*$/.test(texto)) {
    problemas.push(
      'Sua resposta termina com uma pergunta escrita só no texto. Toda pergunta passa por ' +
        'perguntar, com opções curtas, para virar botões.',
    );
  }
  if (problemas.length === 0) return undefined;
  return (
    `[Aviso do app, não da pessoa] ${problemas.join(' ')} Se a mensagem da pessoa não pede ` +
    'lugares, responda como antes. Escreva a resposta para a pessoa sem citar este aviso.'
  );
}

/**
 * O que foi suposto nas buscas que trouxeram os lugares mostrados, sem repetir (RF-03), e quantos
 * deles vieram da lista Quero ir da pessoa (M10).
 */
function padroesDos(sessao: Sessao, lugares: readonly LugarDaResposta[]): string[] {
  const supostos = new Set(lugares.flatMap((l) => sessao.padroesDoLugar.get(l.id) ?? []));
  const daLista = lugares.filter((l) => sessao.salvos.get(l.id) === 'quero_ir').length;
  return [...supostos, ...(daLista > 0 ? [`${String(daLista)} da sua lista Quero ir`] : [])];
}

/** Monta a resposta só com o que o código registrou (RF-27). */
export function montarResposta(
  sessao: Sessao,
  texto: string,
  foraDoEscopo: boolean,
  extrato: Extrato | undefined,
  agora: Date = new Date(),
): Resposta {
  const lugares: LugarDaResposta[] = foraDoEscopo
    ? []
    : sessao.mostrados.flatMap((id) => {
        const lugar = sessao.vistos.get(id);
        if (!lugar) return [];
        const comDados: LugarDaResposta = { ...lugar };
        for (const entrega of sessao.entregas) {
          if (entrega.lugarId === id) comDados[entrega.oferta] = entrega.dados;
        }
        return [comDados];
      });
  const climaDaRegiao = sessao.entregas.find((e) => e.oferta === 'clima' && !e.lugarId)?.dados;

  const compras: CompraDaResposta[] = (extrato?.compras ?? []).map((compra) => {
    const motivo = sessao.motivos.get(compra.url);
    return {
      ...descreverUrl(compra.url),
      valor: usdc(compra.valor),
      estado: compra.estado,
      ...(compra.transacao !== undefined && { transacao: compra.transacao }),
      ...(motivo !== undefined && { motivo }),
      em: compra.criadaEm,
    };
  });
  const bloqueios: BloqueioDaResposta[] = (extrato?.bloqueios ?? []).map((b) => ({
    ...descreverUrl(b.url),
    ...(b.valor !== undefined && { valor: usdc(b.valor) }),
    motivo: b.motivo,
    em: b.em,
  }));
  const saldo = extrato?.saldo ?? { teto: 0, gasto: 0, reservado: 0, disponivel: 0 };

  const compradas: Comprada[] = sessao.entregas
    .filter((e) => e.estado === 'comprado')
    .map((e) => {
      const lugar = e.lugarId === undefined ? undefined : sessao.vistos.get(e.lugarId);
      return {
        oferta: e.oferta,
        url: e.url,
        ...(lugar && { lugarId: lugar.id, lugar: lugar.nome }),
        dados: e.dados,
        consultadoEm: consultadoEm(e.dados, agora),
      };
    });
  const reaproveitados = sessao.reaproveitados.map((c) => ({
    oferta: c.oferta,
    ...(c.lugar !== undefined && { lugar: c.lugar }),
    consultadoEm: c.consultadoEm,
  }));

  const cidade = sessao.cidadeAtual();
  return {
    texto,
    foraDoEscopo,
    ...(!foraDoEscopo && sessao.pergunta && { pergunta: sessao.pergunta }),
    lugares,
    ...(climaDaRegiao !== undefined && { climaDaRegiao }),
    ...(sessao.partida && { partida: sessao.partida }),
    padroes: foraDoEscopo ? [] : padroesDos(sessao, lugares),
    avisos: [...sessao.avisos],
    compras,
    bloqueios,
    total: { gasto: usdc(saldo.gasto), reservado: usdc(saldo.reservado), teto: usdc(saldo.teto) },
    creditos: lugares.length > 0 && cidade ? [cidade.atribuicao] : [],
    ...(reaproveitados.length > 0 && { reaproveitados }),
    ...(compradas.length > 0 && { compradas }),
  };
}
