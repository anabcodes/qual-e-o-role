# AGENTS.md

Instruções para agentes de IA (Claude Code, Copilot, Cursor etc.) que trabalham neste repositório.
Leia tudo antes de começar. Na dúvida, pergunte antes de agir.

- Requisitos funcionais e não funcionais: [`docs/requisitos.md`](docs/requisitos.md)
- Pipeline de qualidade: [`docs/pipeline.md`](docs/pipeline.md)
- Design (fonte de verdade): [Qual é o rolê? · Interface web](https://claude.ai/artifact/1JiecfowcFsRZFWbWNU4pp),
  artefato no Claude

## 1. O projeto: Qual é o rolê?

Um agente que leva do "não sei o que fazer" ao rolê decidido, numa conversa. A pessoa diz o que está com vontade,
ou que não sabe, e recebe poucas opções boas e perto, que combinam com a hora, com quem vai e com o tempo. A busca no
banco de lugares é grátis; quando uma informação a mais muda a resposta, o agente compra por x402, dentro do teto da
tarefa. Detalhes em [`docs/requisitos.md`](docs/requisitos.md).

Atende ao desafio de *agentic payments* com x402:

- **Seller:** uma API com três rotas pagas por x402 v2 na Base Sepolia e um catálogo grátis das ofertas (preço,
  cobertura e atualização de cada uma).
- **Buyer:** o agente com carteira de teste, que decide se vale comprar dentro do teto e responde com o resultado e
  o total gasto.
- **Acesso:** login no Amazon Cognito, só por convite. As rotas do seller ficam sem login, para qualquer cliente
  x402.
- **Publicação:** na AWS, por deploy manual. Nunca por CI/CD.

| Rota               | Preço (USDC de teste) | O que entrega                                                       | Requisito    | Tela do design |
| ------------------ | --------------------- | ------------------------------------------------------------------- | ------------ | -------------- |
| `GET /lugar/ficha` | 0,01                  | ficha do Wikidata; concorre com o Guia, mais barata e mais ampla    | RF-18, RF-25 | a definir (P3) |
| `GET /lugar/guia`  | 0,03                  | resumo da Wikipedia e fotos do Commons; só lugares conhecidos       | RF-18, RF-25 | a definir (P3) |
| `GET /clima-e-ceu` | 0,02                  | chuva e temperatura por hora, pôr do sol e lua, da MET Norway       | RF-18, RF-26 | a definir (P3) |

Teto padrão por tarefa (cada pedido da pessoa): 0,05 USDC de teste (RF-29).

## 2. Regras obrigatórias

### 2.1 Nada vai para o repositório sem permissão explícita

O agente **não** executa, sem a permissão da Ana **naquele momento**:

- `git commit`, `git push`, `git merge`, `git rebase`, `git tag`
- criação ou exclusão de branch remota, abertura ou merge de PR
- qualquer comando que altere o GitHub (issues, releases, settings, rulesets)

Uma permissão vale só para a ação pedida. Pode sem pedir: comandos de leitura (`git status`, `git log`, `git diff`)
e mudanças nos arquivos locais, que ficam para revisão.

### 2.2 Nunca trabalhar direto na `main`

Toda mudança começa numa branch nova, criada a partir da `main` atualizada, **antes** de alterar qualquer arquivo:

```bash
git checkout main && git pull
git checkout -b <tipo>/<descricao-curta>   # ex.: feat/p5-seller, docs/requisitos
```

O `<tipo>` segue Conventional Commits (`feat`, `fix`, `docs`, `ci`, `refactor`, `test`, `chore`). Uma branch por passo
(seções 6 e 7). A mudança chega na `main` só por PR com *squash merge*. Se estiver na `main` com arquivos alterados, pare e
mova as mudanças para uma branch nova.

### 2.3 Um passo por vez, só quando a Ana pedir

- Trabalhe **só** no passo da seção 6 ou 7 que a Ana indicar. Não adiante o próximo.
- Ao terminar, pare e entregue um resumo: o que foi feito, como foi testado e o que ficou pendente.
- Espere a revisão antes de qualquer outra coisa.

### 2.4 AWS: nada de verdade, o deploy é da Ana

O agente **nunca** executa comandos que falem com uma conta AWS. Isso vale para `aws ...`, `cdk deploy`,
`cdk destroy`, `cdk bootstrap`, `cdk diff` contra a conta, e chamadas reais ao Bedrock, KMS, Cognito, DynamoDB, Lambda
e Secrets Manager. O deploy é feito só pela Ana (passo P11).

Para saber se vai funcionar na AWS sem usar a AWS:

- `cdk synth` com o cdk-nag e testes de asserção do CDK
- mocks do SDK (`aws-sdk-client-mock`) e do Bedrock nos testes
- emuladores locais, como o DynamoDB Local

O agente não lê, não cria e não altera credenciais da AWS (`~/.aws/`, variáveis `AWS_*`).

### 2.5 Segredos

- A chave privada da carteira **só existe no KMS**. Nunca gere, imprima ou salve uma chave privada.
- Chaves de API de terceiros ficam no `.env` local, que está no `.gitignore`, e na AWS no Secrets Manager.
  O repositório só tem o `.env.example`, com valores fictícios.
- O agente não lê o `.env` nem imprime chaves.
- Nada de segredo em log, prompt, mensagem de commit ou PR.

### 2.6 Termos de uso antes de integrar

Antes de integrar qualquer fonte de dados, leia os termos de uso e a licença dela e confirme que o uso pretendido é
permitido: armazenar e por quanto tempo, cobrar por dados derivados (as rotas x402 vendem o que entregam),
atribuição exigida e limites de chamadas. Registre a conclusão, com a fonte, no passo e nos requisitos. Na dúvida,
pergunte à Ana antes de escrever o código.

### 2.7 A IA nunca inventa

Os dados que o produto mostra vêm das fontes definidas nos requisitos, com a fonte e o horário da consulta. Isso vale
para o agente do produto e para os prompts que você escrever para ele. Respostas gravadas e mocks existem só dentro
dos testes automatizados.

### 2.8 O design é a fonte de verdade

As telas seguem o artefato de design (passo P3). Se uma tela precisar ser diferente, o design é ajustado primeiro
(com a Ana) e o código depois. Não implemente telas que não estão no design. Divergências inevitáveis ficam
listadas no passo, para a Ana ajustar o design.

**Exceção nas melhorias (seção 7):** para ir mais rápido, a Ana decidiu (14/12/2026) que as telas das melhorias são
feitas direto no código, seguindo o estilo do design atual (cores, tipografia, componentes e espaçamentos), e o
design é atualizado depois, pela Ana, numa revisão geral. O agente pode mudar o front quando precisar, e tirar o que
não fizer sentido, para tudo funcionar direito. Cada tela nova, mudada ou tirada entra nas pendências, para a Ana
ajustar o artefato.

### 2.9 Requisitos sempre em dia

Mudou um comportamento? Atualize `docs/requisitos.md` na mesma branch. Não crie requisito novo sem a Ana concordar.

### 2.10 Pipeline e qualidade

- Conventional Commits nas mensagens. O título do PR vira a mensagem do commit na `main`.
- O nome de cada job da CI é o `context` exigido em `.github/rulesets/main.json`: renomeou um, mude o outro junto.
- Exceções a ferramentas de qualidade (Semgrep, zizmor, cdk-nag) ficam no código, sempre com o motivo.
- Actions fixadas por SHA, com a tag num comentário, e `permissions` mínimas. Não use `pull_request_target`.
- Detalhes em [`docs/pipeline.md`](docs/pipeline.md).

### 2.11 Privacidade

Commits usam a identidade global do Git (e-mail `noreply` do GitHub). Não exponha o e-mail pessoal da Ana em
commits, arquivos ou serviços externos.

### 2.12 Ambiente local

O Smart App Control do Windows bloqueia os executáveis do pre-commit, o gitleaks e o Semgrep. Não o desative.
Valide localmente com `uvx --from pre-commit-hooks python -m pre_commit_hooks.<hook>` e `uvx zizmor .github/workflows`.
Gitleaks e Semgrep rodam na CI.

### 2.13 Processos locais

Pare só os processos que você iniciou, pelo id da tarefa ou do processo. Servidores locais que precisam de
credenciais da AWS (por exemplo, o agente chamando o Bedrock) quem roda é a Ana.

## 3. O agente

O buyer é um **agente autônomo, não um workflow**.

- Ele recebe o pedido da pessoa e um conjunto de ferramentas (tools). O modelo decide quais chamar, em que ordem,
  quantas vezes e quando parar. **Não existe sequência fixa no código.**
- Sugestão de framework (do projeto anterior): [Strands Agents](https://strandsagents.com/)
  (`@strands-agents/sdk`, TypeScript), com o **Claude Haiku 4.5** no Amazon Bedrock (barato e bom; a Ana já tem
  acesso). Perfil de inferência confirmado no P2: `us.anthropic.claude-haiku-4-5-20251001-v1:0`. Ele fica numa
  configuração (`MODELO_ID`), não espalhado no código.
- Ferramentas gratuitas (catálogo de ofertas e dados livres) e pagas (as rotas x402 do seller).

O que **não** fica a cargo do modelo é garantido em código, dentro das ferramentas:

- o teto de gasto e o saldo disponível (teto menos gastos confirmados e reservas pendentes)
- a validação de rede, ativo, destinatário e valor antes de assinar
- a lista de sellers permitidos
- um limite de chamadas de ferramentas e de turnos por tarefa

### Escopo do agente (guardrails)

O agente só atende o que está no escopo do produto: sugerir rolês, lugares e informações sobre eles. Ele não escreve
código, não responde perguntas gerais nem faz outras tarefas. A proteção tem três camadas:

1. **Prompt de sistema:** define o escopo e manda recusar o resto com uma mensagem padrão, que convida a pessoa a
   voltar ao rolê.
2. **Amazon Bedrock Guardrails**, criado no CDK e ligado ao modelo:
   - tópicos negados (programação, tarefas gerais fora do tema, conselhos médicos, jurídicos e financeiros);
   - filtro de ataque ao prompt (*prompt attack*);
   - filtros de conteúdo.

   É cobrado por texto avaliado.
3. **Código:** o agente só tem as ferramentas do produto, e os limites de chamadas e de turnos valem sempre.

Um pedido fora do escopo termina sem compra e com gasto zero (RF-28). Os testes cobrem pedidos fora do escopo e
tentativas de mudar as instruções pelo chat.

Quando uma regra barra uma ação, a ferramenta devolve "bloqueado" com o motivo, e o agente replaneja com o que tem.
A lista de compras, os bloqueios e o total gasto são montados pelo código, não pelo modelo.

## 4. Stack e arquitetura (base)

| Parte          | Escolha                                                                     |
| -------------- | --------------------------------------------------------------------------- |
| Linguagem      | TypeScript em tudo                                                          |
| Repositório    | monorepo com npm workspaces                                                 |
| Frontend       | React + Vite; no S3 + CloudFront quando houver permissão (veja abaixo)       |
| Backend        | AWS Lambda atrás do API Gateway (HTTP API)                                  |
| Agente         | Strands Agents + Claude Haiku 4.5 no Amazon Bedrock, com Guardrails         |
| Pagamento      | x402 v2 (pacotes oficiais), carteira assinando com AWS KMS via `viem`       |
| Login          | Amazon Cognito, só por convite                                              |
| Dados          | Amazon DynamoDB                                                             |
| Segredos       | AWS Secrets Manager                                                         |
| Infraestrutura | AWS CDK em TypeScript (gera CloudFormation), com cdk-nag                    |
| Testes         | Vitest, cobertura ≥ 80%                                                     |
| Região AWS     | `us-east-1` (Norte da Virgínia), a padrão, para todos os recursos           |

Estrutura de pastas prevista:

```
apps/web/          frontend
services/seller/   API com as rotas pagas e o catálogo
services/buyer/    API do buyer, agente e carteira
packages/shared/   tipos e contratos compartilhados (já existe, com USDC e rede x402)
infra/             CDK
docs/              requisitos e pipeline
```

### Onde fica o site: local, Amplify ou CloudFront

A Ana ainda não tem permissão para o CloudFront. O CDK tem três jeitos de publicar:

```bash
cd infra
npx cdk deploy -c sellerPayTo=0x... -c contatoUserAgent=...                      # padrão: site local
npx cdk deploy -c sellerPayTo=0x... -c contatoUserAgent=... -c amplify=true \
  -c apiUrl=https://<id>.execute-api.us-east-1.amazonaws.com                      # site no Amplify (M15)
npx cdk deploy -c sellerPayTo=0x... -c contatoUserAgent=... -c cloudfront=true   # quando a permissão sair
```

O endereço que recebe os pagamentos (`sellerPayTo`) e o contato do User-Agent (`contatoUserAgent`) só existem no
comando da Ana: pela CLI, o deploy recusa seguir sem eles. O `npm run synth` (agente e CI) usa valores fictícios.

- **Sem CloudFront (padrão):** tudo fica na AWS (API Gateway, Lambdas, DynamoDB, KMS, Cognito e Bedrock), menos o
  site.
  - O frontend roda local (`npm run dev`) e fala com a API na AWS.
  - O CORS da API libera só `http://localhost:5173`.
  - O stack gera nas saídas os valores do `config.json` local.
- **Com `amplify=true` (M15):** o stack cria um app do Amplify Hosting sem Git e sem build na AWS, que cuida da
  própria distribuição (não pede permissão de CloudFront). O site sobe por envio manual, só da Ana:
  `npm run build:aws -w apps/web` e `AMPLIFY_APP_ID=<saída AmplifyAppId> npm run publicar-site -w infra`. O CORS
  libera o domínio do Amplify e o `localhost:5173`. Com o `apiUrl` (a saída `ApiUrl`), o Amplify repassa `/v/*`
  para a API, e o link da votação usa o domínio do site. O `apiUrl` vem do contexto porque a regra do Amplify e o
  CORS da API, tirados um do outro no mesmo deploy, formariam um ciclo que o CloudFormation recusa.
- **Com `cloudfront=true`:** o stack cria também o bucket do site, a distribuição do CloudFront e a cópia do site, e
  o CORS passa a liberar o domínio do CloudFront. Não combina com `amplify=true`.
- **Testes:** o synth, o cdk-nag e os testes de asserção rodam nas três variantes.
- **Geolocalização:** a Geolocation API do navegador funciona nos dois casos, porque `localhost` conta como origem
  segura.

A tarefa do agente é assíncrona: `POST /tarefas` responde `202` com o id, e o frontend consulta
`GET /tarefas/{id}` até terminar. Assim não esbarra no limite de 30 s do API Gateway.

## 5. Integrações

As do produto, com a análise de termos da regra 2.6 (detalhes e links em `docs/requisitos.md`, seção 5). Nenhuma
pede cadastro nem chave.

| Integração                 | Para quê                            | Licença e limites                                                                        |
| -------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------- |
| Overture Maps (places)     | banco de lugares, gerado por script | CDLA Permissive 2.0, Apache 2.0 ou CC0; crédito à fonte de cada lugar                     |
| OpenFreeMap                | mapa de fundo                       | grátis, uso comercial permitido, sem garantia; crédito automático no MapLibre             |
| Google Maps URLs           | "Ver no Maps"                       | sem chave nem cobrança; só links, nada sai do app até a pessoa tocar                       |
| Wikidata                   | Ficha do lugar                      | CC0                                                                                      |
| Wikipedia e Commons        | Guia do lugar e fotos               | CC BY-SA 4.0 no texto; autor e licença de cada foto; User-Agent com contato               |
| MET Norway                 | Clima e céu                         | NLOD 2.0 e CC BY 4.0; User-Agent com contato; até 4 casas na coordenada; `Expires`         |
| BigDataCloud (cliente)     | bairro e cidade fora da cobertura   | só no navegador, só com a posição atual do aparelho; sem crédito; sem usar o nome dela     |

As gerais:

| Integração                                                                    | Para quê                                | Acesso e limites                                       |
| ----------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------ |
| [Facilitador x402.org](https://docs.cdp.coinbase.com/x402/seller/facilitator) | verificar e liquidar pagamentos         | grátis, sem chave, só testnet (Base Sepolia)           |
| [Faucet da Circle](https://faucet.circle.com/)                                | USDC de teste para a carteira do buyer  | grátis; cerca de 10 USDC por endereço a cada 24 h      |
| Amazon Bedrock (Claude)                                                       | modelo do agente                        | cobrado por uso na conta AWS                           |
| Cognito, KMS, DynamoDB, Lambda, API Gateway, S3, CloudFront, Secrets Manager  | infraestrutura                          | conta AWS; o KMS custa cerca de US$ 1/mês por chave    |

## 6. Passo a passo

Cada passo vira uma branch e um PR. O agente só começa um passo quando a Ana pedir (regra 2.3).

### Estado dos passos

Atualize este quadro a cada passo concluído ou mudança de estado, na mesma branch do trabalho.

| Passo | Estado | Onde está | O que falta |
| --- | --- | --- | --- |
| Pipeline (fundação) | feito | PR #1 | — |
| P1 · Fundação TypeScript | feito | PR #4 | — |
| P0 · Produto e requisitos | feito | PR #5 | — |
| P2 · Acessos e conferências | feito | PR #6 | — |
| P3 · Design | feito | artefato no Claude (link no topo) | ajustes das divergências do P10 |
| P4 · Infraestrutura (CDK) | feito | PR #7 | — |
| P5 · Lugares e busca grátis | feito | PR #8 | — |
| P6 · Seller | feito | PR #9 | — |
| P7 · Carteira e orçamento | feito | PR #10 | — |
| P8 · Agente buyer | feito | PR #11 | — |
| P9 · API e login | feito | PR #12 | — |
| P10 · Frontend | feito | PR #13 | — |
| P11 · Deploy | feito | primeiro deploy em 14/12/2026, com a correção do PR #14 | as conferências depois de cada deploy, nas pendências |
| P12 · Evidências | em andamento | README no PR #28 | evidências da AWS (Ana) |

### Pendências registradas

O que foi descoberto num passo e precisa ser feito em outro. Ao concluir um item, tire-o daqui na mesma branch.

| Onde | Pendência | Descoberta em |
| --- | --- | --- |
| Ana, design | Pôr no design o "Montando seu rolê" do M17: "Entendi: …", e cada passo do agente numa linha (✓ verde quando feito, ✕ laranja em cinza quando uma compra foi barrada, o girando com o brilho no que está rodando) e "Montando a resposta" quando nenhum passo está rodando. | M17 |
| Ana, design | Ajustar o design ao M14: nas Opções avançadas, o bloco "Sua cota de hoje" com a barra (amarelo para laranja), "restam 0,18" ou "acabou por hoje" e a explicação ("As compras saem da carteira do app, e cada pessoa tem uma cota por dia, que volta à meia-noite."); para quem não é admin, o teto sem as opções, com "Quem define o teto é quem administra o app.", sem o "Salvar" e com "Voltar" no lugar de "Cancelar"; o cadeado com "O teto e a cota só mudam fora do chat." | M14 |
| P11 | O convite do M16 já chegou no estilo novo. Falta conferir o e-mail do código: no login do site, "Esqueci a senha" com uma conta convidada. | M16 |
| Ana, design | Pôr no design os dois e-mails do M16, feitos direto no código (`infra/lib/emails.ts`): o convite ("Bora achar seu rolê? 🎉", o e-mail e a senha temporária num quadro laranja-claro, "Entrar no app" e a regra da senha nova) e o código ("Seu código chegou", o código num quadro amarelo-claro e "Voltar ao app"), com a marca em texto, a faixa laranja para amarelo e o rodapé. | M16 |
| P11 | O site do M15 está no ar (`https://main.d32kty6qw338rq.amplifyapp.com`). A cada mudança no front: `npm run build:aws -w apps/web` e `AMPLIFY_APP_ID=d32kty6qw338rq npm run publicar-site -w infra`. Falta conferir: criar uma votação (o link vem no domínio do site), abrir em outro aparelho, votar, trocar o voto e ver a animação do `?votou=1`; se o voto ou o cookie não passarem pelo repasse, fazer o deploy sem o `apiUrl` (o link volta para o domínio da API). Conferir no Billing, depois de alguns dias, o custo do Amplify. | M15 |
| P11 | Depois do deploy do M14: entrar no grupo `admin` (`aws cognito-idp admin-add-user-to-group --user-pool-id <UserPoolId> --username <seu e-mail> --group-name admin`), sair e entrar de novo no site (o token novo traz o grupo) e conferir que o teto muda pela tela; com uma conta convidada fora do grupo, ver a cota e o teto sem poder mudar. Conferir a cota com `TABELA_ORCAMENTO=<TabelaOrcamento> npm run cota -w services/buyer`. | M14 |
| Ana, design | Ajustar o design ao M13: a página de entrada (sem sessão), com o selo "Em Campo Grande (MS)", o título "Do “não sei o que fazer” ao rolê decidido.", o botão "Entrar e achar meu rolê" com "Acesso só por convite.", o exemplo ilustrativo de conversa (a primeira dobra ocupa a tela inteira e a largura acompanha a tela, com margens proporcionais), "Como funciona" com os três passos e o rodapé branco com a marca, a frase do app, "O app" (Como funciona, Entrar, Acesso só por convite) e "Dados" (Overture Maps, OpenFreeMap e OpenStreetMap, MET Norway, Wikidata e Wikipedia); o login refeito: no computador, um painel claro à esquerda, no degradê de laranja suave para amarelo claro, com as ilustrações das categorias, do dado e da urna flutuando e a frase "Bora pro <rolê>?" com a palavra que troca (bar, parque, cinema, pôr do sol, museu, rolê de graça), e o cartão à direita com "Entrar" e "Que bom te ver por aqui.", o olho para mostrar a senha, a seta e os pontinhos de carregando nos botões e o link "Conhecer o Qual é o rolê?" embaixo; no celular, o painel fica em cima, menor. A urna da cédula virou uma ilustração no estilo das categorias e do dado (caixa laranja com degradê, tampa clara e uma cédula com ✓ pairando sobre a fenda, que cai na urna quando a votação abre), também no exemplo da página de entrada. A cédula da votação aberta ("Votação aberta!", "Mande o link para o grupo. Vale até amanhã, 20h05.", o link com "Copiar", sem outro botão). "Meus lugares" em linhas: a marca da aba (estrela ou ✓), o nome, o tipo e o endereço numa linha, "Já fui" ou "Ir de novo" (no celular, só o ícone) e o Maps e o Remover só com ícone; a contagem das abas num selo. | M13 |
| P11 | Depois do deploy do M13: pôr uma resposta em votação, recarregar a página (o link continua na cédula) e tocar em "Pôr em votação" na mesma resposta em outro aparelho (vem o mesmo link). Sair da conta (volta à página de entrada). | M13 |
| Ana, design | Levar o visual novo do "Chat inicial · computador" às outras telas do artefato. O código estendeu o estilo por conta própria: as cores e as fontes em tudo; o cabeçalho branco com a marca nova e a pílula de localização (pino, duas linhas e "Mudar"); a barra lateral branca, com a conversa aberta em laranja claro; o botão principal em laranja com texto escuro (Entrar, Bora, enviar); as opções escolhidas em tinta escura; o número e a gota do lugar selecionado em laranja; o login com o brilho do início; e as animações (falas e cartões que sobem, diálogos que entram, gaveta que desliza, "Montando seu rolê" com brilho no passo atual). No celular, a tela inicial é a mesma do computador, em coluna. Saíram os atalhos "Lugares perto de mim", "Rolê de graça", "Ver o pôr do sol" e "Tá chovendo, e agora?": viraram exemplos no campo do pedido. Depois da revisão da Ana: o Clima e céu ganhou uma frase só sobre a chuva ("Chuva prevista entre 16h e 18h" ou "Sem chuva prevista"), ícones em cada hora (sol, nuvem, chuva, trovoada, neblina, pelo símbolo da MET Norway), sem os milímetros na tela (ficam para leitores de tela); na segunda revisão, saíram do cartão o pôr do sol e a lua, e as horas ficam fechadas em "Ver hora a hora"; as fontes e os créditos numa linha só, menor; as compras num resumo fechado com uma moeda ("Informações compradas 0,03 de 0,05"), que abre a lista com o BaseScan; e o cartão salvo sem os botões "Quero ir" e "Já fui", que ficam só em Meus lugares. Na segunda revisão (menos informação): a distância só como "a 650 m" (o "em linha reta" vai para a dica); "Confirme o horário" e a fonte de cada lugar saem do cartão e ficam uma vez, numa linha no fim da resposta; "Pôr em votação" e as compras lado a lado, e a explicação da votação vai para a dica do botão; as opções da pergunta todas iguais (sem a primeira em laranja) e sem "Ou escreva do seu jeito aí embaixo."; sai o azul: a fala da pessoa em laranja claro com texto escuro, a chuva (pergunta, selo "Coberto" com guarda-chuva e previsão) em lilás, e os avisos em branco com o ícone laranja; a barra lateral do computador vai até o fim da tela. Para cada bloco ter cara própria: a pergunta vem com um ícone de fala (ou de chuva) e as opções têm o formato e a cor da fala da pessoa ("toque para responder"); o "Pôr em votação" virou uma cédula picotada em laranja, com a urna, "Não sabe qual escolher?", "O grupo vota pelo link, sem conta. Vale 24 horas." e o botão laranja; as compras seguem como a pílula discreta com a moeda. A página pública da votação (`GET /v/{id}`) virou a "urna do rolê": as opções são cédulas com um botão redondo "Votar" e a linha picotada, uma urna com a cédula pairando no topo, o relógio do tempo restante numa pílula, e, logo depois do voto (`?votou=1`), "Voto na urna!" com a cédula caindo e confete; a escolhida ganha o carimbo "Seu voto", as barras crescem e a opção com mais votos ganha "Na frente" (ou "Empate") com uma coroa; as páginas de aviso mostram a urna fechada. Tudo em CSS, sem JavaScript, com a mesma CSP. | M12 |
| Ana, design | Ajustar o design ao M10 (o cartão não tem os botões "Quero ir" e "Já fui": saíram no M12, para o cartão ficar mais limpo); em "Meus lugares", as abas "Quero ir (n)" e "Já fui (n)", o botão "Já fui" ou "Quero ir de novo" em cada lugar e os textos de aba vazia ("Nada em Quero ir. …" e "Nada em Já fui. …"); a linha "Considerei" com "1 da sua lista Quero ir". | M10 |
| P11 | Depois do deploy do M10: salvar um lugar (fica em Quero ir), marcar outro como Já fui e conferir as abas em outro aparelho; pedir um rolê que combine com o Quero ir (ele vem primeiro, com "você salvou para ir" e a linha "Considerei" contando); pedir algo em que entre um Já fui (vem com o aviso, e não sozinho); e um "Me surpreenda" que não sorteie um Já fui. | M10 |
| Ana, design | Ajustar o design ao M9: o botão "Pôr em votação" (ícone de urna) abaixo dos cartões, com a linha "Manda as opções para o grupo votar, sem precisar de conta. O link vale 24 horas."; depois de criar, "Link copiado." ou "Link da votação:" com o link e o botão "Compartilhar de novo". A página pública da votação (`GET /v/{id}`): "Bora decidir o rolê?", os cartões com "Votar" e "Ver no Maps", o placar com barras depois do voto ("Seu voto", "Mudar para esta"), o rodapé com a votação anônima e os créditos, e as páginas "Esta votação já terminou" e "Votação não encontrada". | M9 |
| P11 | Depois do deploy do M9: pôr uma resposta em votação no celular (abre o compartilhamento) e no computador (copia o link); abrir o link em outro celular, sem conta, votar e trocar o voto; ver o placar no aparelho de quem criou; tentar criar a votação sem login (`401`). | M9 |
| Ana, design | Ajustar o design ao M8: no computador, uma barra à esquerda (280 px) com "Nova conversa" e a lista agrupada em Hoje, Ontem, Últimos 7 dias e Mais antigas; a conversa aberta fica destacada em branco; cada linha tem uma lixeira, e apagar pede confirmação na própria linha ("Apagar “…”?" com Apagar e Cancelar). No celular, um botão de balão à esquerda da marca abre a mesma lista numa gaveta ("Conversas") que entra pela esquerda. Texto da lista vazia: "Suas conversas aparecem aqui, em qualquer aparelho em que você entrar." Avisos: "Abrindo a conversa…" e "Esta conversa não existe mais." | M8 |
| P11 | Depois do deploy do M8: começar duas conversas, recarregar a página (volta para a aberta), abrir a primeira em outro aparelho com a mesma conta e continuar nela (o agente lembra o que foi dito e não compra de novo o Clima da última hora); apagar uma; com outra conta convidada, a lista vem vazia. | M8 |
| Ana, design | Ajustar o design ao M7: quando a resposta tem lugares, a pergunta do agente (para afinar a busca) fica abaixo dos cartões, e não acima. | M7 |
| P11 | Depois do deploy do M7, repetir "quero passear num lugar tranquilo" e um pedido ao ar livre com chuva: lugares já na primeira resposta, nenhuma pergunta sobre companhia ou grupo, uma pergunta só no caso da chuva e a linha "Considerei" batendo com a distância dos lugares. | M7 |
| Ana, design | Ajustar o design ao M6: botão de estrela "Meus lugares" no cabeçalho, ao lado das Opções avançadas; "Salvar" (estrela) ao lado do "Ver no Maps" no cartão, que vira "Salvo" em amarelo e tira da lista com outro toque; a tela "Meus lugares" (diálogo como o das Opções) com nome, tipo, endereço, "Ver no Maps" e "Remover", e o texto de lista vazia. No celular, quando aparece o "Lista / Mapa", o nome do app sai do cabeçalho e fica só a marca, para os botões caberem. Sem a foto do M5, que foi adiado. | M6 |
| P11 | Depois do deploy do M6: salvar dois lugares, abrir Meus lugares em outro aparelho (ou navegador) com a mesma conta e ver os dois; remover um; com outra conta convidada, a lista vem vazia. | M6 |
| Ana, design | Ajustar o design ao M4: o cartão ganha o endereço (abaixo do tipo e da distância) e o botão "Ver no Maps"; a gota selecionada no mapa ganha um balão com o nome, o endereço e o mesmo link. Sem "Como chegar", por decisão da Ana. No celular, tocar na gota mostra o balão e continua no mapa (antes, voltava para a lista). | M4 |
| Ana, design | Ajustar o design ao M3: sai a tela "Ainda não chegamos aí" (`ForaRegiao`), que bloqueava o app fora de Campo Grande; no lugar, um aviso que não bloqueia no topo do chat ("O app ainda não cobre São Paulo. Por enquanto, só Campo Grande (MS). Toque em Mudar para escolher um ponto lá."). A pílula ganha textos novos: "Você está perto de **Praça das Araras**" (Campo Grande), "Você está em **Bela Vista, São Paulo**" (fora) e "Saindo de perto de **UFMS**" (local escolhido à mão). O "De onde você sai?" ganha o campo "Digite um lugar conhecido" com a lista de resultados, acima do ponto marcado. | M3 |
| Ana, design | Ajustar o design ao M1.1: sai o contador "Pergunta N de 2" (fica a pergunta com as opções e, se for sobre chuva, o ícone), e um dado reaproveitado de um pedido anterior aparece numa linha ("Usei a previsão da resposta anterior, consultada às 10h05"), sem o bloco de compras; o texto do agente pode ter nomes de lugar em negrito. | M1.1 |
| P11 | Depois do deploy do M1.1, conferir no log da Lambda do agente o evento `uso_do_modelo`: `lidosDoCache` acima de zero nos pedidos com várias chamadas e o número de chamadas por pedido. Registrar os números reais no M1.1. | M1.1 |
| Ana, design | Ajustar o design ao que o código não tem como mostrar: endereço na localização e no ponto marcado (não há serviço de endereço; a tela diz "sua localização atual", "ponto marcado no mapa" ou o nome dito no chat), bairro nas opções de lugar com o mesmo nome e botão "Tentar o clima de novo". | P10 |
| Ana, design | Ajustar o design ao Cognito: "Esqueci a senha" manda um código, não um link (a tela ganhou o passo "Crie a nova senha"), e a senha pede 12 caracteres com maiúscula, minúscula, número e símbolo, não 8. | P10 |
| Ana, design | Conferir o que o P10 pôs ou mudou: link "Sair da conta" nas Opções avançadas (o design não tem saída), chuva por hora em milímetros (a MET Norway não dá a chance em %), a linha "Considerei: a pé · agora" (RF-03), o selo "Coberto" pelo tipo do lugar quando o Clima comprado prevê chuva e o texto da recusa, que vem do agente (`MENSAGEM_FORA_DO_ESCOPO`) e não é o do design. | P10 |
| P11 | O fluxo completo local (`SENHA_LOCAL=... npm run local -w services/buyer`, `npm run local -w services/seller` e `npm run dev -w apps/web`) chama o Bedrock: só a Ana roda. O agente não testou o `POST /tarefas` local; as telas de resultado foram conferidas com respostas gravadas nos testes. | P10 |
| P11 | Depois do deploy, testar o site local contra a AWS (saída `ConfigLocal` no `apps/web/public/config.json`, sem commitar): convite, primeiro acesso, esqueci a senha, geolocalização, uma compra e o teto. Voltar o `config.json` para o modo local antes de commitar. | P10 |
| Ana, GitHub | Pôr o check `infra` como obrigatório no ruleset depois de ele rodar num PR. | P4 |
| Repositório | O `.github/rulesets/main.json` não lista `quality` nem `infra`, que já são (ou serão) obrigatórios no GitHub: atualizar o arquivo para bater com o ruleset. | P4 |
| Dependências | Subir o `aws-cdk-lib` para 2.279.0 ou mais nova quando passar do `min-release-age` (a partir de 18/12/2026). Corrige 2 alertas baixos do `minimatch`, que só roda no synth. | P4 |
| P12 | Evidência do teste de acesso: `curl` no `POST /tarefas` sem token (`401`) e conferir no DynamoDB que nenhuma tarefa nem compra foi criada; depois o mesmo pedido com o token de uma conta convidada. | P9 |
| P11 | O agente só rodou com um modelo roteirizado. Depois do deploy, repetir os cenários do desafio com o Haiku de verdade e ajustar o prompt (`services/buyer/src/agente/prompt.ts`) se ele comprar demais, de menos ou escolher mal entre a Ficha e o Guia. | P8 |
| Infra | As três Lambdas do buyer usam o mesmo pacote (1,6 MB), então a de pagamento também carrega o código do agente. Separar os pontos de entrada deixa a de pagamento menor e com menos código. | P8 |
| P11 | Depois do deploy: `CHAVE_CARTEIRA_ID=<saída ChaveCarteiraId> npm run endereco -w services/buyer` mostra o endereço da carteira, que recebe o USDC de teste do faucet da Circle. O teto padrão (0,05) muda com `TABELA_ORCAMENTO=<saída TabelaOrcamento> npm run teto -w services/buyer -- 0.10`. | P7 |
| P12 | Se o seller não responder depois do pagamento, a reserva fica pendente e continua contando no saldo. Conferir no BaseScan e, se a transação não existir, liberar à mão; documentar isso no README. | P7 |
| P5 | O arquivo da cidade tem o mesmo lugar grande repetido com posições diferentes (por exemplo, 5 vezes o Parque das Nações Indígenas, até 6 km entre elas). Juntar as repetições no `gerar-cidade` ou na busca, para a lista não mostrar o mesmo parque várias vezes. | P6 |
| P11 | O seller na AWS precisa de `-c contatoUserAgent=...` com um contato real: ele recusa subir com o placeholder do synth, e também com o endereço zero em `sellerPayTo`. | P6 |
| P11 | A Ana precisa de um endereço de carteira para receber os pagamentos do seller (`-c sellerPayTo=0x...`) e passa o contato no deploy (`-c contatoUserAgent=...`). Sem CloudFront, copiar a saída `ConfigLocal` para o `config.json` do site local. | P4 |
| P11 | Depois do deploy, conferir o Guardrail com frases reais em português: pedidos fora do escopo barrados e rolês normais (comida, bar, balada, esporte) liberados. Se barrar demais, ajustar os filtros e publicar outra versão. | P4 |
| P12 | Incluir na viabilidade econômica o custo do Guardrail no nível Standard (cobrado por texto avaliado) e do perfil entre regiões. | P4 |

### P1 · Fundação TypeScript

- **Estado:** monorepo com npm workspaces, ESLint (`strictTypeChecked`), Prettier, `tsc` estrito, Vitest com
  cobertura ≥ 80% e `npm run check` igual à CI. `.npmrc` com versões exatas, sem scripts de instalação e
  `min-release-age=7`. `packages/shared` com os utilitários de USDC e a rede x402. O `quality` já é obrigatório no
  ruleset do GitHub.

### P0 · Produto e requisitos

- **Quem faz:** Ana, com o agente ajudando.
- **Objetivo:** escolher a trilha e o produto, e escrever `docs/requisitos.md` (funcionais e não funcionais).
- **Pronto quando:** a Ana aprova os requisitos, a seção 1 tem a tabela das rotas pagas e a seção 5 lista as
  integrações previstas.

### P2 · Acessos e conferências

- **Quem faz:** Ana. O agente entrega o checklist e responde dúvidas.
- **Objetivo:** confirmar acessos e fechar as dúvidas de termos antes de escrever as integrações (regra 2.6).
  Nenhuma fonte do produto pede chave.
- **Resultado (13/12/2026):**
  - Bedrock em `us-east-1`: acesso ao Claude Haiku 4.5 confirmado, perfil
    `us.anthropic.claude-haiku-4-5-20251001-v1:0`
  - Bedrock Guardrails: permissão confirmada
  - permissões para o deploy (CloudFormation, IAM, S3, Lambda, API Gateway, DynamoDB, KMS, Cognito, Bedrock):
    confirmadas
  - CloudFront: ainda sem permissão; o deploy é sem CloudFront (seção 4)
  - User-Agent: `QualEORole/1.0 (<contato>)`; o contato fica no `.env` local (`CONTATO_USER_AGENT`) e na
    configuração do deploy, nunca no Git
  - Wikidata: busca pelo nome (`wbsearchentities`) e dados por `wbgetentities`, conferindo a coordenada; sem
    SPARQL, porque a versão atual piora em 2027 e a nova não tem busca por proximidade
  - Commons: fotos marcadas com "Personality rights warning" nunca são usadas
  - Overture: leitura pública, sem credencial; a versão (release) é fixada no P5, pelo catálogo público
  - primeira cidade coberta: Campo Grande (MS)
  - nome do app e do repositório: Qual é o rolê? (`anabcodes/qual-e-o-role`)
- **Pronto quando:** cada item tem resposta e a conclusão está registrada nos requisitos.

### P3 · Design

- **Quem faz:** Ana, com o Claude no chat de design. O código não muda neste passo.
- **Objetivo:** um artefato de design alinhado aos requisitos, que vira a fonte de verdade (regra 2.8).
- **Telas e estados que o design precisa ter:** login; chat inicial com "O que você quer fazer?", categorias e
  atalhos; pergunta do agente com opções clicáveis; cartões de lugar (grátis e com Ficha, Guia ou Clima) com o mapa;
  "Mudar localização" e o pedido de localização pelo chat; resposta com compras, bloqueios e total gasto; Opções
  avançadas (teto); créditos das fontes; recusa de pedido fora do escopo.
- **Pronto quando:** a Ana aprova o design e o link entra no topo deste arquivo.

### P4 · Infraestrutura em código (sem deploy)

- **Quem faz:** agente.
- **Objetivo:** descrever toda a AWS em CDK e provar, sem a AWS, que ela está correta e segura.
- **O que será feito:** um stack em `us-east-1` com:
  - Auth: Cognito sem auto-cadastro
  - Dados: DynamoDB para tarefas e gastos, e uma tabela de cache com TTL para as respostas da MET Norway e da
    Wikimedia; bucket S3 privado com os arquivos de cidade
  - Carteira: chave KMS `ECC_SECG_P256K1` com `kms:Sign` só para a role de pagamento
  - Funções e Api: Lambdas atrás do API Gateway, CORS só para a origem do site (local ou CloudFront)
  - Agente: Guardrail do Bedrock e permissão de invocar só o modelo e o Guardrail configurados
  - Web: só com `-c cloudfront=true` (seção 4)
  - cdk-nag no synth e testes de asserção nas duas variantes; job `infra` de volta na CI
- **Regras do passo:** só o synth e testes. Proibido `deploy`, `bootstrap` e `diff` contra a conta. Use um
  `npm run synth` que roda o app direto (sem a CLI do CDK) e nunca procura credenciais.
- **Pronto quando:** `cdk synth` sem achados do cdk-nag e testes verdes.

### P5 · Lugares e busca grátis

- **Quem faz:** agente.
- **Objetivo:** o banco de lugares e as ferramentas grátis do agente (RF-09 a RF-17).
- **O que será feito:**
  - script `gerar-cidade`: lê o tema *places* do Overture (bucket público, sem credencial) e gera um JSON
    comprimido por cidade, só com os tipos de lugar usados e a fonte de cada lugar
  - tabela versionada que traduz as categorias do Overture para os tipos do app e guarda as regras por tipo
    (período típico, companhia, tamanho do grupo, se é ao ar livre)
  - funções grátis: buscar lugares no raio, localizar pelo nome ("perto do Ibirapuera"), Me surpreenda (tipo raro)
- **Regras do passo:** o script lê só dados públicos e não fala com a conta AWS da Ana (regra 2.4); se a Ana
  preferir, ela roda. Os testes usam um arquivo pequeno de cidade, recortado de dados reais.
- **Pronto quando:** testes verdes e a busca respondendo localmente para a primeira cidade.

### P6 · Seller

- **Quem faz:** agente.
- **Objetivo:** a API que vende os três dados com x402 v2 e publica o catálogo gratuito.
- **Regras do passo:** só fontes com termos conferidos (regra 2.6); créditos em cada resposta; User-Agent com o
  contato da configuração; cache na tabela do P4 respeitando o `Expires` da MET Norway; coordenada com até 4 casas.
  Testes automatizados usam respostas reais gravadas (um script `gravar` que não salva o contato do User-Agent).
- **Como testar sem a AWS:** a API roda localmente; `curl` numa rota paga recebe o HTTP 402 com a oferta.
- **Pronto quando:** testes verdes e as rotas respondendo localmente com dados reais.

### P7 · Carteira e orçamento

- **Quem faz:** agente.
- **Objetivo:** o buyer paga com segurança e nunca passa do teto.
- **O que será feito:**
  - conta `viem` que assina com o KMS (endereço pela chave pública; assinatura EIP-712 com `s` baixo e `v`
    recuperado)
  - validação de rede, ativo, destinatário e valor antes de assinar
  - registro de gastos com reserva, confirmação e liberação, por escrita condicional no DynamoDB
  - teto por tarefa (cada pedido) definido só no backend, com padrão 0,05 e zero desligando as compras
  - comando de linha de comando para configurar o teto (só a Ana roda, porque fala com a AWS)
  - a Lambda de pagamento aceita só `{ tarefaId, url }`: o agente não consegue mandar um teto
- **Regras do passo:** KMS e DynamoDB só com mocks ou o DynamoDB Local. Nos testes, o KMS pode ser simulado com
  uma chave descartável gerada na memória a cada execução, nunca salva nem impressa.
- **Pronto quando:** testes cobrem uma compra autorizada e uma bloqueada pelo teto, com cobertura ≥ 80%.

### P8 · Agente buyer

- **Quem faz:** agente.
- **Objetivo:** o agente autônomo da seção 3.
- **Ferramentas:** as grátis do P5, o catálogo do seller, as três pagas (via Lambda de pagamento) e `perguntar`
  (pergunta com opções clicáveis, RF-05), que o frontend desenha como botões. A confirmação de chuva e a escolha
  entre lugares com o mesmo nome também usam `perguntar`.
- **Regras do passo:** Bedrock sempre mockado nos testes (um modelo roteirizado). Os prompts não podem pedir ao
  modelo que invente dados. O escopo segue a seção 3 (prompt, Guardrail e ferramentas), com testes de pedidos fora do
  escopo. O agente nunca assina: as ferramentas pagas chamam a Lambda de pagamento.
- **Pronto quando:** os testes passam nos cenários do desafio (compra útil, teto insuficiente e dados gratuitos
  suficientes), na recomendação com pouca informação (RF-03) e na recusa fora do escopo.

### P9 · API do buyer e login

- **Quem faz:** agente.
- **Objetivo:** só pessoas convidadas acionam o agente.
- **O que será feito:** as rotas que iniciam tarefas, leem o resultado e configuram o teto, validando o token de
  acesso do Cognito com a `aws-jwt-verify` (assinatura, emissor, validade, `token_use` e cliente). A posição da
  pessoa vai junto com cada pedido e não é gravada com precisão (RNF-06). O seller continua sem login.
- **Regras do passo:** Cognito simulado nos testes (par de chaves gerado na memória).
- **Pronto quando:** sem token, a API responde `401` e os testes confirmam que nenhuma tarefa nem compra foi criada.

### P10 · Frontend

- **Quem faz:** agente.
- **Objetivo:** as telas do design, com o fluxo inteiro funcionando localmente.
- **Regras do passo:** fiel ao design (regra 2.8), créditos visíveis. Login com o Amplify v6 (SRP). Mapa com o
  MapLibre e o OpenFreeMap. Geolocation API ao abrir e, se negada, o pedido de localização pelo chat. Um
  `config.json` lido ao abrir o site (local em `public/`; na AWS, gerado pelo CDK com as saídas do stack).
- **Como testar sem a AWS:** o frontend roda localmente contra os servidores locais do seller e do buyer, com um
  login local que existe só no servidor local.
- **Sem CloudFront:** o mesmo frontend local também aponta para a API na AWS, com `npm run dev:aws` (que lê o `config.aws.json`)
  (seção 4).
- **Pronto quando:** o fluxo principal funciona localmente e bate com o design.

### P11 · Deploy

- **Quem faz:** **só a Ana.** O agente nunca executa nada deste passo.
- **Objetivo:** colocar a aplicação no ar na AWS e fazer a primeira compra real na Base Sepolia.
- **O que o agente prepara:** um roteiro com os comandos e a ordem (`cdk bootstrap` e `cdk deploy` em `us-east-1`,
  primeiro sem CloudFront e depois com `-c cloudfront=true`, contato do User-Agent na configuração, arquivo da
  cidade no S3, convites no Cognito, endereço da carteira, faucet e primeira compra).
- **Regras do passo:** deploy manual, nunca por CI/CD. O agente só lê as saídas que a Ana colar no chat.
- **Pronto quando:** a aplicação está no ar e a primeira compra aparece confirmada no BaseScan.

### P12 · Evidências e README

- **Quem faz:** agente e Ana.
- **Objetivo:** documentar o projeto para alguém reproduzir tudo a partir de um clone limpo.
- **O que entra no README:**
  - ambiente e AWS: configurar e testar a partir de um clone limpo, o PR com a pipeline e os passos do deploy manual
  - integração x402: as ofertas HTTP 402 das três rotas e uma compra confirmada na Base Sepolia, com o dado entregue
  - teste de acesso: `401` sem token, sem tarefa nem compra criada, e o mesmo pedido com uma conta convidada
  - carteira e orçamento: custódia, permissões de assinatura, uma compra autorizada e uma bloqueada, e o teto
    configurado fora do chat
  - os cenários com pedido, teto e resultado, reproduzíveis na AWS
  - viabilidade econômica de um endpoint na Base Mainnet: dois volumes mensais, receita, custos do seller (liquidação,
    AWS e dados) e do buyer (Haiku 4.5, Guardrails e KMS) separados, resultado e preço de equilíbrio, com fontes,
    região e hipóteses
- **Pronto quando:** a Ana revisou o README completo.

## 7. Melhorias

Passos combinados com a Ana depois do primeiro deploy (P11), a partir dos testes no app publicado. Eles seguem
**todas as regras da seção 2**, como os passos da seção 6. Em especial:

- commit, push e PR só com a permissão da Ana naquele momento (2.1);
- uma branch nova por passo, criada a partir da `main` atualizada (2.2);
- um passo por vez, só quando a Ana pedir; ao terminar, resumo e espera da revisão (2.3);
- nenhum comando que fale com a AWS: o deploy de cada melhoria é **só da Ana** (2.4);
- termos de uso lidos antes de integrar qualquer fonte nova (2.6);
- as telas feitas direto no código, no estilo do design atual, e o design atualizado depois pela Ana (exceção da
  2.8); cada tela nova ou mudada entra nas pendências;
- requisitos atualizados na mesma branch; os requisitos novos abaixo já têm o acordo da Ana (2.9).

O `apps/web/public/config.json` fica sempre no modo local (os testes e o fluxo local dependem dele). Os valores da
AWS ficam no `apps/web/public/config.aws.json`, que entra no repositório por decisão da Ana (15/12/2026), para quem
avalia rodar o site sem criar arquivo: `npm run dev:aws -w apps/web`. Não são segredos (a URL da API e os ids
públicos do Cognito). Depois de um deploy que mude esses valores, atualizar o arquivo com a saída `ConfigLocal`.

### Estado das melhorias

| Passo | Estado | Onde está | O que falta |
| --- | --- | --- | --- |
| M1 · Ajustes do prompt de compras | feito | PR #16, no ar | — |
| M1.1 · Memória das compras na conversa | feito | PR #17, no ar | — |
| M2 · Design das melhorias | depois do código | — | a Ana atualiza o artefato com as telas de M3 a M8 |
| M3 · Localização automática, busca e local lembrado | feito | PR #18, no ar | — |
| M4 · Endereço e Google Maps no cartão | feito | PR #19, no ar | — |
| M5 · Foto real grátis no cartão | adiado | — | a Ana decidiu (14/12/2026) deixar para depois |
| M6 · Meus lugares | feito | PR #20, no ar | — |
| M7 · Recomendar antes de perguntar | feito | PR #21, no ar | — |
| M8 · Minhas conversas | feito | PR #22, no ar | — |
| M9 · Votação do rolê | feito | PR #23, no ar | — |
| M10 · Quero ir e Já fui | feito | PR #24, no ar | — |
| M11 · Respostas sem invenção e dados da cidade | planejado | — | começar quando a Ana pedir |
| M12 · Visual novo | feito | PR #25, no ar | — |
| M13 · Página de entrada, link da votação e Meus lugares | feito, no ar (deploy de 15/12/2026) | PR #26 | — |
| M14 · Cota por pessoa e teto do admin | feito, no ar (deploy de 15/12/2026) | PR #27 | entrar no grupo `admin` (pendências) |
| M15 · Site no Amplify | feito, no ar (deploy de 15/12/2026) | PR #29 | o teste da votação pelo link do site (pendências) |
| M16 · E-mails do login | feito, no ar (deploy de 15/12/2026) | PR #31 | conferir o e-mail do código (pendências) |
| M17 · Passos ao vivo | feito, no ar (deploy de 15/12/2026) | PR #33 | — |

### M1 · Ajustes do prompt de compras

- **Quem faz:** agente.
- **Objetivo:** o agente compra quando a informação ajuda, escolhe melhor entre a Ficha e o Guia e não pede
  permissão para comprar. Nos testes do P11 ele não comprou o Clima num pedido "ar livre", foi direto no Guia de um
  lugar sem artigo (o Cinépolis) e perguntou "quer que eu compre?".
- **O que será feito** em `services/buyer/src/agente/prompt.ts`, na seção "Quando comprar":
  - pedido ao ar livre (parque, praça, trilha, mirante, pôr do sol): comprar o Clima uma vez, já na primeira resposta;
  - pedido de detalhes ou fotos de um lugar específico: comprar sem perguntar, o Guia para lugar conhecido (parque,
    museu, mirante, centro cultural) e a Ficha para o resto;
  - Guia sem artigo na Wikipedia: tentar a Ficha uma vez (continua valendo: se a Ficha disser que não há artigo, não
    comprar o Guia);
  - nunca perguntar "quer que eu compre?": a decisão é do agente, dentro do teto, e quem barra é o código.
- **Regras do passo:** os testes do prompt em `services/buyer/test/agente/` cobrem as regras novas; o Bedrock segue
  mockado. Deploy: só a Ana.
- **Pronto quando:** testes verdes e, depois do deploy da Ana, a conversa de teste mostra o Clima no "ar livre", a
  Ficha depois de um Guia sem artigo e nenhum "quer que eu compre?".

### M1.1 · Memória das compras na conversa

- **Quem faz:** agente.
- **Objetivo:** a conversa parece uma conversa: o agente lembra o que já comprou nela e não paga de novo pelo mesmo
  dado, e a tela não repete o que já mostrou. Nos testes do M1, depois de "ar livre" e "agora mesmo", o agente
  comprou o Clima duas vezes e a tela mostrou a previsão de novo, porque o histórico vai ao agente só como texto.
- **O que será feito:**
  - **antes de tudo, uma revisão de desempenho do agente:** quantos tokens cada pedido gasta (prompt de sistema,
    descrições das ferramentas, histórico, resultados das ferramentas e resposta), quantas chamadas ao modelo ele
    faz e o que dá para cortar sem piorar as respostas (por exemplo, resultados menores, histórico mais curto e
    cache do prompt no Bedrock). A conclusão, com os números antes e depois, fica registrada no passo;
  - o site manda, junto com a mensagem, os ids dos pedidos anteriores da conversa;
  - o backend lê esses pedidos no DynamoDB, só os da própria pessoa (conferindo o login), e entrega ao agente os
    dados já comprados. Os dados continuam vindo da fonte, nunca do navegador;
  - regra no prompt: Clima comprado nesta conversa há menos de 1 hora, ou a Ficha e o Guia de um lugar já
    comprados, são usados de novo sem nova compra;
  - na tela, a previsão aparece só na resposta que comprou; nas seguintes, no máximo uma linha ("Usei a previsão da
    resposta anterior, consultada às 10h05"). "Informações compradas neste pedido" aparece só quando houve compra
    ou bloqueio naquela mensagem;
  - sai o contador "Pergunta N de 2"; fica só a pergunta com as opções.
- **O que não muda:** o teto continua por mensagem (cada pedido tem o próprio teto, RF-29).
- **Regras do passo:** o Bedrock e o DynamoDB seguem simulados nos testes. Tirar o "Pergunta N de 2" é divergência
  do design: anotar nas pendências para a Ana ajustar o artefato (2.8). Deploy: só a Ana.
- **Pronto quando:** a revisão de desempenho está registrada, com os cortes aplicados; testes cobrem a reutilização do Clima, a recusa de pedidos anteriores de outra pessoa e a tela
  sem repetir; depois do deploy da Ana, "ar livre" seguido de "agora mesmo" compra o Clima uma vez só.
- **Revisão de desempenho (resultado):** medida com o modelo roteirizado, no pedido "pôr do sol" com Guia, Clima e
  Ficha (7 chamadas ao modelo). Os tokens são estimados pelo tamanho do texto (cerca de 3,3 caracteres por token).
  - **Onde vai o gasto:** cada chamada reenvia tudo. As definições das ferramentas (~1.700 tokens) e o prompt de
    sistema (~1.200) se repetem nas 7 chamadas e são mais da metade da entrada. Depois vêm os resultados das
    compras: o Guia ia com fotos, links e créditos (~1.900 tokens), o catálogo inteiro (~750) e o Clima com 12
    horas em UTC (~550).
  - **Cortes aplicados:**
    - o modelo recebe um resumo dos dados comprados, sem fotos, links e créditos, com as horas no horário local;
      a tela continua recebendo tudo (`services/buyer/src/agente/resumo.ts`). Os resultados caíram cerca de 40%;
    - o catálogo vai ao modelo só com a ferramenta, o preço, a entrega e a cobertura;
    - cache do prompt no Bedrock (`cacheConfig: { strategy: 'auto' }`): as ferramentas, o prompt de sistema e a
      conversa são relidos a 10% do preço nas chamadas seguintes da mesma tarefa, quando passam do mínimo do
      modelo para um ponto de cache;
    - o Guardrail avalia só a mensagem nova da pessoa (`guardLatestUserMessage`), e não a conversa inteira com
      os resultados das ferramentas a cada chamada. Ele é cobrado por texto avaliado;
    - o prompt pede para chamar juntas as ferramentas independentes: menos chamadas ao modelo;
    - o histórico enviado pelo site caiu de 20 para 12 falas.
  - **Números:** sem o cache e com as mesmas 7 chamadas, a entrada estimada caiu de ~37.500 para ~32.300 tokens
    (−14%). As regras novas do prompt somam ~200 tokens. O cache e as chamadas em paralelo só aparecem com o
    Haiku de verdade: a Lambda do agente grava no log, a cada tarefa, o evento `uso_do_modelo` (chamadas,
    entrada, saída e tokens lidos e gravados no cache, sem o texto da pessoa) para medir depois do deploy.
  - **Primeiro número real (14/12/2026):** um pedido "ar livre" com o Clima fez 3 chamadas ao modelo, com 9.188
    tokens lidos do cache (a 10% do preço), 5.277 gravados no cache e só 15 cobrados pelo preço cheio.

### M2 · Design das melhorias

- **Quem faz:** Ana, com o Claude no chat de design. O código não muda neste passo.
- **Quando:** depois do código de M3 a M6, pela exceção da regra 2.8 nas melhorias. As telas são feitas primeiro no
  código, no estilo do design atual, e a Ana atualiza o artefato a partir delas e das pendências.
- **Objetivo:** o design passa a cobrir as telas de M3 a M6.
- **O que o design precisa ter:**
  - a tela principal fora da cobertura: a posição real no mapa e um aviso que não bloqueia;
  - a busca por nome e o "último local" no Mudar localização;
  - o nome do local na pílula ("Você está em …" e "Perto de …");
  - a foto, o endereço e os botões do Google Maps no cartão e no pino do mapa;
  - o botão "Salvar" no cartão e a tela "Meus lugares".
- **Pronto quando:** a Ana aprova o design. As divergências do P10 nas pendências podem entrar na mesma rodada.

### M3 · Localização automática, busca e local lembrado

- **Quem faz:** agente.
- **Objetivo:** ao entrar, a localização da pessoa já aparece, **sempre**, mesmo fora de Campo Grande, sem ela
  digitar nem marcar nada. Quem quiser outro lugar usa o "Mudar". Hoje, fora da cobertura, a tela `ForaRegiao`
  bloqueia o app e obriga a marcar no mapa.
- **O que será feito:**
  - a tela principal abre com o mapa na posição real, e `ForaRegiao` vira um aviso que não bloqueia: "O app ainda
    não cobre <cidade>. Por enquanto, só Campo Grande (MS). Toque em Mudar para escolher um ponto lá." O chat
    continua aberto (o prompt já trata `fora_da_cobertura`);
  - a pílula mostra o nome do local: em Campo Grande, o lugar conhecido mais próximo (rota grátis
    `GET /lugares/perto`, com login); fora, bairro e cidade por geocodificação reversa no nível de cidade e bairro
    (candidatos: Nominatim, do OpenStreetMap, ou a API grátis da BigDataCloud para o navegador). Se o serviço
    falhar, a pílula mostra "Usando sua localização atual";
  - o local escolhido **à mão** (mapa ou nome) fica no `localStorage` do aparelho, com a coordenada em 4 casas e o
    nome, e continua valendo na próxima visita; sem escolha à mão, vale a localização atual; se o navegador negar,
    o site usa o último local guardado;
  - no Mudar localização, um campo "Digite um lugar conhecido" (rota grátis `GET /lugares/localizar?nome=`, com
    login, reusando `localizarPorNome` de `services/buyer/src/lugares/busca.ts`); vários resultados viram uma lista.
    Endereço com número continua fora do escopo.
- **Regras do passo:** ler os termos do serviço de geocodificação antes de integrar (2.6). Requisitos: localização
  automática também fora da cobertura (muda o RF-17), local lembrado só no aparelho (muda o RNF-06; nunca no
  servidor) e busca por nome na tela. Deploy: só a Ana.
- **Pronto quando:** testes verdes, capturas a 1280 px e a 390 px no estilo do design atual, e o site abrindo direto na
  posição real, dentro e fora de Campo Grande.

### M4 · Endereço e Google Maps no cartão

- **Quem faz:** agente.
- **Objetivo:** cada lugar mostra o endereço e leva ao Google Maps, pelo cartão e pelo pino do mapa.
- **O que será feito:**
  - o `gerar-cidade` passa a ler também os endereços (`addresses`) do Overture, com a mesma licença dos lugares, e o
    `Lugar` ganha `endereco`. O script lê só o bucket público do Overture, sem credencial; a Ana pode rodar, se
    preferir;
  - "Ver no Maps" (`https://www.google.com/maps/search/?api=1&query=<nome, endereço, Campo Grande - MS>`), pelo
    Maps URLs do Google, sem chave, no cartão e no balão da gota do lugar selecionado. O "Como chegar" chegou a
    ser feito e saiu por decisão da Ana (14/12/2026): fica só o "Ver no Maps".
- **Regras do passo:** ler os termos do Maps URLs antes de integrar e registrar a conclusão nos requisitos (2.6).
  Deploy: só a Ana.
- **Pronto quando:** testes verdes, o arquivo da cidade com endereços e os links abrindo o lugar certo no Maps.

### M5 · Foto real grátis no cartão

- **Quem faz:** agente.
- **Objetivo:** o cartão grátis mostra 1 foto real do lugar quando existir. A Ficha e o Guia continuam concorrentes:
  a Ficha vende os dados (o que é, desde quando, patrimônio, site) e o Guia o resumo e até 3 fotos.
- **O que será feito:**
  - rota grátis nova no seller, `GET /lugar/foto?nome&lat&lon`, sem x402 e sem login, como o `/catalogo`. Ela reusa
    `identificarItem` (`wikidata.ts`) e a foto do item (P18) por `fotosDoCommons` (`commons.ts`), com cache;
  - o site busca a foto de cada cartão depois que a resposta chega, sem travar a resposta. Sem foto, o cartão fica
    como hoje;
  - a Ficha deixa de trazer a foto.
- **Regras do passo:** as regras do Commons continuam: confirmação pela coordenada, autor e licença visíveis, nada
  de fotos com "Personality rights warning". Atualizar o RF-18, o RF-25, a tabela da seção 1, o catálogo e o prompt.
  Deploy: só a Ana.
- **Pronto quando:** testes verdes e um `curl` na rota devolve a foto de um lugar conhecido (por exemplo, o
  Bioparque Pantanal) e `foto: null` para um lugar sem item.

### M6 · Meus lugares

- **Quem faz:** agente.
- **Objetivo:** a pessoa salva lugares para ver depois, na conta, e acha os mesmos lugares em qualquer aparelho. O
  chat continua sem histórico.
- **O que será feito:**
  - tabela nova no DynamoDB, `MeusLugares` (chave `usuario#<sub do Cognito>` e `lugar#<id>`): nome, tipo,
    coordenada, endereço e quando foi salvo;
  - rotas da API do buyer, com login: `GET /meus-lugares`, `PUT /meus-lugares/{lugarId}` (validado com zod) e
    `DELETE /meus-lugares/{lugarId}`, com um limite de itens por pessoa;
  - botão "Salvar" no cartão e a tela "Meus lugares" no cabeçalho, com o link do M4 e o botão de remover (sem a
    foto, porque o M5 foi adiado);
  - o site manda só o id do lugar: a api lê nome, tipo, coordenada e endereço no arquivo da cidade, para nenhum
    dado vir do navegador (2.7). Limite de 200 lugares por pessoa.
- **Regras do passo:** só a Lambda da API do buyer acessa a tabela; DynamoDB só com mocks ou o DynamoDB Local nos
  testes. Requisito novo: Meus lugares. Deploy: só a Ana.
- **Pronto quando:** testes cobrem `401` sem token e o `404` ao tentar ler ou apagar o lugar de outra pessoa;
  capturas no estilo do design atual.

### M7 · Recomendar antes de perguntar

- **Quem faz:** agente.
- **Objetivo:** o agente recomenda logo, mesmo com pouca informação, e a pessoa conta mais se quiser. Nos testes do
  M6, ele fez quatro perguntas (chuva duas vezes, companhia e tamanho do grupo) antes de recomendar, e a linha
  "Considerei: a pé (até 2 km)" apareceu com lugares a 4 e 7 km.
- **O que foi feito:**
  - prompt (`services/buyer/src/agente/prompt.ts`): recomendar já na primeira resposta, com os padrões; nunca
    perguntar companhia, grupo, horário ou modo; antes de recomendar, perguntar só a localização, a escolha entre
    lugares com o mesmo nome e a chuva num pedido ao ar livre (uma vez, e a resposta já recomenda); depois de
    recomendar, uma pergunta opcional para afinar;
  - código: no máximo 1 pergunta por pedido (`LIMITES.perguntas`), e os padrões da linha "Considerei" vêm só das
    buscas que trouxeram os lugares mostrados;
  - no primeiro teste da Ana, o Haiku escreveu a pergunta da chuva só no texto (sem botões) e, em "queria um lugar
    fechado", sugeriu lugares sem buscar (sem cartões e fora do banco). O prompt manda toda pergunta passar por
    `perguntar` e toda sugestão vir de uma busca da mesma resposta; e o código confere a resposta
    (`correcaoNecessaria`, em `tarefa.ts`): se não houve busca com a localização coberta, ou se o texto termina em
    pergunta sem `perguntar`, ele pede ao modelo uma correção, uma vez só;
  - tela: com lugares na resposta, a pergunta aparece abaixo dos cartões.
- **Regras do passo:** Bedrock mockado nos testes; RF-03 e RF-04 atualizados. Deploy: só a Ana.
- **Pronto quando:** testes verdes e, depois do deploy da Ana, a conversa do M6 recomenda na primeira resposta.

### M8 · Minhas conversas

- **Quem faz:** agente.
- **Objetivo:** a pessoa tem várias conversas, guardadas na conta, como nos outros chats de IA: "Nova conversa",
  a lista das antigas e a possibilidade de abrir e continuar qualquer uma, em qualquer aparelho. Antes, a conversa
  só existia no navegador e sumia ao recarregar.
- **Decisões da Ana (14/12/2026):** as conversas ficam até a pessoa apagar, no máximo 100 por pessoa (a mais
  antiga sai); barra lateral no computador e gaveta no celular; abrir, continuar e apagar, sem renomear; o título é
  a primeira mensagem, sem IA.
- **O que foi feito:**
  - tabela nova `Conversas` no DynamoDB, sem TTL e retida num `cdk destroy`: um item por conversa
    (`usuario#<sub>` e `conversa#<id>`) e um por fala (`usuario#<sub>#conversa#<id>` e
    `fala#<data>#<tarefa>#<ordem>`), para nenhum item chegar perto dos 400 KB. Repositório em
    `services/buyer/src/conversas/conversas.ts`;
  - `POST /tarefas` recebe `conversaId` (sem ele, cria a conversa) e `texto`; o histórico (12 falas) e as compras
    anteriores saem da conversa gravada (`services/buyer/src/conversas/historico.ts`), e o site não manda mais
    `historico` nem `anteriores`. Continuar a conversa de outra pessoa responde `404`, sem criar tarefa;
  - rotas novas, com login: `GET /conversas`, `GET /conversas/{id}` e `DELETE /conversas/{id}`. Um pedido sem
    resposta gravada aparece com o estado da tarefa (em andamento, a resposta da tarefa ou falha);
  - a Lambda do agente grava a resposta na conversa ao concluir a tarefa (a tarefa agora guarda o `conversaId`),
    numa transação que exige a conversa: uma conversa apagada não ganha falas. Ela só tem `PutItem` e `UpdateItem`
    na tabela; se a gravação falhar, a tarefa continua concluída e a api mostra a resposta pela tarefa;
  - a resposta guardada não tem as `compradas` nem a coordenada do Clima da região (RNF-06);
  - site: barra lateral (tela larga) ou gaveta (celular), "Nova conversa", apagar com confirmação, e a conversa
    aberta no endereço como `?conversa=<id>` (o plano falava em rota `/conversa/:id`, mas o site não tem
    react-router; a consulta também funciona no S3 e no CloudFront sem regra de rota).
- **Regras do passo:** DynamoDB, Cognito e Bedrock simulados nos testes. Requisitos: RF-39 novo, RF-29, RF-38 e
  RNF-06 atualizados. Telas no estilo do design atual, com pendência para a Ana (2.8). Deploy: só a Ana.
- **Pronto quando:** testes verdes (`401` sem token e `404` na conversa de outra pessoa), capturas a 1280 px e a
  390 px e, depois do deploy da Ana, a mesma conversa aberta em dois aparelhos.

### M9 · Votação do rolê

- **Quem faz:** agente.
- **Por quê:** quase nenhum rolê se decide sozinho. Hoje a pessoa recebe as opções e ainda tem de copiar nome e
  endereço de cada uma para o grupo, e a decisão acontece fora do app. O Google e os apps de votação fazem metade
  do caminho cada um: um recomenda, o outro só põe em votação. O M9 junta os dois (análise de 14/12/2026).
- **Objetivo:** da resposta do agente, a pessoa gera um link público e manda para quem vai. Qualquer pessoa com o
  link, sem conta e sem o app, vê as opções e vota. O link vale **24 horas**; depois disso, a página some
  (decisão da Ana, 14/12/2026, também para limitar abuso).
- **O que foi feito:**
  - botão "Pôr em votação" abaixo dos cartões, nas respostas com dois lugares ou mais
    (`apps/web/src/componentes/PorEmVotacao.tsx`). Ele cria a votação e abre o compartilhamento do aparelho
    (`navigator.share`), com o texto "Bora decidir o rolê? Vota aqui: <link>"; sem compartilhamento (no
    computador), copia o link. O link fica na tela, com "Compartilhar de novo", sem criar outra votação;
  - rota com login `POST /votacoes` com `{ tarefaId }`: a api lê os lugares (até 5) **da tarefa gravada da
    própria pessoa**, e não do navegador (2.7), monta o link do Maps no servidor e devolve `{ id, url, expiraEm }`.
    Até 20 votações por pessoa por dia, num contador com escrita condicional (`429` depois disso);
  - tabela nova `Votacoes` no DynamoDB, com TTL (`expiraEm`, um dia depois do fim): a votação, os votos (um item
    por aparelho) e o contador do dia. O TTL pode atrasar, então o código confere o `terminaEm` e responde `410`
    ("Esta votação já terminou") depois das 24 h. Repositório em `services/buyer/src/votacoes/votacoes.ts`;
  - rotas **públicas, sem login**, servidas pela api do buyer antes da conferência do token (o site não está
    publicado sem CloudFront, então a página não pode depender dele):
    - `GET /v/{id}`: a página em HTML pronto, **sem JavaScript** (`services/buyer/src/votacoes/pagina.ts`), no
      estilo do design atual, com a fonte do sistema. Mostra as opções com tipo, endereço, "Ver no Maps", os
      créditos e o tempo restante. `Content-Security-Policy` com `default-src 'none'` (o CSS entra pelo hash),
      `noindex`, `no-store` e todo texto escapado;
    - `POST /v/{id}/voto`: um formulário com a `opcao`. O plano falava em `localStorage`, mas sem JavaScript o
      id do aparelho fica num cookie `HttpOnly` e `SameSite=Lax`, só do caminho da votação, que vence com ela.
      Um voto por aparelho, que pode ser trocado; até 50 aparelhos por votação (`409` depois disso). Depois do
      voto, a página volta (`303`) com o placar;
  - o estágio do API Gateway ganhou um limite por rota só para as rotas públicas (5 por segundo, pico de 10),
    abaixo do limite da api (10 e 20), para um abuso nelas não derrubar o resto.
- **Pronto quando:** testes cobrem `401` ao criar sem login, a votação criada só a partir de uma tarefa da própria
  pessoa (`404` na de outra), o voto trocado no mesmo aparelho, o limite de votantes e o `410` depois de 24 h;
  capturas da página a 390 px; e, depois do deploy da Ana, um link aberto em outro celular, sem conta, recebendo
  votos.

### M10 · Quero ir e Já fui

- **Quem faz:** agente.
- **Por quê:** a pessoa salva lugares e esquece deles, e o agente não sabe o que ela já conhece, então tende a
  sugerir sempre os mesmos. Saber disso é o diferencial mais claro contra uma busca genérica: o app passa a
  conhecer a pessoa (análise de 14/12/2026). A Ana decidiu (14/12/2026) que não precisa de categorias ou tags: os
  dois estados bastam.
- **Objetivo:** cada lugar salvo fica como **"Quero ir"** ou **"Já fui"**, e o agente **usa a lista nas
  recomendações**, sempre: saber disso e não usar não adianta nada (Ana, 14/12/2026). "Já fui" não tira o lugar
  das sugestões, porque a pessoa pode querer voltar: o agente só avisa que ela já foi.
- **O que foi feito:**
  - o item de `MeusLugares` ganhou `estado` (`quero_ir` ou `ja_fui`). Ao salvar, fica `quero_ir`; os lugares já
    salvos, sem o campo, contam como `quero_ir`;
  - o `PUT /meus-lugares/{lugarId}` aceita `{ estado }` (validado com zod). Trocar o estado não muda a data em que
    o lugar foi salvo, e salvar de novo sem estado mantém o que estava. Os dados do lugar continuam vindo do
    arquivo da cidade, nunca do navegador;
  - tela: no cartão salvo, os botões "Quero ir" e "Já fui" lado a lado (o marcado fica em verde claro), que
    servem também de selo; em "Meus lugares", as abas "Quero ir" e "Já fui", com a contagem, e em cada lugar o
    botão que o move para a outra aba ("Já fui" ou "Quero ir de novo");
  - agente: a api lê a lista da própria pessoa e manda com o pedido (`salvos`, até 30 "Quero ir" e até 100 "Já
    fui", só id, nome, tipo e estado; `services/buyer/src/lugares/lista.ts`). No código
    (`services/buyer/src/agente/ferramentas.ts`):
    - os resultados das buscas levam `salvo: 'quero_ir' | 'ja_fui'`;
    - a busca acrescenta, depois dos 10 primeiros, até 3 "Quero ir" que também combinam com ela (no raio, no tipo
      e no período), para o agente poder sugerir o que a pessoa quer conhecer;
    - o `me_surpreenda` só sorteia um "Já fui" se não houver outro lugar;
  - prompt: a seção "Lista da pessoa" (só quando ela tem lugares salvos) com as regras do plano e os nomes do
    "Quero ir". Os nomes do "Já fui" não vão ao prompt, só a marca nos resultados, para gastar menos tokens;
  - a linha "Considerei" conta o que veio da lista ("1 da sua lista Quero ir").
- **Regras do passo:** Bedrock e DynamoDB simulados nos testes. RF-38 e RF-03 atualizados; a lista vai ao agente
  só pela api, da própria pessoa. Telas no estilo do design atual, com pendência de design (2.8). Deploy: só a Ana.
- **Pronto quando:** testes cobrem a troca de estado, o `404` no lugar de outra pessoa, a marcação dos salvos nos
  resultados, a recomendação que prefere um "Quero ir", o aviso num "Já fui" e o "Me surpreenda" com um lugar novo
  (modelo roteirizado); capturas a 1280 px e a 390 px; e, depois do deploy da Ana, um pedido que traz um lugar da
  lista "Quero ir" e um "Já fui" sugerido com o aviso.

### M11 · Respostas sem invenção e dados da cidade

- **Quem faz:** agente.
- **Por quê:** no teste do M10 (14/12/2026), em "na verdade pensei em ir ao shopping, queria um que fosse o mais
  elogiado de Campo Grande", o agente:
  - perguntou "Qual shopping você quer explorar?" antes de recomendar, sem cartões, o que fere o M7 (antes de
    recomendar, só localização, nomes iguais e chuva). A conferência do código (`correcaoNecessaria`) não pegou,
    porque a pergunta passou por `perguntar`;
  - depois da escolha, mostrou o cartão a "10 m em linha reta" e escreveu "2,5 km de você": o mais provável é que
    tenha usado `localizar_por_nome` para achar o destino, e essa ferramenta muda o ponto de partida;
  - escreveu que o shopping é "o maior e mais completo… com cinema e muita gente", o que nenhuma ferramenta
    devolveu (fere a 2.7). O banco não tem avaliações, nem nas compras;
  - não comprou nada, como o prompt manda para shopping e cinema, e preencheu o vazio com invenção;
  - sugeriu o "Shopping Pantanal", que está no arquivo da cidade (fonte `meta`, R. Mal. Rondon, 1518, colado no
    Pátio Central) mas não existe com esse nome: o "Ver no Maps" abriu outro shopping. O tipo `shopping` tem
    lojas que não são shopping (cabeleireiro, agropecuária) e repetições (o Shopping Campo Grande 3 vezes, uma a
    4 km do lugar certo; o Pátio Central com 3 nomes).
- **O que será feito:**
  - **sem invenção (prompt):** o app não tem avaliações; "melhor" ou "mais elogiado" se responde com franqueza
    (sem notas nem fama) e, para lugar conhecido, comprando o Guia ou a Ficha para descrever com fonte. Nada de
    "maior", "mais completo" ou "movimentado" sem uma ferramenta que diga isso;
  - **ponto de partida (código):** `localizar_por_nome` só muda a partida quando a pessoa diz de onde sai; achar
    um destino pelo nome não mexe na posição (um campo na ferramenta ou uma ferramenta separada), e a distância
    continua medida da pessoa;
  - **pergunta antes de recomendar (código):** a conferência passa a pedir correção quando há pergunta sem
    lugares mostrados, a busca trouxe resultados e não é um dos três casos; a pergunta para afinar não repete as
    opções dos cartões ("Qual desses cinemas…?");
  - **dados da cidade (script):** no `gerar-cidade`, usar a confiança do Overture (`confidence`) para descartar
    entradas duvidosas, juntar as repetições do mesmo lugar (a pendência do P5) e conferir o tipo `shopping`.
    Gera de novo o arquivo da cidade.
- **Regras do passo:** Bedrock simulado nos testes (modelo roteirizado com os casos acima). O script lê só o bucket
  público do Overture, sem credencial. Requisitos atualizados (RF-04 e RF-10, e a qualidade dos dados). Deploy:
  só a Ana.
- **Pronto quando:** testes cobrem a resposta sem invenção num pedido de "mais elogiado", a busca de um destino pelo
  nome sem mudar a partida e a correção de uma pergunta antes de recomendar; o arquivo novo da cidade sem o
  "Shopping Pantanal" nem as repetições; e, depois do deploy da Ana, a conversa do shopping recomenda já na
  primeira resposta, com as distâncias certas e sem afirmações sem fonte.

### M12 · Visual novo

- **Quem faz:** agente.
- **Por quê:** a Ana refez o "Chat inicial · computador" no artefato de design (14/12/2026) e pediu o site no visual
  novo, com as outras telas inferidas a partir dele, e com as animações e efeitos que fizerem sentido.
- **O que foi feito:**
  - cores (fundo quente `#FAF8F5`, tinta `#221B3A`, laranja `#FF5C34`) e fontes (Unbounded nos títulos, Onest no
    texto), pelos pacotes do Fontsource, só com os caracteres latinos: o site não pede nada ao Google Fonts;
  - a marca nova (mapa dobrado com a gota) e as ilustrações das categorias e do dado, com os degradês num só
    `<svg>` (`Degrades`, em `apps/web/src/componentes/Icones.tsx`);
  - tela inicial: saudação pela hora, "O que você quer fazer hoje?" com o risco animado, a caixa do pedido no meio da
    tela com exemplos que trocam, o "Me surpreenda" com o dado que rola antes de mandar, as categorias que escrevem a
    frase e os ajustes "Com quem?" e "Quando?". O rodapé com o campo aparece só depois do primeiro pedido;
  - cartões mais limpos (pedido da Ana na revisão): o Clima e céu com a frase da chuva e ícones por hora (sem os
    milímetros na tela), as fontes menores numa linha, as compras fechadas num resumo com a moeda (o BaseScan
    continua lá dentro) e o "Quero ir" e "Já fui" só em Meus lugares;
  - menos informação (segunda revisão da Ana): sem pôr do sol, lua, "em linha reta" e "Confirme o horário" em
    cada cartão (o aviso do horário e a fonte dos lugares ficam uma vez, no fim da resposta); as horas do clima
    fechadas em "Ver hora a hora"; sem o azul (fala da pessoa em laranja claro, chuva em lilás); opções da
    pergunta no formato da fala da pessoa; a votação numa cédula picotada; a barra lateral do computador até o
    fim da tela;
  - a página pública da votação como "urna do rolê": cédulas, o voto caindo na urna com confete, o carimbo
    "Seu voto", as barras animadas e a coroa de quem está na frente, só com CSS (a página continua sem
    JavaScript e com a mesma CSP);
  - o resto do site no mesmo estilo, com animações curtas; com "menos movimento" no aparelho, nada se mexe, e o
    "Me surpreenda" sai direto, sem o dado;
  - RF-06 e RF-07 atualizados.
- **Regras do passo:** telas no código primeiro, pela exceção da 2.8; pendência de design para a Ana. Deploy: só a
  Ana.
- **Pronto quando:** testes verdes, capturas a 1280 px e a 390 px e a revisão da Ana.

### M13 · Página de entrada, link da votação e Meus lugares

- **Quem faz:** agente.
- **Por quê:** pedidos da Ana na revisão do M12 (15/12/2026): depois de criar a votação, o link precisa ficar na
  conversa, para a pessoa não criar outra se perder o link; "Meus lugares" estava poluído (três botões com texto
  em cada lugar, endereço numa linha a mais); e o site precisa de uma página de entrada curta, focada em
  conversão, que mostre o valor e chame para entrar.
- **O que foi feito:**
  - **votação:** a cédula vira "Votação aberta!", com o link, o botão "Copiar" e até quando vale (o
    "Compartilhar de novo" saiu a pedido da Ana: o "Copiar" basta). O link fica lembrado no aparelho (`localStorage`, por resposta, só enquanto vale).
    Na api, a tarefa guarda a votação criada (`votacao`, com o id e o fim), e o `POST /votacoes` para a mesma
    resposta devolve o mesmo link (`200`) enquanto ele vale, sem criar outra nem contar no limite do dia;
  - **urna ilustrada:** o ícone de traço da votação saiu; a cédula usa `IlustraUrna`, no estilo das ilustrações
    das categorias e do dado, com a cédula que paira e cai na urna quando a votação abre;
  - **Meus lugares:** uma linha por lugar, com a marca da aba, o tipo e o endereço numa linha só, a ação de
    mudar de aba com texto (só o ícone no celular) e o Maps e o Remover só com ícone; a contagem das abas num
    selo;
  - **página de entrada** (`apps/web/src/componentes/Apresentacao.tsx`): sem sessão, o site abre nela; o botão
    leva ao login, que tem o link para voltar. Sair da conta volta para ela. A primeira dobra ocupa a tela, a
    largura acompanha a tela (margens proporcionais, sem limite fixo) e o rodapé tem os créditos das fontes. O exemplo de conversa é marcado
    como ilustrativo e usa um lugar genérico ("Um parque perto"), sem dado de fonte (2.7);
  - **login:** um painel com as ilustrações flutuando e a frase "Bora pro <rolê>?", que troca a palavra
    (parada com "menos movimento"; leitores de tela ouvem uma frase fixa), o botão de mostrar a senha, a seta e
    os pontinhos de carregando nos botões;
  - RF-35, RF-38 e RF-40 atualizados.
- **Regras do passo:** telas no código primeiro (exceção da 2.8), com pendência de design; DynamoDB simulado nos
  testes. Deploy: só a Ana.
- **Pronto quando:** testes verdes, capturas a 1280 px e a 390 px e a revisão da Ana.

### M14 · Cota por pessoa e teto do admin

- **Quem faz:** agente.
- **Por quê:** a carteira do buyer é uma só, do app, mas qualquer pessoa convidada mudava o teto nas Opções
  avançadas, para todo mundo, e nada impedia uma conta de gastar a carteira inteira com muitos pedidos. Um teto
  por pessoa não resolveria: o dinheiro é o mesmo (análise com a Ana, 15/12/2026).
- **Decisões da Ana (15/12/2026):** o app paga as compras (modelo do operador); cota de 0,30 USDC de teste por
  pessoa e por dia; a cota aparece para todas as pessoas; o teto pela tela só para a conta dela, num grupo
  `admin` do Cognito.
- **O que foi feito:**
  - grupo `admin` no User Pool (`CfnUserPoolGroup`); a api lê o `cognito:groups` do token de acesso. Sem o
    grupo, `PUT /config/teto` responde `403`, e o `GET /config` devolve `podeMudarTeto` e a cota de hoje
    (`diaria`, `usada`, `resta`);
  - a tarefa abre com o dono no saldo (`dono`, o `sub`), e a cota fica na tabela `Orcamento`, sem tabela nova:
    a configuração em `config#cota` e o uso em `cota#<sub>` / `dia#<AAAA-MM-DD>`, no dia de Campo Grande. A
    reserva soma na cota na mesma transação do saldo e da compra (condição `usado <= cota - valor`); liberar
    devolve a cota ao dia da reserva (a compra guarda o `dia`); confirmar não muda a cota;
  - bloqueio "Cota de hoje insuficiente: a compra custa … e restam … da cota diária de …", antes da assinatura;
  - `npm run cota -w services/buyer -- 0.30`, como o do teto; o servidor local trata quem entra como admin;
  - Opções avançadas: a cota de hoje para todos e o teto editável só para o admin;
  - RF-41 novo, RF-29 e RF-30 atualizados; o prompt cita a cota.
- **Regras do passo:** DynamoDB e Cognito simulados nos testes; telas no código primeiro (exceção da 2.8), com
  pendência de design. Deploy: só a Ana. Nada é recriado: o grupo é um recurso novo, e a tabela não muda de chave.
- **Pronto quando:** testes cobrem a cota somada entre tarefas, por pessoa, a devolução ao liberar, a virada do
  dia, o bloqueio antes de assinar, o `403` sem o grupo e a tela das duas pessoas; depois do deploy da Ana, a
  conta dela no grupo `admin`.

### M15 · Site no Amplify

- **Quem faz:** agente. O deploy e a publicação do site são só da Ana.
- **Por quê:** o site só rodava no computador de quem tinha o repositório (`npm run dev:aws`), porque a Ana não
  tem permissão para o CloudFront. O Amplify Hosting cuida da própria distribuição, e a Ana quer o site no ar
  praticamente de graça (análise de 15/12/2026).
- **Decisões da Ana (15/12/2026):** Amplify por envio manual, sem ligar ao GitHub (o deploy continua manual, RNF-07,
  e não há minutos de build para pagar); sem WAF, domínio próprio nem SSR; e o link da votação no domínio do site,
  junto com este passo.
- **O que foi feito:**
  - `infra/lib/site-amplify.ts`: o app (`WEB`, sem repositório, cache `AMPLIFY_MANAGED`, com os cookies na chave,
    porque a página da votação depende do cookie), a branch `main` sem build automático, os cabeçalhos de
    segurança do CloudFront e as regras: `/v/<*>` repassado para a API (só com o `apiUrl`) e a página única
    (`404-200` para o `index.html`). Saídas `SiteUrl` e `AmplifyAppId`;
  - CORS com o domínio do Amplify e o `localhost:5173`; `-c amplify=true` e `-c cloudfront=true` não andam juntos;
  - a api do buyer monta o link da votação com o `ENDERECO_DO_SITE`, que o CDK só põe quando há o repasse. Sem
    ele, o link continua no domínio da API. A página e o voto já usavam caminhos relativos;
  - `npm run build:aws -w apps/web`: o build sai com o `config.aws.json` no lugar do `config.json`;
  - `npm run publicar-site -w infra`: confere que o build é o da AWS, monta o zip (sem o `zip` do sistema: o
    Compress-Archive do Windows PowerShell grava `\` nos caminhos), cria a implantação, envia o zip e a inicia.
- **Custo esperado:** só o espaço guardado (cerca de US$ 0,023 por GB por mês, e o site tem poucos MB) e o
  tráfego servido (cerca de US$ 0,15 por GB; o mapa vem do OpenFreeMap, não do Amplify). Conferir na página de
  preços do Amplify.
- **Regras do passo:** synth, cdk-nag e testes nas três variantes; o SDK do Amplify simulado nos testes. Nada é
  recriado no deploy: o app e a branch são recursos novos, e o CORS só ganha origens. Deploy: só a Ana.
- **Pronto quando:** testes verdes; depois do deploy da Ana, o site abre no domínio do Amplify, o login funciona
  e uma votação criada lá recebe e troca votos pelo link no domínio do site.

### M16 · E-mails do login

- **Quem faz:** agente. O deploy é só da Ana.
- **Por quê:** o convite e o código de "Esqueci a senha" saíam com o texto padrão do Cognito, em inglês e sem
  cara do app (pedido da Ana, 15/12/2026).
- **O que foi feito:**
  - `infra/lib/emails.ts`: os dois e-mails em HTML simples (tabelas e estilos na linha, sem imagens, que muitos
    leitores de e-mail bloqueiam), nas cores do site. O convite traz o e-mail, a senha temporária, a validade de 3
    dias e a regra da senha nova; o código vem grande, num quadro, com o aviso para quem não pediu;
  - o botão leva ao site publicado (Amplify ou CloudFront); sem site, os e-mails saem sem o botão. Por isso o
    `Auth` passou a ser criado depois do site, no stack (os ids dos recursos não mudam);
  - os e-mails continuam saindo do endereço padrão do Cognito, sem o SES (até 50 por dia). Mudar os textos não
    recria o User Pool.
- **Regras do passo:** testes conferem os campos `{username}` e `{####}`, o limite de 20.000 caracteres e o
  padrão de caracteres do Cognito; telas no código primeiro (exceção da 2.8), com pendência de design. Deploy:
  só a Ana.
- **Pronto quando:** testes verdes e, depois do deploy da Ana, um convite reenviado e um código de nova senha
  chegando no estilo novo.

### M17 · Passos ao vivo

- **Quem faz:** agente. O deploy e a publicação do site são só da Ana.
- **Por quê:** enquanto o agente trabalha, a tela mostrava sempre a mesma linha ("Procurando lugares e o que vale
  a pena saber deles"), e a pessoa não via o que ele estava fazendo nem o que comprava. A Ana pediu algo discreto,
  que mostre as chamadas e as compras e suma quando a resposta chega (15/12/2026). O streaming do texto foi
  analisado e ficou de fora: pede outra infraestrutura e muda pouco para a pessoa.
- **O que foi feito:**
  - `services/buyer/src/agente/progresso.ts`: o texto de cada passo, escrito pelo código a partir da ferramenta
    e do resultado dela (o modelo não escreve nada aqui): "Procurando lugares perto", "Comprando o Guia de …",
    "Comprei o Guia de … (0,03)", "Usei … que já tinha" e "Não comprei …: passaria do teto" (ou "da cota de
    hoje"). Até 20 passos por tarefa;
  - o agente liga os passos às chamadas de ferramentas pelos hooks do Strands (`BeforeToolCallEvent` e
    `AfterToolCallEvent`) e grava a lista na tarefa a cada mudança, uma gravação de cada vez; uma falha só vai
    para o log, e a tarefa continua;
  - a tarefa ganhou `passos`, gravados só enquanto ela está em andamento (`estado = em_andamento`). O
    `GET /tarefas/{id}` devolve os passos só nesse estado. Nada muda na infraestrutura: a Lambda do agente já
    escrevia na tabela de tarefas;
  - tela: o "Montando seu rolê" mostra "Entendi: …" e os passos (✓ feito, ✕ barrado, girando no que roda), e
    "Montando a resposta" quando nenhum passo está rodando. A consulta continua a cada 1,5 s.
- **Regras do passo:** Bedrock e DynamoDB simulados nos testes; RF-27 atualizado; tela no código primeiro (exceção
  da 2.8), com pendência de design. Deploy: só a Ana.
- **Pronto quando:** testes verdes e, depois do deploy e da publicação do site, os passos aparecendo num pedido de
  verdade.

## 8. Futuro

Fora do escopo atual. Só entra com decisão da Ana.

## 9. Erros aprendidos

Registre aqui todo problema que custou tempo, para não repetir. A linha mais nova fica em cima.

| Data       | O que aconteceu                                                     | Causa                                                                            | Como evitar                                                                        |
| ---------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 2026-12-15 | o teste "Minhas conversas" passou no computador e falhou na CI ("Unable to find … Hoje") | a api falsa do site gravava as conversas numa data fixa (14/12, 20h UTC), e a CI rodou depois da meia-noite em UTC, quando essa data já era "Ontem" | nos testes, datas que a tela compara com o dia de hoje partem de `Date.now()`, nunca de uma data fixa |
| 2026-12-14 | o deploy do M9 falhou e o rollback travou (`UPDATE_ROLLBACK_FAILED`): "Unable to find Route by key GET /v/{id}" | o limite por rota do estágio (`RouteSettings`) cita as rotas pela chave, mas o CloudFormation atualizou o estágio antes de criar as rotas, porque não havia dependência entre eles | `node.addDependency(rota)` no estágio para cada rota citada no `RouteSettings`; se travar, `continue-update-rollback` pulando o estágio |
| 2026-12-14 | a captura a 390 px pareceu quebrada (conteúdo passando da tela) | o Edge headless não deixa a janela ficar mais estreita que uns 500 px e corta a imagem | para capturas de celular, pôr a página num `iframe` de 390 px dentro de uma página maior |
| 2026-12-14 | no primeiro deploy, a api do buyer respondia 500 em tudo ("Cannot find package '@smithy/fetch-http-handler'") | o CDK deixa o `@aws-sdk/*` e o `@smithy/*` fora do pacote, contando com o runtime, que não tem todos; o teste de carga passava porque o Node achava os pacotes no `node_modules` do repositório | `bundleAwsSDK: true`; testar o `index.mjs` copiado para uma pasta fora do repositório |
| 2026-12-14 | o mapa ficou em branco, sem erro (worker do MapLibre não carregava e, depois, o contêiner tinha altura 0) | o MapLibre acha o worker pelo próprio endereço, que o Vite não copia; e a classe `maplibregl-map` põe `position: relative` no contêiner | `setWorkerUrl` com o import `?url` do worker; dar ao contêiner `width/height: 100%` e o tamanho ao pai; conferir com captura de tela |
| 2026-12-14 | um teste de hook estourou a memória do Vitest (exit 134) | o objeto falso foi criado dentro do `renderHook`: cada render gerava outro, o efeito rodava de novo, sem fim | criar os objetos falsos fora do callback do `renderHook` |
| 2026-12-13 | a Lambda do buyer empacotada nem carregava ("Dynamic require of child_process") | uma dependência em CommonJS (veio com o SDK do Strands) chama `require` dentro do pacote ESM | `banner` no esbuild com `createRequire`; depois do synth, copiar o `index.mjs` do `cdk.out` para uma pasta fora do repositório e importar com o Node |
| 2026-12-13 | o teste não achou o cabeçalho `payment-required` no 402 | o x402 escreve os cabeçalhos em maiúsculas (`PAYMENT-REQUIRED`) | passar os cabeçalhos do x402 para minúsculas num ponto só, ao montar a resposta |
| 2026-12-13 | a busca por proximidade da Wikipedia não achou o artigo do parque | muitos artigos não têm coordenada | identificar o lugar pelo Wikidata (nome e `P625`) e seguir o link do item para a Wikipedia |
| 2026-12-13 | o script do Overture rodou 10 min sem terminar | com os valores como parâmetros, o DuckDB não usa as estatísticas do Parquet e lê o mundo inteiro | no DuckDB sobre Parquet remoto, pôr os filtros de bbox como literais (vindos só de constantes do código) |
| 2026-12-13 | uma fonte de dados central teve de sair depois de o código estar pronto | os termos de uso proibiam revender o dado, e o produto vendia esse dado por x402 | ler os termos de cada integração antes de escrever o código (regra 2.6)            |
| 2026-12-13 | o site pareceu grande demais e os tamanhos foram reduzidos à toa    | o navegador estava com zoom                                                      | conferir o zoom (Ctrl+0) antes de julgar tamanhos; comparar com capturas a 100%    |
| 2026-12-13 | depois de criar a senha do convite, a tela voltava para o login     | a navegação do react-router é uma transição; limpar o estado antes fez o guarda da rota redirecionar | marcar "pronto" no estado local antes de limpar e navegar                          |
| 2026-12-13 | o lint marcou o `amazon-cognito-identity-js` como obsoleto           | o Amplify v5 entrou em modo de manutenção                                        | usar o Amplify v6 (`aws-amplify/auth`), que também faz SRP                          |
| 2026-12-13 | `tsc -p apps/web` disse "No inputs were found"                      | o `exclude` do tsconfig da raiz é herdado pelo `extends`                         | dar ao tsconfig do pacote o próprio `exclude`                                      |
| 2026-12-13 | o `BucketDeployment` trouxe achados do cdk-nag e uma Lambda a mais  | o CDK cria uma Lambda própria, em Python, para copiar o site                     | justificar no construto da cópia e tirar essa Lambda do teste de runtime            |
| 2026-12-13 | arquivos editados por script ficaram com CRLF e o `prettier --check` falhou | o Python no Windows grava `\n` como `\r\n` em modo texto | abrir com `newline=''` ou rodar `sed -i 's/\r$//'` antes do `npm run check` |
| 2026-12-13 | uma chave de API respondeu 403 com a permissão já dada              | a liberação de um produto novo na chave leva alguns minutos para valer           | esperar e testar de novo antes de concluir que a chave não tem acesso              |
| 2026-12-12 | `eslint --fix` removeu casts que o teste precisava e quebrou o `tsc` | a regra `no-unnecessary-type-assertion` olha cada arquivo com tipos diferentes dos do teste | rodar `tsc` depois do `--fix`; se precisar, desligar a regra só no trecho, com o motivo |
| 2026-12-12 | teste com `fetch` falso chamou a URL errada                          | uma URL continha outra (`archive-api.x.com` contém `api.x.com`); o primeiro trecho que bate vence | no `fetch` falso, pôr o trecho mais específico primeiro                            |
| 2026-12-12 | o servidor local apagou o que a carga local tinha gravado            | cada processo guardava o estado em memória e regravava o arquivo inteiro         | o repositório em memória relê o arquivo quando a data de modificação muda           |
| 2026-12-12 | servidor local continuou rodando depois de parado                    | parar o `npx` não para o processo `node` filho                                   | rodar com `node --import tsx` e parar pelo PID do próprio processo                  |
| 2026-12-12 | API pública sobrecarregada (502 "at capacity") e zero resultados    | instância pública gratuita sem garantia; consulta pesada                         | consultas leves, novas tentativas com espera e, para uso contínuo, outra fonte      |
| 2026-12-12 | `npm install` falhou com `eslint@undefined` (ERESOLVE)               | a versão mais nova era recente demais e o `.npmrc` (`min-release-age`, 7 dias) a recusa | escolher versões publicadas há mais de 7 dias (`npm view <pacote> time`)           |
| 2026-12-12 | `pr-hygiene` com "startup failure"                                  | o GitHub bloqueia `pull_request_target` em repositórios públicos                | usar `pull_request`                                                                |
| 2026-12-12 | check obrigatório parado em "Expected — Waiting"                    | o ruleset foi importado antes de o check rodar pela primeira vez                 | rodar o check num PR antes de torná-lo obrigatório                                 |
| 2026-12-12 | pre-commit, gitleaks e Semgrep bloqueados localmente                 | Smart App Control do Windows                                                     | validar com `python -m` e deixar gitleaks e Semgrep na CI                          |
| 2026-12-12 | consultas à API do GitHub falhando com 403                           | limite de requisições sem autenticação                                           | pedir um print à Ana ou usar o `gh` autenticado                                    |
