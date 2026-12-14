// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { criarApi, ErroDaApi, SemConexao } from '../src/api.js';
import { autenticacaoLocal, ErroDeLogin } from '../src/autenticacao.js';
import { carregarConfig, lerConfigDoSite } from '../src/config.js';
import { anterioresDe, historicoDe, useConversa, type Fala } from '../src/conversa.js';
import { consultadoEm, dadoComprado, distancia, hora, usdc } from '../src/formatos.js';
import { useLocalizacao } from '../src/localizacao.js';
import { estaCoberta } from '../src/regiao.js';
import {
  apiFalsa,
  geoQueResponde,
  PERGUNTA,
  RESULTADO,
  respostaVazia,
  SAO_PAULO,
  VOCE,
} from './ajuda.js';

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

describe('formatos', () => {
  it('mostra distância em metros abaixo de 1 km e em km acima', () => {
    expect(distancia(0.654)).toBe('650 m');
    expect(distancia(0.001)).toBe('10 m');
    expect(distancia(2.44)).toBe('2,4 km');
  });

  it('escreve USDC com vírgula e duas casas', () => {
    expect(usdc('0.05')).toBe('0,05');
    expect(usdc('0')).toBe('0,00');
    expect(usdc('abc')).toBe('abc');
  });

  it('mostra a hora de Campo Grande', () => {
    expect(hora('2026-12-13T22:00:00Z')).toBe('18h');
    expect(hora('2026-12-13T22:13:00Z')).toBe('18h13');
    expect(consultadoEm('2026-12-13T23:10:00Z')).toContain('13/12');
  });

  it('lê só dados comprados com o formato do seller', () => {
    expect(dadoComprado({ encontrado: false, motivo: 'x', consultadoEm: '' })).toBeDefined();
    expect(dadoComprado(undefined)).toBeUndefined();
    expect(dadoComprado('texto')).toBeUndefined();
  });

  it('sabe se a posição está em Campo Grande', () => {
    expect(estaCoberta(VOCE)).toBe(true);
    expect(estaCoberta(SAO_PAULO)).toBe(false);
  });
});

describe('config.json', () => {
  it('aceita o modo local e o Cognito', () => {
    expect(lerConfigDoSite({ api: 'a', seller: 's', auth: { modo: 'local' } }).auth.modo).toBe(
      'local',
    );
    expect(
      lerConfigDoSite({
        api: 'a',
        seller: 's',
        auth: { modo: 'cognito', userPoolId: 'p', clienteId: 'c' },
      }),
    ).toEqual({
      api: 'a',
      seller: 's',
      auth: { modo: 'cognito', userPoolId: 'p', clienteId: 'c' },
    });
  });

  it('recusa configuração incompleta', () => {
    for (const invalida of [
      null,
      {},
      { api: 'a', seller: 's' },
      { api: 'a', seller: 's', auth: { modo: 'cognito' } },
    ]) {
      expect(() => lerConfigDoSite(invalida)).toThrow('incompleto');
    }
  });

  it('carrega o arquivo sem cache', async () => {
    const buscar = vi.fn(() =>
      Promise.resolve(json(200, { api: 'a', seller: 's', auth: { modo: 'local' } })),
    );
    await expect(carregarConfig(buscar)).resolves.toMatchObject({ api: 'a' });
    expect(buscar).toHaveBeenCalledWith('/config.json', { cache: 'no-store' });
    await expect(carregarConfig(() => Promise.resolve(json(404, {})))).rejects.toThrow(
      'config.json',
    );
  });
});

describe('cliente da api', () => {
  it('manda o token de acesso e devolve o id da tarefa', async () => {
    const buscar = vi.fn<(url: URL, init?: RequestInit) => Promise<Response>>(() =>
      Promise.resolve(json(202, { id: 'abc' })),
    );
    const api = criarApi(
      'http://api',
      () => Promise.resolve('tok'),
      buscar as unknown as typeof fetch,
    );
    await expect(api.iniciarTarefa({ mensagem: 'oi' })).resolves.toBe('abc');
    const [url, init] = buscar.mock.calls[0] ?? [];
    expect(String(url)).toBe('http://api/tarefas');
    expect(init?.headers).toMatchObject({
      authorization: 'Bearer tok',
      'content-type': 'application/json',
    });
    expect(init?.body).toBe('{"mensagem":"oi"}');
  });

  it('lê a tarefa, a configuração e muda o teto', async () => {
    const buscar = vi.fn((url: URL) =>
      Promise.resolve(
        json(
          200,
          String(url).endsWith('/config') ? { teto: '0.05' } : { id: 'x', estado: 'concluida' },
        ),
      ),
    );
    const api = criarApi(
      'http://api',
      () => Promise.resolve(undefined),
      buscar as unknown as typeof fetch,
    );
    await expect(api.lerTarefa('a b')).resolves.toMatchObject({ estado: 'concluida' });
    expect(String(buscar.mock.calls[0]?.[0])).toBe('http://api/tarefas/a%20b');
    await expect(api.lerConfig()).resolves.toMatchObject({ teto: '0.05' });
    await api.definirTeto('0.03');
  });

  it('separa erro da api de falta de conexão', async () => {
    const comErro = criarApi(
      'http://api',
      () => Promise.resolve('t'),
      () => Promise.resolve(json(401, { erro: 'Faça login' })),
    );
    await expect(comErro.lerConfig()).rejects.toEqual(new ErroDaApi(401, 'Faça login'));
    const semCorpo = criarApi(
      'http://api',
      () => Promise.resolve('t'),
      () => Promise.resolve(new Response('x', { status: 500 })),
    );
    await expect(semCorpo.lerConfig()).rejects.toThrow('Algo deu errado');
    const semRede = criarApi(
      'http://api',
      () => Promise.resolve('t'),
      () => Promise.reject(new TypeError('rede')),
    );
    await expect(semRede.lerConfig()).rejects.toBeInstanceOf(SemConexao);
  });
});

describe('login local', () => {
  it('guarda o token do servidor local e sai', async () => {
    const buscar = vi.fn(() => Promise.resolve(json(200, { token: 'local-token' })));
    const auth = autenticacaoLocal('http://api', buscar, sessionStorage);
    expect(await auth.sessaoAtiva()).toBe(false);
    expect(await auth.entrar(' a@b.c ', 'senha')).toBe('pronto');
    expect(await auth.token()).toBe('local-token');
    expect(await auth.sessaoAtiva()).toBe(true);
    await auth.sair();
    expect(await auth.token()).toBeUndefined();
  });

  it('explica senha errada, servidor fora e o que o login local não faz', async () => {
    const errada = autenticacaoLocal(
      'http://api',
      () => Promise.resolve(json(401, {})),
      sessionStorage,
    );
    await expect(errada.entrar('a', 'b')).rejects.toMatchObject({ motivo: 'credenciais' });
    const fora = autenticacaoLocal(
      'http://api',
      () => Promise.reject(new TypeError('x')),
      sessionStorage,
    );
    await expect(fora.entrar('a', 'b')).rejects.toMatchObject({ motivo: 'indisponivel' });
    const quebrado = autenticacaoLocal(
      'http://api',
      () => Promise.resolve(json(500, {})),
      sessionStorage,
    );
    await expect(quebrado.entrar('a', 'b')).rejects.toMatchObject({ motivo: 'indisponivel' });
    await expect(fora.esqueciASenha('a')).rejects.toBeInstanceOf(ErroDeLogin);
    await expect(fora.definirNovaSenha('a')).rejects.toBeInstanceOf(ErroDeLogin);
    await expect(fora.redefinirSenha('a', 'b', 'c')).rejects.toBeInstanceOf(ErroDeLogin);
  });
});

describe('localização', () => {
  it('usa a posição do aparelho dentro de Campo Grande', () => {
    const geo = geoQueResponde(VOCE);
    const { result } = renderHook(() => useLocalizacao(geo));
    expect(result.current.estado).toEqual({ tipo: 'pronta', posicao: VOCE, origem: 'aparelho' });
  });

  it('avisa fora da cidade e quando a pessoa não libera', () => {
    const fora = geoQueResponde(SAO_PAULO);
    const negada = geoQueResponde('negada');
    expect(renderHook(() => useLocalizacao(fora)).result.current.estado.tipo).toBe('fora');
    expect(renderHook(() => useLocalizacao(negada)).result.current.estado.tipo).toBe('negada');
    expect(renderHook(() => useLocalizacao(undefined)).result.current.estado.tipo).toBe('negada');
  });

  it('aceita um ponto marcado e pede de novo', () => {
    const geo = geoQueResponde('negada');
    const { result } = renderHook(() => useLocalizacao(geo));
    act(() => {
      result.current.definir(VOCE, 'chat', 'UFMS');
    });
    expect(result.current.estado).toEqual({
      tipo: 'pronta',
      posicao: VOCE,
      origem: 'chat',
      nome: 'UFMS',
    });
    act(() => {
      result.current.pedir();
    });
    expect(result.current.estado.tipo).toBe('negada');
    expect(geo.consultas).toBe(2);
  });
});

describe('conversa', () => {
  it('monta o histórico com as opções da pergunta e respeita os limites', () => {
    const falas: Fala[] = [
      { id: '1', papel: 'pessoa', texto: 'oi', mensagem: 'oi' },
      { id: '2', papel: 'agente', resposta: PERGUNTA },
      { id: '3', papel: 'agente', erro: 'falhou', texto: 'x' },
      { id: '4', papel: 'pessoa', texto: 'z', mensagem: 'z'.repeat(5000) },
    ];
    const historico = historicoDe(falas);
    expect(historico[1]).toEqual({
      papel: 'agente',
      texto: 'Com quem você vai?\nOpções: Sozinha | Com amigos',
    });
    expect(historico).toHaveLength(3);
    expect(historico[2]?.texto).toHaveLength(4000);
    const muitas = Array.from({ length: 30 }, (_, i): Fala => ({
      id: String(i),
      papel: 'pessoa',
      texto: 'a',
      mensagem: 'a',
    }));
    expect(historicoDe(muitas)).toHaveLength(12);
  });

  it('manda os ids dos últimos 10 pedidos da conversa (M1.1)', () => {
    const falas = Array.from({ length: 12 }, (_, i): Fala => ({
      id: String(i),
      papel: 'agente',
      resposta: respostaVazia(),
      tarefaId: `tarefa-${String(i)}`,
    }));
    const pessoa: Fala = { id: 'p', papel: 'pessoa', texto: 'oi', mensagem: 'oi' };
    const anteriores = anterioresDe([pessoa, ...falas]);
    expect(anteriores).toHaveLength(10);
    expect(anteriores[0]).toBe('tarefa-2');
    expect(anterioresDe([pessoa])).toEqual([]);
  });

  it('consulta até a tarefa terminar e avisa a nova partida', async () => {
    const api = apiFalsa([{ ...RESULTADO, partida: { nome: 'UFMS', lat: 1, lon: 2 } }]);
    let consultas = 0;
    const lerTarefa = api.lerTarefa.getMockImplementation();
    api.lerTarefa.mockImplementation((id: string) => {
      consultas++;
      return consultas === 1
        ? Promise.resolve({ id, estado: 'em_andamento' as const, criadaEm: '' })
        : (lerTarefa?.(id) ?? Promise.reject(new Error('sem')));
    });
    const aoMudarPartida = vi.fn();
    const { result } = renderHook(() =>
      useConversa({ api, posicao: () => VOCE, aoMudarPartida, aoExpirar: vi.fn(), intervaloMs: 1 }),
    );
    await act(() => result.current.enviar({ texto: 'oi', mensagem: 'olá' }));
    expect(api.iniciarTarefa).toHaveBeenCalledWith({ mensagem: 'olá', posicao: VOCE });
    expect(result.current.falas).toHaveLength(2);
    expect(aoMudarPartida).toHaveBeenCalledWith({ nome: 'UFMS', lat: 1, lon: 2 });
    expect(result.current.esperando).toBe(false);
    await act(() => result.current.enviar({ texto: ' ', mensagem: ' ' }));
    expect(api.iniciarTarefa).toHaveBeenCalledTimes(1);
  });

  it('mostra falha, sem conexão e volta ao login no 401', async () => {
    const api = apiFalsa([{ motivo: 'Passou do prazo.' }]);
    const aoExpirar = vi.fn();
    const { result } = renderHook(() =>
      useConversa({
        api,
        posicao: () => undefined,
        aoMudarPartida: vi.fn(),
        aoExpirar,
        intervaloMs: 1,
      }),
    );
    await act(() => result.current.enviar({ texto: 'a', mensagem: 'a' }));
    expect(result.current.falas[1]).toMatchObject({ erro: 'falhou', texto: 'Passou do prazo.' });

    api.iniciarTarefa.mockRejectedValueOnce(new SemConexao());
    await act(() => result.current.enviar({ texto: 'b', mensagem: 'b' }));
    expect(result.current.falas[3]).toMatchObject({
      erro: 'conexao',
      envio: { texto: 'b', mensagem: 'b' },
    });

    api.iniciarTarefa.mockRejectedValueOnce(new ErroDaApi(400, 'Pedido inválido.'));
    await act(() => result.current.enviar({ texto: 'c', mensagem: 'c' }));
    expect(result.current.falas[5]).toMatchObject({ erro: 'falhou', texto: 'Pedido inválido.' });

    api.iniciarTarefa.mockRejectedValueOnce(new Error('???'));
    await act(() => result.current.enviar({ texto: 'd', mensagem: 'd' }));
    expect(result.current.falas[7]).toMatchObject({ erro: 'falhou' });

    api.iniciarTarefa.mockRejectedValueOnce(new ErroDaApi(401, 'Faça login'));
    await act(() => result.current.enviar({ texto: 'e', mensagem: 'e' }));
    expect(aoExpirar).toHaveBeenCalled();
  });

  it('desiste depois de várias falhas de conexão seguidas ao consultar', async () => {
    const api = apiFalsa([RESULTADO]);
    api.lerTarefa.mockRejectedValue(new SemConexao());
    const { result } = renderHook(() =>
      useConversa({
        api,
        posicao: () => undefined,
        aoMudarPartida: vi.fn(),
        aoExpirar: vi.fn(),
        intervaloMs: 1,
      }),
    );
    await act(() => result.current.enviar({ texto: 'a', mensagem: 'a' }));
    await waitFor(() => {
      expect(result.current.falas[1]).toMatchObject({ erro: 'conexao' });
    });
    expect(api.lerTarefa).toHaveBeenCalledTimes(5);
  });
});
