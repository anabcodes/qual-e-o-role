// As fontes do design (Unbounded nos títulos, Onest no texto) vão no pacote do site, só com os
// caracteres latinos: nada é pedido ao Google Fonts.
import '@fontsource/onest/latin-400.css';
import '@fontsource/onest/latin-500.css';
import '@fontsource/onest/latin-600.css';
import '@fontsource/unbounded/latin-500.css';
import '@fontsource/unbounded/latin-600.css';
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
