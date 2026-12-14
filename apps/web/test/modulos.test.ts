// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { criarApi, ErroDaApi, SemConexao } from '../src/api.js';
import { autenticacaoLocal, ErroDeLogin } from '../src/autenticacao.js';
import { carregarConfig, lerConfigDoSite } from '../src/config.js';
import { anterioresDe, historicoDe, useConversa, type Fala } from '../src/conversa.js';
import { consultadoEm, dadoComprado, distancia, hora, usdc } from '../src/formatos.js';
import { geocodificador } from '../src/geocodificacao.js';
import { verNoMaps } from '../src/maps.js';
import { CHAVE_DO_LOCAL, useLocalizacao, useNomeDoLocal } from '../src/localizacao.js';
import { estaCoberta } from '../src/regiao.js';
import {
  apiFalsa,
  armazenamentoFalso,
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

  it('lista, salva e remove Meus lugares pelo id, sem mandar dados do lugar (M6)', async () => {
    const LUGAR = { id: 'a b', nome: 'X', tipo: 'Museu', lat: 1, lon: 2, salvoEm: 'agora' };
    const buscar = vi.fn<(url: URL, init?: RequestInit) => Promise<Response>>((_url, init) =>
      Promise.resolve(
        json(
          200,
          init?.method === 'GET'
            ? { lugares: [LUGAR] }
            : init?.method === 'PUT'
              ? { lugar: LUGAR }
              : { removido: 'a b' },
        ),
      ),
    );
    const api = criarApi(
      'http://api',
      () => Promise.resolve('tok'),
      buscar as unknown as typeof fetch,
    );
    await expect(api.meusLugares()).resolves.toEqual([LUGAR]);
    await expect(api.salvarLugar('a b')).resolves.toEqual(LUGAR);
    await api.removerLugar('a b');
    const chamadas = buscar.mock.calls.map(
      ([url, init]) => `${String(init?.method)} ${String(url)}`,
    );
    expect(chamadas).toEqual([
      'GET http://api/meus-lugares',
      'PUT http://api/meus-lugares/a%20b',
      'DELETE http://api/meus-lugares/a%20b',
    ]);
    expect(buscar.mock.calls[1]?.[1]?.body).toBeUndefined();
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
    const armazenamento = armazenamentoFalso();
    const { result } = renderHook(() => useLocalizacao(geo, armazenamento));
    expect(result.current.estado).toEqual({
      tipo: 'pronta',
      posicao: VOCE,
      origem: 'aparelho',
      coberta: true,
    });
  });

  it('usa a posição também fora da cidade (M3) e avisa quando a pessoa não libera', () => {
    const fora = geoQueResponde(SAO_PAULO);
    const negada = geoQueResponde('negada');
    const vazio = armazenamentoFalso();
    expect(renderHook(() => useLocalizacao(fora, vazio)).result.current.estado).toEqual({
      tipo: 'pronta',
      posicao: SAO_PAULO,
      origem: 'aparelho',
      coberta: false,
    });
    expect(renderHook(() => useLocalizacao(negada, vazio)).result.current.estado.tipo).toBe(
      'negada',
    );
    expect(renderHook(() => useLocalizacao(undefined, vazio)).result.current.estado.tipo).toBe(
      'negada',
    );
  });

  it('guarda o local escolhido à mão em 4 casas e pede de novo esquecendo-o (M3)', () => {
    const geo = geoQueResponde('negada');
    const armazenamento = armazenamentoFalso();
    const { result } = renderHook(() => useLocalizacao(geo, armazenamento));
    act(() => {
      result.current.definir({ lat: -20.462234, lon: -54.555567 }, 'chat', 'UFMS');
    });
    expect(result.current.estado).toEqual({
      tipo: 'pronta',
      posicao: { lat: -20.462234, lon: -54.555567 },
      origem: 'chat',
      nome: 'UFMS',
      coberta: true,
    });
    expect(JSON.parse(armazenamento.getItem(CHAVE_DO_LOCAL) ?? '')).toEqual({
      lat: -20.4622,
      lon: -54.5556,
      origem: 'chat',
      nome: 'UFMS',
    });
    act(() => {
      result.current.pedir();
    });
    expect(result.current.estado.tipo).toBe('negada');
    expect(armazenamento.getItem(CHAVE_DO_LOCAL)).toBeNull();
    expect(geo.consultas).toBe(2);
  });

  it('na próxima visita, abre no local guardado sem perguntar ao aparelho (M3)', () => {
    const geo = geoQueResponde(SAO_PAULO);
    const guardado = { lat: VOCE.lat, lon: VOCE.lon, origem: 'mapa' };
    const armazenamento = armazenamentoFalso({ [CHAVE_DO_LOCAL]: JSON.stringify(guardado) });
    const { result } = renderHook(() => useLocalizacao(geo, armazenamento));
    expect(result.current.estado).toEqual({
      tipo: 'pronta',
      posicao: VOCE,
      origem: 'mapa',
      coberta: true,
    });
    expect(geo.consultas).toBe(0);
  });

  it('ignora um local guardado inválido ou fora da cidade (M3)', () => {
    for (const valor of [
      '{',
      'null',
      JSON.stringify({ lat: 'x', lon: 1, origem: 'mapa' }),
      JSON.stringify({ lat: VOCE.lat, lon: VOCE.lon, origem: 'aparelho' }),
      JSON.stringify({ ...SAO_PAULO, origem: 'mapa' }),
    ]) {
      const geo = geoQueResponde(VOCE);
      const armazenamento = armazenamentoFalso({ [CHAVE_DO_LOCAL]: valor });
      const { result } = renderHook(() => useLocalizacao(geo, armazenamento));
      expect(result.current.estado).toMatchObject({ origem: 'aparelho' });
      expect(geo.consultas).toBe(1);
    }
  });

  it('segue sem guardar quando o armazenamento falha (M3)', () => {
    const bloqueado = () => {
      throw new Error('bloqueado');
    };
    const quebrado: Storage = {
      length: 0,
      key: () => null,
      getItem: bloqueado,
      setItem: bloqueado,
      removeItem: bloqueado,
      clear: bloqueado,
    };
    const geo = geoQueResponde(VOCE);
    const { result } = renderHook(() => useLocalizacao(geo, quebrado));
    act(() => {
      result.current.definir(VOCE, 'mapa');
    });
    expect(result.current.estado).toMatchObject({ origem: 'mapa' });
    act(() => {
      result.current.pedir();
    });
    expect(result.current.estado).toMatchObject({ origem: 'aparelho' });
  });
});

describe('nome do local (M3)', () => {
  const PERTO = { nome: 'Parque das Nações Indígenas', tipo: 'Parque', distanciaKm: 0.3 };

  it('em Campo Grande, usa o lugar conhecido mais perto, sem geocodificar', async () => {
    const api = apiFalsa();
    api.lugarPerto.mockResolvedValue(PERTO);
    const geocodificar = vi.fn();
    const estado = { tipo: 'pronta', posicao: VOCE, origem: 'aparelho', coberta: true } as const;
    const { result } = renderHook(() => useNomeDoLocal(estado, api, geocodificar));
    expect(result.current).toEqual({});
    await waitFor(() => {
      expect(result.current).toEqual({ nome: PERTO.nome });
    });
    expect(api.lugarPerto).toHaveBeenCalledWith(VOCE);
    expect(geocodificar).not.toHaveBeenCalled();
  });

  it('sem lugar perto ou com erro da api, fica sem nome', async () => {
    const api = apiFalsa();
    api.lugarPerto.mockRejectedValueOnce(new Error('x'));
    const estado = { tipo: 'pronta', posicao: VOCE, origem: 'aparelho', coberta: true } as const;
    const geocodificar = vi.fn();
    const { result } = renderHook(() => useNomeDoLocal(estado, api, geocodificar));
    await waitFor(() => {
      expect(api.lugarPerto).toHaveBeenCalled();
    });
    expect(result.current).toEqual({});
  });

  it('fora da cidade, geocodifica só a posição do aparelho', async () => {
    const api = apiFalsa();
    const geocodificar = vi.fn(() =>
      Promise.resolve({ texto: 'Bela Vista, São Paulo', cidade: 'São Paulo' }),
    );
    const aparelho = {
      tipo: 'pronta',
      posicao: SAO_PAULO,
      origem: 'aparelho',
      coberta: false,
    } as const;
    const { result } = renderHook(() => useNomeDoLocal(aparelho, api, geocodificar));
    await waitFor(() => {
      expect(result.current).toEqual({ nome: 'Bela Vista, São Paulo', cidade: 'São Paulo' });
    });
    expect(api.lugarPerto).not.toHaveBeenCalled();

    const vazio = vi.fn(() => Promise.resolve(undefined));
    const semNome = renderHook(() => useNomeDoLocal(aparelho, api, vazio));
    await waitFor(() => {
      expect(vazio).toHaveBeenCalled();
    });
    expect(semNome.result.current).toEqual({});

    const marcado = { ...aparelho, origem: 'mapa' } as const;
    const outro = vi.fn();
    renderHook(() => useNomeDoLocal(marcado, api, outro));
    expect(outro).not.toHaveBeenCalled();
  });

  it('não procura nome quando o local já tem um', () => {
    const api = apiFalsa();
    const estado = {
      tipo: 'pronta',
      posicao: VOCE,
      origem: 'nome',
      nome: 'UFMS',
      coberta: true,
    } as const;
    const geocodificar = vi.fn();
    const { result } = renderHook(() => useNomeDoLocal(estado, api, geocodificar));
    expect(result.current).toEqual({});
    expect(api.lugarPerto).not.toHaveBeenCalled();
  });
});

describe('links do Google Maps (M4)', () => {
  const lugar = { nome: 'Bioparque Pantanal', lat: -20.4598, lon: -54.5686 };

  it('busca pelo nome, o endereço e a cidade, e só pelo nome e a cidade sem endereço', () => {
    expect(verNoMaps({ ...lugar, endereco: 'Av. Afonso Pena, 601' })).toBe(
      'https://www.google.com/maps/search/?api=1&query=Bioparque+Pantanal%2C+Av.+Afonso+Pena%2C+601%2C+Campo+Grande+-+MS',
    );
    expect(verNoMaps(lugar)).toBe(
      'https://www.google.com/maps/search/?api=1&query=Bioparque+Pantanal%2C+Campo+Grande+-+MS',
    );
  });
});

describe('geocodificação reversa (M3)', () => {
  it('pede bairro e cidade em português e junta sem repetir', async () => {
    const buscar = vi.fn(() =>
      Promise.resolve(
        json(200, { locality: 'Bela Vista', city: 'São Paulo', principalSubdivision: 'SP' }),
      ),
    );
    await expect(geocodificador(buscar)(SAO_PAULO)).resolves.toEqual({
      texto: 'Bela Vista, São Paulo',
      cidade: 'São Paulo',
    });
    const url = new URL(String((buscar.mock.calls[0] as unknown[])[0]));
    expect(url.origin + url.pathname).toBe(
      'https://api.bigdatacloud.net/data/reverse-geocode-client',
    );
    expect(url.searchParams.get('localityLanguage')).toBe('pt');

    const mesma = vi.fn(() => Promise.resolve(json(200, { locality: 'Recife', city: 'Recife' })));
    await expect(geocodificador(mesma)(SAO_PAULO)).resolves.toMatchObject({ texto: 'Recife' });
  });

  it('devolve nada quando o serviço falha ou não sabe', async () => {
    await expect(
      geocodificador(() => Promise.resolve(json(500, {})))(SAO_PAULO),
    ).resolves.toBeUndefined();
    await expect(
      geocodificador(() => Promise.resolve(json(200, {})))(SAO_PAULO),
    ).resolves.toBeUndefined();
    await expect(
      geocodificador(() => Promise.reject(new Error('rede')))(SAO_PAULO),
    ).resolves.toBeUndefined();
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
      texto:
        'Vai chover. Prefere esperar ou um lugar coberto?\nOpções: Esperar a chuva | Um lugar coberto',
    });
    expect(historico).toHaveLength(3);
    expect(historico[2]?.texto).toHaveLength(4000);
    // Depois de recomendar, a pergunta para afinar vai junto com o texto da recomendação.
    const afinar = historicoDe([
      {
        id: '5',
        papel: 'agente',
        resposta: respostaVazia({
          texto: 'Separei 3 lugares.',
          pergunta: { texto: 'Quer algo mais calmo?', opcoes: ['Sim', 'Não'] },
        }),
      },
    ]);
    expect(afinar[0]?.texto).toBe('Separei 3 lugares.\nQuer algo mais calmo?\nOpções: Sim | Não');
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
