import * as iam from 'aws-cdk-lib/aws-iam';
import { describe, expect, it } from 'vitest';
import { comNag, montarStack } from './helpers.js';

describe('cdk-nag AwsSolutions', () => {
  it.each([
    ['com conta e região', false],
    ['sem ambiente, como na CI', true],
  ])('sintetiza sem achados sem justificativa (%s)', (_nome, semAmbiente) => {
    const { app } = montarStack({ semAmbiente });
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
