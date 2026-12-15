/**
 * Servidor local do buyer (P10): a mesma api da Lambda (`criarApiDoBuyer`), com o login local,
 * as tarefas e o orçamento na memória, e o agente rodando no próprio processo.
 *
 * O agente chama o Bedrock de verdade (o modelo e, se configurado, o Guardrail): quem roda é a
 * Ana, com as credenciais dela (AGENTS.md, regra 2.13). Sem CHAVE_CARTEIRA_ID e SELLER_PAY_TO,
 * as compras ficam bloqueadas e o agente segue só com o que é grátis.
 *
 *   SENHA_LOCAL=... npm run local -w services/buyer                       # api em :4022
 *   npm run local -w services/seller                                      # seller em :4021
 *   npm run dev -w apps/web                                               # site em :5173
 *
 * Variáveis opcionais: PORTA (4022), ORIGEM (http://localhost:5173), SELLER_URL
 * (http://localhost:4021), MODELO_ID, GUARDRAIL_ID e GUARDRAIL_VERSAO, CHAVE_CARTEIRA_ID e
 * SELLER_PAY_TO (compras reais na Base Sepolia, assinadas pelo KMS).
 */
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage } from 'node:http';
import { KMSClient } from '@aws-sdk/client-kms';
import { BedrockModel } from '@strands-agents/sdk/models/bedrock';
import { catalogoDoSeller, concluirTarefa } from '../src/agente/lambda.js';
import { executarTarefa } from '../src/agente/tarefa.js';
import { TarefasEmMemoria } from '../src/agente/tarefas.js';
import { ConversasEmMemoria } from '../src/conversas/conversas.js';
import { LugaresSalvosEmMemoria } from '../src/lugares/salvos.js';
import { VotacoesEmMemoria } from '../src/votacoes/votacoes.js';
import { criarApiDoBuyer } from '../src/api/app.js';
import { loginLocal, servidorLocal } from '../src/api/local.js';
import { comprar } from '../src/carteira/compra.js';
import { carteiraKms, type Assinante } from '../src/carteira/kms.js';
import { OrcamentoEmMemoria } from '../src/carteira/orcamento.js';
import { lerCidade, nomeDoArquivo } from '../src/lugares/arquivo.js';
import { CIDADES } from '../src/lugares/cidade.js';

const PORTA = Number(process.env.PORTA ?? '4022');
const ORIGEM = process.env.ORIGEM ?? 'http://localhost:5173';
const SELLER_URL = process.env.SELLER_URL ?? 'http://localhost:4021';
const MODELO_ID = process.env.MODELO_ID ?? 'us.anthropic.claude-haiku-4-5-20251001-v1:0';
const TAMANHO_MAXIMO_DO_CORPO = 64 * 1024;

// Sem SENHA_LOCAL, uma senha descartável por execução: vale só para este processo.
const senhaDoAmbiente = process.env.SENHA_LOCAL?.trim() ?? '';
const senha = senhaDoAmbiente === '' ? randomBytes(9).toString('base64url') : senhaDoAmbiente;
const login = loginLocal(senha);
const tarefas = new TarefasEmMemoria();
const orcamento = new OrcamentoEmMemoria();
// As conversas no servidor local ficam só na memória: somem quando ele para.
const conversas = new ConversasEmMemoria();

const cidades = Promise.all(
  CIDADES.map(async ({ id }) =>
    lerCidade(await readFile(new URL(`../dados/cidades/${nomeDoArquivo(id)}`, import.meta.url))),
  ),
);

const chaveId = process.env.CHAVE_CARTEIRA_ID?.trim();
const payTo = process.env.SELLER_PAY_TO?.trim();
let carteira: Promise<Assinante> | undefined;
const daCarteira = () => {
  if (!chaveId) return Promise.reject(new Error('Sem carteira no servidor local.'));
  carteira ??= carteiraKms(new KMSClient({}), chaveId);
  return carteira;
};

const guardrailId = process.env.GUARDRAIL_ID?.trim();
const guardrailVersao = process.env.GUARDRAIL_VERSAO?.trim();
const modelo = new BedrockModel({
  region: 'us-east-1',
  modelId: MODELO_ID,
  maxTokens: 1024,
  temperature: 0.2,
  ...(guardrailId &&
    guardrailVersao && {
      guardrailConfig: {
        guardrailIdentifier: guardrailId,
        guardrailVersion: guardrailVersao,
        trace: 'disabled' as const,
      },
    }),
});

const api = criarApiDoBuyer({
  autenticar: login.autenticar,
  tarefas,
  orcamento,
  enderecoDaCarteira: async () => (await daCarteira()).address,
  cidades: () => cidades,
  // Meus lugares no servidor local ficam só na memória: somem quando ele para.
  salvos: new LugaresSalvosEmMemoria(),
  conversas,
  // As votações no servidor local também ficam só na memória.
  votacoes: new VotacoesEmMemoria(),
  iniciarAgente: (pedido) => {
    // Como a invocação assíncrona da Lambda: a api responde 202 e o agente roda em seguida.
    void executarTarefa(pedido, {
      modelo,
      cidades: () => cidades,
      pagar: (compra) =>
        chaveId && payTo
          ? comprar(compra, {
              orcamento,
              carteira: daCarteira,
              regras: { payTo, sellers: [SELLER_URL] },
            })
          : Promise.resolve({
              estado: 'bloqueado',
              motivo:
                'Compras desligadas no servidor local (sem CHAVE_CARTEIRA_ID e SELLER_PAY_TO).',
            }),
      catalogo: catalogoDoSeller(SELLER_URL),
      saldo: (id) => orcamento.saldo(id),
      extrato: (id) => orcamento.extrato(id),
      sellerUrl: SELLER_URL,
      agora: () => new Date(),
      registrarPassos: (tarefaId, passos) => tarefas.registrarPassos(tarefaId, passos),
    })
      .then((resposta) =>
        concluirTarefa(pedido.tarefaId, resposta, new Date(), { tarefas, conversas }),
      )
      .catch((erro: unknown) => {
        console.error('A tarefa falhou:', erro);
      });
    return Promise.resolve();
  },
});

const servidor = servidorLocal({ api, login, origem: ORIGEM });

async function lerCorpo(entrada: IncomingMessage): Promise<string> {
  let tamanho = 0;
  const partes: Buffer[] = [];
  for await (const parte of entrada) {
    const pedaco = parte as Buffer;
    tamanho += pedaco.length;
    if (tamanho > TAMANHO_MAXIMO_DO_CORPO) throw new Error('Corpo grande demais.');
    partes.push(pedaco);
  }
  return Buffer.concat(partes).toString('utf8');
}

createServer((entrada, saida) => {
  const url = new URL(entrada.url ?? '/', `http://localhost:${PORTA.toString()}`);
  const cabecalhos: Record<string, string | undefined> = {};
  for (const [nome, valor] of Object.entries(entrada.headers)) {
    if (typeof valor === 'string') cabecalhos[nome] = valor;
  }
  lerCorpo(entrada)
    .then((corpo) =>
      servidor({
        metodo: entrada.method ?? 'GET',
        caminho: url.pathname,
        consulta: Object.fromEntries(url.searchParams),
        cabecalhos,
        corpo,
      }),
    )
    .then((resposta) => {
      saida
        .writeHead(resposta.statusCode, {
          ...resposta.headers,
          ...(resposta.cookies && { 'set-cookie': resposta.cookies }),
        })
        .end(resposta.body);
    })
    .catch((erro: unknown) => {
      console.error(erro);
      saida.writeHead(500, { 'content-type': 'application/json' }).end('{"erro":"interno"}');
    });
}).listen(PORTA, 'localhost', () => {
  console.log(`Buyer local em http://localhost:${PORTA.toString()} (site liberado: ${ORIGEM})`);
  if (senhaDoAmbiente === '') {
    console.log(`Login local: qualquer e-mail, com a senha ${senha} (só desta execução)`);
  }
  if (!chaveId || !payTo) console.log('Compras desligadas: sem CHAVE_CARTEIRA_ID e SELLER_PAY_TO.');
});
