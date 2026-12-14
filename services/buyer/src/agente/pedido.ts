import { z } from 'zod';
import { COMPRADAS_NO_MAXIMO, ESQUEMA_DA_COMPRADA, PEDIDOS_ANTERIORES } from './memoria.js';

export const ID_DA_TAREFA = /^[A-Za-z0-9-]{8,64}$/;

const MENSAGEM = z.string().trim().min(1).max(2000);
const POSICAO = z.strictObject({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
const HISTORICO = z
  .array(z.strictObject({ papel: z.enum(['pessoa', 'agente']), texto: z.string().max(4000) }))
  .max(20);

/**
 * O pedido da pessoa, como chega no `POST /tarefas` (P9). Não tem o id da tarefa: quem cria o id
 * é a api, nunca o cliente. `anteriores` são os ids dos pedidos anteriores da conversa (M1.1): a
 * api lê só os que são da própria pessoa.
 */
export const ESQUEMA_DO_PEDIDO = z.strictObject({
  mensagem: MENSAGEM,
  posicao: POSICAO.optional(),
  historico: HISTORICO.optional(),
  anteriores: z.array(z.string().regex(ID_DA_TAREFA)).max(PEDIDOS_ANTERIORES).optional(),
});

/**
 * O evento que a api manda, de forma assíncrona, para a Lambda do agente: o pedido, com os dados
 * que a api já leu das tarefas anteriores da pessoa no lugar dos ids.
 */
export const ESQUEMA_DO_EVENTO = z.strictObject({
  tarefaId: z.string().regex(ID_DA_TAREFA),
  mensagem: MENSAGEM,
  posicao: POSICAO.optional(),
  historico: HISTORICO.optional(),
  compradas: z.array(ESQUEMA_DA_COMPRADA).max(COMPRADAS_NO_MAXIMO).optional(),
});
