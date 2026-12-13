import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { RepositorioDynamo } from './banco/dynamo.js';
import { RepositorioMemoria } from './banco/memoria.js';
import type { Repositorio } from './banco/repositorio.js';
import { ClienteIbge } from './integracoes/ibge.js';
import { ClienteOpenMeteo } from './integracoes/openmeteo.js';
import { ClienteOverpass } from './integracoes/overpass.js';
import { ClientePtax } from './integracoes/ptax.js';
import { ClienteTomTom } from './integracoes/tomtom.js';
import { ClienteViator } from './integracoes/viator.js';
import type { DependenciasSeller } from './servicos.js';

export type Ambiente = Record<string, string | undefined>;
export type LerSegredo = (arn: string) => Promise<string>;

/** Placeholder do .env.example ou vazio: tratado como "sem chave". */
const chaveValida = (valor: string | undefined): string | null =>
  valor && valor.trim() !== '' && valor !== 'troque-aqui' ? valor.trim() : null;

export const lerSegredoAws: LerSegredo = async (arn) => {
  const r = await new SecretsManagerClient({}).send(new GetSecretValueCommand({ SecretId: arn }));
  return r.SecretString ?? '';
};

/** Chave vinda do .env (local) ou do Secrets Manager (Lambda, pelo ARN). Nunca é registrada em log. */
async function chave(env: Ambiente, nome: string, lerSegredo: LerSegredo): Promise<string | null> {
  const arn = env[`${nome}_SECRET_ARN`];
  return chaveValida(arn ? await lerSegredo(arn) : env[`${nome}_API_KEY`]);
}

export interface Configuracao {
  deps: DependenciasSeller;
  overpass: ClienteOverpass;
  payTo: string;
  facilitadorUrl: string;
}

export async function configurar(
  env: Ambiente,
  {
    lerSegredo = lerSegredoAws,
    arquivoLocal,
  }: { lerSegredo?: LerSegredo; arquivoLocal?: string } = {},
): Promise<Configuracao> {
  const repo: Repositorio = env.TABELA_CATALOGO
    ? new RepositorioDynamo(
        DynamoDBDocumentClient.from(new DynamoDBClient({})),
        env.TABELA_CATALOGO,
      )
    : new RepositorioMemoria(arquivoLocal);
  const [viator, tomtom] = await Promise.all([
    chave(env, 'VIATOR', lerSegredo),
    chave(env, 'TOMTOM', lerSegredo),
  ]);
  return {
    deps: {
      repo,
      viator: viator ? new ClienteViator(viator) : null,
      tomtom: tomtom ? new ClienteTomTom(tomtom) : null,
      openMeteo: new ClienteOpenMeteo(),
      ptax: new ClientePtax(),
      ibge: new ClienteIbge(),
      agora: () => new Date(),
      limiteDiarioTomTom: Number(env.TOMTOM_LIMITE_DIARIO ?? 2000),
    },
    overpass: new ClienteOverpass(),
    payTo: env.SELLER_PAY_TO ?? '',
    facilitadorUrl: env.FACILITADOR_URL ?? 'https://x402.org/facilitator',
  };
}
