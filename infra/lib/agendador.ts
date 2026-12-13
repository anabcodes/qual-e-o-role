import { Stack, TimeZone, Validations } from 'aws-cdk-lib';
import type * as lambda from 'aws-cdk-lib/aws-lambda';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import * as targets from 'aws-cdk-lib/aws-scheduler-targets';
import { Construct } from 'constructs';
import { MOTIVO_INVOKE, logicalId } from './funcoes.js';

/** Rotinas de carga do banco (RF08): Viator uma vez por dia, OSM uma vez por semana. */
export class Agendador extends Construct {
  constructor(scope: Construct, id: string, props: { carga: lambda.IFunction }) {
    super(scope, id);

    new scheduler.Schedule(this, 'Viator', {
      description: 'Atualiza agenda e preços "a partir de" da Viator.',
      schedule: scheduler.ScheduleExpression.cron({
        hour: '5',
        minute: '0',
        timeZone: TimeZone.AMERICA_SAO_PAULO,
      }),
      target: new targets.LambdaInvoke(props.carga, {
        input: scheduler.ScheduleTargetInput.fromObject({ fonte: 'viator' }),
      }),
    });

    // Overpass é uma instância pública sem garantia: uma carga por semana, de madrugada.
    new scheduler.Schedule(this, 'Osm', {
      description: 'Atualiza pontos gratuitos e atrações fora da Viator (OpenStreetMap).',
      schedule: scheduler.ScheduleExpression.cron({
        weekDay: 'SUN',
        hour: '4',
        minute: '0',
        timeZone: TimeZone.AMERICA_SAO_PAULO,
      }),
      target: new targets.LambdaInvoke(props.carga, {
        input: scheduler.ScheduleTargetInput.fromObject({ fonte: 'osm' }),
      }),
    });

    // A role do agendador é criada pelo CDK na raiz do stack, uma por função de destino.
    Validations.of(Stack.of(this)).acknowledge({
      id: `AwsSolutions-IAM5[Resource::<${logicalId(props.carga)}.Arn>:*]`,
      reason: MOTIVO_INVOKE,
    });
  }
}
