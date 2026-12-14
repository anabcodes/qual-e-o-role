/**
 * Servidor local do seller, para testar com `curl` sem a AWS (P6). O cache fica na memória e o
 * facilitador é o da configuração (padrão: x402.org, só testnet).
 *
 *   SELLER_PAY_TO=0x... CONTATO_USER_AGENT=... npm run local -w services/seller
 *   curl -i "http://localhost:4021/clima-e-ceu?lat=-20.4537&lon=-54.5736"   # 402 com a oferta
 */
import { createServer } from 'node:http';
import { criarSeller } from '../src/app.js';
import { lerConfig } from '../src/config.js';
import type { Requisicao } from '../src/requisicao.js';

const PORTA = Number(process.env.PORTA ?? '4021');
// Local, o cache fica sempre na memória: nada fala com o DynamoDB da conta.
const seller = criarSeller(lerConfig({ ...process.env, TABELA_CACHE: undefined }));

createServer((entrada, saida) => {
  const url = new URL(entrada.url ?? '/', `http://localhost:${PORTA.toString()}`);
  const cabecalhos: Record<string, string> = {};
  for (const [nome, valor] of Object.entries(entrada.headers)) {
    if (typeof valor === 'string') cabecalhos[nome] = valor;
  }
  const requisicao: Requisicao = {
    metodo: entrada.method ?? 'GET',
    caminho: url.pathname,
    url: url.toString(),
    query: Object.fromEntries(url.searchParams),
    cabecalhos,
  };
  seller(requisicao)
    .then((resposta) => {
      saida.writeHead(resposta.status, resposta.cabecalhos).end(resposta.corpo);
    })
    .catch((erro: unknown) => {
      console.error(erro);
      saida.writeHead(500, { 'content-type': 'application/json' }).end('{"erro":"interno"}');
    });
}).listen(PORTA, () => {
  console.log(`Seller local em http://localhost:${PORTA.toString()} (GET /catalogo)`);
});
