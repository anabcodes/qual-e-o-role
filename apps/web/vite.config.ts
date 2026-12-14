import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// O site lê o config.json ao abrir (public/ no local; na AWS, gerado pelo CDK).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  // O MapLibre sozinho tem cerca de 1 MB; ele fica num pedaço à parte, baixado só com o mapa.
  build: { chunkSizeWarningLimit: 1200 },
});
