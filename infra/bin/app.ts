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

function texto(chave: string): string {
  const valor: unknown = app.node.tryGetContext(chave);
  if (typeof valor !== 'string' || valor.length === 0) {
    throw new Error(`Falta o valor de contexto "${chave}" (veja o cdk.json)`);
  }
  return valor;
}

// O endereço que recebe os pagamentos não fica no repositório: no deploy, a Ana passa
// `-c sellerPayTo=0x...`. O synth do agente e da CI usa o endereço zero, que o seller recusa
// ao subir, então um deploy com o placeholder nunca cobraria para ele.
const PAY_TO_DO_SYNTH = `0x${'0'.repeat(40)}`;
const sellerPayTo: unknown =
  app.node.tryGetContext('sellerPayTo') ?? (pelaCli ? undefined : PAY_TO_DO_SYNTH);
if (typeof sellerPayTo !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(sellerPayTo)) {
  throw new Error('Informe o endereço do seller: -c sellerPayTo=0x... (40 dígitos hexadecimais)');
}

new RoteiroStack(app, 'RoteiroDeViagens', {
  modelId: texto('modelId'),
  sellerPayTo,
  facilitadorUrl: texto('facilitadorUrl'),
  tomtomLimiteDiario: Number(app.node.tryGetContext('tomtomLimiteDiario') ?? 2000),
  env: {
    ...(process.env.CDK_DEFAULT_ACCOUNT && { account: process.env.CDK_DEFAULT_ACCOUNT }),
    ...(process.env.CDK_DEFAULT_REGION && { region: process.env.CDK_DEFAULT_REGION }),
  },
});

// cdk-nag v3 roda como plugin de validação: um achado sem justificativa derruba o synth.
Validations.of(app).addPlugins(new AwsSolutionsChecks(app, { verbose: true }));

if (!pelaCli) app.synth();
