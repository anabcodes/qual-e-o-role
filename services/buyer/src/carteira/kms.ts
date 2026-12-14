import { GetPublicKeyCommand, SignCommand, type KMSClient } from '@aws-sdk/client-kms';
import {
  bytesToHex,
  hashTypedData,
  hexToBigInt,
  isAddressEqual,
  numberToHex,
  recoverAddress,
  serializeSignature,
  type Address,
  type Hex,
  type TypedDataDefinition,
} from 'viem';
import { publicKeyToAddress } from 'viem/accounts';

/** Ordem da curva secp256k1. Assinaturas com `s` acima da metade são recusadas pela Ethereum. */
const ORDEM = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

/** O que o cliente x402 precisa da carteira: o endereço e a assinatura EIP-712. */
export interface Assinante {
  readonly address: Address;
  signTypedData(dados: {
    domain: Record<string, unknown>;
    types: Record<string, unknown>;
    primaryType: string;
    message: Record<string, unknown>;
  }): Promise<Hex>;
}

/**
 * Carteira que assina no KMS (RNF-01): a chave privada nunca sai de lá. O endereço vem da chave
 * pública; a assinatura EIP-712 é feita sobre o hash, normalizada para `s` baixo, e o `v` é
 * recuperado testando qual das duas paridades devolve o endereço.
 */
export async function carteiraKms(kms: KMSClient, chaveId: string): Promise<Assinante> {
  const { PublicKey } = await kms.send(new GetPublicKeyCommand({ KeyId: chaveId }));
  if (!PublicKey) throw new Error('O KMS não devolveu a chave pública da carteira.');
  const address = publicKeyToAddress(chavePublicaDoSpki(PublicKey));

  return {
    address,
    async signTypedData(dados) {
      const hash = hashTypedData(dados as TypedDataDefinition);
      const { Signature } = await kms.send(
        new SignCommand({
          KeyId: chaveId,
          Message: hexParaBytes(hash),
          MessageType: 'DIGEST',
          SigningAlgorithm: 'ECDSA_SHA_256',
        }),
      );
      if (!Signature) throw new Error('O KMS não devolveu a assinatura.');
      const { r, s } = assinaturaDoDer(Signature);
      const sBaixo = s > ORDEM / 2n ? ORDEM - s : s;
      for (const yParity of [0, 1] as const) {
        const assinatura = serializeSignature({
          r: numberToHex(r, { size: 32 }),
          s: numberToHex(sBaixo, { size: 32 }),
          yParity,
        });
        if (isAddressEqual(await recoverAddress({ hash, signature: assinatura }), address)) {
          return assinatura;
        }
      }
      throw new Error('A assinatura do KMS não corresponde ao endereço da carteira.');
    },
  };
}

/**
 * A chave pública vem no formato SubjectPublicKeyInfo (DER). Na secp256k1 sem compressão, ela
 * termina nos 65 bytes do ponto: 0x04, x e y.
 */
export function chavePublicaDoSpki(spki: Uint8Array): Hex {
  const ponto = spki.slice(-65);
  if (spki.length < 65 || ponto[0] !== 0x04) {
    throw new Error('Chave pública em formato inesperado (esperado secp256k1 sem compressão).');
  }
  return bytesToHex(ponto);
}

/** Lê `r` e `s` de uma assinatura ECDSA em DER: SEQUENCE { INTEGER r, INTEGER s }. */
export function assinaturaDoDer(der: Uint8Array): { r: bigint; s: bigint } {
  let posicao = 0;
  const ler = (): number => {
    const byte = der[posicao++];
    if (byte === undefined) throw new Error('Assinatura DER incompleta.');
    return byte;
  };
  const inteiro = (): bigint => {
    if (ler() !== 0x02) throw new Error('Assinatura DER sem INTEGER.');
    const tamanho = ler();
    if (tamanho === 0 || tamanho > 33 || posicao + tamanho > der.length) {
      throw new Error('Assinatura DER com tamanho inválido.');
    }
    const valor = der.slice(posicao, posicao + tamanho);
    posicao += tamanho;
    return hexToBigInt(bytesToHex(valor));
  };

  if (ler() !== 0x30) throw new Error('Assinatura DER sem SEQUENCE.');
  const tamanho = ler();
  if (tamanho !== der.length - 2) throw new Error('Assinatura DER com tamanho inválido.');
  const r = inteiro();
  const s = inteiro();
  if (posicao !== der.length) throw new Error('Assinatura DER com bytes a mais.');
  return { r, s };
}

function hexParaBytes(hex: Hex): Uint8Array {
  return Uint8Array.from(Buffer.from(hex.slice(2), 'hex'));
}
