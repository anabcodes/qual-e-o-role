import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { ROTAS_BUYER, ROTAS_SELLER } from '../lib/api.js';
import { CONTA, MODEL_ID, PAY_TO, REGIAO, montarStack } from './helpers.js';

interface Declaracao {
  Effect: string;
  Action: string | string[];
  Resource?: unknown;
  Condition?: unknown;
}
interface Politica {
  Properties: { PolicyDocument: { Statement: Declaracao[] }; Roles: { Ref: string }[] };
}

const { stack } = montarStack();
const template = Template.fromStack(stack);
const idDe = (construct: { node: { defaultChild?: unknown } }): string =>
  stack.getLogicalId(construct.node.defaultChild as never);

const acoes = (d: Declaracao): string[] => (Array.isArray(d.Action) ? d.Action : [d.Action]);
/** Roles que recebem alguma das ações nas políticas IAM do stack. */
function rolesCom(acao: string): string[] {
  const politicas = Object.values(template.findResources('AWS::IAM::Policy')) as Politica[];
  return politicas
    .filter((p) => p.Properties.PolicyDocument.Statement.some((d) => acoes(d).includes(acao)))
    .flatMap((p) => p.Properties.Roles.map((r) => r.Ref));
}

describe('Auth', () => {
  it('não permite auto-cadastro: conta só por convite', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      AdminCreateUserConfig: { AllowAdminCreateUserOnly: true },
      UsernameAttributes: ['email'],
    });
  });

  it('o cliente do frontend não tem segredo e usa SRP', () => {
    template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      GenerateSecret: false,
      ExplicitAuthFlows: Match.arrayWith(['ALLOW_USER_SRP_AUTH']),
    });
  });
});

describe('Carteira', () => {
  const rolePagamento = idDe(stack.carteira.rolePagamento);

  it('a chave é secp256k1, só para assinar, e não some com o stack', () => {
    template.hasResource('AWS::KMS::Key', {
      Properties: { KeySpec: 'ECC_SECG_P256K1', KeyUsage: 'SIGN_VERIFY' },
      DeletionPolicy: 'Retain',
    });
  });

  it('a política da chave nega kms:Sign a qualquer um que não seja a role de pagamento', () => {
    template.hasResourceProperties('AWS::KMS::Key', {
      KeyPolicy: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Deny',
            Action: 'kms:Sign',
            Principal: { AWS: '*' },
            Condition: {
              ArnNotEquals: { 'aws:PrincipalArn': { 'Fn::GetAtt': [rolePagamento, 'Arn'] } },
            },
          }),
        ]),
      },
    });
  });

  it('só a role de pagamento recebe kms:Sign no IAM', () => {
    expect(rolesCom('kms:Sign')).toEqual([rolePagamento]);
  });

  it('a função de pagamento usa a role de pagamento', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Role: { 'Fn::GetAtt': [rolePagamento, 'Arn'] },
    });
  });
});

describe('Funcoes', () => {
  it('todas as Lambdas usam Node 24 em ARM', () => {
    const funcoes = template.findResources('AWS::Lambda::Function');
    expect(Object.keys(funcoes)).toHaveLength(5);
    template.allResourcesProperties('AWS::Lambda::Function', {
      Runtime: 'nodejs24.x',
      Architectures: ['arm64'],
    });
  });

  it('só o agente invoca o Bedrock, e só o modelo configurado', () => {
    const roleAgente = idDe(stack.funcoes.buyerAgente.role as never);
    expect(rolesCom('bedrock:InvokeModel')).toEqual([roleAgente]);
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Sid: 'InvocarSoOModeloConfigurado',
            // Match.arrayWith respeita a ordem; o CDK ordena os ARNs ao minimizar a política.
            Resource: Match.arrayWith([
              'arn:aws:bedrock:*::foundation-model/anthropic.claude-opus-5-5',
              `arn:aws:bedrock:${REGIAO}:${CONTA}:inference-profile/${MODEL_ID}`,
            ]),
          }),
        ]),
      },
    });
  });

  it('o agente não pode ler os segredos das integrações', () => {
    const roleAgente = idDe(stack.funcoes.buyerAgente.role as never);
    expect(rolesCom('secretsmanager:GetSecretValue')).not.toContain(roleAgente);
  });

  it('a Api do seller recebe o endereço de pagamento, o facilitador e a cota da TomTom', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Handler: 'index.api',
      Environment: {
        Variables: Match.objectLike({
          SELLER_PAY_TO: PAY_TO,
          FACILITADOR_URL: 'https://x402.org/facilitator',
          TOMTOM_LIMITE_DIARIO: '2000',
        }),
      },
    });
  });
});

describe('Dados', () => {
  it('quatro tabelas sob demanda, com PITR e retidas', () => {
    expect(Object.keys(template.findResources('AWS::DynamoDB::Table'))).toHaveLength(4);
    template.allResourcesProperties('AWS::DynamoDB::Table', {
      BillingMode: 'PAY_PER_REQUEST',
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
      DeletionProtectionEnabled: true,
    });
  });
});

describe('Api', () => {
  const rotas = template.findResources('AWS::ApiGatewayV2::Route') as Record<
    string,
    { Properties: { RouteKey: string; AuthorizationType?: string } }
  >;
  const porChave = new Map(Object.values(rotas).map((r) => [r.Properties.RouteKey, r.Properties]));

  it.each(ROTAS_SELLER.map((r) => `${r.metodo} ${r.caminho}`))(
    'a rota do seller %s é pública (x402, sem login)',
    (chave) => {
      expect(porChave.get(chave)?.AuthorizationType ?? 'NONE').toBe('NONE');
    },
  );

  it.each(ROTAS_BUYER.map((r) => `${r.metodo} ${r.caminho}`))(
    'a rota do buyer %s exige o token do Cognito',
    (chave) => {
      expect(porChave.get(chave)?.AuthorizationType).toBe('JWT');
    },
  );

  it('o estágio tem logs de acesso e limite de requisições', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default',
      AccessLogSettings: Match.objectLike({ DestinationArn: Match.anyValue() }),
      DefaultRouteSettings: { ThrottlingRateLimit: 10, ThrottlingBurstLimit: 20 },
    });
  });
});

describe('Agendador', () => {
  it('Viator todo dia e OSM toda semana, no horário de Brasília', () => {
    template.resourceCountIs('AWS::Scheduler::Schedule', 2);
    template.hasResourceProperties('AWS::Scheduler::Schedule', {
      ScheduleExpression: 'cron(0 5 * * ? *)',
      ScheduleExpressionTimezone: 'America/Sao_Paulo',
    });
    template.hasResourceProperties('AWS::Scheduler::Schedule', {
      ScheduleExpression: 'cron(0 4 ? * SUN *)',
      ScheduleExpressionTimezone: 'America/Sao_Paulo',
    });
  });
});

describe('Web', () => {
  it('o bucket do site é privado e só aceita HTTPS', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });
    template.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Deny',
            Condition: { Bool: { 'aws:SecureTransport': 'false' } },
          }),
        ]),
      },
    });
  });

  it('o CloudFront lê o bucket por OAC e redireciona para HTTPS', () => {
    template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        DefaultCacheBehavior: Match.objectLike({ ViewerProtocolPolicy: 'redirect-to-https' }),
      }),
    });
  });
});
