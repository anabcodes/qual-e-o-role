import { beforeEach, describe, expect, it, vi } from 'vitest';

const amplify = vi.hoisted(() => ({
  configure: vi.fn(),
  signIn: vi.fn(),
  confirmSignIn: vi.fn(),
  resetPassword: vi.fn(),
  confirmResetPassword: vi.fn(),
  fetchAuthSession: vi.fn(),
  getCurrentUser: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock('aws-amplify', () => ({ Amplify: { configure: amplify.configure } }));
vi.mock('aws-amplify/auth', () => amplify);

const { autenticacaoCognito, criarAutenticacao } = await import('../src/autenticacao.js');

const erro = (name: string) => Object.assign(new Error(name), { name });

describe('login no Cognito', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('configura o user pool e entra com SRP', async () => {
    const auth = autenticacaoCognito('us-east-1_x', 'cliente');
    expect(amplify.configure).toHaveBeenCalledWith({
      Auth: { Cognito: { userPoolId: 'us-east-1_x', userPoolClientId: 'cliente' } },
    });
    amplify.signIn.mockResolvedValue({ nextStep: { signInStep: 'DONE' } });
    await expect(auth.entrar(' ana@x.com ', 's')).resolves.toBe('pronto');
    expect(amplify.signIn).toHaveBeenCalledWith({ username: 'ana@x.com', password: 's' });
  });

  it('pede senha nova no primeiro acesso', async () => {
    const auth = autenticacaoCognito('p', 'c');
    amplify.signIn.mockResolvedValue({
      nextStep: { signInStep: 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED' },
    });
    await expect(auth.entrar('a', 'b')).resolves.toBe('nova_senha');
    amplify.confirmSignIn.mockResolvedValue({ nextStep: { signInStep: 'DONE' } });
    await auth.definirNovaSenha('Nova!Senha123');
    expect(amplify.confirmSignIn).toHaveBeenCalledWith({ challengeResponse: 'Nova!Senha123' });
    amplify.confirmSignIn.mockResolvedValue({ nextStep: { signInStep: 'CONFIRM_SIGN_UP' } });
    await expect(auth.definirNovaSenha('x')).rejects.toMatchObject({ motivo: 'indisponivel' });
    amplify.signIn.mockResolvedValue({
      nextStep: { signInStep: 'CONFIRM_SIGN_IN_WITH_TOTP_CODE' },
    });
    await expect(auth.entrar('a', 'b')).rejects.toMatchObject({ motivo: 'indisponivel' });
  });

  it('traduz os erros do Cognito', async () => {
    const auth = autenticacaoCognito('p', 'c');
    const casos = [
      ['NotAuthorizedException', 'credenciais'],
      ['UserNotFoundException', 'credenciais'],
      ['InvalidPasswordException', 'senha_fraca'],
      ['CodeMismatchException', 'codigo'],
      ['LimitExceededException', 'limite'],
      ['NetworkError', 'indisponivel'],
    ] as const;
    for (const [nome, motivo] of casos) {
      amplify.signIn.mockRejectedValueOnce(erro(nome));
      await expect(auth.entrar('a', 'b')).rejects.toMatchObject({ motivo });
    }
  });

  it('recupera a senha com o código do e-mail', async () => {
    const auth = autenticacaoCognito('p', 'c');
    amplify.resetPassword.mockResolvedValue({});
    await auth.esqueciASenha(' a@x.com ');
    expect(amplify.resetPassword).toHaveBeenCalledWith({ username: 'a@x.com' });
    amplify.confirmResetPassword.mockResolvedValue(undefined);
    await auth.redefinirSenha('a@x.com', ' 123456 ', 'Nova!Senha123');
    expect(amplify.confirmResetPassword).toHaveBeenCalledWith({
      username: 'a@x.com',
      confirmationCode: '123456',
      newPassword: 'Nova!Senha123',
    });
  });

  it('usa o token de acesso e sabe se há sessão', async () => {
    const auth = autenticacaoCognito('p', 'c');
    amplify.fetchAuthSession.mockResolvedValue({
      tokens: { accessToken: { toString: () => 'acesso' } },
    });
    await expect(auth.token()).resolves.toBe('acesso');
    amplify.getCurrentUser
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(erro('UserUnAuthenticatedException'));
    await expect(auth.sessaoAtiva()).resolves.toBe(true);
    await expect(auth.sessaoAtiva()).resolves.toBe(false);
    amplify.signOut.mockResolvedValue(undefined);
    await auth.sair();
    expect(amplify.signOut).toHaveBeenCalled();
  });

  it('escolhe o login pelo config.json', () => {
    criarAutenticacao({
      api: 'a',
      seller: 's',
      auth: { modo: 'cognito', userPoolId: 'p', clienteId: 'c' },
    });
    expect(amplify.configure).toHaveBeenCalled();
    vi.stubGlobal('sessionStorage', { getItem: vi.fn() });
    expect(
      criarAutenticacao({ api: 'http://a', seller: 's', auth: { modo: 'local' } }),
    ).toBeDefined();
    vi.unstubAllGlobals();
  });
});
