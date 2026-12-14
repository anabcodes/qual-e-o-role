import { z } from 'zod';

/**
 * O pedido da pessoa, como chega no `POST /tarefas` (P9). Não tem o id da tarefa: quem cria o id
 * é a api, nunca o cliente.
 */
export const ESQUEMA_DO_PEDIDO = z.strictObject({
  mensagem: z.string().trim().min(1).max(2000),
  posicao: z
    .strictObject({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) })
    .optional(),
  historico: z
    .array(z.strictObject({ papel: z.enum(['pessoa', 'agente']), texto: z.string().max(4000) }))
    .max(20)
    .optional(),
});

export const ID_DA_TAREFA = /^[A-Za-z0-9-]{8,64}$/;
