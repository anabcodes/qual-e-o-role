import { GetPublicKeyCommand, KMSClient, SignCommand } from '@aws-sdk/client-kms';
import { mockClient } from 'aws-sdk-client-mock';
import { hexToBigInt, recoverTypedDataAddress, type Hex } from 'viem';
import { describe, expect, it } from 'vitest';
import { assinaturaDoDer, carteiraKms, chavePublicaDoSpki } from '../../src/carteira/kms.js';
import { assinaturaDer, kmsFalso } from './kms-falso.js';

const ORDEM = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

/** O que o x402 assina: a autorização EIP-3009 do USDC na Base Sepolia. */
const AUTORIZACAO = {
  domain: {
    name: 'USDC',
    version: '2',
    chainId: 84532,
    verifyingContract: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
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
    from: '0x1111111111111111111111111111111111111111',
    to: '0x2222222222222222222222222222222222222222',
    value: 10000n,
    validAfter: 0n,
    validBefore: 9999999999n,
    nonce: `0x${'ab'.repeat(32)}`,
  },
} as const;

describe('carteira no KMS (RNF-01)', () => {
  it('o endereço vem da chave pública e a assinatura EIP-712 recupera esse endereço', async () => {
    const { kms, endereco, assinaturas } = kmsFalso();
    const carteira = await carteiraKms(kms, 'chave-teste');
    expect(carteira.address).toBe(endereco);

    const assinatura = await carteira.signTypedData(AUTORIZACAO);
    expect(await recoverTypedDataAddress({ ...AUTORIZACAO, signature: assinatura })).toBe(endereco);
    expect(assinaturas()).toBe(1);
  });

  it('normaliza o s alto do KMS para o s baixo exigido pela Ethereum', async () => {
    const { kms, endereco } = kmsFalso({ sAlto: true });
    const carteira = await carteiraKms(kms, 'chave-teste');
    const assinatura = await carteira.signTypedData(AUTORIZACAO);

    const s = hexToBigInt(`0x${assinatura.slice(66, 130)}`);
    expect(s <= ORDEM / 2n).toBe(true);
    expect(await recoverTypedDataAddress({ ...AUTORIZACAO, signature: assinatura })).toBe(endereco);
  });

  it('recusa uma assinatura que não é da chave da carteira', async () => {
    const { kms } = kmsFalso({ outraChave: true });
    const carteira = await carteiraKms(kms, 'chave-teste');
    await expect(carteira.signTypedData(AUTORIZACAO)).rejects.toThrow(/não corresponde/);
  });

  it('falha quando o KMS não devolve a chave pública ou a assinatura', async () => {
    const kms = new KMSClient({ region: 'us-east-1' });
    const simulado = mockClient(kms);
    simulado.on(GetPublicKeyCommand).resolvesOnce({});
    await expect(carteiraKms(kms, 'c')).rejects.toThrow(/chave pública/);

    const { kms: comChave } = kmsFalso();
    const carteira = await carteiraKms(comChave, 'c');
    mockClient(comChave).on(SignCommand).resolves({});
    await expect(carteira.signTypedData(AUTORIZACAO)).rejects.toThrow(/assinatura/);
  });
});

describe('formatos do KMS', () => {
  it('lê r e s de uma assinatura DER, com e sem o zero de sinal', () => {
    expect(assinaturaDoDer(assinaturaDer(5n, ORDEM - 1n))).toEqual({ r: 5n, s: ORDEM - 1n });
  });

  it.each([
    ['sem SEQUENCE', '0x0206020101020101'],
    ['tamanho errado', '0x3007020101020101'],
    ['sem INTEGER', '0x3006030101020101'],
    ['INTEGER vazio', '0x30050200020101'],
    ['bytes a mais', '0x300702010102010100'],
    ['incompleta', '0x3004020101'],
  ])('recusa DER %s', (_nome, hex) => {
    expect(() => assinaturaDoDer(Buffer.from((hex as Hex).slice(2), 'hex'))).toThrow();
  });

  it('recusa chave pública que não é secp256k1 sem compressão', () => {
    expect(() => chavePublicaDoSpki(new Uint8Array(10))).toThrow(/formato inesperado/);
    expect(() => chavePublicaDoSpki(new Uint8Array(91))).toThrow(/formato inesperado/);
  });
});
