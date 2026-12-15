import { NOME_DA_OFERTA, usdc } from '../formatos.js';
import type { Resposta } from '../tipos.js';
import { IconeMoeda } from './Icones.js';

const BASESCAN = 'https://sepolia.basescan.org/tx/';

/**
 * As compras, os bloqueios e o total do pedido (RF-27), num bloco discreto e fechado: a pessoa
 * abre se quiser ver cada compra e o pagamento no BaseScan. Tudo vem do extrato do orçamento, montado
 * pelo código; o modelo não escreve nada aqui.
 */
export function Compras({
  resposta,
  aoAjustarTeto,
}: {
  resposta: Resposta;
  aoAjustarTeto: () => void;
}) {
  const { compras, bloqueios, total } = resposta;
  if (compras.length === 0 && bloqueios.length === 0) {
    return <p className="nada-comprado">Nada foi comprado nesse pedido.</p>;
  }
  const teto = Number(total.teto);
  const usado = Number(total.gasto) + Number(total.reservado);
  const parte = teto > 0 ? Math.min(100, (usado / teto) * 100) : 0;
  const sobra = Math.max(0, teto - usado);
  return (
    <details className="compras">
      <summary>
        <IconeMoeda />
        <span className="compras-titulo">Informações compradas</span>
        <span className="compras-total">
          <strong>{usdc(total.gasto)}</strong> de {usdc(total.teto)}
        </span>
        <span className="compras-ver" aria-hidden="true" />
      </summary>
      <div className="compras-corpo">
        <div
          className="barra"
          role="meter"
          aria-label="Gasto do teto"
          aria-valuemin={0}
          aria-valuemax={teto}
          aria-valuenow={usado}
        >
          <div style={{ width: `${String(parte)}%` }} />
        </div>
        <ul className="compras-lista">
          {compras.map((compra) => (
            <li key={`${compra.oferta}-${compra.em}`}>
              <span>
                <strong>{NOME_DA_OFERTA[compra.oferta]}</strong>
                {compra.lugar !== undefined && ` · ${compra.lugar}`}
                {compra.motivo !== undefined && (
                  <>
                    <br />
                    <span className="suave">{compra.motivo}</span>
                  </>
                )}
                {compra.estado === 'reservada' && (
                  <>
                    <br />
                    <span className="suave">Aguardando a confirmação do pagamento.</span>
                  </>
                )}
                {compra.estado === 'liberada' && (
                  <>
                    <br />
                    <span className="suave">Não foi cobrada: o valor voltou para o teto.</span>
                  </>
                )}
                {compra.transacao !== undefined && /^0x[0-9a-fA-F]{64}$/.test(compra.transacao) && (
                  <>
                    <br />
                    <a
                      href={`${BASESCAN}${compra.transacao}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Ver o pagamento no BaseScan
                    </a>
                  </>
                )}
              </span>
              <span className="valor">
                {compra.estado === 'liberada' ? '—' : usdc(compra.valor)}
              </span>
            </li>
          ))}
          {bloqueios.map((bloqueio) => (
            <li key={`${bloqueio.oferta}-${bloqueio.em}`} className="bloqueio">
              <span>
                {NOME_DA_OFERTA[bloqueio.oferta]}
                {bloqueio.lugar !== undefined && ` de ${bloqueio.lugar}`} não comprada:{' '}
                {bloqueio.motivo}
              </span>
              <span className="valor">—</span>
            </li>
          ))}
        </ul>
        <p className="suave pequeno">
          Valores em USDC de teste · Sobrou {usdc(String(sobra))} do teto
        </p>
        <button type="button" className="link" onClick={aoAjustarTeto}>
          Ajustar o teto em Opções avançadas
        </button>
      </div>
    </details>
  );
}
