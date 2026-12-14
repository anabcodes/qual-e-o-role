#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { App, Validations } from 'aws-cdk-lib';
import { AwsSolutionsChecks } from 'cdk-nag';
import { lerConfig } from '../lib/config.js';
import { QualEORoleStack } from '../lib/stack.js';

/** Todos os recursos ficam na região padrão (seção 4 do AGENTS.md). */
const REGIAO = 'us-east-1';

// Pela CLI do CDK (deploy da Ana), o contexto do cdk.json já vem pronto. Pelo `npm run synth`
// (agente e CI), lemos o cdk.json aqui e gravamos em cdk.out sem nunca falar com a AWS.
const pelaCli = process.env.CDK_OUTDIR !== undefined;
const cdkJson = JSON.parse(readFileSync(new URL('../cdk.json', import.meta.url), 'utf8')) as {
  context: Record<string, unknown>;
};
const app = pelaCli ? new App() : new App({ outdir: 'cdk.out', context: cdkJson.context });

const config = lerConfig((chave) => app.node.tryGetContext(chave) as unknown, pelaCli);

// Com CloudFront, o site vai junto no deploy: o build precisa existir antes.
const pastaDoSite = fileURLToPath(new URL('../../apps/web/dist', import.meta.url));
if (config.cloudfront && !existsSync(`${pastaDoSite}/index.html`)) {
  throw new Error('Falta o build do site: rode `npm run build -w apps/web` antes do deploy.');
}

// Os arquivos de cidade vão para o bucket em todo deploy (P5).
const pastaDasCidades = fileURLToPath(
  new URL('../../services/buyer/dados/cidades', import.meta.url),
);

new QualEORoleStack(app, 'QualEORole', {
  config,
  pastaDasCidades,
  ...(config.cloudfront && { pastaDoSite }),
  env: {
    region: REGIAO,
    ...(process.env.CDK_DEFAULT_ACCOUNT && { account: process.env.CDK_DEFAULT_ACCOUNT }),
  },
});

// cdk-nag v3 roda como plugin de validação: um achado sem justificativa derruba o synth.
Validations.of(app).addPlugins(new AwsSolutionsChecks(app, { verbose: true }));

if (!pelaCli) app.synth();
