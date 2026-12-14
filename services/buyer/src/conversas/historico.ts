import { PEDIDOS_ANTERIORES } from '../agente/memoria.js';
import type { Fala } from '../agente/tarefa.js';
import type { FalaGravada, RespostaGuardada } from './conversas.js';

/**
 * Até 12 falas (6 idas e voltas), de até 4000 caracteres: menos falas são menos tokens em cada
 * chamada ao modelo (revisão de desempenho do M1.1).
 */
export const FALAS_NO_HISTORICO = 12;
export const TAMANHO_DA_FALA = 4000;

/** O texto de uma resposta, com as opções da pergunta, para o agente entender "a segunda". */
export function textoDaResposta(resposta: Pick<RespostaGuardada, 'texto' | 'pergunta'>): string {
  const { texto, pergunta } = resposta;
  if (!pergunta) return texto;
  // Depois de recomendar, a pergunta para afinar vem separada do texto: as duas vão ao agente.
  const comPergunta = pergunta.texto === texto ? texto : `${texto}\n${pergunta.texto}`;
  return `${comPergunta}\nOpções: ${pergunta.opcoes.join(' | ')}`;
}

/**
 * O histórico para o agente, montado das falas gravadas (M8): o servidor lê a conversa no
 * DynamoDB, e nada disso vem do navegador.
 */
export function historicoDe(falas: readonly FalaGravada[]): Fala[] {
  return falas
    .map((fala): Fala =>
      fala.papel === 'pessoa'
        ? { papel: 'pessoa', texto: fala.mensagem }
        : { papel: 'agente', texto: textoDaResposta(fala.resposta) },
    )
    .slice(-FALAS_NO_HISTORICO)
    .map((f) => ({ ...f, texto: f.texto.slice(0, TAMANHO_DA_FALA) }));
}

/** Os ids das tarefas respondidas nos últimos pedidos, para reaproveitar o que já foi comprado. */
export function tarefasAnteriores(falas: readonly FalaGravada[]): string[] {
  return falas
    .flatMap((fala) => (fala.papel === 'agente' ? [fala.tarefaId] : []))
    .slice(-PEDIDOS_ANTERIORES);
}
