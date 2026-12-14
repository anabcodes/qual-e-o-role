/**
 * Configura o teto por tarefa fora do chat (RF-29, RF-30). Fala com o DynamoDB da conta: só a Ana
 * roda, com as credenciais dela. O novo teto vale para as tarefas abertas depois.
 *
 *   TABELA_ORCAMENTO=<saída do stack> npm run teto -w services/buyer            # mostra o teto
 *   TABELA_ORCAMENTO=<saída do stack> npm run teto -w services/buyer -- 0.10    # muda o teto
 *   TABELA_ORCAMENTO=<saída do stack> npm run teto -w services/buyer -- 0       # desliga compras
 */
import { fileURLToPath } from 'node:url';
import { unidadesParaUsdc, usdcParaUnidades } from '@projeto/shared';
import { OrcamentoDynamo, type Orcamento } from '../src/carteira/orcamento.js';

export async function executarTeto(
  orcamento: Orcamento,
  argumento: string | undefined,
  escrever: (linha: string) => void,
): Promise<void> {
  if (argumento !== undefined) {
    await orcamento.definirTeto(Number(usdcParaUnidades(argumento.replace(',', '.'))));
  }
  const unidades = await orcamento.tetoConfigurado();
  const texto = unidadesParaUsdc(BigInt(unidades));
  escrever(
    unidades === 0
      ? 'Teto por tarefa: 0 USDC (compras desligadas).'
      : `Teto por tarefa: ${texto} USDC de teste.`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const tabela = process.env.TABELA_ORCAMENTO?.trim();
  if (!tabela) throw new Error('Defina TABELA_ORCAMENTO (saída TabelaOrcamento do stack).');
  await executarTeto(new OrcamentoDynamo(tabela), process.argv[2], (linha) => {
    console.log(linha);
  });
}
