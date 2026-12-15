import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { App, Validations } from 'aws-cdk-lib';
import { AwsSolutionsChecks } from 'cdk-nag';
import { type ConfigDoStack, lerConfig } from '../lib/config.js';
import { QualEORoleStack } from '../lib/stack.js';

export const CONTA = '123456789012';
export const REGIAO = 'us-east-1';
export const PAY_TO = '0x000000000000000000000000000000000000dEaD';

const { context } = JSON.parse(readFileSync(new URL('../cdk.json', import.meta.url), 'utf8')) as {
  context: Record<string, unknown>;
};

/** A configuração do cdk.json, como no synth, com um endereço de teste. */
export function configDeTeste(extra: Partial<ConfigDoStack> = {}): ConfigDoStack {
  return { ...lerConfig((chave) => context[chave], false), sellerPayTo: PAY_TO, ...extra };
}

/** Um "build" mínimo do site, só para o asset do BucketDeployment existir no teste. */
// Pasta nova e exclusiva a cada execução (mkdtemp), para ninguém plantar arquivos nela.
export const PASTA_DO_SITE = mkdtempSync(join(tmpdir(), 'qual-e-o-role-site-'));
writeFileSync(join(PASTA_DO_SITE, 'index.html'), '<!doctype html><title>teste</title>');

/** Os arquivos de cidade de verdade, como no deploy. */
export const PASTA_DAS_CIDADES = fileURLToPath(
  new URL('../../services/buyer/dados/cidades', import.meta.url),
);

/**
 * Monta o stack com as mesmas flags do cdk.json. O empacotamento das Lambdas fica de fora
 * (os testes olham o template, não o código); o `npm run synth` empacota de verdade.
 */
/** Uma API publicada qualquer, para o Amplify repassar `/v/*` (M15). */
export const API_URL = 'https://abc123defg.execute-api.us-east-1.amazonaws.com';

export function montarStack({
  cloudfront = false,
  amplify = false,
  apiUrl,
  semConta = false,
}: { cloudfront?: boolean; amplify?: boolean; apiUrl?: string; semConta?: boolean } = {}): {
  app: App;
  stack: QualEORoleStack;
} {
  const app = new App({ context: { ...context, 'aws:cdk:bundling-stacks': [] } });
  const stack = new QualEORoleStack(app, 'Teste', {
    config: configDeTeste({ cloudfront, amplify, ...(apiUrl !== undefined && { apiUrl }) }),
    pastaDasCidades: PASTA_DAS_CIDADES,
    ...(cloudfront && { pastaDoSite: PASTA_DO_SITE }),
    env: { region: REGIAO, ...(!semConta && { account: CONTA }) },
  });
  return { app, stack };
}

/** O mesmo conjunto de regras do bin/app.ts: o teste falha quando o synth falharia. */
export function comNag(app: App): App {
  Validations.of(app).addPlugins(new AwsSolutionsChecks(app));
  return app;
}
