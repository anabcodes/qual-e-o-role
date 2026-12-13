import type { AgendaViator } from '../src/integracoes/viator.js';

/**
 * Agenda no formato da documentação da Viator, montada só para os testes (até haver a gravação
 * real no P5b). Duas opções; janeiro de 2027; uma data e um horário indisponíveis.
 */
export function agendaDeTeste(currency = 'BRL'): AgendaViator {
  const precos = (
    adulto: number,
    crianca?: number,
  ): AgendaViator['bookableItems'][number]['seasons'][number]['pricingRecords'][number]['pricingDetails'] => [
    {
      pricingPackageType: 'PER_PERSON',
      ageBand: 'ADULT',
      price: { original: { recommendedRetailPrice: adulto } },
    },
    ...(crianca === undefined
      ? []
      : [
          {
            pricingPackageType: 'PER_PERSON',
            ageBand: 'CHILD',
            price: { original: { recommendedRetailPrice: crianca } },
          },
        ]),
  ];
  return {
    productCode: 'P1',
    currency,
    bookableItems: [
      {
        productOptionCode: 'MANHA',
        seasons: [
          {
            startDate: '2027-01-01',
            endDate: '2027-01-31',
            pricingRecords: [
              {
                daysOfWeek: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'],
                timedEntries: [
                  { startTime: '09:00', unavailableDates: [] },
                  { startTime: '11:00', unavailableDates: [{ date: '2027-01-12' }] },
                ],
                unavailableDates: [{ date: '2027-01-13' }],
                pricingDetails: precos(150, 75),
              },
            ],
          },
        ],
      },
      {
        productOptionCode: 'DIA',
        seasons: [
          {
            startDate: '2027-01-01',
            pricingRecords: [{ daysOfWeek: [], unavailableDates: [], pricingDetails: precos(200) }],
          },
        ],
      },
    ],
  };
}
