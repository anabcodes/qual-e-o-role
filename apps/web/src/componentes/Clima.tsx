import { dadoComprado, hora } from '../formatos.js';
import type { ClimaECeu, Hora } from '../tipos.js';
import { Creditos } from './Creditos.js';
import {
  CeuChuva,
  CeuLua,
  CeuNeblina,
  CeuNuvem,
  CeuSol,
  CeuSolENuvem,
  CeuTrovoada,
  IconeDescer,
  IconeMoeda,
} from './Icones.js';

type Tempo =
  'sol' | 'lua' | 'sol-e-nuvem' | 'lua-e-nuvem' | 'nuvem' | 'chuva' | 'trovoada' | 'neblina';

/** Como está o céu naquela hora: o símbolo da MET Norway, e a chuva prevista por cima dele. */
export function tempoDaHora(h: Hora): Tempo | undefined {
  const simbolo = h.simbolo ?? '';
  const noite = simbolo.endsWith('_night');
  const chove = (h.chuvaMm ?? 0) > 0;
  if (simbolo.includes('thunder')) return 'trovoada';
  if (chove || /rain|showers|sleet/.test(simbolo)) return 'chuva';
  if (simbolo.startsWith('fog')) return 'neblina';
  if (simbolo.startsWith('cloudy') || simbolo.startsWith('snow')) return 'nuvem';
  if (simbolo.startsWith('partlycloudy')) return noite ? 'lua-e-nuvem' : 'sol-e-nuvem';
  if (simbolo.startsWith('clearsky') || simbolo.startsWith('fair')) return noite ? 'lua' : 'sol';
  return undefined;
}

const NOME_DO_TEMPO: Record<Tempo, string> = {
  sol: 'céu limpo',
  lua: 'céu limpo',
  'sol-e-nuvem': 'algumas nuvens',
  'lua-e-nuvem': 'algumas nuvens',
  nuvem: 'nublado',
  chuva: 'chuva',
  trovoada: 'chuva com trovoada',
  neblina: 'neblina',
};

function IconeDoTempo({ tempo }: { tempo: Tempo }) {
  return <span className="clima-hora-desenho">{desenhoDo(tempo)}</span>;
}

function desenhoDo(tempo: Tempo) {
  switch (tempo) {
    case 'sol':
      return <CeuSol />;
    case 'lua':
      return <CeuLua />;
    case 'sol-e-nuvem':
      return <CeuSolENuvem />;
    case 'lua-e-nuvem':
      return <CeuSolENuvem noite />;
    case 'nuvem':
      return <CeuNuvem />;
    case 'chuva':
      return <CeuChuva />;
    case 'trovoada':
      return <CeuTrovoada />;
    case 'neblina':
      return <CeuNeblina />;
  }
}

/** Uma frase só sobre a chuva, para ler de relance: quando chove, ou que não chove. */
export function resumoDaChuva(horas: readonly Hora[]): string {
  const comChuva = horas.filter((h) => {
    const tempo = tempoDaHora(h);
    return tempo === 'chuva' || tempo === 'trovoada';
  });
  const primeira = comChuva[0];
  const ultima = comChuva.at(-1);
  if (primeira === undefined || ultima === undefined) return 'Sem chuva prevista';
  if (primeira === ultima) return `Chuva prevista às ${hora(primeira.hora)}`;
  return `Chuva prevista entre ${hora(primeira.hora)} e ${hora(ultima.hora)}`;
}

/**
 * Clima e céu comprado, da MET Norway (RF-26), no mínimo que ajuda a decidir: uma frase sobre a
 * chuva e, se a pessoa quiser, a faixa hora a hora com o ícone do céu e a temperatura. O pôr do
 * sol e a lua não aparecem no cartão: o agente fala deles quando o pedido pede. Os milímetros
 * ficam só para leitores de tela; quem olha vê a nuvem de chuva.
 */
export function Clima({ dado, valor, titulo }: { dado: unknown; valor?: string; titulo?: string }) {
  const lido = dadoComprado<ClimaECeu>(dado);
  if (!lido) return null;
  const cabecalho = (
    <header className="comprado-cabecalho">
      <span className="rotulo">{titulo ?? 'Clima e céu'}</span>
      <span className="comprado-preco">
        <IconeMoeda tamanho={14} />
        {lido.encontrado ? 'comprado' : 'pago, sem informação'}
        {valor !== undefined && ` · ${valor}`}
      </span>
    </header>
  );
  if (!lido.encontrado) {
    return (
      <section className="comprado clima" aria-label="Clima e céu">
        {cabecalho}
        <p>{lido.motivo}</p>
      </section>
    );
  }
  const { horas } = lido.dados;
  const resumo = resumoDaChuva(horas);
  const chove = resumo !== 'Sem chuva prevista';
  return (
    <section className="comprado clima" aria-label="Clima e céu">
      {cabecalho}
      <p className={chove ? 'clima-resumo clima-resumo-chuva' : 'clima-resumo'}>
        {chove ? <CeuChuva /> : <CeuSol />}
        {resumo}
      </p>
      <details className="clima-detalhes">
        <summary>
          Ver hora a hora <IconeDescer />
        </summary>
        <ol className="clima-horas" aria-label="Previsão por hora">
          {horas.map((h) => {
            const tempo = tempoDaHora(h);
            const molhada = tempo === 'chuva' || tempo === 'trovoada';
            return (
              <li key={h.hora} className={molhada ? 'clima-hora clima-hora-chuva' : 'clima-hora'}>
                <span className="clima-hora-h">{hora(h.hora)}</span>
                <span className="clima-hora-icone">
                  {tempo === undefined ? '–' : <IconeDoTempo tempo={tempo} />}
                </span>
                {tempo !== undefined && (
                  <span className="so-leitor">
                    {NOME_DO_TEMPO[tempo]}
                    {molhada &&
                      h.chuvaMm !== undefined &&
                      `, ${h.chuvaMm.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm`}
                  </span>
                )}
                <span className="clima-hora-t">
                  {h.temperaturaC === undefined ? '–' : `${String(Math.round(h.temperaturaC))}°`}
                </span>
              </li>
            );
          })}
        </ol>
      </details>
      <Creditos creditos={lido.creditos} em={lido.consultadoEm} />
    </section>
  );
}
