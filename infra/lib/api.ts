import { Duration, RemovalPolicy, Validations } from 'aws-cdk-lib';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpJwtAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type * as cognito from 'aws-cdk-lib/aws-cognito';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import type { Funcoes } from './funcoes.js';

export interface ApiProps {
  funcoes: Funcoes;
  userPool: cognito.UserPool;
  clienteWeb: cognito.UserPoolClient;
  /** Origem do frontend no CloudFront, a única liberada no CORS. */
  origemWeb: string;
}

/** Rotas públicas do seller (x402, sem login) e rotas do buyer (token do Cognito). */
export const ROTAS_SELLER = [
  { metodo: apigw.HttpMethod.GET, caminho: '/ofertas' },
  { metodo: apigw.HttpMethod.GET, caminho: '/agenda/cotacoes' },
  { metodo: apigw.HttpMethod.GET, caminho: '/bilheteria/cotacoes' },
  { metodo: apigw.HttpMethod.GET, caminho: '/mobilidade/tempo-de-trajeto' },
  // Gratuitas: as ferramentas do agente para pontos do OSM, clima e "perto de mim" (RF05 a RF07).
  { metodo: apigw.HttpMethod.GET, caminho: '/pontos' },
  { metodo: apigw.HttpMethod.GET, caminho: '/clima' },
  { metodo: apigw.HttpMethod.GET, caminho: '/cidades/proximas' },
] as const;

export const ROTAS_BUYER = [
  { metodo: apigw.HttpMethod.POST, caminho: '/tarefas' },
  { metodo: apigw.HttpMethod.GET, caminho: '/tarefas/{id}' },
  { metodo: apigw.HttpMethod.PUT, caminho: '/config/teto' },
] as const;

export class Api extends Construct {
  readonly httpApi: apigw.HttpApi;

  constructor(scope: Construct, id: string, props: ApiProps) {
    super(scope, id);

    this.httpApi = new apigw.HttpApi(this, 'HttpApi', {
      createDefaultStage: false,
      corsPreflight: {
        allowOrigins: [props.origemWeb],
        allowMethods: [
          apigw.CorsHttpMethod.GET,
          apigw.CorsHttpMethod.POST,
          apigw.CorsHttpMethod.PUT,
        ],
        allowHeaders: ['authorization', 'content-type', 'payment-signature', 'x-payment'],
        exposeHeaders: ['payment-required', 'payment-response', 'x-payment-response'],
        maxAge: Duration.hours(1),
      },
    });

    const logsDeAcesso = new logs.LogGroup(this, 'LogsDeAcesso', {
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    this.httpApi.addStage('Padrao', {
      stageName: '$default',
      autoDeploy: true,
      accessLogSettings: { destination: new apigw.LogGroupLogDestination(logsDeAcesso) },
      // Limite de requisições: protege a cota gratuita das integrações e a conta da Ana.
      throttle: { rateLimit: 10, burstLimit: 20 },
    });

    const seller = new HttpLambdaIntegration('Seller', props.funcoes.sellerApi);
    for (const rota of ROTAS_SELLER) {
      const [route] = this.httpApi.addRoutes({
        path: rota.caminho,
        methods: [rota.metodo],
        integration: seller,
      });
      if (route) {
        Validations.of(route).acknowledge({
          id: 'AwsSolutions-APIG4',
          reason:
            'Rota do seller: pública por definição (RNF09). O acesso ao dado pago é ' +
            'controlado pelo pagamento x402, não por login.',
        });
      }
    }

    const autorizador = new HttpJwtAuthorizer(
      'Cognito',
      `https://cognito-idp.${props.userPool.stack.region}.amazonaws.com/${props.userPool.userPoolId}`,
      { jwtAudience: [props.clienteWeb.userPoolClientId] },
    );
    const buyer = new HttpLambdaIntegration('Buyer', props.funcoes.buyerApi);
    for (const rota of ROTAS_BUYER) {
      this.httpApi.addRoutes({
        path: rota.caminho,
        methods: [rota.metodo],
        integration: buyer,
        authorizer: autorizador,
      });
    }
  }
}
