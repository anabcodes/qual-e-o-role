import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { MENSAGEM_FORA_DO_ESCOPO, TOPICOS_NEGADOS } from '../lib/guardrail.js';
import { CABECALHOS_DO_SITE } from '../lib/site-amplify.js';
import { ORIGEM_LOCAL, QualEORoleStack } from '../lib/stack.js';
import { App } from 'aws-cdk-lib';
import { API_URL, configDeTeste, montarStack, PASTA_DAS_CIDADES } from './helpers.js';

interface Recurso {
  Properties?: Record<string, unknown>;
}
interface Declaracao {
  Action?: string | string[];
  Effect?: string;
  Resource?: unknown;
}

function template(cloudfront = false): Template {
  return Template.fromStack(montarStack({ cloudfront }).stack);
}

function acoes(d: Declaracao): string[] {
  return d.Action === undefined ? [] : Array.isArray(d.Action) ? d.Action : [d.Action];
}

/** Declarações das políticas IAM (não das políticas de chave), com o recurso de cada uma. */
function declaracoesIam(t: Template): { politica: string; declaracao: Declaracao }[] {
  const politicas = t.findResources('AWS::IAM::Policy') as Record<string, Recurso>;
  return Object.entries(politicas).flatMap(([politica, r]) => {
    const doc = r.Properties?.PolicyDocument as { Statement: Declaracao[] };
    return doc.Statement.map((declaracao) => ({ politica, declaracao }));
  });
}

describe('stack Qual é o rolê?', () => {
  it('fica em us-east-1', () => {
    expect(montarStack().stack.region).toBe('us-east-1');
  });

  it('Cognito só por convite (RF-34)', () => {
    template().hasResourceProperties('AWS::Cognito::UserPool', {
      AdminCreateUserConfig: { AllowAdminCreateUserOnly: true },
    });
  });

  it('tem o grupo admin, o único que muda o teto pela tela (RF-41)', () => {
    template().resourceCountIs('AWS::Cognito::UserPoolGroup', 1);
    template().hasResourceProperties('AWS::Cognito::UserPoolGroup', { GroupName: 'admin' });
  });

  it('carteira no KMS secp256k1, e só a role de pagamento pode assinar (RNF-01)', () => {
    const t = template();
    t.hasResourceProperties('AWS::KMS::Key', {
      KeySpec: 'ECC_SECG_P256K1',
      KeyUsage: 'SIGN_VERIFY',
      KeyPolicy: {
        Statement: Match.arrayWith([
          Match.objectLike({ Sid: 'SoARoleDePagamentoAssina', Effect: 'Deny', Action: 'kms:Sign' }),
        ]),
      },
    });

    const comSign = declaracoesIam(t).filter(({ declaracao }) =>
      acoes(declaracao).includes('kms:Sign'),
    );
    expect(comSign).toHaveLength(1);
    expect(comSign[0]?.politica).toMatch(/RolePagamento/);
  });

  it('tabelas de tarefas, orçamento, cache, Meus lugares, conversas e votações, com TTL', () => {
    const t = template();
    t.resourceCountIs('AWS::DynamoDB::Table', 6);
    t.resourcePropertiesCountIs(
      'AWS::DynamoDB::Table',
      { TimeToLiveSpecification: { AttributeName: 'expiraEm', Enabled: true } },
      3,
    );
  });

  it('bucket de cidades privado e só com HTTPS', () => {
    template().hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });
  });

  it('envia os arquivos de cidade para o bucket no deploy (P5)', () => {
    const t = template();
    t.resourceCountIs('Custom::CDKBucketDeployment', 1);
    t.hasResourceProperties('Custom::CDKBucketDeployment', {
      DestinationBucketName: Match.objectLike({ Ref: Match.stringLikeRegexp('Cidades') }),
    });
  });

  it('Guardrail no nível Standard, com ataque ao prompt e os tópicos negados (RF-28)', () => {
    const t = template();
    t.hasResourceProperties('AWS::Bedrock::Guardrail', {
      BlockedInputMessaging: MENSAGEM_FORA_DO_ESCOPO,
      BlockedOutputsMessaging: MENSAGEM_FORA_DO_ESCOPO,
      ContentPolicyConfig: {
        ContentFiltersTierConfig: { TierName: 'STANDARD' },
        FiltersConfig: Match.arrayWith([
          { Type: 'PROMPT_ATTACK', InputStrength: 'HIGH', OutputStrength: 'NONE' },
        ]),
      },
      TopicPolicyConfig: {
        TopicsTierConfig: { TierName: 'STANDARD' },
        TopicsConfig: TOPICOS_NEGADOS.map((topico) => Match.objectLike({ Name: topico.name })),
      },
      CrossRegionConfig: { GuardrailProfileArn: Match.anyValue() },
    });
    t.resourceCountIs('AWS::Bedrock::GuardrailVersion', 1);
    for (const topico of TOPICOS_NEGADOS) {
      expect(topico.name).toMatch(/^[0-9a-zA-Z-_ !?.]+$/);
    }
  });

  it('só o agente invoca o modelo, e só o modelo configurado', () => {
    const t = template();
    const comModelo = declaracoesIam(t).filter(({ declaracao }) =>
      acoes(declaracao).includes('bedrock:InvokeModel'),
    );
    expect(comModelo).toHaveLength(1);
    expect(comModelo[0]?.politica).toMatch(/BuyerAgente/);
    expect(JSON.stringify(comModelo[0]?.declaracao.Resource)).toContain(
      'claude-haiku-4-5-20251001-v1:0',
    );

    const comGuardrail = declaracoesIam(t).filter(({ declaracao }) =>
      acoes(declaracao).includes('bedrock:ApplyGuardrail'),
    );
    expect(comGuardrail).toHaveLength(1);
    expect(comGuardrail[0]?.politica).toMatch(/BuyerAgente/);
  });

  it('rotas do seller sem login e do buyer com o autorizador do Cognito', () => {
    const t = template();
    const rotas = t.findResources('AWS::ApiGatewayV2::Route') as Record<string, Recurso>;
    const porChave = Object.values(rotas).map((r) => ({
      chave: r.Properties?.RouteKey as string,
      tipo: r.Properties?.AuthorizationType as string | undefined,
    }));

    for (const chave of [
      'GET /catalogo',
      'GET /lugar/ficha',
      'GET /lugar/guia',
      'GET /clima-e-ceu',
      'GET /v/{id}',
      'POST /v/{id}/voto',
    ]) {
      expect(porChave.find((r) => r.chave === chave)?.tipo ?? 'NONE').toBe('NONE');
    }
    for (const chave of [
      'POST /tarefas',
      'GET /tarefas/{id}',
      'GET /config',
      'PUT /config/teto',
      'GET /lugares/perto',
      'GET /lugares/localizar',
      'GET /meus-lugares',
      'PUT /meus-lugares/{lugarId}',
      'DELETE /meus-lugares/{lugarId}',
      'GET /conversas',
      'GET /conversas/{id}',
      'DELETE /conversas/{id}',
      'POST /votacoes',
    ]) {
      expect(porChave.find((r) => r.chave === chave)?.tipo).toBe('JWT');
    }
  });

  it('o agente recebe o modelo e o Guardrail por variável de ambiente', () => {
    template().hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: Match.objectLike({
          MODELO_ID: 'us.anthropic.claude-haiku-4-5-20251001-v1:0',
          GUARDRAIL_ID: Match.anyValue(),
          GUARDRAIL_VERSAO: Match.anyValue(),
          BUCKET_CIDADES: Match.anyValue(),
          SELLER_URL: Match.anyValue(),
        }),
      },
    });
  });

  it('a api do buyer lê os arquivos de cidade, para as rotas de lugares (M3)', () => {
    template().hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: Match.objectLike({
          FUNCAO_AGENTE: Match.anyValue(),
          BUCKET_CIDADES: Match.anyValue(),
        }),
      },
    });
  });

  it('só a api do buyer lê e grava Meus lugares, que não some num destroy (M6)', () => {
    const t = template();
    const tabelas = Object.entries(t.findResources('AWS::DynamoDB::Table')).filter(([id]) =>
      id.startsWith('DadosMeusLugares'),
    );
    expect(tabelas).toHaveLength(1);
    const [id, tabela] = tabelas[0] ?? [];
    expect(tabela).toMatchObject({ DeletionPolicy: 'Retain' });
    const comAcesso = declaracoesIam(t).filter(({ declaracao }) =>
      JSON.stringify(declaracao.Resource).includes(String(id)),
    );
    expect(comAcesso.length).toBeGreaterThan(0);
    for (const { politica } of comAcesso) expect(politica).toMatch(/^FuncoesBuyerApi/);
    t.hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: Match.objectLike({ TABELA_MEUS_LUGARES: { Ref: id } }),
      },
    });
  });

  it('Conversas (M8): a api lê e grava, o agente só acrescenta, e a tabela não some', () => {
    const t = template();
    const tabelas = Object.entries(t.findResources('AWS::DynamoDB::Table')).filter(([id]) =>
      id.startsWith('DadosConversas'),
    );
    expect(tabelas).toHaveLength(1);
    const [id, tabela] = tabelas[0] ?? [];
    expect(tabela).toMatchObject({ DeletionPolicy: 'Retain' });
    expect(tabela).not.toHaveProperty('Properties.TimeToLiveSpecification');
    const comAcesso = declaracoesIam(t).filter(({ declaracao }) =>
      JSON.stringify(declaracao.Resource).includes(String(id)),
    );
    const politicas = new Set(
      comAcesso.map(({ politica }) => politica.replace(/[0-9A-F]{8}$/, '')),
    );
    expect([...politicas].sort()).toEqual([
      'FuncoesBuyerAgenteServiceRoleDefaultPolicy',
      'FuncoesBuyerApiServiceRoleDefaultPolicy',
    ]);
    const doAgente = comAcesso
      .filter(({ politica }) => politica.startsWith('FuncoesBuyerAgente'))
      .flatMap(({ declaracao }) => [declaracao.Action].flat());
    expect(doAgente.sort()).toEqual(['dynamodb:PutItem', 'dynamodb:UpdateItem']);
    for (const funcao of ['FuncoesBuyerAgente', 'FuncoesBuyerApi']) {
      const [, recurso] =
        Object.entries(t.findResources('AWS::Lambda::Function')).find(([nome]) =>
          nome.startsWith(funcao),
        ) ?? [];
      expect(recurso).toMatchObject({
        Properties: { Environment: { Variables: { TABELA_CONVERSAS: { Ref: id } } } },
      });
    }
  });

  it('Votações (M9): só a api acessa, expiram pelo TTL e a página tem limite próprio', () => {
    const t = template();
    const tabelas = Object.entries(t.findResources('AWS::DynamoDB::Table')).filter(([id]) =>
      id.startsWith('DadosVotacoes'),
    );
    expect(tabelas).toHaveLength(1);
    const [id, tabela] = tabelas[0] ?? [];
    expect(tabela).toMatchObject({
      Properties: { TimeToLiveSpecification: { AttributeName: 'expiraEm', Enabled: true } },
    });
    const comAcesso = declaracoesIam(t).filter(({ declaracao }) =>
      JSON.stringify(declaracao.Resource).includes(String(id)),
    );
    expect(comAcesso.length).toBeGreaterThan(0);
    for (const { politica } of comAcesso) expect(politica).toMatch(/^FuncoesBuyerApi/);
    t.hasResourceProperties('AWS::Lambda::Function', {
      Environment: { Variables: Match.objectLike({ TABELA_VOTACOES: { Ref: id } }) },
    });
    // O estágio só é atualizado depois que as rotas da votação existem.
    const rotas = Object.entries(t.findResources('AWS::ApiGatewayV2::Route'))
      .filter(([, r]) => String((r as Recurso).Properties?.RouteKey).includes('/v/{id}'))
      .map(([nome]) => nome);
    expect(rotas).toHaveLength(2);
    const [estagio] = Object.values(t.findResources('AWS::ApiGatewayV2::Stage'));
    expect(estagio?.DependsOn).toEqual(expect.arrayContaining(rotas));
    t.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      DefaultRouteSettings: Match.objectLike({ ThrottlingRateLimit: 10 }),
      RouteSettings: {
        'GET /v/{id}': { ThrottlingRateLimit: 5, ThrottlingBurstLimit: 10 },
        'POST /v/{id}/voto': { ThrottlingRateLimit: 5, ThrottlingBurstLimit: 10 },
      },
    });
  });

  it('o agente não repete uma tarefa que falhou, para não comprar de novo (P8)', () => {
    const t = template();
    const [agente] = Object.entries(t.findResources('AWS::Lambda::Function')).filter(([id]) =>
      id.startsWith('FuncoesBuyerAgente'),
    );
    expect(agente).toBeDefined();
    t.hasResourceProperties('AWS::Lambda::EventInvokeConfig', {
      FunctionName: { Ref: agente?.[0] },
      MaximumRetryAttempts: 0,
    });
  });

  describe('sem CloudFront (padrão)', () => {
    it('não cria site, libera só o localhost no CORS e mostra o config local', () => {
      const t = template(false);
      t.resourceCountIs('AWS::CloudFront::Distribution', 0);
      t.hasResourceProperties('AWS::ApiGatewayV2::Api', {
        CorsConfiguration: Match.objectLike({ AllowOrigins: [ORIGEM_LOCAL] }),
      });
      t.hasOutput('ConfigLocal', Match.anyValue());
    });
  });

  describe('com CloudFront', () => {
    it('cria o site e libera só o domínio do CloudFront no CORS', () => {
      const t = template(true);
      t.resourceCountIs('AWS::CloudFront::Distribution', 1);
      t.hasOutput('SiteUrl', Match.anyValue());
      const api = Object.values(
        t.findResources('AWS::ApiGatewayV2::Api') as Record<string, Recurso>,
      );
      const origens = JSON.stringify(
        (api[0]?.Properties?.CorsConfiguration as { AllowOrigins: unknown }).AllowOrigins,
      );
      expect(origens).toContain('DomainName');
      expect(origens).not.toContain('localhost');
    });

    it('exige a pasta do site', () => {
      const app = new App({ context: { 'aws:cdk:bundling-stacks': [] } });
      expect(
        () =>
          new QualEORoleStack(app, 'SemSite', {
            config: configDeTeste({ cloudfront: true }),
            pastaDasCidades: PASTA_DAS_CIDADES,
          }),
      ).toThrow('pastaDoSite');
    });
  });

  describe('com Amplify (M15)', () => {
    const amplify = (apiUrl?: string) =>
      Template.fromStack(
        montarStack({ amplify: true, ...(apiUrl !== undefined && { apiUrl }) }).stack,
      );
    const origensDoCors = (t: Template) => {
      const api = Object.values(
        t.findResources('AWS::ApiGatewayV2::Api') as Record<string, Recurso>,
      );
      return (api[0]?.Properties?.CorsConfiguration as { AllowOrigins: unknown[] }).AllowOrigins;
    };
    const ambienteDaApi = (t: Template) => {
      const funcoes = Object.values(
        t.findResources('AWS::Lambda::Function') as Record<string, Recurso>,
      );
      const api = funcoes.find((f) =>
        JSON.stringify(f.Properties?.Environment).includes('TABELA_VOTACOES'),
      );
      return (api?.Properties?.Environment as { Variables: Record<string, unknown> }).Variables;
    };

    it('cria o app sem Git e a branch sem build automático, sem CloudFront na conta', () => {
      const t = amplify();
      t.resourceCountIs('AWS::CloudFront::Distribution', 0);
      t.hasResourceProperties('AWS::Amplify::App', {
        Platform: 'WEB',
        CacheConfig: { Type: 'AMPLIFY_MANAGED' },
        CustomHeaders: CABECALHOS_DO_SITE,
      });
      const app = Object.values(t.findResources('AWS::Amplify::App') as Record<string, Recurso>);
      expect(app[0]?.Properties).not.toHaveProperty('Repository');
      expect(app[0]?.Properties).not.toHaveProperty('BuildSpec');
      t.hasResourceProperties('AWS::Amplify::Branch', {
        BranchName: 'main',
        Stage: 'PRODUCTION',
        EnableAutoBuild: false,
      });
      t.hasOutput('SiteUrl', Match.anyValue());
      t.hasOutput('AmplifyAppId', Match.anyValue());
      t.hasOutput('ConfigLocal', Match.anyValue());
    });

    it('libera no CORS o domínio do Amplify e o localhost (dev:aws)', () => {
      const origens = origensDoCors(amplify());
      expect(origens).toHaveLength(2);
      expect(JSON.stringify(origens[0])).toContain('DefaultDomain');
      expect(origens[1]).toBe(ORIGEM_LOCAL);
    });

    it('sem o apiUrl, só a regra da página única, e o link da votação fica na api', () => {
      const t = amplify();
      t.hasResourceProperties('AWS::Amplify::App', {
        CustomRules: [{ Source: '/<*>', Target: '/index.html', Status: '404-200' }],
      });
      expect(ambienteDaApi(t)).not.toHaveProperty('ENDERECO_DO_SITE');
    });

    it('com o apiUrl, repassa /v/* antes da regra da página única e o link usa o site', () => {
      const t = amplify(API_URL);
      t.hasResourceProperties('AWS::Amplify::App', {
        CustomRules: [
          { Source: '/v/<*>', Target: `${API_URL}/v/<*>`, Status: '200' },
          { Source: '/<*>', Target: '/index.html', Status: '404-200' },
        ],
      });
      expect(JSON.stringify(ambienteDaApi(t).ENDERECO_DO_SITE)).toContain('DefaultDomain');
    });
  });
});
