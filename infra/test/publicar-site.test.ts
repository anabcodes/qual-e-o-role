import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import {
  AmplifyClient,
  CreateDeploymentCommand,
  GetAppCommand,
  StartDeploymentCommand,
} from '@aws-sdk/client-amplify';
import { mockClient } from 'aws-sdk-client-mock';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  conferirBuild,
  enviarPorPut,
  lerPasta,
  publicar,
  zipar,
} from '../scripts/publicar-site.js';

/** Lê o zip pelo diretório central, como o Amplify faria, e devolve nome → conteúdo. */
function abrirZip(zip: Buffer): Map<string, string> {
  const fim = zip.length - 22;
  expect(zip.readUInt32LE(fim)).toBe(0x06054b50);
  const total = zip.readUInt16LE(fim + 10);
  let p = zip.readUInt32LE(fim + 16);
  const saida = new Map<string, string>();
  for (let i = 0; i < total; i++) {
    expect(zip.readUInt32LE(p)).toBe(0x02014b50);
    const tamanho = zip.readUInt32LE(p + 20);
    const tamanhoDoNome = zip.readUInt16LE(p + 28);
    const local = zip.readUInt32LE(p + 42);
    const nome = zip.subarray(p + 46, p + 46 + tamanhoDoNome).toString('utf8');
    const inicio = local + 30 + zip.readUInt16LE(local + 26);
    saida.set(nome, inflateRawSync(zip.subarray(inicio, inicio + tamanho)).toString('utf8'));
    p += 46 + tamanhoDoNome;
  }
  return saida;
}

/** Uma pasta nova a cada teste (mkdtemp), com um build mínimo. */
function build(config: unknown): string {
  const pasta = mkdtempSync(join(tmpdir(), 'qual-e-o-role-dist-'));
  mkdirSync(join(pasta, 'assets'));
  writeFileSync(join(pasta, 'index.html'), '<!doctype html><title>Qual é o rolê?</title>');
  writeFileSync(join(pasta, 'assets', 'app.js'), 'console.log("oi")');
  writeFileSync(join(pasta, 'config.json'), JSON.stringify(config));
  return pasta;
}

const CONFIG_DA_AWS = {
  api: 'https://abc123defg.execute-api.us-east-1.amazonaws.com',
  auth: { modo: 'cognito', userPoolId: 'us-east-1_x', clienteId: 'y' },
};

const amplify = mockClient(AmplifyClient);

describe('publicar o site no Amplify (M15)', () => {
  afterEach(() => {
    amplify.reset();
    vi.unstubAllGlobals();
  });

  it('o zip tem os arquivos da pasta, com / nos caminhos e o conteúdo intacto', () => {
    const pasta = build(CONFIG_DA_AWS);
    const arquivos = abrirZip(zipar(lerPasta(pasta)));
    expect([...arquivos.keys()]).toEqual(['assets/app.js', 'config.json', 'index.html']);
    expect(arquivos.get('index.html')).toContain('Qual é o rolê?');
    expect(JSON.parse(arquivos.get('config.json') ?? '')).toEqual(CONFIG_DA_AWS);
    // A data é fixa: o mesmo build gera o mesmo zip.
    expect(zipar(lerPasta(pasta)).equals(zipar(lerPasta(pasta)))).toBe(true);
  });

  it('recusa um build sem o index.html ou com o config.json local', () => {
    const vazia = mkdtempSync(join(tmpdir(), 'qual-e-o-role-vazio-'));
    expect(() => {
      conferirBuild(vazia);
    }).toThrow('Falta o build');
    expect(() => {
      conferirBuild(build({ api: 'http://localhost:4022', auth: { modo: 'local' } }));
    }).toThrow('config.json local');
    expect(() => {
      conferirBuild(build(CONFIG_DA_AWS));
    }).not.toThrow();
  });

  it('cria a implantação na branch main, envia o zip e só então a inicia', async () => {
    const ordem: string[] = [];
    amplify.on(CreateDeploymentCommand).callsFake(() => {
      ordem.push('criar');
      return { jobId: '7', zipUploadUrl: 'https://s3/assinado', fileUploadUrls: {} };
    });
    amplify.on(StartDeploymentCommand).callsFake(() => {
      ordem.push('iniciar');
      return {};
    });
    amplify.on(GetAppCommand).resolves({ app: { defaultDomain: 'd1abc.amplifyapp.com' } as never });
    const enviar = vi.fn((url: string) => {
      ordem.push(`enviar ${url}`);
      return Promise.resolve();
    });

    const zip = Buffer.from('zip');
    await expect(publicar(new AmplifyClient({}), enviar, 'app-1', zip)).resolves.toEqual({
      jobId: '7',
      site: 'https://main.d1abc.amplifyapp.com',
    });
    expect(ordem).toEqual(['criar', 'enviar https://s3/assinado', 'iniciar']);
    expect(enviar).toHaveBeenCalledWith('https://s3/assinado', zip);
    expect(amplify.commandCalls(CreateDeploymentCommand)[0]?.args[0].input).toEqual({
      appId: 'app-1',
      branchName: 'main',
    });
    expect(amplify.commandCalls(StartDeploymentCommand)[0]?.args[0].input).toEqual({
      appId: 'app-1',
      branchName: 'main',
      jobId: '7',
    });
  });

  it('sem o endereço de envio, para antes de iniciar', async () => {
    amplify.on(CreateDeploymentCommand).resolves({ jobId: '7', fileUploadUrls: {} });
    await expect(
      publicar(new AmplifyClient({}), () => Promise.resolve(), 'app-1', Buffer.from('zip')),
    ).rejects.toThrow('endereço de envio');
    expect(amplify.commandCalls(StartDeploymentCommand)).toHaveLength(0);
  });

  it('o envio é um PUT do zip, e um erro do S3 interrompe', async () => {
    const fetchFalso = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200 })
      .mockResolvedValueOnce({ ok: false, status: 403 });
    vi.stubGlobal('fetch', fetchFalso);
    await enviarPorPut('https://s3/assinado', Buffer.from('zip'));
    expect(fetchFalso).toHaveBeenCalledWith(
      'https://s3/assinado',
      expect.objectContaining({ method: 'PUT' }),
    );
    await expect(enviarPorPut('https://s3/assinado', Buffer.from('zip'))).rejects.toThrow('403');
  });
});
