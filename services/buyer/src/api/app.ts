import { randomBytes, randomUUID } from 'node:crypto';
import { unidadesParaUsdc, usdcParaUnidades } from '@projeto/shared';
import { z } from 'zod';
import { type Orcamento, TETO_PADRAO } from '../carteira/orcamento.js';
import { compradasQueValem } from '../agente/memoria.js';
import { ESQUEMA_DO_PEDIDO, ID_DA_TAREFA } from '../agente/pedido.js';
import type { PedidoDaTarefa } from '../agente/tarefa.js';
import {
  type RepositorioDeTarefas,
  type Tarefa,
  VALIDADE_DA_TAREFA_DIAS,
} from '../agente/tarefas.js';
import {
  type FalaGravada,
  type RepositorioDeConversas,
  respostaParaGuardar,
  tituloDe,
} from '../conversas/conversas.js';
import { historicoDe, tarefasAnteriores } from '../conversas/historico.js';
import { localizarPorNome, lugarMaisPerto, lugarPorId } from '../lugares/busca.js';
import { type Cidade, cidadeQueCobre } from '../lugares/cidade.js';
import {
  ESTADOS_DO_LUGAR,
  LIMITE_DE_LUGARES,
  type RepositorioDeLugaresSalvos,
} from '../lugares/salvos.js';
import { listaParaOAgente } from '../lugares/lista.js';
import { CABECALHOS_DA_PAGINA, paginaDaVotacao, paginaDeAviso } from '../votacoes/pagina.js';
import {
  DURACAO_DA_VOTACAO_MS,
  LIMITE_DE_VOTANTES,
  linkDoMaps,
  OPCOES_NA_VOTACAO,
  placarDe,
  type RepositorioDeVotacoes,
  VOTACOES_POR_DIA,
  type Votacao,
} from '../votacoes/votacoes.js';
import type { Autenticar } from './autenticacao.js';

/** O que a api usa do evento do API Gateway (HTTP API, formato 2.0). */
export interface EventoHttp {
  /** Método e rota, como o API Gateway os casou: `GET /tarefas/{id}`. */
  routeKey: string;
  headers?: Record<string, string | undefined>;
  pathParameters?: Record<string, string | undefined>;
  queryStringParameters?: Record<string, string | undefined>;
  body?: string;
  isBase64Encoded?: boolean;
  /** Os cookies do pedido, como o API Gateway os separa (`nome=valor`). */
  cookies?: string[];
  requestContext?: { domainName?: string };
}

export interface RespostaHttp {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  /** Os `Set-Cookie` da resposta (só a página da votação usa). */
  cookies?: string[];
}

export interface DependenciasDaApi {
  autenticar: Autenticar;
  tarefas: RepositorioDeTarefas;
  orcamento: Pick<Orcamento, 'abrir' | 'tetoConfigurado' | 'definirTeto' | 'usoDaCota'>;
  /** Dispara o agente sem esperar a resposta (invocação assíncrona da Lambda). */
  iniciarAgente: (evento: PedidoDaTarefa) => Promise<void>;
  /** Endereço da carteira do buyer, para as Opções avançadas. */
  enderecoDaCarteira: () => Promise<string>;
  /** Os arquivos das cidades cobertas, para dar nome à posição e procurar lugares (M3). */
  cidades: () => Promise<readonly Cidade[]>;
  /** Meus lugares (M6): só esta Lambda acessa a tabela. */
  salvos: RepositorioDeLugaresSalvos;
  /** Minhas conversas (M8): a api lê e grava; o agente só acrescenta a resposta. */
  conversas: RepositorioDeConversas;
  /** Votação do rolê (M9): só esta Lambda acessa a tabela. */
  votacoes: RepositorioDeVotacoes;
  agora?: () => Date;
  novoId?: () => string;
  /** O id aleatório do aparelho que vota, guardado num cookie. */
  novoVotante?: () => string;
  /**
   * O endereço do site no Amplify (M15), que repassa `/v/*` para esta api: o link da votação usa
   * o domínio do site. Sem ele, o link usa o domínio da própria api.
   */
  enderecoDoSite?: string;
}

/** O maior teto que a tela aceita: o mesmo limite de uma compra só (politica.ts). */
export const TETO_MAXIMO = 1_000_000;

/**
 * Depois disso, uma tarefa sem resposta conta como falha: a Lambda do agente tem 5 minutos e
 * não repete tarefas (P8).
 */
export const PRAZO_DA_TAREFA_MS = 6 * 60_000;

const TAMANHO_MAXIMO_DO_CORPO = 64 * 1024;

const ESQUEMA_DO_TETO = z.strictObject({ teto: z.string().max(20) });

const ESQUEMA_DA_POSICAO = z.strictObject({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
});
const ESQUEMA_DO_NOME = z.strictObject({ nome: z.string().trim().min(3).max(120) });
/** O id do lugar no Overture (GERS): letras, números e hífens. */
const ID_DO_LUGAR = z.string().regex(/^[A-Za-z0-9-]{1,64}$/);
/**
 * Salvar leva no máximo o estado (Quero ir ou Já fui, M10): os dados do lugar vêm do arquivo da
 * cidade, nunca do navegador.
 */
const ESQUEMA_DE_SALVAR = z.union([
  z.undefined(),
  z.strictObject({ estado: z.enum(ESTADOS_DO_LUGAR).optional() }),
]);

function json(statusCode: number, corpo: unknown): RespostaHttp {
  return {
    statusCode,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    body: JSON.stringify(corpo),
  };
}

const erro = (statusCode: number, mensagem: string) => json(statusCode, { erro: mensagem });

function html(statusCode: number, corpo: string, cookies?: string[]): RespostaHttp {
  return {
    statusCode,
    headers: { ...CABECALHOS_DA_PAGINA },
    body: corpo,
    ...(cookies && { cookies }),
  };
}

const NAO_EXISTE = html(
  404,
  paginaDeAviso(
    'Votação não encontrada',
    'Confira o link: esta votação não existe ou já foi apagada.',
  ),
);
const TERMINOU = html(
  410,
  paginaDeAviso(
    'Esta votação já terminou',
    'Cada votação vale 24 horas. Peça um link novo a quem criou.',
  ),
);

const ESQUEMA_DA_VOTACAO = z.strictObject({ tarefaId: z.string().regex(ID_DA_TAREFA) });
/** O id do aparelho que vota: aleatório, gerado pela api. */
const ID_DO_VOTANTE = /^[A-Za-z0-9_-]{16,64}$/;
const COOKIE_DO_VOTANTE = 'votante';

function lerCookie(evento: EventoHttp, nome: string): string | undefined {
  // Na AWS, o API Gateway separa os cookies; no servidor local, eles vêm no cabeçalho.
  const cookies = evento.cookies ?? (evento.headers?.cookie ?? '').split(';');
  for (const cookie of cookies) {
    const [chave, ...valor] = cookie.trim().split('=');
    if (chave === nome) return valor.join('=');
  }
  return undefined;
}

function dominioDe(evento: EventoHttp): string {
  return evento.requestContext?.domainName ?? evento.headers?.host ?? 'localhost';
}

/** No servidor local o endereço é http; na AWS, sempre https. */
const local = (dominio: string) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(dominio);

const NAO_TERMINOU = 'O pedido não terminou a tempo. Tente de novo.';

/** Uma resposta que ainda não está na conversa: em andamento ou que não chegou (M8). */
type FalaPendente =
  | { papel: 'agente'; tarefaId: string; estado: 'em_andamento' }
  | { papel: 'agente'; tarefaId: string; estado: 'falhou'; motivo: string };

function lerCorpo(evento: EventoHttp): unknown {
  if (evento.body === undefined || evento.body === '') return undefined;
  const texto = evento.isBase64Encoded
    ? Buffer.from(evento.body, 'base64').toString('utf8')
    : evento.body;
  if (texto.length > TAMANHO_MAXIMO_DO_CORPO) return undefined;
  try {
    return JSON.parse(texto) as unknown;
  } catch {
    return undefined;
  }
}

function usdc(unidades: number): string {
  return unidadesParaUsdc(BigInt(unidades));
}

/**
 * A api do buyer (RF-35, RF-36): toda rota confere o token antes de qualquer outra coisa, então
 * sem token válido nada é lido, criado ou comprado.
 */
export function criarApiDoBuyer(dependencias: DependenciasDaApi) {
  const agora = dependencias.agora ?? (() => new Date());
  const novoId = dependencias.novoId ?? randomUUID;

  /**
   * Depois do prazo do agente, uma tarefa sem resposta conta como falha: a Lambda do agente tem
   * 5 minutos e não repete tarefas (P8).
   */
  const atrasada = (tarefa: Tarefa) =>
    tarefa.estado === 'em_andamento' &&
    agora().getTime() - new Date(tarefa.criadaEm).getTime() > PRAZO_DA_TAREFA_MS;

  /**
   * As falas da conversa para a tela. Um pedido sem resposta gravada mostra o estado da tarefa:
   * em andamento, a resposta (se o agente terminou e não conseguiu gravar na conversa) ou falha.
   */
  const falasParaATela = async (dono: string, falas: readonly FalaGravada[]) => {
    const respondidas = new Set(falas.flatMap((f) => (f.papel === 'agente' ? [f.tarefaId] : [])));
    const saida: (FalaGravada | FalaPendente)[] = [];
    for (const fala of falas) {
      saida.push(fala);
      if (fala.papel !== 'pessoa' || respondidas.has(fala.tarefaId)) continue;
      const tarefa = await dependencias.tarefas.ler(fala.tarefaId);
      if (tarefa?.dono === dono && tarefa.resposta !== undefined) {
        saida.push({
          papel: 'agente',
          tarefaId: fala.tarefaId,
          resposta: respostaParaGuardar(tarefa.resposta),
          em: tarefa.concluidaEm ?? tarefa.criadaEm,
        });
      } else if (tarefa?.dono === dono && !atrasada(tarefa)) {
        saida.push({ papel: 'agente', tarefaId: fala.tarefaId, estado: 'em_andamento' });
      } else {
        saida.push({
          papel: 'agente',
          tarefaId: fala.tarefaId,
          estado: 'falhou',
          motivo: NAO_TERMINOU,
        });
      }
    }
    return saida;
  };

  const novoVotante = dependencias.novoVotante ?? (() => randomBytes(18).toString('base64url'));

  /** A votação ainda aberta, ou a página de erro: inexistente (404) ou terminada (410). */
  const votacaoAberta = async (id: string): Promise<Votacao | RespostaHttp> => {
    const votacao = ID_DA_TAREFA.test(id) ? await dependencias.votacoes.ler(id) : undefined;
    if (!votacao) return NAO_EXISTE;
    // O TTL do DynamoDB pode levar horas para apagar: o prazo é conferido aqui.
    if (agora().getTime() >= new Date(votacao.terminaEm).getTime()) return TERMINOU;
    return votacao;
  };

  /**
   * As rotas públicas da votação (M9): sem login, para quem recebe o link. Elas só leem a
   * votação e gravam votos; nada da conta de quem criou aparece.
   */
  const rotaPublica = async (evento: EventoHttp): Promise<RespostaHttp | undefined> => {
    if (evento.routeKey === 'GET /v/{id}') {
      const votacao = await votacaoAberta(evento.pathParameters?.id ?? '');
      if (!('opcoes' in votacao)) return votacao;
      const votante = lerCookie(evento, COOKIE_DO_VOTANTE);
      const votos = await dependencias.votacoes.votos(votacao.id);
      const meuVoto = votante === undefined ? undefined : votos.get(votante);
      return html(
        200,
        paginaDaVotacao({
          votacao,
          agora: agora(),
          ...(meuVoto !== undefined && {
            meuVoto,
            placar: placarDe(votacao, votos),
            // Logo depois do voto (`?votou=1`), a cédula cai na urna; ao recarregar, também.
            acabouDeVotar: evento.queryStringParameters?.votou === '1',
          }),
        }),
      );
    }
    if (evento.routeKey === 'POST /v/{id}/voto') {
      const votacao = await votacaoAberta(evento.pathParameters?.id ?? '');
      if (!('opcoes' in votacao)) return votacao;
      const corpo = evento.isBase64Encoded
        ? Buffer.from(evento.body ?? '', 'base64').toString('utf8')
        : (evento.body ?? '');
      const texto = corpo.length > 200 ? '' : (new URLSearchParams(corpo).get('opcao') ?? '');
      const opcao = /^\d$/.test(texto) ? Number(texto) : -1;
      if (opcao < 0 || opcao >= votacao.opcoes.length) {
        return html(400, paginaDeAviso('Voto inválido', 'Volte ao link e escolha uma das opções.'));
      }
      const doCookie = lerCookie(evento, COOKIE_DO_VOTANTE);
      const votante =
        doCookie !== undefined && ID_DO_VOTANTE.test(doCookie) ? doCookie : novoVotante();
      const resultado = await dependencias.votacoes.votar(votacao, votante, opcao);
      if (resultado === 'cheia') {
        return html(
          409,
          paginaDaVotacao({
            votacao,
            agora: agora(),
            aviso: `Esta votação chegou ao máximo de votos (${String(LIMITE_DE_VOTANTES)} aparelhos).`,
          }),
        );
      }
      const restam = Math.ceil((new Date(votacao.terminaEm).getTime() - agora().getTime()) / 1000);
      const seguro = local(dominioDe(evento)) ? '' : '; Secure';
      // Um voto por aparelho: o id fica num cookie só desta votação, que some com ela.
      const cookie = `${COOKIE_DO_VOTANTE}=${votante}; Path=/v/${votacao.id}; Max-Age=${String(restam)}; HttpOnly; SameSite=Lax${seguro}`;
      // Depois do voto, volta para a página (o placar), sem repetir o envio ao recarregar. O
      // `?votou=1` só liga a animação do voto caindo na urna.
      return {
        statusCode: 303,
        headers: { ...CABECALHOS_DA_PAGINA, location: `/v/${votacao.id}?votou=1` },
        body: '',
        cookies: [cookie],
      };
    }
    return undefined;
  };

  return async (evento: EventoHttp): Promise<RespostaHttp> => {
    const publica = await rotaPublica(evento);
    if (publica) return publica;

    const pessoa = await dependencias.autenticar(
      evento.headers?.authorization ?? evento.headers?.Authorization,
    );
    if (!pessoa) return erro(401, 'Faça login para continuar.');

    switch (evento.routeKey) {
      case 'POST /tarefas': {
        const pedido = ESQUEMA_DO_PEDIDO.safeParse(lerCorpo(evento));
        if (!pedido.success) return erro(400, 'Pedido inválido.');
        const { mensagem, texto, posicao, conversaId: continuar } = pedido.data;
        // Continuar uma conversa: só da própria pessoa. A de outra conta como inexistente.
        const anterior =
          continuar === undefined
            ? undefined
            : await dependencias.conversas.ler(pessoa.id, continuar);
        if (continuar !== undefined && !anterior) return erro(404, 'Conversa não encontrada.');

        const id = novoId();
        const criadaEm = agora();
        const conversaId = anterior?.conversa.id ?? novoId();
        if (!anterior) {
          await dependencias.conversas.criar(pessoa.id, {
            id: conversaId,
            titulo: tituloDe(texto ?? mensagem),
            criadaEm: criadaEm.toISOString(),
            atualizadaEm: criadaEm.toISOString(),
          });
        }
        const validade = new Date(criadaEm.getTime() + VALIDADE_DA_TAREFA_DIAS * 86_400_000);
        await dependencias.tarefas.criar(
          { id, dono: pessoa.id, conversaId, criadaEm: criadaEm.toISOString() },
          validade,
        );
        // O teto da tarefa é copiado da configuração agora (RF-29) e não muda depois. As compras
        // contam também na cota diária da pessoa (RF-41).
        await dependencias.orcamento.abrir(id, criadaEm, pessoa.id);

        // O histórico e os dados comprados nos pedidos anteriores saem da conversa gravada
        // (M1.1, M8). As tarefas de outra pessoa são ignoradas, como se não existissem.
        const falas = anterior?.falas ?? [];
        const historico = historicoDe(falas);
        const lidas = await Promise.all(
          tarefasAnteriores(falas).map((anteriorId) => dependencias.tarefas.ler(anteriorId)),
        );
        // Quero ir e Já fui (M10): a lista da própria pessoa vai ao agente, lida aqui.
        const salvos = listaParaOAgente(await dependencias.salvos.listar(pessoa.id));
        const compradas = compradasQueValem(
          lidas
            .filter((t) => t?.dono === pessoa.id)
            .sort((a, b) => (a?.criadaEm ?? '').localeCompare(b?.criadaEm ?? ''))
            .map((t) => t?.resposta?.compradas ?? []),
          criadaEm,
        );
        try {
          await dependencias.iniciarAgente({
            tarefaId: id,
            mensagem,
            ...(posicao && { posicao }),
            ...(historico.length > 0 && { historico }),
            ...(compradas.length > 0 && { compradas }),
            ...(salvos.length > 0 && { salvos }),
          });
        } catch {
          // Uma conversa nova que nem começou não fica na lista.
          if (!anterior) await dependencias.conversas.apagar(pessoa.id, conversaId);
          return erro(502, 'Não consegui iniciar o pedido. Tente de novo.');
        }
        await dependencias.conversas.acrescentar(pessoa.id, conversaId, {
          papel: 'pessoa',
          tarefaId: id,
          texto: texto ?? mensagem,
          mensagem,
          em: criadaEm.toISOString(),
        });
        return json(202, { id, conversaId, estado: 'em_andamento' });
      }

      case 'GET /tarefas/{id}': {
        const id = evento.pathParameters?.id ?? '';
        const tarefa = ID_DA_TAREFA.test(id) ? await dependencias.tarefas.ler(id) : undefined;
        // A tarefa de outra pessoa é tratada como inexistente, para não revelar que existe.
        if (tarefa?.dono !== pessoa.id) return erro(404, 'Tarefa não encontrada.');
        if (atrasada(tarefa)) {
          return json(200, {
            id,
            estado: 'falhou',
            criadaEm: tarefa.criadaEm,
            motivo: NAO_TERMINOU,
          });
        }
        return json(200, {
          id,
          estado: tarefa.estado,
          criadaEm: tarefa.criadaEm,
          ...(tarefa.concluidaEm !== undefined && { concluidaEm: tarefa.concluidaEm }),
          ...(tarefa.resposta !== undefined && { resposta: respostaParaGuardar(tarefa.resposta) }),
          // Os passos só valem enquanto o agente trabalha (M17).
          ...(tarefa.estado === 'em_andamento' &&
            tarefa.passos !== undefined && { passos: tarefa.passos }),
        });
      }

      case 'GET /lugares/perto': {
        // O lugar conhecido mais perto da posição, para a tela dizer "perto de …" (M3). A
        // posição vem só na consulta e não é gravada (RNF-06).
        const consulta = ESQUEMA_DA_POSICAO.safeParse(evento.queryStringParameters ?? {});
        if (!consulta.success) return erro(400, 'Informe lat e lon.');
        const posicao = consulta.data;
        const definicao = cidadeQueCobre(posicao);
        const cidade =
          definicao && (await dependencias.cidades()).find((c) => c.id === definicao.id);
        const lugar = cidade && lugarMaisPerto(cidade, posicao);
        return json(200, {
          lugar: lugar
            ? { nome: lugar.nome, tipo: lugar.nomeDoTipo, distanciaKm: lugar.distanciaKm }
            : null,
        });
      }

      case 'GET /lugares/localizar': {
        // "Digite um lugar conhecido" no Mudar localização (M3): a mesma busca pelo nome do agente.
        const consulta = ESQUEMA_DO_NOME.safeParse(evento.queryStringParameters ?? {});
        if (!consulta.success) return erro(400, 'Digite pelo menos 3 letras.');
        const opcoes = (await dependencias.cidades()).flatMap((cidade) => {
          const achado = localizarPorNome(cidade, consulta.data.nome);
          return achado.status === 'um'
            ? [achado.lugar]
            : achado.status === 'varios'
              ? achado.opcoes
              : [];
        });
        return json(200, {
          opcoes: opcoes.map((o) => ({
            id: o.id,
            nome: o.nome,
            tipo: o.nomeDoTipo,
            lat: o.lat,
            lon: o.lon,
          })),
        });
      }

      case 'GET /config': {
        const [teto, uso] = await Promise.all([
          dependencias.orcamento.tetoConfigurado(),
          dependencias.orcamento.usoDaCota(pessoa.id, agora()),
        ]);
        let carteira: string | null = null;
        try {
          carteira = await dependencias.enderecoDaCarteira();
        } catch {
          // Sem o endereço, as Opções avançadas mostram só o teto.
        }
        return json(200, {
          teto: usdc(teto),
          tetoPadrao: usdc(TETO_PADRAO),
          tetoMaximo: usdc(TETO_MAXIMO),
          // A carteira é uma só, do app: só quem administra muda o teto (RF-41).
          podeMudarTeto: pessoa.admin,
          cota: {
            diaria: usdc(uso.cota),
            usada: usdc(Math.min(uso.usado, uso.cota)),
            resta: usdc(Math.max(0, uso.cota - uso.usado)),
          },
          carteira,
          rede: 'Base Sepolia',
        });
      }

      case 'PUT /config/teto': {
        if (!pessoa.admin) return erro(403, 'Só quem administra o app muda o teto.');
        const pedido = ESQUEMA_DO_TETO.safeParse(lerCorpo(evento));
        if (!pedido.success) return erro(400, 'Informe o teto em USDC, por exemplo "0.05".');
        let unidades: number;
        try {
          unidades = Number(usdcParaUnidades(pedido.data.teto.trim()));
        } catch {
          return erro(400, 'Teto inválido: use um número com até 6 casas, por exemplo "0.05".');
        }
        if (unidades > TETO_MAXIMO) {
          return erro(400, `O teto vai até ${usdc(TETO_MAXIMO)} USDC de teste.`);
        }
        // Vale para os próximos pedidos; as tarefas abertas mantêm o teto que copiaram.
        await dependencias.orcamento.definirTeto(unidades);
        return json(200, { teto: usdc(unidades) });
      }

      case 'GET /meus-lugares': {
        // A consulta usa só o `sub` do token: a pessoa nunca alcança os lugares de outra.
        return json(200, { lugares: await dependencias.salvos.listar(pessoa.id) });
      }

      case 'PUT /meus-lugares/{lugarId}': {
        const lugarId = ID_DO_LUGAR.safeParse(evento.pathParameters?.lugarId);
        if (!lugarId.success) return erro(404, 'Lugar não encontrado.');
        const corpo = ESQUEMA_DE_SALVAR.safeParse(lerCorpo(evento));
        if (!corpo.success) return erro(400, 'Pedido inválido.');
        const lugar = lugarPorId(await dependencias.cidades(), lugarId.data);
        if (!lugar) return erro(404, 'Lugar não encontrado.');
        // Trocar o estado mantém a data em que o lugar foi salvo (e a ordem da lista).
        const atual = (await dependencias.salvos.listar(pessoa.id)).find((l) => l.id === lugar.id);
        const salvo = {
          id: lugar.id,
          nome: lugar.nome,
          tipo: lugar.nomeDoTipo,
          lat: lugar.lat,
          lon: lugar.lon,
          ...(lugar.endereco !== undefined && { endereco: lugar.endereco }),
          estado: corpo.data?.estado ?? atual?.estado ?? 'quero_ir',
          salvoEm: atual?.salvoEm ?? agora().toISOString(),
        };
        const resultado = await dependencias.salvos.salvar(pessoa.id, salvo);
        if (resultado === 'cheio') {
          return erro(
            409,
            `Você já tem ${String(LIMITE_DE_LUGARES)} lugares salvos. Remova algum para salvar outro.`,
          );
        }
        return json(200, { lugar: salvo });
      }

      case 'DELETE /meus-lugares/{lugarId}': {
        const lugarId = ID_DO_LUGAR.safeParse(evento.pathParameters?.lugarId);
        // Só apaga na própria conta: o lugar de outra pessoa conta como inexistente.
        const removido =
          lugarId.success && (await dependencias.salvos.remover(pessoa.id, lugarId.data));
        if (!removido) return erro(404, 'Lugar não encontrado.');
        return json(200, { removido: lugarId.data });
      }

      case 'GET /conversas': {
        // A consulta usa só o `sub` do token: a pessoa nunca alcança as conversas de outra.
        return json(200, { conversas: await dependencias.conversas.listar(pessoa.id) });
      }

      case 'GET /conversas/{id}': {
        const id = evento.pathParameters?.id ?? '';
        const lida = ID_DA_TAREFA.test(id)
          ? await dependencias.conversas.ler(pessoa.id, id)
          : undefined;
        if (!lida) return erro(404, 'Conversa não encontrada.');
        return json(200, {
          conversa: lida.conversa,
          falas: await falasParaATela(pessoa.id, lida.falas),
        });
      }

      case 'DELETE /conversas/{id}': {
        const id = evento.pathParameters?.id ?? '';
        // Só apaga na própria conta: a conversa de outra pessoa conta como inexistente.
        const apagada =
          ID_DA_TAREFA.test(id) && (await dependencias.conversas.apagar(pessoa.id, id));
        if (!apagada) return erro(404, 'Conversa não encontrada.');
        return json(200, { apagada: id });
      }

      case 'POST /votacoes': {
        const pedido = ESQUEMA_DA_VOTACAO.safeParse(lerCorpo(evento));
        if (!pedido.success) return erro(400, 'Pedido inválido.');
        const tarefa = await dependencias.tarefas.ler(pedido.data.tarefaId);
        // As opções saem da tarefa gravada da própria pessoa, nunca do navegador (2.7).
        if (tarefa?.dono !== pessoa.id) return erro(404, 'Resposta não encontrada.');
        const lugares = tarefa.resposta?.lugares ?? [];
        if (lugares.length < 2) {
          return erro(400, 'Esta resposta não tem opções suficientes para uma votação.');
        }
        const dominio = dominioDe(evento);
        const base =
          dependencias.enderecoDoSite ?? `${local(dominio) ? 'http' : 'https'}://${dominio}`;
        const linkDa = (id: string) => `${base}/v/${id}`;
        const criadaEm = agora();
        // A mesma resposta tem uma votação só enquanto ela vale: pedir de novo (outro aparelho,
        // página recarregada) devolve o mesmo link, sem criar outra nem contar no limite (M13).
        if (tarefa.votacao !== undefined && new Date(tarefa.votacao.terminaEm) > criadaEm) {
          return json(200, {
            id: tarefa.votacao.id,
            url: linkDa(tarefa.votacao.id),
            expiraEm: tarefa.votacao.terminaEm,
          });
        }
        const votacao: Votacao = {
          id: novoId(),
          dono: pessoa.id,
          criadaEm: criadaEm.toISOString(),
          terminaEm: new Date(criadaEm.getTime() + DURACAO_DA_VOTACAO_MS).toISOString(),
          opcoes: lugares.slice(0, OPCOES_NA_VOTACAO).map((l) => ({
            nome: l.nome,
            tipo: l.nomeDoTipo,
            ...(l.endereco !== undefined && { endereco: l.endereco }),
            mapa: linkDoMaps(l.nome, l.endereco, cidadeQueCobre(l)?.nome),
          })),
          creditos: tarefa.resposta?.creditos ?? [],
        };
        if ((await dependencias.votacoes.criar(votacao)) === 'limite') {
          return erro(
            429,
            `Você já criou ${String(VOTACOES_POR_DIA)} votações hoje. Tente de novo amanhã.`,
          );
        }
        try {
          await dependencias.tarefas.marcarVotacao(tarefa.id, {
            id: votacao.id,
            terminaEm: votacao.terminaEm,
          });
        } catch (falha) {
          // A votação já existe: sem a marca, só se perde a volta do mesmo link num novo pedido.
          console.error(JSON.stringify({ evento: 'votacao_sem_marca', erro: String(falha) }));
        }
        return json(201, { id: votacao.id, url: linkDa(votacao.id), expiraEm: votacao.terminaEm });
      }

      default:
        return erro(404, 'Rota não encontrada.');
    }
  };
}
