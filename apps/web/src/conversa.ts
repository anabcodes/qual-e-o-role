import { useCallback, useEffect, useRef, useState } from 'react';
import { type ApiDoBuyer, ErroDaApi, SemConexao } from './api.js';
import type { FalaDoHistorico, Posicao, Resposta } from './tipos.js';

/** O que a pessoa mandou: o texto que ela vê e a mensagem que vai para o agente. */
export interface Envio {
  texto: string;
  mensagem: string;
}

export type Fala =
  | { id: string; papel: 'pessoa'; texto: string; mensagem: string }
  | { id: string; papel: 'agente'; resposta: Resposta; tarefaId?: string }
  /** "Caiu a conexão": a mensagem fica guardada para mandar de novo. */
  | { id: string; papel: 'agente'; erro: 'conexao'; envio: Envio }
  | { id: string; papel: 'agente'; erro: 'falhou'; texto: string };

const FALHOU = 'Não consegui terminar este pedido agora. Tente de novo daqui a pouco.';
/**
 * Até 12 falas (6 idas e voltas), de até 4000 caracteres. A api aceita até 20; menos falas são
 * menos tokens em cada chamada ao modelo (revisão de desempenho do M1.1).
 */
const FALAS_NO_HISTORICO = 12;
/** O mesmo limite da api: os ids dos últimos 10 pedidos da conversa. */
const PEDIDOS_ANTERIORES = 10;
const TAMANHO_DA_FALA = 4000;
/** Falhas seguidas de conexão ao consultar a tarefa antes de desistir. */
const TENTATIVAS_DE_CONSULTA = 5;

/** O texto de uma resposta, com as opções da pergunta, para o agente entender "a segunda". */
function textoDaResposta(resposta: Resposta): string {
  const { texto, pergunta } = resposta;
  if (!pergunta) return texto;
  // Depois de recomendar, a pergunta para afinar vem separada do texto: as duas vão ao agente.
  const comPergunta = pergunta.texto === texto ? texto : `${texto}\n${pergunta.texto}`;
  return `${comPergunta}\nOpções: ${pergunta.opcoes.join(' | ')}`;
}

export function historicoDe(falas: readonly Fala[]): FalaDoHistorico[] {
  const historico = falas.flatMap((fala): FalaDoHistorico[] => {
    if (fala.papel === 'pessoa') return [{ papel: 'pessoa', texto: fala.mensagem }];
    if ('resposta' in fala) return [{ papel: 'agente', texto: textoDaResposta(fala.resposta) }];
    return [];
  });
  return historico
    .slice(-FALAS_NO_HISTORICO)
    .map((f) => ({ ...f, texto: f.texto.slice(0, TAMANHO_DA_FALA) }));
}

/** Os ids dos pedidos anteriores da conversa, para não comprar de novo o mesmo dado (M1.1). */
export function anterioresDe(falas: readonly Fala[]): string[] {
  return falas
    .flatMap((fala) => ('tarefaId' in fala ? [fala.tarefaId] : []))
    .slice(-PEDIDOS_ANTERIORES);
}

export interface OpcoesDaConversa {
  api: ApiDoBuyer;
  posicao: () => Posicao | undefined;
  /** O agente mudou o ponto de partida (RF-10). */
  aoMudarPartida: (partida: NonNullable<Resposta['partida']>) => void;
  /** A sessão acabou (401): volta para o login. */
  aoExpirar: () => void;
  intervaloMs?: number;
  novoId?: () => string;
}

export function useConversa(opcoes: OpcoesDaConversa) {
  const [falas, setFalas] = useState<Fala[]>([]);
  const [esperando, setEsperando] = useState(false);
  const atual = useRef(opcoes);
  const falasAtuais = useRef(falas);
  const ativa = useRef(true);

  useEffect(() => {
    atual.current = opcoes;
  });
  useEffect(() => {
    falasAtuais.current = falas;
  }, [falas]);
  useEffect(() => {
    ativa.current = true;
    return () => {
      ativa.current = false;
    };
  }, []);

  const novoId = useCallback(() => (atual.current.novoId ?? (() => crypto.randomUUID()))(), []);

  const acrescentar = useCallback((fala: Fala) => {
    if (ativa.current) setFalas((anteriores) => [...anteriores, fala]);
  }, []);

  const esperar = (ms: number) => new Promise((pronto) => setTimeout(pronto, ms));

  const acompanhar = useCallback(async (tarefaId: string) => {
    const intervalo = atual.current.intervaloMs ?? 1500;
    let falhas = 0;
    while (ativa.current) {
      await esperar(intervalo);
      try {
        const tarefa = await atual.current.api.lerTarefa(tarefaId);
        falhas = 0;
        if (tarefa.estado === 'em_andamento') continue;
        return tarefa;
      } catch (erro) {
        if (!(erro instanceof SemConexao) || ++falhas >= TENTATIVAS_DE_CONSULTA) throw erro;
      }
    }
    return undefined;
  }, []);

  const enviar = useCallback(
    async (envio: Envio) => {
      const texto = envio.texto.trim();
      const mensagem = envio.mensagem.trim();
      if (texto === '' || mensagem === '') return;
      const historico = historicoDe(falasAtuais.current);
      const anteriores = anterioresDe(falasAtuais.current);
      acrescentar({ id: novoId(), papel: 'pessoa', texto, mensagem });
      setEsperando(true);
      const { api, posicao } = atual.current;
      const onde = posicao();
      try {
        const id = await api.iniciarTarefa({
          mensagem,
          ...(onde && { posicao: onde }),
          ...(historico.length > 0 && { historico }),
          ...(anteriores.length > 0 && { anteriores }),
        });
        const tarefa = await acompanhar(id);
        if (!tarefa) return;
        if (tarefa.estado === 'concluida' && tarefa.resposta) {
          acrescentar({ id: novoId(), papel: 'agente', resposta: tarefa.resposta, tarefaId: id });
          if (tarefa.resposta.partida) atual.current.aoMudarPartida(tarefa.resposta.partida);
        } else {
          acrescentar({
            id: novoId(),
            papel: 'agente',
            erro: 'falhou',
            texto: tarefa.motivo ?? FALHOU,
          });
        }
      } catch (erro) {
        if (erro instanceof ErroDaApi && erro.status === 401) {
          atual.current.aoExpirar();
        } else if (erro instanceof SemConexao) {
          acrescentar({
            id: novoId(),
            papel: 'agente',
            erro: 'conexao',
            envio: { texto, mensagem },
          });
        } else {
          const motivo = erro instanceof ErroDaApi ? erro.message : FALHOU;
          acrescentar({ id: novoId(), papel: 'agente', erro: 'falhou', texto: motivo });
        }
      } finally {
        if (ativa.current) setEsperando(false);
      }
    },
    [acompanhar, acrescentar, novoId],
  );

  /** "Tentar de novo": tira o aviso e a mensagem que não foi, e manda ela outra vez. */
  const reenviar = useCallback(
    (envio: Envio) => {
      const falas = falasAtuais.current;
      const ultima = falas.at(-1);
      if (ultima && 'erro' in ultima && ultima.erro === 'conexao') {
        const restantes = falas.slice(0, falas.at(-2)?.papel === 'pessoa' ? -2 : -1);
        falasAtuais.current = restantes;
        setFalas(restantes);
      }
      return enviar(envio);
    },
    [enviar],
  );

  return { falas, esperando, enviar, reenviar };
}
