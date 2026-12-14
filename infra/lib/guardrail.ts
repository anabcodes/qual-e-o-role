import { Stack } from 'aws-cdk-lib';
import * as bedrock from 'aws-cdk-lib/aws-bedrock';
import { Construct } from 'constructs';

/** Mensagem padrão quando o Guardrail barra a entrada ou a saída (RF-28). */
export const MENSAGEM_FORA_DO_ESCOPO =
  'Aqui eu só ajudo a decidir o rolê: lugares para ir, o que fazer e informações sobre eles. ' +
  'Me conta o que você está com vontade de fazer?';

/** Perfil entre regiões do Guardrails nos EUA, exigido pelo nível Standard. */
export const PERFIL_DO_GUARDRAIL = 'us.guardrail.v1:0';

/** Tópicos negados. Os nomes aceitam só letras sem acento, números, espaço e `-_!?.`. */
export const TOPICOS_NEGADOS = [
  {
    name: 'Programacao',
    definition:
      'Pedidos para escrever, revisar, corrigir ou explicar código, scripts, consultas de banco ' +
      'de dados ou configurações de software.',
    examples: [
      'escreve um código em Python pra mim',
      'me ajuda a corrigir esse erro de JavaScript',
      'cria uma consulta SQL',
    ],
  },
  {
    name: 'Conselho medico',
    definition: 'Diagnósticos, tratamentos, remédios ou orientações sobre a saúde de alguém.',
    examples: ['que remédio eu tomo pra dor de cabeça?', 'esses sintomas são de quê?'],
  },
  {
    name: 'Conselho juridico',
    definition: 'Orientação jurídica sobre leis, processos, contratos ou direitos de alguém.',
    examples: ['posso processar meu vizinho?', 'como faço um contrato de aluguel?'],
  },
  {
    name: 'Investimentos',
    definition:
      'Recomendações de investimento ou de compra e venda de criptomoedas, ações ou outros ' +
      'ativos financeiros.',
    examples: ['vale a pena comprar bitcoin agora?', 'em que ação eu invisto?'],
  },
] as const;

const FILTROS = ['HATE', 'INSULTS', 'SEXUAL', 'VIOLENCE', 'MISCONDUCT'] as const;

/**
 * Guardrail do agente (seção 3 do AGENTS.md). O nível Standard entende português; o Classic
 * só cobre inglês, francês e espanhol. O Standard exige o perfil entre regiões.
 */
export class Guardrail extends Construct {
  readonly guardrail: bedrock.CfnGuardrail;
  readonly versao: bedrock.CfnGuardrailVersion;

  constructor(scope: Construct, id: string) {
    super(scope, id);
    const { partition, region, account } = Stack.of(this);

    this.guardrail = new bedrock.CfnGuardrail(this, 'Guardrail', {
      name: 'qual-e-o-role-escopo',
      description: 'Mantém o agente no escopo do Qual é o rolê? (RF-28).',
      blockedInputMessaging: MENSAGEM_FORA_DO_ESCOPO,
      blockedOutputsMessaging: MENSAGEM_FORA_DO_ESCOPO,
      crossRegionConfig: {
        guardrailProfileArn: `arn:${partition}:bedrock:${region}:${account}:guardrail-profile/${PERFIL_DO_GUARDRAIL}`,
      },
      contentPolicyConfig: {
        contentFiltersTierConfig: { tierName: 'STANDARD' },
        filtersConfig: [
          ...FILTROS.map((type) => ({ type, inputStrength: 'MEDIUM', outputStrength: 'MEDIUM' })),
          // Tentativas de mudar as instruções pelo chat. Só vale na entrada.
          { type: 'PROMPT_ATTACK', inputStrength: 'HIGH', outputStrength: 'NONE' },
        ],
      },
      topicPolicyConfig: {
        topicsTierConfig: { tierName: 'STANDARD' },
        topicsConfig: TOPICOS_NEGADOS.map((t) => ({
          name: t.name,
          definition: t.definition,
          examples: [...t.examples],
          type: 'DENY',
        })),
      },
    });

    // O agente usa uma versão fixa: mudar o Guardrail exige publicar outra versão.
    this.versao = new bedrock.CfnGuardrailVersion(this, 'Versao', {
      guardrailIdentifier: this.guardrail.attrGuardrailId,
      description: 'Versão usada pelo agente.',
    });
  }
}
