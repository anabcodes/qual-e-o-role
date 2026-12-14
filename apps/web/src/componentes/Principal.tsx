import { useCallback, useMemo, useState } from 'react';
import type { ApiDoBuyer } from '../api.js';
import { type Envio, useConversa } from '../conversa.js';
import { type Geocodificar, geocodificador } from '../geocodificacao.js';
import { useLocalizacao, useNomeDoLocal } from '../localizacao.js';
import { ContextoMeusLugares, useMeusLugares } from '../meusLugares.js';
import { useTelaLarga } from '../telaLarga.js';
import type { Posicao, Resposta } from '../tipos.js';
import { BotaoDeMeusLugares, BotaoDeOpcoes, Localizacao, Logo } from './Cabecalho.js';
import { CampoDeMensagem } from './CampoDeMensagem.js';
import { Conversa } from './Conversa.js';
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
    ...(intervaloMs !== undefined && { intervaloMs }),
  });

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

  const temConversa = conversa.falas.length > 0 || conversa.esperando;
  const mapaAoLado = larga && pinos.length > 0;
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
      <div className={mapaAoLado ? 'app app-com-mapa' : 'app'}>
        <header className="cabecalho">
          <Logo />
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

        {!larga && verMapa && pinos.length > 0 ? (
          <main className="principal">{mapa('mapa-cheio-estreito')}</main>
        ) : (
          <main className={temConversa ? 'principal' : 'principal principal-inicio'}>
            <div className="coluna">
              {foraDaCobertura && <AvisoForaDaRegiao cidade={nomeDoLocal.cidade} />}
              {/* Erro ao salvar ou remover; o erro ao abrir a lista aparece só em Meus lugares. */}
              {meus.erro !== undefined && meus.lugares !== undefined && !meusAbertos && (
                <p role="alert" className="aviso">
                  {meus.erro}
                </p>
              )}
              {!temConversa && !semPosicao && <Inicio aoEscolher={enviar} />}
              {(temConversa || semPosicao) && (
                <Conversa
                  falas={conversa.falas}
                  esperando={conversa.esperando}
                  aoResponder={(texto) => {
                    enviar(texto);
                  }}
                  aoReenviar={reenviar}
                  aoAjustarTeto={abrirOpcoes}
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

        <footer className="rodape">
          <div className="coluna">
            <CampoDeMensagem
              aoEnviar={(texto) => {
                enviar(texto);
              }}
              desativado={conversa.esperando}
              {...(semPosicao
                ? { placeholder: 'Um lugar conhecido', rotulo: 'Lugar de saída' }
                : temConversa
                  ? { placeholder: 'Responda ou peça outra coisa' }
                  : { placeholder: 'Ex.: um lugar tranquilo pra tomar tereré com os amigos' })}
            />
          </div>
        </footer>

        {opcoesAbertas && <Opcoes api={api} aoFechar={fecharOpcoes} aoSair={aoSair} />}
        {meusAbertos && <MeusLugares meus={meus} aoFechar={fecharMeus} />}
      </div>
    </ContextoMeusLugares.Provider>
  );
}
