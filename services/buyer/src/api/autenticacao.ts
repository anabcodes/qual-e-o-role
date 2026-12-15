import { CognitoJwtVerifier } from 'aws-jwt-verify';

/** Quem fez o pedido, segundo o token de acesso do Cognito. */
export interface Pessoa {
  /** O `sub` do Cognito: o id estável da pessoa. */
  id: string;
  /** Está no grupo `admin` do Cognito: pode mudar o teto pela tela (RF-41). */
  admin: boolean;
}

/** O grupo do Cognito de quem administra o app (a Ana). */
export const GRUPO_ADMIN = 'admin';

/** Confere o cabeçalho `authorization`; sem token válido, devolve nada (e a api responde 401). */
export type Autenticar = (authorization: string | undefined) => Promise<Pessoa | undefined>;

/** O que a api usa de um verificador de JWT: só conferir o token e devolver as claims. */
export interface Verificador {
  verify(token: string): Promise<{ sub: string; 'cognito:groups'?: unknown }>;
}

const BEARER = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;

/**
 * O verificador do Cognito confere a assinatura (pelas chaves públicas do user pool), o
 * emissor, a validade, o `token_use` (só token de acesso) e o cliente (RF-35). A rota já tem o
 * autorizador JWT do API Gateway; a api confere de novo, para não depender só da configuração
 * da rota.
 */
export function verificadorCognito(userPoolId: string, clienteId: string): Verificador {
  return CognitoJwtVerifier.create({ userPoolId, tokenUse: 'access', clientId: clienteId });
}

export function autenticacao(verificador: Verificador): Autenticar {
  return async (authorization) => {
    const token = BEARER.exec(authorization?.trim() ?? '')?.[1];
    if (!token) return undefined;
    try {
      const claims = await verificador.verify(token);
      const grupos = claims['cognito:groups'];
      return {
        id: claims.sub,
        admin: Array.isArray(grupos) && grupos.includes(GRUPO_ADMIN),
      };
    } catch {
      return undefined;
    }
  };
}
