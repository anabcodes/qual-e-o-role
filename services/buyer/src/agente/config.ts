/** Configuração da Lambda do agente, só do ambiente (CDK). Nada vem da conversa. */
export interface ConfigAgente {
  tabelaTarefas: string;
  tabelaOrcamento: string;
  tabelaConversas: string;
  bucketCidades: string;
  funcaoPagamento: string;
  modeloId: string;
  guardrailId: string;
  guardrailVersao: string;
  sellerUrl: string;
}

const VARIAVEIS = {
  tabelaTarefas: 'TABELA_TAREFAS',
  tabelaOrcamento: 'TABELA_ORCAMENTO',
  tabelaConversas: 'TABELA_CONVERSAS',
  bucketCidades: 'BUCKET_CIDADES',
  funcaoPagamento: 'FUNCAO_PAGAMENTO',
  modeloId: 'MODELO_ID',
  guardrailId: 'GUARDRAIL_ID',
  guardrailVersao: 'GUARDRAIL_VERSAO',
  sellerUrl: 'SELLER_URL',
} as const satisfies Record<keyof ConfigAgente, string>;

export function lerConfigAgente(env: Record<string, string | undefined>): ConfigAgente {
  const config = {} as ConfigAgente;
  for (const [campo, variavel] of Object.entries(VARIAVEIS) as [keyof ConfigAgente, string][]) {
    const valor = env[variavel]?.trim() ?? '';
    if (valor === '') throw new Error(`${variavel} não configurada.`);
    config[campo] = valor;
  }
  const seller = new URL(config.sellerUrl);
  const local = seller.hostname === 'localhost' || seller.hostname === '127.0.0.1';
  if (seller.protocol !== 'https:' && !(local && seller.protocol === 'http:')) {
    throw new Error('SELLER_URL precisa usar HTTPS.');
  }
  // O Guardrail vale pela versão fixa: a DRAFT muda sem deploy (P4).
  if (config.guardrailVersao.toUpperCase() === 'DRAFT') {
    throw new Error('GUARDRAIL_VERSAO precisa ser uma versão publicada, não a DRAFT.');
  }
  return config;
}
