# Requisitos

Requisitos funcionais (RF) e não funcionais (RNF) do Roteiro de Atrações.
Mudou um comportamento? Atualize este arquivo na mesma branch (regra 9 do [`AGENTS.md`](../AGENTS.md)).

## Requisitos funcionais

### Dados vendidos pelo seller (pagos via x402)

#### RF01. Agenda de sessões e preços · `GET /agenda/cotacoes`

Para uma atração da Viator, mostra as sessões e os preços num intervalo de datas, para quem tem flexibilidade e quer comparar dias.

- **Entrada:** atração, data inicial e data final (dentro dos próximos 60 dias).
- **Saída:** para cada data, as sessões com horário, tipo de ingresso e preço "a partir de" por pessoa em reais, mais a data e a hora da consulta.
- **Vagas:** só aparecem sessões disponíveis no momento da consulta. Datas e sessões indisponíveis ou esgotadas são descartadas; datas sem nenhuma sessão não aparecem.
- **Origem:** agenda da Viator consultada na hora, com cache de até 1 hora por atração. O banco não guarda agenda (RF08), para respeitar os termos do nível Basic.
- **Aviso:** "Disponibilidade no horário da consulta. Confirme antes de comprar."

#### RF02. Bilheteria · `GET /bilheteria/cotacoes`

Para uma atração, uma data e um grupo já escolhidos, mostra as sessões com vaga e o preço do grupo no momento da consulta.

- **Entrada:** atração, data e composição do grupo por faixa de ingresso (adulto, criança etc.).
- **Saída:** para cada sessão disponível, o horário, o preço total do grupo em reais, o link de compra da Viator (link de afiliado) e a data e hora da consulta. A quantidade de vagas não é exibida.
- **Como calcula:** busca a agenda da atração na Viator na hora, mostra os horários disponíveis da data e soma o total do grupo pelos preços de cada faixa. O preço aparece como "estimado; confirmação na finalização da compra".
- **Se a Viator falhar:** usa a agenda do cache do RF01, se houver, com o aviso de que não foi possível confirmar agora e o horário daquela consulta.

#### RF03. Tempo de trajeto · `GET /mobilidade/tempo-de-trajeto`

Estima quanto tempo leva de um ponto do roteiro a outro, conforme o horário e o meio de transporte.

- **Entrada:** origem e destino (coordenadas `lat,lon`, atração `viator:<código>` ou ponto `osm:<id>`), horário de saída ou de chegada, e meio: carro, a pé ou bicicleta.
- **Saída:** duração, distância, horário previsto de chegada e a fonte (`tomtom` ou `estimativa`).
- **Horário:** de carro, considera o trânsito típico do dia e do horário. A pé e de bicicleta, o horário não muda o tempo.
- **Sempre há resposta:** se a TomTom não achar rota, tenta de novo com o ponto ajustado para a via mais próxima. Se ainda falhar, estima: distância em linha reta × 1,35 ÷ velocidade média (5 km/h a pé, 15 km/h de bicicleta, 30 km/h de carro). Nesse caso, mostra "tempo aproximado, sem dados de rota".

#### RF04. Catálogo de ofertas · `GET /ofertas` (gratuito)

Lista, sem cobrança e sem login, cada rota paga com o preço por chamada, a cobertura (cidades e atrações) e a frequência e a data da última atualização. É o que o agente consulta para decidir se vale comprar.

### Dados gratuitos

As rotas gratuitas abaixo são as ferramentas que o agente usa, sem cobrança e sem login.

#### RF05. Pontos turísticos gratuitos e atrações fora da Viator · `GET /pontos`

Lugares do OpenStreetMap que entram no roteiro ao lado das atrações da Viator.

- **Gratuitos:** praias, mirantes, parques, praças, igrejas, monumentos e similares, com a etiqueta "gratuito".
- **Pagos fora da Viator:** museus e outras atrações com ingresso vendido no próprio site, com a etiqueta "ingresso vendido no site oficial" e o link, quando houver. Não mostram preço nem disponibilidade.
- **Dados exibidos:** nome, tipo, localização e horário de funcionamento quando cadastrado. Sem horário, mostra "verifique o horário no local".
- **Duplicidade:** se um lugar corresponder a uma atração da Viator (mesmo nome e localização próxima), vale a versão da Viator.
- Podem ser origem ou destino no RF03.

#### RF06. Clima · `GET /clima`

Mostra o clima de cada dia ao lado das sessões.

- Datas até 15 dias à frente: previsão do tempo (temperatura e condição: sol, nuvens ou chuva).
- Datas além de 15 dias: "clima típico do mês", calculado pelo histórico, com essa indicação na tela.

#### RF07. Atrações perto de mim · `GET /cidades/proximas`

Com a permissão de localização do navegador, identifica a cidade mais próxima entre as cadastradas e lista as atrações por perto: nome, bairro, distância, etiqueta (gratuito, Viator ou site oficial) e preço "a partir de" quando houver. Sem permissão, pede a cidade.

#### RF08. Carga e atualização do banco

O banco guarda só o catálogo. A agenda e os preços são consultados na hora (RF01 e RF02).

- **Cidades:** as 27 capitais, com as coordenadas oficiais do IBGE (centro do município).
- **Atrações da Viator nas capitais:** até 30 por capital (as com mais avaliações). Capitais com menos entram com o que houver.
- **Atualização diária do catálogo:** uma vez por dia, uma busca por capital, com pausa entre as chamadas. Detalhes e coordenadas só são buscados para atrações novas, uma por vez (o nível Basic não permite busca em lote).
- **Outras cidades:** quando a pessoa pedir uma cidade que não está no banco, ela é localizada no IBGE, as atrações são buscadas na Viator na hora, salvas e incluídas nas atualizações.
- **Limpeza:** cidade fora das capitais que ninguém consultar por 30 dias sai das atualizações.
- **Dados guardados por atração:** código Viator, nome, cidade, coordenadas, tipos de ingresso e link de compra. Agenda, descrições longas, fotos e avaliações não são guardadas.
- **OpenStreetMap:** atualização semanal dos pontos (RF05) das capitais e das cidades já consultadas.
- **Registro:** cada carga guarda a data e as falhas por cidade, que aparecem na cobertura do RF04.

### Agente (buyer)

#### RF09. Agente que planeja sozinho

Recebe o pedido da pessoa e decide, com as ferramentas disponíveis, quais dados buscar, em que ordem e quantas vezes, e quando parar. Usa primeiro os dados gratuitos (RF04 a RF07) e só compra (RF01 a RF03) quando o dado pago pode mudar a resposta.

#### RF10. Compra e prestação de contas

Compra os dados pagos via x402 e, ao final de cada tarefa, informa o resultado, quais dados comprou, por quê, e o total gasto em USDC de teste.

#### RF11. Teto de gasto por tarefa

O teto é definido antes da execução, na tela de Opções avançadas ou pela linha de comando. O padrão é 0,05 USDC de teste; zero desativa as compras. Uma compra que passe do saldo disponível é bloqueada antes da assinatura, e o agente segue com o que tem.

### Conversa

#### RF12. Abertura

A conversa começa com três caminhos:

- **Perto de mim:** usa o RF07.
- **Outra cidade:** a pessoa escreve a cidade ou escolhe uma capital.
- **Ainda não sei:** a pessoa escolhe gostos (história e cultura, natureza e trilhas, com crianças, fim de semana curto) e recebe sugestões de destino.

#### RF13. Opções de resposta

O agente responde com cartões e opções. Tocar numa opção só escreve o texto no campo de mensagem: a pessoa revisa e envia. Ela sempre pode escrever do seu jeito.

#### RF14. Dias com vaga

Para a atração escolhida, mostra os dias com sessão disponível, uma semana por vez (com navegação entre semanas e opção de outras datas), cada dia com o clima (RF06) e o preço "a partir de". A pessoa escolhe um dia e ele entra no roteiro.

#### RF15. Horário e grupo

A pessoa escolhe o horário e o grupo (adultos e crianças) e vê se tem vaga e o total estimado do grupo (RF02), com o botão "Comprar na Viator" e o horário da consulta. Pode confirmar a atração no roteiro.

#### RF16. Outra atração no mesmo dia

Ao adicionar outra atração no mesmo dia, reaproveita o dia e o grupo já escolhidos e pede só o horário, mostrando o total de cada horário disponível.

#### RF17. Trajeto entre paradas

Entre duas paradas, a pessoa escolhe o meio (carro, a pé, bicicleta) e vê o tempo de trajeto (RF03). A saída considera o horário em que termina a visita anterior.

### Roteiro

#### RF18. Painel do roteiro

Ao lado da conversa, o roteiro mostra as paradas em ordem com data, horário, endereço, link "Abrir no Maps", o trajeto entre elas, o total estimado e um mapa com as paradas.

#### RF19. Exportar

O roteiro pode ser exportado em PDF, em imagem e como link. O PDF traz cidade, data, grupo, clima, paradas com horário, endereço, preço e trajeto, o total estimado e o aviso de que os preços são estimados.

#### RF20. Meus roteiros

Lista os roteiros da pessoa (cidade, datas e quantidade de atrações). Cada roteiro guarda a conversa que o criou e pode ser reaberto. Há um botão para um novo roteiro.

### Acesso

#### RF21. Home pública

Página inicial aberta, que apresenta o produto e leva ao login.

#### RF22. Primeiro acesso por convite

Não há cadastro público. A pessoa convidada recebe uma senha temporária e define a própria senha no primeiro acesso.

#### RF23. Login e recuperação de senha

Login com e-mail e senha e a opção "Esqueci a senha". Depois do login, a pessoa pode retomar um roteiro salvo ou começar outro.

## Requisitos não funcionais

| Id | Requisito |
| --- | --- |
| RNF01 | **Agente autônomo:** o agente planeja os próprios passos. Não há fluxo fixo no código; limites e regras de segurança ficam nas ferramentas. |
| RNF02 | **Sem dado fictício:** todo dado do produto vem das integrações. Dados simulados só existem nos testes automatizados. |
| RNF03 | **A IA nunca inventa** preço, horário, vaga, clima ou trajeto. Ela só repassa o que as ferramentas devolvem. |
| RNF04 | **Fonte e momento de cada dado:** toda resposta de RF01 a RF03 e RF06 traz a fonte e a data e a hora em que o dado foi obtido. |
| RNF05 | **Pagamento x402 v2 na Base Sepolia**, em USDC de teste, com preço fixo por rota anunciado no HTTP 402 e o recurso entregue só após pagamento válido. |
| RNF06 | **Validação antes de assinar:** rede, ativo, destinatário e valor conferidos contra o saldo disponível (teto − gastos confirmados − reservas pendentes). |
| RNF07 | **O teto só o backend altera.** Mensagens do chat e argumentos do modelo não mudam o teto. |
| RNF08 | **Custódia da carteira no AWS KMS** (`ECC_SECG_P256K1`, uso `SIGN_VERIFY`), com `kms:Sign` permitido só para a role de pagamento. A chave privada nunca fica em variável de ambiente, arquivo, Git, prompt ou log. |
| RNF09 | **Acesso por convite no Amazon Cognito**, com cadastro público desativado. O token de acesso é validado em toda rota que inicia tarefa, configura o teto ou aciona o buyer. As rotas do seller funcionam sem login. |
| RNF10 | **Deploy manual na AWS**, feito no terminal com o CDK. Deploy por CI/CD é proibido, inclusive por botão ou aprovação manual. A CI faz só lint, testes e build. |
| RNF11 | **Preços em reais:** preços de passeios sempre em reais. Valores em outra moeda são convertidos pela PTAX do Banco Central, com a indicação "valor convertido". Os preços dos dados vendidos via x402 são em USDC de teste. |
| RNF12 | **Integrações gratuitas e sem cartão.** Nenhuma integração paga entra sem decisão explícita. |
| RNF13 | **Só fontes oficiais ou abertas:** nada de raspar sites nem de agentes navegando em sites de terceiros. Os links de compra usam o link de afiliado da Viator. |
| RNF14 | **Limites de uso respeitados:** TomTom dentro da cota gratuita (perto do limite, o RF03 usa a estimativa); OpenStreetMap só na carga semanal, nunca a cada pedido; Viator com consultas individuais, sem uso abusivo. |
| RNF15 | **Atribuições:** "© colaboradores do OpenStreetMap" onde houver dados do OSM, crédito ao Open-Meteo onde houver clima, e as regras de exibição da Viator. |
