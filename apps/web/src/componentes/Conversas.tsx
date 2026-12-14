import { useEffect, useRef, useState } from 'react';
import { agruparConversas, type ListaDeConversas } from '../listaDeConversas.js';
import { IconeConversas, IconeFechar, IconeLixeira, IconeMais } from './Icones.js';

interface PropsDaLista {
  lista: ListaDeConversas;
  /** A conversa aberta agora. */
  atual: string | undefined;
  aoNova: () => void;
  aoAbrir: (id: string) => void;
  agora?: Date;
}

/**
 * Minhas conversas (M8): "Nova conversa" e a lista, agrupada pela data da última mensagem.
 * Apagar pede confirmação na própria linha.
 */
export function ListaDeConversas({ lista, atual, aoNova, aoAbrir, agora }: PropsDaLista) {
  const [confirmando, setConfirmando] = useState<string>();
  const { conversas, erro } = lista;

  return (
    <nav className="conversas" aria-label="Minhas conversas">
      <button type="button" className="botao-secundario nova-conversa" onClick={aoNova}>
        <IconeMais tamanho={18} />
        Nova conversa
      </button>
      {erro !== undefined && (
        <p role="alert" className="erro pequeno">
          {erro}{' '}
          <button type="button" className="link" onClick={lista.recarregar}>
            Tentar de novo
          </button>
        </p>
      )}
      {conversas === undefined && erro === undefined && (
        <p className="suave pequeno">Carregando…</p>
      )}
      {conversas?.length === 0 && (
        <p className="suave pequeno">
          Suas conversas aparecem aqui, em qualquer aparelho em que você entrar.
        </p>
      )}
      {conversas !== undefined &&
        agruparConversas(conversas, agora).map(({ grupo, conversas: doGrupo }) => (
          <section key={grupo} className="conversas-grupo" aria-label={grupo}>
            <h2>{grupo}</h2>
            <ul>
              {doGrupo.map((conversa) =>
                confirmando === conversa.id ? (
                  <li key={conversa.id} className="conversa-item confirmando">
                    <span>Apagar “{conversa.titulo}”?</span>
                    <div className="conversa-confirmar">
                      <button
                        type="button"
                        className="botao-secundario botao-pequeno"
                        disabled={lista.apagando.has(conversa.id)}
                        onClick={() => {
                          void lista.apagar(conversa.id).then((apagou) => {
                            if (!apagou) return;
                            setConfirmando(undefined);
                            if (conversa.id === atual) aoNova();
                          });
                        }}
                      >
                        Apagar
                      </button>
                      <button
                        type="button"
                        className="link"
                        onClick={() => {
                          setConfirmando(undefined);
                        }}
                      >
                        Cancelar
                      </button>
                    </div>
                  </li>
                ) : (
                  <li key={conversa.id} className="conversa-item">
                    <button
                      type="button"
                      className="conversa-abrir"
                      aria-current={conversa.id === atual ? 'page' : undefined}
                      onClick={() => {
                        aoAbrir(conversa.id);
                      }}
                    >
                      {conversa.titulo}
                    </button>
                    <button
                      type="button"
                      className="conversa-apagar"
                      aria-label={`Apagar a conversa “${conversa.titulo}”`}
                      onClick={() => {
                        setConfirmando(conversa.id);
                      }}
                    >
                      <IconeLixeira tamanho={16} />
                    </button>
                  </li>
                ),
              )}
            </ul>
          </section>
        ))}
    </nav>
  );
}

/** No celular, a lista abre numa gaveta pelo botão do cabeçalho. */
export function BotaoDeConversas({ aoAbrir }: { aoAbrir: () => void }) {
  return (
    <button type="button" className="botao-redondo" aria-label="Minhas conversas" onClick={aoAbrir}>
      <IconeConversas />
    </button>
  );
}

export function GavetaDeConversas({ aoFechar, ...props }: PropsDaLista & { aoFechar: () => void }) {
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

  return (
    <div
      className="fundo-do-dialogo fundo-da-gaveta"
      onClick={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar();
      }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="gaveta-titulo" className="gaveta">
        <div className="dialogo-topo">
          <h1 id="gaveta-titulo">Conversas</h1>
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
        <ListaDeConversas
          {...props}
          aoNova={() => {
            props.aoNova();
            aoFechar();
          }}
          aoAbrir={(id) => {
            props.aoAbrir(id);
            aoFechar();
          }}
        />
      </div>
    </div>
  );
}
