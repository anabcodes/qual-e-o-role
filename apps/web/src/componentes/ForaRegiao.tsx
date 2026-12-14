import { NOME_DA_CIDADE } from '../regiao.js';
import { Logo } from './Cabecalho.js';

/** A posição da pessoa está fora das cidades cobertas (RF-17). */
export function ForaRegiao({
  aoEscolherPonto,
  aoTentarDeNovo,
}: {
  aoEscolherPonto: () => void;
  aoTentarDeNovo: () => void;
}) {
  return (
    <div className="fora">
      <header className="cabecalho">
        <Logo />
      </header>
      <main className="fora-corpo">
        <svg width="200" height="160" viewBox="0 0 200 160" aria-hidden="true">
          <circle
            cx="80"
            cy="84"
            r="58"
            fill="#DDEBD4"
            stroke="#17302A"
            strokeWidth="2"
            strokeDasharray="6 6"
          />
          <text
            x="80"
            y="88"
            textAnchor="middle"
            fontFamily="Inter, sans-serif"
            fontSize="12"
            fontWeight="600"
            fill="#17302A"
          >
            Campo Grande
          </text>
          <path
            d="M168 60s14-12 14-24a14 14 0 0 0-28 0c0 12 14 24 14 24z"
            fill="#F4C21B"
            stroke="#17302A"
            strokeWidth="2"
          />
          <circle cx="168" cy="36" r="5" fill="#17302A" />
          <path
            d="M150 74 C130 100 120 110 140 120"
            stroke="#17302A"
            strokeWidth="2"
            strokeDasharray="3 5"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
        <div className="fora-texto">
          <h1>Ainda não chegamos aí</h1>
          <p>Por enquanto o rolê só cobre {NOME_DA_CIDADE}, e você parece estar fora da cidade.</p>
        </div>
        <div className="fora-botoes">
          <button type="button" className="botao botao-grande" onClick={aoEscolherPonto}>
            Escolher um ponto em Campo Grande
          </button>
          <button type="button" className="botao-secundario" onClick={aoTentarDeNovo}>
            Tentar minha localização de novo
          </button>
        </div>
        <p className="suave pequeno centro">
          Vai visitar a cidade? Marque de onde vai sair e eu já monto o rolê.
        </p>
      </main>
    </div>
  );
}
