// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ErroDaApi, SemConexao } from '../src/api.js';
import { App } from '../src/App.js';
import { ErroDeLogin } from '../src/autenticacao.js';
import { Login, regrasDaSenha } from '../src/componentes/Login.js';
import { primeiraFrase } from '../src/componentes/CartaoDeLugar.js';
import { resumoDaChuva, tempoDaHora } from '../src/componentes/Clima.js';
import { linkSeguro } from '../src/componentes/Creditos.js';
import { EXEMPLOS, Inicio, periodoDe } from '../src/componentes/Inicio.js';
import { ateQuando, PorEmVotacao } from '../src/componentes/PorEmVotacao.js';
import { Principal } from '../src/componentes/Principal.js';
import type { Geocodificar } from '../src/geocodificacao.js';
import { CHAVE_DO_LOCAL } from '../src/localizacao.js';
import {
  apiFalsa,
  armazenamentoFalso,
  autenticacaoFalsa,
  geoQueResponde,
  PERGUNTA,
  respostaVazia,
  RESULTADO,
  SAO_PAULO,
  VOCE,
} from './ajuda.js';
import { mapas } from './maplibre-falso.js';
import type { Passo, Tarefa } from '../src/tipos.js';

vi.mock('maplibre-gl', async () => (await import('./maplibre-falso.js')).maplibreFalso);

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  mapas.length = 0;
  vi.unstubAllGlobals();
  // A conversa aberta fica no endereço (M8): cada teste começa sem ela.
  window.history.replaceState(null, '', '/');
  // A votação criada fica lembrada no aparelho (M13): cada teste começa sem ela.
  localStorage.clear();
});

function telaLarga(larga: boolean) {
  vi.stubGlobal('matchMedia', () => ({
    matches: larga,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

/** A pílula aparece duas vezes (cabeçalho largo e estreito); qualquer uma abre o Mudar. */
function abrirMudar() {
  const [pilula] = screen.getAllByRole('button', { name: /Mudar/ });
  if (pilula) fireEvent.click(pilula);
}

/** No início, a categoria escreve a frase no pedido, e o "Bora" manda (design novo). */
function pedirCategoria(nome: string) {
  fireEvent.click(screen.getByRole('button', { name: nome }));
  fireEvent.click(screen.getByRole('button', { name: 'Bora' }));
}

/** Escreve e manda: pelo "Bora" no início, pelo "Enviar" na conversa. */
function mandar(texto: string) {
  fireEvent.change(screen.getByLabelText('Sua mensagem'), { target: { value: texto } });
  fireEvent.click(
    screen.queryByRole('button', { name: 'Bora' }) ??
      screen.getByRole('button', { name: 'Enviar' }),
  );
}

function abrir(
  api = apiFalsa(),
  geo: Geolocation = geoQueResponde(VOCE),
  {
    armazenamento = armazenamentoFalso(),
    geocodificar = vi.fn<Geocodificar>(() => Promise.resolve(undefined)),
  }: { armazenamento?: Storage; geocodificar?: Geocodificar } = {},
) {
  const aoSair = vi.fn();
  render(
    <Principal
      api={api}
      geolocalizacao={geo}
      aoSair={aoSair}
      intervaloMs={1}
      armazenamento={armazenamento}
      geocodificar={geocodificar}
    />,
  );
  return { api, aoSair, armazenamento };
}

describe('login', () => {
  it('mostra e esconde a senha, e a vitrine troca de rolê sozinha (M13)', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    try {
      render(<Login autenticacao={autenticacaoFalsa()} aoEntrar={vi.fn()} />);
      const senha = screen.getByLabelText('Senha');
      expect(senha.getAttribute('type')).toBe('password');
      fireEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }));
      expect(senha.getAttribute('type')).toBe('text');
      fireEvent.click(screen.getByRole('button', { name: 'Esconder senha' }));
      expect(senha.getAttribute('type')).toBe('password');

      screen.getByText('bar');
      act(() => {
        vi.advanceTimersByTime(2200);
      });
      screen.getByText('parque');
      // Leitores de tela ouvem só uma frase fixa.
      screen.getByText('Seu próximo rolê começa aqui.');
    } finally {
      vi.useRealTimers();
    }
  });

  it('entra, mostra o erro e explica o convite', async () => {
    const entrar = vi
      .fn()
      .mockRejectedValueOnce(new ErroDeLogin('credenciais', 'E-mail ou senha não bateram.'))
      .mockResolvedValueOnce('pronto');
    const aoEntrar = vi.fn();
    render(<Login autenticacao={autenticacaoFalsa({ entrar })} aoEntrar={aoEntrar} />);
    expect(screen.getByText('O acesso é só por convite. Não tem cadastro aberto.')).toBeDefined();
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'a@b.c' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect((await screen.findByRole('alert')).textContent).toContain('não bateram');
    expect(screen.getByLabelText('E-mail').getAttribute('aria-invalid')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() => {
      expect(aoEntrar).toHaveBeenCalled();
    });
    expect(entrar).toHaveBeenLastCalledWith('a@b.c', 'x');
  });

  it('cria a senha no primeiro acesso, seguindo a política do user pool', async () => {
    const definirNovaSenha = vi.fn(() => Promise.resolve());
    const auth = autenticacaoFalsa({
      entrar: vi.fn(() => Promise.resolve('nova_senha' as const)),
      definirNovaSenha,
    });
    const aoEntrar = vi.fn();
    render(<Login autenticacao={auth} aoEntrar={aoEntrar} />);
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'a@b.c' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'Convite!12345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    await screen.findByText('Que bom que você veio!');
    const salvar = screen.getByRole('button', { name: 'Salvar e começar' });
    fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: 'Convite!12345' } });
    expect(salvar.hasAttribute('disabled')).toBe(true);
    fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: 'MinhaSenha!2026' } });
    fireEvent.change(screen.getByLabelText('Repita a nova senha'), {
      target: { value: 'MinhaSenha!2026' },
    });
    expect(salvar.hasAttribute('disabled')).toBe(false);
    fireEvent.click(salvar);
    await waitFor(() => {
      expect(aoEntrar).toHaveBeenCalled();
    });
    expect(definirNovaSenha).toHaveBeenCalledWith('MinhaSenha!2026');
  });

  it('recupera a senha pelo código e volta para entrar', async () => {
    const redefinirSenha = vi.fn(() => Promise.resolve());
    const auth = autenticacaoFalsa({ redefinirSenha });
    render(<Login autenticacao={auth} aoEntrar={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Esqueci a senha' }));
    screen.getByText('Esqueceu? Acontece.');
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'a@b.c' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar código' }));
    expect((await screen.findByRole('status')).textContent).toContain('Olha o spam');
    fireEvent.change(screen.getByLabelText('Código do e-mail'), { target: { value: '123456' } });
    fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: 'MinhaSenha!2026' } });
    fireEvent.change(screen.getByLabelText('Repita a nova senha'), {
      target: { value: 'MinhaSenha!2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Trocar a senha' }));
    await screen.findByText('Senha trocada. Agora é só entrar.');
    expect(redefinirSenha).toHaveBeenCalledWith('a@b.c', '123456', 'MinhaSenha!2026');
    fireEvent.click(screen.getByRole('button', { name: 'Esqueci a senha' }));
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    screen.getByRole('heading', { name: 'Entrar' });
  });

  it('confere as regras da senha', () => {
    expect(regrasDaSenha('abc', '', '').every((r) => r.ok)).toBe(false);
    expect(regrasDaSenha('MinhaSenha!2026', 'outra', 'MinhaSenha!2026').every((r) => r.ok)).toBe(
      true,
    );
  });

  it('o App mostra o login sem sessão e o chat depois de entrar', async () => {
    render(
      <App
        config={{ api: 'http://api', seller: 's', auth: { modo: 'local' } }}
        autenticacao={autenticacaoFalsa()}
        geolocalizacao={geoQueResponde(VOCE)}
        intervaloMs={1}
      />,
    );
    screen.getByText('Carregando…');
    // Sem sessão, a página de entrada (M13): o valor numa frase e o convite para entrar.
    await screen.findByRole('heading', { level: 1, name: /rolê decidido/ });
    screen.getByText('Acesso só por convite.');
    fireEvent.click(screen.getByRole('button', { name: 'Entrar e achar meu rolê' }));
    // Do login, dá para voltar à página de entrada.
    fireEvent.click(await screen.findByRole('button', { name: 'Conhecer o Qual é o rolê?' }));
    // O rodapé tem os créditos das fontes e também leva ao login.
    const rodape = await screen.findByRole('contentinfo');
    within(rodape).getByText('Clima: MET Norway');
    fireEvent.click(within(rodape).getByRole('button', { name: 'Entrar' }));
    fireEvent.change(await screen.findByLabelText('E-mail'), { target: { value: 'a@b.c' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    await screen.findByRole('heading', { name: 'O que você quer fazer hoje?' });
  });
});

describe('chat', () => {
  it('mostra os passos do agente enquanto ele trabalha e some com a resposta (M17)', async () => {
    const api = apiFalsa([RESULTADO]);
    const real = api.lerTarefa.getMockImplementation();
    if (!real) throw new Error('A api falsa precisa ler tarefas.');
    const travas: (() => void)[] = [];
    /** A consulta fica parada até o teste liberar, e então devolve a tarefa dada. */
    const parada = (tarefa: () => Promise<Tarefa>) => () =>
      new Promise<void>((liberar) => travas.push(liberar)).then(tarefa);
    const emAndamento = (passos: Passo[]) => () =>
      Promise.resolve<Tarefa>({ id: 'tarefa-1', estado: 'em_andamento', criadaEm: '', passos });
    api.lerTarefa
      .mockImplementationOnce(emAndamento([{ texto: 'Procurei lugares perto', estado: 'feito' }]))
      .mockImplementationOnce(
        parada(
          emAndamento([
            { texto: 'Procurei lugares perto', estado: 'feito' },
            { texto: 'Não comprei o Guia do parque: passaria do teto', estado: 'bloqueado' },
            { texto: 'Comprando o Clima e céu', estado: 'andamento' },
          ]),
        ),
      )
      .mockImplementationOnce(parada(() => real('tarefa-1')));
    abrir(api);
    pedirCategoria('Ar livre');

    // Sem passo em andamento, uma linha diz que a resposta está sendo montada.
    await screen.findByText('Montando a resposta');
    screen.getByText('Procurei lugares perto');
    expect(screen.queryByText('Procurando lugares e o que vale a pena saber deles')).toBeNull();

    act(() => travas.shift()?.());
    await screen.findByText('Comprando o Clima e céu');
    screen.getByText('Não comprei o Guia do parque: passaria do teto');
    expect(screen.queryByText('Montando a resposta')).toBeNull();

    act(() => travas.shift()?.());
    await screen.findByText('Separei 3 lugares perto de você.');
    expect(screen.queryByText('Montando seu rolê')).toBeNull();
    expect(screen.queryByText('Comprando o Clima e céu')).toBeNull();
  });

  it('pergunta, recebe a resposta e desenha lugares, compras e créditos', async () => {
    const { api } = abrir(apiFalsa([PERGUNTA, RESULTADO]));
    expect(screen.getAllByText('sua localização atual').length).toBeGreaterThan(0);
    pedirCategoria('Ar livre');
    expect(api.iniciarTarefa).toHaveBeenCalledWith({
      mensagem: 'Quero um rolê ao ar livre',
      posicao: VOCE,
    });
    screen.getByText('Montando seu rolê');
    await screen.findByText('Vai chover. Prefere esperar ou um lugar coberto?');
    // Sem o contador "Pergunta 1 de 2" (M1.1): fica só a pergunta com as opções.
    expect(screen.queryByText(/Pergunta \d de/)).toBeNull();
    expect(screen.queryByText('Nada foi comprado nesse pedido.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Um lugar coberto' }));
    await screen.findByText('Separei 3 lugares perto de você.');
    expect(api.iniciarTarefa).toHaveBeenLastCalledWith({
      mensagem: 'Um lugar coberto',
      posicao: VOCE,
      // A conversa que continua (M8): o histórico e as compras a api lê do que está gravado.
      conversaId: 'conversa-1',
    });
    expect(
      screen.getByRole('button', { name: 'Um lugar coberto' }).getAttribute('aria-pressed'),
    ).toBe('true');

    const parque = screen.getByRole('article', { name: '1. Parque das Nações Indígenas' });
    // Menos informação no cartão: a distância sem "em linha reta" (fica na dica) e sem o horário.
    within(parque).getByText('a 650 m');
    expect(within(parque).queryByText(/linha reta/)).toBeNull();
    expect(within(parque).queryByText(/Confirme o horário/)).toBeNull();
    within(parque).getByText('comprado · 0,03');
    within(parque).getByText('Shows na concha acústica.');
    within(parque).getByText('Ler o artigo na Wikipedia');
    // Sem pôr do sol nem lua; as horas ficam fechadas em "Ver hora a hora".
    expect(within(parque).queryByText('Pôr do sol')).toBeNull();
    within(parque).getByText('Ver hora a hora');
    // A chuva vem numa frase e no ícone da hora; os milímetros ficam para leitores de tela.
    within(parque).getByText('Chuva prevista às 19h');
    within(parque).getByText('chuva, 1,2 mm');
    expect(within(parque).queryByText('1,2 mm')).toBeNull();
    expect(within(parque).queryByText(/Fonte do lugar/)).toBeNull();
    // O aviso do horário e a fonte de cada lugar aparecem uma vez só, no fim da resposta.
    expect(screen.getAllByText('Confirme o horário no lugar antes de ir')).toHaveLength(1);
    screen.getByText(/^Fonte de cada lugar no Overture: /);
    const morada = screen.getByRole('article', { name: '2. Morada dos Baís' });
    within(morada).getByText('Coberto');
    within(morada).getByText('Existe desde');
    within(morada).getByText('Site oficial');
    within(morada).getByText('comprada · 0,01');
    // M4: endereço e os links do Google Maps no cartão.
    within(morada).getByText('Av. Noroeste, 5140');
    const verNoMaps = within(morada).getByRole('link', {
      name: 'Ver Morada dos Baís no Google Maps',
    });
    expect(verNoMaps.getAttribute('href')).toBe(
      'https://www.google.com/maps/search/?api=1&query=Morada+dos+Ba%C3%ADs%2C+Av.+Noroeste%2C+5140%2C+Campo+Grande+-+MS',
    );
    expect(verNoMaps.getAttribute('target')).toBe('_blank');
    expect(verNoMaps.getAttribute('rel')).toBe('noopener noreferrer');
    expect(within(morada).queryByText('Como chegar')).toBeNull();
    within(screen.getByRole('article', { name: '3. Praça Ary Coelho' })).getByText(
      'Sem item no Wikidata.',
    );

    screen.getByText('O clima não respondeu agora.');
    screen.getByText('Considerei: a pé · agora. Se for diferente, é só dizer.');
    // As compras ficam fechadas, num resumo com o total; abrir mostra o BaseScan.
    const compras = screen.getByText('Informações compradas').closest('details');
    expect(compras?.open).toBe(false);
    screen.getByText('Ver o pagamento no BaseScan');
    screen.getByText('Aguardando a confirmação do pagamento.');
    screen.getByText('Não foi cobrada: o valor voltou para o teto.');
    screen.getByText(/de Praça Ary Coelho não comprada: o teto já foi usado/);
    screen.getByText('Lugares: Overture Maps Foundation');

    // No celular, o mapa entra na resposta; o pino seleciona o cartão.
    await waitFor(() => {
      expect(mapas.length).toBeGreaterThan(0);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Morada dos Baís' }));
    expect(within(morada).getByRole('button', { pressed: true })).toBeDefined();
    // M4: a gota selecionada ganha o balão com o endereço e os links do Maps.
    const mapa = screen.getAllByRole('region', { name: 'Mapa dos lugares' })[0];
    if (!mapa) throw new Error('sem mapa');
    const balao = mapa.parentElement?.querySelector('.mapa-balao');
    expect(balao?.textContent).toContain('Av. Noroeste, 5140');
    const noBalao = within(balao as HTMLElement).getByRole('link', {
      name: 'Ver Morada dos Baís no Google Maps',
    });
    expect(noBalao.getAttribute('href')).toMatch(
      /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&/,
    );
    expect(mapa.parentElement?.querySelectorAll('.mapa-balao')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Aproximar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Afastar' }));
    expect(mapas[0]?.zoomIn).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Mapa' }));
    expect(screen.queryByRole('article')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Lista' }));
    screen.getByRole('article', { name: '1. Parque das Nações Indígenas' });
  });

  it('no computador, o mapa fica ao lado', async () => {
    telaLarga(true);
    abrir(apiFalsa([RESULTADO]));
    mandar('parque');
    await screen.findByText('Separei 3 lugares perto de você.');
    expect(await screen.findByRole('region', { name: 'Mapa dos lugares' })).toBeDefined();
    expect(screen.queryByRole('group', { name: 'Ver como' })).toBeNull();
  });

  it('dado reaproveitado: uma linha, sem a previsão de novo e sem o bloco de compras', async () => {
    abrir(
      apiFalsa([
        respostaVazia({
          texto: 'O céu segue firme.',
          reaproveitados: [
            { oferta: 'clima', consultadoEm: '2026-12-14T13:05:00.000Z' },
            { oferta: 'guia', lugar: 'Parque', consultadoEm: '2026-12-14T13:00:00.000Z' },
            { oferta: 'ficha', consultadoEm: '2026-12-14T13:00:00.000Z' },
          ],
        }),
      ]),
    );
    mandar('agora mesmo');
    await screen.findByText('O céu segue firme.');
    screen.getByText('Usei a previsão da resposta anterior, consultada às 9h05.');
    screen.getByText('Usei o Guia de Parque da resposta anterior, consultado às 9h.');
    screen.getByText('Usei a Ficha da resposta anterior, consultada às 9h.');
    expect(screen.queryByText('Informações compradas')).toBeNull();
    expect(screen.queryByText('Pôr do sol')).toBeNull();
  });

  it('depois de recomendar, a pergunta para afinar vem abaixo dos cartões', async () => {
    abrir(
      apiFalsa([
        {
          ...RESULTADO,
          pergunta: {
            texto: 'Quer algo mais calmo ou mais animado?',
            opcoes: ['Mais calmo', 'Mais animado'],
          },
        },
      ]),
    );
    pedirCategoria('Ar livre');
    const pergunta = await screen.findByText('Quer algo mais calmo ou mais animado?');
    screen.getByText('Separei 3 lugares perto de você.');
    const cartao = screen.getByRole('article', { name: '1. Parque das Nações Indígenas' });
    expect(
      cartao.compareDocumentPosition(pergunta) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    screen.getByRole('button', { name: 'Mais calmo' });
  });

  it('o texto do agente mostra **negrito** em negrito e nada vira HTML', async () => {
    abrir(
      apiFalsa([
        respostaVazia({
          texto: 'A **Praça do Pequena Flor** fica perto. <b>oi</b> **',
          pergunta: { texto: 'Vai só **você**?', opcoes: ['Sim', 'Não'] },
        }),
      ]),
    );
    mandar('parque');
    const negrito = await screen.findByText('Praça do Pequena Flor');
    expect(negrito.tagName).toBe('STRONG');
    expect(screen.getByText('você').tagName).toBe('STRONG');
    // Um asterisco sem par e o HTML aparecem como texto.
    screen.getByText(/<b>oi<\/b> \*\*/);
    expect(document.querySelector('.texto-do-agente b')).toBeNull();
  });

  it('recusa fora do escopo com atalhos e sem compra', async () => {
    abrir(
      apiFalsa([
        respostaVazia({ texto: 'Aqui eu só ajudo a decidir o rolê.', foraDoEscopo: true }),
      ]),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Me surpreenda' }));
    await screen.findByText('Aqui eu só ajudo a decidir o rolê.');
    screen.getByRole('button', { name: 'Um café pra trabalhar' });
    screen.getByText('Nada foi comprado nesse pedido.');
  });

  it('guarda a mensagem quando cai a conexão e manda de novo', async () => {
    const api = apiFalsa([RESULTADO]);
    api.iniciarTarefa.mockRejectedValueOnce(new SemConexao());
    abrir(api);
    mandar('Rolê de graça');
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    await screen.findByText('Separei 3 lugares perto de você.');
    expect(api.iniciarTarefa).toHaveBeenLastCalledWith({
      mensagem: 'Rolê de graça',
      posicao: VOCE,
    });
    expect(screen.getAllByText('Rolê de graça', { selector: '.bolha' })).toHaveLength(1);
    expect(screen.queryByText('Caiu a conexão')).toBeNull();
  });

  it('mostra a falha da tarefa', async () => {
    abrir(apiFalsa([{ motivo: 'O pedido não terminou a tempo.' }]));
    pedirCategoria('Noite');
    expect((await screen.findByRole('alert')).textContent).toBe('O pedido não terminou a tempo.');
  });
});

describe('opções avançadas', () => {
  it('mostra o teto, desliga as compras e salva', async () => {
    const { api, aoSair } = abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Opções avançadas' }));
    const dialogo = screen.getByRole('dialog', { name: 'Opções avançadas' });
    await within(dialogo).findByText(
      'Dá pra um Guia + o Clima e céu, por exemplo. Esse é o padrão.',
    );
    fireEvent.click(within(dialogo).getByRole('radio', { name: '0' }));
    within(dialogo).getByText(/Compras desligadas/);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(api.definirTeto).toHaveBeenCalledWith('0');

    fireEvent.click(screen.getByRole('button', { name: 'Opções avançadas' }));
    await screen.findByText(/Compras desligadas/);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Opções avançadas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    expect(aoSair).toHaveBeenCalled();
  });

  it('explica um teto configurado fora da tela e erros', async () => {
    const api = apiFalsa();
    api.lerConfig.mockResolvedValueOnce({
      teto: '0.10',
      tetoPadrao: '0.05',
      tetoMaximo: '1',
      podeMudarTeto: true,
      cota: { diaria: '0.3', usada: '0', resta: '0.3' },
      carteira: null,
      rede: 'Base Sepolia',
    });
    api.definirTeto.mockRejectedValueOnce(new Error('x'));
    abrir(api);
    fireEvent.click(screen.getByRole('button', { name: 'Opções avançadas' }));
    await screen.findByText(/configurado fora da tela/);
    fireEvent.click(screen.getByRole('radio', { name: '0,02' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Não consegui salvar');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    api.lerConfig.mockRejectedValueOnce(new Error('x'));
    fireEvent.click(screen.getByRole('button', { name: 'Opções avançadas' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Não consegui ler o teto');
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
  });
});

describe('cota e teto (RF-41)', () => {
  it('quem administra vê a cota de hoje e muda o teto', async () => {
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Opções avançadas' }));
    const dialogo = screen.getByRole('dialog', { name: 'Opções avançadas' });
    const barra = await within(dialogo).findByRole('meter', { name: 'Cota de hoje usada' });
    expect(barra.getAttribute('aria-valuetext')).toBe('0,12 de 0,30 USDC de teste');
    within(dialogo).getByText('restam 0,18');
    within(dialogo).getByRole('radiogroup', { name: 'Teto' });
    within(dialogo).getByRole('button', { name: 'Salvar' });
  });

  it('a pessoa convidada vê o teto e a cota, mas não muda o teto', async () => {
    const api = apiFalsa();
    api.lerConfig.mockResolvedValueOnce({
      teto: '0.05',
      tetoPadrao: '0.05',
      tetoMaximo: '1',
      podeMudarTeto: false,
      cota: { diaria: '0.3', usada: '0.3', resta: '0' },
      carteira: null,
      rede: 'Base Sepolia',
    });
    abrir(api);
    fireEvent.click(screen.getByRole('button', { name: 'Opções avançadas' }));
    const dialogo = screen.getByRole('dialog', { name: 'Opções avançadas' });
    await within(dialogo).findByText(/Quem define o teto é quem administra o app/);
    within(dialogo).getByText('acabou por hoje');
    expect(within(dialogo).queryByRole('radiogroup')).toBeNull();
    expect(within(dialogo).queryByRole('button', { name: 'Salvar' })).toBeNull();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Voltar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.definirTeto).not.toHaveBeenCalled();
  });
});

describe('localização', () => {
  it('sem localização, pergunta de onde a pessoa sai e usa a partida do agente', async () => {
    const api = apiFalsa([
      respostaVazia({
        texto: 'Achei a UFMS.',
        partida: { nome: 'UFMS', lat: VOCE.lat, lon: VOCE.lon },
      }),
    ]);
    abrir(api, geoQueResponde('negada'));
    screen.getByText('Você não liberou a localização. Sem problema!');
    expect(screen.getAllByText('Sem localização').length).toBeGreaterThan(0);
    screen.getByPlaceholderText('Um lugar conhecido');
    fireEvent.click(screen.getByRole('button', { name: 'UFMS' }));
    expect(api.iniciarTarefa).toHaveBeenCalledWith({
      mensagem: 'Vou sair de perto de: UFMS',
      texto: 'UFMS',
    });
    await screen.findByText('Achei a UFMS.');
    expect(screen.getAllByText('UFMS').length).toBeGreaterThan(1);
    expect(screen.queryByText('De onde você quer sair?')).toBeNull();
  });

  it('marca o ponto no mapa, recusando fora da cidade', async () => {
    abrir(apiFalsa(), geoQueResponde('negada'));
    fireEvent.click(screen.getByRole('button', { name: 'Marcar no mapa' }));
    screen.getByRole('dialog', { name: 'De onde você sai?' });
    const sair = screen.getByRole('button', { name: 'Sair deste ponto' });
    expect(sair.hasAttribute('disabled')).toBe(true);
    await waitFor(() => {
      expect(mapas.length).toBe(1);
    });
    mapas[0]?.clicar(SAO_PAULO.lat, SAO_PAULO.lon);
    await screen.findByText(/Fora de Campo Grande/);
    mapas[0]?.clicar(VOCE.lat, VOCE.lon);
    await screen.findByText('Ponto marcado no mapa');
    fireEvent.click(sair);
    expect(screen.getAllByText('ponto marcado no mapa').length).toBeGreaterThan(0);
  });

  it('fora de Campo Grande, mostra onde a pessoa está e avisa sem bloquear (M3)', async () => {
    const geo = geoQueResponde(SAO_PAULO);
    const geocodificar = vi.fn<Geocodificar>(() =>
      Promise.resolve({ texto: 'Bela Vista, São Paulo', cidade: 'São Paulo' }),
    );
    const { api } = abrir(apiFalsa([respostaVazia({ texto: 'Ainda não cubro aí.' })]), geo, {
      geocodificar,
    });
    await screen.findByText(/O app ainda não cobre São Paulo/);
    expect(screen.getAllByText('Bela Vista, São Paulo').length).toBeGreaterThan(0);
    expect(geocodificar).toHaveBeenCalledWith(SAO_PAULO);
    // O chat continua aberto e a posição vai junto: o agente responde fora da cobertura.
    fireEvent.click(screen.getByRole('button', { name: /Me surpreenda/ }));
    await waitFor(() => {
      expect(api.iniciarTarefa).toHaveBeenCalledWith(
        expect.objectContaining({ posicao: SAO_PAULO }),
      );
    });
    await screen.findByText('Ainda não cubro aí.');
  });

  it('sem nome para o local, a pílula diz que usa a localização atual (M3)', async () => {
    abrir(apiFalsa(), geoQueResponde(SAO_PAULO));
    await screen.findByText(/O app ainda não cobre a sua região/);
    expect(screen.getAllByText('sua localização atual').length).toBeGreaterThan(0);
  });

  it('em Campo Grande, a pílula mostra o lugar conhecido mais perto (M3)', async () => {
    const api = apiFalsa();
    api.lugarPerto.mockResolvedValue({ nome: 'Praça das Araras', tipo: 'Praça', distanciaKm: 0.2 });
    abrir(api);
    expect((await screen.findAllByText('Praça das Araras')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/O app ainda não cobre/)).toBeNull();
  });

  it('busca um lugar pelo nome no Mudar, guarda e usa de novo (M3)', async () => {
    const api = apiFalsa();
    api.localizar.mockResolvedValueOnce([]);
    api.localizar.mockRejectedValueOnce(new Error('x'));
    api.localizar.mockResolvedValueOnce([
      { id: 'a', nome: 'UFMS', tipo: 'Universidade', lat: VOCE.lat, lon: VOCE.lon },
      { id: 'b', nome: 'UFMS Pantanal', tipo: 'Universidade', lat: -20.5, lon: -54.6 },
    ]);
    const { armazenamento } = abrir(api);
    abrirMudar();
    const campo = screen.getByLabelText('Digite um lugar conhecido');
    const buscar = screen.getByRole('button', { name: 'Buscar' });
    fireEvent.change(campo, { target: { value: 'uf' } });
    expect(buscar.hasAttribute('disabled')).toBe(true);
    fireEvent.change(campo, { target: { value: 'ufms' } });
    fireEvent.click(buscar);
    await screen.findByText(/Não achei esse lugar/);
    fireEvent.click(buscar);
    await screen.findByText(/Não consegui procurar agora/);
    fireEvent.click(buscar);
    const lista = await screen.findByRole('list', { name: 'Lugares encontrados' });
    expect(api.localizar).toHaveBeenCalledWith('ufms');
    fireEvent.click(within(lista).getByRole('button', { name: /UFMS Pantanal/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getAllByText('UFMS Pantanal').length).toBeGreaterThan(0);
    expect(JSON.parse(armazenamento.getItem(CHAVE_DO_LOCAL) ?? '')).toEqual({
      lat: -20.5,
      lon: -54.6,
      origem: 'nome',
      nome: 'UFMS Pantanal',
    });
    cleanup();

    // Na próxima visita, o local guardado vale sem perguntar ao aparelho.
    const geo = geoQueResponde(SAO_PAULO);
    abrir(apiFalsa(), geo, { armazenamento });
    expect(screen.getAllByText('UFMS Pantanal').length).toBeGreaterThan(0);
    expect(geo.consultas).toBe(0);
    abrirMudar();
    fireEvent.click(screen.getByRole('button', { name: 'Usar minha localização atual' }));
    expect(geo.consultas).toBe(1);
    expect(armazenamento.getItem(CHAVE_DO_LOCAL)).toBeNull();
    await screen.findByText(/O app ainda não cobre/);
  });
});

describe('Meus lugares (M6)', () => {
  async function pedirLugares(api: ReturnType<typeof apiFalsa>) {
    const { aoSair } = abrir(api);
    mandar('parque');
    await screen.findByText('Separei 3 lugares perto de você.');
    return { aoSair, morada: screen.getByRole('article', { name: '2. Morada dos Baís' }) };
  }

  it('salva pelo cartão, mostra na tela Meus lugares e remove', async () => {
    const api = apiFalsa([RESULTADO]);
    const { morada } = await pedirLugares(api);
    fireEvent.click(await within(morada).findByRole('button', { name: 'Salvar Morada dos Baís' }));
    const salvo = await within(morada).findByRole('button', {
      name: 'Morada dos Baís está em Meus lugares',
    });
    expect(salvo.getAttribute('aria-pressed')).toBe('true');
    expect(api.salvarLugar).toHaveBeenCalledWith('b');

    fireEvent.click(screen.getByRole('button', { name: 'Meus lugares' }));
    const tela = screen.getByRole('dialog', { name: 'Meus lugares' });
    const lista = within(tela).getByRole('list', { name: 'Quero ir' });
    within(lista).getByText('Morada dos Baís');
    within(lista).getByText(/· Av\. Noroeste, 5140$/);
    expect(
      within(lista)
        .getByRole('link', { name: 'Ver Morada dos Baís no Google Maps' })
        .getAttribute('href'),
    ).toMatch(/^https:\/\/www\.google\.com\/maps\/search\//);
    fireEvent.click(
      within(lista).getByRole('button', { name: 'Remover Morada dos Baís dos meus lugares' }),
    );
    await within(tela).findByText(/Você ainda não salvou nenhum lugar/);
    expect(api.removerLugar).toHaveBeenCalledWith('b');
    fireEvent.click(within(tela).getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    within(morada).getByRole('button', { name: 'Salvar Morada dos Baís' });
  });

  it('tocar em Salvo tira da lista; o Esc fecha a tela', async () => {
    const api = apiFalsa([RESULTADO]);
    const { morada } = await pedirLugares(api);
    fireEvent.click(await within(morada).findByRole('button', { name: 'Salvar Morada dos Baís' }));
    fireEvent.click(
      await within(morada).findByRole('button', { name: 'Morada dos Baís está em Meus lugares' }),
    );
    await within(morada).findByRole('button', { name: 'Salvar Morada dos Baís' });
    expect(api.removerLugar).toHaveBeenCalledWith('b');
    fireEvent.click(screen.getByRole('button', { name: 'Meus lugares' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('avisa quando não consegue salvar e volta ao login quando a sessão acaba', async () => {
    const api = apiFalsa([RESULTADO]);
    api.salvarLugar.mockRejectedValueOnce(
      new ErroDaApi(409, 'Você já tem 200 lugares salvos. Remova algum para salvar outro.'),
    );
    const { morada, aoSair } = await pedirLugares(api);
    fireEvent.click(await within(morada).findByRole('button', { name: 'Salvar Morada dos Baís' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Remova algum/);

    api.salvarLugar.mockRejectedValueOnce(new ErroDaApi(401, 'Faça login'));
    fireEvent.click(within(morada).getByRole('button', { name: 'Salvar Morada dos Baís' }));
    await waitFor(() => {
      expect(aoSair).toHaveBeenCalled();
    });
  });

  it('se a lista não abre, avisa na tela e tenta de novo', async () => {
    const api = apiFalsa();
    api.meusLugares.mockRejectedValueOnce(new SemConexao());
    abrir(api);
    fireEvent.click(screen.getByRole('button', { name: 'Meus lugares' }));
    const tela = screen.getByRole('dialog', { name: 'Meus lugares' });
    await within(tela).findByText(/Não consegui abrir seus lugares agora/);
    // O erro de abrir a lista não aparece no chat.
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    fireEvent.click(within(tela).getByRole('button', { name: 'Tentar de novo' }));
    await within(tela).findByText(/Você ainda não salvou nenhum lugar/);
  });
});

describe('Quero ir e Já fui (M10)', () => {
  async function salvarMorada(api: ReturnType<typeof apiFalsa>) {
    abrir(api);
    mandar('parque');
    await screen.findByText('Separei 3 lugares perto de você.');
    const morada = screen.getByRole('article', { name: '2. Morada dos Baís' });
    fireEvent.click(await within(morada).findByRole('button', { name: 'Salvar Morada dos Baís' }));
    await within(morada).findByRole('button', { name: 'Morada dos Baís está em Meus lugares' });
    return morada;
  }

  it('salvar põe o lugar em Quero ir, sem botões a mais no cartão', async () => {
    const api = apiFalsa([RESULTADO]);
    const morada = await salvarMorada(api);
    expect(api.salvarLugar).toHaveBeenCalledWith('b');
    expect(within(morada).queryByRole('group', { name: /Você já foi/ })).toBeNull();
    expect(within(morada).queryByRole('button', { name: 'Já fui' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Meus lugares' }));
    const tela = screen.getByRole('dialog', { name: 'Meus lugares' });
    await within(tela).findByRole('tab', { name: 'Quero ir (1)' });
  });

  it('Meus lugares separa em abas, com a contagem, e move entre elas', async () => {
    const api = apiFalsa([RESULTADO]);
    await salvarMorada(api);
    fireEvent.click(screen.getByRole('button', { name: 'Meus lugares' }));
    const tela = screen.getByRole('dialog', { name: 'Meus lugares' });
    const abaQuero = within(tela).getByRole('tab', { name: 'Quero ir (1)' });
    expect(abaQuero.getAttribute('aria-selected')).toBe('true');
    within(tela).getByRole('list', { name: 'Quero ir' });

    fireEvent.click(
      within(tela).getByRole('button', { name: 'Marcar Morada dos Baís como Já fui' }),
    );
    await within(tela).findByRole('tab', { name: 'Já fui (1)' });
    expect(api.salvarLugar).toHaveBeenLastCalledWith('b', 'ja_fui');
    within(tela).getByText(/Nada em Quero ir/);

    fireEvent.click(within(tela).getByRole('tab', { name: 'Já fui (1)' }));
    const lista = within(tela).getByRole('list', { name: 'Já fui' });
    fireEvent.click(
      within(lista).getByRole('button', { name: 'Voltar Morada dos Baís para Quero ir' }),
    );
    await within(tela).findByText(/Nada em Já fui/);
    within(tela).getByRole('tab', { name: 'Quero ir (1)' });
  });

  it('avisa quando não consegue trocar o estado', async () => {
    const api = apiFalsa([RESULTADO]);
    await salvarMorada(api);
    api.salvarLugar.mockRejectedValueOnce(new SemConexao());
    fireEvent.click(screen.getByRole('button', { name: 'Meus lugares' }));
    const tela = screen.getByRole('dialog', { name: 'Meus lugares' });
    fireEvent.click(
      await within(tela).findByRole('button', { name: 'Marcar Morada dos Baís como Já fui' }),
    );
    expect((await within(tela).findByRole('alert')).textContent).toMatch(
      /Não consegui mudar agora/,
    );
    within(tela).getByRole('tab', { name: 'Quero ir (1)' });
  });
});

describe('Votação do rolê (M9)', () => {
  /** Troca o compartilhamento e a área de transferência do navegador só neste teste. */
  function noNavegador(propriedades: { share?: unknown; clipboard?: unknown }) {
    for (const [nome, valor] of Object.entries(propriedades)) {
      Object.defineProperty(navigator, nome, { value: valor, configurable: true });
    }
    return () => {
      for (const nome of Object.keys(propriedades)) {
        Reflect.deleteProperty(navigator, nome);
      }
    };
  }

  async function pedirLugares(api: ReturnType<typeof apiFalsa>) {
    abrir(api);
    mandar('parque');
    await screen.findByText('Separei 3 lugares perto de você.');
  }

  it('no computador, cria a votação da resposta e copia o link', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    const desfazer = noNavegador({ clipboard: { writeText } });
    try {
      const api = apiFalsa([RESULTADO]);
      await pedirLugares(api);
      const cedula = screen.getByRole('region', { name: 'Votação do rolê' });
      within(cedula).getByText('Não sabe qual escolher?');
      within(cedula).getByText('O grupo vota pelo link, sem conta. Vale 24 horas.');
      fireEvent.click(screen.getByRole('button', { name: 'Pôr em votação' }));

      const status = await within(cedula).findByRole('status');
      await within(status).findByText(/Link copiado/);
      expect(api.criarVotacao).toHaveBeenCalledWith('tarefa-1');
      // O link fica na cédula, com o prazo e o botão de copiar (M13).
      within(cedula).getByText('Votação aberta!');
      within(cedula).getByText(/^Mande o link para o grupo\. Vale até (hoje|amanhã), /);
      expect(writeText).toHaveBeenCalledWith(
        'Bora decidir o rolê? Vota aqui: https://api.exemplo/v/votacao-tarefa-1',
      );
      expect(within(status).getByRole('link').getAttribute('href')).toBe(
        'https://api.exemplo/v/votacao-tarefa-1',
      );
      // Aberta, a cédula tem só o botão de copiar: nada de criar outra votação.
      expect(within(cedula).queryByRole('button', { name: 'Pôr em votação' })).toBeNull();
      // Já copiado, o botão diz isso; tocar copia de novo.
      fireEvent.click(within(status).getByRole('button', { name: 'Copiado' }));
      await waitFor(() => {
        expect(writeText).toHaveBeenCalledTimes(2);
      });
      expect(api.criarVotacao).toHaveBeenCalledTimes(1);
      // Reabrir a conversa neste aparelho mostra o mesmo link, sem criar outra votação.
      cleanup();
      await pedirLugares(api);
      within(screen.getByRole('region', { name: 'Votação do rolê' })).getByRole('link', {
        name: 'api.exemplo/v/votacao-tarefa-1',
      });
      expect(api.criarVotacao).toHaveBeenCalledTimes(1);
    } finally {
      desfazer();
    }
  });

  it('no celular, abre o compartilhamento do aparelho; fechar não é erro', async () => {
    const share = vi.fn(() => Promise.reject(new DOMException('fechou', 'AbortError')));
    const desfazer = noNavegador({ share });
    try {
      await pedirLugares(apiFalsa([RESULTADO]));
      fireEvent.click(screen.getByRole('button', { name: 'Pôr em votação' }));
      await screen.findByText(/Link da votação/);
      expect(share).toHaveBeenCalledWith({
        title: 'Votação do rolê',
        text: 'Bora decidir o rolê? Vota aqui:',
        url: 'https://api.exemplo/v/votacao-tarefa-1',
      });
      expect(screen.queryByRole('alert')).toBeNull();
    } finally {
      desfazer();
    }
  });

  it('sem compartilhar nem copiar, o link aparece para copiar à mão', async () => {
    const desfazer = noNavegador({
      share: () => Promise.reject(new Error('não deu')),
      clipboard: { writeText: () => Promise.reject(new Error('sem permissão')) },
    });
    try {
      await pedirLugares(apiFalsa([RESULTADO]));
      fireEvent.click(screen.getByRole('button', { name: 'Pôr em votação' }));
      await screen.findByText(/Link da votação/);
    } finally {
      desfazer();
    }
  });

  it('mostra o erro da api, como o limite do dia', async () => {
    const api = apiFalsa([RESULTADO]);
    api.criarVotacao.mockRejectedValueOnce(
      new ErroDaApi(429, 'Você já criou 20 votações hoje. Tente de novo amanhã.'),
    );
    await pedirLugares(api);
    fireEvent.click(screen.getByRole('button', { name: 'Pôr em votação' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/20 votações hoje/);
    screen.getByRole('button', { name: 'Pôr em votação' });
  });

  it('o link lembrado no aparelho só vale enquanto a votação vale (M13)', () => {
    const agora = () => new Date('2026-12-14T23:00:00Z'); // 19h em Campo Grande
    const criar = vi.fn();
    const guardar = (valor: string) => {
      localStorage.setItem('qual-e-o-role:votacao:t1', valor);
    };
    const mostra = () => {
      render(<PorEmVotacao criar={criar} chave="t1" agora={agora} />);
      const tem = screen.queryByText('Votação aberta!') !== null;
      cleanup();
      return tem;
    };
    guardar(JSON.stringify({ url: 'https://x/v/1', expiraEm: '2026-12-15T22:00:00Z' }));
    expect(mostra()).toBe(true);
    guardar(JSON.stringify({ url: 'https://x/v/1', expiraEm: '2026-12-14T22:00:00Z' }));
    expect(mostra()).toBe(false);
    guardar(JSON.stringify({ url: 'javascript:alert(1)', expiraEm: '2026-12-15T22:00:00Z' }));
    expect(mostra()).toBe(false);
    guardar('{quebrado');
    expect(mostra()).toBe(false);
    guardar(JSON.stringify({ url: 1 }));
    expect(mostra()).toBe(false);
    expect(criar).not.toHaveBeenCalled();
    expect(ateQuando('2026-12-15T22:00:00Z', agora())).toBe('amanhã, 18h');
    expect(ateQuando('2026-12-15T01:30:00Z', agora())).toBe('hoje, 21h30');
  });

  it('uma resposta sem lugares não tem o botão', async () => {
    abrir(apiFalsa([respostaVazia({ texto: 'Não achei nada por perto.' })]));
    mandar('parque');
    await screen.findByText('Não achei nada por perto.');
    expect(screen.queryByRole('button', { name: 'Pôr em votação' })).toBeNull();
  });
});

describe('Minhas conversas (M8)', () => {
  it('no computador, a lista fica ao lado: a conversa entra nela, e Nova conversa recomeça', async () => {
    telaLarga(true);
    const { api } = abrir(apiFalsa([RESULTADO, PERGUNTA]));
    const lista = screen.getByRole('navigation', { name: 'Minhas conversas' });
    await within(lista).findByText(/Suas conversas aparecem aqui/);

    pedirCategoria('Ar livre');
    await screen.findByText('Separei 3 lugares perto de você.');
    const item = await within(lista).findByRole('button', { name: 'Quero um rolê ao ar livre' });
    expect(item.getAttribute('aria-current')).toBe('page');
    within(lista).getByText('Hoje');
    expect(window.location.search).toBe('?conversa=conversa-1');

    fireEvent.click(within(lista).getByRole('button', { name: 'Nova conversa' }));
    expect(screen.queryByText('Separei 3 lugares perto de você.')).toBeNull();
    within(screen.getByRole('main')).getByRole('button', { name: 'Ar livre' });
    expect(window.location.search).toBe('');

    // De volta à conversa pela lista: as falas vêm da api, e o próximo pedido continua nela.
    fireEvent.click(within(lista).getByRole('button', { name: 'Quero um rolê ao ar livre' }));
    await screen.findByText('Separei 3 lugares perto de você.');
    expect(api.lerConversa).toHaveBeenCalledWith('conversa-1');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'E à noite?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => {
      expect(api.iniciarTarefa).toHaveBeenLastCalledWith(
        expect.objectContaining({ mensagem: 'E à noite?', conversaId: 'conversa-1' }),
      );
    });
  });

  it('apaga com confirmação; a conversa aberta apagada volta ao início', async () => {
    telaLarga(true);
    const { api } = abrir(apiFalsa([RESULTADO]));
    pedirCategoria('Ar livre');
    await screen.findByText('Separei 3 lugares perto de você.');
    const lista = screen.getByRole('navigation', { name: 'Minhas conversas' });

    fireEvent.click(
      await within(lista).findByRole('button', {
        name: 'Apagar a conversa “Quero um rolê ao ar livre”',
      }),
    );
    within(lista).getByText('Apagar “Quero um rolê ao ar livre”?');
    fireEvent.click(within(lista).getByRole('button', { name: 'Cancelar' }));
    expect(api.apagarConversa).not.toHaveBeenCalled();

    fireEvent.click(
      within(lista).getByRole('button', { name: 'Apagar a conversa “Quero um rolê ao ar livre”' }),
    );
    fireEvent.click(within(lista).getByRole('button', { name: 'Apagar' }));
    await within(lista).findByText(/Suas conversas aparecem aqui/);
    expect(api.apagarConversa).toHaveBeenCalledWith('conversa-1');
    expect(screen.queryByText('Separei 3 lugares perto de você.')).toBeNull();
  });

  it('se não consegue apagar, avisa e a conversa continua na lista', async () => {
    telaLarga(true);
    const api = apiFalsa([RESULTADO]);
    api.apagarConversa.mockRejectedValueOnce(new SemConexao());
    abrir(api);
    pedirCategoria('Ar livre');
    const lista = screen.getByRole('navigation', { name: 'Minhas conversas' });
    fireEvent.click(
      await within(lista).findByRole('button', {
        name: 'Apagar a conversa “Quero um rolê ao ar livre”',
      }),
    );
    fireEvent.click(within(lista).getByRole('button', { name: 'Apagar' }));
    await within(lista).findByText(/Não consegui apagar a conversa agora/);
    within(lista).getByText('Apagar “Quero um rolê ao ar livre”?');
  });

  it('no celular, a lista abre numa gaveta pelo cabeçalho', async () => {
    telaLarga(false);
    const api = apiFalsa([RESULTADO]);
    abrir(api);
    expect(screen.queryByRole('navigation', { name: 'Minhas conversas' })).toBeNull();
    pedirCategoria('Noite');
    await screen.findByText('Separei 3 lugares perto de você.');

    fireEvent.click(screen.getByRole('button', { name: 'Minhas conversas' }));
    const gaveta = screen.getByRole('dialog', { name: 'Conversas' });
    fireEvent.click(within(gaveta).getByRole('button', { name: 'Nova conversa' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Separei 3 lugares perto de você.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Minhas conversas' }));
    fireEvent.click(
      await within(screen.getByRole('dialog')).findByRole('button', {
        name: 'Quero um rolê à noite',
      }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    await screen.findByText('Separei 3 lugares perto de você.');

    fireEvent.click(screen.getByRole('button', { name: 'Minhas conversas' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('recarregar a página volta para a conversa do endereço', async () => {
    telaLarga(true);
    const api = apiFalsa([RESULTADO]);
    await api.iniciarTarefa({ mensagem: 'Quero um parque', texto: 'Um parque' });
    window.history.replaceState(null, '', '/?conversa=conversa-1');
    abrir(api);
    await screen.findByText('Separei 3 lugares perto de você.');
    expect(screen.getAllByText('Um parque', { selector: '.bolha' })).toHaveLength(1);
  });

  it('um endereço com uma conversa que não existe mais avisa e fica no início', async () => {
    telaLarga(true);
    window.history.replaceState(null, '', '/?conversa=conversa-404');
    abrir(apiFalsa());
    await screen.findByText('Esta conversa não existe mais.');
    expect(window.location.search).toBe('');
    screen.getByRole('button', { name: 'Ar livre' });
  });
});

describe('início (design novo)', () => {
  it('a categoria escreve a frase, os ajustes completam e o Bora manda', () => {
    const aoEnviar = vi.fn();
    render(<Inicio aoEnviar={aoEnviar} agora={new Date(2026, 11, 14, 15)} />);
    screen.getByText('Boa tarde!');
    const campo = screen.getByLabelText<HTMLInputElement>('Sua mensagem');
    expect(campo.placeholder).toBe(`Ex.: ${EXEMPLOS.tarde[0] ?? ''}`);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Bora' }).disabled).toBe(true);
    expect(screen.queryByRole('group', { name: 'Com quem?' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Comer' }));
    expect(campo.value).toBe('Quero comer alguma coisa');
    expect(screen.getByRole('button', { name: 'Comer' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Com quem?' })).getByRole('button', {
        name: 'Com amigos',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'À noite' }));
    expect(campo.value).toBe('Quero comer alguma coisa, com amigos, à noite');
    // Tocar de novo tira o ajuste.
    fireEvent.click(screen.getByRole('button', { name: 'À noite' }));
    expect(campo.value).toBe('Quero comer alguma coisa, com amigos');

    fireEvent.click(screen.getByRole('button', { name: 'Bora' }));
    expect(aoEnviar).toHaveBeenCalledWith('Quero comer alguma coisa, com amigos');
  });

  it('tirar a categoria limpa a frase e os ajustes', () => {
    render(<Inicio aoEnviar={vi.fn()} agora={new Date(2026, 11, 14, 9)} />);
    screen.getByText('Bom dia!');
    fireEvent.click(screen.getByRole('button', { name: 'Noite' }));
    fireEvent.click(screen.getByRole('button', { name: 'Só eu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Noite' }));
    expect(screen.getByLabelText<HTMLInputElement>('Sua mensagem').value).toBe('');
    expect(screen.queryByRole('group', { name: 'Com quem?' })).toBeNull();
  });

  it('com o campo vazio, o exemplo troca de tempos em tempos', () => {
    vi.useFakeTimers();
    try {
      render(<Inicio aoEnviar={vi.fn()} agora={new Date(2026, 11, 14, 22)} />);
      screen.getByText('Boa noite!');
      const campo = screen.getByLabelText<HTMLInputElement>('Sua mensagem');
      expect(campo.placeholder).toBe(`Ex.: ${EXEMPLOS.noite[0] ?? ''}`);
      act(() => {
        vi.advanceTimersByTime(3200);
      });
      expect(campo.placeholder).toBe(`Ex.: ${EXEMPLOS.noite[1] ?? ''}`);
    } finally {
      vi.useRealTimers();
    }
  });

  it('o dado gira e, quando para, manda o Me surpreenda', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    try {
      const aoEnviar = vi.fn();
      render(<Inicio aoEnviar={aoEnviar} />);
      fireEvent.click(screen.getByRole('button', { name: 'Me surpreenda' }));
      const dado = screen.getByRole('button', { name: 'Jogando o dado…' });
      // Outro toque enquanto gira não joga de novo.
      fireEvent.click(dado);
      expect(aoEnviar).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(aoEnviar).toHaveBeenCalledTimes(1);
      expect(aoEnviar).toHaveBeenCalledWith('Me surpreenda');
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('com menos movimento, o Me surpreenda sai direto', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    try {
      const aoEnviar = vi.fn();
      render(<Inicio aoEnviar={aoEnviar} />);
      fireEvent.click(screen.getByRole('button', { name: 'Me surpreenda' }));
      expect(aoEnviar).toHaveBeenCalledWith('Me surpreenda');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('o período do dia segue a hora', () => {
    expect([3, 5, 11, 12, 17, 18, 23].map(periodoDe)).toEqual([
      'noite',
      'manha',
      'manha',
      'tarde',
      'tarde',
      'noite',
      'noite',
    ]);
  });
});

describe('clima', () => {
  const h = (hora: string, extra: object = {}) => ({ hora: `2026-12-14T${hora}:00:00Z`, ...extra });

  it('o ícone da hora vem do símbolo, e a chuva prevista manda nele', () => {
    expect(tempoDaHora(h('12', { simbolo: 'clearsky_day' }))).toBe('sol');
    expect(tempoDaHora(h('02', { simbolo: 'fair_night' }))).toBe('lua');
    expect(tempoDaHora(h('12', { simbolo: 'partlycloudy_day' }))).toBe('sol-e-nuvem');
    expect(tempoDaHora(h('02', { simbolo: 'partlycloudy_night' }))).toBe('lua-e-nuvem');
    expect(tempoDaHora(h('12', { simbolo: 'cloudy' }))).toBe('nuvem');
    expect(tempoDaHora(h('12', { simbolo: 'fog' }))).toBe('neblina');
    expect(tempoDaHora(h('12', { simbolo: 'lightrainshowers_day' }))).toBe('chuva');
    expect(tempoDaHora(h('12', { simbolo: 'rainandthunder' }))).toBe('trovoada');
    expect(tempoDaHora(h('12', { simbolo: 'cloudy', chuvaMm: 0.4 }))).toBe('chuva');
    expect(tempoDaHora(h('12', { chuvaMm: 0 }))).toBeUndefined();
  });

  it('resume a chuva numa frase', () => {
    expect(resumoDaChuva([h('16', { chuvaMm: 0 }), h('17')])).toBe('Sem chuva prevista');
    expect(resumoDaChuva([h('16', { chuvaMm: 0 }), h('17', { chuvaMm: 2 })])).toBe(
      'Chuva prevista às 13h',
    );
    expect(
      resumoDaChuva([
        h('16', { simbolo: 'rainandthunder' }),
        h('17', { chuvaMm: 0 }),
        h('18', { chuvaMm: 1 }),
      ]),
    ).toBe('Chuva prevista entre 12h e 14h');
  });
});

describe('ajudas', () => {
  it('só aceita links http(s)', () => {
    expect(linkSeguro('https://a.b')).toBe('https://a.b');
    expect(linkSeguro('javascript:alert(1)')).toBeUndefined();
    expect(linkSeguro('nada')).toBeUndefined();
    expect(linkSeguro(undefined)).toBeUndefined();
  });

  it('corta a seção do artigo na primeira frase', () => {
    expect(primeiraFrase('Uma frase. Outra.')).toBe('Uma frase.');
    expect(primeiraFrase('a'.repeat(300))).toHaveLength(221);
  });
});
