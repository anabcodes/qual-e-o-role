import { Stack, Validations } from 'aws-cdk-lib';
import type { Construct } from 'constructs';

/**
 * O `BucketDeployment` copia os arquivos com uma Lambda que o próprio CDK cria na raiz do stack
 * (uma só, de uso interno): ela roda só no deploy, não recebe tráfego e não tem código nosso.
 * Justifica os achados do cdk-nag dela, uma vez por stack.
 */
export function justificarCopiadorDoCdk(escopo: Construct): void {
  const copiador = Stack.of(escopo).node.children.find((c) =>
    c.node.id.startsWith('Custom::CDKBucketDeployment'),
  );
  if (!copiador) return;
  Validations.of(copiador).acknowledge(
    {
      id: 'AwsSolutions-IAM4',
      reason:
        'Role da Lambda de cópia do CDK: a política gerenciada só permite gravar os ' +
        'próprios logs no CloudWatch.',
    },
    {
      id: 'AwsSolutions-IAM5',
      reason:
        'Permissões geradas pelo CDK para a cópia: ler o asset no bucket de assets, gravar e ' +
        'apagar arquivos só no bucket de destino e, para o site, invalidar o cache do ' +
        'CloudFront, que não aceita restringir por recurso.',
    },
    {
      id: 'AwsSolutions-L1',
      reason:
        'O runtime da Lambda de cópia é escolhido pelo próprio CDK e atualizado junto com ' +
        'a versão do aws-cdk-lib (o Dependabot cuida disso).',
    },
  );
}
