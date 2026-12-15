import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * `npm run dev:aws`: o site local usa o public/config.aws.json (a API e o login na AWS) no lugar do
 * config.json, sem mexer nele. Os valores não são segredos: são os que todo site com Cognito
 * entrega ao navegador.
 */
function configDaAws(): Plugin {
  return {
    name: 'config-da-aws',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url?.startsWith('/config.json')) req.url = '/config.aws.json';
        next();
      });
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
