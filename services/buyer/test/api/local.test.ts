import { describe, expect, it, vi } from 'vitest';
import type { EventoHttp, RespostaHttp } from '../../src/api/app.js';
import { loginLocal, rotaLocal, servidorLocal } from '../../src/api/local.js';

const ORIGEM = 'http://localhost:5173';

describe('login local', () => {
  it('troca a senha certa por um token que só este processo aceita', async () => {
    const login = loginLocal('senha-local-1', () => 'token-de-teste-123456');
    expect(login.entrar('a@b.c', 'errada')).toBeUndefined();
    expect(login.entrar('', 'senha-local-1')).toBeUndefined();
    expect(login.entrar(' Ana@B.c ', 'senha-local-1')).toBe('token-de-teste-123456');
    await expect(login.autenticar('Bearer token-de-teste-123456')).resolves.toEqual({
      id: 'local:ana@b.c',
      admin: true,
    });
    await expect(login.autenticar('Bearer outro-token-qualquer-1')).resolves.toBeUndefined();
    await expect(login.autenticar(undefined)).resolves.toBeUndefined();
  });

  it('recusa senha curta e gera tokens diferentes', () => {
    expect(() => loginLocal('curta')).toThrow('8 caracteres');
    const login = loginLocal('senha-local-1');
    expect(login.entrar('a', 'senha-local-1')).not.toBe(login.entrar('a', 'senha-local-1'));
  });
});

describe('servidor local', () => {
  it('traduz o caminho na rota do API Gateway', () => {
    expect(rotaLocal('GET', '/tarefas/abc%2D1')).toEqual({
      routeKey: 'GET /tarefas/{id}',
      pathParameters: { id: 'abc-1' },
    });
    expect(rotaLocal('POST', '/tarefas')).toEqual({ routeKey: 'POST /tarefas' });
    expect(rotaLocal('PUT', '/meus-lugares/abc-1')).toEqual({
      routeKey: 'PUT /meus-lugares/{lugarId}',
      pathParameters: { lugarId: 'abc-1' },
    });
    expect(rotaLocal('DELETE', '/meus-lugares/abc-1')).toEqual({
      routeKey: 'DELETE /meus-lugares/{lugarId}',
      pathParameters: { lugarId: 'abc-1' },
    });
    expect(rotaLocal('GET', '/meus-lugares')).toEqual({ routeKey: 'GET /meus-lugares' });
    expect(rotaLocal('GET', '/conversas')).toEqual({ routeKey: 'GET /conversas' });
    expect(rotaLocal('GET', '/conversas/conversa-1')).toEqual({
      routeKey: 'GET /conversas/{id}',
      pathParameters: { id: 'conversa-1' },
    });
    expect(rotaLocal('DELETE', '/conversas/conversa-1')).toEqual({
      routeKey: 'DELETE /conversas/{id}',
      pathParameters: { id: 'conversa-1' },
    });
    expect(rotaLocal('GET', '/v/votacao-1')).toEqual({
      routeKey: 'GET /v/{id}',
      pathParameters: { id: 'votacao-1' },
    });
    expect(rotaLocal('POST', '/v/votacao-1/voto')).toEqual({
      routeKey: 'POST /v/{id}/voto',
      pathParameters: { id: 'votacao-1' },
    });
    expect(rotaLocal('POST', '/v/votacao-1')).toEqual({ routeKey: 'POST /v/votacao-1' });
    expect(rotaLocal('POST', '/votacoes')).toEqual({ routeKey: 'POST /votacoes' });
    expect(rotaLocal('GET', '/lugares/perto?lat=1&lon=2')).toEqual({
      routeKey: 'GET /lugares/perto',
    });
  });

  it('repassa a consulta da URL para a api (M3)', async () => {
    const api = vi.fn<(evento: EventoHttp) => Promise<RespostaHttp>>(() =>
      Promise.resolve({ statusCode: 200, headers: {}, body: '{}' }),
    );
    const servidor = servidorLocal({ api, login: loginLocal('senha-local-1'), origem: ORIGEM });
    await servidor({
      metodo: 'GET',
      caminho: '/lugares/localizar',
      consulta: { nome: 'UFMS' },
      cabecalhos: {},
      corpo: '',
    });
    expect(api).toHaveBeenCalledWith({
      routeKey: 'GET /lugares/localizar',
      headers: {},
      queryStringParameters: { nome: 'UFMS' },
    });
  });

  it('libera o CORS só para o site local, atende o login e repassa o resto', async () => {
    const resposta: RespostaHttp = { statusCode: 202, headers: { a: 'b' }, body: '{}' };
    const api = vi.fn<(evento: EventoHttp) => Promise<RespostaHttp>>(() =>
      Promise.resolve(resposta),
    );
    const login = loginLocal('senha-local-1', () => 'token-de-teste-123456');
    const servidor = servidorLocal({ api, login, origem: ORIGEM });

    const previa = await servidor({
      metodo: 'OPTIONS',
      caminho: '/tarefas',
      cabecalhos: {},
      corpo: '',
    });
    expect(previa.statusCode).toBe(204);
    expect(previa.headers['access-control-allow-origin']).toBe(ORIGEM);

    const entrou = await servidor({
      metodo: 'POST',
      caminho: '/local/entrar',
      cabecalhos: {},
      corpo: JSON.stringify({ email: 'a@b.c', senha: 'senha-local-1' }),
    });
    expect(JSON.parse(entrou.body)).toEqual({ token: 'token-de-teste-123456' });
    for (const corpo of ['{}', 'não é json', 'null', JSON.stringify({ email: 'a', senha: 'x' })]) {
      const recusado = await servidor({
        metodo: 'POST',
        caminho: '/local/entrar',
        cabecalhos: {},
        corpo,
      });
      expect(recusado.statusCode).toBe(401);
    }

    const repassado = await servidor({
      metodo: 'POST',
      caminho: '/tarefas',
      cabecalhos: { authorization: 'Bearer x' },
      corpo: '{"mensagem":"oi"}',
    });
    expect(repassado.headers).toMatchObject({ a: 'b', 'access-control-allow-origin': ORIGEM });
    expect(api).toHaveBeenCalledWith({
      routeKey: 'POST /tarefas',
      headers: { authorization: 'Bearer x' },
      body: '{"mensagem":"oi"}',
    });
    await servidor({ metodo: 'GET', caminho: '/config', cabecalhos: {}, corpo: '' });
    expect(api).toHaveBeenLastCalledWith({ routeKey: 'GET /config', headers: {} });
  });
});
