import { useState } from 'react';
import { estaCoberta, NOME_DA_CIDADE } from '../regiao.js';
import type { Posicao } from '../tipos.js';
import { IconeMira, IconeVoltar } from './Icones.js';
import { Mapa } from './MapaSobDemanda.js';

/** "De onde você sai?": marcar o ponto de partida com um toque no mapa (RF-10). */
export function MudarLocal({
  atual,
  aoVoltar,
  aoMarcar,
  aoUsarLocalizacao,
}: {
  atual?: Posicao | undefined;
  aoVoltar: () => void;
  aoMarcar: (posicao: Posicao) => void;
  aoUsarLocalizacao: () => void;
}) {
  const [marcado, setMarcado] = useState<Posicao | undefined>(
    atual && estaCoberta(atual) ? atual : undefined,
  );
  const coberto = marcado !== undefined && estaCoberta(marcado);
  return (
    <div
      className="mudar-local"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mudar-local-titulo"
    >
      <Mapa
        className="mapa-cheio"
        rotulo="Mapa para marcar o ponto de partida"
        marcado={marcado}
        aoClicar={setMarcado}
      />
      <div className="mudar-local-topo">
        <button type="button" className="botao-quadrado" aria-label="Voltar" onClick={aoVoltar}>
          <IconeVoltar tamanho={20} espessura={2.2} />
        </button>
        <div>
          <h1 id="mudar-local-titulo">De onde você sai?</h1>
          <p>Toque no mapa para marcar o ponto</p>
        </div>
      </div>
      <div className="folha">
        <span className="folha-alca" aria-hidden="true" />
        <div>
          <span className="suave pequeno">Ponto marcado</span>
          <p className="folha-ponto">
            {marcado === undefined
              ? 'Nenhum ponto ainda'
              : coberto
                ? 'Ponto marcado no mapa'
                : `Fora de ${NOME_DA_CIDADE}: marque um ponto dentro da cidade`}
          </p>
        </div>
        <button
          type="button"
          className="botao botao-grande"
          disabled={!coberto}
          onClick={() => {
            if (marcado) aoMarcar(marcado);
          }}
        >
          Sair deste ponto
        </button>
        <button type="button" className="botao-secundario" onClick={aoUsarLocalizacao}>
          <IconeMira tamanho={16} />
          Usar minha localização atual
        </button>
      </div>
    </div>
  );
}
