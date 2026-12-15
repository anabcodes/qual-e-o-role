import { useCallback, useEffect, useMemo, useState } from 'react';
import { criarApi } from './api.js';
import type { Autenticacao } from './autenticacao.js';
import { Apresentacao } from './componentes/Apresentacao.js';
import { Degrades } from './componentes/Icones.js';
import { Login } from './componentes/Login.js';
import { Principal } from './componentes/Principal.js';
import type { ConfigDoSite } from './config.js';

type Sessao = 'verificando' | 'apresentacao' | 'fora' | 'dentro';

/**
 * O site: sem sessão, a página de entrada (M13) e o login; depois, o chat. Só pessoas convidadas
 * chegam ao agente (RF-35).
 */
export function App({
  config,
  autenticacao,
  geolocalizacao,
  intervaloMs,
}: {
  config: ConfigDoSite;
  autenticacao: Autenticacao;
  geolocalizacao?: Geolocation | undefined;
  intervaloMs?: number;
}) {
  const [sessao, setSessao] = useState<Sessao>('verificando');
  const api = useMemo(
    () => criarApi(config.api, () => autenticacao.token()),
    [config.api, autenticacao],
  );

  useEffect(() => {
    let ativo = true;
    void autenticacao.sessaoAtiva().then((ativa) => {
      if (ativo) setSessao(ativa ? 'dentro' : 'apresentacao');
    });
    return () => {
      ativo = false;
    };
  }, [autenticacao]);

  const sair = useCallback(() => {
    void autenticacao.sair().finally(() => {
      setSessao('apresentacao');
    });
  }, [autenticacao]);

  const tela =
    sessao === 'verificando' ? (
      <p className="carregando" role="status">
        Carregando…
      </p>
    ) : sessao === 'apresentacao' ? (
      <Apresentacao
        aoEntrar={() => {
          setSessao('fora');
        }}
      />
    ) : sessao === 'fora' ? (
      <Login
        autenticacao={autenticacao}
        aoEntrar={() => {
          setSessao('dentro');
        }}
        aoVoltar={() => {
          setSessao('apresentacao');
        }}
      />
    ) : (
      <Principal
        api={api}
        geolocalizacao={geolocalizacao}
        aoSair={sair}
        {...(intervaloMs !== undefined && { intervaloMs })}
      />
    );

  // Os degradês das ilustrações (logo, pino, categorias e dado) ficam num lugar só.
  return (
    <>
      <Degrades />
      {tela}
    </>
  );
}
