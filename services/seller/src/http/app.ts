import type { FacilitatorClient } from '@x402/core/server';
import { HTTPFacilitatorClient } from '@x402/core/server';
import { ExactEvmScheme } from '@x402/evm/exact/server';
import { paymentMiddleware, x402ResourceServer } from '@x402/hono';
import {
  consultaAgenda,
  consultaBilheteria,
  consultaClima,
  consultaPontos,
  consultaProximas,
  consultaTrajeto,
  ROTAS_PAGAS,
} from '@roteiro/shared';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import type { z } from 'zod';
import { ErroIntegracao } from '../integracoes/http.js';
import { ErroDeEntrada, type Seller } from '../servicos.js';

/** Base Sepolia, a rede de teste do desafio (RNF05). */
export const REDE = 'eip155:84532' as const;
export const FACILITADOR_PADRAO = 'https://x402.org/facilitator';

export interface OpcoesApp {
  seller: Seller;
  /** Endereço que recebe os USDC de teste do seller. */
  payTo: string;
  facilitador: FacilitatorClient;
  /** Consulta o facilitador na subida (padrão). Os testes desligam para não sair da máquina. */
  sincronizarNaSubida?: boolean;
}

export const facilitadorHttp = (url: string): FacilitatorClient =>
  new HTTPFacilitatorClient({ url });

type RouteConfig = Extract<Parameters<typeof paymentMiddleware>[0], { accepts: unknown }>;

const DESCRICOES: Record<string, string> = {
  agenda: 'Sessões e preço "a partir de" por data de uma atração da Viator (RF01).',
  bilheteria: 'Sessões com vaga e preço total do grupo numa data, com link de compra (RF02).',
  mobilidade: 'Tempo de trajeto entre dois pontos por carro, a pé ou bicicleta (RF03).',
};

interface Variaveis {
  Variables: { consulta: unknown };
}

/** Valida a query antes de cobrar: entrada inválida responde 400 sem pedir pagamento. */
function validar(esquema: z.ZodType): MiddlewareHandler<Variaveis> {
  return async (c, next) => {
    const r = esquema.safeParse(c.req.query());
    if (!r.success) {
      return c.json(
        {
          erro: 'entrada_invalida',
          detalhes: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
        },
        400,
      );
    }
    c.set('consulta', r.data);
    await next();
    return undefined;
  };
}

// O tipo da consulta é o do esquema validado na mesma rota.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
const consulta = <T>(c: Context<Variaveis>): T => c.get('consulta') as T;

export function criarApp({
  seller,
  payTo,
  facilitador,
  sincronizarNaSubida = true,
}: OpcoesApp): Hono<Variaveis> {
  // O endereço zero é o placeholder do synth (infra): nunca recebe pagamento de verdade.
  if (!/^0x[0-9a-fA-F]{40}$/.test(payTo) || /^0x0{40}$/.test(payTo)) {
    throw new Error('SELLER_PAY_TO inválido: informe o endereço (0x...) que recebe os pagamentos.');
  }
  const app = new Hono<Variaveis>();

  app.onError((erro, c) => {
    if (erro instanceof ErroDeEntrada) return c.json({ erro: erro.message }, erro.status);
    if (erro instanceof ErroIntegracao) {
      console.error(erro.message);
      return c.json({ erro: `Falha ao consultar ${erro.fonte}. Tente de novo.` }, 502);
    }
    console.error(erro);
    return c.json({ erro: 'Erro interno.' }, 500);
  });

  // Validação primeiro, pagamento depois: só se cobra uma pergunta bem formada.
  app.use('/agenda/cotacoes', validar(consultaAgenda));
  app.use('/bilheteria/cotacoes', validar(consultaBilheteria));
  app.use('/mobilidade/tempo-de-trajeto', validar(consultaTrajeto));

  const servidor = new x402ResourceServer(facilitador).register(REDE, new ExactEvmScheme());
  const rotas: Record<string, RouteConfig> = Object.fromEntries(
    ROTAS_PAGAS.map((r) => [
      `${r.metodo} ${r.caminho}`,
      {
        accepts: { scheme: 'exact', price: `$${r.precoUsdc}`, network: REDE, payTo },
        description: DESCRICOES[r.id] ?? r.caminho,
        mimeType: 'application/json',
      },
    ]),
  );
  app.use(paymentMiddleware(rotas, servidor, undefined, undefined, sincronizarNaSubida));

  app.get('/agenda/cotacoes', async (c) => c.json(await seller.agenda(consulta(c))));
  app.get('/bilheteria/cotacoes', async (c) => c.json(await seller.bilheteria(consulta(c))));
  app.get('/mobilidade/tempo-de-trajeto', async (c) => c.json(await seller.trajeto(consulta(c))));

  app.get('/ofertas', async (c) => c.json(await seller.ofertas()));
  app.get('/clima', validar(consultaClima), async (c) => c.json(await seller.clima(consulta(c))));
  app.get('/pontos', validar(consultaPontos), async (c) =>
    c.json(await seller.pontos(consulta<{ cidade: string }>(c).cidade)),
  );
  app.get('/cidades/proximas', validar(consultaProximas), async (c) => {
    const { lat, lon } = consulta<{ lat: number; lon: number }>(c);
    return c.json(await seller.proximas(lat, lon));
  });

  return app;
}
