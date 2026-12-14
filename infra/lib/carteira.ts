import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as kms from 'aws-cdk-lib/aws-kms';
import { Construct } from 'constructs';

/**
 * Carteira do buyer (RNF-01). A chave privada nasce e fica no KMS: ninguém a exporta.
 * Só a role de pagamento assina, e a política da chave nega `kms:Sign` a qualquer outra
 * identidade, inclusive administradores da conta.
 */
export class Carteira extends Construct {
  readonly chave: kms.Key;
  /** Role da função de pagamento: a única que pode pedir uma assinatura. */
  readonly rolePagamento: iam.Role;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.rolePagamento = new iam.Role(this, 'RolePagamento', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: 'Única identidade que pode assinar com a chave da carteira do buyer.',
    });

    this.chave = new kms.Key(this, 'Chave', {
      description: 'Carteira do buyer (secp256k1). A chave privada nunca sai do KMS.',
      keySpec: kms.KeySpec.ECC_SECG_P256K1,
      keyUsage: kms.KeyUsage.SIGN_VERIFY,
      // Perder a chave é perder a carteira: nunca apagar junto com o stack.
      removalPolicy: RemovalPolicy.RETAIN,
      pendingWindow: Duration.days(30),
    });

    // Numa política de chave, resources ['*'] significa "esta chave": não há outro ARN possível.
    this.chave.addToResourcePolicy(
      // nosemgrep: cdk-iam-wildcard-resource
      new iam.PolicyStatement({
        sid: 'SoARoleDePagamentoAssina',
        effect: iam.Effect.DENY,
        principals: [new iam.AnyPrincipal()],
        actions: ['kms:Sign'],
        resources: ['*'],
        conditions: { ArnNotEquals: { 'aws:PrincipalArn': this.rolePagamento.roleArn } },
      }),
    );

    this.chave.grant(this.rolePagamento, 'kms:Sign', 'kms:GetPublicKey');
  }
}
