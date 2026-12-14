import { NOME_DA_CIDADE } from './regiao.js';

/**
 * Links para o Google Maps pelo Maps URLs (M4). Não pede chave, conta nem cobrança, e linkar
 * com texto ou botão não pede permissão
 * (https://developers.google.com/maps/documentation/urls/get-started). Só montamos o endereço
 * do link: nada sai do app até a pessoa tocar nele.
 */
export interface LugarNoMaps {
  nome: string;
  endereco?: string | undefined;
}

/** "Campo Grande (MS)" vira "Campo Grande - MS", como o Maps entende melhor. */
const CIDADE = NOME_DA_CIDADE.replace(/\s*\(([^)]+)\)$/, ' - $1');

/** "Ver no Maps": a busca pelo nome, o endereço e a cidade abre a ficha do lugar no Google. */
export function verNoMaps({ nome, endereco }: LugarNoMaps): string {
  const consulta = [nome, endereco, CIDADE].filter((p) => p !== undefined && p !== '').join(', ');
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: consulta }).toString()}`;
}
