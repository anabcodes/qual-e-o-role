import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { Api } from './api.js';
import { Auth } from './auth.js';
import { Carteira } from './carteira.js';
import type { ConfigDoStack } from './config.js';
import { Dados } from './dados.js';
import { Funcoes } from './funcoes.js';
import { Guardrail } from './guardrail.js';
import { SiteAmplify } from './site-amplify.js';
import { type ConfigDoSite, Web } from './web.js';

/** Origem do site local (`npm run dev`), liberada no CORS sem CloudFront (com ou sem Amplify). */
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
  readonly siteAmplify: SiteAmplify | undefined;

  constructor(scope: Construct, id: string, props: QualEORoleStackProps) {
    super(scope, id, props);
    const { config } = props;

    this.dados = new Dados(this, 'Dados');
    this.dados.enviarCidades(props.pastaDasCidades);
    this.web = config.cloudfront ? new Web(this, 'Web') : undefined;
    this.siteAmplify = config.amplify
      ? new SiteAmplify(this, 'SiteAmplify', {
          ...(config.apiUrl !== undefined && { apiUrl: config.apiUrl }),
        })
      : undefined;
    // Os e-mails do login levam ao site publicado; sem site, vão sem o botão (M16).
    const siteUrl = this.siteAmplify
      ? this.siteAmplify.origem
      : this.web && `https://${this.web.distribuicao.distributionDomainName}`;
    this.auth = new Auth(this, 'Auth', { ...(siteUrl !== undefined && { siteUrl }) });
    this.carteira = new Carteira(this, 'Carteira');
    this.guardrail = new Guardrail(this, 'Guardrail');

    this.funcoes = new Funcoes(this, 'Funcoes', {
      dados: this.dados,
      carteira: this.carteira,
      guardrail: this.guardrail,
      config,
    });

    const origemWeb = this.web
      ? `https://${this.web.distribuicao.distributionDomainName}`
      : ORIGEM_LOCAL;
    // Com o Amplify, o site local (`npm run dev:aws`) continua liberado.
    const origensWeb = this.siteAmplify ? [this.siteAmplify.origem, ORIGEM_LOCAL] : [origemWeb];
    this.api = new Api(this, 'Api', {
      funcoes: this.funcoes,
      userPool: this.auth.userPool,
      clienteWeb: this.auth.clienteWeb,
      origensWeb,
    });

    const endpoint = this.api.httpApi.apiEndpoint;
    // O buyer só compra do seller desta mesma aplicação.
    this.funcoes.buyerPagamento.addEnvironment('SELLERS_PERMITIDOS', endpoint);
    this.funcoes.buyerAgente.addEnvironment('SELLER_URL', endpoint);
    // A api do buyer confere de novo o token do Cognito, além do autorizador da rota.
    this.funcoes.buyerApi.addEnvironment('USER_POOL_ID', this.auth.userPool.userPoolId);
    this.funcoes.buyerApi.addEnvironment('CLIENTE_WEB_ID', this.auth.clienteWeb.userPoolClientId);
    // Só quando o Amplify repassa /v/* para a api, o link da votação usa o domínio do site (M15).
    if (this.siteAmplify && config.apiUrl !== undefined) {
      this.funcoes.buyerApi.addEnvironment('ENDERECO_DO_SITE', this.siteAmplify.origem);
    }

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
      // Sem CloudFront, este valor vai para o apps/web/public/config.aws.json, usado pelo
      // `npm run dev:aws` e pelo build do Amplify (`npm run build:aws`).
      new CfnOutput(this, 'ConfigLocal', {
        value: Stack.of(this).toJsonString(configDoSite),
        description: 'Conteúdo do apps/web/public/config.aws.json.',
      });
    }
    if (this.siteAmplify) {
      new CfnOutput(this, 'SiteUrl', { value: this.siteAmplify.origem });
      new CfnOutput(this, 'AmplifyAppId', { value: this.siteAmplify.app.attrAppId });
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
