#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { App, Validations } from 'aws-cdk-lib';
import { AwsSolutionsChecks } from 'cdk-nag';
import { RoteiroStack } from '../lib/roteiro-stack.js';

// Pela CLI do CDK (deploy da Ana), o contexto do cdk.json já vem pronto. Pelo `npm run synth`
// (agente e CI), lemos o cdk.json aqui e gravamos em cdk.out sem nunca falar com a AWS.
const pelaCli = process.env.CDK_OUTDIR !== undefined;
const cdkJson = JSON.parse(readFileSync(new URL('../cdk.json', import.meta.url), 'utf8')) as {
  context: Record<string, unknown>;
};
const app = pelaCli ? new App() : new App({ outdir: 'cdk.out', context: cdkJson.context });

const modelId: unknown = app.node.tryGetContext('modelId');
if (typeof modelId !== 'string' || modelId.length === 0) {
  throw new Error('Falta o valor de contexto "modelId" (veja o cdk.json)');
}

new RoteiroStack(app, 'RoteiroDeViagens', {
  modelId,
  env: {
    ...(process.env.CDK_DEFAULT_ACCOUNT && { account: process.env.CDK_DEFAULT_ACCOUNT }),
    ...(process.env.CDK_DEFAULT_REGION && { region: process.env.CDK_DEFAULT_REGION }),
  },
});

// cdk-nag v3 roda como plugin de validação: um achado sem justificativa derruba o synth.
Validations.of(app).addPlugins(new AwsSolutionsChecks(app, { verbose: true }));

if (!pelaCli) app.synth();
