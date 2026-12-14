import { unidadesParaUsdc } from '@projeto/shared';
import { Agent, type MessageData, type Model } from '@strands-agents/sdk';
import type { EstadoDaCompra, Extrato } from '../carteira/orcamento.js';
import { periodoDe, type Posicao, type Resultado } from '../lugares/busca.js';
import { type Cidade, cidadeQueCobre } from '../lugares/cidade.js';
import {
  criarFerramentas,
  type DependenciasDasFerramentas,
  type IdDaOferta,
  LIMITES,
  ofertaDaUrl,
  type Pergunta,
  Sessao,
} from './ferramentas.js';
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
}

export interface DependenciasDoAgente extends DependenciasDasFerramentas {
  modelo: Model;
  /** Os arquivos das cidades cobertas, lidos uma vez por instância. */
  cidades: () => Promise<readonly Cidade[]>;
  extrato: (tarefaId: string) => Promise<Extrato | undefined>;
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
  const sessao = new Sessao(pedido.tarefaId, pedido.posicao, cidades);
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
    }),
    printer: false,
  });

  let texto: string;
  let foraDoEscopo = false;
  try {
    const resultado = await agente.invoke(prompt, { limits: { turns: LIMITES.turnos } });
    texto = textoFinal(resultado.lastMessage);
    if (resultado.stopReason === 'guardrailIntervened') {
      texto = MENSAGEM_FORA_DO_ESCOPO;
    } else if (resultado.stopReason.startsWith('limit')) {
      sessao.avisos.add(LIMITE);
      if (texto === '') texto = LIMITE;
    }
    foraDoEscopo = texto === MENSAGEM_FORA_DO_ESCOPO;
  } catch {
    texto = FALHA;
    sessao.avisos.add(FALHA);
  }

  return montarResposta(sessao, texto, foraDoEscopo, await dependencias.extrato(pedido.tarefaId));
}

/** Monta a resposta só com o que o código registrou (RF-27). */
export function montarResposta(
  sessao: Sessao,
  texto: string,
  foraDoEscopo: boolean,
  extrato: Extrato | undefined,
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

  const cidade = sessao.cidadeAtual();
  return {
    texto,
    foraDoEscopo,
    ...(!foraDoEscopo && sessao.pergunta && { pergunta: sessao.pergunta }),
    lugares,
    ...(climaDaRegiao !== undefined && { climaDaRegiao }),
    ...(sessao.partida && { partida: sessao.partida }),
    padroes: foraDoEscopo || lugares.length === 0 ? [] : [...sessao.padroes],
    avisos: [...sessao.avisos],
    compras,
    bloqueios,
    total: { gasto: usdc(saldo.gasto), reservado: usdc(saldo.reservado), teto: usdc(saldo.teto) },
    creditos: lugares.length > 0 && cidade ? [cidade.atribuicao] : [],
  };
}
