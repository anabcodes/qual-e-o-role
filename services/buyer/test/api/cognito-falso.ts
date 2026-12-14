import { createSign, generateKeyPairSync, type KeyObject } from 'node:crypto';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import type { Verificador } from '../../src/api/autenticacao.js';

export const USER_POOL_ID = 'us-east-1_TesteLocal';
export const CLIENTE_ID = 'cliente-web-teste';
export const EMISSOR = `https://cognito-idp.us-east-1.amazonaws.com/${USER_POOL_ID}`;
const KID = 'chave-de-teste';

const base64url = (dados: Buffer | string) => Buffer.from(dados).toString('base64url');

function novoPar() {
  return generateKeyPairSync('rsa', { modulusLength: 2048 });
}

/**
 * Cognito simulado: um par de chaves RSA gerado na memória a cada execução (nunca salvo nem
 * impresso). O verificador de verdade (`aws-jwt-verify`) recebe a chave pública pelo
 * `cacheJwks`, então nada vai para a rede, e os tokens são assinados com a privada.
 */
export function cognitoFalso() {
  const par = novoPar();
  const intruso = novoPar();

  const verificador = CognitoJwtVerifier.create({
    userPoolId: USER_POOL_ID,
    tokenUse: 'access',
    clientId: CLIENTE_ID,
  });
  const { n, e } = par.publicKey.export({ format: 'jwk' });
  verificador.cacheJwks({
    keys: [{ kty: 'RSA', n: String(n), e: String(e), kid: KID, alg: 'RS256', use: 'sig' }],
  });

  /** Um token de acesso válido para `sub`, com o que se quiser trocar nas claims. */
  const token = (
    sub: string,
    trocar: Record<string, unknown> = {},
    opcoes: { chave?: KeyObject } = {},
  ) => {
    const agora = Math.floor(Date.now() / 1000);
    const cabecalho = base64url(JSON.stringify({ alg: 'RS256', kid: KID, typ: 'JWT' }));
    const claims = base64url(
      JSON.stringify({
        sub,
        iss: EMISSOR,
        client_id: CLIENTE_ID,
        token_use: 'access',
        scope: 'aws.cognito.signin.user.admin',
        iat: agora,
        exp: agora + 3600,
        ...trocar,
      }),
    );
    const assinatura = createSign('RSA-SHA256')
      .update(`${cabecalho}.${claims}`)
      .sign(opcoes.chave ?? par.privateKey);
    return `${cabecalho}.${claims}.${base64url(assinatura)}`;
  };

  return {
    verificador: verificador as Verificador,
    token,
    /** Um token assinado por uma chave que não é a do user pool. */
    tokenDeIntruso: (sub: string) => token(sub, {}, { chave: intruso.privateKey }),
  };
}
