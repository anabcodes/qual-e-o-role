import type { Repositorio } from '../banco/repositorio.js';
import type { ClienteIbge } from '../integracoes/ibge.js';
import { cidadeId } from './cadastro.js';

/** As 27 capitais (nome e UF). Coordenadas e código oficial vêm do IBGE na carga. */
export const CAPITAIS: readonly { nome: string; uf: string }[] = [
  { nome: 'Rio Branco', uf: 'AC' },
  { nome: 'Maceió', uf: 'AL' },
  { nome: 'Macapá', uf: 'AP' },
  { nome: 'Manaus', uf: 'AM' },
  { nome: 'Salvador', uf: 'BA' },
  { nome: 'Fortaleza', uf: 'CE' },
  { nome: 'Brasília', uf: 'DF' },
  { nome: 'Vitória', uf: 'ES' },
  { nome: 'Goiânia', uf: 'GO' },
  { nome: 'São Luís', uf: 'MA' },
  { nome: 'Cuiabá', uf: 'MT' },
  { nome: 'Campo Grande', uf: 'MS' },
  { nome: 'Belo Horizonte', uf: 'MG' },
  { nome: 'Belém', uf: 'PA' },
  { nome: 'João Pessoa', uf: 'PB' },
  { nome: 'Curitiba', uf: 'PR' },
  { nome: 'Recife', uf: 'PE' },
  { nome: 'Teresina', uf: 'PI' },
  { nome: 'Rio de Janeiro', uf: 'RJ' },
  { nome: 'Natal', uf: 'RN' },
  { nome: 'Porto Alegre', uf: 'RS' },
  { nome: 'Porto Velho', uf: 'RO' },
  { nome: 'Boa Vista', uf: 'RR' },
  { nome: 'Florianópolis', uf: 'SC' },
  { nome: 'São Paulo', uf: 'SP' },
  { nome: 'Aracaju', uf: 'SE' },
  { nome: 'Palmas', uf: 'TO' },
];

/** A cidade é uma das 27 capitais? */
export function ehCapital(nome: string, uf: string): boolean {
  const id = cidadeId(nome, uf);
  return CAPITAIS.some((c) => cidadeId(c.nome, c.uf) === id);
}

/** Cadastra pelo IBGE as capitais que ainda não estão no banco. Falha de uma não para as outras. */
export async function garantirCapitais(
  repo: Repositorio,
  ibge: Pick<ClienteIbge, 'municipio'>,
  log: (mensagem: string) => void = console.warn,
): Promise<void> {
  const existentes = new Map((await repo.listarCidades()).map((c) => [c.id, c]));
  for (const capital of CAPITAIS) {
    const id = cidadeId(capital.nome, capital.uf);
    const existente = existentes.get(id);
    if (existente) {
      // Cadastrada sob demanda antes da carga: passa a ser tratada como capital.
      if (!existente.capital) await repo.salvarCidade({ ...existente, capital: true });
      continue;
    }
    try {
      const m = await ibge.municipio(capital.nome, capital.uf);
      await repo.salvarCidade({
        id,
        nome: m.nome,
        uf: m.uf,
        lat: m.lat,
        lon: m.lon,
        capital: true,
        viatorDestinoId: null,
        ultimaConsulta: null,
      });
    } catch (erro) {
      log(`capital ${id} não cadastrada: ${erro instanceof Error ? erro.message : String(erro)}`);
    }
  }
}
