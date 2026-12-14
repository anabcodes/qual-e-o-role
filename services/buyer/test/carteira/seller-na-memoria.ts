import type { FacilitatorClient } from '@x402/core/server';
import type { PaymentPayload, PaymentRequirements } from '@x402/core/types';
import { verifyTypedData, type Address, type Hex } from 'viem';
import { vi } from 'vitest';
import { criarSeller } from '../../../seller/src/app.js';
import { CacheEmMemoria } from '../../../seller/src/cache.js';
import { GRAVADO_EM, fetchGravado } from '../../../seller/test/ajuda.js';

/** O seller do P6 rodando na memória, com as fontes gravadas: base dos testes de compra. */
export const PAY_TO = '0x2222222222222222222222222222222222222222';
export const SELLER = 'https://seller.example';
export const TRANSACAO = `0x${'cd'.repeat(32)}`;

/**
 * Facilitador falso que confere de verdade a assinatura EIP-3009 (como o x402.org faria) e
 * "liquida" sem blockchain.
 */
export function facilitadorQueConfere(opcoes: { liquida?: boolean } = {}) {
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
export function sellerNaMemoria(facilitador: FacilitatorClient, fontes = fetchGravado().fetch) {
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
