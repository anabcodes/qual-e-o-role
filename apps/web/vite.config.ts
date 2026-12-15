import { copyFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Modo `aws`: o site usa o public/config.aws.json (a API e o login na AWS) no lugar do config.json,
 * sem mexer nele. Os valores não são segredos: são os que todo site com Cognito entrega ao
 * navegador.
 *
 * - `npm run dev:aws`: o servidor local responde o config.json com o config.aws.json;
 * - `npm run build:aws` (M15): o build sai com o config.aws.json no lugar do config.json, pronto
 *   para o Amplify, e sem a cópia do config.aws.json.
 */
function configDaAws(): Plugin {
  let saida = 'dist';
  return {
    name: 'config-da-aws',
    configResolved(config) {
      saida = join(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url?.startsWith('/config.json')) req.url = '/config.aws.json';
        next();
      });
    },
    closeBundle() {
      copyFileSync(join(saida, 'config.aws.json'), join(saida, 'config.json'));
      rmSync(join(saida, 'config.aws.json'));
    },
  };
}

// O site lê o config.json ao abrir (public/ no local; na AWS, gerado pelo CDK).
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'aws' ? [configDaAws()] : [])],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  // O MapLibre sozinho tem cerca de 1 MB; ele fica num pedaço à parte, baixado só com o mapa.
  build: { chunkSizeWarningLimit: 1200 },
}));
