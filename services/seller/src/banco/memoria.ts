import { closeSync, fstatSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import type { Atracao, Cidade, Fonte, Ponto, Repositorio } from './repositorio.js';

interface Estado {
  cidades: Record<string, Cidade>;
  atracoes: Record<string, Atracao>;
  pontos: Record<string, Ponto>;
  cache: Record<string, { valor: unknown; expiraEm: string }>;
  cotas: Record<string, number>;
  cargas: Partial<Record<Fonte, string>>;
}

const vazio = (): Estado => ({
  cidades: {},
  atracoes: {},
  pontos: {},
  cache: {},
  cotas: {},
  cargas: {},
});

/**
 * Banco para rodar localmente, sem AWS. Com `arquivo`, guarda o estado num JSON (fora do Git)
 * para a carga local e o servidor local enxergarem os mesmos dados reais.
 */
export class RepositorioMemoria implements Repositorio {
  private estadoEmMemoria: Estado = vazio();
  private lidoEm = 0;

  constructor(private readonly arquivo?: string) {}

  /** Relê o arquivo se outro processo (ex.: a carga local) o mudou desde a última leitura. */
  private get estado(): Estado {
    if (this.arquivo) {
      // Abre uma vez e usa o mesmo descritor para a data e o conteúdo: o arquivo não troca entre
      // a checagem e a leitura (CodeQL js/file-system-race).
      let fd: number;
      try {
        fd = openSync(this.arquivo, 'r');
      } catch {
        return this.estadoEmMemoria; // ainda não existe: nada gravado
      }
      try {
        const modificado = fstatSync(fd).mtimeMs;
        if (modificado > this.lidoEm) {
          this.estadoEmMemoria = {
            ...vazio(),
            ...(JSON.parse(readFileSync(fd, 'utf8')) as Partial<Estado>),
          };
          this.lidoEm = modificado;
        }
      } finally {
        closeSync(fd);
      }
    }
    return this.estadoEmMemoria;
  }

  private set estado(novo: Estado) {
    this.estadoEmMemoria = novo;
  }

  private salvar(): Promise<void> {
    if (this.arquivo) {
      const fd = openSync(this.arquivo, 'w');
      try {
        writeFileSync(fd, JSON.stringify(this.estadoEmMemoria));
        this.lidoEm = fstatSync(fd).mtimeMs;
      } finally {
        closeSync(fd);
      }
    }
    return Promise.resolve();
  }

  listarCidades(): Promise<Cidade[]> {
    return Promise.resolve(Object.values(this.estado.cidades));
  }
  obterCidade(id: string): Promise<Cidade | null> {
    return Promise.resolve(this.estado.cidades[id] ?? null);
  }
  salvarCidade(cidade: Cidade): Promise<void> {
    this.estado.cidades[cidade.id] = cidade;
    return this.salvar();
  }
  removerCidade(id: string): Promise<void> {
    this.estado.cidades = filtrar(this.estado.cidades, (c) => c.id !== id);
    this.estado.atracoes = filtrar(this.estado.atracoes, (a) => a.cidadeId !== id);
    this.estado.pontos = filtrar(this.estado.pontos, (p) => p.cidadeId !== id);
    return this.salvar();
  }

  listarAtracoes(cidadeId: string): Promise<Atracao[]> {
    return Promise.resolve(
      Object.values(this.estado.atracoes).filter((a) => a.cidadeId === cidadeId),
    );
  }
  obterAtracao(codigo: string): Promise<Atracao | null> {
    return Promise.resolve(this.estado.atracoes[codigo] ?? null);
  }
  salvarAtracao(atracao: Atracao): Promise<void> {
    this.estado.atracoes[atracao.codigo] = atracao;
    return this.salvar();
  }

  listarPontos(cidadeId: string): Promise<Ponto[]> {
    return Promise.resolve(
      Object.values(this.estado.pontos).filter((p) => p.cidadeId === cidadeId),
    );
  }
  obterPonto(id: string): Promise<Ponto | null> {
    return Promise.resolve(this.estado.pontos[id] ?? null);
  }
  substituirPontos(cidadeId: string, pontos: Ponto[]): Promise<void> {
    this.estado.pontos = {
      ...filtrar(this.estado.pontos, (p) => p.cidadeId !== cidadeId),
      ...Object.fromEntries(pontos.map((p) => [p.id, p])),
    };
    return this.salvar();
  }

  lerCache(chave: string, agora: Date): Promise<unknown> {
    const item = this.estado.cache[chave];
    return Promise.resolve(item && new Date(item.expiraEm) > agora ? item.valor : undefined);
  }
  gravarCache(chave: string, valor: unknown, expiraEm: Date): Promise<void> {
    this.estado.cache[chave] = { valor, expiraEm: expiraEm.toISOString() };
    return this.salvar();
  }

  async consumirCota(chave: string, limite: number): Promise<boolean> {
    const atual = this.estado.cotas[chave] ?? 0;
    if (atual >= limite) return false;
    this.estado.cotas[chave] = atual + 1;
    await this.salvar();
    return true;
  }

  registrarCarga(fonte: Fonte, quando: string): Promise<void> {
    this.estado.cargas[fonte] = quando;
    return this.salvar();
  }
  ultimaCarga(fonte: Fonte): Promise<string | null> {
    return Promise.resolve(this.estado.cargas[fonte] ?? null);
  }
}

function filtrar<T>(registro: Record<string, T>, manter: (item: T) => boolean): Record<string, T> {
  return Object.fromEntries(Object.entries(registro).filter(([, item]) => manter(item)));
}
