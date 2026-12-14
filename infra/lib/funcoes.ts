import { fileURLToPath } from 'node:url';
import { Duration, RemovalPolicy, Stack, Token, Validations } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import type { Carteira } from './carteira.js';
import type { ConfigDoStack } from './config.js';
import type { Dados } from './dados.js';
import { type Guardrail, PERFIL_DO_GUARDRAIL } from './guardrail.js';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));

/** Motivo comum para o curinga que o `grantInvoke` do CDK gera. */
export const MOTIVO_INVOKE =
  'O sufixo ":*" cobre só as versões e aliases da mesma função, que o grantInvoke do CDK ' +
  'inclui. Nenhuma outra função fica liberada.';

/** Id lógico de um recurso no template, como o cdk-nag o mostra nos achados. */
export function logicalId(fn: lambda.IFunction): string {
  const stack = Stack.of(fn);
  return stack.resolve(stack.getLogicalId(fn.node.defaultChild as lambda.CfnFunction)) as string;
}

/** Partição como o cdk-nag a escreve: por extenso com região definida, token sem ela. */
function particaoNoNag(partition: string): string {
  return Token.isUnresolved(partition) ? '<AWS::Partition>' : partition;
}

export interface FuncoesProps {
  dados: Dados;
  carteira: Carteira;
  guardrail: Guardrail;
  config: ConfigDoStack;
}

/** As Lambdas do seller e do buyer, cada uma com só as permissões de que precisa. */
export class Funcoes extends Construct {
  readonly sellerApi: nodejs.NodejsFunction;
  readonly buyerApi: nodejs.NodejsFunction;
  readonly buyerAgente: nodejs.NodejsFunction;
  readonly buyerPagamento: nodejs.NodejsFunction;

  constructor(scope: Construct, id: string, props: FuncoesProps) {
    super(scope, id);
    const { dados, carteira, guardrail, config } = props;

    // Seller: catálogo e as três rotas pagas (P6). Guarda as respostas das fontes no cache.
    this.sellerApi = this.funcao('SellerApi', 'seller', 'api', {
      timeout: Duration.seconds(25),
      environment: {
        TABELA_CACHE: dados.cache.tableName,
        SELLER_PAY_TO: config.sellerPayTo,
        FACILITADOR_URL: config.facilitadorUrl,
        CONTATO_USER_AGENT: config.contatoUserAgent,
      },
    });
    dados.cache.grantReadWriteData(this.sellerApi);

    // Pagamento: a única função com a role que assina (RNF-01). Valida e registra o gasto.
    this.buyerPagamento = this.funcao('BuyerPagamento', 'buyer', 'pagamento', {
      timeout: Duration.seconds(30),
      role: carteira.rolePagamento,
      environment: {
        TABELA_ORCAMENTO: dados.orcamento.tableName,
        CHAVE_CARTEIRA_ID: carteira.chave.keyId,
        // Só paga para este endereço. O seller permitido (SELLERS_PERMITIDOS) é a própria
        // API, definida no stack depois que ela existe.
        SELLER_PAY_TO: config.sellerPayTo,
      },
    });
    dados.orcamento.grantReadWriteData(this.buyerPagamento);

    // Agente: raciocina com o Bedrock, lê os arquivos de cidade e só pede pagamentos.
    this.buyerAgente = this.funcao('BuyerAgente', 'buyer', 'agente', {
      timeout: Duration.minutes(5),
      memorySize: 1024,
      // A api chama o agente de forma assíncrona. Sem novas tentativas: repetir uma tarefa que
      // falhou faria o agente comprar de novo (sempre dentro do teto, mas à toa).
      retryAttempts: 0,
      environment: {
        TABELA_TAREFAS: dados.tarefas.tableName,
        TABELA_ORCAMENTO: dados.orcamento.tableName,
        TABELA_CONVERSAS: dados.conversas.tableName,
        BUCKET_CIDADES: dados.cidades.bucketName,
        FUNCAO_PAGAMENTO: this.buyerPagamento.functionName,
        MODELO_ID: config.modeloId,
        GUARDRAIL_ID: guardrail.guardrail.attrGuardrailId,
        GUARDRAIL_VERSAO: guardrail.versao.attrVersion,
      },
    });
    dados.tarefas.grantReadWriteData(this.buyerAgente);
    dados.orcamento.grantReadData(this.buyerAgente);
    // Minhas conversas (M8): o agente só acrescenta a resposta (uma transação com um Put da fala e
    // um Update da data da conversa). Não lê, não lista e não apaga conversas.
    dados.conversas.grant(this.buyerAgente, 'dynamodb:PutItem', 'dynamodb:UpdateItem');
    dados.cidades.grantRead(this.buyerAgente);
    this.buyerPagamento.grantInvoke(this.buyerAgente);
    this.permitirModelo(this.buyerAgente, config.modeloId, guardrail);

    // Api do buyer: cria a tarefa, dispara o agente (assíncrono) e guarda o teto.
    this.buyerApi = this.funcao('BuyerApi', 'buyer', 'api', {
      timeout: Duration.seconds(10),
      environment: {
        TABELA_TAREFAS: dados.tarefas.tableName,
        TABELA_ORCAMENTO: dados.orcamento.tableName,
        FUNCAO_AGENTE: this.buyerAgente.functionName,
        CHAVE_CARTEIRA_ID: carteira.chave.keyId,
        BUCKET_CIDADES: dados.cidades.bucketName,
        TABELA_MEUS_LUGARES: dados.meusLugares.tableName,
        TABELA_CONVERSAS: dados.conversas.tableName,
        TABELA_VOTACOES: dados.votacoes.tableName,
      },
    });
    dados.tarefas.grantReadWriteData(this.buyerApi);
    // Meus lugares (M6): só a api do buyer lê e grava a tabela.
    dados.meusLugares.grantReadWriteData(this.buyerApi);
    // Minhas conversas (M8): a api cria, lista, lê, continua e apaga.
    dados.conversas.grantReadWriteData(this.buyerApi);
    // Votação do rolê (M9): a api cria as votações, mostra a página pública e grava os votos.
    dados.votacoes.grantReadWriteData(this.buyerApi);
    // Os arquivos de cidade, para dar nome à posição e procurar lugares pelo nome (M3).
    dados.cidades.grantRead(this.buyerApi);
    dados.orcamento.grantReadWriteData(this.buyerApi);
    this.buyerAgente.grantInvoke(this.buyerApi);
    // Só a chave pública, para mostrar o endereço da carteira nas Opções avançadas.
    // Assinar continua exclusivo da role de pagamento (RNF-01).
    carteira.chave.grant(this.buyerApi, 'kms:GetPublicKey');

    for (const [quem, alvo] of [
      [this.buyerAgente, this.buyerPagamento],
      [this.buyerApi, this.buyerAgente],
    ] as const) {
      if (quem.role) {
        Validations.of(quem.role).acknowledge({
          id: `AwsSolutions-IAM5[Resource::<${logicalId(alvo)}.Arn>:*]`,
          reason: MOTIVO_INVOKE,
        });
      }
    }

    // `grantRead` do bucket libera os objetos dele (`/*`) e as ações `s3:GetObject*` e `s3:List*`.
    const bucketId = Stack.of(this).getLogicalId(dados.cidades.node.defaultChild as never);
    for (const role of [this.buyerAgente.role, this.buyerApi.role]) {
      if (!role) continue;
      Validations.of(role).acknowledge(
        {
          id: `AwsSolutions-IAM5[Resource::<${Stack.of(this).resolve(bucketId) as string}.Arn>/*]`,
          reason: 'Leitura dos arquivos de cidade: só os objetos deste bucket.',
        },
        {
          id: 'AwsSolutions-IAM5[Action::s3:GetObject*]',
          reason: 'Ações de leitura que o grantRead do CDK gera (objeto, versão e tags).',
        },
        {
          id: 'AwsSolutions-IAM5[Action::s3:GetBucket*]',
          reason: 'Ações de leitura do próprio bucket que o grantRead do CDK gera.',
        },
        {
          id: 'AwsSolutions-IAM5[Action::s3:List*]',
          reason: 'Listar os arquivos do bucket de cidades, que o grantRead do CDK gera.',
        },
      );
    }
  }

  private funcao(
    id: string,
    servico: 'seller' | 'buyer',
    handler: string,
    extra: Partial<nodejs.NodejsFunctionProps>,
  ): nodejs.NodejsFunction {
    const fn = new nodejs.NodejsFunction(this, id, {
      entry: `${RAIZ}services/${servico}/src/handlers.ts`,
      handler,
      projectRoot: RAIZ,
      depsLockFilePath: `${RAIZ}package-lock.json`,
      runtime: lambda.Runtime.NODEJS_24_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 256,
      logGroup: new logs.LogGroup(this, `${id}Logs`, {
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
      loggingFormat: lambda.LoggingFormat.JSON,
      bundling: {
        // O SDK da AWS e o @smithy vão dentro do pacote, nas versões do package-lock. O runtime
        // da Lambda não traz todos (faltava o @smithy/fetch-http-handler, que o SDK do Strands
        // importa) e as versões dele mudam sem aviso: a Lambda nem carregava (P11).
        bundleAwsSDK: true,
        format: nodejs.OutputFormat.ESM,
        target: 'node24',
        minify: true,
        sourceMap: true,
        // Dependências em CommonJS (do SDK do Strands, por exemplo) chamam `require` de módulos
        // do Node, que não existe num pacote ESM: sem isto, a Lambda nem carrega (P8).
        banner:
          "import { createRequire as __criarRequire } from 'node:module'; " +
          'const require = __criarRequire(import.meta.url);',
      },
      ...extra,
    });

    Validations.of(fn).acknowledge(
      {
        id: 'AwsSolutions-L1',
        reason:
          'Node 24 (LTS) de propósito: é a mesma versão do .nvmrc, da CI e dos tipos ' +
          '(@types/node). As versões sobem juntas, numa mudança só.',
      },
      {
        id: 'AwsSolutions-IAM4[Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole]',
        reason:
          'Política gerenciada mínima da AWS para a Lambda escrever os próprios logs ' +
          '(logs:CreateLogStream e logs:PutLogEvents).',
      },
    );
    return fn;
  }

  /**
   * Bedrock só para o modelo e o Guardrail configurados. O perfil `us.` do modelo e o do
   * Guardrail encaminham o pedido para outra região dos EUA, então a região fica em aberto.
   */
  private permitirModelo(fn: nodejs.NodejsFunction, modeloId: string, guardrail: Guardrail): void {
    const { account, region, partition } = Stack.of(this);
    const modeloBase = modeloId.replace(/^(global|us|eu|jp|au|apac)\./, '');

    fn.addToRolePolicy(
      new iam.PolicyStatement({
        sid: 'InvocarSoOModeloConfigurado',
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        resources: [
          `arn:${partition}:bedrock:${region}:${account}:inference-profile/${modeloId}`,
          `arn:${partition}:bedrock:*::foundation-model/${modeloBase}`,
        ],
      }),
    );
    fn.addToRolePolicy(
      new iam.PolicyStatement({
        sid: 'AplicarSoOGuardrailConfigurado',
        actions: ['bedrock:ApplyGuardrail'],
        resources: [
          guardrail.guardrail.attrGuardrailArn,
          `arn:${partition}:bedrock:*:${account}:guardrail-profile/${PERFIL_DO_GUARDRAIL}`,
        ],
      }),
    );

    if (fn.role) {
      const p = particaoNoNag(partition);
      const conta = Token.isUnresolved(account) ? '<AWS::AccountId>' : account;
      Validations.of(fn.role).acknowledge(
        {
          id: `AwsSolutions-IAM5[Resource::arn:${p}:bedrock:*::foundation-model/${modeloBase}]`,
          reason:
            'O perfil de inferência entre regiões encaminha o pedido para a região dos EUA com ' +
            'capacidade, então o modelo base precisa valer em qualquer região. O modelo é fixo.',
        },
        {
          id: `AwsSolutions-IAM5[Resource::arn:${p}:bedrock:*:${conta}:guardrail-profile/${PERFIL_DO_GUARDRAIL}]`,
          reason:
            'O nível Standard do Guardrails usa o perfil entre regiões dos EUA, pelo mesmo motivo ' +
            'do modelo. O perfil é fixo e só desta conta.',
        },
      );
    }
  }
}
