import { useCallback, useEffect, useState } from 'react';
import { type ApiDoBuyer, ErroDaApi } from './api.js';
import type { ResumoDaConversa } from './tipos.js';

/** Minhas conversas (M8): a lista da conta, carregada ao abrir o site. */
export interface ListaDeConversas {
  /** `undefined` enquanto carrega. */
  conversas: ResumoDaConversa[] | undefined;
  erro: string | undefined;
  /** Ids com uma exclusão em andamento. */
  apagando: ReadonlySet<string>;
  /** Devolve se a conversa saiu da lista. */
  apagar: (id: string) => Promise<boolean>;
  recarregar: () => void;
}

export function useListaDeConversas(
  api: Pick<ApiDoBuyer, 'conversas' | 'apagarConversa'>,
  aoExpirar: () => void,
): ListaDeConversas {
  const [conversas, setConversas] = useState<ResumoDaConversa[]>();
  const [erro, setErro] = useState<string>();
  const [apagando, setApagando] = useState<ReadonlySet<string>>(new Set());
  const [versao, setVersao] = useState(0);

  const falhou = useCallback(
    (e: unknown, mensagem: string) => {
      if (e instanceof ErroDaApi && e.status === 401) aoExpirar();
      else setErro(mensagem);
    },
    [aoExpirar],
  );

  useEffect(() => {
    let ativo = true;
    api.conversas().then(
      (lista) => {
        if (!ativo) return;
        setConversas(lista);
        setErro(undefined);
      },
      (e: unknown) => {
        if (ativo) falhou(e, 'Não consegui abrir suas conversas agora.');
      },
    );
    return () => {
      ativo = false;
    };
  }, [api, falhou, versao]);

  const ocupar = (id: string, sim: boolean) => {
    setApagando((atual) => {
      const novo = new Set(atual);
      if (sim) novo.add(id);
      else novo.delete(id);
      return novo;
    });
  };

  const apagar = useCallback(
    async (id: string) => {
      ocupar(id, true);
      try {
        await api.apagarConversa(id);
      } catch (e) {
        // Já tinha sido apagada (em outro aparelho): a lista fica certa do mesmo jeito.
        if (!(e instanceof ErroDaApi && e.status === 404)) {
          falhou(e, 'Não consegui apagar a conversa agora. Tente de novo.');
          return false;
        }
      } finally {
        ocupar(id, false);
      }
      setConversas((atual) => atual?.filter((c) => c.id !== id));
      setErro(undefined);
      return true;
    },
    [api, falhou],
  );

  const recarregar = useCallback(() => {
    setVersao((v) => v + 1);
  }, []);

  return { conversas, erro, apagando, apagar, recarregar };
}

export type GrupoDeConversas = 'Hoje' | 'Ontem' | 'Últimos 7 dias' | 'Mais antigas';

/** Agrupa pela data da última mensagem, no fuso do aparelho, mantendo a ordem da lista. */
export function agruparConversas(
  conversas: readonly ResumoDaConversa[],
  agora: Date = new Date(),
): { grupo: GrupoDeConversas; conversas: ResumoDaConversa[] }[] {
  const inicioDoDia = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime();
  const DIA = 86_400_000;
  const grupoDe = (quando: string): GrupoDeConversas => {
    const em = new Date(quando).getTime();
    if (em >= inicioDoDia) return 'Hoje';
    if (em >= inicioDoDia - DIA) return 'Ontem';
    if (em >= inicioDoDia - 7 * DIA) return 'Últimos 7 dias';
    return 'Mais antigas';
  };
  const grupos: { grupo: GrupoDeConversas; conversas: ResumoDaConversa[] }[] = [];
  for (const conversa of conversas) {
    const grupo = grupoDe(conversa.atualizadaEm);
    const ultimo = grupos.at(-1);
    if (ultimo?.grupo === grupo) ultimo.conversas.push(conversa);
    else grupos.push({ grupo, conversas: [conversa] });
  }
  return grupos;
}
