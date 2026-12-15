import type { IdDaOferta } from './ferramentas.js';

/**
 * Um passo do agente, para a tela mostrar enquanto a tarefa roda (M17). O texto é escrito pelo
 * código, a partir da ferramenta chamada e do resultado dela; o modelo não escreve nada aqui.
 */
export interface Passo {
  texto: string;
  estado: 'andamento' | 'feito' | 'bloqueado';
}

/** Passos guardados por tarefa: o limite de chamadas de ferramentas já fica abaixo disso. */
export const MAXIMO_DE_PASSOS = 20;

const OFERTAS: Record<IdDaOferta, { artigo: string; nome: string }> = {
  ficha: { artigo: 'a', nome: 'Ficha' },
  guia: { artigo: 'o', nome: 'Guia' },
  clima: { artigo: 'o', nome: 'Clima e céu' },
};

const COMPRAS: Record<string, IdDaOferta> = {
  comprar_ficha: 'ficha',
  comprar_guia: 'guia',
  comprar_clima: 'clima',
};

/** O que cada ferramenta grátis mostra: enquanto roda e depois. */
const GRATIS: Record<string, { agora: string; feito: string }> = {
  buscar_lugares: { agora: 'Procurando lugares perto', feito: 'Procurei lugares perto' },
  me_surpreenda: { agora: 'Sorteando um rolê diferente', feito: 'Sorteei um rolê diferente' },
  localizar_por_nome: {
    agora: 'Procurando o lugar pelo nome',
    feito: 'Procurei o lugar pelo nome',
  },
  ver_catalogo: { agora: 'Vendo o que dá para comprar', feito: 'Vi o que dá para comprar' },
  mostrar_lugares: { agora: 'Separando as melhores opções', feito: 'Separei as melhores opções' },
  perguntar: { agora: 'Preparando uma pergunta', feito: 'Preparei uma pergunta' },
};

/** "o Guia do Parque X", "a Ficha do Bar Y" ou "o Clima e céu" (sem lugar, da região). */
function dado(oferta: IdDaOferta, lugar: string | undefined, comArtigo: boolean): string {
  const { artigo, nome } = OFERTAS[oferta];
  const base = comArtigo ? `${artigo} ${nome}` : nome;
  if (lugar === undefined) return base;
  return oferta === 'clima' ? `${base} perto de ${lugar}` : `${base} de ${lugar}`;
}

const valorNaTela = (valor: string) => valor.replace('.', ',');

/** O texto do passo enquanto a ferramenta roda, ou undefined se ela não vira passo. */
export function passoAoChamar(ferramenta: string, lugar?: string): string | undefined {
  const oferta = COMPRAS[ferramenta];
  if (oferta) return `Comprando ${dado(oferta, lugar, true)}`;
  return GRATIS[ferramenta]?.agora;
}

/** O resultado de uma compra, como a ferramenta devolve ao modelo. */
interface ResultadoDaCompra {
  estado?: unknown;
  valor?: unknown;
  motivo?: unknown;
}

/** O texto e o estado do passo quando a ferramenta termina. */
export function passoAoTerminar(
  ferramenta: string,
  resultado: unknown,
  lugar?: string,
): Omit<Passo, 'estado'> & { estado: 'feito' | 'bloqueado' } {
  const oferta = COMPRAS[ferramenta];
  if (!oferta) {
    return { texto: GRATIS[ferramenta]?.feito ?? 'Pronto', estado: 'feito' };
  }
  const compra = (
    typeof resultado === 'object' && resultado !== null ? resultado : {}
  ) as ResultadoDaCompra;
  const comArtigo = dado(oferta, lugar, true);
  const semArtigo = dado(oferta, lugar, false);
  switch (compra.estado) {
    case 'comprado':
      return {
        texto:
          typeof compra.valor === 'string'
            ? `Comprei ${comArtigo} (${valorNaTela(compra.valor)})`
            : `Comprei ${comArtigo}`,
        estado: 'feito',
      };
    case 'ja_comprado':
      return { texto: `Usei ${comArtigo} que já tinha`, estado: 'feito' };
    case 'sem_informacao':
      return { texto: `${semArtigo}: a fonte não tem informação`, estado: 'feito' };
    case 'bloqueado': {
      const motivo = typeof compra.motivo === 'string' ? compra.motivo : '';
      const porque = motivo.startsWith('Teto')
        ? ': passaria do teto'
        : motivo.startsWith('Cota')
          ? ': passaria da cota de hoje'
          : '';
      return { texto: `Não comprei ${comArtigo}${porque}`, estado: 'bloqueado' };
    }
    default:
      return { texto: `Não deu para comprar ${comArtigo}`, estado: 'bloqueado' };
  }
}

/**
 * Os passos de uma tarefa. Cada mudança é gravada em seguida, uma gravação de cada vez: se
 * outra chega no meio, a próxima leva a lista mais nova. Uma falha só vai para o log, e a
 * tarefa continua.
 */
export class Progresso {
  private readonly passos: (Passo & { id: string })[] = [];
  private gravando: Promise<void> | undefined;
  private sujo = false;

  constructor(
    private readonly gravar: (passos: Passo[]) => Promise<void>,
    private readonly tarefaId = '',
  ) {}

  iniciar(id: string, texto: string): void {
    if (this.passos.length >= MAXIMO_DE_PASSOS || this.passos.some((p) => p.id === id)) return;
    this.passos.push({ id, texto, estado: 'andamento' });
    this.avisar();
  }

  terminar(id: string, passo: Passo): void {
    const atual = this.passos.find((p) => p.id === id);
    if (!atual) return;
    atual.texto = passo.texto;
    atual.estado = passo.estado;
    this.avisar();
  }

  lista(): Passo[] {
    return this.passos.map(({ texto, estado }) => ({ texto, estado }));
  }

  /** Espera a última gravação, para nada chegar depois da resposta. */
  async esperar(): Promise<void> {
    await this.gravando;
  }

  private avisar(): void {
    this.sujo = true;
    this.gravando ??= this.esvaziar();
  }

  private async esvaziar(): Promise<void> {
    while (this.sujo) {
      this.sujo = false;
      try {
        await this.gravar(this.lista());
      } catch (erro) {
        console.error(
          JSON.stringify({
            evento: 'passos_nao_gravados',
            tarefaId: this.tarefaId,
            erro: erro instanceof Error ? erro.name : 'desconhecido',
          }),
        );
      }
    }
    this.gravando = undefined;
  }
}
