import { fileURLToPath } from 'node:url';
import { Duration, RemovalPolicy, Stack, Token, Validations } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import type { Carteira } from './carteira.js';
import type { Dados } from './dados.js';
import type { Segredos } from './segredos.js';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));

/** Motivo comum para o curinga que o `grantInvoke` do CDK gera. */
export const MOTIVO_INVOKE =
  'O sufixo ":*" cobre só as versões e aliases da mesma função, que o grantInvoke do CDK ' +
  'inclui. Nenhuma outra função fica liberada.';

/** Id lógico da função no template, como o cdk-nag o mostra nos achados. */
export function logicalId(fn: lambda.IFunction): string {
  const stack = Stack.of(fn);
  return stack.resolve(stack.getLogicalId(fn.node.defaultChild as lambda.CfnFunction)) as string;
}

export interface FuncoesProps {
  dados: Dados;
  segredos: Segredos;
  carteira: Carteira;
  /** Perfil de inferência do Bedrock, ex.: `global.anthropic.claude-opus-5-5`. */
  modelId: string;
  /** Endereço (0x...) que recebe os pagamentos x402 do seller. */
  sellerPayTo: string;
  /** Facilitador x402 que verifica e liquida os pagamentos. */
  facilitadorUrl: string;
  /** Consultas por dia à TomTom antes de o RF03 passar para a estimativa (RNF14). */
  tomtomLimiteDiario: number;
}

/** As Lambdas do seller e do buyer, cada uma com só as permissões de que precisa. */
export class Funcoes extends Construct {
  readonly sellerApi: nodejs.NodejsFunction;
  readonly sellerCarga: nodejs.NodejsFunction;
  readonly buyerApi: nodejs.NodejsFunction;
  readonly buyerAgente: nodejs.NodejsFunction;
  readonly buyerPagamento: nodejs.NodejsFunction;

  constructor(scope: Construct, id: string, props: FuncoesProps) {
    super(scope, id);
    const { dados, segredos, carteira } = props;

    const segredosEnv = {
      VIATOR_SECRET_ARN: segredos.viator.secretArn,
      TOMTOM_SECRET_ARN: segredos.tomtom.secretArn,
    };

    // Seller: lê o catálogo e chama as integrações com as chaves do Secrets Manager.
    // A Api grava o cache da agenda e do clima e o contador da cota da TomTom no catálogo.
    this.sellerApi = this.funcao('SellerApi', 'seller', 'api', {
      timeout: Duration.seconds(25),
      environment: {
        TABELA_CATALOGO: dados.catalogo.tableName,
        ...segredosEnv,
        SELLER_PAY_TO: props.sellerPayTo,
        FACILITADOR_URL: props.facilitadorUrl,
        TOMTOM_LIMITE_DIARIO: String(props.tomtomLimiteDiario),
      },
    });
    dados.catalogo.grantReadWriteData(this.sellerApi);

    this.sellerCarga = this.funcao('SellerCarga', 'seller', 'carga', {
      timeout: Duration.minutes(10),
      memorySize: 512,
      environment: { TABELA_CATALOGO: dados.catalogo.tableName, ...segredosEnv },
    });
    dados.catalogo.grantReadWriteData(this.sellerCarga);

    for (const fn of [this.sellerApi, this.sellerCarga]) {
      segredos.viator.grantRead(fn);
      segredos.tomtom.grantRead(fn);
    }

    // Pagamento: a única função com a role que assina (RNF08). Valida e registra o gasto.
    this.buyerPagamento = this.funcao('BuyerPagamento', 'buyer', 'pagamento', {
      timeout: Duration.seconds(30),
      role: carteira.rolePagamento,
      environment: {
        TABELA_ORCAMENTO: dados.orcamento.tableName,
        CHAVE_CARTEIRA_ID: carteira.chave.keyId,
      },
    });
    dados.orcamento.grantReadWriteData(this.buyerPagamento);

    // Agente: raciocina com o Bedrock e só pede pagamentos; nunca assina sozinho.
    this.buyerAgente = this.funcao('BuyerAgente', 'buyer', 'agente', {
      timeout: Duration.minutes(5),
      memorySize: 1024,
      environment: {
        TABELA_TAREFAS: dados.tarefas.tableName,
        TABELA_ORCAMENTO: dados.orcamento.tableName,
        TABELA_ROTEIROS: dados.roteiros.tableName,
        FUNCAO_PAGAMENTO: this.buyerPagamento.functionName,
        MODEL_ID: props.modelId,
      },
    });
    dados.tarefas.grantReadWriteData(this.buyerAgente);
    dados.roteiros.grantReadWriteData(this.buyerAgente);
    dados.orcamento.grantReadData(this.buyerAgente);
    this.buyerPagamento.grantInvoke(this.buyerAgente);
    this.permitirModelo(this.buyerAgente, props.modelId);

    // Api do buyer: cria a tarefa, dispara o agente (assíncrono) e guarda o teto.
    this.buyerApi = this.funcao('BuyerApi', 'buyer', 'api', {
      timeout: Duration.seconds(10),
      environment: {
        TABELA_TAREFAS: dados.tarefas.tableName,
        TABELA_ORCAMENTO: dados.orcamento.tableName,
        TABELA_ROTEIROS: dados.roteiros.tableName,
        FUNCAO_AGENTE: this.buyerAgente.functionName,
      },
    });
    dados.tarefas.grantReadWriteData(this.buyerApi);
    dados.orcamento.grantReadWriteData(this.buyerApi);
    dados.roteiros.grantReadWriteData(this.buyerApi);
    this.buyerAgente.grantInvoke(this.buyerApi);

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
        format: nodejs.OutputFormat.ESM,
        target: 'node24',
        minify: true,
        sourceMap: true,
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

  /** Bedrock só para o modelo configurado, pelo perfil de inferência entre regiões. */
  private permitirModelo(fn: nodejs.NodejsFunction, modelId: string): void {
    const { account, region, partition } = Stack.of(this);
    const modeloBase = modelId.replace(/^(global|us|eu|jp|au|apac)\./, '');
    const modeloArn = `arn:${partition}:bedrock:*::foundation-model/${modeloBase}`;

    fn.addToRolePolicy(
      new iam.PolicyStatement({
        sid: 'InvocarSoOModeloConfigurado',
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        resources: [
          `arn:${partition}:bedrock:${region}:${account}:inference-profile/${modelId}`,
          modeloArn,
          `arn:${partition}:bedrock:::foundation-model/${modeloBase}`,
        ],
      }),
    );

    if (fn.role) {
      // Com região definida, o CDK escreve a partição por extenso ("aws"); sem ela, é um token.
      const p = Token.isUnresolved(partition) ? '<AWS::Partition>' : partition;
      Validations.of(fn.role).acknowledge({
        id: `AwsSolutions-IAM5[Resource::arn:${p}:bedrock:*::foundation-model/${modeloBase}]`,
        reason:
          'O perfil de inferência entre regiões encaminha o pedido para a região com capacidade, ' +
          'então o modelo base precisa valer em qualquer região. O modelo continua fixo.',
      });
    }
  }
}
