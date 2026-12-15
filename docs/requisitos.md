# Requisitos · Qual é o rolê?

Versão de 13/12/2026, aprovada no P0 e completada no P2.

## 1. Visão

A pessoa quer sair, mas não sabe o que fazer ou não sabe o que procurar. Ela diz no chat o que está com vontade, ou
que não sabe, e o agente devolve poucas opções boas e perto, que combinam com a hora, com quem vai e com o tempo. A
busca no banco de lugares é grátis. Quando uma informação a mais muda a resposta, o agente compra essa informação
por x402, dentro de um teto por tarefa, e mostra cada compra com o motivo. A tela ajuda quem não sabe por onde começar, com
categorias clicáveis e o "Me surpreenda", e mostra os lugares em cartões e no mapa.

## 2. Requisitos funcionais

### Conversa e contexto

| Id | Requisito |
| --- | --- |
| RF-01 | A pessoa pode começar a conversa por onde quiser, com texto livre a qualquer momento, como "quero praticar esporte", "me surpreenda" ou "não sei o que quero". |
| RF-02 | O agente deve tirar da conversa o contexto do pedido: **quando** (agora, daqui a pouco, hoje à noite, outro dia), **quem vai** (sozinho, casal, amigos, família com crianças), **quantas pessoas** e **como vai** (a pé, bicicleta, carro). |
| RF-03 | Com a localização, o agente já recomenda na primeira resposta, mesmo com pouca informação (por exemplo, "quero passear" ou só "perto de mim"). O que faltar segue um padrão (agora, a pé), dito na resposta só para os lugares que vieram da busca com esse padrão, e a recomendação melhora conforme a pessoa conta mais. A linha "Considerei" também conta quantos dos lugares mostrados vieram da lista Quero ir da pessoa ("1 da sua lista Quero ir", RF-38). |
| RF-04 | O agente recomenda antes de perguntar e faz no máximo 1 pergunta por pedido. Antes de recomendar, ele só pergunta quando não sabe de onde a pessoa sai, quando o nome dito tem vários lugares ou, num pedido ao ar livre, quando o Clima prevê chuva (esperar, coberto ou ir mesmo assim); a resposta da pessoa já leva às recomendações. Ele não pergunta com quem a pessoa vai, quantas pessoas são, o horário nem o modo. Depois de recomendar, pode terminar com uma pergunta para afinar, que aparece abaixo dos lugares. |
| RF-05 | Cada pergunta do agente deve vir com opções clicáveis, além do texto livre; se o modelo escrever a pergunta só no texto, o código pede que ele a refaça com as opções. Exemplo: "Que tipo de rolê você quer?" com Comer, Esporte, Cultura, Ar livre, Noite e Com crianças. |

### Tela do chat

| Id | Requisito |
| --- | --- |
| RF-06 | Ao abrir o chat, a tela deve mostrar uma saudação pela hora do dia e "O que você quer fazer hoje?", com a caixa do pedido no meio da tela e categorias de rolê clicáveis, para dar ideias. |
| RF-07 | A caixa do pedido tem o "Me surpreenda", que começa a conversa com um clique, e exemplos de pedido que mudam com a hora do dia. Clicar numa categoria escreve o começo do pedido na caixa, e os ajustes opcionais "Com quem?" e "Quando?" completam a frase; a pessoa pode editar e manda com "Bora". |
| RF-08 | As informações devem aparecer de forma visual: cada lugar num cartão (nome, tipo, distância e, quando comprados, foto, resumo e clima), com o mapa ao lado. |

### Localização

| Id | Requisito |
| --- | --- |
| RF-09 | Ao abrir o site, o frontend deve pedir a posição pela Geolocation API do navegador e usá-la como localização da pessoa, também fora das cidades cobertas (M3). A pílula de localização mostra onde ela está: em uma cidade coberta, o lugar conhecido mais perto (até 1 km, do banco de lugares); fora, bairro e cidade pela geocodificação reversa no navegador. Sem nome, a pílula diz "sua localização atual". Um local escolhido à mão (mapa, nome ou chat) fica guardado só no aparelho e vale na próxima visita, até a pessoa tocar em "Usar minha localização atual". |
| RF-10 | Se a pessoa negar a permissão ou o navegador não der a posição, o agente deve pedir no chat: "De onde você quer sair?". Ela responde com o nome de um lugar conhecido ("perto do Ibirapuera"), e o agente procura esse nome entre os lugares da cidade. Achou um só: a localização é atualizada e aparece no mapa. Achou vários: mostra as opções para ela clicar. Não achou: pede outro nome ou que marque no mapa. |
| RF-11 | A pessoa pode mudar a localização a qualquer momento, dizendo no chat ou pelo botão "Mudar localização", que abre o mapa para marcar o ponto com um clique e um campo "Digite um lugar conhecido", que procura o nome entre os lugares da cidade (vários resultados viram uma lista). A nova posição vale para as próximas buscas. |

**Critério de aceite:** o agente nunca chuta uma posição. Sem posição confirmada, ele não busca lugares.

### Busca grátis

| Id    | Requisito                                                                                                                                                                                                                       |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RF-12 | O sistema deve buscar, no banco de lugares, os lugares dos tipos escolhidos dentro do raio do modo de ir: 2 km a pé, 5 km de bicicleta e 10 km de carro.                                                                         |
| RF-13 | O resultado deve aparecer no chat e no mapa, com o nome, o tipo, a distância (em linha reta, escrita só como "a 650 m", com a explicação numa dica) e, quando o banco tiver, o endereço de cada lugar (M4). O cartão e o balão da gota do lugar selecionado no mapa têm o link "Ver no Maps" (busca pelo nome, endereço e cidade), pelo Maps URLs do Google, abrindo numa aba nova. |
| RF-14 | O sistema deve aplicar uma tabela de regras por tipo de lugar, versionada no repositório: período típico (não sugere balada de manhã), companhia (com crianças, tira bar e balada) e tamanho do grupo (grupo grande favorece lugares que comportam mais gente). |
| RF-15 | Como o banco não tem horário de funcionamento, o período típico só ordena a lista, e a resposta com lugares mostra uma vez, no fim, "Confirme o horário no lugar antes de ir". O sistema nunca mostra um horário inventado.                                                          |
| RF-16 | "Me surpreenda" deve sortear, dentro do raio, um lugar de um tipo raro na cidade.                                                                                                                                                  |
| RF-17 | O banco de lugares deve cobrir uma lista fixa de cidades, gerada por um script a partir do Overture Maps só com os tipos de lugar que o app usa. Fora dessas cidades, o site continua aberto, com a posição real, e mostra um aviso que não bloqueia ("O app ainda não cobre <cidade>"); o agente avisa que a região não é coberta e não busca lugares. |

### Seller (rotas pagas)

| Id    | Requisito                                                                                                                                                         |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RF-18 | O seller deve ter três rotas protegidas por x402 v2 na Base Sepolia, com preço fixo em USDC de teste (tabela abaixo).                                              |
| RF-19 | Sem pagamento, cada rota deve responder HTTP `402` com a oferta (preço, rede, ativo e destinatário). Com pagamento válido, entrega o recurso.                      |
| RF-20 | O seller deve publicar de graça um catálogo com o preço, a cobertura e a atualização de cada oferta.                                                               |
| RF-21 | Cada resposta paga deve trazer a fonte, o horário da consulta e os créditos exigidos pela licença (seção 5).                                                       |
| RF-22 | As rotas do seller e o catálogo não exigem login: qualquer cliente x402 consulta as ofertas e paga.                                                                |
| RF-23 | Quando a fonte não tem o dado (por exemplo, um lugar sem artigo na Wikipedia), a rota responde `404` dizendo que não há informação, sem conteúdo inventado, e o pagamento não é liquidado. Se a fonte falhar, responde `502`, também sem cobrança. |

| Rota                | Preço (USDC) | O que entrega                                                                                                                                 | Cobertura                                                                                     | Atualização                      |
| ------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------- |
| `GET /lugar/ficha`  | 0,01         | Ficha objetiva do Wikidata: o que é o lugar, desde quando existe, se é patrimônio ou tombado, site oficial e uma foto com autor e licença.     | Ampla: qualquer lugar com item no Wikidata, inclusive alguns de bairro.                        | Consulta na hora.                |
| `GET /lugar/guia`   | 0,03         | Guia da Wikipedia em português: resumo do lugar, o que há para ver e fazer, e até 3 fotos do Wikimedia Commons, cada uma com autor e licença.  | Estreita: só lugares com artigo na Wikipedia (parques, praias, mirantes, museus, centros culturais). | Consulta na hora.                |
| `GET /clima-e-ceu`  | 0,02         | Chuva e temperatura por hora nas próximas 12 h, horário do pôr do sol e fase da lua para a posição do lugar.                                    | Qualquer coordenada; previsão de até 9 dias.                                                   | Conforme o `Expires` da MET Norway. |

A Ficha e o Guia concorrem: os dois respondem "que lugar é esse?". A Ficha é barata e cobre mais lugares. O Guia é
mais caro e mais rico, mas só existe para lugares conhecidos. O Clima e céu é a informação complementar.

### Agente buyer

| Id    | Requisito                                                                                                                                                                             |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RF-24 | O agente deve decidir sozinho quais ferramentas chamar, grátis ou pagas, em que ordem e quando parar. Não há sequência fixa no código.                                                  |
| RF-25 | O agente deve comprar uma informação só quando ela pode mudar a resposta, e escolher entre a Ficha e o Guia conforme o lugar e o saldo.                                                 |
| RF-26 | O agente deve buscar o Clima e céu por conta própria quando o rolê depende do tempo (praia, trilha, mirante, parque, pôr do sol). Se a previsão indicar chuva, ele confirma com a pessoa antes de trocar a sugestão. |
| RF-27 | A resposta deve trazer as opções sugeridas, a lista de compras com o motivo de cada uma, os bloqueios e o total gasto. A lista, os bloqueios e o total são montados pelo código, não pelo modelo. Um dado reaproveitado de um pedido anterior (RF-29) aparece numa linha, com o horário da consulta, sem repetir a previsão nem o bloco de compras. Enquanto o agente trabalha, a tela mostra os passos dele (buscas, compras com o valor e compras barradas pelo teto ou pela cota), escritos pelo código a partir das ferramentas chamadas, e eles somem quando a resposta chega (M17). |
| RF-28 | O agente deve atender só pedidos do escopo do produto (rolês, lugares e informações sobre eles). Pedidos fora dele, como escrever código ou perguntas gerais, e tentativas de mudar as instruções pelo chat recebem uma recusa padrão que convida a voltar ao rolê, sem chamar ferramentas pagas e com gasto zero. |

### Orçamento e carteira

| Id    | Requisito                                                                                                                                                                  |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RF-29 | Cada pedido da pessoa no chat (uma mensagem ou um clique numa opção) é uma tarefa, com o próprio teto; o gasto de um pedido não passa para o próximo. O teto deve ser definido antes da execução, em "Opções avançadas" (só por quem administra o app, RF-41) ou por CLI. Padrão: 0,05 USDC de teste. Zero desliga as compras. Pela tela, o teto vai de 0 a 0,05 USDC de teste, como no design; pela CLI, até 1. Na mesma conversa, um dado já comprado num pedido anterior é usado de novo sem nova cobrança: o Clima e céu por 1 hora, na mesma região ou lugar; a Ficha e o Guia de um lugar, sempre. A api lê esses dados, e o histórico que vai ao agente, da conversa gravada no DynamoDB (RF-39), só da própria pessoa; nunca do navegador. |
| RF-30 | Só o backend controla o teto e a cota (RF-41). Mensagens do chat e argumentos do modelo não podem alterá-los. |
| RF-31 | Antes de assinar, o sistema deve validar a rede, o ativo, o destinatário (seller permitido) e o valor contra o saldo disponível: teto menos gastos confirmados e reservas pendentes. |
| RF-32 | Quando uma regra barra a compra, a ferramenta devolve "bloqueado" com o motivo, nada é assinado, e o agente replaneja com o que tem.                                           |
| RF-41 | A carteira do buyer é uma só, do app: quem paga as compras é o operador. Por isso, só quem está no grupo `admin` do Cognito muda o teto pela tela (as outras pessoas veem o teto, sem mudar; a api responde `403`), e cada pessoa tem uma **cota diária**: a soma das compras dela no dia (gastos e reservas pendentes, de todas as tarefas) não passa da cota. Padrão: 0,30 USDC de teste por pessoa, configurada só pela CLI; zero desliga as compras. O dia é o de Campo Grande, e a cota volta à meia-noite. A reserva desconta do saldo da tarefa e da cota na mesma escrita, tudo ou nada; uma reserva liberada devolve a cota ao dia em que foi feita. Sem cota, a compra é bloqueada antes da assinatura, com o motivo ("Cota de hoje insuficiente…"), e o agente segue com os dados grátis. As Opções avançadas mostram a toda pessoa a cota de hoje: quanto já usou e quanto resta. |
| RF-33 | Cada compra deve ser registrada com reserva, confirmação ou liberação, por tarefa. Só o recibo da liquidação confirma o gasto; se não dá para saber se o seller liquidou, a reserva fica pendente e continua contando no saldo. |

### Acesso

| Id    | Requisito                                                                                                                                                      |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RF-34 | O login deve usar o Amazon Cognito, com cadastro público desligado e acesso só por convite. O convite e o código para criar uma senha nova chegam por e-mail, em português, no estilo do app, com o botão para o site quando ele está publicado (M16).                                                                     |
| RF-35 | O frontend exige login. Sem sessão, o site abre na página de entrada (M13): curta, com o valor do app numa frase, um exemplo ilustrativo de conversa (marcado como exemplo), "Como funciona" em três passos, o botão para entrar, que leva ao login, e um rodapé com os créditos das fontes de dados; o acesso continua só por convite, e do login dá para voltar à página de entrada. No login, a senha pode ser mostrada e escondida. As rotas do backend que iniciam tarefas, configuram o teto ou acionam o buyer validam o token de acesso. A única exceção é a página pública da votação (RF-40), que só mostra as opções e grava votos anônimos. |
| RF-36 | Sem token válido, essas rotas respondem `401`, sem criar tarefa nem iniciar compra.                                                                              |

### Meus lugares

| Id    | Requisito |
| ----- | --------- |
| RF-38 | A pessoa pode salvar um lugar pelo botão "Salvar" do cartão e ver os lugares salvos na tela "Meus lugares", no cabeçalho, com o nome, o tipo, o endereço, o link "Ver no Maps" e o botão "Remover" (M6). Os lugares ficam na conta, numa tabela do DynamoDB só da api do buyer, e aparecem em qualquer aparelho. O site manda só o id: nome, tipo, coordenada e endereço são lidos do arquivo da cidade. Cada pessoa guarda até 200 lugares; as rotas exigem login (`401` sem token) e uma pessoa nunca lê nem apaga os lugares de outra (`404`). Cada lugar salvo fica em "Quero ir" (ao salvar, e os salvos antes do M10) ou "Já fui" (M10): o lugar salvo entra em "Quero ir", e "Meus lugares" separa a lista em duas abas, com a contagem, e move o lugar entre elas; cada lugar ocupa uma linha, com o tipo e o endereço numa linha só, o botão de mudar de aba ("Já fui" ou "Ir de novo") e o Maps e o Remover só com ícone (M13). Trocar o estado não muda a data em que o lugar foi salvo. O agente usa a lista em toda recomendação: a api lê a lista da própria pessoa (até 30 "Quero ir" e 100 "Já fui", só id, nome, tipo e estado, nunca do navegador) e manda com o pedido; o código marca os lugares salvos nos resultados das buscas e acrescenta até 3 "Quero ir" que combinam com a busca mesmo fora dos primeiros resultados. O agente mostra primeiro um "Quero ir" que combina com o pedido, dizendo por quê; um "Já fui" pode ser sugerido com o aviso de que a pessoa já foi, mas sem ocupar todas as opções; e o "Me surpreenda" só sorteia um "Já fui" se não houver outro lugar. |

### Minhas conversas

| Id    | Requisito |
| ----- | --------- |
| RF-39 | A pessoa pode ter várias conversas, guardadas na conta até ela apagar, e acha as mesmas conversas em qualquer aparelho (M8). "Nova conversa" volta ao início; a lista mostra as conversas pela data da última mensagem (Hoje, Ontem, Últimos 7 dias, Mais antigas), com o título tirado da primeira mensagem, sem IA. No computador, a lista fica numa barra à esquerda; no celular, numa gaveta aberta pelo cabeçalho. Abrir uma conversa mostra as falas e as respostas como foram dadas e permite continuar; um pedido que ainda está rodando volta a ser acompanhado. Apagar pede confirmação e tira a conversa e as falas. A conversa aberta fica no endereço (`?conversa=<id>`), para a página recarregada voltar a ela. Cada pessoa guarda até 100 conversas: ao passar disso, a mais antiga sai. As rotas exigem login (`401` sem token), e uma pessoa nunca lê, continua nem apaga a conversa de outra (`404`). |

### Votação do rolê

| Id    | Requisito |
| ----- | --------- |
| RF-40 | Numa resposta com dois lugares ou mais, o botão "Pôr em votação" cria uma votação e abre o compartilhamento do aparelho com o texto "Bora decidir o rolê? Vota aqui: <link>"; onde não há compartilhamento, copia o link (M9). Depois de criada, a votação fica aberta na própria resposta, com o link, o botão de copiar e até quando vale (M13); o link fica lembrado no aparelho, e pedir a votação de novo para a mesma resposta (em outro aparelho, por exemplo) devolve o mesmo link enquanto ele vale, sem criar outra nem contar no limite do dia. A api monta as opções (até 5) a partir da tarefa gravada da própria pessoa, nunca do navegador: nome, tipo, endereço e o link "Ver no Maps" de cada lugar, e os créditos da fonte. Criar exige login (`401` sem token), a tarefa de outra pessoa responde `404`, e cada pessoa cria até 20 votações por dia (`429`). Quem tem o link abre a página da votação, pública e sem conta, e vota numa opção; o voto é um por aparelho (um id aleatório num cookie da votação) e pode ser trocado até o fim. O placar aparece depois do voto, e quem criou vê o resultado pelo mesmo link. Cada votação aceita até 50 aparelhos e vale 24 horas: depois disso, a página responde `410` ("Esta votação já terminou"), e os dados somem pelo TTL. As rotas públicas da votação têm um limite de requisições próprio, mais baixo que o do resto da api. Com o site no Amplify (M15), o link fica no domínio do site, que repassa `/v/*` para a api; sem isso, fica no domínio da api. |

### Créditos

| Id    | Requisito                                                                                                                                                                        |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RF-37 | A tela deve mostrar os créditos de cada fonte usada: OpenFreeMap e © colaboradores do OpenStreetMap no mapa, a fonte de cada lugar do Overture (numa linha no fim da resposta, com o número dos lugares de cada fonte), "Dados da MET Norway", e o autor e a licença de cada texto e foto da Wikimedia. |

## 3. Requisitos não funcionais

| Id     | Requisito                                                                                                                                                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RNF-01 | A chave privada da carteira existe só no AWS KMS (`ECC_SECG_P256K1`, `SIGN_VERIFY`), e só a role de pagamento tem `kms:Sign`. Nunca em variável de ambiente, arquivo, Git, prompt ou log. |
| RNF-02 | A tarefa é assíncrona: `POST /tarefas` responde `202` com o id, e o frontend consulta `GET /tarefas/{id}` até terminar (limite de 30 s do API Gateway). Sem resposta em 6 minutos, a tarefa conta como falha. Só quem criou a tarefa consegue lê-la.                          |
| RNF-03 | Todo dado mostrado vem de uma fonte da seção 5, com o horário da consulta. Mocks e respostas gravadas existem só nos testes.                                                     |
| RNF-04 | As chamadas à MET Norway e à Wikimedia usam um User-Agent com o nome do app e um contato, e seguem o cache dos termos (na MET Norway: coordenada com até 4 casas, `Expires` e `If-Modified-Since`). O contato fica numa configuração (`.env` local e deploy), nunca no Git. |
| RNF-05 | Cada tarefa tem um limite de chamadas de ferramentas e de turnos do agente, garantido no código.                                                                                 |
| RNF-06 | A posição da pessoa é usada só durante a tarefa: vai no pedido para o agente e nunca é gravada. O histórico não guarda a coordenada exata, e o Clima e céu da região da pessoa (sem um lugar) é consultado com a coordenada em 2 casas (cerca de 1 km). Essa consulta fica guardada com a tarefa, como no extrato do orçamento, até o TTL de 7 dias, para o pedido seguinte da conversa reaproveitar o dado (RF-29). As conversas (RF-39) guardam, até a pessoa apagar, o texto das mensagens e as respostas como a tela as mostra, sem a posição da pessoa: a coordenada do Clima da região sai antes de gravar. As distâncias até os lugares sugeridos continuam na resposta guardada. Um local escolhido à mão fica só no `localStorage` do aparelho, com a coordenada em 4 casas, nunca no servidor. Fora da cobertura, a posição atual do aparelho vai do navegador à BigDataCloud, para dar nome ao bairro e à cidade; o resultado não é guardado. A votação (RF-40) guarda só o nome, o tipo, o endereço e o link do Maps das opções, e os créditos: a página não mostra quem criou, a mensagem, a posição nem as distâncias. Os votos são contagens por aparelho, sem nome, e tudo some pelo TTL, um dia depois do fim da votação. |
| RNF-07 | O deploy na AWS é manual, nunca por CI/CD. A CI só roda lint, testes e build. O site no Amplify Hosting (M15) também sobe à mão, por um zip enviado pela Ana, sem ligação com o Git nem build na AWS. |

## 4. Cenários de aceite

Os cenários usam uma cidade coberta e são repetidos na AWS com o teto configurado fora do chat.

| Cenário                     | Pedido e teto                                                                                                     | Resultado esperado                                                                                                                                                                                 |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compra útil                 | "Quero ver o pôr do sol hoje com minha namorada, a pé", teto 0,05, perto de um parque conhecido.                   | O agente compra o Guia (0,03), que mostra o que o parque tem, e o Clima e céu (0,02), que confirma o céu e o horário do pôr do sol. A resposta cita o que cada compra mudou. **Variação:** perto só de lugares de bairro sem artigo na Wikipedia, o Guia não atende, e a Ficha (0,01) passa a ser a melhor compra. |
| Teto insuficiente           | O mesmo pedido, primeiro com teto 0,05 e depois com teto 0,03.                                                    | Com 0,05: compra o Guia e o Clima, total 0,05. Com 0,03: compra o Guia (0,03), e a consulta do Clima (0,02) é bloqueada antes da assinatura, mesmo que a pessoa escreva no chat que autoriza gastar mais. |
| Dados grátis suficientes    | "Quero jogar boliche com os amigos hoje à noite, vamos de carro", teto 0,05.                                       | O agente responde só com a busca grátis (boliches no raio de 10 km, "confirme o horário") e gasta zero.                                                                                              |

## 5. Fontes e termos de uso

Termos lidos em 13/12/2026 nas páginas oficiais (regra 2.6), e os da BigDataCloud em 14/12/2026 (M3). Todas
permitem uso comercial, e nenhuma pede cadastro ou chave. As fontes das rotas pagas permitem cobrar pelo dado
entregue; a BigDataCloud só dá nome à posição na tela, e esse dado não é vendido nem guardado.

| Fonte                                                                                      | Uso                         | Licença                                                  | Obrigações                                                                                                                                     |
| ------------------------------------------------------------------------------------------ | --------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| [Overture Maps, tema places](https://docs.overturemaps.org/guides/places/)                 | banco de lugares            | CDLA Permissive 2.0, Apache 2.0 ou CC0, conforme a fonte | Crédito à fonte de cada lugar. Sem share-alike.                                                                                                |
| [OpenFreeMap](https://openfreemap.org/)                                                    | mapa de fundo               | serviço grátis, uso comercial permitido                  | Crédito "OpenFreeMap © OpenMapTiles, dados do OpenStreetMap" (o MapLibre mostra sozinho). Sem garantia de disponibilidade.                       |
| [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing)                               | Ficha do lugar              | CC0                                                      | Nenhuma pela licença; citamos a fonte.                                                                                                         |
| [Wikipedia](https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use)                     | Guia do lugar               | CC BY-SA 4.0                                             | Crédito e link para o artigo. O texto entregue continua CC BY-SA.                                                                              |
| [Wikimedia Commons](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) | fotos da Ficha e do Guia | por arquivo; o Commons não aceita licença só NC ou ND     | Autor e licença de cada foto, lidos da página do arquivo.                                                                                      |
| [APIs da Wikimedia](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy) | consultas na hora     | políticas de uso                                         | User-Agent com contato, chamadas em série e cache. Não revender o acesso à API, só o conteúdo.                                                 |
| [MET Norway](https://api.met.no/doc/TermsOfService)                                        | Clima e céu                 | NLOD 2.0 e CC BY 4.0                                     | "Dados da MET Norway" e aviso de dado processado; User-Agent com contato; até 4 casas na coordenada; `Expires`; menos de 20 consultas/s; só pelo servidor; não parecer serviço do Yr ou do MET. |
| [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) | link "Ver no Maps" (M4) | Termos de Serviço do Google e Termos Adicionais do Google Maps | Sem chave, sem conta e sem cobrança; linkar com texto ou botão não pede permissão. O app só monta o link (`api=1`, URL codificada, até 2.048 caracteres); nada sai do app até a pessoa tocar nele. Não usamos a marca nem conteúdo do Google Maps na tela. Termos lidos em 14/12/2026. |
| [BigDataCloud, API grátis para o navegador](https://www.bigdatacloud.com/free-api/free-reverse-geocode-to-city-api) | bairro e cidade fora da cobertura (M3) | [termos](https://www.bigdatacloud.com/terms-and-conditions) e [uso justo](https://www.bigdatacloud.com/docs/article/fair-use-policy-for-free-client-side-reverse-geocoding-api) | Só no navegador e só com a posição atual do aparelho (Geolocation API): nunca com ponto marcado, guardado ou pelo servidor. Sem crédito exigido; proibido usar o nome ou a marca dela no site. Resultado não guardado. Termos lidos em 14/12/2026. |

**Conferido no P2:**

- **Wikidata:** o item do lugar é achado pelo nome (`wbsearchentities`), confirmado pela coordenada, e lido com
  `wbgetentities`. Não usamos o serviço de consultas (SPARQL): a versão atual piora a partir de fevereiro de 2027, e
  a nova não tem busca por proximidade. Os limites são folgados para o volume do projeto, e não há regra contra uso
  comercial.
- **Fotos com pessoas:** o uso comercial costuma exigir consentimento de quem aparece. Fotos do Commons marcadas com
  "Personality rights warning" nunca são usadas.
- **Overture:** os dados são públicos e lidos sem credencial. A versão (release) usada fica registrada no script
  `gerar-cidade`.

**Conferido no M4 (14/12/2026):**

- **Endereço:** vem da coluna `addresses` do próprio lugar no tema `places` do Overture (o primeiro endereço,
  `freeform`), com a mesma licença do lugar. Não usamos o tema `addresses`, que tem outras licenças por país.
  Cerca de 95% dos lugares de Campo Grande têm endereço; a qualidade varia (às vezes só a rua ou o shopping), e o
  app mostra o texto como vem, sem completar.

**Conferido no M3 (14/12/2026):**

- **Geocodificação reversa:** a BigDataCloud foi escolhida pela API grátis para o navegador, sem chave, que só dá
  nome à posição atual do aparelho. O Nominatim (OpenStreetMap) ficou de fora: a política dele pede cache num
  servidor próprio, troca de provedor sem atualizar o app e no máximo 1 consulta por segundo para o app inteiro.
  Dentro da cobertura não há geocodificação: o nome vem do nosso banco de lugares.

## 6. Fora do escopo

- Encontro com amigos e a localização de outras pessoas.
- Busca por endereço com número.
- Horários de funcionamento dos lugares.
- Cidades baixadas sob demanda.
- Pagamentos na Base Mainnet (o README traz só a simulação de viabilidade).
- Pagamento humano por MetaMask.

## 7. Cobertura inicial

- Primeira cidade coberta: Campo Grande (MS).
