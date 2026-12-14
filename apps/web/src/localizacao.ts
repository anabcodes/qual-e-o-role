import { useCallback, useEffect, useState } from 'react';
import { estaCoberta } from './regiao.js';
import type { Posicao } from './tipos.js';

export type OrigemDaPosicao = 'aparelho' | 'mapa' | 'chat';

export type EstadoDaLocalizacao =
  | { tipo: 'procurando' }
  | { tipo: 'pronta'; posicao: Posicao; origem: OrigemDaPosicao; nome?: string }
  /** A pessoa não liberou, ou o navegador não tem como saber: o chat pergunta (RF-10). */
  | { tipo: 'negada' }
  /** Fora das cidades cobertas (RF-17). */
  | { tipo: 'fora'; posicao: Posicao };

const OPCOES: PositionOptions = { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 };

/**
 * A posição da pessoa pela Geolocation API do navegador, pedida ao abrir. Ela fica só na memória
 * da página e vai junto com cada pedido; o servidor não a grava (RNF-06).
 */
export function useLocalizacao(geo: Geolocation | undefined) {
  const [estado, setEstado] = useState<EstadoDaLocalizacao>(() =>
    geo ? { tipo: 'procurando' } : { tipo: 'negada' },
  );

  const consultar = useCallback(() => {
    geo?.getCurrentPosition(
      ({ coords }) => {
        const posicao = { lat: coords.latitude, lon: coords.longitude };
        setEstado(
          estaCoberta(posicao)
            ? { tipo: 'pronta', posicao, origem: 'aparelho' }
            : { tipo: 'fora', posicao },
        );
      },
      () => {
        setEstado({ tipo: 'negada' });
      },
      OPCOES,
    );
  }, [geo]);

  // Ao abrir: o navegador pergunta à pessoa uma vez; a resposta chega pelos callbacks.
  useEffect(() => {
    consultar();
  }, [consultar]);

  /** "Tentar minha localização de novo" e "Usar minha localização atual". */
  const pedir = useCallback(() => {
    setEstado(geo ? { tipo: 'procurando' } : { tipo: 'negada' });
    consultar();
  }, [geo, consultar]);

  const definir = useCallback((posicao: Posicao, origem: OrigemDaPosicao, nome?: string) => {
    setEstado({ tipo: 'pronta', posicao, origem, ...(nome !== undefined && { nome }) });
  }, []);

  return { estado, pedir, definir };
}
