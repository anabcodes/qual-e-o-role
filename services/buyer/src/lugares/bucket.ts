import { GetObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { lerCidade, nomeDoArquivo } from './arquivo.js';
import { type Cidade, CIDADES } from './cidade.js';

/** Lê os arquivos das cidades cobertas do bucket, uma vez por instância. */
export function cidadesDoBucket(s3: S3Client, bucket: string): () => Promise<readonly Cidade[]> {
  let cidades: Promise<readonly Cidade[]> | undefined;
  return () => {
    cidades ??= Promise.all(
      CIDADES.map(async ({ id }) => {
        const objeto = await s3.send(
          new GetObjectCommand({ Bucket: bucket, Key: nomeDoArquivo(id) }),
        );
        if (!objeto.Body) throw new Error(`Arquivo da cidade ${id} vazio.`);
        return lerCidade(await objeto.Body.transformToByteArray());
      }),
    ).catch((erro: unknown) => {
      cidades = undefined;
      throw erro;
    });
    return cidades;
  };
}
