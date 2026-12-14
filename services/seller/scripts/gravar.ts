/**
 * Grava respostas reais das fontes para os testes (P6): roda a Ficha, o Guia e o Clima e céu de
 * verdade e guarda cada resposta HTTP em `test/fixtures/fontes.json`. O User-Agent (com o contato)
 * é enviado, mas nunca gravado.
 *
 *   CONTATO_USER_AGENT=... npm run gravar -w services/seller
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CacheEmMemoria } from '../src/cache.js';
import { nomeDoUserAgent } from '../src/config.js';
import { ClienteHttp } from '../src/http.js';
import { clima, ficha, guia } from '../src/produtos.js';

/** Só estes cabeçalhos importam para o cache; o resto não é gravado. */
const CABECALHOS = ['content-type', 'expires', 'last-modified'];

export interface Gravacao {
  status: number;
  cabecalhos: Record<string, string>;
  corpo: string;
}

export interface ArquivoDeGravacoes {
  gravadoEm: string;
  respostas: Record<string, Gravacao>;
}

/** Os cenários dos testes, em Campo Grande, com a posição de cada lugar no arquivo da cidade. */
export const CENARIOS = {
  parque: { nome: 'Parque das Nações Indígenas', posicao: { lat: -20.469543, lon: -54.546249 } },
  semArtigo: { nome: 'Horto Florestal', posicao: { lat: -20.469648, lon: -54.622868 } },
  semItem: { nome: 'Kiwi Burger', posicao: { lat: -20.455978, lon: -54.567707 } },
  clima: { lat: -20.4695, lon: -54.5462 },
} as const;

async function main(): Promise<void> {
  const contato = process.env.CONTATO_USER_AGENT?.trim();
  if (!contato) throw new Error('Defina CONTATO_USER_AGENT (e-mail ou site) para gravar.');

  const respostas: Record<string, Gravacao> = {};
  const gravador: typeof fetch = async (entrada, init) => {
    const resposta = await fetch(entrada, init);
    const corpo = await resposta.text();
    const cabecalhos: Record<string, string> = {};
    for (const nome of CABECALHOS) {
      const valor = resposta.headers.get(nome);
      if (valor) cabecalhos[nome] = valor;
    }
    const url =
      typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    respostas[url] = { status: resposta.status, cabecalhos, corpo };
    return new Response(corpo, { status: resposta.status, headers: resposta.headers });
  };

  const agora = new Date();
  const http = new ClienteHttp({
    userAgent: nomeDoUserAgent(contato),
    cache: new CacheEmMemoria(),
    fetch: gravador,
  });
  const resultados = {
    fichaDoParque: await ficha(http, CENARIOS.parque, agora),
    guiaDoParque: await guia(http, CENARIOS.parque, agora),
    guiaSemArtigo: await guia(http, CENARIOS.semArtigo, agora),
    fichaSemItem: await ficha(http, CENARIOS.semItem, agora),
    clima: await clima(http, CENARIOS.clima, agora),
  };
  for (const [nome, entrega] of Object.entries(resultados)) {
    console.log(nome, entrega.status, JSON.stringify(entrega.corpo).slice(0, 160));
  }

  const arquivo: ArquivoDeGravacoes = { gravadoEm: agora.toISOString(), respostas };
  const destino = fileURLToPath(new URL('../test/fixtures/fontes.json', import.meta.url));
  // CodeQL js/http-to-file-access (alerta 6) dispensado como falso positivo: gravar respostas da
  // rede é o objetivo deste script. Ele roda só à mão, as fontes são fixas, o caminho é fixo no
  // código (a rede decide só o conteúdo) e o arquivo passa por revisão no PR.
  writeFileSync(destino, `${JSON.stringify(arquivo, null, 1)}\n`);
  console.log(`${Object.keys(respostas).length.toString()} respostas gravadas em ${destino}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
