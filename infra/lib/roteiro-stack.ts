import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { Agendador } from './agendador.js';
import { Api } from './api.js';
import { Auth } from './auth.js';
import { Carteira } from './carteira.js';
import { Dados } from './dados.js';
import { Funcoes } from './funcoes.js';
import { Segredos } from './segredos.js';
import { Web } from './web.js';

export interface RoteiroStackProps extends StackProps {
  /** Perfil de inferência do Bedrock usado pelo agente. */
  modelId: string;
  /** Endereço (0x...) que recebe os pagamentos do seller. Vem do contexto, nunca do repositório. */
  sellerPayTo: string;
  /** Facilitador x402 (padrão do cdk.json: o x402.org, só testnet). */
  facilitadorUrl: string;
  /** Cota diária da TomTom usada pelo seller (RNF14). */
  tomtomLimiteDiario: number;
}

/** Toda a aplicação na AWS. O deploy é manual e só da Ana (P10, RNF10). */
export class RoteiroStack extends Stack {
  readonly dados: Dados;
  readonly auth: Auth;
  readonly carteira: Carteira;
  readonly funcoes: Funcoes;
  readonly api: Api;
  readonly web: Web;

  constructor(scope: Construct, id: string, props: RoteiroStackProps) {
    super(scope, id, props);

    this.dados = new Dados(this, 'Dados');
    this.auth = new Auth(this, 'Auth');
    this.carteira = new Carteira(this, 'Carteira');
    const segredos = new Segredos(this, 'Segredos');
    this.web = new Web(this, 'Web');

    this.funcoes = new Funcoes(this, 'Funcoes', {
      dados: this.dados,
      segredos,
      carteira: this.carteira,
      modelId: props.modelId,
      sellerPayTo: props.sellerPayTo,
      facilitadorUrl: props.facilitadorUrl,
      tomtomLimiteDiario: props.tomtomLimiteDiario,
    });

    this.api = new Api(this, 'Api', {
      funcoes: this.funcoes,
      userPool: this.auth.userPool,
      clienteWeb: this.auth.clienteWeb,
      origemWeb: `https://${this.web.distribuicao.distributionDomainName}`,
    });

    new Agendador(this, 'Agendador', { carga: this.funcoes.sellerCarga });

    new CfnOutput(this, 'ApiUrl', { value: this.api.httpApi.apiEndpoint });
    new CfnOutput(this, 'SiteUrl', {
      value: `https://${this.web.distribuicao.distributionDomainName}`,
    });
    new CfnOutput(this, 'UserPoolId', { value: this.auth.userPool.userPoolId });
    new CfnOutput(this, 'ClienteWebId', { value: this.auth.clienteWeb.userPoolClientId });
    new CfnOutput(this, 'ChaveCarteiraId', { value: this.carteira.chave.keyId });
    new CfnOutput(this, 'SegredoViatorArn', { value: segredos.viator.secretArn });
    new CfnOutput(this, 'SegredoTomTomArn', { value: segredos.tomtom.secretArn });
  }
}
