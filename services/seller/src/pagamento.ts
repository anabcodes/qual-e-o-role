import { REDE_X402, USDC_BASE_SEPOLIA, usdcParaUnidades } from '@projeto/shared';
import {
  getFacilitatorResponseError,
  withPrivateCacheControl,
  x402HTTPResourceServer,
  x402ResourceServer,
  type FacilitatorClient,
  type HTTPAdapter,
  type HTTPRequestContext,
  type HTTPResponseInstructions,
  type RoutesConfig,
} from '@x402/core/server';
import { ExactEvmScheme } from '@x402/evm/exact/server';
import { DOMINIO_USDC, OFERTAS, PRAZO_DO_PAGAMENTO_S } from './ofertas.js';
import { json, type Requisicao, type Resposta } from './requisicao.js';

/**
 * As rotas pagas no formato do x402 v2: esquema `exact`, USDC de teste na Base Sepolia, valor em
 * unidades e o domínio EIP-712 do contrato, para o buyer assinar.
 */
export function rotasPagas(payTo: string): RoutesConfig {
  return Object.fromEntries(
    OFERTAS.map((oferta) => [
      `GET ${oferta.rota}`,
      {
        accepts: {
          scheme: 'exact',
          network: REDE_X402,
          payTo,
          price: {
            asset: USDC_BASE_SEPOLIA,
            amount: usdcParaUnidades(oferta.preco).toString(),
            extra: { ...DOMINIO_USDC },
          },
          maxTimeoutSeconds: PRAZO_DO_PAGAMENTO_S,
        },
        description: `${oferta.nome}: ${oferta.entrega}`,
        mimeType: 'application/json',
        serviceName: 'Qual é o rolê?',
      },
    ]),
  );
}

/** Liga a requisição do seller ao servidor de recursos do x402. */
class AdaptadorX402 implements HTTPAdapter {
  constructor(private readonly requisicao: Requisicao) {}
  getHeader(nome: string): string | undefined {
    return this.requisicao.cabecalhos[nome.toLowerCase()];
  }
  getMethod(): string {
    return this.requisicao.metodo;
  }
  getPath(): string {
    return this.requisicao.caminho;
  }
  getUrl(): string {
    return this.requisicao.url;
  }
  getAcceptHeader(): string {
    return this.requisicao.cabecalhos.accept ?? '';
  }
  getUserAgent(): string {
    return this.requisicao.cabecalhos['user-agent'] ?? '';
  }
  getQueryParams(): Record<string, string> {
    return this.requisicao.query;
  }
  getQueryParam(nome: string): string | undefined {
    return this.requisicao.query[nome];
  }
}

/**
 * Cobra pelo x402 v2, no mesmo fluxo dos adaptadores oficiais: sem pagamento, responde 402 com a
 * oferta; com pagamento válido, entrega e só então liquida no facilitador. Se a entrega falhar ou
 * não houver informação (status 400 ou mais), o pagamento é cancelado e nada é cobrado (RF-23).
 */
export class Cobranca {
  private readonly servidor: x402HTTPResourceServer;
  private iniciando: Promise<void> | undefined;

  constructor(payTo: string, facilitador: FacilitatorClient) {
    const recursos = new x402ResourceServer(facilitador).register(REDE_X402, new ExactEvmScheme());
    this.servidor = new x402HTTPResourceServer(recursos, rotasPagas(payTo));
  }

  async cobrar(requisicao: Requisicao, entregar: () => Promise<Resposta>): Promise<Resposta> {
    const contexto: HTTPRequestContext = {
      adapter: new AdaptadorX402(requisicao),
      path: requisicao.caminho,
      decodedPath: requisicao.caminho,
      method: requisicao.metodo,
    };
    const assinatura =
      requisicao.cabecalhos['payment-signature'] ?? requisicao.cabecalhos['x-payment'];
    if (assinatura) contexto.paymentHeader = assinatura;

    try {
      await this.iniciar();
      const resultado = await this.servidor.processHTTPRequest(contexto);
      if (resultado.type === 'no-payment-required') return await entregar();
      if (resultado.type === 'payment-error') return instrucoes(resultado.response);

      const { cancellationDispatcher, beforeHandlerSettlement, paymentPayload } = resultado;
      const resposta = await entregar();
      if (resposta.status >= 400) {
        const cancelamento = await cancellationDispatcher.cancel({
          reason: 'handler_failed',
          responseStatus: resposta.status,
        });
        const extras = this.servidor.createFailurePathSettlementHeaders(
          cancelamento,
          beforeHandlerSettlement,
          paymentPayload,
          resposta.cabecalhos['cache-control'],
        );
        return { ...resposta, cabecalhos: { ...resposta.cabecalhos, ...minusculas(extras ?? {}) } };
      }

      const liquidacao = await this.servidor.processSettlement(
        paymentPayload,
        resultado.paymentRequirements,
        resultado.declaredExtensions,
        {
          request: contexto,
          responseBody: Buffer.from(resposta.corpo),
          responseHeaders: resposta.cabecalhos,
        },
        undefined,
        beforeHandlerSettlement,
      );
      if (!liquidacao.success) return instrucoes(liquidacao.response);
      return {
        ...resposta,
        cabecalhos: {
          ...resposta.cabecalhos,
          ...minusculas(liquidacao.headers),
          'cache-control': withPrivateCacheControl(resposta.cabecalhos['cache-control'] ?? null),
        },
      };
    } catch (erro) {
      const doFacilitador = getFacilitatorResponseError(erro);
      if (doFacilitador) {
        return json(502, { erro: 'O facilitador x402 não respondeu como esperado.' });
      }
      throw erro;
    }
  }

  /** Busca no facilitador o que ele suporta, uma vez; se falhar, tenta de novo na próxima. */
  private iniciar(): Promise<void> {
    this.iniciando ??= this.servidor.initialize().catch((erro: unknown) => {
      this.iniciando = undefined;
      throw erro;
    });
    return this.iniciando;
  }
}

function instrucoes(resposta: HTTPResponseInstructions): Resposta {
  const corpo =
    resposta.isHtml && typeof resposta.body === 'string'
      ? resposta.body
      : JSON.stringify(resposta.body ?? {});
  return {
    status: resposta.status,
    cabecalhos: {
      'content-type': resposta.isHtml
        ? 'text/html; charset=utf-8'
        : 'application/json; charset=utf-8',
      ...minusculas(resposta.headers),
    },
    corpo,
  };
}

/** O x402 escreve os cabeçalhos em maiúsculas; aqui todos ficam em minúsculas, sem duplicatas. */
function minusculas(cabecalhos: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(cabecalhos).map(([nome, valor]) => [nome.toLowerCase(), valor]),
  );
}
