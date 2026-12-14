import { useCallback, useEffect, useMemo, useState } from 'react';
import { criarApi } from './api.js';
import type { Autenticacao } from './autenticacao.js';
import { Login } from './componentes/Login.js';
import { Principal } from './componentes/Principal.js';
import type { ConfigDoSite } from './config.js';

type Sessao = 'verificando' | 'fora' | 'dentro';

/** O site: login primeiro; depois, o chat. Só pessoas convidadas chegam ao agente (RF-35). */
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
      if (ativo) setSessao(ativa ? 'dentro' : 'fora');
    });
    return () => {
      ativo = false;
    };
  }, [autenticacao]);

  const sair = useCallback(() => {
    void autenticacao.sair().finally(() => {
      setSessao('fora');
    });
  }, [autenticacao]);

  if (sessao === 'verificando') {
    return (
      <p className="carregando" role="status">
        Carregando…
      </p>
    );
  }
  if (sessao === 'fora') {
    return (
      <Login
        autenticacao={autenticacao}
        aoEntrar={() => {
          setSessao('dentro');
        }}
      />
    );
  }
  return (
    <Principal
      api={api}
      geolocalizacao={geolocalizacao}
      aoSair={sair}
      {...(intervaloMs !== undefined && { intervaloMs })}
    />
  );
}
