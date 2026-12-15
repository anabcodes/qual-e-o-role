import { Duration, RemovalPolicy, Validations } from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import { Construct } from 'constructs';
import { emailDoCodigo, emailDoConvite } from './emails.js';

export interface AuthProps {
  /** O endereço do site publicado (Amplify ou CloudFront), para o botão dos e-mails (M16). */
  siteUrl?: string;
}

/** Login só por convite (RF-34): ninguém cria conta sozinho. */
export class Auth extends Construct {
  readonly userPool: cognito.UserPool;
  /** Cliente do frontend (SPA): sem segredo, login por SRP. */
  readonly clienteWeb: cognito.UserPoolClient;

  constructor(scope: Construct, id: string, props: AuthProps = {}) {
    super(scope, id);
    const convite = emailDoConvite(props.siteUrl);
    const codigo = emailDoCodigo(props.siteUrl);

    this.userPool = new cognito.UserPool(this, 'UserPool', {
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      signInCaseSensitive: false,
      // Todo convite tem nome e e-mail. Atributos obrigatórios não mudam depois de criado o pool.
      standardAttributes: {
        fullname: { required: true, mutable: true },
        email: { required: true, mutable: true },
      },
      autoVerify: { email: true },
      // Os e-mails no estilo do site (M16). Mudá-los não recria o User Pool.
      userInvitation: { emailSubject: convite.assunto, emailBody: convite.corpo },
      userVerification: {
        emailStyle: cognito.VerificationEmailStyle.CODE,
        emailSubject: codigo.assunto,
        emailBody: codigo.corpo,
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      passwordPolicy: {
        minLength: 12,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: true,
        tempPasswordValidity: Duration.days(3),
      },
      mfa: cognito.Mfa.OPTIONAL,
      mfaSecondFactor: { otp: true, sms: false },
      deletionProtection: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    this.clienteWeb = this.userPool.addClient('Web', {
      generateSecret: false,
      authFlows: { userSrp: true },
      preventUserExistenceErrors: true,
      accessTokenValidity: Duration.hours(1),
      idTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(7),
    });

    // Quem administra o app (RF-41): só esse grupo muda o teto pela tela. A carteira é uma só,
    // e as pessoas convidadas ficam com a cota diária. A Ana entra no grupo pela CLI, uma vez.
    new cognito.CfnUserPoolGroup(this, 'GrupoAdmin', {
      userPoolId: this.userPool.userPoolId,
      groupName: 'admin',
      description: 'Administra o app: muda o teto por pedido nas Opções avançadas.',
    });

    Validations.of(this.userPool).acknowledge(
      {
        id: 'AwsSolutions-COG2',
        reason:
          'MFA por app autenticador fica disponível (opcional). Torná-lo obrigatório é decisão ' +
          'da Ana: o acesso já é só por convite, para um grupo pequeno.',
      },
      {
        id: 'AwsSolutions-COG3',
        reason:
          'A proteção avançada exige o plano Plus do Cognito, que é pago por usuário ativo. ' +
          'O projeto usa só serviços gratuitos ou de custo mínimo.',
      },
      {
        id: 'AwsSolutions-COG8',
        reason:
          'Mesmo motivo do COG3: o plano Plus é pago por usuário ativo. O acesso já é só por ' +
          'convite, com senha forte e MFA opcional.',
      },
    );
  }
}
