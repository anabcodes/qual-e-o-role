import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { emailDoCodigo, emailDoConvite, LIMITE_DO_CORPO } from '../lib/emails.js';
import { montarStack } from './helpers.js';

const SITE = 'https://main.d1abc.amplifyapp.com';

/** Os padrões da API do Cognito para o corpo e o assunto (InviteMessageTemplate e VerificationMessageTemplate). */
const PADRAO_DO_CORPO = /^[\p{L}\p{M}\p{S}\p{N}\p{P}\s*]*\{####\}[\p{L}\p{M}\p{S}\p{N}\p{P}\s*]*$/u;
const PADRAO_DO_ASSUNTO = /^[\p{L}\p{M}\p{S}\p{N}\p{P}\s]+$/u;

const vezes = (texto: string, trecho: string) => texto.split(trecho).length - 1;

describe('e-mails do login (M16)', () => {
  it.each([
    ['convite com o site', emailDoConvite(SITE)],
    ['convite sem o site', emailDoConvite()],
    ['código com o site', emailDoCodigo(SITE)],
    ['código sem o site', emailDoCodigo()],
  ])('o %s cabe nos limites e no padrão do Cognito', (_nome, email) => {
    expect(email.corpo.length).toBeLessThan(LIMITE_DO_CORPO);
    expect(email.assunto.length).toBeLessThanOrEqual(140);
    expect(email.corpo).toMatch(PADRAO_DO_CORPO);
    expect(email.assunto).toMatch(PADRAO_DO_ASSUNTO);
    expect(vezes(email.corpo, '{####}')).toBe(1);
  });

  it('o convite traz o e-mail, a senha temporária, a validade e a regra da senha nova', () => {
    const { corpo } = emailDoConvite(SITE);
    expect(vezes(corpo, '{username}')).toBe(1);
    expect(corpo).toContain('3 dias');
    expect(corpo).toContain('12 caracteres');
    expect(corpo).toContain(`href="${SITE}"`);
  });

  it('sem site publicado, os e-mails vão sem botão', () => {
    expect(emailDoConvite().corpo).not.toContain('href=');
    expect(emailDoCodigo().corpo).not.toContain('href=');
  });

  it('o User Pool usa os dois e-mails, com o botão para o site do Amplify', () => {
    const t = Template.fromStack(montarStack({ amplify: true }).stack);
    t.hasResourceProperties('AWS::Cognito::UserPool', {
      AdminCreateUserConfig: Match.objectLike({
        InviteMessageTemplate: Match.objectLike({
          EmailSubject: emailDoConvite().assunto,
          EmailMessage: Match.objectLike({ 'Fn::Join': Match.anyValue() }),
        }),
      }),
      VerificationMessageTemplate: Match.objectLike({
        DefaultEmailOption: 'CONFIRM_WITH_CODE',
        EmailSubject: emailDoCodigo().assunto,
      }),
    });
  });

  it('sem site publicado, o User Pool usa os e-mails sem o botão', () => {
    const t = Template.fromStack(montarStack().stack);
    t.hasResourceProperties('AWS::Cognito::UserPool', {
      AdminCreateUserConfig: Match.objectLike({
        InviteMessageTemplate: Match.objectLike({ EmailMessage: emailDoConvite().corpo }),
      }),
      VerificationMessageTemplate: Match.objectLike({ EmailMessage: emailDoCodigo().corpo }),
    });
  });
});
