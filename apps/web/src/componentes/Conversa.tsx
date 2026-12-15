import type { ReactNode } from 'react';
import type { Envio, Fala } from '../conversa.js';
import type { Resposta } from '../tipos.js';
import { IconeCerto, IconeSemConexao } from './Icones.js';
import type { CriarVotacao } from './PorEmVotacao.js';
import { RespostaDoAgente } from './RespostaDoAgente.js';

interface PropsDaConversa {
  falas: readonly Fala[];
  esperando: boolean;
  aoResponder: (texto: string) => void;
  aoReenviar: (envio: Envio) => void;
  aoAjustarTeto: () => void;
  selecionado?: string | undefined;
  aoSelecionar: (id: string) => void;
  /** O mapa que entra na última resposta com lugares (no celular). */
  mapaDaResposta?: (resposta: Resposta) => ReactNode;
  antes?: ReactNode;
  /** Votação do rolê (M9): cria a votação a partir da tarefa da resposta. */
  aoPorEmVotacao?: (tarefaId: string) => ReturnType<CriarVotacao>;
}

export function Conversa({
  falas,
  esperando,
  aoResponder,
  aoReenviar,
  aoAjustarTeto,
  selecionado,
  aoSelecionar,
  mapaDaResposta,
  antes,
  aoPorEmVotacao,
}: PropsDaConversa) {
  const ultimaComLugares = falas.findLastIndex(
    (f) => 'resposta' in f && f.resposta.lugares.length > 0,
  );
  const ultimaPessoa = falas.findLast((f) => f.papel === 'pessoa');

  return (
    <div className="conversa" aria-live="polite">
      {antes}
      {falas.map((fala, indice) => {
        if (fala.papel === 'pessoa') {
          return (
            <p key={fala.id} className="bolha">
              {fala.texto}
            </p>
          );
        }
        if ('resposta' in fala) {
          const seguinte = falas[indice + 1];
          return (
            <RespostaDoAgente
              key={fala.id}
              resposta={fala.resposta}
              escolhida={seguinte?.papel === 'pessoa' ? seguinte.texto : undefined}
              ativa={indice === falas.length - 1 && !esperando}
              aoResponder={aoResponder}
              aoAjustarTeto={aoAjustarTeto}
              selecionado={selecionado}
              aoSelecionar={aoSelecionar}
              mapa={indice === ultimaComLugares ? mapaDaResposta?.(fala.resposta) : undefined}
              criarVotacao={
                aoPorEmVotacao && fala.tarefaId !== undefined
                  ? () => aoPorEmVotacao(fala.tarefaId ?? '')
                  : undefined
              }
              chaveDaVotacao={fala.tarefaId}
            />
          );
        }
        if (fala.erro === 'conexao') {
          return (
            <section key={fala.id} className="sem-conexao" aria-labelledby={`erro-${fala.id}`}>
              <IconeSemConexao tamanho={56} espessura={1.6} />
              <h2 id={`erro-${fala.id}`}>Caiu a conexão</h2>
              <p>Sua mensagem ficou guardada. Assim que a internet voltar, é só mandar de novo.</p>
              {indice === falas.length - 1 && (
                <button
                  type="button"
                  className="botao"
                  disabled={esperando}
                  onClick={() => {
                    aoReenviar(fala.envio);
                  }}
                >
                  Tentar de novo
                </button>
              )}
            </section>
          );
        }
        return (
          <p key={fala.id} role="alert" className="erro-do-pedido">
            {fala.texto}
          </p>
        );
      })}
      {esperando && (
        <section className="montando" aria-label="Montando seu rolê">
          <h2>Montando seu rolê</h2>
          <ol>
            {ultimaPessoa && (
              <li className="passo-feito">
                <IconeCerto tamanho={16} espessura={2.4} />
                Entendi: {ultimaPessoa.texto}
              </li>
            )}
            <li className="passo-agora">
              <span className="girando" aria-hidden="true" />
              Procurando lugares e o que vale a pena saber deles
            </li>
          </ol>
        </section>
      )}
    </div>
  );
}
