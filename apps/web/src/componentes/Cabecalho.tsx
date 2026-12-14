import type { EstadoDaLocalizacao } from '../localizacao.js';
import { IconeAjustes, IconeLocal, IconeSemLocal } from './Icones.js';

export function Logo() {
  return (
    <div className="logo">
      <span className="logo-marca" aria-hidden="true">
        ?
      </span>
      <span className="logo-nome">Qual é o rolê?</span>
    </div>
  );
}

/** O ponto de partida atual. Sem serviço de endereço, mostra de onde veio a posição. */
function descricao(estado: EstadoDaLocalizacao): { antes: string; destaque: string } {
  switch (estado.tipo) {
    case 'procurando':
      return { antes: 'Procurando', destaque: 'sua localização…' };
    case 'pronta':
      if (estado.nome !== undefined) return { antes: 'Você está perto de', destaque: estado.nome };
      return estado.origem === 'mapa'
        ? { antes: 'Saindo do', destaque: 'ponto marcado no mapa' }
        : { antes: 'Usando', destaque: 'sua localização atual' };
    case 'negada':
    case 'fora':
      return { antes: '', destaque: 'Sem localização' };
  }
}

export function Localizacao({
  estado,
  aoMudar,
}: {
  estado: EstadoDaLocalizacao;
  aoMudar: () => void;
}) {
  if (estado.tipo === 'negada' || estado.tipo === 'fora') {
    return (
      <button type="button" className="local local-sem" onClick={aoMudar}>
        <IconeSemLocal tamanho={14} />
        Sem localização
      </button>
    );
  }
  const { antes, destaque } = descricao(estado);
  return (
    <button type="button" className="local" onClick={aoMudar}>
      <IconeLocal tamanho={16} />
      <span className="local-texto">
        {antes} <strong>{destaque}</strong>
      </span>
      <span className="local-mudar">
        Mudar<span className="so-largo"> localização</span>
      </span>
    </button>
  );
}

export function BotaoDeOpcoes({ aoAbrir }: { aoAbrir: () => void }) {
  return (
    <button type="button" className="botao-redondo" aria-label="Opções avançadas" onClick={aoAbrir}>
      <IconeAjustes />
    </button>
  );
}
