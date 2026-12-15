import * as amplify from 'aws-cdk-lib/aws-amplify';
import { Construct } from 'constructs';

/** A branch que recebe o site. Sem Git: o build vem por envio manual (`npm run publicar-site`). */
export const BRANCH_DO_SITE = 'main';

export interface SiteAmplifyProps {
  /** A API já publicada. Com ela, o Amplify repassa `/v/*` e o link da votação fica no site. */
  apiUrl?: string;
}

/**
 * Os mesmos cabeçalhos de segurança que o CloudFront põe no site (`SECURITY_HEADERS`, em web.ts),
 * menos o X-XSS-Protection, que os navegadores atuais ignoram.
 */
export const CABECALHOS_DO_SITE = [
  'customHeaders:',
  "  - pattern: '**'",
  '    headers:',
  '      - key: Strict-Transport-Security',
  '        value: max-age=31536000',
  '      - key: X-Content-Type-Options',
  '        value: nosniff',
  '      - key: X-Frame-Options',
  '        value: SAMEORIGIN',
  '      - key: Referrer-Policy',
  '        value: strict-origin-when-cross-origin',
  '',
].join('\n');

/**
 * Hospedagem do site no Amplify, só com `-c amplify=true` (M15). Ele cuida da própria distribuição
 * do CloudFront, então não pede permissão de CloudFront na conta. Sem Git e sem build na AWS: só
 * o espaço guardado e o tráfego servido são cobrados. O deploy continua manual (RNF-07).
 */
export class SiteAmplify extends Construct {
  readonly app: amplify.CfnApp;
  readonly branch: amplify.CfnBranch;
  /** `https://main.<id>.amplifyapp.com`, a origem do site. */
  readonly origem: string;

  constructor(scope: Construct, id: string, props: SiteAmplifyProps = {}) {
    super(scope, id);

    this.app = new amplify.CfnApp(this, 'App', {
      name: 'qual-e-o-role',
      description: 'Site do Qual é o rolê?, enviado à mão (sem Git).',
      platform: 'WEB',
      // Com os cookies na chave do cache: a página da votação depende do cookie do aparelho.
      cacheConfig: { type: 'AMPLIFY_MANAGED' },
      customHeaders: CABECALHOS_DO_SITE,
      // A ordem importa: vale a primeira regra que bater.
      customRules: [
        ...(props.apiUrl === undefined
          ? []
          : [{ source: '/v/<*>', target: `${props.apiUrl}/v/<*>`, status: '200' }]),
        // O site é uma página só: um caminho desconhecido abre o index.html.
        { source: '/<*>', target: '/index.html', status: '404-200' },
      ],
    });

    this.branch = new amplify.CfnBranch(this, 'Branch', {
      appId: this.app.attrAppId,
      branchName: BRANCH_DO_SITE,
      stage: 'PRODUCTION',
      enableAutoBuild: false,
    });

    this.origem = `https://${BRANCH_DO_SITE}.${this.app.attrDefaultDomain}`;
  }
}
