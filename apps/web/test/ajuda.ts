import { vi } from 'vitest';
import { type ApiDoBuyer, ErroDaApi, type LugarAchado, type LugarPerto } from '../src/api.js';
import type { Autenticacao } from '../src/autenticacao.js';
import type {
  ConfigDoBuyer,
  ConversaGravada,
  LugarSalvo,
  Resposta,
  ResumoDaConversa,
  Tarefa,
} from '../src/tipos.js';

/** Dentro de Campo Grande (perto do Parque das Nações Indígenas). */
export const VOCE = { lat: -20.4622, lon: -54.5555 };
export const SAO_PAULO = { lat: -23.55, lon: -46.63 };

/** Geolocalização falsa; `consultas` conta quantas vezes a posição foi pedida. */
export function geoQueResponde(
  posicao: { lat: number; lon: number } | 'negada',
): Geolocation & { consultas: number } {
  const geo = {
    consultas: 0,
    getCurrentPosition(sucesso: PositionCallback, falha?: PositionErrorCallback | null) {
      geo.consultas++;
      if (posicao === 'negada') {
        falha?.({ code: 1, message: 'negada' } as GeolocationPositionError);
      } else {
        sucesso({
          coords: { latitude: posicao.lat, longitude: posicao.lon },
        } as GeolocationPosition);
      }
    },
    watchPosition: () => 0,
    clearWatch: () => undefined,
  };
  return geo;
}

export function respostaVazia(parcial: Partial<Resposta> = {}): Resposta {
  return {
    texto: '',
    foraDoEscopo: false,
    lugares: [],
    padroes: [],
    avisos: [],
    compras: [],
    bloqueios: [],
    total: { gasto: '0', reservado: '0', teto: '0.05' },
    creditos: [],
    ...parcial,
  };
}

const CONSULTA = '2026-12-13T23:10:00.000Z';

export const FICHA = {
  encontrado: true,
  consultadoEm: CONSULTA,
  dados: {
    wikidata: 'Q1',
    nome: 'Morada dos Baís',
    descricao: 'Casarão histórico do Centro',
    tipos: ['centro cultural'],
    desde: 1918,
    patrimonio: ['patrimônio tombado'],
    site: 'https://exemplo.org',
    temArtigoNaWikipedia: true,
    posicao: { lat: -20.46, lon: -54.6 },
    distanciaKm: 0.1,
    foto: {
      titulo: 'Arquivo:Morada.jpg',
      url: 'https://upload.wikimedia.org/morada.jpg',
      largura: 800,
      altura: 600,
      pagina: 'https://commons.wikimedia.org/wiki/File:Morada.jpg',
      autor: 'Fulana',
      licenca: 'CC BY-SA 4.0',
    },
  },
  creditos: [{ fonte: 'Wikidata', licenca: 'CC0 1.0', url: 'https://www.wikidata.org/wiki/Q1' }],
};

export const GUIA = {
  encontrado: true,
  consultadoEm: CONSULTA,
  dados: {
    titulo: 'Parque das Nações Indígenas',
    artigo: 'https://pt.wikipedia.org/wiki/Parque',
    resumo: 'Um parque urbano grande.',
    secoes: [{ titulo: 'Eventos', texto: 'Shows na concha acústica. E muito mais coisa.' }],
    fotos: [
      {
        titulo: 'Arquivo:Parque.jpg',
        url: 'https://upload.wikimedia.org/parque.jpg',
        largura: 800,
        altura: 600,
        pagina: 'https://commons.wikimedia.org/wiki/File:Parque.jpg',
        autor: 'Beltrano',
        licenca: 'CC BY 4.0',
      },
    ],
  },
  creditos: [
    {
      fonte: 'Wikipedia, artigo "Parque"',
      licenca: 'CC BY-SA 4.0',
      url: 'https://pt.wikipedia.org/wiki/Parque',
      aviso: 'Trechos resumidos do artigo.',
    },
  ],
};

export const CLIMA = {
  encontrado: true,
  consultadoEm: CONSULTA,
  dados: {
    posicao: { lat: -20.4695, lon: -54.5462 },
    horas: [
      { hora: '2026-12-13T22:00:00Z', temperaturaC: 25.4, chuvaMm: 0 },
      { hora: '2026-12-13T23:00:00Z', temperaturaC: 24, chuvaMm: 1.2 },
      { hora: '2026-12-14T00:00:00Z' },
    ],
    chuva: { totalMm: 1.2, horasComChuva: 1, vaiChover: true },
    sol: { por: '2026-12-13T22:13:00Z' },
    lua: { fase: 'crescente', graus: 60 },
  },
  creditos: [
    {
      fonte: 'Dados da MET Norway',
      licenca: 'NLOD 2.0 e CC BY 4.0',
      url: 'https://api.met.no/doc/License',
    },
  ],
};

const lugar = (id: string, nome: string, extra: object = {}) => ({
  id,
  nome,
  tipo: 'parque',
  nomeDoTipo: 'Parque',
  lat: -20.46,
  lon: -54.55,
  distanciaKm: 0.65,
  arLivre: true,
  horario: 'confirme o horário' as const,
  fontes: [{ dataset: 'meta', licenca: 'CDLA-Permissive-2.0' }],
  ...extra,
});

export const RESULTADO = respostaVazia({
  texto: 'Separei 3 lugares perto de você.',
  lugares: [
    lugar('a', 'Parque das Nações Indígenas', { guia: GUIA, clima: CLIMA }),
    lugar('b', 'Morada dos Baís', {
      arLivre: false,
      distanciaKm: 2.4,
      endereco: 'Av. Noroeste, 5140',
      ficha: FICHA,
    }),
    lugar('c', 'Praça Ary Coelho', {
      ficha: { encontrado: false, consultadoEm: CONSULTA, motivo: 'Sem item no Wikidata.' },
    }),
  ],
  padroes: ['a pé', 'agora'],
  avisos: ['O clima não respondeu agora.'],
  compras: [
    {
      oferta: 'guia',
      lugar: 'Parque das Nações Indígenas',
      valor: '0.03',
      estado: 'confirmada',
      transacao: `0x${'a'.repeat(64)}`,
      motivo: 'Pra saber o que tem pra fazer.',
      em: '2026-12-13T23:10:00Z',
    },
    {
      oferta: 'ficha',
      lugar: 'Morada dos Baís',
      valor: '0.01',
      estado: 'reservada',
      em: '2026-12-13T23:10:01Z',
    },
    {
      oferta: 'clima',
      lugar: 'Parque das Nações Indígenas',
      valor: '0.02',
      estado: 'liberada',
      em: '2026-12-13T23:10:02Z',
    },
  ],
  bloqueios: [
    {
      oferta: 'ficha',
      lugar: 'Praça Ary Coelho',
      valor: '0.01',
      motivo: 'o teto já foi usado.',
      em: '2026-12-13T23:10:03Z',
    },
  ],
  total: { gasto: '0.03', reservado: '0.01', teto: '0.05' },
  creditos: ['Lugares: Overture Maps Foundation'],
});

export const PERGUNTA = respostaVazia({
  texto: 'Vai chover. Prefere esperar ou um lugar coberto?',
  pergunta: {
    texto: 'Vai chover. Prefere esperar ou um lugar coberto?',
    opcoes: ['Esperar a chuva', 'Um lugar coberto'],
  },
});

/**
 * Uma api falsa: cada pedido devolve a próxima resposta da fila. As conversas (M8) ficam
 * gravadas como na api de verdade: o primeiro pedido cria a conversa, os outros continuam.
 */
export function apiFalsa(respostas: (Resposta | Partial<Tarefa>)[] = []) {
  const fila = [...respostas];
  const tarefas = new Map<string, Tarefa>();
  const conversas = new Map<string, ConversaGravada>();
  let numeroDaConversa = 0;
  // O relógio da api falsa parte da hora real do teste: a lista agrupa as conversas pela data de
  // hoje ("Hoje", "Ontem"), e uma data fixa quebrava o teste depois da meia-noite em UTC (na CI).
  let relogio = Date.now();
  const agora = () => new Date((relogio += 60_000)).toISOString();
  // Meus lugares (M6): como a api de verdade, salva pelo id com os dados do lugar das respostas.
  let salvos: LugarSalvo[] = [];
  const conhecidos = respostas.flatMap((r) => ('lugares' in r ? r.lugares : []));
  let numero = 0;
  let teto = '0.05';
  const api = {
    iniciarTarefa: vi.fn<ApiDoBuyer['iniciarTarefa']>((pedido) => {
      const continuar =
        pedido.conversaId === undefined ? undefined : conversas.get(pedido.conversaId);
      if (pedido.conversaId !== undefined && !continuar) {
        return Promise.reject(new ErroDaApi(404, 'Conversa não encontrada.'));
      }
      const id = `tarefa-${String(++numero)}`;
      const em = agora();
      const conversa: ConversaGravada = continuar ?? {
        conversa: {
          id: `conversa-${String(++numeroDaConversa)}`,
          titulo: pedido.texto ?? pedido.mensagem,
          criadaEm: em,
          atualizadaEm: em,
        },
        falas: [],
      };
      conversas.set(conversa.conversa.id, conversa);
      conversa.conversa.atualizadaEm = em;
      conversa.falas.push({
        papel: 'pessoa',
        tarefaId: id,
        texto: pedido.texto ?? pedido.mensagem,
        mensagem: pedido.mensagem,
        em,
      });
      const proxima = fila.shift();
      const tarefa: Tarefa =
        proxima && 'texto' in proxima
          ? { id, estado: 'concluida', criadaEm: '', resposta: proxima }
          : { id, estado: 'falhou', criadaEm: '', ...proxima };
      tarefas.set(id, tarefa);
      conversa.falas.push(
        tarefa.resposta
          ? { papel: 'agente', tarefaId: id, resposta: tarefa.resposta, em }
          : { papel: 'agente', tarefaId: id, estado: 'falhou', motivo: tarefa.motivo ?? 'Falhou.' },
      );
      return Promise.resolve({ id, conversaId: conversa.conversa.id });
    }),
    lerTarefa: vi.fn((id: string): Promise<Tarefa> =>
      Promise.resolve(tarefas.get(id) ?? { id, estado: 'em_andamento', criadaEm: '' }),
    ),
    lerConfig: vi.fn(() =>
      Promise.resolve<ConfigDoBuyer>({
        teto,
        tetoPadrao: '0.05',
        tetoMaximo: '1',
        podeMudarTeto: true,
        cota: { diaria: '0.3', usada: '0.12', resta: '0.18' },
        carteira: null,
        rede: 'Base Sepolia',
      }),
    ),
    definirTeto: vi.fn((novo: string) => {
      teto = novo;
      return Promise.resolve();
    }),
    lugarPerto: vi.fn<ApiDoBuyer['lugarPerto']>(() => Promise.resolve<LugarPerto | null>(null)),
    localizar: vi.fn<ApiDoBuyer['localizar']>(() => Promise.resolve<LugarAchado[]>([])),
    meusLugares: vi.fn<ApiDoBuyer['meusLugares']>(() => Promise.resolve([...salvos])),
    salvarLugar: vi.fn<ApiDoBuyer['salvarLugar']>((id, estado) => {
      const lugar = conhecidos.find((l) => l.id === id);
      if (!lugar) return Promise.reject(new Error('Lugar não encontrado.'));
      const antes = salvos.find((l) => l.id === id);
      const salvo: LugarSalvo = {
        id,
        nome: lugar.nome,
        tipo: lugar.nomeDoTipo,
        lat: lugar.lat,
        lon: lugar.lon,
        ...(lugar.endereco !== undefined && { endereco: lugar.endereco }),
        estado: estado ?? antes?.estado ?? 'quero_ir',
        salvoEm: '2026-12-14T20:00:00.000Z',
      };
      // Como a api: trocar o estado mantém o lugar no mesmo ponto da lista.
      salvos = antes
        ? salvos.map((l) => (l.id === id ? salvo : l))
        : [salvo, ...salvos.filter((l) => l.id !== id)];
      return Promise.resolve(salvo);
    }),
    removerLugar: vi.fn<ApiDoBuyer['removerLugar']>((id) => {
      salvos = salvos.filter((l) => l.id !== id);
      return Promise.resolve();
    }),
    conversas: vi.fn<ApiDoBuyer['conversas']>(() =>
      Promise.resolve(
        [...conversas.values()]
          .map((c): ResumoDaConversa => ({ ...c.conversa }))
          .sort((a, b) => b.atualizadaEm.localeCompare(a.atualizadaEm)),
      ),
    ),
    lerConversa: vi.fn<ApiDoBuyer['lerConversa']>((id) => {
      const conversa = conversas.get(id);
      return conversa
        ? Promise.resolve(structuredClone(conversa))
        : Promise.reject(new ErroDaApi(404, 'Conversa não encontrada.'));
    }),
    apagarConversa: vi.fn<ApiDoBuyer['apagarConversa']>((id) =>
      conversas.delete(id)
        ? Promise.resolve()
        : Promise.reject(new ErroDaApi(404, 'Conversa não encontrada.')),
    ),
    // Votação do rolê (M9): como a api, só a partir de uma tarefa que existe.
    criarVotacao: vi.fn<ApiDoBuyer['criarVotacao']>((tarefaId) =>
      tarefas.has(tarefaId)
        ? Promise.resolve({
            id: `votacao-${tarefaId}`,
            url: `https://api.exemplo/v/votacao-${tarefaId}`,
            expiraEm: '2026-12-15T20:00:00.000Z',
          })
        : Promise.reject(new ErroDaApi(404, 'Resposta não encontrada.')),
    ),
  } satisfies ApiDoBuyer;
  return api;
}

/** Um localStorage só do teste, para um teste não herdar o local guardado por outro. */
export function armazenamentoFalso(inicial: Record<string, string> = {}): Storage {
  const dados = new Map(Object.entries(inicial));
  return {
    get length() {
      return dados.size;
    },
    key: (i: number) => [...dados.keys()][i] ?? null,
    getItem: (chave: string) => dados.get(chave) ?? null,
    setItem: (chave: string, valor: string) => {
      dados.set(chave, valor);
    },
    removeItem: (chave: string) => {
      dados.delete(chave);
    },
    clear: () => {
      dados.clear();
    },
  };
}

export function autenticacaoFalsa(parcial: Partial<Autenticacao> = {}): Autenticacao {
  return {
    sessaoAtiva: vi.fn(() => Promise.resolve(false)),
    entrar: vi.fn(() => Promise.resolve('pronto' as const)),
    definirNovaSenha: vi.fn(() => Promise.resolve()),
    esqueciASenha: vi.fn(() => Promise.resolve()),
    redefinirSenha: vi.fn(() => Promise.resolve()),
    token: vi.fn(() => Promise.resolve('token')),
    sair: vi.fn(() => Promise.resolve()),
    ...parcial,
  };
}
