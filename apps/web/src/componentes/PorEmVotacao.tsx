import { useState } from 'react';
import { IconeVotacao } from './Icones.js';

/** O que a api devolve ao criar a votação (M9). */
export interface VotacaoCriada {
  url: string;
  expiraEm: string;
}

export type CriarVotacao = () => Promise<VotacaoCriada>;

const TEXTO = 'Bora decidir o rolê? Vota aqui:';

type Estado =
  | { tipo: 'parado' }
  | { tipo: 'criando' }
  | { tipo: 'pronto'; url: string; copiado: boolean }
  | { tipo: 'erro'; mensagem: string };

/**
 * "Pôr em votação" (M9): cria a votação a partir desta resposta e abre o compartilhamento do
 * aparelho (WhatsApp, Telegram...). Onde não há compartilhamento, como no computador, copia o
 * link. O link fica na tela, para mandar de novo.
 */
export function PorEmVotacao({ criar }: { criar: CriarVotacao }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'parado' });

  async function compartilhar(url: string) {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Votação do rolê', text: TEXTO, url });
        setEstado({ tipo: 'pronto', url, copiado: false });
        return;
      } catch (erro) {
        // Fechar o compartilhamento não é erro: o link continua na tela.
        if (erro instanceof DOMException && erro.name === 'AbortError') {
          setEstado({ tipo: 'pronto', url, copiado: false });
          return;
        }
      }
    }
    let copiado = false;
    try {
      await navigator.clipboard.writeText(`${TEXTO} ${url}`);
      copiado = true;
    } catch {
      // Sem permissão para copiar: o link aparece para a pessoa copiar à mão.
    }
    setEstado({ tipo: 'pronto', url, copiado });
  }

  async function aoTocar() {
    if (estado.tipo === 'pronto') {
      await compartilhar(estado.url);
      return;
    }
    setEstado({ tipo: 'criando' });
    try {
      const { url } = await criar();
      await compartilhar(url);
    } catch (erro) {
      setEstado({
        tipo: 'erro',
        mensagem:
          erro instanceof Error && erro.message !== ''
            ? erro.message
            : 'Não consegui criar a votação. Tente de novo.',
      });
    }
  }

  return (
    <section className="votacao" aria-label="Votação do rolê">
      <span className="votacao-urna" aria-hidden="true">
        <IconeVotacao tamanho={22} />
      </span>
      <div className="votacao-texto">
        <p className="votacao-titulo">Não sabe qual escolher?</p>
        <p className="votacao-sub">O grupo vota pelo link, sem conta. Vale 24 horas.</p>
      </div>
      <button
        type="button"
        className="botao botao-votacao"
        disabled={estado.tipo === 'criando'}
        onClick={() => {
          void aoTocar();
        }}
      >
        {estado.tipo === 'criando'
          ? 'Criando a votação…'
          : estado.tipo === 'pronto'
            ? 'Compartilhar de novo'
            : 'Pôr em votação'}
      </button>
      {estado.tipo === 'pronto' && (
        <p className="votacao-status" role="status">
          {estado.copiado ? 'Link copiado. ' : 'Link da votação: '}
          <a href={estado.url} target="_blank" rel="noopener noreferrer">
            {estado.url}
          </a>
        </p>
      )}
      {estado.tipo === 'erro' && (
        <p className="erro-do-pedido votacao-status" role="alert">
          {estado.mensagem}
        </p>
      )}
    </section>
  );
}
