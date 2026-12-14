import {
  type BaseModelConfig,
  type Message,
  Model,
  type ModelStreamEvent,
  type StopReason,
} from '@strands-agents/sdk';

/** Uma chamada de ferramenta que o modelo roteirizado pede. */
export interface Uso {
  nome: string;
  entrada: Record<string, unknown>;
}

/** Um passo fixo: as ferramentas que o modelo pede, o texto com que termina ou uma falha. */
export type PassoFixo = Uso[] | { texto: string; parada?: StopReason } | Error;

/**
 * Um passo do roteiro. Pode depender dos resultados das ferramentas do passo anterior, como um
 * modelo de verdade faria (por exemplo, usar os ids que a busca devolveu).
 */
export type Passo = PassoFixo | ((resultados: unknown[]) => PassoFixo);

let proximoId = 0;

function eventos(
  passo: Exclude<PassoFixo, Error | ((r: unknown[]) => PassoFixo)>,
): ModelStreamEvent[] {
  const inicio: ModelStreamEvent = { type: 'modelMessageStartEvent', role: 'assistant' };
  if (Array.isArray(passo)) {
    return [
      inicio,
      ...passo.flatMap((uso): ModelStreamEvent[] => [
        {
          type: 'modelContentBlockStartEvent',
          start: { type: 'toolUseStart', name: uso.nome, toolUseId: `uso-${String(++proximoId)}` },
        },
        {
          type: 'modelContentBlockDeltaEvent',
          delta: { type: 'toolUseInputDelta', input: JSON.stringify(uso.entrada) },
        },
        { type: 'modelContentBlockStopEvent' },
      ]),
      { type: 'modelMessageStopEvent', stopReason: 'toolUse' },
    ];
  }
  return [
    inicio,
    { type: 'modelContentBlockDeltaEvent', delta: { type: 'textDelta', text: passo.texto } },
    { type: 'modelContentBlockStopEvent' },
    { type: 'modelMessageStopEvent', stopReason: passo.parada ?? 'endTurn' },
  ];
}

/**
 * Modelo roteirizado: devolve os passos na ordem, sem chamar o Bedrock. Guarda o que recebeu a
 * cada chamada (mensagens e prompt de sistema), para os testes conferirem o que o agente viu.
 */
export class Roteiro extends Model {
  readonly chamadas: { mensagens: Message[]; sistema: unknown }[] = [];
  private readonly passos: Passo[];

  constructor(passos: Passo[]) {
    super();
    this.passos = [...passos];
  }

  updateConfig(): void {
    // O roteiro não tem configuração.
  }

  getConfig(): BaseModelConfig {
    return { modelId: 'roteiro' };
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- o contrato do Model é um gerador assíncrono
  async *stream(
    mensagens: Message[],
    opcoes?: { systemPrompt?: unknown },
  ): AsyncGenerator<ModelStreamEvent> {
    this.chamadas.push({ mensagens: [...mensagens], sistema: opcoes?.systemPrompt });
    const proximo = this.passos.shift() ?? { texto: '' };
    const passo = typeof proximo === 'function' ? proximo(resultadosDe(mensagens)) : proximo;
    if (passo instanceof Error) throw passo;
    yield* eventos(passo);
  }

  /** Os resultados de ferramenta que o modelo recebeu na chamada `indice` (a partir de 0). */
  resultadosDa(indice: number): unknown[] {
    return resultadosDe(this.chamadas[indice]?.mensagens ?? []);
  }
}

/** Os resultados das ferramentas na última mensagem, na ordem, já como objetos. */
function resultadosDe(mensagens: readonly Message[]): unknown[] {
  return (mensagens.at(-1)?.content ?? []).flatMap((bloco) =>
    bloco.type === 'toolResultBlock'
      ? bloco.content.flatMap((c) =>
          c.type === 'jsonBlock' ? [c.json] : c.type === 'textBlock' ? [c.text] : [],
        )
      : [],
  );
}

export const usar = (nome: string, entrada: Record<string, unknown> = {}): Uso[] => [
  { nome, entrada },
];
export const responder = (texto: string, parada?: StopReason): Passo =>
  parada ? { texto, parada } : { texto };
