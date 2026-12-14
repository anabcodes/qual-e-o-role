import { createHash } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';

/** Uma resposta de fonte guardada no cache (RNF-04). */
export interface ItemDeCache {
  url: string;
  corpo: string;
  /** Até quando a resposta vale (ms desde 1970), pelo `Expires` ou pela validade padrão. */
  validoAte: number;
  /** `Last-Modified` da fonte, para revalidar com `If-Modified-Since` depois de vencer. */
  ultimaModificacao?: string;
}

export interface Cache {
  ler(url: string): Promise<ItemDeCache | undefined>;
  gravar(item: ItemDeCache): Promise<void>;
}

/** Cache do servidor local e dos testes. */
export class CacheEmMemoria implements Cache {
  private readonly itens = new Map<string, ItemDeCache>();

  ler(url: string): Promise<ItemDeCache | undefined> {
    return Promise.resolve(this.itens.get(url));
  }

  gravar(item: ItemDeCache): Promise<void> {
    this.itens.set(item.url, item);
    return Promise.resolve();
  }
}

/** Depois de vencer, o item ainda fica 1 dia na tabela, para a revalidação com `If-Modified-Since`. */
const SOBREVIDA_S = 24 * 60 * 60;
/** O DynamoDB aceita itens de até 400 KB: respostas maiores não entram no cache. */
export const TAMANHO_MAXIMO = 350_000;

/** Cache na tabela `Cache` do DynamoDB (P4), com o TTL em `expiraEm`. */
export class CacheDynamo implements Cache {
  private readonly doc: DynamoDBDocumentClient;

  constructor(
    private readonly tabela: string,
    cliente: DynamoDBClient = new DynamoDBClient({}),
  ) {
    this.doc = DynamoDBDocumentClient.from(cliente);
  }

  async ler(url: string): Promise<ItemDeCache | undefined> {
    const { Item } = await this.doc.send(
      new GetCommand({ TableName: this.tabela, Key: chave(url) }),
    );
    if (Item?.url !== url) return undefined;
    const item = Item as Partial<ItemDeCache>;
    if (typeof item.corpo !== 'string' || typeof item.validoAte !== 'number') return undefined;
    return {
      url,
      corpo: item.corpo,
      validoAte: item.validoAte,
      ...(typeof item.ultimaModificacao === 'string'
        ? { ultimaModificacao: item.ultimaModificacao }
        : {}),
    };
  }

  async gravar(item: ItemDeCache): Promise<void> {
    if (item.corpo.length > TAMANHO_MAXIMO) return;
    await this.doc.send(
      new PutCommand({
        TableName: this.tabela,
        Item: {
          ...chave(item.url),
          ...item,
          expiraEm: Math.ceil(item.validoAte / 1000) + SOBREVIDA_S,
        },
      }),
    );
  }
}

/** A URL pode passar do limite da chave do DynamoDB: a chave é o hash dela. */
function chave(url: string): { pk: string; sk: string } {
  return { pk: `http#${createHash('sha256').update(url).digest('hex')}`, sk: 'resposta' };
}
