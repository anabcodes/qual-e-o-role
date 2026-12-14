import { IconeMapa } from './Icones.js';

/** Sugestões de ponto de partida quando a pessoa não libera a localização (design). */
export const PONTOS_SUGERIDOS = ['Centro', 'UFMS'];

/** "De onde você quer sair?": o pedido de localização pelo chat (RF-10). */
export function PedirLocal({
  aoEscolher,
  aoMarcarNoMapa,
}: {
  aoEscolher: (nome: string) => void;
  aoMarcarNoMapa: () => void;
}) {
  return (
    <section className="pedir-local" aria-labelledby="pedir-local-titulo">
      <p className="aviso-sistema">Você não liberou a localização. Sem problema!</p>
      <p id="pedir-local-titulo" className="texto-do-agente forte">
        De onde você quer sair?
      </p>
      <p className="suave">
        Fala um lugar conhecido: um shopping, uma praça, um terminal, a faculdade.
      </p>
      <div className="opcoes">
        {PONTOS_SUGERIDOS.map((ponto) => (
          <button
            key={ponto}
            type="button"
            className="pilula"
            onClick={() => {
              aoEscolher(ponto);
            }}
          >
            {ponto}
          </button>
        ))}
        <button type="button" className="pilula" onClick={aoMarcarNoMapa}>
          <IconeMapa tamanho={16} />
          Marcar no mapa
        </button>
      </div>
    </section>
  );
}
