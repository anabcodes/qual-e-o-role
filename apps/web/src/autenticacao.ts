import { Amplify } from 'aws-amplify';
import {
  confirmResetPassword,
  confirmSignIn,
  fetchAuthSession,
  getCurrentUser,
  resetPassword,
  signIn,
  signOut,
} from 'aws-amplify/auth';
import type { ConfigDoSite } from './config.js';

/** Depois do e-mail e da senha: pronto, ou o primeiro acesso, que pede uma senha nova. */
export type ResultadoDoLogin = 'pronto' | 'nova_senha';

export type MotivoDoErro = 'credenciais' | 'senha_fraca' | 'codigo' | 'limite' | 'indisponivel';

export class ErroDeLogin extends Error {
  constructor(
    readonly motivo: MotivoDoErro,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = 'ErroDeLogin';
  }
}

export interface Autenticacao {
  sessaoAtiva(): Promise<boolean>;
  entrar(email: string, senha: string): Promise<ResultadoDoLogin>;
  /** Primeiro acesso: troca a senha do convite. */
  definirNovaSenha(senha: string): Promise<void>;
  /** Manda o código de recuperação para o e-mail, se ele tiver convite. */
  esqueciASenha(email: string): Promise<void>;
  redefinirSenha(email: string, codigo: string, senha: string): Promise<void>;
  /** O token de acesso (não o de id), que a api do buyer confere (P9). */
  token(): Promise<string | undefined>;
  sair(): Promise<void>;
}

const MENSAGENS: Record<MotivoDoErro, string> = {
  credenciais: 'E-mail ou senha não bateram. Confere e tenta de novo.',
  senha_fraca:
    'A senha precisa de pelo menos 12 caracteres, com letra maiúscula, minúscula, número e símbolo.',
  codigo: 'Esse código não bateu ou já venceu. Peça outro.',
  limite: 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.',
  indisponivel: 'Não consegui falar com o login agora. Tente de novo daqui a pouco.',
};

function erroDoCognito(erro: unknown): ErroDeLogin {
  const nome = erro instanceof Error ? erro.name : '';
  const motivo: MotivoDoErro =
    nome === 'NotAuthorizedException' || nome === 'UserNotFoundException'
      ? 'credenciais'
      : nome === 'InvalidPasswordException' || nome === 'InvalidParameterException'
        ? 'senha_fraca'
        : nome === 'CodeMismatchException' || nome === 'ExpiredCodeException'
          ? 'codigo'
          : nome === 'LimitExceededException' || nome === 'TooManyRequestsException'
            ? 'limite'
            : 'indisponivel';
  return new ErroDeLogin(motivo, MENSAGENS[motivo]);
}

async function tentar<T>(acao: () => Promise<T>): Promise<T> {
  try {
    return await acao();
  } catch (erro) {
    throw erroDoCognito(erro);
  }
}

/** Login no Cognito com SRP, pelo Amplify v6 (a senha nunca sai do navegador). */
export function autenticacaoCognito(userPoolId: string, clienteId: string): Autenticacao {
  Amplify.configure({ Auth: { Cognito: { userPoolId, userPoolClientId: clienteId } } });
  return {
    async sessaoAtiva() {
      try {
        await getCurrentUser();
        return true;
      } catch {
        return false;
      }
    },
    entrar: (email, senha) =>
      tentar(async () => {
        const { nextStep } = await signIn({ username: email.trim(), password: senha });
        if (nextStep.signInStep === 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED') {
          return 'nova_senha';
        }
        if (nextStep.signInStep !== 'DONE') throw new Error('Passo de login não suportado.');
        return 'pronto';
      }),
    definirNovaSenha: (senha) =>
      tentar(async () => {
        const { nextStep } = await confirmSignIn({ challengeResponse: senha });
        if (nextStep.signInStep !== 'DONE') throw new Error('Passo de login não suportado.');
      }),
    esqueciASenha: (email) =>
      tentar(async () => {
        await resetPassword({ username: email.trim() });
      }),
    redefinirSenha: (email, codigo, senha) =>
      tentar(() =>
        confirmResetPassword({
          username: email.trim(),
          confirmationCode: codigo.trim(),
          newPassword: senha,
        }),
      ),
    async token() {
      const sessao = await fetchAuthSession();
      return sessao.tokens?.accessToken.toString();
    },
    sair: () => signOut(),
  };
}

const CHAVE_DO_TOKEN_LOCAL = 'qual-e-o-role:token-local';

/**
 * O login local, que existe só no servidor local do buyer (P10): ele confere a senha impressa ao
 * subir e devolve um token que só ele aceita. Não há primeiro acesso nem recuperação de senha.
 */
export function autenticacaoLocal(
  api: string,
  buscar: typeof fetch = fetch,
  guardar: Storage = sessionStorage,
): Autenticacao {
  const semRecuperacao = new ErroDeLogin(
    'indisponivel',
    'O login local não troca senha: use a senha que o servidor local mostrou ao subir.',
  );
  return {
    sessaoAtiva: () => Promise.resolve(guardar.getItem(CHAVE_DO_TOKEN_LOCAL) !== null),
    async entrar(email, senha) {
      let resposta: Response;
      try {
        resposta = await buscar(new URL('/local/entrar', api), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: email.trim(), senha }),
        });
      } catch {
        throw new ErroDeLogin('indisponivel', MENSAGENS.indisponivel);
      }
      if (resposta.status === 401) throw new ErroDeLogin('credenciais', MENSAGENS.credenciais);
      if (!resposta.ok) throw new ErroDeLogin('indisponivel', MENSAGENS.indisponivel);
      const { token } = (await resposta.json()) as { token: string };
      guardar.setItem(CHAVE_DO_TOKEN_LOCAL, token);
      return 'pronto';
    },
    definirNovaSenha: () => Promise.reject(semRecuperacao),
    esqueciASenha: () => Promise.reject(semRecuperacao),
    redefinirSenha: () => Promise.reject(semRecuperacao),
    token: () => Promise.resolve(guardar.getItem(CHAVE_DO_TOKEN_LOCAL) ?? undefined),
    sair() {
      guardar.removeItem(CHAVE_DO_TOKEN_LOCAL);
      return Promise.resolve();
    },
  };
}

export function criarAutenticacao(config: ConfigDoSite): Autenticacao {
  return config.auth.modo === 'cognito'
    ? autenticacaoCognito(config.auth.userPoolId, config.auth.clienteId)
    : autenticacaoLocal(config.api);
}
