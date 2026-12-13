import { RemovalPolicy, Validations } from 'aws-cdk-lib';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';

/**
 * Chaves das APIs externas (Viator, TomTom). O CDK cria só o recipiente: o valor real é
 * gravado pela Ana no deploy (P10) e nunca passa pelo código, pelo Git ou pelo chat.
 */
export class Segredos extends Construct {
  readonly viator: secretsmanager.Secret;
  readonly tomtom: secretsmanager.Secret;

  constructor(scope: Construct, id: string) {
    super(scope, id);
    this.viator = this.segredo('Viator', 'Chave da Viator Affiliate API (nível Basic).');
    this.tomtom = this.segredo('TomTom', 'Chave da TomTom Routing API (plano Freemium).');
  }

  private segredo(id: string, description: string): secretsmanager.Secret {
    const segredo = new secretsmanager.Secret(this, id, {
      description,
      removalPolicy: RemovalPolicy.RETAIN,
    });
    Validations.of(segredo).acknowledge({
      id: 'AwsSolutions-SMG4',
      reason:
        'Chave de API de terceiro: só o painel do fornecedor gera uma nova, então a rotação ' +
        'automática do Secrets Manager não se aplica. A troca é manual, pela Ana.',
    });
    return segredo;
  }
}
