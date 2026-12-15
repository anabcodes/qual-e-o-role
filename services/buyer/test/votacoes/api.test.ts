import { describe, expect, it } from 'vitest';
import type { Resposta } from '../../src/agente/tarefa.js';
import { TarefasEmMemoria } from '../../src/agente/tarefas.js';
import { criarApiDoBuyer, type EventoHttp } from '../../src/api/app.js';
import { autenticacao } from '../../src/api/autenticacao.js';
import { OrcamentoEmMemoria } from '../../src/carteira/orcamento.js';
import { ConversasEmMemoria } from '../../src/conversas/conversas.js';
import { LugaresSalvosEmMemoria } from '../../src/lugares/salvos.js';
import { VotacoesEmMemoria } from '../../src/votacoes/votacoes.js';
import { CIDADE } from '../agente/ajuda.js';
import { cognitoFalso } from '../api/cognito-falso.js';

const ANA = 'sub-ana';
const BIA = 'sub-bia';
const INICIO = new Date('2026-12-14T20:00:00Z');
const DIA = 24 * 60 * 60_000;
const DOMINIO = 'abc123.execute-api.us-east-1.amazonaws.com';

const LUGAR = {
  tipo: 'parque',
  nomeDoTipo: 'Parque',
  lat: -20.45,
  lon: -54.57,
  distanciaKm: 1.2,
  arLivre: true,
  horario: 'Confira o horário antes de ir.',
  fontes: [],
};

function respostaCom(nomes: string[]): Resposta {
  return {
    texto: 'Achei estas opções.',
    lugares: nomes.map((nome, i) => ({
      ...LUGAR,
      id: `lugar-${String(i)}`,
      nome,
      ...(i === 0 && { endereco: 'Av. Afonso Pena, 7000' }),
    })),
    creditos: ['Lugares: Overture Maps Foundation'],
  } as unknown as Resposta;
}

async function montar(
  opcoes: { limites?: { porDia: number; votantes: number }; enderecoDoSite?: string } = {},
) {
  const cognito = cognitoFalso();
  const tarefas = new TarefasEmMemoria();
  const votacoes = new VotacoesEmMemoria(opcoes.limites);
  let agora = INICIO;
  let ids = 0;
  let votantes = 0;
  const api = criarApiDoBuyer({
    autenticar: autenticacao(cognito.verificador),
    tarefas,
    orcamento: new OrcamentoEmMemoria(),
    iniciarAgente: () => Promise.resolve(),
    enderecoDaCarteira: () => Promise.resolve('0x1'),
    cidades: () => Promise.resolve([CIDADE]),
    salvos: new LugaresSalvosEmMemoria(),
    conversas: new ConversasEmMemoria(),
    votacoes,
    agora: () => agora,
    novoId: () => `votacao-${String(++ids).padStart(4, '0')}`,
    novoVotante: () => `aparelho-${String(++votantes).padStart(12, '0')}`,
    ...(opcoes.enderecoDoSite !== undefined && { enderecoDoSite: opcoes.enderecoDoSite }),
  });

  // Uma tarefa concluída da Ana, com três lugares, e uma da Bia.
  for (const [id, dono] of [
    ['tarefa-ana-1', ANA],
    ['tarefa-bia-1', BIA],
  ] as const) {
    await tarefas.criar({ id, dono, criadaEm: INICIO.toISOString() });
    await tarefas.concluir(
      id,
      respostaCom(['Parque das Nações', 'Orla Morena', 'Horto <Florestal>']),
      INICIO,
    );
  }

  const chamar = (evento: EventoHttp) => api(evento);
  const criar = (token: string | undefined, tarefaId: string, dominio = DOMINIO) =>
    chamar({
      routeKey: 'POST /votacoes',
      headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
      requestContext: { domainName: dominio },
      body: JSON.stringify({ tarefaId }),
    }).then((r) => ({ ...r, json: JSON.parse(r.body) as Record<string, unknown> }));
  const pagina = (id: string, cookie?: string, consulta?: Record<string, string>) =>
    chamar({
      routeKey: 'GET /v/{id}',
      pathParameters: { id },
      ...(cookie !== undefined && { cookies: [cookie] }),
      ...(consulta !== undefined && { queryStringParameters: consulta }),
    });
  const votar = (id: string, opcao: string, cookie?: string, dominio = DOMINIO) =>
    chamar({
      routeKey: 'POST /v/{id}/voto',
      pathParameters: { id },
      headers: { host: dominio },
      requestContext: { domainName: dominio },
      body: new URLSearchParams({ opcao }).toString(),
      ...(cookie !== undefined && { cookies: [cookie] }),
    });

  return {
    cognito,
    tarefas,
    votacoes,
    criar,
    pagina,
    votar,
    chamar,
    avancar: (ms: number) => {
      agora = new Date(agora.getTime() + ms);
    },
  };
}

/** O `votante=...` do Set-Cookie, como o navegador mandaria de volta. */
const cookieDe = (cookies: string[] | undefined) => cookies?.[0]?.split(';')[0] ?? '';

describe('criar a votação (M9)', () => {
  it('sem login, 401 e nada é criado', async () => {
    const { criar, votacoes } = await montar();
    const resposta = await criar(undefined, 'tarefa-ana-1');
    expect(resposta.statusCode).toBe(401);
    expect(votacoes.votacoes.size).toBe(0);
  });

  it('a partir da tarefa da própria pessoa: as opções vêm da resposta gravada', async () => {
    const { criar, votacoes, cognito } = await montar();
    const resposta = await criar(cognito.token(ANA), 'tarefa-ana-1');

    expect(resposta.statusCode).toBe(201);
    expect(resposta.json).toEqual({
      id: 'votacao-0001',
      url: `https://${DOMINIO}/v/votacao-0001`,
      expiraEm: new Date(INICIO.getTime() + DIA).toISOString(),
    });
    const votacao = votacoes.votacoes.get('votacao-0001');
    expect(votacao?.dono).toBe(ANA);
    expect(votacao?.opcoes).toHaveLength(3);
    expect(votacao?.opcoes[0]).toEqual({
      nome: 'Parque das Nações',
      tipo: 'Parque',
      endereco: 'Av. Afonso Pena, 7000',
      mapa: 'https://www.google.com/maps/search/?api=1&query=Parque+das+Na%C3%A7%C3%B5es%2C+Av.+Afonso+Pena%2C+7000%2C+Campo+Grande+-+MS',
    });
    // Nada da posição nem da distância vai para a votação (RNF-06).
    expect(JSON.stringify(votacao)).not.toMatch(/lat|lon|distancia/);
  });

  it('a tarefa de outra pessoa conta como inexistente: 404', async () => {
    const { criar, votacoes, cognito } = await montar();
    const resposta = await criar(cognito.token(ANA), 'tarefa-bia-1');
    expect(resposta.statusCode).toBe(404);
    expect((await criar(cognito.token(ANA), 'tarefa-nao-existe')).statusCode).toBe(404);
    expect((await criar(cognito.token(ANA), '../x')).statusCode).toBe(400);
    expect(votacoes.votacoes.size).toBe(0);
  });

  it('uma resposta com menos de dois lugares, ou ainda sem resposta, não vira votação', async () => {
    const { criar, cognito, tarefas, votacoes } = await montar();
    const token = cognito.token(ANA);
    await tarefas.criar({ id: 'tarefa-ana-2', dono: ANA, criadaEm: INICIO.toISOString() });
    expect((await criar(token, 'tarefa-ana-2')).statusCode).toBe(400);
    await tarefas.concluir('tarefa-ana-2', respostaCom(['Parque das Nações']), INICIO);
    const resposta = await criar(token, 'tarefa-ana-2');
    expect(resposta.statusCode).toBe(400);
    expect(resposta.json.erro).toMatch(/opções suficientes/);
    expect(votacoes.votacoes.size).toBe(0);
  });

  it('a votação mostra no máximo 5 opções', async () => {
    const { criar, cognito, tarefas, votacoes } = await montar();
    await tarefas.criar({ id: 'tarefa-ana-3', dono: ANA, criadaEm: INICIO.toISOString() });
    await tarefas.concluir(
      'tarefa-ana-3',
      respostaCom(['A', 'B', 'C', 'D', 'E', 'F', 'G']),
      INICIO,
    );
    await criar(cognito.token(ANA), 'tarefa-ana-3');
    expect(votacoes.votacoes.get('votacao-0001')?.opcoes.map((o) => o.nome)).toEqual([
      'A',
      'B',
      'C',
      'D',
      'E',
    ]);
  });

  it('o limite do dia: passou dele, 429', async () => {
    const { criar, cognito, tarefas } = await montar({ limites: { porDia: 2, votantes: 50 } });
    const token = cognito.token(ANA);
    for (const id of ['tarefa-ana-2', 'tarefa-ana-3']) {
      await tarefas.criar({ id, dono: ANA, criadaEm: INICIO.toISOString() });
      await tarefas.concluir(id, respostaCom(['A', 'B']), INICIO);
    }
    expect((await criar(token, 'tarefa-ana-1')).statusCode).toBe(201);
    expect((await criar(token, 'tarefa-ana-2')).statusCode).toBe(201);
    const terceira = await criar(token, 'tarefa-ana-3');
    expect(terceira.statusCode).toBe(429);
    expect(terceira.json.erro).toMatch(/votações hoje/);
  });

  it('pedir de novo para a mesma resposta devolve o mesmo link, sem criar outra (M13)', async () => {
    const { criar, cognito, votacoes, avancar } = await montar({
      limites: { porDia: 1, votantes: 50 },
    });
    const token = cognito.token(ANA);
    const primeira = await criar(token, 'tarefa-ana-1');
    avancar(60 * 60_000);
    const denovo = await criar(token, 'tarefa-ana-1');
    expect(denovo.statusCode).toBe(200);
    expect(denovo.json).toEqual(primeira.json);
    expect(votacoes.votacoes.size).toBe(1);
    // Depois das 24 horas, a mesma resposta pode virar uma votação nova.
    avancar(DIA);
    const nova = await criar(token, 'tarefa-ana-1');
    expect(nova.statusCode).toBe(201);
    expect(nova.json.id).toBe('votacao-0002');
  });

  it('se a marca na tarefa falhar, a votação criada vale do mesmo jeito', async () => {
    const { criar, cognito, tarefas, votacoes } = await montar();
    tarefas.marcarVotacao = () => Promise.reject(new Error('DynamoDB fora'));
    const erros: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => erros.push(args);
    try {
      const resposta = await criar(cognito.token(ANA), 'tarefa-ana-1');
      expect(resposta.statusCode).toBe(201);
      expect(votacoes.votacoes.size).toBe(1);
      expect(JSON.stringify(erros)).toContain('votacao_sem_marca');
    } finally {
      console.error = original;
    }
  });

  it('no servidor local, o link é http', async () => {
    const { criar, cognito } = await montar();
    const resposta = await criar(cognito.token(ANA), 'tarefa-ana-1', 'localhost:4022');
    expect(resposta.json.url).toBe('http://localhost:4022/v/votacao-0001');
  });

  it('com o site no Amplify, o link usa o domínio do site, que repassa /v/* (M15)', async () => {
    const site = 'https://main.d1abc.amplifyapp.com';
    const { criar, cognito, pagina, votar } = await montar({ enderecoDoSite: site });
    const resposta = await criar(cognito.token(ANA), 'tarefa-ana-1');
    expect(resposta.json.url).toBe(`${site}/v/votacao-0001`);
    // O resto não muda: a página e o voto usam caminhos relativos, que valem no domínio do site.
    expect((await pagina('votacao-0001')).body).toContain('action="/v/votacao-0001/voto"');
    const voto = await votar('votacao-0001', '0');
    expect(voto.headers.location).toBe('/v/votacao-0001?votou=1');
    expect(voto.cookies?.[0]).toContain('Path=/v/votacao-0001');
  });
});

describe('a página pública da votação (M9)', () => {
  it('abre sem login, com as opções, o Maps e os créditos, e sem dados de quem criou', async () => {
    const { criar, pagina, cognito } = await montar();
    await criar(cognito.token(ANA), 'tarefa-ana-1');
    const resposta = await pagina('votacao-0001');

    expect(resposta.statusCode).toBe(200);
    expect(resposta.headers['content-type']).toMatch(/text\/html/);
    expect(resposta.headers['x-robots-tag']).toMatch(/noindex/);
    expect(resposta.headers['content-security-policy']).toMatch(/default-src 'none'/);
    expect(resposta.headers['content-security-policy']).not.toMatch(/script-src|unsafe/);
    expect(resposta.body).toContain('Bora decidir o rolê?');
    expect(resposta.body).toContain('Parque das Nações');
    expect(resposta.body).toContain('Av. Afonso Pena, 7000');
    expect(resposta.body).toContain('https://www.google.com/maps/search/?api=1&amp;query=');
    expect(resposta.body).toContain('Lugares: Overture Maps Foundation');
    expect(resposta.body).toContain('Termina em 24 h');
    expect(resposta.body).toContain('O placar aparece depois do seu voto');
    // O texto é escapado: um nome com < > não vira HTML.
    expect(resposta.body).toContain('Horto &lt;Florestal&gt;');
    expect(resposta.body).not.toContain(ANA);
    expect(resposta.body).not.toMatch(/<script/i);
  });

  it('o voto grava um cookie do aparelho, volta para a página e mostra o placar', async () => {
    const { criar, pagina, votar, cognito } = await montar();
    await criar(cognito.token(ANA), 'tarefa-ana-1');

    const voto = await votar('votacao-0001', '1');
    expect(voto.statusCode).toBe(303);
    expect(voto.headers.location).toBe('/v/votacao-0001?votou=1');
    expect(voto.cookies?.[0]).toMatch(
      /^votante=aparelho-0+1; Path=\/v\/votacao-0001; Max-Age=86400; HttpOnly; SameSite=Lax; Secure$/,
    );

    const depois = await pagina('votacao-0001', cookieDe(voto.cookies), { votou: '1' });
    expect(depois.body).toContain('Seu voto');
    expect(depois.body).toContain('1 pessoa votou');
    expect(depois.body).toContain('aria-label="100% dos votos"><span class="l100">');
    // Logo depois do voto, a cédula cai na urna (só no `?votou=1`).
    expect(depois.body).toContain('Voto na urna!');
    const recarregada = await pagina('votacao-0001', cookieDe(voto.cookies));
    expect(recarregada.body).not.toContain('Voto na urna!');
  });

  it('o mesmo aparelho troca o voto, sem contar duas vezes', async () => {
    const { criar, votar, votacoes, cognito } = await montar();
    await criar(cognito.token(ANA), 'tarefa-ana-1');
    const primeiro = await votar('votacao-0001', '0');
    const cookie = cookieDe(primeiro.cookies);
    await votar('votacao-0001', '2', cookie);

    const votos = await votacoes.votos('votacao-0001');
    expect(votos.size).toBe(1);
    expect([...votos.values()]).toEqual([2]);
  });

  it('um cookie inventado não é usado: o aparelho ganha um id novo', async () => {
    const { criar, votar, votacoes, cognito } = await montar();
    await criar(cognito.token(ANA), 'tarefa-ana-1');
    const voto = await votar('votacao-0001', '0', 'votante=<x>');
    expect(cookieDe(voto.cookies)).toBe('votante=aparelho-000000000001');
    expect([...(await votacoes.votos('votacao-0001')).keys()]).toEqual(['aparelho-000000000001']);
  });

  it('o limite de votantes: um aparelho novo além dele não entra', async () => {
    const { criar, votar, votacoes, cognito } = await montar({
      limites: { porDia: 20, votantes: 2 },
    });
    await criar(cognito.token(ANA), 'tarefa-ana-1');
    const primeiro = await votar('votacao-0001', '0');
    await votar('votacao-0001', '1');
    const terceiro = await votar('votacao-0001', '1');

    expect(terceiro.statusCode).toBe(409);
    expect(terceiro.body).toContain('chegou ao máximo de votos');
    expect((await votacoes.votos('votacao-0001')).size).toBe(2);
    // Quem já votou ainda troca o voto.
    expect((await votar('votacao-0001', '2', cookieDe(primeiro.cookies))).statusCode).toBe(303);
  });

  it('opção inválida: 400 e nenhum voto', async () => {
    const { criar, votar, votacoes, cognito } = await montar();
    await criar(cognito.token(ANA), 'tarefa-ana-1');
    for (const opcao of ['3', '-1', 'a', '', '10']) {
      expect((await votar('votacao-0001', opcao)).statusCode).toBe(400);
    }
    expect((await votacoes.votos('votacao-0001')).size).toBe(0);
  });

  it('depois de 24 horas, 410, mesmo antes de o TTL apagar', async () => {
    const { criar, pagina, votar, votacoes, cognito, avancar } = await montar();
    await criar(cognito.token(ANA), 'tarefa-ana-1');
    avancar(DIA - 60_000);
    expect((await pagina('votacao-0001')).body).toContain('Termina em 1 min');
    avancar(60_000);

    const resposta = await pagina('votacao-0001');
    expect(resposta.statusCode).toBe(410);
    expect(resposta.body).toContain('Esta votação já terminou');
    expect((await votar('votacao-0001', '0')).statusCode).toBe(410);
    expect((await votacoes.votos('votacao-0001')).size).toBe(0);
  });

  it('uma votação que não existe: 404, com a página de aviso', async () => {
    const { pagina, votar } = await montar();
    for (const id of ['votacao-9999', '<script>', '']) {
      const resposta = await pagina(id);
      expect(resposta.statusCode).toBe(404);
      expect(resposta.body).toContain('Votação não encontrada');
    }
    expect((await votar('votacao-9999', '0')).statusCode).toBe(404);
  });

  it('no servidor local, o cookie vem no cabeçalho e sai sem Secure', async () => {
    const { criar, chamar, votar, cognito } = await montar();
    await criar(cognito.token(ANA), 'tarefa-ana-1');
    const voto = await votar('votacao-0001', '0', undefined, 'localhost:4022');
    expect(voto.cookies?.[0]).not.toMatch(/Secure/);

    const pagina = await chamar({
      routeKey: 'GET /v/{id}',
      pathParameters: { id: 'votacao-0001' },
      headers: { cookie: `outro=1; ${cookieDe(voto.cookies)}` },
    });
    expect(pagina.body).toContain('Seu voto');
  });

  it('o corpo em base64 (API Gateway) também é lido', async () => {
    const { criar, chamar, cognito } = await montar();
    await criar(cognito.token(ANA), 'tarefa-ana-1');
    const voto = await chamar({
      routeKey: 'POST /v/{id}/voto',
      pathParameters: { id: 'votacao-0001' },
      body: Buffer.from('opcao=1').toString('base64'),
      isBase64Encoded: true,
    });
    expect(voto.statusCode).toBe(303);
  });
});
