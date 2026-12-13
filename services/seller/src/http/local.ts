// Servidor local do seller, sem AWS: `npm run dev -w services/seller`.
import { serve } from '@hono/node-server';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { configurar } from '../config.js';
import { Seller } from '../servicos.js';
import { criarApp, facilitadorHttp } from './app.js';

const raiz = fileURLToPath(new URL('../../../../', import.meta.url));
if (existsSync(`${raiz}.env`)) process.loadEnvFile(`${raiz}.env`);

export const ARQUIVO_LOCAL = fileURLToPath(new URL('../../.dados-locais.json', import.meta.url));

const cfg = await configurar(process.env, { arquivoLocal: ARQUIVO_LOCAL });
const app = criarApp({
  seller: new Seller(cfg.deps),
  payTo: cfg.payTo,
  facilitador: facilitadorHttp(cfg.facilitadorUrl),
});
const porta = Number(process.env.PORTA ?? 8787);
serve({ fetch: app.fetch, port: porta });
console.info(
  `seller em http://localhost:${String(porta)} (Viator: ${cfg.deps.viator ? 'sim' : 'sem chave'}, TomTom: ${cfg.deps.tomtom ? 'sim' : 'sem chave'})`,
);
