import type { Cache, ItemDeCache } from './cache.js';

/** A fonte respondeu com erro ou não respondeu a tempo: a rota responde 502 e não cobra. */
export class ErroDeFonte extends Error {
  constructor(
    readonly url: string,
    readonly status?: number,
  ) {
    super(
      `A fonte não respondeu como esperado (${status ? `HTTP ${status.toString()}` : 'sem resposta'}).`,
    );
    this.name = 'ErroDeFonte';
  }
}

export interface OpcoesDoCliente {
  userAgent: string;
  cache: Cache;
  fetch?: typeof fetch;
  agora?: () => number;
  /** Validade quando a fonte não manda `Expires` (Wikimedia). */
  validadePadraoMs?: number;
  timeoutMs?: number;
}

const UM_DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Cliente HTTP das fontes, com o User-Agent do app e o cache dos termos (RNF-04): usa a resposta
 * guardada enquanto vale (`Expires`) e, depois, revalida com `If-Modified-Since`. As chamadas são
 * feitas uma de cada vez, como pede a Wikimedia.
 */
export class ClienteHttp {
  private readonly fetch: typeof fetch;
  private readonly agora: () => number;
  private readonly validadePadraoMs: number;
  private readonly timeoutMs: number;

  constructor(private readonly opcoes: OpcoesDoCliente) {
    this.fetch = opcoes.fetch ?? globalThis.fetch;
    this.agora = opcoes.agora ?? Date.now;
    this.validadePadraoMs = opcoes.validadePadraoMs ?? UM_DIA_MS;
    this.timeoutMs = opcoes.timeoutMs ?? 8000;
  }

  async json(url: string): Promise<unknown> {
    const guardado = await this.opcoes.cache.ler(url);
    if (guardado && guardado.validoAte > this.agora()) return JSON.parse(guardado.corpo);

    const cabecalhos: Record<string, string> = {
      'user-agent': this.opcoes.userAgent,
      accept: 'application/json',
    };
    if (guardado?.ultimaModificacao) cabecalhos['if-modified-since'] = guardado.ultimaModificacao;

    let resposta: Response;
    try {
      resposta = await this.fetch(url, {
        headers: cabecalhos,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new ErroDeFonte(url);
    }

    if (resposta.status === 304 && guardado) {
      await this.opcoes.cache.gravar({ ...guardado, validoAte: this.validade(resposta) });
      return JSON.parse(guardado.corpo);
    }
    if (!resposta.ok) throw new ErroDeFonte(url, resposta.status);

    const corpo = await resposta.text();
    let dados: unknown;
    try {
      dados = JSON.parse(corpo);
    } catch {
      throw new ErroDeFonte(url, resposta.status);
    }
    const ultimaModificacao = resposta.headers.get('last-modified');
    const item: ItemDeCache = {
      url,
      corpo,
      validoAte: this.validade(resposta),
      ...(ultimaModificacao ? { ultimaModificacao } : {}),
    };
    await this.opcoes.cache.gravar(item);
    return dados;
  }

  private validade(resposta: Response): number {
    const expires = Date.parse(resposta.headers.get('expires') ?? '');
    return Number.isNaN(expires) ? this.agora() + this.validadePadraoMs : expires;
  }
}
