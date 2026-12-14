import { z } from 'zod';
import type { IdDaOferta } from './ferramentas.js';

/**
 * O que o modelo vê das ofertas e dos dados comprados. A tela recebe os dados inteiros (fotos,
 * links e créditos); o modelo recebe só o que muda a resposta, em menos tokens (revisão de
 * desempenho do M1.1). Nada é inventado aqui: só se corta e se formata o que a fonte entregou.
 * Se o formato não for o esperado, o modelo recebe o dado como veio.
 */

const FUSO = 'America/Campo_Grande';

const hora = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: FUSO,
});

/** "2026-12-14T03:00:00Z" vira "23:00", no horário local. */
export function horaLocal(iso: string): string {
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? iso : hora.format(data);
}

const catalogo = z.object({
  ofertas: z.array(
    z.object({
      id: z.string(),
      preco: z.object({ usdc: z.string() }),
      entrega: z.string(),
      cobertura: z.string(),
      concorreCom: z.string().optional(),
    }),
  ),
});

/** O catálogo sem o que só um cliente x402 usa (rede, contrato, destinatário, parâmetros). */
export function catalogoParaModelo(bruto: unknown): unknown {
  const lido = catalogo.safeParse(bruto);
  if (!lido.success) return bruto;
  return lido.data.ofertas.map((o) => ({
    ferramenta: `comprar_${o.id}`,
    precoUsdc: o.preco.usdc,
    entrega: o.entrega,
    cobertura: o.cobertura,
    ...(o.concorreCom !== undefined && { concorreCom: `comprar_${o.concorreCom}` }),
  }));
}

const ficha = z.object({
  nome: z.string(),
  descricao: z.string().optional(),
  tipos: z.array(z.string()),
  desde: z.number().optional(),
  patrimonio: z.array(z.string()),
  site: z.string().optional(),
  temArtigoNaWikipedia: z.boolean(),
  distanciaKm: z.number(),
  foto: z.unknown().optional(),
});

const guia = z.object({
  titulo: z.string(),
  resumo: z.string(),
  secoes: z.array(z.object({ titulo: z.string(), texto: z.string() })),
  fotos: z.array(z.unknown()),
});

const clima = z.object({
  horas: z.array(
    z.object({
      hora: z.string(),
      temperaturaC: z.number().optional(),
      chuvaMm: z.number().optional(),
      simbolo: z.string().optional(),
    }),
  ),
  chuva: z.object({ totalMm: z.number(), horasComChuva: z.number(), vaiChover: z.boolean() }),
  sol: z.object({ nascer: z.string().optional(), por: z.string().optional() }),
  lua: z.object({ fase: z.string() }).optional(),
});

const entrega = z.object({
  encontrado: z.literal(true),
  consultadoEm: z.string(),
  dados: z.unknown(),
});

function resumirDados(oferta: IdDaOferta, dados: unknown): unknown {
  switch (oferta) {
    case 'ficha': {
      const lido = ficha.safeParse(dados);
      if (!lido.success) return dados;
      const { foto, ...resto } = lido.data;
      return { ...resto, temFoto: foto !== undefined };
    }
    case 'guia': {
      const lido = guia.safeParse(dados);
      if (!lido.success) return dados;
      const { fotos, ...resto } = lido.data;
      return { ...resto, fotos: fotos.length };
    }
    case 'clima': {
      const lido = clima.safeParse(dados);
      if (!lido.success) return dados;
      const { horas, chuva, sol, lua } = lido.data;
      return {
        porHora: horas.map((h) =>
          [
            horaLocal(h.hora),
            h.temperaturaC !== undefined && `${String(h.temperaturaC)} °C`,
            h.chuvaMm !== undefined && `${String(h.chuvaMm)} mm`,
            h.simbolo,
          ]
            .filter(Boolean)
            .join(', '),
        ),
        chuva,
        sol: {
          ...(sol.nascer !== undefined && { nascer: horaLocal(sol.nascer) }),
          ...(sol.por !== undefined && { por: horaLocal(sol.por) }),
        },
        ...(lua && { lua: lua.fase }),
      };
    }
  }
}

/**
 * O que o modelo vê de uma entrega do seller: o horário da consulta (local) e o dado resumido,
 * sem créditos, links e fotos, que vão só para a tela.
 */
export function entregaParaModelo(oferta: IdDaOferta, corpo: unknown): unknown {
  const lido = entrega.safeParse(corpo);
  if (!lido.success) return corpo;
  return {
    consultadoAs: horaLocal(lido.data.consultadoEm),
    dados: resumirDados(oferta, lido.data.dados),
  };
}
