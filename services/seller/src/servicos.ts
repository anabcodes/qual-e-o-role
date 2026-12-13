import {
  type ConsultaAgenda,
  type ConsultaBilheteria,
  type ConsultaClima,
  type ConsultaTrajeto,
  type Lugar,
  type Preco,
  ROTAS_PAGAS,
  type RespostaAgenda,
  type RespostaBilheteria,
  type RespostaClima,
  type Origem,
  type RespostaTrajeto,
} from '@roteiro/shared';
import type { Atracao, Cidade, Repositorio } from './banco/repositorio.js';
import { cadastrarAtracoes, cidadeId as gerarCidadeId } from './carga/cadastro.js';
import { ehCapital } from './carga/capitais.js';
import { aPartirDe, datasEntre, sessoesDoDia, totalDoGrupo } from './dominio/agenda.js';
import { climaTipico, diaDaPrevisao, DIAS_DE_PREVISAO } from './dominio/clima.js';
import { type Coordenadas, distanciaKm } from './dominio/geo.js';
import { emReais } from './dominio/moeda.js';
import { semDuplicarViator } from './dominio/pontos.js';
import { estimarTrajeto } from './dominio/trajeto.js';
import { ErroIntegracao } from './integracoes/http.js';
import type { ClienteIbge } from './integracoes/ibge.js';
import { ATRIBUICAO_OPEN_METEO, type ClienteOpenMeteo } from './integracoes/openmeteo.js';
import { ATRIBUICAO_OSM } from './integracoes/overpass.js';
import type { ClientePtax } from './integracoes/ptax.js';
import type { ClienteTomTom, RotaTomTom } from './integracoes/tomtom.js';
import { ATRIBUICAO_VIATOR, type AgendaViator, type ClienteViator } from './integracoes/viator.js';

/** Erro que vira resposta HTTP com status e mensagem para quem chamou. */
export class ErroDeEntrada extends Error {
  constructor(
    readonly status: 400 | 404 | 503,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = 'ErroDeEntrada';
  }
}

export interface DependenciasSeller {
  repo: Repositorio;
  /** null enquanto não houver chave: as rotas que dependem dela respondem 503. */
  viator: ClienteViator | null;
  tomtom: ClienteTomTom | null;
  openMeteo: ClienteOpenMeteo;
  ptax: ClientePtax;
  ibge: ClienteIbge;
  agora: () => Date;
  limiteDiarioTomTom: number;
  esperar?: (ms: number) => Promise<void>;
}

/** Janela da agenda (RF01) e prazo do cache permitido pela Viator Basic. */
export const DIAS_DE_AGENDA = 60;
export const CACHE_AGENDA_MS = 60 * 60 * 1000;
const DIA_MS = 86_400_000;
const AVISO_AGENDA = 'Disponibilidade no horário da consulta. Confirme antes de comprar.';
const AVISO_BILHETERIA = 'Preço estimado; confirmação na finalização da compra.';

interface AgendaGuardada {
  obtidoEm: string;
  agenda: AgendaViator;
}

/** Hoje no horário de Brasília (UTC−3), como AAAA-MM-DD. */
export function hojeEmBrasilia(agora: Date): string {
  return new Date(agora.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}
const somarDias = (data: string, dias: number): string =>
  new Date(new Date(`${data}T00:00:00Z`).getTime() + dias * DIA_MS).toISOString().slice(0, 10);

export class Seller {
  constructor(private readonly d: DependenciasSeller) {}

  private exigirViator(): ClienteViator {
    if (!this.d.viator) throw new ErroDeEntrada(503, 'Viator não configurada neste ambiente.');
    return this.d.viator;
  }

  /** Converte vários preços de uma moeda com uma única consulta à PTAX. */
  private async conversor(moeda: string): Promise<(valor: number) => Preco> {
    const um = await emReais(1, moeda, this.d.ptax, this.d.agora());
    return (valor) => ({
      valor: Math.round(valor * (moeda === 'BRL' ? 1 : um.valor) * 100) / 100,
      moeda: 'BRL',
      convertido: um.convertido,
    });
  }

  private async agendaAoVivo(codigo: string): Promise<AgendaGuardada> {
    const agora = this.d.agora();
    const guardada = {
      obtidoEm: agora.toISOString(),
      agenda: await this.exigirViator().agenda(codigo),
    };
    await this.d.repo.gravarCache(
      `agenda#${codigo}`,
      guardada,
      new Date(agora.getTime() + CACHE_AGENDA_MS),
    );
    return guardada;
  }

  private async agendaEmCache(codigo: string): Promise<AgendaGuardada | undefined> {
    return (await this.d.repo.lerCache(`agenda#${codigo}`, this.d.agora())) as
      AgendaGuardada | undefined;
  }

  /** RF01: sessões e preço "a partir de" por data, consultados na Viator (cache de até 1 h). */
  async agenda(c: ConsultaAgenda): Promise<RespostaAgenda> {
    const hoje = hojeEmBrasilia(this.d.agora());
    if (c.de < hoje || c.ate > somarDias(hoje, DIAS_DE_AGENDA)) {
      throw new ErroDeEntrada(
        400,
        `As datas devem estar entre hoje e os próximos ${String(DIAS_DE_AGENDA)} dias.`,
      );
    }
    const { obtidoEm, agenda } =
      (await this.agendaEmCache(c.atracao)) ?? (await this.agendaAoVivo(c.atracao));
    const preco = await this.conversor(agenda.currency);
    const dias = datasEntre(c.de, c.ate)
      .map((data) => ({
        data,
        sessoes: sessoesDoDia(agenda, data).map((s) => ({
          horario: s.horario,
          opcao: s.opcao,
          aPartirDe: preco(aPartirDe(s)),
        })),
      }))
      .filter((dia) => dia.sessoes.length > 0);
    return {
      atracao: c.atracao,
      dias,
      aviso: AVISO_AGENDA,
      fonte: 'viator',
      obtidoEm,
      atribuicao: ATRIBUICAO_VIATOR,
    };
  }

  /** RF02: sessões com vaga e total do grupo, na hora. Se a Viator falhar, usa o cache e avisa. */
  async bilheteria(c: ConsultaBilheteria): Promise<RespostaBilheteria> {
    let guardada: AgendaGuardada;
    let aviso = AVISO_BILHETERIA;
    try {
      guardada = await this.agendaAoVivo(c.atracao);
    } catch (erro) {
      const cache =
        erro instanceof ErroIntegracao ? await this.agendaEmCache(c.atracao) : undefined;
      if (!cache) throw erro;
      guardada = cache;
      aviso = `Não foi possível confirmar agora; agenda da consulta de ${cache.obtidoEm}. ${AVISO_BILHETERIA}`;
    }
    const preco = await this.conversor(guardada.agenda.currency);
    const sessoes = sessoesDoDia(guardada.agenda, c.data).flatMap((s) => {
      const total = totalDoGrupo(s, c.grupo);
      return total === null ? [] : [{ horario: s.horario, opcao: s.opcao, total: preco(total) }];
    });
    const atracao = await this.d.repo.obterAtracao(c.atracao);
    const link = atracao?.link ?? (await this.exigirViator().produto(c.atracao)).productUrl ?? null;
    return {
      atracao: c.atracao,
      data: c.data,
      grupo: c.grupo,
      sessoes,
      linkDeCompra: link,
      aviso,
      fonte: 'viator',
      obtidoEm: guardada.obtidoEm,
      atribuicao: ATRIBUICAO_VIATOR,
    };
  }

  private async coordenadas(lugar: string): Promise<Coordenadas> {
    if (lugar.startsWith('viator:')) {
      const a = await this.d.repo.obterAtracao(lugar.slice('viator:'.length));
      if (a?.lat == null || a.lon == null)
        throw new ErroDeEntrada(404, `Lugar sem localização: ${lugar}`);
      return { lat: a.lat, lon: a.lon };
    }
    if (lugar.startsWith('osm:')) {
      const p = await this.d.repo.obterPonto(lugar);
      if (!p) throw new ErroDeEntrada(404, `Lugar não encontrado: ${lugar}`);
      return { lat: p.lat, lon: p.lon };
    }
    const [lat = 0, lon = 0] = lugar.split(',').map(Number);
    return { lat, lon };
  }

  private async rotaTomTom(
    o: Coordenadas,
    d: Coordenadas,
    c: ConsultaTrajeto,
  ): Promise<RotaTomTom | null> {
    const tomtom = this.d.tomtom;
    if (!tomtom) return null;
    const cota = async (): Promise<boolean> =>
      this.d.repo.consumirCota(
        `tomtom#${hojeEmBrasilia(this.d.agora())}`,
        this.d.limiteDiarioTomTom,
      );
    const horario = { saida: c.saida, chegada: c.chegada };
    try {
      if (!(await cota())) return null;
      return await tomtom.rota(o, d, c.meio, horario);
    } catch (erro) {
      // Sem rota: tenta de novo com os pontos ajustados à via mais próxima (RF03).
      if (!(erro instanceof ErroIntegracao) || erro.status < 400 || erro.status >= 500) return null;
      try {
        if (!(await cota())) return null;
        const [o2, d2] = await Promise.all([tomtom.ajustarAVia(o), tomtom.ajustarAVia(d)]);
        if (!(await cota())) return null;
        return await tomtom.rota(o2, d2, c.meio, horario);
      } catch {
        return null;
      }
    }
  }

  /** RF03: sempre responde. TomTom quando possível; senão, a estimativa por linha reta. */
  async trajeto(c: ConsultaTrajeto): Promise<RespostaTrajeto> {
    const [origem, destino] = await Promise.all([
      this.coordenadas(c.origem),
      this.coordenadas(c.destino),
    ]);
    const agora = this.d.agora();
    const rota = await this.rotaTomTom(origem, destino, c);
    if (rota) {
      return {
        fonte: 'tomtom',
        meio: c.meio,
        duracaoMinutos: Math.max(1, Math.round(rota.segundos / 60)),
        distanciaKm: Math.round(rota.metros / 100) / 10,
        saida: rota.saida,
        chegada: rota.chegada,
        obtidoEm: agora.toISOString(),
        atribuicao: 'Rotas por TomTom',
      };
    }
    const estimativa = estimarTrajeto(origem, destino, c.meio);
    const duracaoMs = estimativa.duracaoMinutos * 60_000;
    const saida = c.chegada
      ? new Date(new Date(c.chegada).getTime() - duracaoMs)
      : new Date(c.saida ?? agora);
    return {
      fonte: 'estimativa',
      meio: c.meio,
      ...estimativa,
      saida: saida.toISOString(),
      chegada: new Date(saida.getTime() + duracaoMs).toISOString(),
      obtidoEm: agora.toISOString(),
      aviso: 'Tempo aproximado, sem dados de rota.',
    };
  }

  /** RF06: previsão até 15 dias; depois, o clima típico do mês pelo histórico dos últimos 5 anos. */
  async clima(c: ConsultaClima): Promise<RespostaClima> {
    const agora = this.d.agora();
    const hoje = hojeEmBrasilia(agora);
    if (c.data < hoje) throw new ErroDeEntrada(400, 'A data já passou.');
    const lat = Math.round(c.lat * 100) / 100;
    const lon = Math.round(c.lon * 100) / 100;
    const base = { data: c.data, fonte: 'open-meteo', atribuicao: ATRIBUICAO_OPEN_METEO };

    if (c.data <= somarDias(hoje, DIAS_DE_PREVISAO)) {
      const chave = `previsao#${String(lat)},${String(lon)}#${hoje}`;
      let guardada = (await this.d.repo.lerCache(chave, agora)) as
        | { obtidoEm: string; previsao: Awaited<ReturnType<ClienteOpenMeteo['previsao']>> }
        | undefined;
      if (!guardada) {
        guardada = {
          obtidoEm: agora.toISOString(),
          previsao: await this.d.openMeteo.previsao(lat, lon),
        };
        await this.d.repo.gravarCache(chave, guardada, new Date(agora.getTime() + 3_600_000));
      }
      const dia = diaDaPrevisao(guardada.previsao, c.data);
      if (dia) return { ...base, tipo: 'previsao', ...dia, obtidoEm: guardada.obtidoEm };
    }

    const mes = Number(c.data.slice(5, 7));
    const ano = Number(hoje.slice(0, 4));
    const chave = `tipico#${String(lat)},${String(lon)}#${String(mes)}#${String(ano)}`;
    let tipico = (await this.d.repo.lerCache(chave, agora)) as
      { obtidoEm: string; dia: NonNullable<ReturnType<typeof climaTipico>> } | undefined;
    if (!tipico) {
      const historico = await this.d.openMeteo.historico(
        lat,
        lon,
        `${String(ano - 5)}-01-01`,
        `${String(ano - 1)}-12-31`,
      );
      const dia = climaTipico(historico, mes);
      if (!dia) throw new ErroDeEntrada(503, 'Sem histórico de clima para este lugar.');
      tipico = { obtidoEm: agora.toISOString(), dia };
      await this.d.repo.gravarCache(chave, tipico, new Date(agora.getTime() + 30 * DIA_MS));
    }
    return {
      ...base,
      tipo: 'tipico',
      ...tipico.dia,
      obtidoEm: tipico.obtidoEm,
      aviso: 'Clima típico do mês, calculado pelo histórico dos últimos 5 anos.',
    };
  }

  private async lugaresDaCidade(cidade: Cidade): Promise<Lugar[]> {
    const [atracoes, pontos] = await Promise.all([
      this.d.repo.listarAtracoes(cidade.id),
      this.d.repo.listarPontos(cidade.id),
    ]);
    const moedas = [...new Set(atracoes.flatMap((a) => (a.aPartirDe ? [a.aPartirDe.moeda] : [])))];
    const conversores = new Map(
      await Promise.all(moedas.map(async (m) => [m, await this.conversor(m)] as const)),
    );
    const daViator = atracoes.map((a: Atracao): Lugar => ({
      id: `viator:${a.codigo}`,
      nome: a.nome,
      tipo: 'atração',
      etiqueta: 'viator',
      lat: a.lat,
      lon: a.lon,
      horario: null,
      link: a.link,
      aPartirDe: a.aPartirDe
        ? (conversores.get(a.aPartirDe.moeda)?.(a.aPartirDe.valor) ?? null)
        : null,
      bairro: null,
    }));
    const doOsm = semDuplicarViator(pontos, atracoes).map((p): Lugar => ({
      id: p.id,
      nome: p.nome,
      tipo: p.tipo,
      etiqueta: p.etiqueta,
      lat: p.lat,
      lon: p.lon,
      horario: p.horario ?? 'verifique o horário no local',
      link: p.site,
      aPartirDe: null,
      bairro: p.bairro,
    }));
    return [...daViator, ...doOsm];
  }

  /** Cidade fora do banco: cadastra pelo IBGE e busca as atrações na Viator na hora (RF08). */
  private async cidadeSobDemanda(id: string): Promise<Cidade> {
    const casamento = /^(.+)-([a-z]{2})$/.exec(id);
    if (!casamento)
      throw new ErroDeEntrada(400, 'Use o id da cidade no formato nome-uf, ex.: paraty-rj.');
    const [, nome = '', uf = ''] = casamento;
    let municipio;
    try {
      municipio = await this.d.ibge.municipio(nome.replaceAll('-', ' '), uf.toUpperCase());
    } catch (erro) {
      if (erro instanceof ErroIntegracao && erro.status === 404) {
        throw new ErroDeEntrada(404, `Cidade não encontrada: ${id}`);
      }
      throw erro;
    }
    const cidade: Cidade = {
      id: gerarCidadeId(municipio.nome, municipio.uf),
      nome: municipio.nome,
      uf: municipio.uf,
      lat: municipio.lat,
      lon: municipio.lon,
      capital: ehCapital(municipio.nome, municipio.uf),
      viatorDestinoId: null,
      ultimaConsulta: this.d.agora().toISOString(),
    };
    await this.d.repo.salvarCidade(cidade);
    if (this.d.viator) {
      await cadastrarAtracoes(cidade, {
        repo: this.d.repo,
        viator: this.d.viator,
        agora: this.d.agora,
        esperar: this.d.esperar,
      });
    }
    return cidade;
  }

  /** RF05: atrações da Viator e pontos do OSM de uma cidade, sem duplicidade. */
  async pontos(cidadeId: string): Promise<{ cidade: Cidade; lugares: Lugar[] } & Origem> {
    let cidade = await this.d.repo.obterCidade(cidadeId);
    if (!cidade) cidade = await this.cidadeSobDemanda(cidadeId);
    else if (!cidade.capital) {
      cidade = { ...cidade, ultimaConsulta: this.d.agora().toISOString() };
      await this.d.repo.salvarCidade(cidade);
    }
    return {
      cidade,
      lugares: await this.lugaresDaCidade(cidade),
      ...(await this.origemDoBanco()),
    };
  }

  private async origemDoBanco(): Promise<Origem> {
    const [viator, osm] = await Promise.all([
      this.d.repo.ultimaCarga('viator'),
      this.d.repo.ultimaCarga('osm'),
    ]);
    return {
      fonte: 'banco (viator, openstreetmap)',
      obtidoEm: [viator, osm].filter(Boolean).sort().at(-1) ?? this.d.agora().toISOString(),
      atribuicao: `${ATRIBUICAO_VIATOR}. ${ATRIBUICAO_OSM}`,
    };
  }

  /** RF07: a cidade cadastrada mais próxima e os lugares dela, do mais perto ao mais longe. */
  async proximas(lat: number, lon: number): Promise<{ cidade: Cidade; lugares: Lugar[] } & Origem> {
    const aqui = { lat, lon };
    const cidades = await this.d.repo.listarCidades();
    const cidade = cidades
      .map((c) => ({ c, km: distanciaKm(aqui, c) }))
      .sort((a, b) => a.km - b.km)[0]?.c;
    if (!cidade) throw new ErroDeEntrada(404, 'Nenhuma cidade cadastrada ainda.');
    const lugares = (await this.lugaresDaCidade(cidade))
      .map((l) => ({
        ...l,
        ...(l.lat !== null &&
          l.lon !== null && {
            distanciaKm: Math.round(distanciaKm(aqui, { lat: l.lat, lon: l.lon }) * 10) / 10,
          }),
      }))
      .sort((a, b) => (a.distanciaKm ?? Infinity) - (b.distanciaKm ?? Infinity))
      .slice(0, 30);
    return { cidade, lugares, ...(await this.origemDoBanco()) };
  }

  /** RF04: o que o seller vende, por quanto, com que cobertura e atualização. Grátis. */
  async ofertas(): Promise<object> {
    const cidades = await this.d.repo.listarCidades();
    const atracoesPorCidade = await Promise.all(
      cidades.map((c) => this.d.repo.listarAtracoes(c.id)),
    );
    const cobertura = {
      cidades: cidades.map((c, i) => ({
        id: c.id,
        nome: c.nome,
        uf: c.uf,
        atracoes: atracoesPorCidade[i]?.length ?? 0,
      })),
      totalDeAtracoes: atracoesPorCidade.reduce((n, a) => n + a.length, 0),
    };
    const ultimaCargaViator = await this.d.repo.ultimaCarga('viator');
    const atualizacao: Record<string, object> = {
      agenda: {
        frequencia: 'consulta na hora à Viator, com cache de até 1 hora',
        catalogo: 'atrações atualizadas 1×/dia',
        ultimaAtualizacaoDoCatalogo: ultimaCargaViator,
      },
      bilheteria: {
        frequencia: 'consulta na hora à Viator',
        ultimaAtualizacaoDoCatalogo: ultimaCargaViator,
      },
      mobilidade: {
        frequencia: 'consulta na hora à TomTom; estimativa por distância quando indisponível',
        cobertura: 'todo o Brasil',
      },
    };
    return {
      rede: 'eip155:84532',
      ativo: 'USDC (teste)',
      ofertas: ROTAS_PAGAS.map((r) => ({
        ...r,
        cobertura: r.id === 'mobilidade' ? 'todo o Brasil' : cobertura,
        atualizacao: atualizacao[r.id],
      })),
      gratuitas: ['/ofertas', '/pontos', '/clima', '/cidades/proximas'],
      obtidoEm: this.d.agora().toISOString(),
    };
  }
}
