// Carga local, com as APIs reais e o banco num arquivo: `npm run carga:local -w services/seller -- osm`.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { configurar } from '../config.js';
import { cargaOsm, cargaViator } from './rotinas.js';

const raiz = fileURLToPath(new URL('../../../../', import.meta.url));
if (existsSync(`${raiz}.env`)) process.loadEnvFile(`${raiz}.env`);
const arquivo = fileURLToPath(new URL('../../.dados-locais.json', import.meta.url));

const fonte = process.argv[2];
const cfg = await configurar(
  { ...process.env, TABELA_CATALOGO: undefined },
  { arquivoLocal: arquivo },
);
const base = { repo: cfg.deps.repo, ibge: cfg.deps.ibge, agora: cfg.deps.agora, log: console.warn };
const limite = Number(process.argv[3] ?? Infinity);
if (fonte === 'osm') {
  // Opcional: só as N primeiras cidades, para testar sem pesar no Overpass.
  const repo = cfg.deps.repo;
  const listar = repo.listarCidades.bind(repo);
  repo.listarCidades = async () => (await listar()).slice(0, limite);
  console.info(await cargaOsm({ ...base, overpass: cfg.overpass }));
} else if (fonte === 'viator') {
  if (!cfg.deps.viator) throw new Error('Preencha VIATOR_API_KEY no .env');
  console.info(await cargaViator({ ...base, viator: cfg.deps.viator }));
} else {
  console.error('uso: carga:local -- osm [quantidade de cidades] | viator');
  process.exitCode = 1;
}
