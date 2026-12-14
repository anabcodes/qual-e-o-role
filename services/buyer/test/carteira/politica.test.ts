import type { PaymentRequirements } from '@x402/core/types';
import { describe, expect, it } from 'vitest';
import { lerConfigPagamento } from '../../src/carteira/config.js';
import { lerPedido } from '../../src/carteira/lambda.js';
import { escolherOferta, validarUrl } from '../../src/carteira/politica.js';

const PAY_TO = '0x2222222222222222222222222222222222222222';
const REGRAS = { sellers: ['https://api.example/prod/'], payTo: PAY_TO };

const OFERTA: PaymentRequirements = {
  scheme: 'exact',
  network: 'eip155:84532',
  asset: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
  amount: '10000',
  payTo: PAY_TO.toUpperCase().replace('0X', '0x'),
  maxTimeoutSeconds: 120,
  extra: { name: 'USDC', version: '2' },
};

describe('URL do seller', () => {
  it('aceita só as rotas pagas de um seller permitido', () => {
    expect(validarUrl('https://api.example/prod/lugar/ficha?nome=x', REGRAS).ok).toBe(true);
    expect(validarUrl('https://api.example/prod/clima-e-ceu', REGRAS).ok).toBe(true);
  });

  it.each([
    ['URL inválida', 'não é url', 'URL inválida.'],
    ['outro seller', 'https://outro.example/prod/lugar/ficha', 'Seller não permitido.'],
    ['outro prefixo', 'https://api.example/dev/lugar/ficha', 'Seller não permitido.'],
    ['http', 'http://api.example/prod/lugar/ficha', 'Seller não permitido.'],
    ['com usuário', 'https://u:s@api.example/prod/lugar/ficha', 'Seller não permitido.'],
    [
      'rota grátis',
      'https://api.example/prod/catalogo',
      'A rota /catalogo não é uma das rotas pagas do seller.',
    ],
  ])('recusa %s', (_nome, url, motivo) => {
    expect(validarUrl(url, REGRAS)).toEqual({ ok: false, motivo });
  });
});

describe('oferta do 402', () => {
  it('escolhe a primeira oferta que passa em todas as regras', () => {
    const outraRede = { ...OFERTA, network: 'eip155:8453' as const };
    expect(escolherOferta([outraRede, OFERTA], REGRAS)).toEqual({ ok: true, valor: OFERTA });
  });

  it.each([
    ['esquema', { scheme: 'upto' }, 'Esquema upto não aceito.'],
    ['rede', { network: 'eip155:8453' }, 'Rede eip155:8453 não aceita (só Base Sepolia).'],
    ['ativo', { asset: `0x${'1'.repeat(40)}` }, 'Ativo não aceito (só USDC de teste).'],
    [
      'destinatário',
      { payTo: `0x${'9'.repeat(40)}` },
      'Destinatário do pagamento não é o seller permitido.',
    ],
    ['valor zero', { amount: '0' }, 'Valor da oferta inválido.'],
    ['valor decimal', { amount: '0.01' }, 'Valor da oferta inválido.'],
    ['valor alto', { amount: '1000001' }, 'Valor acima do limite por compra.'],
    ['prazo', { maxTimeoutSeconds: 3600 }, 'Prazo do pagamento fora do aceito.'],
    [
      'domínio',
      { extra: { name: 'USD Coin', version: '2' } },
      'Domínio de assinatura do USDC inesperado.',
    ],
  ])('recusa %s errado', (_nome, mudanca, motivo) => {
    expect(escolherOferta([{ ...OFERTA, ...mudanca } as PaymentRequirements], REGRAS)).toEqual({
      ok: false,
      motivo,
    });
  });

  it('sem ofertas, não há o que escolher', () => {
    expect(escolherOferta([], REGRAS)).toEqual({
      ok: false,
      motivo: 'O seller não fez nenhuma oferta.',
    });
  });
});

describe('pedido e configuração da Lambda de pagamento', () => {
  it('aceita só tarefaId e url (RF-30)', () => {
    expect(lerPedido({ tarefaId: 't', url: 'u' })).toEqual({ ok: true, tarefaId: 't', url: 'u' });
    expect(lerPedido({ tarefaId: 't', url: 'u', valor: 1, payTo: 'x' })).toEqual({
      ok: false,
      motivo: 'Campos não aceitos no pedido de compra: valor, payTo.',
    });
    expect(lerPedido({ tarefaId: 1, url: 'u' }).ok).toBe(false);
    expect(lerPedido(null).ok).toBe(false);
    expect(lerPedido(['t']).ok).toBe(false);
  });

  const ENV = {
    TABELA_ORCAMENTO: 'Orcamento',
    CHAVE_CARTEIRA_ID: 'chave',
    SELLER_PAY_TO: PAY_TO,
    SELLERS_PERMITIDOS: 'https://api.example/, http://localhost:4021',
  };

  it('lê a configuração do ambiente', () => {
    expect(lerConfigPagamento(ENV)).toEqual({
      tabelaOrcamento: 'Orcamento',
      chaveCarteiraId: 'chave',
      regras: { payTo: PAY_TO, sellers: ['https://api.example/', 'http://localhost:4021'] },
    });
  });

  it.each([
    ['sem tabela', { TABELA_ORCAMENTO: '' }, /TABELA_ORCAMENTO/],
    ['sem chave', { CHAVE_CARTEIRA_ID: undefined }, /CHAVE_CARTEIRA_ID/],
    ['payTo zero', { SELLER_PAY_TO: `0x${'0'.repeat(40)}` }, /SELLER_PAY_TO/],
    ['payTo inválido', { SELLER_PAY_TO: '0x1' }, /SELLER_PAY_TO/],
    ['sem sellers', { SELLERS_PERMITIDOS: ' , ' }, /SELLERS_PERMITIDOS/],
    ['seller sem https', { SELLERS_PERMITIDOS: 'http://api.example' }, /HTTPS/],
  ])('recusa %s', (_nome, mudanca, erro) => {
    expect(() => lerConfigPagamento({ ...ENV, ...mudanca })).toThrow(erro);
  });
});
