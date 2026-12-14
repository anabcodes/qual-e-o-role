import { type SyntheticEvent, useState } from 'react';
import type { LugarAchado } from '../api.js';
import { estaCoberta, NOME_DA_CIDADE } from '../regiao.js';
import type { Posicao } from '../tipos.js';
import { IconeBusca, IconeMira, IconeVoltar } from './Icones.js';
import { Mapa } from './MapaSobDemanda.js';

type Busca =
  | { tipo: 'parada' }
  | { tipo: 'buscando' }
  | { tipo: 'achou'; opcoes: LugarAchado[] }
  | { tipo: 'nada' }
  | { tipo: 'falhou' };

/**
 * "De onde você sai?": digitar um lugar conhecido (M3) ou marcar o ponto com um toque no mapa
 * (RF-10). Endereço com número fica fora: não há serviço de endereço.
 */
export function MudarLocal({
  atual,
  aoVoltar,
  aoMarcar,
  aoBuscar,
  aoEscolherLugar,
  aoUsarLocalizacao,
}: {
  atual?: Posicao | undefined;
  aoVoltar: () => void;
  aoMarcar: (posicao: Posicao) => void;
  aoBuscar: (nome: string) => Promise<LugarAchado[]>;
  aoEscolherLugar: (lugar: LugarAchado) => void;
  aoUsarLocalizacao: () => void;
}) {
  const [nome, setNome] = useState('');
  const [busca, setBusca] = useState<Busca>({ tipo: 'parada' });
  const buscar = (evento: SyntheticEvent) => {
    evento.preventDefault();
    const texto = nome.trim();
    if (texto.length < 3) return;
    setBusca({ tipo: 'buscando' });
    aoBuscar(texto).then(
      (opcoes) => {
        setBusca(opcoes.length > 0 ? { tipo: 'achou', opcoes } : { tipo: 'nada' });
      },
      () => {
        setBusca({ tipo: 'falhou' });
      },
    );
  };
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
          <p>Digite um lugar ou toque no mapa</p>
        </div>
      </div>
      <div className="folha">
        <span className="folha-alca" aria-hidden="true" />
        <form className="busca-local" role="search" onSubmit={buscar}>
          <label htmlFor="busca-local-campo" className="suave pequeno">
            Digite um lugar conhecido
          </label>
          <div className="campo">
            <input
              id="busca-local-campo"
              value={nome}
              placeholder="Ex.: UFMS, Parque das Nações Indígenas"
              autoComplete="off"
              maxLength={120}
              onChange={(e) => {
                setNome(e.target.value);
              }}
            />
            <button
              type="submit"
              aria-label="Buscar"
              disabled={nome.trim().length < 3 || busca.tipo === 'buscando'}
            >
              <IconeBusca tamanho={20} />
            </button>
          </div>
          {busca.tipo === 'buscando' && <p className="suave pequeno">Procurando…</p>}
          {busca.tipo === 'nada' && (
            <p className="suave pequeno">
              Não achei esse lugar. Tente outro nome ou marque no mapa.
            </p>
          )}
          {busca.tipo === 'falhou' && (
            <p className="suave pequeno">Não consegui procurar agora. Tente de novo.</p>
          )}
          {busca.tipo === 'achou' && (
            <ul className="busca-local-opcoes" aria-label="Lugares encontrados">
              {busca.opcoes.map((lugar) => (
                <li key={lugar.id}>
                  <button
                    type="button"
                    className="busca-local-opcao"
                    onClick={() => {
                      aoEscolherLugar(lugar);
                    }}
                  >
                    <strong>{lugar.nome}</strong>
                    <span className="suave pequeno">{lugar.tipo}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </form>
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
