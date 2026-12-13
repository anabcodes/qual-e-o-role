/** Rotas pagas do seller (RF01 a RF03). Preço fixo por chamada, em USDC de teste. */
export interface RotaPaga {
  readonly id: 'agenda' | 'bilheteria' | 'mobilidade';
  readonly metodo: 'GET';
  readonly caminho: string;
  readonly precoUsdc: string;
  readonly requisito: 'RF01' | 'RF02' | 'RF03';
}

export const ROTAS_PAGAS: readonly RotaPaga[] = [
  {
    id: 'agenda',
    metodo: 'GET',
    caminho: '/agenda/cotacoes',
    precoUsdc: '0.01',
    requisito: 'RF01',
  },
  {
    id: 'bilheteria',
    metodo: 'GET',
    caminho: '/bilheteria/cotacoes',
    precoUsdc: '0.03',
    requisito: 'RF02',
  },
  {
    id: 'mobilidade',
    metodo: 'GET',
    caminho: '/mobilidade/tempo-de-trajeto',
    precoUsdc: '0.02',
    requisito: 'RF03',
  },
];

/** Teto de gasto por tarefa quando nada for configurado (RF11). Zero desativa as compras. */
export const TETO_PADRAO_USDC = '0.05';
