import type { ReactNode } from 'react';
import { dadoComprado, usdc } from '../formatos.js';
import type { ClimaECeu, Resposta } from '../tipos.js';
import { CartaoDeLugar } from './CartaoDeLugar.js';
import { Clima } from './Clima.js';
import { Compras } from './Compras.js';
import { IconeAlerta, IconeNuvem } from './Icones.js';

/** Atalhos depois de uma recusa: convidam a voltar ao rolê (design, "Pedido fora do escopo"). */
export const ATALHOS_DA_RECUSA = [
  'Um café pra trabalhar',
  'Dar uma volta ao ar livre',
  'Me surpreenda',
];

/** Quantas perguntas o agente faz antes de recomendar (RF-05). */
const PERGUNTAS_NO_MAXIMO = 2;

interface PropsDaResposta {
  resposta: Resposta;
  /** Quantas perguntas seguidas o agente já fez, contando esta. */
  numeroDaPergunta: number;
  /** A opção que a pessoa escolheu, se já respondeu. */
  escolhida?: string | undefined;
  /** Só a última resposta aceita cliques nas opções. */
  ativa: boolean;
  aoResponder: (texto: string) => void;
  aoAjustarTeto: () => void;
  selecionado?: string | undefined;
  aoSelecionar: (id: string) => void;
  /** O mapa dentro da resposta, no celular. */
  mapa?: ReactNode;
}

function vaiChover(resposta: Resposta): boolean {
  const climas = [resposta.climaDaRegiao, ...resposta.lugares.map((l) => l.clima)];
  return climas.some((dado) => {
    const lido = dadoComprado<ClimaECeu>(dado);
    return lido?.encontrado === true && lido.dados.chuva.vaiChover;
  });
}

function Opcoes({
  opcoes,
  escolhida,
  ativa,
  aoResponder,
}: {
  opcoes: readonly string[];
  escolhida?: string | undefined;
  ativa: boolean;
  aoResponder: (texto: string) => void;
}) {
  return (
    <div className="opcoes">
      {opcoes.map((opcao, indice) => (
        <button
          key={opcao}
          type="button"
          className={indice === 0 ? 'pilula pilula-destaque' : 'pilula'}
          aria-pressed={escolhida === opcao}
          disabled={!ativa}
          onClick={() => {
            aoResponder(opcao);
          }}
        >
          {opcao}
        </button>
      ))}
    </div>
  );
}

export function RespostaDoAgente({
  resposta,
  numeroDaPergunta,
  escolhida,
  ativa,
  aoResponder,
  aoAjustarTeto,
  selecionado,
  aoSelecionar,
  mapa,
}: PropsDaResposta) {
  const chuva = vaiChover(resposta);
  const pago = (oferta: string, lugar?: string) => {
    const compra = resposta.compras.find(
      (c) => c.oferta === oferta && c.lugar === lugar && c.estado !== 'liberada',
    );
    return compra && usdc(compra.valor);
  };
  const precoDoClimaDaRegiao = resposta.compras.find(
    (c) =>
      c.oferta === 'clima' &&
      c.estado !== 'liberada' &&
      !resposta.lugares.some((l) => l.nome === c.lugar),
  );

  if (resposta.foraDoEscopo) {
    return (
      <div className="resposta">
        <p className="texto-do-agente">{resposta.texto}</p>
        <Opcoes
          opcoes={ATALHOS_DA_RECUSA}
          escolhida={escolhida}
          ativa={ativa}
          aoResponder={aoResponder}
        />
        <p className="nada-comprado">Nada foi comprado nesse pedido.</p>
      </div>
    );
  }

  const { pergunta } = resposta;
  const deChuva = pergunta !== undefined && /chuv/i.test(pergunta.texto);
  // Quando o texto é a própria pergunta, ele aparece uma vez só, dentro do bloco da pergunta.
  const textoSolto = resposta.texto !== '' && resposta.texto !== pergunta?.texto;
  const houveCompra = resposta.compras.length > 0 || resposta.bloqueios.length > 0;
  return (
    <div className="resposta">
      {textoSolto && <p className="texto-do-agente">{resposta.texto}</p>}
      {resposta.avisos.map((aviso) => (
        <div key={aviso} role="status" className="aviso">
          <IconeAlerta tamanho={18} espessura={2.2} />
          <span>{aviso}</span>
        </div>
      ))}
      {pergunta && (
        <div className={deChuva ? 'pergunta pergunta-chuva' : 'pergunta'}>
          <span className="pergunta-rotulo">
            {deChuva && <IconeNuvem tamanho={18} />}
            {numeroDaPergunta <= PERGUNTAS_NO_MAXIMO
              ? `Pergunta ${String(numeroDaPergunta)} de ${String(PERGUNTAS_NO_MAXIMO)}`
              : 'Pergunta'}
          </span>
          <p className="pergunta-texto">{pergunta.texto}</p>
          <Opcoes
            opcoes={pergunta.opcoes}
            escolhida={escolhida}
            ativa={ativa}
            aoResponder={aoResponder}
          />
          {ativa && <p className="suave pequeno">Ou escreva do seu jeito aí embaixo.</p>}
        </div>
      )}
      {resposta.padroes.length > 0 && (
        <p className="padroes">
          Considerei: {resposta.padroes.join(' · ')}. Se for diferente, é só dizer.
        </p>
      )}
      {resposta.climaDaRegiao !== undefined && (
        <Clima
          dado={resposta.climaDaRegiao}
          {...(precoDoClimaDaRegiao && { valor: usdc(precoDoClimaDaRegiao.valor) })}
        />
      )}
      {mapa}
      {resposta.lugares.length > 0 && (
        <div className="cartoes">
          {resposta.lugares.map((lugar, indice) => {
            const ficha = pago('ficha', lugar.nome);
            const guia = pago('guia', lugar.nome);
            const clima = pago('clima', lugar.nome);
            return (
              <CartaoDeLugar
                key={lugar.id}
                lugar={lugar}
                numero={indice + 1}
                selecionado={selecionado === lugar.id}
                aoSelecionar={aoSelecionar}
                chuva={chuva}
                precos={{
                  ...(ficha !== undefined && { ficha }),
                  ...(guia !== undefined && { guia }),
                  ...(clima !== undefined && { clima }),
                }}
              />
            );
          })}
        </div>
      )}
      {(houveCompra || resposta.lugares.length > 0) && (
        <Compras resposta={resposta} aoAjustarTeto={aoAjustarTeto} />
      )}
      {resposta.creditos.length > 0 && (
        <ul className="creditos">
          {resposta.creditos.map((credito) => (
            <li key={credito}>{credito}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
