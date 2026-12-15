import * as iam from 'aws-cdk-lib/aws-iam';
import { describe, expect, it } from 'vitest';
import { API_URL, comNag, montarStack } from './helpers.js';

describe('cdk-nag AwsSolutions', () => {
  it.each([
    ['sem CloudFront, com conta', false, false],
    ['sem CloudFront, sem conta (como na CI)', false, true],
    ['com CloudFront, com conta', true, false],
    ['com CloudFront, sem conta', true, true],
  ])('sintetiza sem achados sem justificativa (%s)', (_nome, cloudfront, semConta) => {
    const { app } = montarStack({ cloudfront, semConta });
    expect(() => comNag(app).synth()).not.toThrow();
  });

  it.each([
    ['com Amplify, sem o repasse da votação', undefined],
    ['com Amplify e o repasse da votação', API_URL],
  ])('sintetiza sem achados sem justificativa (%s)', (_nome, apiUrl) => {
    const { app } = montarStack({
      amplify: true,
      semConta: true,
      ...(apiUrl !== undefined && { apiUrl }),
    });
    expect(() => comNag(app).synth()).not.toThrow();
  });

  // Prova que o portão está armado: um curinga novo sem motivo derruba o synth.
  it('barra uma permissão curinga sem justificativa', () => {
    const { app, stack } = montarStack();
    stack.funcoes.sellerApi.addToRolePolicy(
      new iam.PolicyStatement({ actions: ['s3:GetObject'], resources: ['*'] }),
    );
    expect(() => comNag(app).synth()).toThrow(/AwsSolutions-IAM5/);
  });
});
