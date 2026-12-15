import { type SubmitEvent, type ReactNode, useEffect, useState } from 'react';
import { type Autenticacao, ErroDeLogin } from '../autenticacao.js';
import { Logo } from './Cabecalho.js';
import {
  IconeCerto,
  IconeEnviar,
  IconeOlho,
  IconeVoltar,
  IlustraArLivre,
  IlustraComer,
  IlustraCultura,
  IlustraDado,
  IlustraEsporte,
  IlustraNoite,
  IlustraUrna,
} from './Icones.js';

type Passo = 'entrar' | 'nova_senha' | 'esqueci' | 'codigo';

/** A mesma política de senha do user pool (infra/lib/auth.ts). */
export function regrasDaSenha(senha: string, anterior: string, repetida: string) {
  return [
    { texto: 'Pelo menos 12 caracteres', ok: senha.length >= 12 },
    {
      texto: 'Letra maiúscula, minúscula, número e símbolo',
      ok:
        /[a-z]/.test(senha) &&
        /[A-Z]/.test(senha) &&
        /\d/.test(senha) &&
        /[^A-Za-z0-9]/.test(senha),
    },
    { texto: 'Diferente da senha do convite', ok: senha !== '' && senha !== anterior },
    { texto: 'As duas senhas iguais', ok: senha !== '' && senha === repetida },
  ];
}

function Campo({
  id,
  rotulo,
  tipo = 'text',
  valor,
  aoMudar,
  invalido = false,
  autoComplete,
}: {
  id: string;
  rotulo: string;
  tipo?: string;
  valor: string;
  aoMudar: (v: string) => void;
  invalido?: boolean;
  autoComplete: string;
}) {
  // Senha: um botão mostra o que foi digitado, para conferir sem apagar tudo.
  const [visivel, setVisivel] = useState(false);
  const senha = tipo === 'password';
  return (
    <div className="campo-de-login">
      <label htmlFor={id}>{rotulo}</label>
      <div className={senha ? 'campo-de-login-caixa com-olho' : 'campo-de-login-caixa'}>
        <input
          id={id}
          type={senha && visivel ? 'text' : tipo}
          value={valor}
          required
          autoComplete={autoComplete}
          aria-invalid={invalido}
          onChange={(e) => {
            aoMudar(e.target.value);
          }}
        />
        {senha && (
          <button
            type="button"
            className="olho"
            aria-label={
              visivel ? `Esconder ${rotulo.toLowerCase()}` : `Mostrar ${rotulo.toLowerCase()}`
            }
            aria-pressed={visivel}
            onClick={() => {
              setVisivel(!visivel);
            }}
          >
            <IconeOlho tamanho={18} fechado={visivel} />
          </button>
        )}
      </div>
    </div>
  );
}

/** O texto do botão principal, com a seta, e os pontinhos enquanto espera a resposta. */
function TextoDoBotao({ texto, ocupado }: { texto: string; ocupado: boolean }) {
  return (
    <>
      {texto}
      {ocupado ? (
        <span className="carregando-pontos" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      ) : (
        <IconeEnviar tamanho={18} />
      )}
    </>
  );
}

const ROLES = ['bar', 'parque', 'cinema', 'pôr do sol', 'museu', 'rolê de graça'] as const;

/**
 * A vitrine do login (M13): as ilustrações do app flutuando (cada uma reage ao mouse) e a frase
 * "Bora pro …?", que troca de rolê sozinha. Só enfeite: leitores de tela ouvem uma frase fixa.
 */
function Vitrine() {
  const [indice, setIndice] = useState(0);
  useEffect(() => {
    const parado =
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (parado) return;
    const id = window.setInterval(() => {
      setIndice((i) => (i + 1) % ROLES.length);
    }, 2200);
    return () => {
      window.clearInterval(id);
    };
  }, []);
  const role = ROLES[indice] ?? ROLES[0];
  return (
    <aside className="vitrine">
      <div className="vitrine-ilustracoes" aria-hidden="true">
        <span className="flutua f1">
          <IlustraComer />
        </span>
        <span className="flutua f2">
          <IlustraArLivre />
        </span>
        <span className="flutua f3">
          <IlustraNoite />
        </span>
        <span className="flutua f4">
          <IlustraCultura />
        </span>
        <span className="flutua f5">
          <IlustraEsporte />
        </span>
        <span className="flutua f6">
          <IlustraDado face={5} />
        </span>
        <span className="flutua f7">
          <IlustraUrna tamanho={28} />
        </span>
      </div>
      <div className="vitrine-texto">
        <p className="vitrine-frase" aria-hidden="true">
          Bora pro{' '}
          <span className="vitrine-role-e">
            <span key={role} className="vitrine-role">
              {role}
            </span>
            ?
          </span>
        </p>
        <p className="so-leitor">Seu próximo rolê começa aqui.</p>
        <p className="vitrine-sub">
          Poucas opções boas e perto, numa conversa. E o grupo decide junto.
        </p>
      </div>
    </aside>
  );
}

function Regras({ regras }: { regras: { texto: string; ok: boolean }[] }) {
  return (
    <ul className="regras" aria-label="Regras da senha">
      {regras.map((regra) => (
        <li key={regra.texto} className={regra.ok ? 'regra-ok' : 'regra'}>
          <IconeCerto tamanho={14} espessura={2.6} />
          {regra.texto}
          <span className="so-leitor">{regra.ok ? ' (ok)' : ' (falta)'}</span>
        </li>
      ))}
    </ul>
  );
}

/** Login só por convite (RF-35): entrar, primeiro acesso e esqueci a senha (design, Login). */
export function Login({
  autenticacao,
  aoEntrar,
  aoVoltar,
}: {
  autenticacao: Autenticacao;
  aoEntrar: () => void;
  /** Volta para a página de entrada (M13). */
  aoVoltar?: () => void;
}) {
  const [passo, setPasso] = useState<Passo>('entrar');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [nova, setNova] = useState('');
  const [repetida, setRepetida] = useState('');
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState<string>();
  const [aviso, setAviso] = useState<string>();
  const [ocupado, setOcupado] = useState(false);

  const executar = async (acao: () => Promise<void>) => {
    setErro(undefined);
    setOcupado(true);
    try {
      await acao();
    } catch (e) {
      setErro(e instanceof ErroDeLogin ? e.message : 'Algo deu errado. Tente de novo.');
    } finally {
      setOcupado(false);
    }
  };

  const ir = (proximo: Passo) => {
    setErro(undefined);
    setAviso(undefined);
    setNova('');
    setRepetida('');
    setPasso(proximo);
  };

  const entrar = (e: SubmitEvent) => {
    e.preventDefault();
    void executar(async () => {
      const resultado = await autenticacao.entrar(email, senha);
      if (resultado === 'nova_senha') ir('nova_senha');
      else aoEntrar();
    });
  };

  const regras = regrasDaSenha(nova, passo === 'nova_senha' ? senha : '', repetida);
  const senhaPronta = regras.every((r) => r.ok);

  let conteudo: ReactNode;
  if (passo === 'entrar') {
    conteudo = (
      <form onSubmit={entrar} noValidate={false}>
        <div className="login-titulo">
          <h1>Entrar</h1>
          <p className="suave">Que bom te ver por aqui.</p>
        </div>
        {aviso !== undefined && (
          <p role="status" className="status-ok">
            {aviso}
          </p>
        )}
        {erro !== undefined && (
          <p role="alert" className="erro">
            {erro}
          </p>
        )}
        <Campo
          id="email"
          rotulo="E-mail"
          tipo="email"
          valor={email}
          aoMudar={setEmail}
          invalido={erro !== undefined}
          autoComplete="username"
        />
        <Campo
          id="senha"
          rotulo="Senha"
          tipo="password"
          valor={senha}
          aoMudar={setSenha}
          invalido={erro !== undefined}
          autoComplete="current-password"
        />
        <button type="submit" className="botao botao-grande" disabled={ocupado}>
          <TextoDoBotao texto="Entrar" ocupado={ocupado} />
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            ir('esqueci');
          }}
        >
          Esqueci a senha
        </button>
        <p className="suave pequeno">O acesso é só por convite. Não tem cadastro aberto.</p>
      </form>
    );
  } else if (passo === 'nova_senha') {
    conteudo = (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!senhaPronta) return;
          void executar(async () => {
            await autenticacao.definirNovaSenha(nova);
            aoEntrar();
          });
        }}
      >
        <h1>Que bom que você veio!</h1>
        <p className="suave">É seu primeiro acesso. Crie uma senha só sua para continuar.</p>
        {erro !== undefined && (
          <p role="alert" className="erro">
            {erro}
          </p>
        )}
        <Campo
          id="nova"
          rotulo="Nova senha"
          tipo="password"
          valor={nova}
          aoMudar={setNova}
          autoComplete="new-password"
        />
        <Regras regras={regras} />
        <Campo
          id="repetida"
          rotulo="Repita a nova senha"
          tipo="password"
          valor={repetida}
          aoMudar={setRepetida}
          autoComplete="new-password"
        />
        <button type="submit" className="botao botao-grande" disabled={ocupado || !senhaPronta}>
          <TextoDoBotao texto="Salvar e começar" ocupado={ocupado} />
        </button>
      </form>
    );
  } else if (passo === 'esqueci') {
    conteudo = (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void executar(async () => {
            await autenticacao.esqueciASenha(email);
            setPasso('codigo');
            setAviso(
              'Se esse e-mail tiver convite, o código chega em alguns minutos. Olha o spam também.',
            );
          });
        }}
      >
        <button
          type="button"
          className="voltar"
          onClick={() => {
            ir('entrar');
          }}
        >
          <IconeVoltar tamanho={18} />
          Voltar
        </button>
        <h1>Esqueceu? Acontece.</h1>
        <p className="suave">
          Diz o e-mail do convite que a gente manda um código para criar outra senha.
        </p>
        {erro !== undefined && (
          <p role="alert" className="erro">
            {erro}
          </p>
        )}
        <Campo
          id="email"
          rotulo="E-mail"
          tipo="email"
          valor={email}
          aoMudar={setEmail}
          autoComplete="username"
        />
        <button type="submit" className="botao botao-grande" disabled={ocupado}>
          <TextoDoBotao texto="Enviar código" ocupado={ocupado} />
        </button>
      </form>
    );
  } else {
    conteudo = (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!senhaPronta) return;
          void executar(async () => {
            await autenticacao.redefinirSenha(email, codigo, nova);
            setSenha('');
            ir('entrar');
            setAviso('Senha trocada. Agora é só entrar.');
          });
        }}
      >
        <button
          type="button"
          className="voltar"
          onClick={() => {
            ir('entrar');
          }}
        >
          <IconeVoltar tamanho={18} />
          Voltar
        </button>
        <h1>Crie a nova senha</h1>
        {aviso !== undefined && (
          <p role="status" className="status-ok">
            {aviso}
          </p>
        )}
        {erro !== undefined && (
          <p role="alert" className="erro">
            {erro}
          </p>
        )}
        <Campo
          id="codigo"
          rotulo="Código do e-mail"
          valor={codigo}
          aoMudar={setCodigo}
          autoComplete="one-time-code"
        />
        <Campo
          id="nova"
          rotulo="Nova senha"
          tipo="password"
          valor={nova}
          aoMudar={setNova}
          autoComplete="new-password"
        />
        <Regras regras={regras.filter((r) => r.texto !== 'Diferente da senha do convite')} />
        <Campo
          id="repetida"
          rotulo="Repita a nova senha"
          tipo="password"
          valor={repetida}
          aoMudar={setRepetida}
          autoComplete="new-password"
        />
        <button type="submit" className="botao botao-grande" disabled={ocupado || !senhaPronta}>
          <TextoDoBotao texto="Trocar a senha" ocupado={ocupado} />
        </button>
      </form>
    );
  }

  return (
    <div className="login">
      <Vitrine />
      <div className="login-lado">
        <div className="login-cartao">
          <Logo />
          {conteudo}
        </div>
        {aoVoltar !== undefined && (
          <button type="button" className="link login-voltar" onClick={aoVoltar}>
            Conhecer o Qual é o rolê?
          </button>
        )}
      </div>
    </div>
  );
}
