import { Logo } from './Cabecalho.js';
import { CeuSol, IconeEnviar, IlustraPino, IlustraUrna } from './Icones.js';

const PASSOS = [
  {
    titulo: 'Diga o que quer',
    texto: 'Ou que não sabe. Uma frase basta: o agente recomenda já na primeira resposta.',
  },
  {
    titulo: 'Receba poucas opções, perto',
    texto: 'Lugares que combinam com a hora, com quem vai e com o tempo, no mapa.',
  },
  {
    titulo: 'Decida com a galera',
    texto: 'Mande as opções para o grupo votar por um link, sem ninguém criar conta.',
  },
];

/**
 * A página de entrada (M13): curta e feita para converter. Mostra o valor numa frase, um exemplo
 * de conversa e como funciona, e chama para entrar na conta. A primeira dobra ocupa a tela; o
 * rodapé, com os créditos das fontes, fica abaixo. O acesso continua só por convite
 * (RF-35): o botão leva ao login.
 */
export function Apresentacao({ aoEntrar }: { aoEntrar: () => void }) {
  return (
    <div className="apresentacao">
      <header className="apresentacao-topo">
        <Logo />
        <button type="button" className="botao-secundario" onClick={aoEntrar}>
          Entrar
        </button>
      </header>

      <main className="apresentacao-corpo">
        <div className="apresentacao-dobra">
          <section className="apresentacao-heroi" aria-labelledby="apresentacao-titulo">
            <p className="apresentacao-local">
              <IlustraPino />
              Em Campo Grande (MS)
            </p>
            <h1 id="apresentacao-titulo">
              Do “não sei o que fazer” ao{' '}
              <span className="apresentacao-destaque">rolê decidido</span>.
            </h1>
            <p className="apresentacao-sub">
              Conte o que está com vontade, numa conversa. Você recebe poucas opções boas e perto de
              você, e manda para o grupo votar.
            </p>
            <div className="apresentacao-acao">
              <button type="button" className="botao apresentacao-cta" onClick={aoEntrar}>
                Entrar e achar meu rolê
                <IconeEnviar tamanho={18} />
              </button>
              <p className="apresentacao-convite">Acesso só por convite.</p>
            </div>
          </section>

          <figure className="apresentacao-exemplo" aria-label="Exemplo de conversa">
            <p className="exemplo-fala">Quero um rolê ao ar livre, de tarde</p>
            <div className="exemplo-resposta">
              <p>Separei 3 lugares perto de você.</p>
              <div className="exemplo-cartao">
                <span className="exemplo-numero">1</span>
                <span>
                  <strong>Um parque perto</strong>
                  <span className="exemplo-detalhe">Parque · a 650 m</span>
                </span>
              </div>
              <p className="exemplo-tempo">
                <CeuSol />
                Sem chuva prevista à tarde
              </p>
              <p className="exemplo-votacao">
                <IlustraUrna tamanho={20} />
                Votação aberta: 4 votos
              </p>
            </div>
            <figcaption>Exemplo ilustrativo</figcaption>
          </figure>
        </div>

        <section
          id="como-funciona"
          className="apresentacao-como"
          aria-labelledby="como-funciona-titulo"
        >
          <h2 id="como-funciona-titulo">Como funciona</h2>
          <ol className="apresentacao-passos">
            {PASSOS.map((passo, i) => (
              <li key={passo.titulo}>
                <span className="apresentacao-passo-numero" aria-hidden="true">
                  {i + 1}
                </span>
                <h3>{passo.titulo}</h3>
                <p>{passo.texto}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="apresentacao-rodape">
        <div className="apresentacao-rodape-marca">
          <Logo />
          <p>Do “não sei o que fazer” ao rolê decidido, numa conversa.</p>
        </div>
        <nav aria-label="Rodapé" className="apresentacao-rodape-links">
          <p className="apresentacao-rodape-titulo">O app</p>
          <a href="#como-funciona">Como funciona</a>
          <button type="button" className="link" onClick={aoEntrar}>
            Entrar
          </button>
          <span>Acesso só por convite</span>
        </nav>
        <div className="apresentacao-rodape-links">
          <p className="apresentacao-rodape-titulo">Dados</p>
          <span>Lugares: Overture Maps Foundation</span>
          <span>Mapa: OpenFreeMap e OpenStreetMap</span>
          <span>Clima: MET Norway</span>
          <span>Ficha e guia: Wikidata e Wikipedia</span>
        </div>
        <p className="apresentacao-rodape-fim">Qual é o rolê? · Campo Grande (MS)</p>
      </footer>
    </div>
  );
}
