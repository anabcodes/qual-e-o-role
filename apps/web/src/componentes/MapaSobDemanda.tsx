import { type ComponentProps, lazy, Suspense } from 'react';

// O MapLibre é a maior parte do site: ele só é baixado quando um mapa aparece.
const MapaReal = lazy(() => import('./Mapa.js').then((m) => ({ default: m.Mapa })));

export function Mapa(props: ComponentProps<typeof MapaReal>) {
  return (
    <Suspense fallback={<div className={`mapa ${props.className ?? ''}`} aria-busy="true" />}>
      <MapaReal {...props} />
    </Suspense>
  );
}
