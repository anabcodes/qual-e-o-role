import { gunzipSync, gzipSync } from 'node:zlib';
import type { Cidade } from './cidade.js';

/** Arquivo de uma cidade: JSON comprimido com gzip (RF-17). */
export function nomeDoArquivo(cidadeId: string): string {
  return `${cidadeId}.json.gz`;
}

export function gravarCidade(cidade: Cidade): Buffer {
  return gzipSync(JSON.stringify(cidade), { level: 9 });
}

/** Lê e confere o formato do arquivo. Um arquivo fora do formato vira erro, nunca dado inventado. */
export function lerCidade(conteudo: Uint8Array): Cidade {
  const dado: unknown = JSON.parse(gunzipSync(conteudo).toString('utf8'));
  if (!ehCidade(dado)) throw new Error('Arquivo de cidade em formato inesperado');
  return dado;
}

function ehCidade(dado: unknown): dado is Cidade {
  if (typeof dado !== 'object' || dado === null) return false;
  const c = dado as Partial<Cidade>;
  return (
    typeof c.id === 'string' &&
    typeof c.nome === 'string' &&
    typeof c.versaoOverture === 'string' &&
    typeof c.atribuicao === 'string' &&
    Array.isArray(c.lugares) &&
    c.lugares.every(
      (l) =>
        typeof l.id === 'string' &&
        typeof l.nome === 'string' &&
        typeof l.tipo === 'string' &&
        Number.isFinite(l.lat) &&
        Number.isFinite(l.lon) &&
        (l.endereco === undefined || typeof l.endereco === 'string') &&
        Array.isArray(l.fontes),
    )
  );
}
