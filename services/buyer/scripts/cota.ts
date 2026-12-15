/**
 * Configura a cota diária por pessoa fora do chat (RF-41). Fala com o DynamoDB da conta: só a Ana
 * roda, com as credenciais dela. A nova cota vale na hora, para todas as pessoas.
 *
 *   TABELA_ORCAMENTO=<saída do stack> npm run cota -w services/buyer            # mostra a cota
 *   TABELA_ORCAMENTO=<saída do stack> npm run cota -w services/buyer -- 0.50    # muda a cota
 *   TABELA_ORCAMENTO=<saída do stack> npm run cota -w services/buyer -- 0       # desliga compras
 */
import { fileURLToPath } from 'node:url';
import { unidadesParaUsdc, usdcParaUnidades } from '@projeto/shared';
import { OrcamentoDynamo, type Orcamento } from '../src/carteira/orcamento.js';

export async function executarCota(
  orcamento: Orcamento,
  argumento: string | undefined,
  escrever: (linha: string) => void,
): Promise<void> {
  if (argumento !== undefined) {
    await orcamento.definirCota(Number(usdcParaUnidades(argumento.replace(',', '.'))));
  }
  const unidades = await orcamento.cotaConfigurada();
  escrever(
    unidades === 0
      ? 'Cota diária por pessoa: 0 USDC (compras desligadas).'
      : `Cota diária por pessoa: ${unidadesParaUsdc(BigInt(unidades))} USDC de teste.`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const tabela = process.env.TABELA_ORCAMENTO?.trim();
  if (!tabela) throw new Error('Defina TABELA_ORCAMENTO (saída TabelaOrcamento do stack).');
  await executarCota(new OrcamentoDynamo(tabela), process.argv[2], (linha) => {
    console.log(linha);
  });
}
