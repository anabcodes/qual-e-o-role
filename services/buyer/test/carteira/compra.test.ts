import type { FacilitatorClient } from '@x402/core/server';
import type { PaymentPayload, PaymentRequirements } from '@x402/core/types';
import { verifyTypedData, type Address, type Hex } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import { criarSeller } from '../../../seller/src/app.js';
import { CacheEmMemoria } from '../../../seller/src/cache.js';
import { CENARIOS, GRAVADO_EM, fetchGravado } from '../../../seller/test/ajuda.js';
import { comprar, type DependenciasDaCompra } from '../../src/carteira/compra.js';
import { carteiraKms } from '../../src/carteira/kms.js';
import { OrcamentoEmMemoria } from '../../src/carteira/orcamento.js';
import { kmsFalso } from './kms-falso.js';

const PAY_TO = '0x2222222222222222222222222222222222222222';
const SELLER = 'https://seller.example';
const TAREFA = 'tarefa-0001';
const TRANSACAO = `0x${'cd'.repeat(32)}`;

const FICHA = `${SELLER}/lugar/ficha?${new URLSearchParams({
  nome: CENARIOS.parque.nome,
  lat: CENARIOS.parque.posicao.lat.toString(),
  lon: CENARIOS.parque.posicao.lon.toString(),
}).toString()}`;
const GUIA = FICHA.replace('/lugar/ficha', '/lugar/guia');
const CLIMA = `${SELLER}/clima-e-ceu?lat=-20.4695&lon=-54.5462`;
const GUIA_SEM_ARTIGO = `${SELLER}/lugar/guia?${new URLSearchParams({
  nome: CENARIOS.semArtigo.nome,
  lat: CENARIOS.semArtigo.posicao.lat.toString(),
  lon: CENARIOS.semArtigo.posicao.lon.toString(),
}).toString()}`;

/**
 * Facilitador falso que confere de verdade a assinatura EIP-3009 (como o x402.org faria) e
 * "liquida" sem blockchain.
 */
function facilitadorQueConfere(opcoes: { liquida?: boolean } = {}) {
  const liquidadas: PaymentPayload[] = [];
  const conferir = async (pagamento: PaymentPayload, exigido: PaymentRequirements) => {
    const { signature, authorization } = pagamento.payload as {
      signature: Hex;
      authorization: Record<string, string>;
    };
    const valida = await verifyTypedData({
      address: authorization.from as Address,
      domain: {
        name: 'USDC',
        version: '2',
        chainId: 84532,
        verifyingContract: exigido.asset as Address,
      },
      types: {
        TransferWithAuthorization: [
          { name: 'from', type: 'address' },
          { name: 'to', type: 'address' },
          { name: 'value', type: 'uint256' },
          { name: 'validAfter', type: 'uint256' },
          { name: 'validBefore', type: 'uint256' },
          { name: 'nonce', type: 'bytes32' },
        ],
      },
      primaryType: 'TransferWithAuthorization',
      message: {
        from: authorization.from as Address,
        to: authorization.to as Address,
        value: BigInt(authorization.value ?? '0'),
        validAfter: BigInt(authorization.validAfter ?? '0'),
        validBefore: BigInt(authorization.validBefore ?? '0'),
        nonce: authorization.nonce as Hex,
      },
      signature,
    });
    return (
      valida &&
      authorization.to?.toLowerCase() === exigido.payTo.toLowerCase() &&
      authorization.value === exigido.amount
    );
  };
  const facilitador = {
    getSupported: () =>
      Promise.resolve({
        kinds: [{ x402Version: 2, scheme: 'exact', network: 'eip155:84532' as const }],
        extensions: [],
        signers: {},
      }),
    verify: vi.fn(async (pagamento: PaymentPayload, exigido: PaymentRequirements) => ({
      isValid: await conferir(pagamento, exigido),
      payer: (pagamento.payload as { authorization: { from: string } }).authorization.from,
    })),
    settle: vi.fn((pagamento: PaymentPayload) => {
      if (opcoes.liquida === false) {
        return Promise.resolve({
          success: false,
          errorReason: 'transaction_failed',
          transaction: '',
          network: 'eip155:84532' as const,
        });
      }
      liquidadas.push(pagamento);
      return Promise.resolve({
        success: true,
        transaction: TRANSACAO,
        network: 'eip155:84532' as const,
      });
    }),
  } satisfies FacilitatorClient;
  return { facilitador, liquidadas };
}

/** Liga o `fetch` do buyer ao seller do P6, rodando na memória com as fontes gravadas. */
function sellerNaMemoria(facilitador: FacilitatorClient, fontes = fetchGravado().fetch) {
  const seller = criarSeller(
    { payTo: PAY_TO, facilitadorUrl: 'https://f.example', contato: 'teste' },
    { facilitador, fetch: fontes, cache: new CacheEmMemoria(), agora: () => GRAVADO_EM },
  );
  const pedidos: string[] = [];
  const buscar: typeof fetch = async (entrada, init) => {
    const url = new URL(entrada instanceof Request ? entrada.url : entrada.toString());
    pedidos.push(url.pathname);
    const cabecalhos = Object.fromEntries(
      Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [
        k.toLowerCase(),
        v,
      ]),
    );
    const resposta = await seller({
      metodo: 'GET',
      caminho: url.pathname,
      url: url.href,
      query: Object.fromEntries(url.searchParams),
      cabecalhos,
    });
    return new Response(resposta.corpo, { status: resposta.status, headers: resposta.cabecalhos });
  };
  return { buscar, pedidos };
}

async function montar(
  opcoes: { teto?: number; liquida?: boolean; fontes?: typeof fetch; buscar?: typeof fetch } = {},
) {
  const orcamento = new OrcamentoEmMemoria();
  if (opcoes.teto !== undefined) await orcamento.definirTeto(opcoes.teto);
  await orcamento.abrir(TAREFA);
  const falso = kmsFalso();
  const { facilitador, liquidadas } = facilitadorQueConfere(
    opcoes.liquida === undefined ? {} : { liquida: opcoes.liquida },
  );
  const { buscar, pedidos } = sellerNaMemoria(facilitador, opcoes.fontes);
  const dependencias: DependenciasDaCompra = {
    orcamento,
    carteira: () => carteiraKms(falso.kms, 'chave-teste'),
    regras: { sellers: [SELLER], payTo: PAY_TO },
    fetch: opcoes.buscar ?? buscar,
    agora: () => GRAVADO_EM,
  };
  return { orcamento, dependencias, facilitador, liquidadas, pedidos, falso };
}

describe('compra autorizada (P7)', () => {
  it('compra a Ficha: assina no KMS, o seller liquida e o gasto é confirmado', async () => {
    const { orcamento, dependencias, liquidadas, falso } = await montar();
    const resultado = await comprar({ tarefaId: TAREFA, url: FICHA }, dependencias);

    expect(resultado).toMatchObject({
      estado: 'comprado',
      valor: '0.01',
      transacao: TRANSACAO,
      dados: { encontrado: true, dados: { wikidata: 'Q10345475' } },
      saldo: { teto: 50_000, gasto: 10_000, reservado: 0, disponivel: 40_000 },
    });
    expect(liquidadas).toHaveLength(1);
    const { authorization } = liquidadas[0]?.payload as { authorization: Record<string, string> };
    expect(authorization.from).toBe(falso.endereco);
    expect(authorization.to?.toLowerCase()).toBe(PAY_TO);
    expect(authorization.value).toBe('10000');

    const extrato = await orcamento.extrato(TAREFA);
    expect(extrato?.compras).toEqual([
      expect.objectContaining({ valor: 10_000, estado: 'confirmada', transacao: TRANSACAO }),
    ]);
  });

  it('sem informação na fonte, o seller não liquida e a reserva é liberada (RF-23)', async () => {
    const { orcamento, dependencias, liquidadas } = await montar();
    const resultado = await comprar({ tarefaId: TAREFA, url: GUIA_SEM_ARTIGO }, dependencias);

    expect(resultado).toMatchObject({
      estado: 'sem_informacao',
      saldo: { gasto: 0, reservado: 0, disponivel: 50_000 },
    });
    expect(liquidadas).toHaveLength(0);
    expect((await orcamento.extrato(TAREFA))?.compras[0]).toMatchObject({
      estado: 'liberada',
      motivo: 'sem informação na fonte',
    });
  });

  it('se a liquidação falhar, nada é gasto e a reserva é liberada', async () => {
    const { dependencias } = await montar({ liquida: false });
    const resultado = await comprar({ tarefaId: TAREFA, url: FICHA }, dependencias);
    expect(resultado).toMatchObject({
      estado: 'falhou',
      saldo: { gasto: 0, reservado: 0, disponivel: 50_000 },
    });
  });
});

describe('compra bloqueada pelo teto (P7, RF-31, RF-32)', () => {
  it('com teto 0,03: o Guia passa e o Clima (0,02) é bloqueado antes de assinar', async () => {
    const { orcamento, dependencias, liquidadas, falso } = await montar({ teto: 30_000 });

    const guia = await comprar({ tarefaId: TAREFA, url: GUIA }, dependencias);
    expect(guia).toMatchObject({ estado: 'comprado', valor: '0.03' });
    expect(falso.assinaturas()).toBe(1);

    const clima = await comprar({ tarefaId: TAREFA, url: CLIMA }, dependencias);
    expect(clima).toEqual({
      estado: 'bloqueado',
      motivo: 'Teto insuficiente: a compra custa 0.02 USDC e o saldo da tarefa é 0 USDC.',
      saldo: { teto: 30_000, disponivel: 0, reservado: 0, gasto: 30_000 },
    });
    expect(falso.assinaturas()).toBe(1);
    expect(liquidadas).toHaveLength(1);
    expect((await orcamento.extrato(TAREFA))?.bloqueios).toEqual([
      expect.objectContaining({ url: CLIMA, valor: 20_000 }),
    ]);
  });

  it('com teto zero, as compras ficam desligadas e nada é pedido ao seller', async () => {
    const { dependencias, pedidos, falso } = await montar({ teto: 0 });
    const resultado = await comprar({ tarefaId: TAREFA, url: FICHA }, dependencias);
    expect(resultado).toMatchObject({
      estado: 'bloqueado',
      motivo: 'Compras desligadas: o teto desta tarefa é zero.',
    });
    expect(pedidos).toHaveLength(0);
    expect(falso.assinaturas()).toBe(0);
  });

  it('o teto vale por tarefa: uma tarefa nova começa com o teto inteiro', async () => {
    const { orcamento, dependencias } = await montar({ teto: 10_000 });
    await comprar({ tarefaId: TAREFA, url: FICHA }, dependencias);
    expect((await comprar({ tarefaId: TAREFA, url: FICHA }, dependencias)).estado).toBe(
      'bloqueado',
    );
    await orcamento.abrir('tarefa-0002');
    expect((await comprar({ tarefaId: 'tarefa-0002', url: FICHA }, dependencias)).estado).toBe(
      'comprado',
    );
  });
});

describe('regras antes de assinar (RF-31)', () => {
  it('seller fora da lista, rota que não é paga e tarefa sem orçamento são bloqueados', async () => {
    const { dependencias, pedidos, falso } = await montar();
    expect(
      await comprar({ tarefaId: TAREFA, url: 'https://outro.example/lugar/ficha' }, dependencias),
    ).toMatchObject({ estado: 'bloqueado', motivo: 'Seller não permitido.' });
    expect(
      await comprar({ tarefaId: TAREFA, url: `${SELLER}/catalogo` }, dependencias),
    ).toMatchObject({ estado: 'bloqueado' });
    expect(await comprar({ tarefaId: 'outra-tarefa', url: FICHA }, dependencias)).toEqual({
      estado: 'bloqueado',
      motivo: 'Tarefa sem orçamento aberto.',
    });
    expect(await comprar({ tarefaId: '../x', url: FICHA }, dependencias)).toEqual({
      estado: 'bloqueado',
      motivo: 'Tarefa inválida.',
    });
    expect(pedidos).toHaveLength(0);
    expect(falso.assinaturas()).toBe(0);
  });

  it('uma oferta com outro destinatário é bloqueada sem reservar nem assinar', async () => {
    const { dependencias, orcamento, falso } = await montar();
    const resultado = await comprar(
      { tarefaId: TAREFA, url: FICHA },
      { ...dependencias, regras: { sellers: [SELLER], payTo: `0x${'9'.repeat(40)}` } },
    );
    expect(resultado).toMatchObject({
      estado: 'bloqueado',
      motivo: 'Destinatário do pagamento não é o seller permitido.',
      saldo: { disponivel: 50_000, reservado: 0 },
    });
    expect(falso.assinaturas()).toBe(0);
    expect((await orcamento.extrato(TAREFA))?.compras).toEqual([]);
  });
});

describe('falhas do seller', () => {
  const resposta = (status: number, corpo = '{}', cabecalhos: Record<string, string> = {}) =>
    Promise.resolve(new Response(corpo, { status, headers: cabecalhos }));

  it('sem 402 ou com 402 malformado, não reserva nada', async () => {
    for (const buscar of [
      () => resposta(200),
      () => resposta(400, '{"erro":"x"}'),
      () => resposta(402, '{}', { 'payment-required': 'não é base64' }),
      () => Promise.reject(new Error('sem rede')),
    ] as (typeof fetch)[]) {
      const { dependencias, orcamento } = await montar({ buscar });
      const resultado = await comprar({ tarefaId: TAREFA, url: FICHA }, dependencias);
      expect(resultado.estado).toBe('falhou');
      expect((await orcamento.saldo(TAREFA))?.reservado).toBe(0);
    }
  });

  it('se a fonte do seller falhar depois do pagamento, nada é cobrado', async () => {
    const semRede: typeof fetch = () => Promise.reject(new Error('fora do ar'));
    const { dependencias, liquidadas } = await montar({ fontes: semRede });
    const resultado = await comprar({ tarefaId: TAREFA, url: CLIMA }, dependencias);
    expect(resultado).toMatchObject({ estado: 'falhou', saldo: { reservado: 0, gasto: 0 } });
    expect(liquidadas).toHaveLength(0);
  });

  it('sem resposta depois de pagar, a reserva fica pendente (nunca passa do teto)', async () => {
    const { buscar } = sellerNaMemoria(facilitadorQueConfere().facilitador);
    let chamadas = 0;
    const cai: typeof fetch = (entrada, init) =>
      ++chamadas === 1 ? buscar(entrada, init) : Promise.reject(new Error('caiu'));
    const { dependencias } = await montar({ buscar: cai });
    const resultado = await comprar({ tarefaId: TAREFA, url: FICHA }, dependencias);
    expect(resultado).toMatchObject({
      estado: 'falhou',
      saldo: { reservado: 10_000, disponivel: 40_000 },
    });
  });

  it('entrega sem recibo também fica pendente', async () => {
    const { buscar } = sellerNaMemoria(facilitadorQueConfere().facilitador);
    let chamadas = 0;
    const semRecibo: typeof fetch = async (entrada, init) =>
      ++chamadas === 1 ? buscar(entrada, init) : new Response('{"ok":true}', { status: 200 });
    const { dependencias } = await montar({ buscar: semRecibo });
    const resultado = await comprar({ tarefaId: TAREFA, url: FICHA }, dependencias);
    expect(resultado).toMatchObject({ estado: 'falhou', saldo: { reservado: 10_000 } });
  });

  it('se o KMS falhar, a reserva é liberada', async () => {
    const { dependencias } = await montar();
    const resultado = await comprar(
      { tarefaId: TAREFA, url: FICHA },
      { ...dependencias, carteira: () => Promise.reject(new Error('kms fora')) },
    );
    expect(resultado).toMatchObject({
      estado: 'falhou',
      motivo: 'Não foi possível assinar o pagamento.',
      saldo: { reservado: 0, disponivel: 50_000 },
    });
  });
});
