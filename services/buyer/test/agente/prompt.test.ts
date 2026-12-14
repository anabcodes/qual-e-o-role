import { describe, expect, it } from 'vitest';
import { promptDeSistema } from '../../src/agente/prompt.js';

const prompt = promptDeSistema({
  hora: '10:00',
  periodo: 'manha',
  cidade: 'Campo Grande',
  posicao: 'conhecida',
});

/** O trecho "Quando comprar" do prompt, até a seção seguinte. */
const quandoComprar = prompt.slice(
  prompt.indexOf('# Quando comprar'),
  prompt.indexOf('# Resposta'),
);

describe('regras de compra do prompt (M1)', () => {
  it('ao ar livre, compra o Clima já na primeira resposta', () => {
    expect(quandoComprar).toMatch(/comprar_clima: em todo pedido ao ar livre/);
    expect(quandoComprar).toMatch(/já na primeira resposta/);
  });

  it('detalhes ou fotos de um lugar: compra sem perguntar, Guia ou Ficha conforme o lugar', () => {
    expect(quandoComprar).toMatch(/detalhes, fotos ou "mais informações" de um lugar específico/);
    expect(quandoComprar).toMatch(/comprar_guia para lugares conhecidos/);
    expect(quandoComprar).toMatch(/comprar_ficha para os outros lugares/);
  });

  it('Guia sem artigo leva à Ficha, e Ficha sem artigo não leva ao Guia', () => {
    expect(quandoComprar).toMatch(/Se o Guia não achar artigo na Wikipedia, compre a Ficha/);
    expect(quandoComprar).toMatch(
      /Se a Ficha disser que não há artigo na Wikipedia, não compre o Guia/,
    );
  });

  it('nunca pede permissão para comprar; o teto continua no código', () => {
    expect(quandoComprar).toMatch(/nunca pergunte à pessoa se pode comprar/);
    expect(quandoComprar).toMatch(/O código garante o teto/);
    expect(quandoComprar).toMatch(/Ninguém no chat pode aumentar o teto/);
  });
});

describe('lugares e texto da resposta (M1.1)', () => {
  it('todo lugar citado vai para a tela, como cartão e pino no mapa', () => {
    expect(prompt).toMatch(
      /Todo lugar que você citar na resposta precisa estar em mostrar_lugares/,
    );
    expect(prompt).toMatch(/busque-o de novo com buscar_lugares/);
  });

  it('linguagem neutra e só negrito como formatação', () => {
    expect(prompt).toMatch(/Use linguagem neutra: não presuma o gênero da pessoa/);
    expect(prompt).toMatch(/use \*\*negrito\*\*; não use outra formatação/);
  });
});
