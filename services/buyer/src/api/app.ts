import { randomUUID } from 'node:crypto';
import { unidadesParaUsdc, usdcParaUnidades } from '@projeto/shared';
import { z } from 'zod';
import { type Orcamento, TETO_PADRAO } from '../carteira/orcamento.js';
import { compradasQueValem } from '../agente/memoria.js';
import { ESQUEMA_DO_PEDIDO, ID_DA_TAREFA } from '../agente/pedido.js';
import type { PedidoDaTarefa, Resposta } from '../agente/tarefa.js';
import { type RepositorioDeTarefas, VALIDADE_DA_TAREFA_DIAS } from '../agente/tarefas.js';
import { localizarPorNome, lugarMaisPerto, lugarPorId } from '../lugares/busca.js';
import { type Cidade, cidadeQueCobre } from '../lugares/cidade.js';
import { LIMITE_DE_LUGARES, type RepositorioDeLugaresSalvos } from '../lugares/salvos.js';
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
}

export interface RespostaHttp {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export interface DependenciasDaApi {
  autenticar: Autenticar;
  tarefas: RepositorioDeTarefas;
  orcamento: Pick<Orcamento, 'abrir' | 'tetoConfigurado' | 'definirTeto'>;
  /** Dispara o agente sem esperar a resposta (invocação assíncrona da Lambda). */
  iniciarAgente: (evento: PedidoDaTarefa) => Promise<void>;
  /** Endereço da carteira do buyer, para as Opções avançadas. */
  enderecoDaCarteira: () => Promise<string>;
  /** Os arquivos das cidades cobertas, para dar nome à posição e procurar lugares (M3). */
  cidades: () => Promise<readonly Cidade[]>;
  /** Meus lugares (M6): só esta Lambda acessa a tabela. */
  salvos: RepositorioDeLugaresSalvos;
  agora?: () => Date;
  novoId?: () => string;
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
/** Salvar não leva corpo: os dados do lugar vêm do arquivo da cidade, nunca do navegador. */
const ESQUEMA_DE_SALVAR = z.union([z.undefined(), z.strictObject({})]);

function json(statusCode: number, corpo: unknown): RespostaHttp {
  return {
    statusCode,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    body: JSON.stringify(corpo),
  };
}

const erro = (statusCode: number, mensagem: string) => json(statusCode, { erro: mensagem });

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

/** A resposta sem os dados guardados para os próximos pedidos: a tela já recebeu o que usa. */
function semCompradas(resposta: Resposta): Omit<Resposta, 'compradas'> {
  const publica: Partial<Resposta> = { ...resposta };
  delete publica.compradas;
  return publica as Omit<Resposta, 'compradas'>;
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

  return async (evento: EventoHttp): Promise<RespostaHttp> => {
    const pessoa = await dependencias.autenticar(
      evento.headers?.authorization ?? evento.headers?.Authorization,
    );
    if (!pessoa) return erro(401, 'Faça login para continuar.');

    switch (evento.routeKey) {
      case 'POST /tarefas': {
        const pedido = ESQUEMA_DO_PEDIDO.safeParse(lerCorpo(evento));
        if (!pedido.success) return erro(400, 'Pedido inválido.');
        const id = novoId();
        const criadaEm = agora();
        const validade = new Date(criadaEm.getTime() + VALIDADE_DA_TAREFA_DIAS * 86_400_000);
        await dependencias.tarefas.criar(
          { id, dono: pessoa.id, criadaEm: criadaEm.toISOString() },
          validade,
        );
        // O teto da tarefa é copiado da configuração agora (RF-29) e não muda depois.
        await dependencias.orcamento.abrir(id, criadaEm);
        const { mensagem, posicao, historico, anteriores } = pedido.data;
        // Os dados comprados nos pedidos anteriores da conversa (M1.1). Só valem as tarefas da
        // própria pessoa: as de outra pessoa são ignoradas, como se não existissem.
        const lidas = await Promise.all(
          [...new Set(anteriores ?? [])].map((anterior) => dependencias.tarefas.ler(anterior)),
        );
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
            ...(historico && { historico }),
            ...(compradas.length > 0 && { compradas }),
          });
        } catch {
          return erro(502, 'Não consegui iniciar o pedido. Tente de novo.');
        }
        return json(202, { id, estado: 'em_andamento' });
      }

      case 'GET /tarefas/{id}': {
        const id = evento.pathParameters?.id ?? '';
        const tarefa = ID_DA_TAREFA.test(id) ? await dependencias.tarefas.ler(id) : undefined;
        // A tarefa de outra pessoa é tratada como inexistente, para não revelar que existe.
        if (tarefa?.dono !== pessoa.id) return erro(404, 'Tarefa não encontrada.');
        const atrasada =
          tarefa.estado === 'em_andamento' &&
          agora().getTime() - new Date(tarefa.criadaEm).getTime() > PRAZO_DA_TAREFA_MS;
        if (atrasada) {
          return json(200, {
            id,
            estado: 'falhou',
            criadaEm: tarefa.criadaEm,
            motivo: 'O pedido não terminou a tempo. Tente de novo.',
          });
        }
        return json(200, {
          id,
          estado: tarefa.estado,
          criadaEm: tarefa.criadaEm,
          ...(tarefa.concluidaEm !== undefined && { concluidaEm: tarefa.concluidaEm }),
          ...(tarefa.resposta !== undefined && { resposta: semCompradas(tarefa.resposta) }),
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
        const teto = await dependencias.orcamento.tetoConfigurado();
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
          carteira,
          rede: 'Base Sepolia',
        });
      }

      case 'PUT /config/teto': {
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
        if (!ESQUEMA_DE_SALVAR.safeParse(lerCorpo(evento)).success) {
          return erro(400, 'Pedido inválido.');
        }
        const lugar = lugarPorId(await dependencias.cidades(), lugarId.data);
        if (!lugar) return erro(404, 'Lugar não encontrado.');
        const salvo = {
          id: lugar.id,
          nome: lugar.nome,
          tipo: lugar.nomeDoTipo,
          lat: lugar.lat,
          lon: lugar.lon,
          ...(lugar.endereco !== undefined && { endereco: lugar.endereco }),
          salvoEm: agora().toISOString(),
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

      default:
        return erro(404, 'Rota não encontrada.');
    }
  };
}
