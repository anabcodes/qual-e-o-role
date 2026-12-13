import { RemovalPolicy } from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import { Construct } from 'constructs';

/** Tabelas do DynamoDB. Sob demanda (sem custo parado) e com recuperação pontual (PITR). */
export class Dados extends Construct {
  /** Atrações e pontos carregados da Viator e do OSM (RF08). Lida pelo seller. */
  readonly catalogo: dynamodb.Table;
  /** Tarefas do agente: pedido, estado e resposta final (RF09, RF10). */
  readonly tarefas: dynamodb.Table;
  /** Teto por tarefa e registro de gastos com reserva, confirmação e liberação (RF11, RNF07). */
  readonly orcamento: dynamodb.Table;
  /** Roteiros salvos de cada pessoa (RF18, RF20). */
  readonly roteiros: dynamodb.Table;

  constructor(scope: Construct, id: string) {
    super(scope, id);
    this.catalogo = this.tabela('Catalogo');
    this.tarefas = this.tabela('Tarefas', { ttl: 'expiraEm' });
    this.orcamento = this.tabela('Orcamento');
    this.roteiros = this.tabela('Roteiros');
  }

  private tabela(id: string, opcoes: { ttl?: string } = {}): dynamodb.Table {
    return new dynamodb.Table(this, id, {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      deletionProtection: true,
      // Gastos e roteiros não podem sumir num `cdk destroy` por engano.
      removalPolicy: RemovalPolicy.RETAIN,
      ...(opcoes.ttl !== undefined && { timeToLiveAttribute: opcoes.ttl }),
    });
  }
}
