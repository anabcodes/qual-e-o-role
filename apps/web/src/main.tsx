import '@fontsource/bricolage-grotesque/500.css';
import '@fontsource/bricolage-grotesque/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import './estilos.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { criarAutenticacao } from './autenticacao.js';
import { carregarConfig } from './config.js';

const raiz = createRoot(document.getElementById('raiz') ?? document.body);

carregarConfig()
  .then((config) => {
    raiz.render(
      <StrictMode>
        <App
          config={config}
          autenticacao={criarAutenticacao(config)}
          geolocalizacao={navigator.geolocation}
        />
      </StrictMode>,
    );
  })
  .catch((erro: unknown) => {
    console.error(erro);
    raiz.render(
      <p className="carregando" role="alert">
        O site não está configurado: falta o config.json.
      </p>,
    );
  });
