import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { type ApiDoBuyer, ErroDaApi } from './api.js';
import type { EstadoDoLugar, LugarSalvo } from './tipos.js';

/** Meus lugares (M6): a lista da conta, carregada ao abrir, e o que o cartão precisa saber. */
export interface MeusLugares {
  /** `undefined` enquanto carrega. */
  lugares: LugarSalvo[] | undefined;
  erro: string | undefined;
  /** Ids salvos, para o botão do cartão. */
  salvos: ReadonlySet<string>;
  /** Quero ir ou Já fui de cada lugar salvo (M10). */
  estados: ReadonlyMap<string, EstadoDoLugar>;
  /** Ids com uma gravação em andamento. */
  ocupados: ReadonlySet<string>;
  alternar: (id: string) => Promise<void>;
  /** Marca um lugar salvo como Quero ir ou Já fui (M10). */
  marcar: (id: string, estado: EstadoDoLugar) => Promise<void>;
  remover: (id: string) => Promise<void>;
  recarregar: () => void;
}

function mensagemDe(e: unknown, padrao: string): string {
  return e instanceof ErroDaApi && e.status !== 500 ? e.message : padrao;
}

export function useMeusLugares(
  api: Pick<ApiDoBuyer, 'meusLugares' | 'salvarLugar' | 'removerLugar'>,
  aoExpirar: () => void,
): MeusLugares {
  const [lugares, setLugares] = useState<LugarSalvo[]>();
  const [erro, setErro] = useState<string>();
  const [ocupados, setOcupados] = useState<ReadonlySet<string>>(new Set());
  const [versao, setVersao] = useState(0);

  const falhou = useCallback(
    (e: unknown, padrao: string) => {
      if (e instanceof ErroDaApi && e.status === 401) aoExpirar();
      else setErro(mensagemDe(e, padrao));
    },
    [aoExpirar],
  );

  useEffect(() => {
    let ativo = true;
    api.meusLugares().then(
      (lista) => {
        if (!ativo) return;
        setLugares(lista);
        setErro(undefined);
      },
      (e: unknown) => {
        if (ativo) falhou(e, 'Não consegui abrir seus lugares agora. Tente de novo.');
      },
    );
    return () => {
      ativo = false;
    };
  }, [api, falhou, versao]);

  const salvos = useMemo(() => new Set((lugares ?? []).map((l) => l.id)), [lugares]);
  const estados = useMemo(
    () => new Map((lugares ?? []).map((l) => [l.id, l.estado] as const)),
    [lugares],
  );

  const ocupar = (id: string, sim: boolean) => {
    setOcupados((atual) => {
      const novo = new Set(atual);
      if (sim) novo.add(id);
      else novo.delete(id);
      return novo;
    });
  };

  const remover = useCallback(
    async (id: string) => {
      ocupar(id, true);
      try {
        await api.removerLugar(id);
        setLugares((atual) => atual?.filter((l) => l.id !== id));
        setErro(undefined);
      } catch (e) {
        // Já não estava salvo (apagado em outro aparelho): a lista fica certa do mesmo jeito.
        if (e instanceof ErroDaApi && e.status === 404) {
          setLugares((atual) => atual?.filter((l) => l.id !== id));
        } else {
          falhou(e, 'Não consegui remover agora. Tente de novo.');
        }
      } finally {
        ocupar(id, false);
      }
    },
    [api, falhou],
  );

  const alternar = useCallback(
    async (id: string) => {
      if (salvos.has(id)) {
        await remover(id);
        return;
      }
      ocupar(id, true);
      try {
        const lugar = await api.salvarLugar(id);
        setLugares((atual) => [lugar, ...(atual ?? []).filter((l) => l.id !== id)]);
        setErro(undefined);
      } catch (e) {
        falhou(e, 'Não consegui salvar agora. Tente de novo.');
      } finally {
        ocupar(id, false);
      }
    },
    [api, falhou, remover, salvos],
  );

  const marcar = useCallback(
    async (id: string, estado: EstadoDoLugar) => {
      ocupar(id, true);
      try {
        const lugar = await api.salvarLugar(id, estado);
        // Trocar o estado não muda a ordem da lista.
        setLugares((atual) => atual?.map((l) => (l.id === id ? lugar : l)));
        setErro(undefined);
      } catch (e) {
        falhou(e, 'Não consegui mudar agora. Tente de novo.');
      } finally {
        ocupar(id, false);
      }
    },
    [api, falhou],
  );

  const recarregar = useCallback(() => {
    setErro(undefined);
    setVersao((v) => v + 1);
  }, []);

  return { lugares, erro, salvos, estados, ocupados, alternar, marcar, remover, recarregar };
}

/** O cartão lê daqui; sem provedor (o cartão sozinho), o botão Salvar não aparece. */
export const ContextoMeusLugares = createContext<MeusLugares | undefined>(undefined);

export const useContextoMeusLugares = () => useContext(ContextoMeusLugares);
