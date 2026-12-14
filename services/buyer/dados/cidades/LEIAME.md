# Arquivos de cidade

Gerados pelo `npm run gerar-cidade -w services/buyer -- <cidade>` a partir do tema `places` do
[Overture Maps](https://overturemaps.org), versão `2026-11-18.0` (constante `VERSAO_OVERTURE` em
`services/buyer/src/lugares/cidade.ts`). Não edite à mão: gere de novo.

Cada lugar guarda as fontes de onde veio, com a licença de cada uma. O crédito aparece no app (RF-37).
Quando o Overture tem, o lugar guarda também o endereço (`endereco`, o primeiro `addresses[].freeform` do próprio
lugar, com a mesma licença; M4).

| Fonte no Overture     | Licença                                                              |
| --------------------- | -------------------------------------------------------------------- |
| meta, Microsoft, Uberall | [CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/)          |
| Foursquare            | [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0)            |
| AllThePlaces          | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)        |

O tema `places` não contém dados do OpenStreetMap e não tem obrigação de share-alike
([guia do Overture](https://docs.overturemaps.org/guides/places/)).
