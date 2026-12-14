/**
 * Mostra o endereço da carteira do buyer, para pedir USDC de teste no faucet da Circle (P11). Lê
 * só a chave pública do KMS: só a Ana roda, com as credenciais dela.
 *
 *   CHAVE_CARTEIRA_ID=<saída do stack> npm run endereco -w services/buyer
 */
import { KMSClient } from '@aws-sdk/client-kms';
import { carteiraKms } from '../src/carteira/kms.js';

const chave = process.env.CHAVE_CARTEIRA_ID?.trim();
if (!chave) throw new Error('Defina CHAVE_CARTEIRA_ID (saída ChaveCarteiraId do stack).');
const carteira = await carteiraKms(new KMSClient({}), chave);
console.log(`Endereço da carteira do buyer: ${carteira.address}`);
