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
  /** Origem do frontend (CloudFront ou o site local), a única liberada no CORS. */
  origemWeb: string;
}

/** Rotas públicas do seller (x402, sem login, RF-22) e rotas do buyer (token do Cognito, RF-35). */
export const ROTAS_SELLER = [
  { metodo: apigw.HttpMethod.GET, caminho: '/catalogo' },
  { metodo: apigw.HttpMethod.GET, caminho: '/lugar/ficha' },
  { metodo: apigw.HttpMethod.GET, caminho: '/lugar/guia' },
  { metodo: apigw.HttpMethod.GET, caminho: '/clima-e-ceu' },
] as const;

export const ROTAS_BUYER = [
  { metodo: apigw.HttpMethod.POST, caminho: '/tarefas' },
  { metodo: apigw.HttpMethod.GET, caminho: '/tarefas/{id}' },
  { metodo: apigw.HttpMethod.GET, caminho: '/config' },
  { metodo: apigw.HttpMethod.PUT, caminho: '/config/teto' },
  { metodo: apigw.HttpMethod.GET, caminho: '/lugares/perto' },
  { metodo: apigw.HttpMethod.GET, caminho: '/lugares/localizar' },
  { metodo: apigw.HttpMethod.GET, caminho: '/meus-lugares' },
  { metodo: apigw.HttpMethod.PUT, caminho: '/meus-lugares/{lugarId}' },
  { metodo: apigw.HttpMethod.DELETE, caminho: '/meus-lugares/{lugarId}' },
  { metodo: apigw.HttpMethod.GET, caminho: '/conversas' },
  { metodo: apigw.HttpMethod.GET, caminho: '/conversas/{id}' },
  { metodo: apigw.HttpMethod.DELETE, caminho: '/conversas/{id}' },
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
          apigw.CorsHttpMethod.DELETE,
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
      // Limite de requisições: protege as fontes gratuitas e a conta da Ana.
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
            'Rota do seller: pública por definição (RF-22). O acesso ao dado pago é ' +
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
