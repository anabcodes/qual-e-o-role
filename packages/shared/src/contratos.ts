import { z } from 'zod';

// Contratos das rotas do seller: o seller valida a entrada com eles e o buyer (P7) monta as
// chamadas com os mesmos esquemas. Toda resposta de dado traz a fonte e o momento da consulta.

const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use o formato AAAA-MM-DD');
const latitude = z.coerce.number().min(-90).max(90);
const longitude = z.coerce.number().min(-180).max(180);

/** Coordenadas "lat,lon" ou o id de um lugar do banco (`viator:<código>` ou `osm:<cidade>:<id>`). */
const lugar = z
  .string()
  .regex(
    /^(-?\d+(\.\d+)?,-?\d+(\.\d+)?|viator:[\w-]+|osm:[\w-]+:(node|way|relation)\/\d+)$/,
    'use "lat,lon", "viator:<código>" ou "osm:<cidade>:<tipo>/<id>"',
  );

/** Grupo por faixa de ingresso da Viator, ex.: `ADULT:2,CHILD:1`. */
const grupo = z
  .string()
  .regex(/^[A-Z_]+:\d{1,2}(,[A-Z_]+:\d{1,2})*$/, 'use FAIXA:quantidade, ex.: ADULT:2,CHILD:1')
  .transform((texto) =>
    Object.fromEntries(
      texto.split(',').map((parte) => {
        const [faixa = '', quantidade = '0'] = parte.split(':');
        return [faixa, Number(quantidade)];
      }),
    ),
  )
  .refine((g) => Object.values(g).some((n) => n > 0), 'o grupo precisa de ao menos uma pessoa');

export const consultaAgenda = z
  .object({ atracao: z.string().min(1), de: data, ate: data })
  .refine((c) => c.de <= c.ate, 'a data inicial deve vir antes da final');

export const consultaBilheteria = z.object({ atracao: z.string().min(1), data, grupo });

export const MEIOS = ['carro', 'a-pe', 'bicicleta'] as const;
export type Meio = (typeof MEIOS)[number];

export const consultaTrajeto = z
  .object({
    origem: lugar,
    destino: lugar,
    meio: z.enum(MEIOS),
    saida: z.iso.datetime({ offset: true }).optional(),
    chegada: z.iso.datetime({ offset: true }).optional(),
  })
  .refine((c) => !(c.saida && c.chegada), 'informe só a saída ou só a chegada');

export const consultaClima = z.object({ lat: latitude, lon: longitude, data });
export const consultaPontos = z.object({ cidade: z.string().min(1) });
export const consultaProximas = z.object({ lat: latitude, lon: longitude });

export type ConsultaAgenda = z.infer<typeof consultaAgenda>;
export type ConsultaBilheteria = z.infer<typeof consultaBilheteria>;
export type ConsultaTrajeto = z.infer<typeof consultaTrajeto>;
export type ConsultaClima = z.infer<typeof consultaClima>;

/** Carimbo de origem que acompanha todo dado (RNF04, RNF15). */
export interface Origem {
  fonte: string;
  obtidoEm: string;
  atribuicao?: string;
}

export interface Preco {
  valor: number;
  moeda: 'BRL';
  /** Verdadeiro quando o preço veio em outra moeda e foi convertido pela PTAX (RNF11). */
  convertido: boolean;
}

export interface RespostaAgenda extends Origem {
  atracao: string;
  dias: {
    data: string;
    sessoes: { horario: string | null; opcao: string | null; aPartirDe: Preco }[];
  }[];
  aviso: string;
}

export interface RespostaBilheteria extends Origem {
  atracao: string;
  data: string;
  grupo: Record<string, number>;
  sessoes: { horario: string | null; opcao: string | null; total: Preco }[];
  linkDeCompra: string | null;
  aviso: string;
}

export interface RespostaTrajeto extends Origem {
  fonte: 'tomtom' | 'estimativa';
  meio: Meio;
  duracaoMinutos: number;
  distanciaKm: number;
  saida: string;
  chegada: string;
  aviso?: string;
}

export interface RespostaClima extends Origem {
  data: string;
  tipo: 'previsao' | 'tipico';
  condicao: 'sol' | 'nuvens' | 'chuva';
  temperaturaMax: number;
  temperaturaMin: number;
  aviso?: string;
}

export type Etiqueta = 'gratuito' | 'viator' | 'site-oficial';

export interface Lugar {
  id: string;
  nome: string;
  tipo: string;
  etiqueta: Etiqueta;
  lat: number | null;
  lon: number | null;
  horario: string | null;
  link: string | null;
  aPartirDe: Preco | null;
  bairro: string | null;
  distanciaKm?: number;
}
