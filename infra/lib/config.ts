/** Valores que o stack recebe do contexto do CDK (cdk.json e `-c chave=valor` no deploy). */
export interface ConfigDoStack {
  /** Perfil de inferência do Bedrock usado pelo agente. */
  modeloId: string;
  /** Facilitador x402 que verifica e liquida os pagamentos (só testnet). */
  facilitadorUrl: string;
  /** Endereço (0x...) que recebe os pagamentos do seller. Nunca fica no repositório. */
  sellerPayTo: string;
  /** Contato do User-Agent exigido pela MET Norway e pela Wikimedia. Nunca fica no repositório. */
  contatoUserAgent: string;
  /** Com `true`, o site vai para o S3 + CloudFront; sem, ele roda local contra a API na AWS. */
  cloudfront: boolean;
  /** Com `true`, o stack cria o app do Amplify Hosting, que recebe o site por envio manual (M15). */
  amplify: boolean;
  /**
   * O endereço da API já publicada (saída `ApiUrl`), para o Amplify repassar `/v/*` a ela e o link
   * da votação usar o domínio do site (M15). Vem do contexto porque a regra do Amplify e o CORS
   * da API, no mesmo deploy, dependeriam um do outro (o CloudFormation recusa o ciclo).
   */
  apiUrl?: string;
}

/** O endereço padrão de um HTTP API do API Gateway em us-east-1, sem barra no fim. */
const API_URL = /^https:\/\/[a-z0-9]{10}\.execute-api\.us-east-1\.amazonaws\.com$/;

/**
 * Placeholders do synth do agente e da CI, que nunca falam com a AWS. O endereço zero é recusado
 * pelo seller ao subir, então um deploy com o placeholder nunca cobraria para ele.
 */
export const PAY_TO_DO_SYNTH = `0x${'0'.repeat(40)}`;
export const CONTATO_DO_SYNTH = 'contato@exemplo.com';

/**
 * Lê e valida o contexto. Pela CLI (deploy da Ana), o endereço do seller e o contato são
 * obrigatórios; pelo `npm run synth`, entram os placeholders.
 */
export function lerConfig(contexto: (chave: string) => unknown, pelaCli: boolean): ConfigDoStack {
  const texto = (chave: string, padraoDoSynth?: string): string => {
    const valor = contexto(chave) ?? (pelaCli ? undefined : padraoDoSynth);
    if (typeof valor !== 'string' || valor.length === 0) {
      throw new Error(`Informe o valor de contexto "${chave}": -c ${chave}=...`);
    }
    return valor;
  };

  const sellerPayTo = texto('sellerPayTo', PAY_TO_DO_SYNTH);
  if (!/^0x[0-9a-fA-F]{40}$/.test(sellerPayTo)) {
    throw new Error(
      'O endereço do seller precisa ter o formato 0x seguido de 40 dígitos hexadecimais',
    );
  }

  // Pela CLI, `-c cloudfront=true` chega como texto; no cdk.json, como booleano.
  const ligado = (chave: string) => {
    const valor = contexto(chave);
    return valor === true || valor === 'true';
  };
  const cloudfront = ligado('cloudfront');
  const amplify = ligado('amplify');
  if (cloudfront && amplify) {
    throw new Error('Escolha um jeito de hospedar o site: -c cloudfront=true ou -c amplify=true');
  }

  const apiUrl = contexto('apiUrl');
  if (apiUrl !== undefined) {
    if (!amplify) throw new Error('O apiUrl só serve com o Amplify: -c amplify=true');
    if (typeof apiUrl !== 'string' || !API_URL.test(apiUrl)) {
      throw new Error(
        'O apiUrl é a saída ApiUrl do stack: https://<id>.execute-api.us-east-1.amazonaws.com',
      );
    }
  }

  return {
    modeloId: texto('modeloId'),
    facilitadorUrl: texto('facilitadorUrl'),
    sellerPayTo,
    contatoUserAgent: texto('contatoUserAgent', CONTATO_DO_SYNTH),
    cloudfront,
    amplify,
    ...(typeof apiUrl === 'string' && { apiUrl }),
  };
}
