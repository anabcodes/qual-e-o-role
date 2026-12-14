/**
 * Gera o arquivo de uma cidade a partir do tema `places` do Overture Maps (P5, RF-17).
 *
 * Lê o bucket público do Overture sem credencial nenhuma: não fala com a conta AWS de ninguém
 * (regra 2.4). Uso:
 *
 *   npm run gerar-cidade -w services/buyer -- campo-grande-ms
 *   npm run gerar-cidade -w services/buyer -- campo-grande-ms --recorte=-20.4530,-54.5720,1.5
 *
 * Com `--recorte=lat,lon,km`, grava também um recorte pequeno e real em test/fixtures, para os
 * testes automatizados.
 */
import { writeFileSync } from 'node:fs';
import { DuckDBInstance } from '@duckdb/node-api';
import { gravarCidade, nomeDoArquivo } from '../src/lugares/arquivo.js';
import {
  CIDADES,
  distanciaKm,
  type LinhaOverture,
  montarCidade,
  VERSAO_OVERTURE,
} from '../src/lugares/cidade.js';
import { TIPOS } from '../src/lugares/tipos.js';

const [cidadeId, ...opcoes] = process.argv.slice(2);
const definicao = CIDADES.find((c) => c.id === cidadeId);
if (!definicao) {
  throw new Error(`Cidade desconhecida. Opções: ${CIDADES.map((c) => c.id).join(', ')}`);
}

const instancia = await DuckDBInstance.create(':memory:');
const conexao = await instancia.connect();
// Bucket público: sem segredo e sem cadeia de credenciais, só a região.
await conexao.run(
  "INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2'; SET http_timeout=120000; SET http_retries=5;",
);

// Os valores vão no texto da consulta, e não como parâmetros: com parâmetros, o DuckDB não usa
// as estatísticas do Parquet para pular as partes fora da cidade e lê o mundo inteiro. Todos
// vêm das constantes do código (bbox da cidade e tabela de tipos), nunca de quem usa o app.
const categorias = TIPOS.flatMap((t) => t.overture)
  .map((c) => `'${c.replaceAll("'", "''")}'`)
  .join(', ');
const { oeste, sul, leste, norte } = definicao.bbox;
const url = `s3://overturemaps-us-west-2/release/${VERSAO_OVERTURE}/theme=places/type=place/*`;
const leitor = await conexao.runAndReadAll(
  `SELECT id, names.primary AS nome, taxonomy.primary AS categoria, confidence AS confianca,
          bbox.ymin AS lat, bbox.xmin AS lon, addresses[1].freeform AS endereco,
          list_transform(sources, lambda s: {'dataset': s.dataset, 'license': s.license}) AS fontes
     FROM read_parquet('${url}', hive_partitioning = false)
    WHERE bbox.xmin BETWEEN ${String(oeste)} AND ${String(leste)}
      AND bbox.ymin BETWEEN ${String(sul)} AND ${String(norte)}
      AND taxonomy.primary IN (${categorias})`,
);
const linhas = leitor.getRowObjectsJson() as unknown as LinhaOverture[];

const cidade = montarCidade(definicao, linhas, new Date());
const destino = new URL(`../dados/cidades/${nomeDoArquivo(definicao.id)}`, import.meta.url);
writeFileSync(destino, gravarCidade(cidade));
console.log(`${definicao.nome}: ${String(cidade.lugares.length)} lugares em ${destino.pathname}`);

const recorte = opcoes.find((o) => o.startsWith('--recorte='));
if (recorte) {
  const [lat, lon, km] = recorte.slice('--recorte='.length).split(',').map(Number);
  if (lat === undefined || lon === undefined || km === undefined) {
    throw new Error('Use --recorte=lat,lon,km');
  }
  const pequena = {
    ...cidade,
    lugares: cidade.lugares.filter((l) => distanciaKm({ lat, lon }, l) <= km),
  };
  const arquivo = new URL(
    `../test/fixtures/${nomeDoArquivo(`${definicao.id}-recorte`)}`,
    import.meta.url,
  );
  writeFileSync(arquivo, gravarCidade(pequena));
  console.log(`Recorte: ${String(pequena.lugares.length)} lugares em ${arquivo.pathname}`);
}
