import { type Cidade, distanciaKm, type Lugar, normalizar } from './cidade.js';
import {
  type Categoria,
  type Companhia,
  type Periodo,
  type TipoDeLugar,
  TIPOS,
  tipoPorId,
} from './tipos.js';

/** Como a pessoa vai: define o raio da busca (RF-12). */
export const RAIO_POR_MODO = { a_pe: 2, bicicleta: 5, carro: 10 } as const;
export type Modo = keyof typeof RAIO_POR_MODO;

/** Aviso de todo cartão: o banco não tem horário de funcionamento (RF-15). */
export const AVISO_HORARIO = 'confirme o horário';

export interface Posicao {
  lat: number;
  lon: number;
}

export interface Contexto {
  posicao: Posicao;
  /** Sem modo informado, o padrão é a pé (RF-03). */
  modo?: Modo;
  periodo?: Periodo;
  companhia?: Companhia;
  /** Grupo grande favorece lugares que comportam mais gente (RF-14). */
  grupoGrande?: boolean;
}

export interface FiltroDeBusca extends Contexto {
  tipos?: readonly string[];
  categoria?: Categoria;
  limite?: number;
}

export interface Resultado {
  id: string;
  nome: string;
  tipo: string;
  nomeDoTipo: string;
  lat: number;
  lon: number;
  /** Rua e número, quando o Overture tem (M4). */
  endereco?: string;
  /** Em linha reta, com uma casa decimal (RF-13). */
  distanciaKm: number;
  arLivre: boolean;
  horario: typeof AVISO_HORARIO;
  fontes: Lugar['fontes'];
}

const LIMITE_PADRAO = 10;

/** O período do dia num horário de Campo Grande (UTC−4, sem horário de verão). */
export function periodoDe(data: Date, fuso = 'America/Campo_Grande'): Periodo {
  const hora = Number(
    new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: fuso }).format(
      data,
    ),
  );
  if (hora >= 6 && hora < 12) return 'manha';
  if (hora >= 12 && hora < 18) return 'tarde';
  return 'noite';
}

/** Lugares do tipo pedido no raio do modo, ordenados pelas regras da tabela (RF-12 a RF-15). */
export function buscarLugares(cidade: Cidade, filtro: FiltroDeBusca): Resultado[] {
  const raio = RAIO_POR_MODO[filtro.modo ?? 'a_pe'];
  const tiposAceitos = tiposDoFiltro(filtro);

  const candidatos: { resultado: Resultado; pontos: number }[] = [];
  for (const lugar of cidade.lugares) {
    const tipo = tiposAceitos.get(lugar.tipo);
    if (!tipo || !permitido(tipo, filtro)) continue;
    const distancia = distanciaKm(filtro.posicao, lugar);
    if (distancia > raio) continue;
    candidatos.push({
      resultado: paraResultado(lugar, tipo, distancia),
      pontos: pontuar(tipo, filtro) - (distancia / raio) * 2,
    });
  }

  return candidatos
    .sort((a, b) => b.pontos - a.pontos || a.resultado.distanciaKm - b.resultado.distanciaKm)
    .slice(0, filtro.limite ?? LIMITE_PADRAO)
    .map((c) => c.resultado);
}

export type Localizacao =
  | { status: 'um'; lugar: Resultado }
  | { status: 'varios'; opcoes: Resultado[] }
  | { status: 'nenhum' };

const MAXIMO_DE_OPCOES = 5;

/**
 * Procura a posição pelo nome de um lugar da cidade ("perto do Ibirapuera", RF-10). Nunca
 * chuta: com mais de um lugar possível, devolve as opções para a pessoa escolher.
 */
export function localizarPorNome(cidade: Cidade, texto: string): Localizacao {
  const busca = normalizar(texto);
  if (busca.length < 3) return { status: 'nenhum' };

  const exatos: Lugar[] = [];
  const parciais: Lugar[] = [];
  for (const lugar of cidade.lugares) {
    const nome = normalizar(lugar.nome);
    if (nome === busca) exatos.push(lugar);
    else if (nome.includes(busca)) parciais.push(lugar);
  }

  // O mesmo lugar pode ter vários pontos (por exemplo, as entradas de um parque): conta como um.
  const vistos = new Set<string>();
  const achados = (exatos.length > 0 ? exatos : parciais).filter((lugar) => {
    const chave = `${normalizar(lugar.nome)}|${lugar.tipo}`;
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
  // Um tipo fora da tabela (arquivo de cidade antigo) é ignorado, como na busca.
  const resultados = achados
    .flatMap((lugar) => {
      const tipo = tipoPorId(lugar.tipo);
      return tipo ? [paraResultado(lugar, tipo, 0)] : [];
    })
    .slice(0, MAXIMO_DE_OPCOES);

  const [unico] = resultados;
  if (resultados.length === 1 && unico) return { status: 'um', lugar: unico };
  if (resultados.length === 0) return { status: 'nenhum' };
  return { status: 'varios', opcoes: resultados };
}

/** Fração dos tipos mais raros da cidade que entram no sorteio do "Me surpreenda". */
const FRACAO_RARA = 1 / 3;

/**
 * "Me surpreenda" (RF-16): sorteia, dentro do raio, um lugar de um tipo raro na cidade.
 * Raro é estar entre o terço de tipos com menos lugares na cidade toda.
 * @param sortear devolve um número em [0, 1); nos testes, um valor fixo.
 */
export function meSurpreenda(
  cidade: Cidade,
  contexto: Contexto,
  sortear: () => number = Math.random,
  /** Lugares que só entram se não houver outro, como os "Já fui" da pessoa (M10). */
  evitar: ReadonlySet<string> = new Set(),
): Resultado | undefined {
  const contagem = new Map<string, number>();
  for (const lugar of cidade.lugares) {
    contagem.set(lugar.tipo, (contagem.get(lugar.tipo) ?? 0) + 1);
  }

  const proximos = buscarLugares(cidade, { ...contexto, limite: Number.MAX_SAFE_INTEGER });
  const tiposPerto = [...new Set(proximos.map((r) => r.tipo))].sort(
    (a, b) => (contagem.get(a) ?? 0) - (contagem.get(b) ?? 0),
  );
  const raros = new Set(
    tiposPerto.slice(0, Math.max(1, Math.ceil(tiposPerto.length * FRACAO_RARA))),
  );
  const dosRaros = proximos.filter((r) => raros.has(r.tipo));
  const novos = dosRaros.filter((r) => !evitar.has(r.id));
  const sorteaveis = novos.length > 0 ? novos : dosRaros;

  return sorteaveis[Math.min(Math.floor(sortear() * sorteaveis.length), sorteaveis.length - 1)];
}

function tiposDoFiltro(filtro: FiltroDeBusca): Map<string, TipoDeLugar> {
  const selecionados = TIPOS.filter(
    (t) =>
      (filtro.tipos === undefined || filtro.tipos.includes(t.id)) &&
      (filtro.categoria === undefined || t.categorias.includes(filtro.categoria)),
  );
  return new Map(selecionados.map((t) => [t.id, t]));
}

/** Com crianças, saem bar, balada e outros tipos só para adultos (RF-14). */
function permitido(tipo: TipoDeLugar, contexto: Contexto): boolean {
  return !(contexto.companhia === 'familia' && tipo.soAdultos);
}

function pontuar(tipo: TipoDeLugar, contexto: Contexto): number {
  let pontos = 0;
  if (contexto.periodo) pontos += tipo.periodos.includes(contexto.periodo) ? 3 : -5;
  if (contexto.companhia && tipo.boaPara.includes(contexto.companhia)) pontos += 2;
  if (contexto.grupoGrande === true) pontos += tipo.grupoGrande ? 1 : -1;
  return pontos;
}

function paraResultado(lugar: Lugar, tipo: TipoDeLugar, distancia: number): Resultado {
  return {
    id: lugar.id,
    nome: lugar.nome,
    tipo: tipo.id,
    nomeDoTipo: tipo.nome,
    lat: lugar.lat,
    lon: lugar.lon,
    ...(lugar.endereco !== undefined && { endereco: lugar.endereco }),
    distanciaKm: Math.round(distancia * 10) / 10,
    arLivre: tipo.arLivre,
    horario: AVISO_HORARIO,
    fontes: lugar.fontes,
  };
}

/** Até onde um lugar conta como "perto" para dar nome à posição da pessoa (M3). */
export const RAIO_DO_NOME_KM = 1;

/**
 * O lugar conhecido mais perto de uma posição, até `raioKm`: dá nome à posição na tela ("Você
 * está perto de …"). Só lugares com tipo da tabela, como na busca.
 */
export function lugarMaisPerto(
  cidade: Cidade,
  posicao: Posicao,
  raioKm = RAIO_DO_NOME_KM,
): Resultado | undefined {
  let melhor: { lugar: Lugar; tipo: TipoDeLugar; distancia: number } | undefined;
  for (const lugar of cidade.lugares) {
    const distancia = distanciaKm(posicao, lugar);
    if (distancia > raioKm || (melhor && distancia >= melhor.distancia)) continue;
    const tipo = tipoPorId(lugar.tipo);
    if (tipo) melhor = { lugar, tipo, distancia };
  }
  return melhor && paraResultado(melhor.lugar, melhor.tipo, melhor.distancia);
}

/** Um lugar pelo id, em qualquer cidade coberta (M6: salvar em Meus lugares). */
export function lugarPorId(cidades: readonly Cidade[], id: string): Resultado | undefined {
  for (const cidade of cidades) {
    const lugar = cidade.lugares.find((l) => l.id === id);
    const tipo = lugar && tipoPorId(lugar.tipo);
    if (lugar && tipo) return paraResultado(lugar, tipo, 0);
  }
  return undefined;
}
