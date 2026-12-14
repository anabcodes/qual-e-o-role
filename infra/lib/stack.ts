import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { Api } from './api.js';
import { Auth } from './auth.js';
import { Carteira } from './carteira.js';
import type { ConfigDoStack } from './config.js';
import { Dados } from './dados.js';
import { Funcoes } from './funcoes.js';
import { Guardrail } from './guardrail.js';
import { type ConfigDoSite, Web } from './web.js';

/** Origem do site local (`npm run dev`), liberada no CORS quando não há CloudFront. */
export const ORIGEM_LOCAL = 'http://localhost:5173';

export interface QualEORoleStackProps extends StackProps {
  config: ConfigDoStack;
  /** Pasta com o build do frontend. Obrigatória com `cloudfront`. */
  pastaDoSite?: string;
  /** Pasta com os arquivos de cidade (`services/buyer/dados/cidades`). */
  pastaDasCidades: string;
}

/** Toda a aplicação na AWS. O deploy é manual e só da Ana (P11, RNF-07). */
export class QualEORoleStack extends Stack {
  readonly dados: Dados;
  readonly auth: Auth;
  readonly carteira: Carteira;
  readonly guardrail: Guardrail;
  readonly funcoes: Funcoes;
  readonly api: Api;
  readonly web: Web | undefined;

  constructor(scope: Construct, id: string, props: QualEORoleStackProps) {
    super(scope, id, props);
    const { config } = props;

    this.dados = new Dados(this, 'Dados');
    this.dados.enviarCidades(props.pastaDasCidades);
    this.auth = new Auth(this, 'Auth');
    this.carteira = new Carteira(this, 'Carteira');
    this.guardrail = new Guardrail(this, 'Guardrail');
    this.web = config.cloudfront ? new Web(this, 'Web') : undefined;

    this.funcoes = new Funcoes(this, 'Funcoes', {
      dados: this.dados,
      carteira: this.carteira,
      guardrail: this.guardrail,
      config,
    });

    const origemWeb = this.web
      ? `https://${this.web.distribuicao.distributionDomainName}`
      : ORIGEM_LOCAL;
    this.api = new Api(this, 'Api', {
      funcoes: this.funcoes,
      userPool: this.auth.userPool,
      clienteWeb: this.auth.clienteWeb,
      origemWeb,
    });

    const endpoint = this.api.httpApi.apiEndpoint;
    // O buyer só compra do seller desta mesma aplicação.
    this.funcoes.buyerPagamento.addEnvironment('SELLERS_PERMITIDOS', endpoint);
    this.funcoes.buyerAgente.addEnvironment('SELLER_URL', endpoint);
    // A api do buyer confere de novo o token do Cognito, além do autorizador da rota.
    this.funcoes.buyerApi.addEnvironment('USER_POOL_ID', this.auth.userPool.userPoolId);
    this.funcoes.buyerApi.addEnvironment('CLIENTE_WEB_ID', this.auth.clienteWeb.userPoolClientId);

    // O seller e o buyer ficam no mesmo API Gateway; o site lê os endereços do config.json.
    const configDoSite: ConfigDoSite = {
      api: endpoint,
      seller: endpoint,
      auth: {
        modo: 'cognito',
        userPoolId: this.auth.userPool.userPoolId,
        clienteId: this.auth.clienteWeb.userPoolClientId,
      },
    };

    if (this.web) {
      if (props.pastaDoSite === undefined) {
        throw new Error('Com cloudfront, informe a pasta com o build do site (pastaDoSite)');
      }
      this.web.publicar(props.pastaDoSite, configDoSite);
      new CfnOutput(this, 'SiteUrl', { value: origemWeb });
    } else {
      // Sem CloudFront, a Ana copia este valor para o config.json do site local.
      new CfnOutput(this, 'ConfigLocal', {
        value: Stack.of(this).toJsonString(configDoSite),
        description: 'Conteúdo do apps/web/public/config.json para o site local.',
      });
    }

    new CfnOutput(this, 'ApiUrl', { value: endpoint });
    new CfnOutput(this, 'UserPoolId', { value: this.auth.userPool.userPoolId });
    new CfnOutput(this, 'ClienteWebId', { value: this.auth.clienteWeb.userPoolClientId });
    new CfnOutput(this, 'ChaveCarteiraId', { value: this.carteira.chave.keyId });
    new CfnOutput(this, 'TabelaOrcamento', { value: this.dados.orcamento.tableName });
    new CfnOutput(this, 'BucketCidades', { value: this.dados.cidades.bucketName });
    new CfnOutput(this, 'GuardrailId', { value: this.guardrail.guardrail.attrGuardrailId });
  }
}
