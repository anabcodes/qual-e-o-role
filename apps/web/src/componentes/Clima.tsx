import { dadoComprado, hora } from '../formatos.js';
import type { ClimaECeu } from '../tipos.js';
import { Creditos } from './Creditos.js';

/** Clima e céu comprado: próximas 12 h, pôr do sol e lua, da MET Norway (RF-26). */
export function Clima({ dado, valor, titulo }: { dado: unknown; valor?: string; titulo?: string }) {
  const lido = dadoComprado<ClimaECeu>(dado);
  if (!lido) return null;
  const cabecalho = (
    <header className="comprado-cabecalho">
      <span className="rotulo">{titulo ?? 'Clima e céu · próximas 12 h'}</span>
      <span className="comprado-preco">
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
  const { sol, lua, horas } = lido.dados;
  return (
    <section className="comprado clima" aria-label="Clima e céu">
      {cabecalho}
      <dl className="clima-ceu">
        {sol.por !== undefined && (
          <div>
            <dt>Pôr do sol</dt>
            <dd>{hora(sol.por)}</dd>
          </div>
        )}
        {lua && (
          <div>
            <dt>Lua</dt>
            <dd>{lua.fase}</dd>
          </div>
        )}
      </dl>
      <ol className="clima-horas" aria-label="Previsão por hora">
        {horas.map((h) => {
          const chove = (h.chuvaMm ?? 0) > 0;
          return (
            <li key={h.hora} className={chove ? 'clima-hora clima-hora-chuva' : 'clima-hora'}>
              <span className="clima-hora-h">{hora(h.hora)}</span>
              <span className="clima-hora-t">
                {h.temperaturaC === undefined ? '–' : `${String(Math.round(h.temperaturaC))}°`}
              </span>
              <span className="clima-hora-c">
                {h.chuvaMm === undefined
                  ? '–'
                  : `${h.chuvaMm.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mm`}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="legenda">Chuva prevista por hora, em milímetros · Dados da MET Norway</p>
      <Creditos creditos={lido.creditos} em={lido.consultadoEm} />
    </section>
  );
}
