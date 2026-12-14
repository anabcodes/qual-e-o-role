import { useEffect, useRef } from 'react';
import { verNoMaps } from '../maps.js';
import type { MeusLugares as EstadoDeMeusLugares } from '../meusLugares.js';
import { IconeFechar, IconeMapa } from './Icones.js';

/** A tela "Meus lugares" (M6): os lugares salvos na conta, com o Maps e o botão de remover. */
export function MeusLugares({
  meus,
  aoFechar,
}: {
  meus: EstadoDeMeusLugares;
  aoFechar: () => void;
}) {
  const fechar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    fechar.current?.focus();
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') aoFechar();
    };
    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [aoFechar]);

  const { lugares, erro } = meus;
  return (
    <div className="fundo-do-dialogo">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="meus-lugares-titulo"
        className="dialogo"
      >
        <div className="dialogo-topo">
          <h1 id="meus-lugares-titulo">Meus lugares</h1>
          <button
            ref={fechar}
            type="button"
            className="botao-redondo"
            aria-label="Fechar"
            onClick={aoFechar}
          >
            <IconeFechar tamanho={18} espessura={2.2} />
          </button>
        </div>
        <div className="dialogo-corpo">
          {erro !== undefined && (
            <p role="alert" className="erro">
              {erro}{' '}
              <button type="button" className="link" onClick={meus.recarregar}>
                Tentar de novo
              </button>
            </p>
          )}
          {lugares === undefined && erro === undefined && <p className="suave">Carregando…</p>}
          {lugares?.length === 0 && (
            <p className="suave">
              Você ainda não salvou nenhum lugar. Toque em Salvar num cartão para guardar aqui e
              achar de novo em qualquer aparelho.
            </p>
          )}
          {lugares !== undefined && lugares.length > 0 && (
            <ul className="meus-lugares" aria-label="Lugares salvos">
              {lugares.map((lugar) => (
                <li key={lugar.id} className="meu-lugar">
                  <div className="meu-lugar-texto">
                    <strong>{lugar.nome}</strong>
                    <span className="suave pequeno">{lugar.tipo}</span>
                    {lugar.endereco !== undefined && (
                      <span className="suave pequeno">{lugar.endereco}</span>
                    )}
                  </div>
                  <div className="meu-lugar-acoes">
                    <a
                      className="botao-secundario botao-pequeno"
                      href={verNoMaps(lugar)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Ver ${lugar.nome} no Google Maps`}
                    >
                      <IconeMapa tamanho={15} />
                      Ver no Maps
                    </a>
                    <button
                      type="button"
                      className="botao-secundario botao-pequeno"
                      disabled={meus.ocupados.has(lugar.id)}
                      aria-label={`Remover ${lugar.nome} dos meus lugares`}
                      onClick={() => void meus.remover(lugar.id)}
                    >
                      Remover
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
