import { useEffect, useRef, useState } from 'react';
import { verNoMaps } from '../maps.js';
import type { MeusLugares as EstadoDeMeusLugares } from '../meusLugares.js';
import type { EstadoDoLugar } from '../tipos.js';
import { IconeFechar, IconeMapa } from './Icones.js';

const ABAS: readonly { estado: EstadoDoLugar; rotulo: string; vazia: string }[] = [
  {
    estado: 'quero_ir',
    rotulo: 'Quero ir',
    vazia:
      'Nada em Quero ir. Toque em Salvar num cartão para guardar um lugar que você quer conhecer.',
  },
  {
    estado: 'ja_fui',
    rotulo: 'Já fui',
    vazia: 'Nada em Já fui. Depois de ir a um lugar salvo, marque Já fui no cartão ou aqui.',
  },
];

/**
 * A tela "Meus lugares" (M6): os lugares salvos na conta, com o Maps e o botão de remover, em
 * duas abas, Quero ir e Já fui (M10).
 */
export function MeusLugares({
  meus,
  aoFechar,
}: {
  meus: EstadoDeMeusLugares;
  aoFechar: () => void;
}) {
  const fechar = useRef<HTMLButtonElement>(null);
  const [aba, setAba] = useState<EstadoDoLugar>('quero_ir');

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
  const daAba = lugares?.filter((l) => l.estado === aba);
  const abaAtual = ABAS.find((a) => a.estado === aba) ?? ABAS[0];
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
            <div role="tablist" aria-label="Meus lugares" className="abas">
              {ABAS.map(({ estado, rotulo }) => (
                <button
                  key={estado}
                  type="button"
                  role="tab"
                  id={`aba-${estado}`}
                  aria-selected={aba === estado}
                  aria-controls="lista-da-aba"
                  className="aba"
                  onClick={() => {
                    setAba(estado);
                  }}
                >
                  {rotulo} ({lugares.filter((l) => l.estado === estado).length})
                </button>
              ))}
            </div>
          )}
          {lugares !== undefined && lugares.length > 0 && daAba !== undefined && (
            <div id="lista-da-aba" role="tabpanel" aria-labelledby={`aba-${aba}`}>
              {daAba.length === 0 && <p className="suave">{abaAtual?.vazia}</p>}
              {daAba.length > 0 && (
                <ul className="meus-lugares" aria-label={abaAtual?.rotulo}>
                  {daAba.map((lugar) => (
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
                          aria-label={
                            lugar.estado === 'quero_ir'
                              ? `Marcar ${lugar.nome} como Já fui`
                              : `Voltar ${lugar.nome} para Quero ir`
                          }
                          onClick={() =>
                            void meus.marcar(
                              lugar.id,
                              lugar.estado === 'quero_ir' ? 'ja_fui' : 'quero_ir',
                            )
                          }
                        >
                          {lugar.estado === 'quero_ir' ? 'Já fui' : 'Quero ir de novo'}
                        </button>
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
          )}
        </div>
      </div>
    </div>
  );
}
