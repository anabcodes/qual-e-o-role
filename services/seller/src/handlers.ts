import { handle } from '@hono/aws-lambda';
import { cargaOsm, cargaViator, type Resumo } from './carga/rotinas.js';
import { type Ambiente, configurar } from './config.js';
import { criarApp, facilitadorHttp } from './http/app.js';
import { Seller } from './servicos.js';

type Manipulador = ReturnType<typeof handle>;
let manipulador: Promise<Manipulador> | undefined;

async function montar(env: Ambiente): Promise<Manipulador> {
  const cfg = await configurar(env);
  const app = criarApp({
    seller: new Seller(cfg.deps),
    payTo: cfg.payTo,
    facilitador: facilitadorHttp(cfg.facilitadorUrl),
  });
  return handle(app);
}

/** Rotas HTTP do seller (API Gateway): catálogo, dados gratuitos e as três rotas pagas (x402). */
export const api: Manipulador = async (evento, contexto) => {
  manipulador ??= montar(process.env);
  return (await manipulador)(evento, contexto);
};

/** Carga agendada (EventBridge Scheduler): `{ fonte: 'viator' }` 1×/dia, `{ fonte: 'osm' }` 1×/semana. */
export async function carga(
  evento: { fonte?: string },
  env: Ambiente = process.env,
): Promise<Resumo> {
  const cfg = await configurar(env);
  const base = { repo: cfg.deps.repo, ibge: cfg.deps.ibge, agora: cfg.deps.agora };
  let resumo: Resumo;
  if (evento.fonte === 'osm') resumo = await cargaOsm({ ...base, overpass: cfg.overpass });
  else if (evento.fonte === 'viator') {
    if (!cfg.deps.viator) throw new Error('carga viator: chave da Viator não configurada');
    resumo = await cargaViator({ ...base, viator: cfg.deps.viator });
  } else throw new Error(`carga: fonte desconhecida (${String(evento.fonte)})`);
  console.info(JSON.stringify({ carga: evento.fonte, ...resumo }));
  return resumo;
}
