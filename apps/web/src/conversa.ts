import { useCallback, useEffect, useRef, useState } from 'react';
import { type ApiDoBuyer, ErroDaApi, SemConexao } from './api.js';
import type { FalaGravada, Passo, Posicao, Resposta } from './tipos.js';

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
const NAO_ABRIU = 'Não consegui abrir esta conversa agora. Tente de novo.';
const NAO_EXISTE = 'Esta conversa não existe mais.';
/** Falhas seguidas de conexão ao consultar a tarefa antes de desistir. */
const TENTATIVAS_DE_CONSULTA = 5;

/**
 * As falas gravadas como a tela as mostra (M8). Devolve também a tarefa que ainda está em
 * andamento, para voltar a acompanhar.
 */
export function falasDaConversa(gravadas: readonly FalaGravada[]): {
  falas: Fala[];
  emAndamento: string | undefined;
} {
  let emAndamento: string | undefined;
  const falas = gravadas.flatMap((fala, indice): Fala[] => {
    const id = `${fala.tarefaId}-${String(indice)}`;
    if (fala.papel === 'pessoa') {
      return [{ id, papel: 'pessoa', texto: fala.texto, mensagem: fala.mensagem }];
    }
    if ('resposta' in fala) {
      return [{ id, papel: 'agente', resposta: fala.resposta, tarefaId: fala.tarefaId }];
    }
    if (fala.estado === 'falhou')
      return [{ id, papel: 'agente', erro: 'falhou', texto: fala.motivo }];
    emAndamento = fala.tarefaId;
    return [];
  });
  return { falas, emAndamento };
}

export interface OpcoesDaConversa {
  api: ApiDoBuyer;
  posicao: () => Posicao | undefined;
  /** O agente mudou o ponto de partida (RF-10). */
  aoMudarPartida: (partida: NonNullable<Resposta['partida']>) => void;
  /** A sessão acabou (401): volta para o login. */
  aoExpirar: () => void;
  /** A conversa aberta mudou: nova (`undefined`), criada pelo primeiro pedido ou aberta da lista. */
  aoMudarConversa?: (conversaId: string | undefined) => void;
  intervaloMs?: number;
  novoId?: () => string;
}

export function useConversa(opcoes: OpcoesDaConversa) {
  const [falas, setFalas] = useState<Fala[]>([]);
  const [esperando, setEsperando] = useState(false);
  /** Os passos do agente no pedido que está rodando (M17). */
  const [passos, setPassos] = useState<Passo[]>([]);
  const [abrindo, setAbrindo] = useState(false);
  const [erroAoAbrir, setErroAoAbrir] = useState<string>();
  const [conversaId, setConversaId] = useState<string>();
  const atual = useRef(opcoes);
  const falasAtuais = useRef(falas);
  const conversaAtual = useRef(conversaId);
  const ativa = useRef(true);
  /**
   * Muda a cada conversa aberta ou nova: o que chega de um pedido da conversa anterior não
   * entra na tela da atual (ele continua gravado na conversa dele).
   */
  const geracao = useRef(0);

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
  const vale = useCallback((g: number) => ativa.current && g === geracao.current, []);

  const acrescentar = useCallback(
    (g: number, fala: Fala) => {
      if (vale(g)) setFalas((anteriores) => [...anteriores, fala]);
    },
    [vale],
  );

  const mudarConversa = useCallback((id: string | undefined) => {
    conversaAtual.current = id;
    setConversaId(id);
    atual.current.aoMudarConversa?.(id);
  }, []);

  const esperar = (ms: number) => new Promise((pronto) => setTimeout(pronto, ms));

  const acompanhar = useCallback(
    async (g: number, tarefaId: string) => {
      const intervalo = atual.current.intervaloMs ?? 1500;
      let falhas = 0;
      while (vale(g)) {
        await esperar(intervalo);
        try {
          const tarefa = await atual.current.api.lerTarefa(tarefaId);
          falhas = 0;
          if (tarefa.estado === 'em_andamento') {
            if (vale(g)) setPassos(tarefa.passos ?? []);
            continue;
          }
          if (vale(g)) setPassos([]);
          return tarefa;
        } catch (erro) {
          if (!(erro instanceof SemConexao) || ++falhas >= TENTATIVAS_DE_CONSULTA) throw erro;
        }
      }
      return undefined;
    },
    [vale],
  );

  /** Espera a tarefa terminar e põe a resposta (ou a falha) na conversa. */
  const receber = useCallback(
    async (g: number, tarefaId: string) => {
      const tarefa = await acompanhar(g, tarefaId);
      if (!tarefa || !vale(g)) return;
      if (tarefa.estado === 'concluida' && tarefa.resposta) {
        acrescentar(g, { id: novoId(), papel: 'agente', resposta: tarefa.resposta, tarefaId });
        if (tarefa.resposta.partida) atual.current.aoMudarPartida(tarefa.resposta.partida);
      } else {
        acrescentar(g, {
          id: novoId(),
          papel: 'agente',
          erro: 'falhou',
          texto: tarefa.motivo ?? FALHOU,
        });
      }
    },
    [acompanhar, acrescentar, novoId, vale],
  );

  const enviar = useCallback(
    async (envio: Envio) => {
      const texto = envio.texto.trim();
      const mensagem = envio.mensagem.trim();
      if (texto === '' || mensagem === '') return;
      const g = geracao.current;
      const continuar = conversaAtual.current;
      acrescentar(g, { id: novoId(), papel: 'pessoa', texto, mensagem });
      setPassos([]);
      setEsperando(true);
      const { api, posicao } = atual.current;
      const onde = posicao();
      try {
        const { id, conversaId: conversa } = await api.iniciarTarefa({
          mensagem,
          ...(texto !== mensagem && { texto }),
          ...(onde && { posicao: onde }),
          ...(continuar !== undefined && { conversaId: continuar }),
        });
        if (vale(g) && conversa !== continuar) mudarConversa(conversa);
        await receber(g, id);
      } catch (erro) {
        if (erro instanceof ErroDaApi && erro.status === 401) {
          atual.current.aoExpirar();
        } else if (erro instanceof SemConexao) {
          acrescentar(g, {
            id: novoId(),
            papel: 'agente',
            erro: 'conexao',
            envio: { texto, mensagem },
          });
        } else {
          const motivo = erro instanceof ErroDaApi ? erro.message : FALHOU;
          acrescentar(g, { id: novoId(), papel: 'agente', erro: 'falhou', texto: motivo });
        }
      } finally {
        if (vale(g)) setEsperando(false);
      }
    },
    [acrescentar, mudarConversa, novoId, receber, vale],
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

  /** "Nova conversa": a tela volta ao início, e o próximo pedido começa outra conversa. */
  const nova = useCallback(() => {
    geracao.current++;
    falasAtuais.current = [];
    setFalas([]);
    setEsperando(false);
    setPassos([]);
    setAbrindo(false);
    setErroAoAbrir(undefined);
    mudarConversa(undefined);
  }, [mudarConversa]);

  /** Abre uma conversa gravada (M8) e volta a acompanhar um pedido que ainda está rodando. */
  const abrir = useCallback(
    async (id: string) => {
      const g = ++geracao.current;
      falasAtuais.current = [];
      setFalas([]);
      setEsperando(false);
      setPassos([]);
      setErroAoAbrir(undefined);
      setAbrindo(true);
      mudarConversa(id);
      try {
        const gravada = await atual.current.api.lerConversa(id);
        if (!vale(g)) return;
        const { falas: lidas, emAndamento } = falasDaConversa(gravada.falas);
        falasAtuais.current = lidas;
        setFalas(lidas);
        setAbrindo(false);
        if (emAndamento !== undefined) {
          setEsperando(true);
          try {
            await receber(g, emAndamento);
          } finally {
            if (vale(g)) setEsperando(false);
          }
        }
      } catch (erro) {
        if (!vale(g)) return;
        setAbrindo(false);
        if (erro instanceof ErroDaApi && erro.status === 401) {
          atual.current.aoExpirar();
        } else if (erro instanceof ErroDaApi && erro.status === 404) {
          setErroAoAbrir(NAO_EXISTE);
          mudarConversa(undefined);
        } else {
          setErroAoAbrir(NAO_ABRIU);
        }
      }
    },
    [mudarConversa, receber, vale],
  );

  return {
    falas,
    esperando,
    passos,
    abrindo,
    erroAoAbrir,
    conversaId,
    enviar,
    reenviar,
    nova,
    abrir,
  };
}
