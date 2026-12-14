import { useEffect, useState } from 'react';

/** A partir daqui, o mapa fica ao lado da conversa (design desktop); abaixo, dentro dela. */
export const CONSULTA_DA_TELA_LARGA = '(min-width: 1024px)';

export function useTelaLarga(): boolean {
  const consultar = () =>
    typeof window.matchMedia === 'function' && window.matchMedia(CONSULTA_DA_TELA_LARGA).matches;
  const [larga, setLarga] = useState(consultar);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const consulta = window.matchMedia(CONSULTA_DA_TELA_LARGA);
    const mudou = () => {
      setLarga(consulta.matches);
    };
    consulta.addEventListener('change', mudou);
    return () => {
      consulta.removeEventListener('change', mudou);
    };
  }, []);
  return larga;
}
