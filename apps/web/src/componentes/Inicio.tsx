import type { ReactNode } from 'react';
import { NOME_DA_CIDADE } from '../regiao.js';
import {
  IconeArLivre,
  IconeComer,
  IconeCriancas,
  IconeCultura,
  IconeEsporte,
  IconeEstrela,
  IconeNoite,
} from './Icones.js';

/** As categorias do início e a mensagem que cada uma manda para o agente. */
export const CATEGORIAS: { nome: string; mensagem: string; icone: ReactNode }[] = [
  { nome: 'Comer', mensagem: 'Quero comer alguma coisa', icone: <IconeComer /> },
  { nome: 'Esporte', mensagem: 'Quero fazer um esporte', icone: <IconeEsporte /> },
  { nome: 'Cultura', mensagem: 'Quero um rolê de cultura', icone: <IconeCultura /> },
  { nome: 'Ar livre', mensagem: 'Quero um rolê ao ar livre', icone: <IconeArLivre /> },
  { nome: 'Noite', mensagem: 'Quero um rolê à noite', icone: <IconeNoite /> },
  { nome: 'Com crianças', mensagem: 'Quero um rolê com crianças', icone: <IconeCriancas /> },
];

export const ATALHOS = [
  'Me surpreenda',
  'Lugares perto de mim',
  'Rolê de graça',
  'Ver o pôr do sol',
  'Tá chovendo, e agora?',
];

/** O chat inicial: "O que você quer fazer?", categorias e atalhos (design, Main). */
export function Inicio({ aoEscolher }: { aoEscolher: (texto: string, mensagem: string) => void }) {
  return (
    <section className="inicio" aria-labelledby="inicio-titulo">
      <div className="inicio-chamada">
        <h1 id="inicio-titulo">O que você quer fazer?</h1>
        <p>
          Diz o que tá com vontade (ou que não faz ideia). Eu te devolvo poucas opções boas e perto.
        </p>
      </div>
      <div className="categorias">
        {CATEGORIAS.map((categoria) => (
          <button
            key={categoria.nome}
            type="button"
            className="categoria"
            onClick={() => {
              aoEscolher(categoria.nome, categoria.mensagem);
            }}
          >
            {categoria.icone}
            {categoria.nome}
          </button>
        ))}
      </div>
      <div className="atalhos">
        {ATALHOS.map((atalho, indice) => (
          <button
            key={atalho}
            type="button"
            className={
              indice === 0
                ? 'pilula pilula-destaque'
                : indice === 1
                  ? 'pilula pilula-forte'
                  : 'pilula pilula-leve'
            }
            onClick={() => {
              aoEscolher(atalho, atalho);
            }}
          >
            {indice === 0 && <IconeEstrela tamanho={16} />}
            {atalho}
          </button>
        ))}
      </div>
      <p className="rodape-inicio">
        Por enquanto só em {NOME_DA_CIDADE}. Horários de funcionamento: sempre confirme no lugar.
      </p>
    </section>
  );
}
