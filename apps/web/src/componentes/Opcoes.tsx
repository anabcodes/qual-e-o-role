import { useEffect, useRef, useState } from 'react';
import { ErroDaApi, type ApiDoBuyer } from '../api.js';
import { usdc } from '../formatos.js';
import { IconeCadeado, IconeFechar } from './Icones.js';

/** As opções do teto na tela, de 0 a 0,05 (design, Opções avançadas). */
export const TETOS = ['0', '0.01', '0.02', '0.03', '0.04', '0.05'];

const DICAS: Record<string, string> = {
  '0.01': 'Dá pra uma Ficha por pedido.',
  '0.02': 'Dá pra duas Fichas, ou o Clima e céu.',
  '0.03': 'Dá pra um Guia, ou Clima e céu + uma Ficha.',
  '0.04': 'Dá pra um Guia + uma Ficha, ou o Clima e céu + duas Fichas.',
  '0.05': 'Dá pra um Guia + o Clima e céu, por exemplo. Esse é o padrão.',
};

/** "0.050000" e "0.05" são o mesmo teto. */
function normalizar(valor: string): string {
  return String(Number(valor));
}

/**
 * O teto de gasto por pedido (RF-29). Ele só muda aqui, nunca pelo chat: o agente não tem
 * ferramenta para isso.
 */
export function Opcoes({
  api,
  aoFechar,
  aoSair,
}: {
  api: ApiDoBuyer;
  aoFechar: () => void;
  aoSair: () => void;
}) {
  const [teto, setTeto] = useState<string>();
  const [escolhido, setEscolhido] = useState<string>();
  const [erro, setErro] = useState<string>();
  const [salvando, setSalvando] = useState(false);
  const fechar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    fechar.current?.focus();
    let ativo = true;
    api
      .lerConfig()
      .then((config) => {
        if (!ativo) return;
        setTeto(normalizar(config.teto));
        setEscolhido(normalizar(config.teto));
      })
      .catch(() => {
        if (ativo) setErro('Não consegui ler o teto agora. Tente de novo daqui a pouco.');
      });
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') aoFechar();
    };
    document.addEventListener('keydown', aoTeclar);
    return () => {
      ativo = false;
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [api, aoFechar]);

  const salvar = async () => {
    if (escolhido === undefined) return;
    if (escolhido === teto) {
      aoFechar();
      return;
    }
    setSalvando(true);
    setErro(undefined);
    try {
      await api.definirTeto(escolhido);
      aoFechar();
    } catch (e) {
      setErro(e instanceof ErroDaApi ? e.message : 'Não consegui salvar. Tente de novo.');
      setSalvando(false);
    }
  };

  const fora = escolhido !== undefined && !TETOS.includes(escolhido);
  return (
    <div className="fundo-do-dialogo">
      <div role="dialog" aria-modal="true" aria-labelledby="opcoes-titulo" className="dialogo">
        <div className="dialogo-topo">
          <h1 id="opcoes-titulo">Opções avançadas</h1>
          <button
            ref={fechar}
            type="button"
            className="botao-redondo"
            aria-label="Fechar"
            onClick={aoFechar}
          >
            <IconeFechar tamanho={18} espessura={2.2} />
          </button>
        </div>
        <div className="dialogo-corpo">
          <div>
            <h2>Teto de gasto por pedido</h2>
            <p className="suave">
              A busca de lugares é sempre grátis. Quando uma informação extra muda a resposta, o app
              compra sozinho, até esse limite.
            </p>
          </div>
          <p className="teto-valor">
            <span>{escolhido === undefined ? '…' : usdc(escolhido)}</span> USDC de teste
          </p>
          <div role="radiogroup" aria-label="Teto" className="tetos">
            {TETOS.map((valor) => (
              <button
                key={valor}
                type="button"
                role="radio"
                aria-checked={escolhido === valor}
                disabled={escolhido === undefined}
                onClick={() => {
                  setEscolhido(valor);
                }}
              >
                {valor === '0' ? '0' : usdc(valor)}
              </button>
            ))}
          </div>
          <p className="caixa-suave">
            {escolhido === '0'
              ? 'Compras desligadas. Você vê só o que é grátis: nome, tipo, distância e fonte de cada lugar.'
              : fora
                ? 'Esse teto foi configurado fora da tela. Escolha um dos valores acima para trocar.'
                : (DICAS[escolhido ?? ''] ?? '')}
          </p>
          <div className="ofertas">
            <span className="rotulo">O que pode ser comprado</span>
            <p>
              <span>
                <strong>Ficha</strong> · o que é, história, site, 1 foto
              </span>
              <span>0,01</span>
            </p>
            <p>
              <span>
                <strong>Clima e céu</strong> · chuva, temperatura, pôr do sol, lua
              </span>
              <span>0,02</span>
            </p>
            <p>
              <span>
                <strong>Guia</strong> · resumo, o que fazer, até 3 fotos
              </span>
              <span>0,03</span>
            </p>
          </div>
          <p className="caixa-cadeado">
            <IconeCadeado tamanho={18} />
            <span>
              O teto só muda aqui. Se alguém pedir no chat pra gastar mais, o agente não aumenta.
            </span>
          </p>
          {erro !== undefined && (
            <p role="alert" className="erro">
              {erro}
            </p>
          )}
        </div>
        <div className="dialogo-rodape">
          <button type="button" className="link sair" onClick={aoSair}>
            Sair da conta
          </button>
          <button type="button" className="botao-secundario" onClick={aoFechar}>
            Cancelar
          </button>
          <button
            type="button"
            className="botao"
            disabled={escolhido === undefined || salvando}
            onClick={() => void salvar()}
          >
            Salvar
          </button>
        </div>
      </div>
    </div>
  );
}
