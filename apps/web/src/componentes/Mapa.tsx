import 'maplibre-gl/dist/maplibre-gl.css';
import * as maplibregl from 'maplibre-gl';
import urlDoWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect, useRef } from 'react';
import { CENTRO_DA_CIDADE } from '../regiao.js';
import type { Posicao } from '../tipos.js';

// O MapLibre acha o worker pelo próprio endereço, o que o Vite não acompanha: o arquivo vai
// como asset e o endereço é passado aqui.
maplibregl.setWorkerUrl(urlDoWorker);

/** Mapa de fundo do OpenFreeMap: grátis, sem chave; o MapLibre mostra o crédito sozinho. */
export const ESTILO_DO_MAPA = 'https://tiles.openfreemap.org/styles/liberty';

export interface PinoDoMapa extends Posicao {
  id: string;
  nome: string;
}

interface PropsDoMapa {
  /** Onde a pessoa está: o ponto azul "Você". */
  voce?: Posicao | undefined;
  pinos?: readonly PinoDoMapa[];
  selecionado?: string | undefined;
  aoSelecionar?: (id: string) => void;
  /** Para marcar um ponto (Mudar localização). */
  aoClicar?: (posicao: Posicao) => void;
  marcado?: Posicao | undefined;
  rotulo: string;
  className?: string;
}

function elementoDoVoce(): HTMLElement {
  const ponto = document.createElement('div');
  ponto.className = 'mapa-voce';
  ponto.title = 'Você';
  return ponto;
}

function elementoDoMarcado(): HTMLElement {
  const marca = document.createElement('div');
  marca.className = 'mapa-marcado';
  const rotulo = document.createElement('span');
  rotulo.className = 'mapa-marcado-rotulo';
  rotulo.textContent = 'Saindo daqui';
  const pino = document.createElement('span');
  pino.className = 'mapa-marcado-pino';
  marca.append(rotulo, pino);
  const externo = document.createElement('div');
  externo.append(marca);
  return externo;
}

export function Mapa({
  voce,
  pinos = [],
  selecionado,
  aoSelecionar,
  aoClicar,
  marcado,
  rotulo,
  className,
}: PropsDoMapa) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const aoClicarAtual = useRef(aoClicar);
  const aoSelecionarAtual = useRef(aoSelecionar);

  useEffect(() => {
    aoClicarAtual.current = aoClicar;
    aoSelecionarAtual.current = aoSelecionar;
  });

  useEffect(() => {
    if (!caixa.current) return;
    const centro = voce ?? marcado ?? CENTRO_DA_CIDADE;
    const criado = new maplibregl.Map({
      container: caixa.current,
      style: ESTILO_DO_MAPA,
      center: [centro.lon, centro.lat],
      zoom: 13,
      attributionControl: { compact: true },
    });
    criado.on('click', (evento: maplibregl.MapMouseEvent) => {
      aoClicarAtual.current?.({ lat: evento.lngLat.lat, lon: evento.lngLat.lng });
    });
    mapa.current = criado;
    return () => {
      criado.remove();
      mapa.current = null;
    };
    // O mapa é criado uma vez; posições e pinos mudam nos efeitos abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const atual = mapa.current;
    if (!atual) return;
    const marcadores: maplibregl.Marker[] = [];
    if (voce) {
      marcadores.push(
        new maplibregl.Marker({ element: elementoDoVoce() })
          .setLngLat([voce.lon, voce.lat])
          .addTo(atual),
      );
    }
    if (marcado) {
      marcadores.push(
        new maplibregl.Marker({ element: elementoDoMarcado(), anchor: 'bottom' })
          .setLngLat([marcado.lon, marcado.lat])
          .addTo(atual),
      );
    }
    pinos.forEach((pino, indice) => {
      // O MapLibre escreve o próprio transform no elemento do marcador: a gota vai dentro dele.
      const lugar = document.createElement('div');
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = pino.id === selecionado ? 'mapa-pino mapa-pino-ativo' : 'mapa-pino';
      botao.setAttribute('aria-label', pino.nome);
      const numero = document.createElement('span');
      numero.textContent = String(indice + 1);
      botao.append(numero);
      botao.addEventListener('click', (evento) => {
        evento.stopPropagation();
        aoSelecionarAtual.current?.(pino.id);
      });
      lugar.append(botao);
      marcadores.push(
        new maplibregl.Marker({ element: lugar, anchor: 'bottom' })
          .setLngLat([pino.lon, pino.lat])
          .addTo(atual),
      );
    });
    return () => {
      for (const marcador of marcadores) marcador.remove();
    };
  }, [voce, marcado, pinos, selecionado]);

  // Enquadra os lugares e a pessoa quando a lista muda.
  useEffect(() => {
    const atual = mapa.current;
    if (!atual) return;
    const pontos = [...pinos, ...(voce ? [voce] : [])];
    const [primeiro] = pontos;
    if (!primeiro) return;
    if (pontos.length === 1) {
      atual.jumpTo({ center: [primeiro.lon, primeiro.lat] });
      return;
    }
    const limites = new maplibregl.LngLatBounds(
      [primeiro.lon, primeiro.lat],
      [primeiro.lon, primeiro.lat],
    );
    for (const p of pontos) limites.extend([p.lon, p.lat]);
    atual.fitBounds(limites, { padding: 56, maxZoom: 15, duration: 0 });
  }, [pinos, voce]);

  return (
    <div className={`mapa ${className ?? ''}`}>
      <div ref={caixa} className="mapa-tela" role="region" aria-label={rotulo} />
      <div className="mapa-zoom">
        <button type="button" aria-label="Aproximar" onClick={() => mapa.current?.zoomIn()}>
          +
        </button>
        <button type="button" aria-label="Afastar" onClick={() => mapa.current?.zoomOut()}>
          −
        </button>
      </div>
    </div>
  );
}
