import { KMSClient } from '@aws-sdk/client-kms';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { S3Client } from '@aws-sdk/client-s3';
import type { PedidoDaTarefa } from '../agente/tarefa.js';
import { TarefasDynamo } from '../agente/tarefas.js';
import { ConversasDynamo } from '../conversas/conversas.js';
import { carteiraKms } from '../carteira/kms.js';
import { OrcamentoDynamo } from '../carteira/orcamento.js';
import { cidadesDoBucket } from '../lugares/bucket.js';
import { LugaresSalvosDynamo } from '../lugares/salvos.js';
import { VotacoesDynamo } from '../votacoes/votacoes.js';
import {
  criarApiDoBuyer,
  type DependenciasDaApi,
  type EventoHttp,
  type RespostaHttp,
} from './app.js';
import { autenticacao, verificadorCognito } from './autenticacao.js';

export interface ConfigApi {
  tabelaTarefas: string;
  tabelaOrcamento: string;
  funcaoAgente: string;
  chaveCarteiraId: string;
  userPoolId: string;
  clienteWebId: string;
  bucketCidades: string;
  tabelaMeusLugares: string;
  tabelaConversas: string;
  tabelaVotacoes: string;
}

const VARIAVEIS = {
  tabelaTarefas: 'TABELA_TAREFAS',
  tabelaOrcamento: 'TABELA_ORCAMENTO',
  funcaoAgente: 'FUNCAO_AGENTE',
  chaveCarteiraId: 'CHAVE_CARTEIRA_ID',
  userPoolId: 'USER_POOL_ID',
  clienteWebId: 'CLIENTE_WEB_ID',
  bucketCidades: 'BUCKET_CIDADES',
  tabelaMeusLugares: 'TABELA_MEUS_LUGARES',
  tabelaConversas: 'TABELA_CONVERSAS',
  tabelaVotacoes: 'TABELA_VOTACOES',
} as const satisfies Record<keyof ConfigApi, string>;

/** Configuração da api do buyer, só do ambiente (CDK). */
export function lerConfigApi(env: Record<string, string | undefined>): ConfigApi {
  const config = {} as ConfigApi;
  for (const [campo, variavel] of Object.entries(VARIAVEIS) as [keyof ConfigApi, string][]) {
    const valor = env[variavel]?.trim() ?? '';
    if (valor === '') throw new Error(`${variavel} não configurada.`);
    config[campo] = valor;
  }
  return config;
}

/** Dispara a Lambda do agente sem esperar (`Event`): a tarefa é assíncrona (RNF-02). */
export function iniciarPelaLambda(
  lambda: LambdaClient,
  funcao: string,
): (evento: PedidoDaTarefa) => Promise<void> {
  return async (evento) => {
    const resposta = await lambda.send(
      new InvokeCommand({
        FunctionName: funcao,
        InvocationType: 'Event',
        Payload: new TextEncoder().encode(JSON.stringify(evento)),
      }),
    );
    if (resposta.StatusCode !== 202) {
      throw new Error(`O agente não aceitou a tarefa (${String(resposta.StatusCode)}).`);
    }
  };
}

/** O endereço da carteira, pela chave pública no KMS (só `kms:GetPublicKey`), uma vez por instância. */
export function enderecoPeloKms(kms: KMSClient, chaveId: string): () => Promise<string> {
  let endereco: Promise<string> | undefined;
  return () => {
    endereco ??= carteiraKms(kms, chaveId)
      .then((carteira) => carteira.address)
      .catch((erro: unknown) => {
        endereco = undefined;
        throw erro;
      });
    return endereco;
  };
}

/**
 * O endereço do site no Amplify (M15), opcional: só existe quando o Amplify repassa `/v/*` para a
 * api. Só aceita https, sem caminho, para o link da votação não apontar para outro lugar.
 */
export function lerEnderecoDoSite(env: Record<string, string | undefined>): string | undefined {
  const valor = env.ENDERECO_DO_SITE?.trim() ?? '';
  if (valor === '') return undefined;
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(valor)) {
    throw new Error('ENDERECO_DO_SITE precisa ser https://<domínio>, sem caminho.');
  }
  return valor;
}

export function dependenciasDaAws(config: ConfigApi, enderecoDoSite?: string): DependenciasDaApi {
  return {
    ...(enderecoDoSite !== undefined && { enderecoDoSite }),
    autenticar: autenticacao(verificadorCognito(config.userPoolId, config.clienteWebId)),
    tarefas: new TarefasDynamo(config.tabelaTarefas),
    orcamento: new OrcamentoDynamo(config.tabelaOrcamento),
    iniciarAgente: iniciarPelaLambda(new LambdaClient({}), config.funcaoAgente),
    enderecoDaCarteira: enderecoPeloKms(new KMSClient({}), config.chaveCarteiraId),
    cidades: cidadesDoBucket(new S3Client({}), config.bucketCidades),
    salvos: new LugaresSalvosDynamo(config.tabelaMeusLugares),
    conversas: new ConversasDynamo(config.tabelaConversas),
    votacoes: new VotacoesDynamo(config.tabelaVotacoes),
  };
}

let instancia: ((evento: EventoHttp) => Promise<RespostaHttp>) | undefined;

/**
 * Lambda da api do buyer, atrás do API Gateway com o autorizador do Cognito. As rotas da votação
 * (`/v/{id}`) são públicas: quem recebe o link vota sem conta (M9).
 */
export async function api(evento: EventoHttp): Promise<RespostaHttp> {
  instancia ??= criarApiDoBuyer(
    dependenciasDaAws(lerConfigApi(process.env), lerEnderecoDoSite(process.env)),
  );
  try {
    return await instancia(evento);
  } catch {
    return {
      statusCode: 500,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      body: JSON.stringify({ erro: 'Erro interno. Tente de novo.' }),
    };
  }
}
