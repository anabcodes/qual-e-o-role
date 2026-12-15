import { useState } from 'react';
import { hora } from '../formatos.js';
import { IconeCopiar, IlustraUrna } from './Icones.js';

/** O que a api devolve ao criar a votação (M9). */
export interface VotacaoCriada {
  url: string;
  expiraEm: string;
}

export type CriarVotacao = () => Promise<VotacaoCriada>;

const TEXTO = 'Bora decidir o rolê? Vota aqui:';
const FUSO = 'America/Campo_Grande';

type Estado =
  | { tipo: 'parado' }
  | { tipo: 'criando' }
  | { tipo: 'pronto'; url: string; expiraEm: string; copiado: boolean }
  | { tipo: 'erro'; mensagem: string };

function armazenamento(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

const chaveDe = (chave: string) => `qual-e-o-role:votacao:${chave}`;

/**
 * A votação já criada desta resposta, guardada só neste aparelho (M13): ao reabrir a conversa, o
 * link continua na tela. Em outro aparelho, tocar no botão traz o mesmo link (a api não cria outra).
 */
function lerGuardada(chave: string | undefined, agora: Date): VotacaoCriada | undefined {
  if (chave === undefined) return undefined;
  try {
    const dado = JSON.parse(armazenamento()?.getItem(chaveDe(chave)) ?? 'null') as unknown;
    if (typeof dado !== 'object' || dado === null) return undefined;
    const { url, expiraEm } = dado as Record<string, unknown>;
    if (typeof url !== 'string' || typeof expiraEm !== 'string') return undefined;
    if (!/^https?:\/\//.test(url) || !(new Date(expiraEm) > agora)) return undefined;
    return { url, expiraEm };
  } catch {
    return undefined;
  }
}

function guardar(chave: string | undefined, votacao: VotacaoCriada) {
  if (chave === undefined) return;
  try {
    armazenamento()?.setItem(chaveDe(chave), JSON.stringify(votacao));
  } catch {
    // Sem armazenamento: o link fica só nesta visita.
  }
}

const diaDe = (data: Date) => data.toLocaleDateString('pt-BR', { timeZone: FUSO });

/** "hoje, 20h05" ou "amanhã, 20h05". */
export function ateQuando(expiraEm: string, agora: Date): string {
  const dia = diaDe(new Date(expiraEm)) === diaDe(agora) ? 'hoje' : 'amanhã';
  return `${dia}, ${hora(expiraEm)}`;
}

/**
 * "Pôr em votação" (M9): cria a votação a partir desta resposta e abre o compartilhamento do
 * aparelho (WhatsApp, Telegram...). Onde não há compartilhamento, como no computador, copia o
 * link. Depois, o link fica na cédula, com o botão de copiar, para a pessoa não criar outra (M13).
 */
export function PorEmVotacao({
  criar,
  chave,
  agora = () => new Date(),
}: {
  criar: CriarVotacao;
  /** O id da resposta (tarefa): lembra o link neste aparelho. */
  chave?: string | undefined;
  agora?: () => Date;
}) {
  const [estado, setEstado] = useState<Estado>(() => {
    const guardada = lerGuardada(chave, agora());
    return guardada ? { tipo: 'pronto', ...guardada, copiado: false } : { tipo: 'parado' };
  });

  async function copiar(votacao: VotacaoCriada) {
    let copiado = false;
    try {
      await navigator.clipboard.writeText(`${TEXTO} ${votacao.url}`);
      copiado = true;
    } catch {
      // Sem permissão para copiar: o link continua na tela para copiar à mão.
    }
    setEstado({ tipo: 'pronto', ...votacao, copiado });
  }

  async function compartilhar(votacao: VotacaoCriada) {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Votação do rolê', text: TEXTO, url: votacao.url });
        setEstado({ tipo: 'pronto', ...votacao, copiado: false });
        return;
      } catch (erro) {
        // Fechar o compartilhamento não é erro: o link continua na tela.
        if (erro instanceof DOMException && erro.name === 'AbortError') {
          setEstado({ tipo: 'pronto', ...votacao, copiado: false });
          return;
        }
      }
    }
    await copiar(votacao);
  }

  async function aoTocar() {
    setEstado({ tipo: 'criando' });
    try {
      const { url, expiraEm } = await criar();
      guardar(chave, { url, expiraEm });
      await compartilhar({ url, expiraEm });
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

  const pronto = estado.tipo === 'pronto';
  return (
    <section className={pronto ? 'votacao votacao-aberta' : 'votacao'} aria-label="Votação do rolê">
      <span className="votacao-urna" aria-hidden="true">
        <IlustraUrna tamanho={54} />
      </span>
      <div className="votacao-texto">
        <p className="votacao-titulo">{pronto ? 'Votação aberta!' : 'Não sabe qual escolher?'}</p>
        <p className="votacao-sub">
          {pronto
            ? `Mande o link para o grupo. Vale até ${ateQuando(estado.expiraEm, agora())}.`
            : 'O grupo vota pelo link, sem conta. Vale 24 horas.'}
        </p>
      </div>
      {!pronto && (
        <button
          type="button"
          className="botao botao-votacao"
          disabled={estado.tipo === 'criando'}
          onClick={() => {
            void aoTocar();
          }}
        >
          {estado.tipo === 'criando' ? 'Criando a votação…' : 'Pôr em votação'}
        </button>
      )}
      {pronto && (
        <div className="votacao-link" role="status">
          <span className="so-leitor">
            {estado.copiado ? 'Link copiado. ' : 'Link da votação: '}
          </span>
          <a href={estado.url} target="_blank" rel="noopener noreferrer">
            {estado.url.replace(/^https?:\/\//, '')}
          </a>
          <button
            type="button"
            className="votacao-copiar"
            onClick={() => {
              void copiar(estado);
            }}
          >
            <IconeCopiar tamanho={15} />
            {estado.copiado ? 'Copiado' : 'Copiar'}
          </button>
        </div>
      )}
      {estado.tipo === 'erro' && (
        <p className="erro-do-pedido votacao-status" role="alert">
          {estado.mensagem}
        </p>
      )}
    </section>
  );
}
