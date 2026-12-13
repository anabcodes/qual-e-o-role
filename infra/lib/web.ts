import { RemovalPolicy, Validations } from 'aws-cdk-lib';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';

/**
 * Hospedagem do frontend: bucket privado servido só pelo CloudFront (OAC).
 * O envio dos arquivos do site entra no P9, quando o frontend existir.
 */
export class Web extends Construct {
  readonly bucket: s3.Bucket;
  readonly distribuicao: cloudfront.Distribution;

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
}
