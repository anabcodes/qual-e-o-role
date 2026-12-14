import { vi } from 'vitest';

/** O MapLibre precisa de WebGL, que o jsdom não tem: nos testes, um mapa falso guarda os eventos. */
export const mapas: MapaFalso[] = [];

export class MapaFalso {
  readonly eventos = new Map<string, (evento: unknown) => void>();
  readonly container: HTMLElement;
  zoomIn = vi.fn();
  zoomOut = vi.fn();
  jumpTo = vi.fn();
  fitBounds = vi.fn();
  remove = vi.fn();
  constructor(opcoes: { container: HTMLElement }) {
    this.container = opcoes.container;
    mapas.push(this);
  }
  on(nome: string, funcao: (evento: unknown) => void) {
    this.eventos.set(nome, funcao);
    return this;
  }
  clicar(lat: number, lng: number) {
    this.eventos.get('click')?.({ lngLat: { lat, lng } });
  }
}

class MarcadorFalso {
  private readonly elemento: HTMLElement;
  constructor(opcoes: { element: HTMLElement }) {
    this.elemento = opcoes.element;
  }
  setLngLat() {
    return this;
  }
  addTo(mapa: MapaFalso) {
    mapa.container.append(this.elemento);
    return this;
  }
  remove() {
    this.elemento.remove();
  }
}

class PopupFalso {
  private elemento?: HTMLElement;
  setLngLat() {
    return this;
  }
  setDOMContent(elemento: HTMLElement) {
    this.elemento = elemento;
    return this;
  }
  addTo(mapa: MapaFalso) {
    if (this.elemento) mapa.container.append(this.elemento);
    return this;
  }
  remove() {
    this.elemento?.remove();
  }
}

class LimitesFalsos {
  extend() {
    return this;
  }
}

export const maplibreFalso = {
  Map: MapaFalso,
  Marker: MarcadorFalso,
  Popup: PopupFalso,
  LngLatBounds: LimitesFalsos,
  setWorkerUrl: vi.fn(),
};
