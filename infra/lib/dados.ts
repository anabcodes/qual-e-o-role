import { RemovalPolicy, Validations } from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import { Construct } from 'constructs';
import { justificarCopiadorDoCdk } from './copiador.js';

/** Tabelas do DynamoDB (sob demanda, sem custo parado) e o bucket dos arquivos de cidade. */
export class Dados extends Construct {
  /** Tarefas do agente: pedido, estado e resposta final (RNF-02). Expiram pelo TTL. */
  readonly tarefas: dynamodb.Table;
  /** Teto e registro de gastos com reserva, confirmação e liberação (RF-29 a RF-33). */
  readonly orcamento: dynamodb.Table;
  /** Cache das respostas da MET Norway e da Wikimedia, conforme os termos (RNF-04). */
  readonly cache: dynamodb.Table;
  /** Meus lugares (M6): os lugares salvos de cada pessoa, sem prazo. Só a api do buyer acessa. */
  readonly meusLugares: dynamodb.Table;
  /**
   * Minhas conversas (M8): as conversas de cada pessoa, sem prazo, até ela apagar. A api lê e
   * grava; o agente só acrescenta a resposta.
   */
  readonly conversas: dynamodb.Table;
  /**
   * Votação do rolê (M9): as votações, os votos e o contador do dia de cada pessoa. Tudo expira
   * pelo TTL, um dia depois do fim da votação. Só a api do buyer acessa.
   */
  readonly votacoes: dynamodb.Table;
  /** Arquivos de cidade gerados a partir do Overture Maps (RF-17). */
  readonly cidades: s3.Bucket;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.tarefas = this.tabela('Tarefas', { ttl: 'expiraEm', reter: true });
    this.orcamento = this.tabela('Orcamento', { reter: true });
    // O cache se refaz sozinho: pode sumir junto com o stack.
    this.cache = this.tabela('Cache', { ttl: 'expiraEm', reter: false });
    // O que a pessoa salvou não pode sumir num `cdk destroy` por engano.
    this.meusLugares = this.tabela('MeusLugares', { reter: true });
    // As conversas também: só a pessoa apaga as dela.
    this.conversas = this.tabela('Conversas', { reter: true });
    // As votações duram 24 horas: podem sumir junto com o stack.
    this.votacoes = this.tabela('Votacoes', { ttl: 'expiraEm', reter: false });

    this.cidades = new s3.Bucket(this, 'Cidades', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    Validations.of(this.cidades).acknowledge({
      id: 'AwsSolutions-S1',
      reason:
        'Bucket privado com arquivos públicos do Overture, lido só pela Lambda do agente. ' +
        'Logs de acesso exigiriam um segundo bucket sem trazer informação útil.',
    });
  }

  /**
   * Envia os arquivos de cidade (`*.json.gz`, gerados pelo `gerar-cidade` do buyer) no deploy.
   * Arquivos que saíram da pasta saem também do bucket.
   */
  enviarCidades(pasta: string): s3deploy.BucketDeployment {
    const envio = new s3deploy.BucketDeployment(this, 'ArquivosDeCidade', {
      sources: [s3deploy.Source.asset(pasta, { exclude: ['*', '!*.json.gz'] })],
      destinationBucket: this.cidades as unknown as s3.IBucket,
    });
    justificarCopiadorDoCdk(this);
    return envio;
  }

  private tabela(id: string, opcoes: { ttl?: string; reter: boolean }): dynamodb.Table {
    return new dynamodb.Table(this, id, {
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      // Gastos e tarefas não podem sumir num `cdk destroy` por engano.
      deletionProtection: opcoes.reter,
      removalPolicy: opcoes.reter ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
      ...(opcoes.ttl !== undefined && { timeToLiveAttribute: opcoes.ttl }),
    });
  }
}
