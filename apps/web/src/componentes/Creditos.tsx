import { consultadoEm } from '../formatos.js';
import type { Credito } from '../tipos.js';

/** Só links http(s): um dado de fora nunca vira um link `javascript:`. */
export function linkSeguro(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  try {
    const { protocol } = new URL(url);
    return protocol === 'https:' || protocol === 'http:' ? url : undefined;
  } catch {
    return undefined;
  }
}

/** Os créditos de um dado comprado, como o seller os mandou (RF-37), e o horário da consulta. */
export function Creditos({ creditos, em }: { creditos: readonly Credito[]; em?: string }) {
  return (
    <ul className="creditos">
      {creditos.map((credito) => {
        const url = linkSeguro(credito.url);
        return (
          <li key={`${credito.fonte}-${credito.url}`}>
            {url ? (
              <a href={url} target="_blank" rel="noopener noreferrer">
                {credito.fonte}
              </a>
            ) : (
              credito.fonte
            )}{' '}
            · {credito.licenca}
            {credito.aviso !== undefined && <> · {credito.aviso}</>}
          </li>
        );
      })}
      {em !== undefined && <li>Consultado em {consultadoEm(em)}</li>}
    </ul>
  );
}
