import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ApiDoBuyer } from '../api.js';
import { type Envio, useConversa } from '../conversa.js';
import { type Geocodificar, geocodificador } from '../geocodificacao.js';
import { useListaDeConversas } from '../listaDeConversas.js';
import { useLocalizacao, useNomeDoLocal } from '../localizacao.js';
import { ContextoMeusLugares, useMeusLugares } from '../meusLugares.js';
import { useTelaLarga } from '../telaLarga.js';
import type { Posicao, Resposta } from '../tipos.js';
import { BotaoDeMeusLugares, BotaoDeOpcoes, Localizacao, Logo } from './Cabecalho.js';
import { CampoDeMensagem } from './CampoDeMensagem.js';
import { Conversa } from './Conversa.js';
import { BotaoDeConversas, GavetaDeConversas, ListaDeConversas } from './Conversas.js';
import { AvisoForaDaRegiao } from './ForaRegiao.js';
import { Inicio } from './Inicio.js';
import type { PinoDoMapa } from './Mapa.js';
import { Mapa } from './MapaSobDemanda.js';
import { MeusLugares } from './MeusLugares.js';
import { MudarLocal } from './MudarLocal.js';
import { Opcoes } from './Opcoes.js';
import { PedirLocal } from './PedirLocal.js';

/** Sem localização, o que a pessoa escreve é de onde ela sai (design, Localização negada). */
export function mensagemDePartida(lugar: string): string {
  return `Vou sair de perto de: ${lugar}`;
}

const GEOCODIFICAR_PADRAO = geocodificador();

/**
 * A conversa aberta fica no endereço (`?conversa=<id>`, M8): recarregar a página volta para ela.
 * Uma consulta, e não um caminho, para funcionar no S3 e no CloudFront sem regra de rota.
 */
const PARAMETRO_DA_CONVERSA = 'conversa';
const ID_DA_CONVERSA = /^[A-Za-z0-9-]{8,64}$/;

export function conversaDoEndereco(busca: string = window.location.search): string | undefined {
  const id = new URLSearchParams(busca).get(PARAMETRO_DA_CONVERSA) ?? '';
  return ID_DA_CONVERSA.test(id) ? id : undefined;
}

function mostrarNoEndereco(conversaId: string | undefined) {
  const url = new URL(window.location.href);
  if (conversaId === undefined) url.searchParams.delete(PARAMETRO_DA_CONVERSA);
  else url.searchParams.set(PARAMETRO_DA_CONVERSA, conversaId);
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
}

function pinosDe(resposta: Resposta | undefined): PinoDoMapa[] {
  return (resposta?.lugares ?? []).map(({ id, nome, lat, lon, endereco }) => ({
    id,
    nome,
    lat,
    lon,
    endereco,
  }));
}

export function Principal({
  api,
  geolocalizacao,
  aoSair,
  intervaloMs,
  geocodificar = GEOCODIFICAR_PADRAO,
  armazenamento,
}: {
  api: ApiDoBuyer;
  geolocalizacao?: Geolocation | undefined;
  /** Bairro e cidade da posição do aparelho, fora da cobertura (M3). */
  geocodificar?: Geocodificar;
  /** Onde o local escolhido à mão fica guardado (M3); os testes passam um falso. */
  armazenamento?: Storage;
  aoSair: () => void;
  /** Intervalo entre as consultas da tarefa (os testes usam um menor). */
  intervaloMs?: number;
}) {
  const local = useLocalizacao(geolocalizacao, armazenamento);
  const nomeDoLocal = useNomeDoLocal(local.estado, api, geocodificar);
  const foraDaCobertura = local.estado.tipo === 'pronta' && !local.estado.coberta;
  const larga = useTelaLarga();
  const [opcoesAbertas, setOpcoesAbertas] = useState(false);
  const [meusAbertos, setMeusAbertos] = useState(false);
  const meus = useMeusLugares(api, aoSair);
  const lista = useListaDeConversas(api, aoSair);
  const [gavetaAberta, setGavetaAberta] = useState(false);
  const [mudandoLocal, setMudandoLocal] = useState(false);
  const [verMapa, setVerMapa] = useState(false);
  const [escolhido, setEscolhido] = useState<string>();

  const posicao = local.estado.tipo === 'pronta' ? local.estado.posicao : undefined;
  const { definir } = local;
  const conversa = useConversa({
    api,
    posicao: () => posicao,
    aoMudarPartida: useCallback(
      (partida: { nome: string; lat: number; lon: number }) => {
        definir({ lat: partida.lat, lon: partida.lon }, 'chat', partida.nome);
      },
      [definir],
    ),
    aoExpirar: aoSair,
    aoMudarConversa: mostrarNoEndereco,
    ...(intervaloMs !== undefined && { intervaloMs }),
  });

  // Abre a conversa do endereço uma vez, ao entrar (M8).
  const { abrir, nova } = conversa;
  const abriuDoEndereco = useRef(false);
  useEffect(() => {
    if (abriuDoEndereco.current) return;
    abriuDoEndereco.current = true;
    const id = conversaDoEndereco();
    if (id !== undefined) void abrir(id);
  }, [abrir]);

  // Quando um pedido termina, a lista é relida: a conversa nova entra, e a atual sobe.
  const { recarregar } = lista;
  const esperouAntes = useRef(false);
  useEffect(() => {
    if (esperouAntes.current && !conversa.esperando) recarregar();
    esperouAntes.current = conversa.esperando;
  }, [conversa.esperando, recarregar]);

  const ultimaComLugares = useMemo(
    () =>
      conversa.falas.findLast(
        (f): f is Extract<typeof f, { resposta: Resposta }> =>
          'resposta' in f && f.resposta.lugares.length > 0,
      )?.resposta,
    [conversa.falas],
  );
  const pinos = useMemo(() => pinosDe(ultimaComLugares), [ultimaComLugares]);

  // Uma resposta nova começa com o primeiro lugar selecionado, como no design.
  const selecionado = pinos.some((p) => p.id === escolhido) ? escolhido : pinos[0]?.id;

  const selecionar = useCallback((id: string) => {
    setEscolhido(id);
    setVerMapa(false);
    document
      .getElementById(`lugar-${id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);
  // Tocar na gota mostra o balão com o endereço e os links do Maps (M4). Na tela larga, o
  // cartão ao lado também rola até o lugar; na estreita, a pessoa continua no mapa.
  const selecionarNoMapa = useCallback(
    (id: string) => {
      setEscolhido(id);
      if (larga) {
        document
          .getElementById(`lugar-${id}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    },
    [larga],
  );

  const semPosicao = local.estado.tipo === 'negada';
  const enviar = (texto: string, mensagem = texto) => {
    void conversa.enviar({ texto, mensagem: semPosicao ? mensagemDePartida(mensagem) : mensagem });
  };
  const reenviar = (envio: Envio) => void conversa.reenviar(envio);
  const abrirOpcoes = () => {
    setOpcoesAbertas(true);
  };
  const fecharOpcoes = useCallback(() => {
    setOpcoesAbertas(false);
  }, []);
  const fecharMeus = useCallback(() => {
    setMeusAbertos(false);
  }, []);
  const fecharGaveta = useCallback(() => {
    setGavetaAberta(false);
  }, []);
  const novaConversa = useCallback(() => {
    nova();
    setVerMapa(false);
  }, [nova]);
  const abrirConversa = useCallback(
    (id: string) => {
      setVerMapa(false);
      if (id !== conversa.conversaId) void abrir(id);
    },
    [abrir, conversa.conversaId],
  );
  const propsDaLista = {
    lista,
    atual: conversa.conversaId,
    aoNova: novaConversa,
    aoAbrir: abrirConversa,
  };

  const marcar = (ponto: Posicao) => {
    local.definir(ponto, 'mapa');
    setMudandoLocal(false);
  };

  if (mudandoLocal) {
    return (
      <MudarLocal
        atual={posicao}
        aoVoltar={() => {
          setMudandoLocal(false);
        }}
        aoMarcar={marcar}
        aoBuscar={(nome) => api.localizar(nome)}
        aoEscolherLugar={(lugar) => {
          local.definir({ lat: lugar.lat, lon: lugar.lon }, 'nome', lugar.nome);
          setMudandoLocal(false);
        }}
        aoUsarLocalizacao={() => {
          local.pedir();
          setMudandoLocal(false);
        }}
      />
    );
  }

  const temConversa = conversa.falas.length > 0 || conversa.esperando || conversa.abrindo;
  const mapaAoLado = larga && pinos.length > 0;
  // No início, a caixa do pedido fica no meio da tela (design novo): o rodapé só vem depois.
  const noInicio = !temConversa && !semPosicao;
  const mapa = (className: string) => (
    <Mapa
      className={className}
      rotulo="Mapa dos lugares"
      voce={posicao}
      pinos={pinos}
      selecionado={selecionado}
      aoSelecionar={selecionarNoMapa}
    />
  );

  return (
    <ContextoMeusLugares.Provider value={meus}>
      <div
        className={['app', mapaAoLado && 'app-com-mapa', noInicio && 'app-inicio']
          .filter(Boolean)
          .join(' ')}
      >
        <header className="cabecalho">
          <div className="cabecalho-inicio">
            {!larga && (
              <BotaoDeConversas
                aoAbrir={() => {
                  setGavetaAberta(true);
                }}
              />
            )}
            <Logo />
          </div>
          <div className="cabecalho-meio so-largo">
            <Localizacao
              estado={local.estado}
              local={nomeDoLocal}
              aoMudar={() => {
                setMudandoLocal(true);
              }}
            />
          </div>
          <div className="cabecalho-acoes">
            {!larga && pinos.length > 0 && (
              <div role="group" aria-label="Ver como" className="alternar">
                <button
                  type="button"
                  aria-pressed={!verMapa}
                  onClick={() => {
                    setVerMapa(false);
                  }}
                >
                  Lista
                </button>
                <button
                  type="button"
                  aria-pressed={verMapa}
                  onClick={() => {
                    setVerMapa(true);
                  }}
                >
                  Mapa
                </button>
              </div>
            )}
            <BotaoDeMeusLugares
              aoAbrir={() => {
                setMeusAbertos(true);
              }}
            />
            <BotaoDeOpcoes aoAbrir={abrirOpcoes} />
          </div>
        </header>
        <div className="local-estreito so-estreito">
          <Localizacao
            estado={local.estado}
            local={nomeDoLocal}
            aoMudar={() => {
              setMudandoLocal(true);
            }}
          />
        </div>

        <div className="corpo">
          {larga && (
            <aside className="lateral">
              <ListaDeConversas {...propsDaLista} />
            </aside>
          )}
          {!larga && verMapa && pinos.length > 0 ? (
            <main className="principal">{mapa('mapa-cheio-estreito')}</main>
          ) : (
            <main className={temConversa ? 'principal' : 'principal principal-inicio'}>
              <div className="coluna">
                {foraDaCobertura && <AvisoForaDaRegiao cidade={nomeDoLocal.cidade} />}
                {conversa.erroAoAbrir !== undefined && (
                  <p role="alert" className="aviso">
                    {conversa.erroAoAbrir}
                  </p>
                )}
                {conversa.abrindo && (
                  <p className="suave" role="status">
                    Abrindo a conversa…
                  </p>
                )}
                {/* Erro ao salvar ou remover; o erro ao abrir a lista aparece só em Meus lugares. */}
                {meus.erro !== undefined && meus.lugares !== undefined && !meusAbertos && (
                  <p role="alert" className="aviso">
                    {meus.erro}
                  </p>
                )}
                {!temConversa && !semPosicao && (
                  <Inicio
                    aoEnviar={(texto) => {
                      enviar(texto);
                    }}
                  />
                )}
                {(temConversa || semPosicao) && (
                  <Conversa
                    falas={conversa.falas}
                    esperando={conversa.esperando}
                    passos={conversa.passos}
                    aoResponder={(texto) => {
                      enviar(texto);
                    }}
                    aoReenviar={reenviar}
                    aoAjustarTeto={abrirOpcoes}
                    aoPorEmVotacao={(tarefaId) => api.criarVotacao(tarefaId)}
                    selecionado={selecionado}
                    aoSelecionar={selecionar}
                    {...(!larga && { mapaDaResposta: () => mapa('mapa-na-resposta') })}
                    antes={
                      semPosicao ? (
                        <PedirLocal
                          aoEscolher={(nome) => {
                            enviar(nome);
                          }}
                          aoMarcarNoMapa={() => {
                            setMudandoLocal(true);
                          }}
                        />
                      ) : undefined
                    }
                  />
                )}
              </div>
              {mapaAoLado && <aside className="lado">{mapa('mapa-ao-lado')}</aside>}
            </main>
          )}
        </div>

        {!noInicio && (
          <footer className="rodape">
            <div className="coluna">
              <CampoDeMensagem
                aoEnviar={(texto) => {
                  enviar(texto);
                }}
                desativado={conversa.esperando || conversa.abrindo}
                {...(semPosicao
                  ? { placeholder: 'Um lugar conhecido', rotulo: 'Lugar de saída' }
                  : temConversa
                    ? { placeholder: 'Responda ou peça outra coisa' }
                    : { placeholder: 'Ex.: um lugar tranquilo pra tomar tereré com os amigos' })}
              />
            </div>
          </footer>
        )}

        {opcoesAbertas && <Opcoes api={api} aoFechar={fecharOpcoes} aoSair={aoSair} />}
        {meusAbertos && <MeusLugares meus={meus} aoFechar={fecharMeus} />}
        {gavetaAberta && !larga && <GavetaDeConversas {...propsDaLista} aoFechar={fecharGaveta} />}
      </div>
    </ContextoMeusLugares.Provider>
  );
}
