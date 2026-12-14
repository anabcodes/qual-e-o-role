import { useCallback, useEffect, useState } from 'react';
import type { ApiDoBuyer } from './api.js';
import type { Geocodificar } from './geocodificacao.js';
import { estaCoberta } from './regiao.js';
import type { Posicao } from './tipos.js';

/** De onde veio a posição: o aparelho, o mapa, um nome digitado ou o chat (RF-10). */
export type OrigemDaPosicao = 'aparelho' | 'mapa' | 'nome' | 'chat';

export type EstadoDaLocalizacao =
  | { tipo: 'procurando' }
  | {
      tipo: 'pronta';
      posicao: Posicao;
      origem: OrigemDaPosicao;
      /** Nome do lugar escolhido pela pessoa (pelo nome ou pelo chat). */
      nome?: string;
      /** Dentro de uma cidade coberta (RF-17). Fora, o app avisa, mas não bloqueia (M3). */
      coberta: boolean;
    }
  /** A pessoa não liberou, ou o navegador não tem como saber: o chat pergunta (RF-10). */
  | { tipo: 'negada' };

const OPCOES: PositionOptions = { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 };

/** Onde o local escolhido à mão fica guardado, só neste aparelho (RNF-06). */
export const CHAVE_DO_LOCAL = 'qual-e-o-role.local';

interface LocalGuardado {
  lat: number;
  lon: number;
  origem: Exclude<OrigemDaPosicao, 'aparelho'>;
  nome?: string;
}

const quatroCasas = (n: number) => Math.round(n * 1e4) / 1e4;

function armazenamentoPadrao(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function lerGuardado(armazenamento: Storage | undefined): LocalGuardado | undefined {
  try {
    const dado = JSON.parse(armazenamento?.getItem(CHAVE_DO_LOCAL) ?? 'null') as unknown;
    if (typeof dado !== 'object' || dado === null) return undefined;
    const { lat, lon, origem, nome } = dado as Record<string, unknown>;
    if (typeof lat !== 'number' || typeof lon !== 'number') return undefined;
    if (origem !== 'mapa' && origem !== 'nome' && origem !== 'chat') return undefined;
    // Só um ponto dentro da cobertura vale: os pontos à mão são sempre escolhidos lá.
    if (!estaCoberta({ lat, lon })) return undefined;
    return { lat, lon, origem, ...(typeof nome === 'string' && nome !== '' && { nome }) };
  } catch {
    return undefined;
  }
}

function deGuardado(guardado: LocalGuardado): EstadoDaLocalizacao {
  return {
    tipo: 'pronta',
    posicao: { lat: guardado.lat, lon: guardado.lon },
    origem: guardado.origem,
    ...(guardado.nome !== undefined && { nome: guardado.nome }),
    coberta: true,
  };
}

/**
 * A posição da pessoa. Ao abrir, vale o local escolhido à mão na visita anterior (guardado só
 * no aparelho, com a coordenada em 4 casas); sem ele, a posição atual pela Geolocation API, também
 * fora da cobertura (M3). A posição vai junto com cada pedido; o servidor não a grava (RNF-06).
 */
export function useLocalizacao(
  geo: Geolocation | undefined,
  armazenamento: Storage | undefined = armazenamentoPadrao(),
) {
  const [estado, setEstado] = useState<EstadoDaLocalizacao>(() => {
    const guardado = lerGuardado(armazenamento);
    if (guardado) return deGuardado(guardado);
    return geo ? { tipo: 'procurando' } : { tipo: 'negada' };
  });

  const consultar = useCallback(() => {
    geo?.getCurrentPosition(
      ({ coords }) => {
        const posicao = { lat: coords.latitude, lon: coords.longitude };
        setEstado({ tipo: 'pronta', posicao, origem: 'aparelho', coberta: estaCoberta(posicao) });
      },
      () => {
        setEstado({ tipo: 'negada' });
      },
      OPCOES,
    );
  }, [geo]);

  // Ao abrir, sem local guardado: o navegador pergunta à pessoa; a resposta chega pelos callbacks.
  const [comGuardado] = useState(() => lerGuardado(armazenamento) !== undefined);
  useEffect(() => {
    if (!comGuardado) consultar();
  }, [comGuardado, consultar]);

  /** "Usar minha localização atual": esquece o local guardado e pergunta ao aparelho. */
  const pedir = useCallback(() => {
    try {
      armazenamento?.removeItem(CHAVE_DO_LOCAL);
    } catch {
      // Sem armazenamento (navegação privada, por exemplo): não há o que esquecer.
    }
    setEstado(geo ? { tipo: 'procurando' } : { tipo: 'negada' });
    consultar();
  }, [geo, consultar, armazenamento]);

  /** Um local escolhido à mão (mapa, nome ou chat): passa a valer e fica guardado no aparelho. */
  const definir = useCallback(
    (posicao: Posicao, origem: Exclude<OrigemDaPosicao, 'aparelho'>, nome?: string) => {
      const guardado: LocalGuardado = {
        lat: quatroCasas(posicao.lat),
        lon: quatroCasas(posicao.lon),
        origem,
        ...(nome !== undefined && { nome }),
      };
      try {
        armazenamento?.setItem(CHAVE_DO_LOCAL, JSON.stringify(guardado));
      } catch {
        // Sem armazenamento, o local vale só nesta visita.
      }
      setEstado({
        tipo: 'pronta',
        posicao,
        origem,
        ...(nome !== undefined && { nome }),
        coberta: estaCoberta(posicao),
      });
    },
    [armazenamento],
  );

  return { estado, pedir, definir };
}

/** O nome do local para a pílula e, fora da cobertura, a cidade para o aviso (M3). */
export interface NomeDoLocal {
  /** Dentro da cobertura: o lugar conhecido mais perto. Fora: bairro e cidade. */
  nome?: string;
  cidade?: string;
}

/**
 * Dá nome à posição: dentro da cobertura, o lugar conhecido mais perto (do nosso banco); fora,
 * bairro e cidade pela geocodificação no navegador, só para a posição do próprio aparelho. Se
 * nada responder, fica sem nome e a pílula diz "sua localização atual".
 */
export function useNomeDoLocal(
  estado: EstadoDaLocalizacao,
  api: Pick<ApiDoBuyer, 'lugarPerto'>,
  geocodificar: Geocodificar,
): NomeDoLocal {
  const [achado, setAchado] = useState<{ chave: string; local: NomeDoLocal }>();
  const pronta = estado.tipo === 'pronta' && estado.nome === undefined ? estado : undefined;
  const lat = pronta?.posicao.lat;
  const lon = pronta?.posicao.lon;
  const origem = pronta?.origem;
  const coberta = pronta?.coberta;
  const chave = pronta ? `${String(lat)},${String(lon)},${String(origem)}` : '';

  useEffect(() => {
    if (lat === undefined || lon === undefined) return;
    let ativo = true;
    const guardar = (local: NomeDoLocal) => {
      if (ativo) setAchado({ chave: `${String(lat)},${String(lon)},${String(origem)}`, local });
    };
    if (coberta) {
      api.lugarPerto({ lat, lon }).then(
        (lugar) => {
          guardar(lugar ? { nome: lugar.nome } : {});
        },
        () => {
          guardar({});
        },
      );
    } else if (origem === 'aparelho') {
      void geocodificar({ lat, lon }).then((local) => {
        guardar(
          local
            ? { nome: local.texto, ...(local.cidade !== undefined && { cidade: local.cidade }) }
            : {},
        );
      });
    }
    return () => {
      ativo = false;
    };
  }, [lat, lon, origem, coberta, api, geocodificar]);

  return achado?.chave === chave && chave !== '' ? achado.local : {};
}
