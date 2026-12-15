import type { EstadoDaLocalizacao, NomeDoLocal } from '../localizacao.js';
import {
  IconeAjustes,
  IconeDescer,
  IconeEstrela,
  IconeSemLocal,
  IlustraMarca,
  IlustraPino,
} from './Icones.js';

export function Logo() {
  return (
    <div className="logo">
      <IlustraMarca />
      <span className="logo-nome">
        qual é o <span className="logo-destaque">rolê</span>?
      </span>
    </div>
  );
}

/**
 * O ponto de partida atual, com nome quando há (M3): o lugar escolhido, o lugar conhecido mais
 * perto ou, fora da cobertura, bairro e cidade.
 */
function descricao(
  estado: Exclude<EstadoDaLocalizacao, { tipo: 'negada' }>,
  local: NomeDoLocal,
): { antes: string; destaque: string } {
  if (estado.tipo === 'procurando') return { antes: 'Procurando', destaque: 'sua localização…' };
  if (estado.nome !== undefined) return { antes: 'Saindo de perto de', destaque: estado.nome };
  if (estado.origem === 'aparelho') {
    if (local.nome === undefined) return { antes: 'Usando', destaque: 'sua localização atual' };
    return estado.coberta
      ? { antes: 'Você está perto de', destaque: local.nome }
      : { antes: 'Você está em', destaque: local.nome };
  }
  return local.nome !== undefined
    ? { antes: 'Saindo de perto de', destaque: local.nome }
    : { antes: 'Saindo do', destaque: 'ponto marcado no mapa' };
}

export function Localizacao({
  estado,
  local = {},
  aoMudar,
}: {
  estado: EstadoDaLocalizacao;
  local?: NomeDoLocal;
  aoMudar: () => void;
}) {
  if (estado.tipo === 'negada') {
    return (
      <button type="button" className="local local-sem" onClick={aoMudar}>
        <IconeSemLocal tamanho={14} />
        Sem localização
      </button>
    );
  }
  const { antes, destaque } = descricao(estado, local);
  return (
    <button type="button" className="local" onClick={aoMudar}>
      <span className="local-icone">
        <IlustraPino />
      </span>
      <span className="local-texto">
        <span className="local-antes">{antes} </span>
        <strong>{destaque}</strong>
      </span>
      <span className="local-mudar">
        Mudar<span className="so-leitor"> localização</span>
        <IconeDescer tamanho={14} espessura={2.4} />
      </span>
    </button>
  );
}

/** Abre "Meus lugares" (M6). */
export function BotaoDeMeusLugares({ aoAbrir }: { aoAbrir: () => void }) {
  return (
    <button type="button" className="botao-redondo" aria-label="Meus lugares" onClick={aoAbrir}>
      <IconeEstrela />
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
