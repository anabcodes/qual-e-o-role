/**
 * Publica o site no Amplify Hosting por envio manual, sem Git e sem build na AWS (M15). Fala com a
 * conta da Ana: só ela roda, com as credenciais dela, depois do `cdk deploy -c amplify=true`.
 *
 *   npm run build:aws -w apps/web
 *   AMPLIFY_APP_ID=<saída AmplifyAppId> npm run publicar-site -w infra
 *
 * O build precisa ter o config.json da AWS (`build:aws`): um build local não sobe.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import {
  AmplifyClient,
  CreateDeploymentCommand,
  GetAppCommand,
  StartDeploymentCommand,
} from '@aws-sdk/client-amplify';
import { BRANCH_DO_SITE } from '../lib/site-amplify.js';

export interface Arquivo {
  /** O caminho dentro do zip, sempre com `/`. */
  nome: string;
  dados: Buffer;
}

/** Os arquivos da pasta, com os caminhos relativos a ela, em ordem (o zip sai sempre igual). */
export function lerPasta(pasta: string): Arquivo[] {
  const arquivos: Arquivo[] = [];
  const visitar = (atual: string) => {
    // O tipo vem junto com o nome (Dirent): sem um stat antes da leitura, que poderia mudar
    // entre as duas chamadas (CodeQL js/file-system-race).
    const entradas = readdirSync(atual, { withFileTypes: true });
    entradas.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entrada of entradas) {
      const caminho = join(atual, entrada.name);
      if (entrada.isDirectory()) visitar(caminho);
      else if (entrada.isFile()) {
        arquivos.push({
          nome: relative(pasta, caminho).split(sep).join('/'),
          dados: readFileSync(caminho),
        });
      }
    }
  };
  visitar(pasta);
  return arquivos;
}

/**
 * Um zip simples (deflate, nomes em UTF-8, data fixa em 1/1/1980), para não depender do `zip` do
 * sistema: o Compress-Archive do Windows PowerShell grava os caminhos com `\`, que o Amplify não
 * entende.
 */
export function zipar(arquivos: readonly Arquivo[]): Buffer {
  const DATA_DOS = (1 << 5) | 1;
  const UTF8 = 0x0800;
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let deslocamento = 0;

  for (const { nome, dados } of arquivos) {
    const nomeEmBytes = Buffer.from(nome, 'utf8');
    const comprimido = deflateRawSync(dados);
    const crc = crc32(dados);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(UTF8, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(DATA_DOS, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(dados.length, 22);
    local.writeUInt16LE(nomeEmBytes.length, 26);
    local.writeUInt16LE(0, 28);
    locais.push(local, nomeEmBytes, comprimido);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(UTF8, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(DATA_DOS, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(dados.length, 24);
    central.writeUInt16LE(nomeEmBytes.length, 28);
    central.writeUInt32LE(deslocamento, 42);
    centrais.push(central, nomeEmBytes);

    deslocamento += local.length + nomeEmBytes.length + comprimido.length;
  }

  const diretorio = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(arquivos.length, 8);
  fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(deslocamento, 16);
  return Buffer.concat([...locais, diretorio, fim]);
}

/** Recusa um build sem o config.json da AWS: o site subiria apontando para o servidor local. */
export function conferirBuild(pasta: string): void {
  if (!existsSync(join(pasta, 'index.html'))) {
    throw new Error('Falta o build do site: rode `npm run build:aws -w apps/web`.');
  }
  const config = JSON.parse(readFileSync(join(pasta, 'config.json'), 'utf8')) as {
    api?: unknown;
    auth?: { modo?: unknown };
  };
  if (
    config.auth?.modo !== 'cognito' ||
    typeof config.api !== 'string' ||
    !config.api.startsWith('https://')
  ) {
    throw new Error(
      'O build tem o config.json local. Rode `npm run build:aws -w apps/web`, que usa o ' +
        'config.aws.json.',
    );
  }
}

/** Cria a implantação, envia o zip para o endereço assinado que o Amplify devolve e a inicia. */
export async function publicar(
  amplify: Pick<AmplifyClient, 'send'>,
  enviar: (url: string, zip: Buffer) => Promise<void>,
  appId: string,
  zip: Buffer,
): Promise<{ jobId: string; site: string }> {
  const criada = await amplify.send(
    new CreateDeploymentCommand({ appId, branchName: BRANCH_DO_SITE }),
  );
  if (!criada.jobId || !criada.zipUploadUrl) {
    throw new Error('O Amplify não devolveu o endereço de envio.');
  }
  await enviar(criada.zipUploadUrl, zip);
  await amplify.send(
    new StartDeploymentCommand({ appId, branchName: BRANCH_DO_SITE, jobId: criada.jobId }),
  );
  const { app } = await amplify.send(new GetAppCommand({ appId }));
  return { jobId: criada.jobId, site: `https://${BRANCH_DO_SITE}.${app?.defaultDomain ?? ''}` };
}

/** O PUT do zip no endereço assinado (S3), sem credenciais: a assinatura está no próprio link. */
export async function enviarPorPut(url: string, zip: Buffer): Promise<void> {
  const resposta = await fetch(url, {
    method: 'PUT',
    headers: { 'content-type': 'application/zip' },
    body: new Uint8Array(zip),
  });
  if (!resposta.ok) throw new Error(`O envio do zip falhou (${String(resposta.status)}).`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const appId = process.env.AMPLIFY_APP_ID?.trim();
  if (!appId) throw new Error('Defina AMPLIFY_APP_ID (saída AmplifyAppId do stack).');
  const pasta = fileURLToPath(new URL('../../apps/web/dist', import.meta.url));
  conferirBuild(pasta);
  const zip = zipar(lerPasta(pasta));
  const { jobId, site } = await publicar(new AmplifyClient({}), enviarPorPut, appId, zip);
  console.log(`Implantação ${jobId} iniciada. Em um ou dois minutos, o site está em ${site}`);
}
