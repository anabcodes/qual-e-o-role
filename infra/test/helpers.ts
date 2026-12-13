import { readFileSync } from 'node:fs';
import { App, Validations } from 'aws-cdk-lib';
import { AwsSolutionsChecks } from 'cdk-nag';
import { RoteiroStack } from '../lib/roteiro-stack.js';

export const MODEL_ID = 'global.anthropic.claude-opus-5-5';
export const CONTA = '123456789012';
export const REGIAO = 'us-east-1';
export const PAY_TO = '0x000000000000000000000000000000000000dEaD';

const { context } = JSON.parse(readFileSync(new URL('../cdk.json', import.meta.url), 'utf8')) as {
  context: Record<string, unknown>;
};

/**
 * Monta o stack com as mesmas flags do cdk.json. O empacotamento das Lambdas fica de fora
 * (os testes olham o template, não o código); o `npm run synth` empacota de verdade.
 * @param semAmbiente sem conta e região, como o synth da CI.
 */
export function montarStack({ semAmbiente = false } = {}): { app: App; stack: RoteiroStack } {
  const app = new App({ context: { ...context, 'aws:cdk:bundling-stacks': [] } });
  const stack = new RoteiroStack(app, 'Teste', {
    modelId: MODEL_ID,
    sellerPayTo: PAY_TO,
    facilitadorUrl: 'https://x402.org/facilitator',
    tomtomLimiteDiario: 2000,
    ...(!semAmbiente && { env: { account: CONTA, region: REGIAO } }),
  });
  return { app, stack };
}

/** O mesmo conjunto de regras do bin/app.ts: o teste falha quando o synth falharia. */
export function comNag(app: App): App {
  Validations.of(app).addPlugins(new AwsSolutionsChecks(app));
  return app;
}
