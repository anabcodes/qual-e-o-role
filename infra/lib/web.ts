import { RemovalPolicy, Stack, Validations } from 'aws-cdk-lib';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import { Construct } from 'constructs';

/** O config.json que o site lê ao abrir (P10). */
export interface ConfigDoSite {
  api: string;
  seller: string;
  auth: { modo: 'cognito'; userPoolId: string; clienteId: string };
}

/** Hospedagem do frontend, só com `-c cloudfront=true`: bucket privado servido pelo CloudFront (OAC). */
export class Web extends Construct {
  readonly bucket: s3.Bucket;
  readonly distribuicao: cloudfront.Distribution;
  private readonly origem: s3.IBucket;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.bucket = new s3.Bucket(this, 'Site', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: false,
    });

    // Os tipos do CDK não seguem `exactOptionalPropertyTypes` (Bucket.isWebsite é opcional e
    // IBucket.isWebsite não): a conversão só contorna essa diferença de declaração.
    const origem = this.bucket as unknown as s3.IBucket;
    this.origem = origem;

    this.distribuicao = new cloudfront.Distribution(this, 'Distribuicao', {
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(origem),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
      },
      // O app é uma SPA: rotas desconhecidas voltam para o index.html.
      errorResponses: [
        { httpStatus: 403, responseHttpStatus: 200, responsePagePath: '/index.html' },
        { httpStatus: 404, responseHttpStatus: 200, responsePagePath: '/index.html' },
      ],
      priceClass: cloudfront.PriceClass.PRICE_CLASS_ALL,
    });

    Validations.of(this.bucket).acknowledge({
      id: 'AwsSolutions-S1',
      reason:
        'Site estático e privado, lido só pelo CloudFront. Logs de acesso ao bucket não ' +
        'trariam nada além dos logs do próprio CloudFront.',
    });
    Validations.of(this.distribuicao).acknowledge(
      {
        id: 'AwsSolutions-CFR1',
        reason: 'Sem restrição geográfica: o acesso já é controlado por convite no Cognito.',
      },
      {
        id: 'AwsSolutions-CFR2',
        reason:
          'O WAF custa a partir de US$ 5/mês por web ACL. O site só tem arquivos estáticos; ' +
          'as rotas sensíveis ficam no API Gateway, com token e limite de requisições.',
      },
      {
        id: 'AwsSolutions-CFR3',
        reason:
          'Logs de acesso do CloudFront exigem um bucket com ACLs. Ficam desligados até haver ' +
          'necessidade, para não manter um bucket de logs sem uso.',
      },
      {
        id: 'AwsSolutions-CFR4',
        reason:
          'Sem domínio próprio, o CloudFront usa o certificado padrão *.cloudfront.net, que ' +
          'não permite fixar a versão mínima de TLS. Com domínio próprio, vale TLS 1.2.',
      },
    );
  }

  /**
   * Envia o build do site (`npm run build -w apps/web`) e o config.json com as saídas do stack.
   * O config.json local (public/) fica de fora: na AWS ele aponta para o API Gateway e o Cognito.
   */
  publicar(pasta: string, config: ConfigDoSite): s3deploy.BucketDeployment {
    const envio = new s3deploy.BucketDeployment(this, 'Arquivos', {
      sources: [
        s3deploy.Source.asset(pasta, { exclude: ['config.json'] }),
        s3deploy.Source.jsonData('config.json', config),
      ],
      destinationBucket: this.origem,
      distribution: this.distribuicao,
      distributionPaths: ['/*'],
    });

    // A cópia é feita por uma Lambda que o próprio CDK cria na raiz do stack (uma só, de uso
    // interno): ela roda só no deploy, não recebe tráfego e não tem código nosso.
    const copiador = Stack.of(this).node.children.find((c) =>
      c.node.id.startsWith('Custom::CDKBucketDeployment'),
    );
    if (copiador) {
      Validations.of(copiador).acknowledge(
        {
          id: 'AwsSolutions-IAM4',
          reason:
            'Role da Lambda de cópia do CDK: a política gerenciada só permite gravar os ' +
            'próprios logs no CloudWatch.',
        },
        {
          id: 'AwsSolutions-IAM5',
          reason:
            'Permissões geradas pelo CDK para a cópia: ler o asset do site no bucket de ' +
            'assets, gravar e apagar arquivos só no bucket do site e invalidar o cache do ' +
            'CloudFront, que não aceita restringir por recurso.',
        },
        {
          id: 'AwsSolutions-L1',
          reason:
            'O runtime da Lambda de cópia é escolhido pelo próprio CDK e atualizado junto com ' +
            'a versão do aws-cdk-lib (o Dependabot cuida disso).',
        },
      );
    }
    return envio;
  }
}
