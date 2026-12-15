import { type ReactNode, type SubmitEvent, useEffect, useRef, useState } from 'react';
import { NOME_DA_CIDADE } from '../regiao.js';
import {
  IconeEnviar,
  IlustraArLivre,
  IlustraComer,
  IlustraCriancas,
  IlustraCultura,
  IlustraDado,
  IlustraEsporte,
  IlustraNoite,
} from './Icones.js';

/** As categorias do início e o começo da frase que cada uma escreve no pedido. */
export const CATEGORIAS: { nome: string; frase: string; icone: ReactNode }[] = [
  { nome: 'Comer', frase: 'Quero comer alguma coisa', icone: <IlustraComer /> },
  { nome: 'Esporte', frase: 'Quero fazer um esporte', icone: <IlustraEsporte /> },
  { nome: 'Cultura', frase: 'Quero um rolê de cultura', icone: <IlustraCultura /> },
  { nome: 'Ar livre', frase: 'Quero um rolê ao ar livre', icone: <IlustraArLivre /> },
  { nome: 'Noite', frase: 'Quero um rolê à noite', icone: <IlustraNoite /> },
  { nome: 'Com crianças', frase: 'Quero um rolê com crianças', icone: <IlustraCriancas /> },
];

/** Os ajustes opcionais, que aparecem depois de escolher uma categoria. */
const AJUSTES = [
  {
    campo: 'companhia',
    titulo: 'Com quem?',
    opcoes: [
      ['Só eu', 'só eu'],
      ['A dois', 'a dois'],
      ['Com amigos', 'com amigos'],
      ['Com a família', 'com a família'],
    ],
  },
  {
    campo: 'quando',
    titulo: 'Quando?',
    opcoes: [
      ['De manhã', 'de manhã'],
      ['À tarde', 'à tarde'],
      ['À noite', 'à noite'],
    ],
  },
] as const;

type Campo = (typeof AJUSTES)[number]['campo'];
type Escolhas = { categoria?: string | undefined } & Partial<Record<Campo, string | undefined>>;

export const SURPRESA = 'Me surpreenda';

type Periodo = 'manha' | 'tarde' | 'noite';

export function periodoDe(hora: number): Periodo {
  if (hora < 5) return 'noite';
  if (hora < 12) return 'manha';
  if (hora < 18) return 'tarde';
  return 'noite';
}

const SAUDACAO: Record<Periodo, string> = {
  manha: 'Bom dia!',
  tarde: 'Boa tarde!',
  noite: 'Boa noite!',
};

/** Os exemplos do campo vazio mudam com a hora do dia e se revezam. */
export const EXEMPLOS: Record<Periodo, readonly string[]> = {
  manha: [
    'café da manhã caprichado perto daqui',
    'caminhar num parque antes do calor',
    'uma feira pra passear',
    'algo tranquilo com as crianças',
  ],
  tarde: [
    'tereré com a galera no fim da tarde',
    'onde ver o pôr do sol hoje',
    'um rolê coberto se chover',
    'sorvete perto daqui',
  ],
  noite: [
    'sobá depois das 22h',
    'barzinho tranquilo pra conversar',
    'rolê de graça pra hoje',
    'música ao vivo perto daqui',
  ],
};

const TROCA_DO_EXEMPLO_MS = 3200;
const GIRO_DO_DADO_MS = 70;
const GIROS_DO_DADO = 5;
const POUSO_DO_DADO_MS = 300;

function frase(escolhas: Escolhas): string {
  const categoria = CATEGORIAS.find((c) => c.nome === escolhas.categoria);
  if (categoria === undefined) return '';
  const partes = AJUSTES.map(
    ({ campo, opcoes }) => opcoes.find(([nome]) => nome === escolhas[campo])?.[1],
  ).filter((p) => p !== undefined);
  return [categoria.frase, ...partes].join(', ');
}

/** Com "menos movimento" ligado (ou sem como saber), o dado não gira: o pedido sai direto. */
function semAnimacao(): boolean {
  return (
    typeof window.matchMedia !== 'function' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function useDado(aoParar: () => void) {
  const [face, setFace] = useState(5);
  const [fase, setFase] = useState<'parado' | 'rolando' | 'pousando'>('parado');
  const relogios = useRef<number[]>([]);

  useEffect(
    () => () => {
      relogios.current.forEach((r) => {
        window.clearTimeout(r);
      });
    },
    [],
  );

  const jogar = () => {
    if (fase !== 'parado') return;
    if (semAnimacao()) {
      aoParar();
      return;
    }
    setFase('rolando');
    for (let giro = 1; giro <= GIROS_DO_DADO; giro++) {
      relogios.current.push(
        window.setTimeout(() => {
          setFace(1 + Math.floor(Math.random() * 6));
          if (giro === GIROS_DO_DADO) setFase('pousando');
        }, giro * GIRO_DO_DADO_MS),
      );
    }
    relogios.current.push(
      window.setTimeout(
        () => {
          setFase('parado');
          aoParar();
        },
        GIROS_DO_DADO * GIRO_DO_DADO_MS + POUSO_DO_DADO_MS,
      ),
    );
  };

  return { face, fase, jogar };
}

/**
 * O chat inicial (design novo, "Chat inicial · computador"): a saudação pela hora, a caixa do
 * pedido com o "Me surpreenda", as categorias que escrevem a frase e os ajustes opcionais.
 */
export function Inicio({
  aoEnviar,
  agora = new Date(),
}: {
  aoEnviar: (texto: string) => void;
  agora?: Date;
}) {
  const periodo = periodoDe(agora.getHours());
  const exemplos = EXEMPLOS[periodo];
  const [texto, setTexto] = useState('');
  const [escolhas, setEscolhas] = useState<Escolhas>({});
  const [exemplo, setExemplo] = useState(0);
  const [piscando, setPiscando] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const dado = useDado(() => {
    aoEnviar(SURPRESA);
  });

  // Com o campo vazio, o exemplo troca de tempos em tempos.
  useEffect(() => {
    if (texto !== '') return;
    const relogio = window.setInterval(() => {
      setExemplo((i) => (i + 1) % exemplos.length);
    }, TROCA_DO_EXEMPLO_MS);
    return () => {
      window.clearInterval(relogio);
    };
  }, [texto, exemplos.length]);

  useEffect(() => {
    if (!piscando) return;
    const relogio = window.setTimeout(() => {
      setPiscando(false);
    }, 700);
    return () => {
      window.clearTimeout(relogio);
    };
  }, [piscando]);

  const escolher = (mudanca: Escolhas) => {
    const novas = { ...escolhas, ...mudanca };
    if (novas.categoria === undefined) {
      delete novas.companhia;
      delete novas.quando;
    }
    setEscolhas(novas);
    setTexto(frase(novas));
    setPiscando(true);
  };

  const enviar = (evento: SubmitEvent) => {
    evento.preventDefault();
    const pedido = texto.trim();
    if (pedido === '' || dado.fase !== 'parado') return;
    aoEnviar(pedido);
  };

  const rolando = dado.fase !== 'parado';

  return (
    <section className="inicio" aria-labelledby="inicio-titulo">
      <div className="inicio-chamada">
        <span className="inicio-saudacao">{SAUDACAO[periodo]}</span>
        <h1 id="inicio-titulo">
          O que você quer fazer{' '}
          <span className="inicio-destaque">
            hoje?
            <svg viewBox="0 0 160 10" preserveAspectRatio="none" aria-hidden="true">
              <path d="M2 7 C40 2 80 2 158 5" />
            </svg>
          </span>
        </h1>
      </div>

      <form className="caixa-do-pedido" onSubmit={enviar}>
        <label htmlFor="pedido" className="so-leitor">
          Sua mensagem
        </label>
        <input
          id="pedido"
          ref={campo}
          className={piscando ? 'piscando' : undefined}
          value={texto}
          maxLength={2000}
          autoComplete="off"
          placeholder={`Ex.: ${exemplos[exemplo % exemplos.length] ?? ''}`}
          onChange={(e) => {
            setTexto(e.target.value);
          }}
        />
        <div className="caixa-do-pedido-acoes">
          <button
            type="button"
            className={`chip dado dado-${dado.fase}`}
            title="O agente escolhe um rolê pra você"
            aria-disabled={rolando}
            onClick={dado.jogar}
          >
            <span className="dado-icone">
              <IlustraDado face={dado.face} />
            </span>
            {rolando ? 'Jogando o dado…' : SURPRESA}
          </button>
          <button type="submit" className="bora" disabled={texto.trim() === '' || rolando}>
            Bora
            <IconeEnviar tamanho={17} espessura={2.4} />
          </button>
        </div>
      </form>

      <div className="inicio-escolhas">
        <div role="group" aria-label="Bora de quê?" className="categorias">
          {CATEGORIAS.map((categoria, indice) => (
            <button
              key={categoria.nome}
              type="button"
              className="chip categoria"
              style={{ animationDelay: `${String(80 + indice * 40)}ms` }}
              aria-pressed={escolhas.categoria === categoria.nome}
              onClick={() => {
                escolher({
                  categoria: escolhas.categoria === categoria.nome ? undefined : categoria.nome,
                });
                campo.current?.focus();
              }}
            >
              {categoria.icone}
              {categoria.nome}
            </button>
          ))}
        </div>
        {escolhas.categoria !== undefined && (
          <div className="ajustes">
            {AJUSTES.map(({ campo: nome, titulo, opcoes }) => (
              <div key={nome} role="group" aria-label={titulo} className="ajuste">
                <span className="ajuste-titulo">{titulo}</span>
                {opcoes.map(([opcao]) => (
                  <button
                    key={opcao}
                    type="button"
                    className="chip chip-pequeno"
                    aria-pressed={escolhas[nome] === opcao}
                    onClick={() => {
                      escolher({ [nome]: escolhas[nome] === opcao ? undefined : opcao });
                    }}
                  >
                    {opcao}
                  </button>
                ))}
              </div>
            ))}
            <span className="ajustes-nota">Opcional: ajuda o agente a acertar de primeira.</span>
          </div>
        )}
      </div>

      <p className="rodape-inicio">
        Por enquanto só em {NOME_DA_CIDADE} · busca grátis · sempre confirme o horário no lugar.
      </p>
    </section>
  );
}
