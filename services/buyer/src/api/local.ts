import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { EventoHttp, RespostaHttp } from './app.js';
import type { Autenticar } from './autenticacao.js';

/**
 * O login local, que existe só no servidor local do buyer (P10): uma senha da linha de comando
 * e tokens que vivem na memória do processo. Na AWS, quem faz o login é o Cognito.
 */
export function loginLocal(
  senha: string,
  novoToken: () => string = () => randomBytes(24).toString('base64url'),
) {
  if (senha.length < 8) throw new Error('A senha do login local precisa de 8 caracteres ou mais.');
  const esperada = Buffer.from(senha);
  const tokens = new Map<string, string>();

  const autenticar: Autenticar = (authorization) => {
    const token = /^Bearer ([A-Za-z0-9_-]{16,})$/.exec(authorization?.trim() ?? '')?.[1];
    const pessoa = token === undefined ? undefined : tokens.get(token);
    // No servidor local só há quem roda o projeto: é a administradora.
    return Promise.resolve(pessoa === undefined ? undefined : { id: pessoa, admin: true });
  };

  return {
    /** Devolve um token novo, ou nada se a senha não bate. */
    entrar(email: string, senhaDada: string): string | undefined {
      const dada = Buffer.from(senhaDada);
      const bate = dada.length === esperada.length && timingSafeEqual(dada, esperada);
      if (!bate || email.trim() === '') return undefined;
      const token = novoToken();
      tokens.set(token, `local:${email.trim().toLowerCase()}`);
      return token;
    },
    autenticar,
  };
}

export type LoginLocal = ReturnType<typeof loginLocal>;

/** O caminho vira a rota no formato do API Gateway, como a api espera (`GET /tarefas/{id}`). */
export function rotaLocal(
  metodo: string,
  caminho: string,
): Pick<EventoHttp, 'routeKey' | 'pathParameters'> {
  // O que vem depois do "?" vira a consulta (`queryStringParameters`), à parte.
  caminho = caminho.split('?')[0] ?? caminho;
  const tarefa = /^\/tarefas\/([^/]+)$/.exec(caminho);
  if (metodo === 'GET' && tarefa?.[1] !== undefined) {
    return { routeKey: 'GET /tarefas/{id}', pathParameters: { id: decodeURIComponent(tarefa[1]) } };
  }
  const conversa = /^\/conversas\/([^/]+)$/.exec(caminho);
  if ((metodo === 'GET' || metodo === 'DELETE') && conversa?.[1] !== undefined) {
    return {
      routeKey: `${metodo} /conversas/{id}`,
      pathParameters: { id: decodeURIComponent(conversa[1]) },
    };
  }
  const votacao = /^\/v\/([^/]+)(\/voto)?$/.exec(caminho);
  if (votacao?.[1] !== undefined) {
    const voto = votacao[2] !== undefined;
    if ((metodo === 'GET' && !voto) || (metodo === 'POST' && voto)) {
      return {
        routeKey: voto ? 'POST /v/{id}/voto' : 'GET /v/{id}',
        pathParameters: { id: decodeURIComponent(votacao[1]) },
      };
    }
  }
  const salvo = /^\/meus-lugares\/([^/]+)$/.exec(caminho);
  if ((metodo === 'PUT' || metodo === 'DELETE') && salvo?.[1] !== undefined) {
    return {
      routeKey: `${metodo} /meus-lugares/{lugarId}`,
      pathParameters: { lugarId: decodeURIComponent(salvo[1]) },
    };
  }
  return { routeKey: `${metodo} ${caminho}` };
}

export interface PedidoLocal {
  metodo: string;
  caminho: string;
  /** A consulta da URL (o que vem depois do "?"). */
  consulta?: Record<string, string>;
  cabecalhos: Record<string, string | undefined>;
  corpo: string;
}

function lerLogin(corpo: string): { email: string; senha: string } | undefined {
  try {
    const dado = JSON.parse(corpo) as unknown;
    if (typeof dado !== 'object' || dado === null) return undefined;
    const { email, senha } = dado as Record<string, unknown>;
    return typeof email === 'string' && typeof senha === 'string' ? { email, senha } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * O servidor local na frente da api do buyer: libera o CORS só para o site local e atende o
 * `POST /local/entrar`. Todo o resto vai para a mesma api da Lambda (`criarApiDoBuyer`).
 */
export function servidorLocal(opcoes: {
  api: (evento: EventoHttp) => Promise<RespostaHttp>;
  login: LoginLocal;
  origem: string;
}) {
  const cors = {
    'access-control-allow-origin': opcoes.origem,
    'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'access-control-allow-headers': 'authorization,content-type',
    'access-control-max-age': '600',
    vary: 'origin',
  };
  const responder = (statusCode: number, corpo: unknown): RespostaHttp => ({
    statusCode,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    body: JSON.stringify(corpo),
  });

  return async (pedido: PedidoLocal): Promise<RespostaHttp> => {
    let resposta: RespostaHttp;
    if (pedido.metodo === 'OPTIONS') {
      resposta = { statusCode: 204, headers: {}, body: '' };
    } else if (pedido.metodo === 'POST' && pedido.caminho === '/local/entrar') {
      const dados = lerLogin(pedido.corpo);
      const token = dados && opcoes.login.entrar(dados.email, dados.senha);
      resposta = token
        ? responder(200, { token })
        : responder(401, { erro: 'E-mail ou senha não bateram.' });
    } else {
      resposta = await opcoes.api({
        ...rotaLocal(pedido.metodo, pedido.caminho),
        headers: pedido.cabecalhos,
        ...(pedido.consulta && { queryStringParameters: pedido.consulta }),
        ...(pedido.corpo !== '' && { body: pedido.corpo }),
      });
    }
    return { ...resposta, headers: { ...resposta.headers, ...cors } };
  };
}
