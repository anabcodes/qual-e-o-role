import type { ReactNode } from 'react';
import { dadoComprado, hora, usdc } from '../formatos.js';
import type { ClimaECeu, Resposta } from '../tipos.js';
import { CartaoDeLugar } from './CartaoDeLugar.js';
import { Clima } from './Clima.js';
import { Compras } from './Compras.js';
import { type CriarVotacao, PorEmVotacao } from './PorEmVotacao.js';
import { TextoDoAgente } from './TextoDoAgente.js';
import { IconeAlerta, IconeConversas, IconeNuvem } from './Icones.js';

/** Atalhos depois de uma recusa: convidam a voltar ao rolê (design, "Pedido fora do escopo"). */
export const ATALHOS_DA_RECUSA = [
  'Um café pra trabalhar',
  'Dar uma volta ao ar livre',
  'Me surpreenda',
];

interface PropsDaResposta {
  resposta: Resposta;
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
  /** "Pôr em votação" (M9): só nas respostas com duas opções ou mais. */
  criarVotacao?: CriarVotacao | undefined;
  /** O id da resposta: a votação criada fica lembrada neste aparelho (M13). */
  chaveDaVotacao?: string | undefined;
}

/** "meta (1, 2), OpenStreetMap (3)": de que base do Overture veio cada lugar (RF-37). */
export function fontesDosLugares(resposta: Resposta): string {
  const porFonte = new Map<string, number[]>();
  resposta.lugares.forEach((lugar, indice) => {
    for (const { dataset } of lugar.fontes) {
      const numeros = porFonte.get(dataset) ?? [];
      if (!numeros.includes(indice + 1)) numeros.push(indice + 1);
      porFonte.set(dataset, numeros);
    }
  });
  return [...porFonte].map(([fonte, numeros]) => `${fonte} (${numeros.join(', ')})`).join(', ');
}

function vaiChover(resposta: Resposta): boolean {
  const climas = [resposta.climaDaRegiao, ...resposta.lugares.map((l) => l.clima)];
  return climas.some((dado) => {
    const lido = dadoComprado<ClimaECeu>(dado);
    return lido?.encontrado === true && lido.dados.chuva.vaiChover;
  });
}

type Reaproveitado = NonNullable<Resposta['reaproveitados']>[number];

/** "Usei a previsão da resposta anterior, consultada às 10h05." (M1.1) */
function textoDoReaproveitado(dado: Reaproveitado): string {
  const quando = hora(dado.consultadoEm);
  if (dado.oferta === 'clima') {
    return `Usei a previsão da resposta anterior, consultada às ${quando}.`;
  }
  const nome = dado.oferta === 'guia' ? 'o Guia' : 'a Ficha';
  const de = dado.lugar !== undefined ? ` de ${dado.lugar}` : '';
  const consultado = dado.oferta === 'guia' ? 'consultado' : 'consultada';
  return `Usei ${nome}${de} da resposta anterior, ${consultado} às ${quando}.`;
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
      {opcoes.map((opcao) => (
        <button
          key={opcao}
          type="button"
          className="pilula resposta-rapida"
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
  escolhida,
  ativa,
  aoResponder,
  aoAjustarTeto,
  selecionado,
  aoSelecionar,
  mapa,
  criarVotacao,
  chaveDaVotacao,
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
        <p className="texto-do-agente">
          <TextoDoAgente texto={resposta.texto} />
        </p>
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
  // Depois de recomendar, a pergunta para afinar a busca aparece abaixo dos cartões.
  const depoisDosLugares = resposta.lugares.length > 0;
  const blocoDaPergunta = pergunta && (
    <div className={deChuva ? 'pergunta pergunta-chuva' : 'pergunta'}>
      <p className="pergunta-texto">
        <span className="pergunta-icone" aria-hidden="true">
          {deChuva ? <IconeNuvem tamanho={18} /> : <IconeConversas tamanho={18} />}
        </span>
        <TextoDoAgente texto={pergunta.texto} />
      </p>
      <Opcoes
        opcoes={pergunta.opcoes}
        escolhida={escolhida}
        ativa={ativa}
        aoResponder={aoResponder}
      />
    </div>
  );
  const houveCompra = resposta.compras.length > 0 || resposta.bloqueios.length > 0;
  const mostrarCompras = houveCompra || resposta.lugares.length > 0;
  const votacao = resposta.lugares.length >= 2 ? criarVotacao : undefined;
  return (
    <div className="resposta">
      {textoSolto && (
        <p className="texto-do-agente">
          <TextoDoAgente texto={resposta.texto} />
        </p>
      )}
      {resposta.avisos.map((aviso) => (
        <div key={aviso} role="status" className="aviso">
          <IconeAlerta tamanho={18} espessura={2.2} />
          <span>{aviso}</span>
        </div>
      ))}
      {!depoisDosLugares && blocoDaPergunta}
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
      {(resposta.reaproveitados ?? []).map((dado) => (
        <p key={`${dado.oferta}-${dado.lugar ?? ''}`} className="suave pequeno">
          {textoDoReaproveitado(dado)}
        </p>
      ))}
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
      {depoisDosLugares && blocoDaPergunta}
      {(votacao !== undefined || mostrarCompras) && (
        <div className="acoes-da-resposta">
          {votacao !== undefined && <PorEmVotacao criar={votacao} chave={chaveDaVotacao} />}
          {mostrarCompras && <Compras resposta={resposta} aoAjustarTeto={aoAjustarTeto} />}
        </div>
      )}
      {(resposta.lugares.length > 0 || resposta.creditos.length > 0) && (
        <ul className="creditos rodape-da-resposta">
          {/* O banco não tem horário de funcionamento (RF-15): um aviso só, e não um por cartão. */}
          {resposta.lugares.length > 0 && <li>Confirme o horário no lugar antes de ir</li>}
          {resposta.creditos.map((credito) => (
            <li key={credito}>{credito}</li>
          ))}
          {fontesDosLugares(resposta) !== '' && (
            <li>Fonte de cada lugar no Overture: {fontesDosLugares(resposta)}</li>
          )}
        </ul>
      )}
    </div>
  );
}
