import { GetPublicKeyCommand, KMSClient, SignCommand } from '@aws-sdk/client-kms';
import { mockClient } from 'aws-sdk-client-mock';
import { bytesToHex, hexToBytes, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount, sign } from 'viem/accounts';

/** Prefixo DER do SubjectPublicKeyInfo de uma chave secp256k1 sem compressão. */
const PREFIXO_SPKI = '3056301006072a8648ce3d020106052b8104000a034200';
const ORDEM = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

function inteiroDer(valor: bigint): string {
  let hex = valor.toString(16);
  if (hex.length % 2) hex = `0${hex}`;
  if (parseInt(hex.slice(0, 2), 16) >= 0x80) hex = `00${hex}`;
  return `02${(hex.length / 2).toString(16).padStart(2, '0')}${hex}`;
}

export function assinaturaDer(r: bigint, s: bigint): Uint8Array {
  const corpo = inteiroDer(r) + inteiroDer(s);
  return hexToBytes(`0x30${(corpo.length / 2).toString(16).padStart(2, '0')}${corpo}`);
}

export interface KmsFalso {
  kms: KMSClient;
  endereco: Hex;
  /** Quantas assinaturas o KMS fez. */
  assinaturas: () => number;
}

/**
 * Um KMS simulado com uma chave descartável, gerada na memória a cada execução (regra do P7): a
 * chave nunca é salva nem impressa. Devolve a chave pública em SPKI e assinaturas em DER, como o
 * KMS de verdade, e às vezes com o `s` alto, que a carteira precisa normalizar.
 */
export function kmsFalso(opcoes: { sAlto?: boolean; outraChave?: boolean } = {}): KmsFalso {
  const chave = generatePrivateKey();
  const conta = privateKeyToAccount(chave);
  const chaveQueAssina = opcoes.outraChave ? generatePrivateKey() : chave;
  const kms = new KMSClient({ region: 'us-east-1' });
  const simulado = mockClient(kms);
  let assinaturas = 0;

  simulado.on(GetPublicKeyCommand).resolves({
    PublicKey: hexToBytes(`0x${PREFIXO_SPKI}${conta.publicKey.slice(2)}`),
    KeySpec: 'ECC_SECG_P256K1',
  });
  simulado.on(SignCommand).callsFake(async (entrada: { Message: Uint8Array }) => {
    assinaturas++;
    const { r, s } = await sign({ hash: bytesToHex(entrada.Message), privateKey: chaveQueAssina });
    const sNumero = BigInt(s);
    return { Signature: assinaturaDer(BigInt(r), opcoes.sAlto ? ORDEM - sNumero : sNumero) };
  });

  return { kms, endereco: conta.address, assinaturas: () => assinaturas };
}
