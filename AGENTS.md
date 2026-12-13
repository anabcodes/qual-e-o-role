# AGENTS.md

Instruções para agentes de IA (Claude Code, Copilot, Cursor etc.) que trabalham neste repositório.
Leia tudo antes de começar. Na dúvida, pergunte antes de agir.

- Requisitos funcionais e não funcionais: [`docs/requisitos.md`](docs/requisitos.md)
- Pipeline de qualidade: [`docs/pipeline.md`](docs/pipeline.md)
- Design (fonte de verdade): [artefato no Claude](https://claude.ai/artifact/JWkuWq51PfBDr6icNox3wy)
- Pesquisa de mercado: [benchmarking](https://claude.ai/artifact/MEREe29BJ2awfMSyPDPzZa)

## 1. O projeto

Um assistente que monta roteiros de viagem pelo Brasil numa conversa: atrações pagas, pontos gratuitos,
clima e tempo de deslocamento entre os lugares. Todo dado vem de integrações reais.

O projeto tem dois lados de uma compra feita com o protocolo **x402** (pagamento por chamada HTTP, em USDC de teste
na Base Sepolia):

- **Seller:** uma API que vende três dados, cada um numa rota paga, e publica de graça o catálogo das ofertas.
- **Buyer:** o agente da conversa. Ele tem uma carteira e um teto de gasto por tarefa e decide se vale comprar.

| Rota paga                          | Preço (USDC de teste) | Requisito | Etapa do chat no design   |
| ---------------------------------- | --------------------- | --------- | ------------------------- |
| `GET /agenda/cotacoes`             | 0,01                  | RF01      | Dias com vaga             |
| `GET /bilheteria/cotacoes`         | 0,03                  | RF02      | Vaga e preço do grupo     |
| `GET /mobilidade/tempo-de-trajeto` | 0,02                  | RF03      | Tempo de trajeto          |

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
(seção 6). A mudança chega na `main` só por PR com *squash merge*. Se estiver na `main` com arquivos alterados, pare e
mova as mudanças para uma branch nova.

### 2.3 Um passo por vez, só quando a Ana pedir

- Trabalhe **só** no passo da seção 6 que a Ana indicar. Não adiante o próximo.
- Ao terminar, pare e entregue um resumo: o que foi feito, como foi testado e o que ficou pendente.
- Espere a revisão antes de qualquer outra coisa.

### 2.4 AWS: nada de verdade, o deploy é da Ana

O agente **nunca** executa comandos que falem com uma conta AWS. Isso vale para `aws ...`, `cdk deploy`,
`cdk destroy`, `cdk bootstrap`, `cdk diff` contra a conta, e chamadas reais ao Bedrock, KMS, Cognito, DynamoDB, Lambda
e Secrets Manager. O deploy é feito só pela Ana (passo P10).

Para saber se vai funcionar na AWS sem usar a AWS:

- `cdk synth` com o cdk-nag e testes de asserção do CDK
- mocks do SDK (`aws-sdk-client-mock`) e do Bedrock nos testes
- emuladores locais, como o DynamoDB Local

O agente não lê, não cria e não altera credenciais da AWS (`~/.aws/`, variáveis `AWS_*`).

### 2.5 Segredos

- A chave privada da carteira **só existe no KMS** (RNF08). Nunca gere, imprima ou salve uma chave privada.
- Chaves de API (Viator, TomTom) ficam no `.env` local, que está no `.gitignore`, e na AWS no Secrets Manager.
  O repositório só tem o `.env.example`, com placeholders.
- Nada de segredo em log, prompt, mensagem de commit ou PR.

### 2.6 Sem dado fictício

O produto **nunca** usa dados inventados (RNF02). Respostas gravadas e mocks existem só dentro dos testes
automatizados, para testar o código.

### 2.7 A IA nunca inventa

Preço, horário, vaga, clima e trajeto vêm sempre das integrações, com a fonte e o horário da consulta (RNF03, RNF04).
Isso vale para o agente do produto e para os prompts que você escrever para ele.

### 2.8 O design é a fonte de verdade

As telas seguem o [artefato de design](https://claude.ai/artifact/JWkuWq51PfBDr6icNox3wy). Se uma tela precisar ser
diferente, o design é ajustado primeiro (com a Ana) e o código depois. Não implemente telas que não estão no design.

### 2.9 Requisitos sempre em dia

Mudou um comportamento? Atualize [`docs/requisitos.md`](docs/requisitos.md) na mesma branch. Não crie requisito novo
sem a Ana concordar.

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

## 3. O agente

O buyer é um **agente autônomo, não um workflow** (RNF01).

- Ele recebe o pedido da pessoa e um conjunto de ferramentas (tools). O modelo decide quais chamar, em que ordem,
  quantas vezes e quando parar. **Não existe sequência fixa no código.**
- Framework: [Strands Agents](https://strandsagents.com/) (`@strands-agents/sdk`, TypeScript), com o Claude no
  Amazon Bedrock. O loop de raciocínio e chamada de ferramentas é do próprio SDK.
- As "etapas" do design (dias com vaga, horário e grupo, trajeto) são a forma de **exibir** as respostas do agente
  em cartões. Não são passos programados.

Ferramentas:

| Tipo     | Ferramentas                                                                       |
| -------- | --------------------------------------------------------------------------------- |
| Gratuita | catálogo de ofertas (RF04), pontos do OSM (RF05), clima (RF06), perto de mim (RF07) |
| Paga     | agenda (RF01), bilheteria (RF02), trajeto (RF03), via cliente x402                |

O que **não** fica a cargo do modelo é garantido em código, dentro das ferramentas:

- o teto de gasto e o saldo disponível (RF11, RNF07)
- a validação de rede, ativo, destinatário e valor antes de assinar (RNF06)
- a lista de sellers permitidos
- um limite de chamadas de ferramentas por tarefa

Quando uma regra barra uma ação, a ferramenta devolve "bloqueado" com o motivo, e o agente replaneja com o que tem.

## 4. Stack e arquitetura

| Parte          | Escolha                                                                     |
| -------------- | --------------------------------------------------------------------------- |
| Linguagem      | TypeScript em tudo                                                          |
| Repositório    | monorepo com npm workspaces                                                 |
| Frontend       | React + Vite, hospedado no S3 + CloudFront                                  |
| Backend        | AWS Lambda atrás do API Gateway (HTTP API)                                  |
| Agente         | Strands Agents + Claude no Amazon Bedrock                                   |
| Pagamento      | x402 v2 (pacotes oficiais), carteira assinando com AWS KMS via `viem`       |
| Login          | Amazon Cognito, só por convite                                              |
| Dados          | Amazon DynamoDB                                                             |
| Rotinas        | Amazon EventBridge Scheduler (Viator 1×/dia, OSM 1×/semana)                 |
| Segredos       | AWS Secrets Manager                                                         |
| Infraestrutura | AWS CDK em TypeScript (gera CloudFormation), com cdk-nag                    |
| Testes         | Vitest, cobertura ≥ 80%                                                     |

Estrutura de pastas:

```
apps/web/          frontend
services/seller/   API com as rotas pagas e o catálogo
services/buyer/    API do buyer, agente e carteira
packages/shared/   tipos e contratos compartilhados
infra/             CDK
docs/              requisitos e pipeline
```

Como as partes conversam:

```
Navegador ── S3 + CloudFront
   │ login no Cognito (convite)
   ▼
API Gateway ─┬─ /tarefas, /config/teto ── token do Cognito ──► Lambda buyer
             │                                                  │ inicia a tarefa (assíncrona)
             │                                                  ▼
             │                                     Lambda do agente (Strands + Bedrock)
             │                                       │ ferramentas gratuitas e pagas
             │                                       │ assina com o KMS (role de pagamento)
             │                                       ▼ teto e gastos no DynamoDB
             └─ /agenda, /bilheteria, /mobilidade, /ofertas ── sem login, x402 ──► Lambda seller
                                                      │
                     Viator · TomTom · Open-Meteo · PTAX · banco (Viator diário, OSM semanal)
```

A tarefa do agente é assíncrona: `POST /tarefas` responde `202` com o id, e o frontend consulta
`GET /tarefas/{id}` até terminar. Assim não esbarra no limite de 30 s do API Gateway.

## 5. Integrações

Todas gratuitas e sem cartão (RNF12), exceto os serviços da AWS, cobrados por uso na conta da Ana.

| Integração                                                                                   | Para quê                                          | Acesso e limites                                                                                         |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [Viator Affiliate API, nível Basic](https://partnerresources.viator.com/travel-commerce/affiliate/) | agenda, preço "a partir de", link de compra (RF01, RF02, RF08) | grátis, sem aprovação, chave na hora pelo painel de afiliado; uma atração por consulta, sem busca em lote |
| [TomTom Routing API](https://developer.tomtom.com/store/maps-api)                            | tempo de trajeto (RF03)                           | plano Freemium, sem cartão; cerca de 2.500 consultas/dia (confira a cota ao criar a conta)                |
| [OpenStreetMap, Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API)              | pontos gratuitos e atrações fora da Viator (RF05) | grátis, sem chave; até 10 mil consultas/dia na instância pública, sem garantia; só na carga semanal      |
| [Open-Meteo](https://open-meteo.com/)                                                        | previsão e clima típico (RF06)                    | grátis, sem chave, **só uso não comercial**; licença CC BY 4.0, com atribuição                           |
| [IBGE, API de localidades e malhas](https://servicodados.ibge.gov.br/api/docs/)              | coordenadas oficiais das cidades (RF08)           | grátis, sem chave, fonte oficial                                                                         |
| [PTAX do Banco Central](https://dadosabertos.bcb.gov.br/)                                    | conversão para reais (RNF11)                      | grátis, sem chave, fonte oficial                                                                         |
| [Facilitador x402.org](https://docs.cdp.coinbase.com/x402/seller/facilitator)                | verificar e liquidar pagamentos                   | grátis, sem chave, só testnet (Base Sepolia)                                                             |
| [Faucet da Circle](https://faucet.circle.com/)                                               | USDC de teste para a carteira do buyer            | grátis; cerca de 10 USDC por endereço a cada 24 h                                                        |
| Amazon Bedrock (Claude)                                                                      | modelo do agente                                  | cobrado por uso na conta AWS                                                                             |
| Amazon Cognito, KMS, DynamoDB, Lambda, API Gateway, S3, CloudFront, Secrets Manager, EventBridge | infraestrutura                                  | conta AWS; o KMS custa cerca de US$ 1/mês por chave                                                      |

O "perto de mim" (RF07) usa a geolocalização do navegador e calcula a distância contra as cidades e atrações já
guardadas no banco, sem serviço externo.

## 6. Passo a passo

Cada passo vira uma branch e um PR. O agente só começa um passo quando a Ana pedir (regra 2.3).
Estado atual: a fundação da pipeline já está pronta (PR #1).

### P1 · Fundação TypeScript

- **Quem faz:** agente.
- **Objetivo:** deixar o repositório pronto para receber código TypeScript com a mesma qualidade da pipeline.
- **O que será feito:**
  - monorepo com npm workspaces e as pastas da seção 4, ainda vazias de lógica
  - ESLint (`strictTypeChecked`), Prettier, `tsc` estrito e Vitest com cobertura ≥ 80%
  - `npm run check` rodando localmente o mesmo que a CI
  - `.npmrc` com versões exatas e sem scripts de instalação
  - job `quality` no `pr.yml`, npm no Dependabot, `javascript-typescript` no CodeQL e hooks no pre-commit
  - `.env.example` só com placeholders (`VIATOR_API_KEY=troque-aqui`)
- **Regras do passo:** sem código de produto ainda. `quality` só entra no ruleset depois de rodar num PR.
- **Entrega:** PR com a fundação e as instruções no README.
- **Pronto quando:** o PR passa com o job `quality` verde. Depois do merge, a Ana adiciona `quality` ao ruleset.

### P2 · Acessos externos

- **Quem faz:** Ana. O agente entrega o checklist e responde dúvidas.
- **Objetivo:** ter as chaves e acessos antes de escrever as integrações.
- **O que será feito:**
  - conta de afiliado na Viator e chave da API (nível Basic)
  - conta no TomTom Developer e chave da Routing API
  - conta e região da AWS escolhidas, com acesso ao Claude liberado no Bedrock
- **Regras do passo:** as chaves vão só para o `.env` local da Ana. Nunca no chat, no código ou no Git.
- **Pronto quando:** as chaves estão no `.env` e a Ana confirmou o acesso ao Bedrock.
- **Estado (2026-12-12):**
  - TomTom: feito. A chave está no `.env`, com acesso só à API de roteamento e à de Geocodificação Reversa
    (privilégio mínimo).
  - AWS: feito pela Ana (conta, região e acesso ao Bedrock). O agente nunca mexe nisso (regra 2.4).
  - Viator: pendente. O painel de afiliado pede a URL do site para liberar a chave, então fica para depois do
    deploy (P10). Até lá, o seller roda sem a Viator.

### P3 · Ajustes no design

- **Quem faz:** Ana, com o Claude no chat de design. O código não muda neste passo.
- **Objetivo:** deixar o artefato de design alinhado aos requisitos antes de implementar as telas.
- **O que será feito no artefato:**
  - a tela de Cadastro vira "Primeiro acesso por convite" (RF22); "Criar conta" sai da Home
  - nova tela de Opções avançadas: teto de gasto, gasto e saldo (RF11)
  - total gasto em USDC por tarefa visível na conversa (RF10)
  - estado de "consulta bloqueada pelo teto" no chat
  - decidir se "Exportar link" (RF19) vira uma página pública só de leitura
- **Regras do passo:** o design continua sendo a fonte de verdade; o repositório não guarda cópia dele.
- **Pronto quando:** a Ana aprova o design ajustado. Se algum requisito mudar, `docs/requisitos.md` é atualizado.

### P4 · Infraestrutura em código (sem deploy)

- **Quem faz:** agente.
- **Objetivo:** descrever toda a AWS em CDK e provar, sem a AWS, que ela está correta e segura.
- **O que será feito:**
  - um stack (`infra/lib/roteiro-stack.ts`) com as partes Auth (Cognito sem auto-cadastro), Dados (DynamoDB),
    Carteira (chave KMS `ECC_SECG_P256K1` com `kms:Sign` só para a role de pagamento), Segredos, Funções, Api,
    Agendador e Web
  - handlers provisórios (501) em `services/`, só para a infra ter o que empacotar
  - cdk-nag no synth e testes de asserção do CDK
  - job `infra` na CI e regras Semgrep de IAM
- **Regras do passo:** só o synth e testes. Proibido `deploy`, `bootstrap` e `diff` contra a conta. O agente usa
  `npm run synth`, que roda o app direto (sem a CLI do CDK) e nunca procura credenciais.
- **Entrega:** PR com o código da infra.
- **Pronto quando:** `cdk synth` sem achados do cdk-nag e testes verdes.

### P5 · Seller com dados reais

- **Quem faz:** agente.
- **Objetivo:** a API que vende os três dados, já com as integrações reais.
- **O que será feito:**
  - integrações: Viator Basic, TomTom (com estimativa de plano B), Overpass, Open-Meteo e PTAX
  - carga e atualização do banco (RF08)
  - as três rotas pagas com x402 v2 (RF01 a RF03, RNF05) e o catálogo gratuito (RF04)
  - as ferramentas gratuitas que o agente vai usar (RF05 a RF07)
- **Regras do passo:** dados reais, sem raspagem, dentro dos limites gratuitos e com atribuições
  (RNF12 a RNF15). Testes automatizados usam respostas gravadas.
- **Como testar sem a AWS:** a API roda localmente; `curl` numa rota paga recebe o HTTP 402 com a oferta, e as
  rotas devolvem dados reais da Viator e da TomTom com as chaves do `.env`.
- **Divisão:** como o P2 pode vir depois, o passo tem duas partes.
  - **P5a:** todo o código e os testes. Open-Meteo, PTAX, IBGE e Overpass testados com respostas reais gravadas;
    Viator e TomTom pelo esquema da documentação.
  - **P5b (depois das chaves do P2):** gravar respostas reais da Viator e da TomTom, ajustar os parsers, rodar a
    `carga:local viator` e o `curl` com dados reais. Antes, conferir nos termos da Viator se a busca diária por
    capital é permitida.
- **Pronto quando:** testes verdes e as rotas respondendo localmente com dados reais (P5b).

### P6 · Carteira e orçamento

- **Quem faz:** agente.
- **Objetivo:** o buyer consegue pagar com segurança e nunca passa do teto.
- **O que será feito:**
  - conta `viem` que assina com o KMS (RNF08)
  - validação de rede, ativo, destinatário e valor antes de assinar (RNF06)
  - registro de gastos com reserva, confirmação e liberação, por escrita condicional no DynamoDB
  - teto por tarefa definido só no backend, com padrão 0,05 e zero desligando as compras (RF11, RNF07)
  - comando de linha de comando para configurar o teto
- **Regras do passo:** KMS e DynamoDB só com mocks ou o DynamoDB Local.
- **Pronto quando:** testes cobrem uma compra autorizada e uma bloqueada (0,03 gasto + 0,02 > teto de 0,03),
  com cobertura ≥ 80%.

### P7 · Agente buyer

- **Quem faz:** agente.
- **Objetivo:** o agente autônomo da seção 3.
- **O que será feito:**
  - agente Strands com as ferramentas gratuitas e pagas (RF09)
  - limites aplicados dentro das ferramentas, com resposta "bloqueado" e motivo
  - resposta final com o resultado, o que comprou e o total gasto (RF10)
- **Regras do passo:** Bedrock sempre mockado nos testes. Os prompts não podem pedir ao modelo que invente dados.
- **Pronto quando:** os testes passam nos três cenários: compra útil, teto insuficiente (0,05 e 0,03) e dados
  gratuitos suficientes (gasto zero).

### P8 · API do buyer e login

- **Quem faz:** agente.
- **Objetivo:** só pessoas convidadas acionam o agente.
- **O que será feito:**
  - `POST /tarefas`, `GET /tarefas/{id}` e `PUT /config/teto`, validando o token do Cognito (RNF09)
  - o seller continua sem login
- **Regras do passo:** Cognito simulado nos testes (chaves de teste locais).
- **Pronto quando:** sem token, a API responde `401` e os testes confirmam que nenhuma tarefa nem compra foi criada.

### P9 · Frontend completo

- **Quem faz:** agente.
- **Objetivo:** todas as telas do design ajustado (P3), feitas de uma vez, com o fluxo inteiro funcionando.
- **O que será feito:** Home, primeiro acesso e login, conversa com os cartões (RF12 a RF17), painel do roteiro
  (RF18), exportação (RF19), Meus roteiros (RF20) e Opções avançadas (RF11).
- **Regras do passo:** fiel ao design (regra 2.8), atribuições visíveis (RNF15).
- **Como testar sem a AWS:** o frontend roda localmente contra o backend local.
- **Pronto quando:** o fluxo Home → login → conversa → roteiro → exportar funciona localmente e bate com o design.

### P10 · Deploy

- **Quem faz:** **só a Ana.** O agente nunca executa nada deste passo.
- **Objetivo:** colocar a aplicação no ar na AWS e fazer a primeira compra real na Base Sepolia.
- **O que o agente prepara:** um roteiro com os comandos e a ordem, para a Ana executar:
  - `cdk bootstrap` e `cdk deploy`
  - chaves de API no Secrets Manager
  - convites no Cognito
  - endereço da carteira, abastecimento pelo faucet e primeira compra
- **Regras do passo:** deploy manual, nunca por CI/CD (RNF10). O agente só lê as saídas que a Ana colar no chat.
- **Pronto quando:** a aplicação está no ar e a primeira compra aparece confirmada no BaseScan.

### P11 · Evidências e README

- **Quem faz:** agente e Ana.
- **Objetivo:** documentar o projeto para alguém reproduzir tudo a partir de um clone limpo.
- **O que será feito no README:**
  - configurar e testar a partir de um clone limpo, o PR com a pipeline e os passos do deploy manual
  - as ofertas HTTP 402 das três rotas e uma compra confirmada na Base Sepolia, com o dado entregue
  - o teste do `401` sem token e o mesmo pedido com uma conta convidada, mostrando a tarefa em execução
  - a custódia da carteira, quem pode assinar, uma compra autorizada e uma bloqueada, e o teto configurado
    fora do chat
  - os três cenários com pedido, teto e resultado: compra útil (e quando o concorrente atende melhor),
    teto insuficiente (0,05 e 0,03) e dados gratuitos suficientes
  - a viabilidade econômica de um endpoint na Base Mainnet: dois volumes mensais, receita, custos do seller e
    do buyer separados, resultado e preço de equilíbrio, com fontes, região e hipóteses
- **Pronto quando:** a Ana revisou o README completo.

## 7. Futuro

Fora do escopo atual. Só entra com decisão da Ana.

- **Viator Full:** vaga e preço confirmados em tempo real no RF02 (exige aprovação e certificação da Viator).
- **Facilitador da CDP** e operação na Base Mainnet.
- **Open-Meteo pago,** se o projeto passar a ter uso comercial.
- **Pagamento humano via MetaMask** na mesma rota x402, com a página na AWS.
- **Transporte público** no RF03.
- **Outras plataformas de ingresso,** como Tiqets e GetYourGuide.

## 8. Erros aprendidos

Registre aqui todo problema que custou tempo, para não repetir. A linha mais nova fica em cima.

| Data       | O que aconteceu                                                     | Causa                                                                            | Como evitar                                                                        |
| ---------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 2026-12-12 | `eslint --fix` removeu casts que o teste precisava e quebrou o `tsc` | a regra `no-unnecessary-type-assertion` olha cada arquivo com tipos diferentes dos do teste | rodar `tsc` depois do `--fix`; se precisar, desligar a regra só no trecho, com o motivo |
| 2026-12-12 | teste com `fetch` falso chamou a URL errada                          | `archive-api.open-meteo.com` contém `api.open-meteo.com`; o primeiro trecho que bate vence | no `buscarFalso`, pôr o trecho mais específico primeiro                            |
| 2026-12-12 | o servidor local apagou o que a carga local tinha gravado            | cada processo guardava o estado em memória e regravava o arquivo inteiro         | o repositório em memória relê o arquivo quando a data de modificação muda           |
| 2026-12-12 | servidor local continuou rodando depois de parado                    | parar o `npx` não para o processo `node` filho                                   | rodar com `node --import tsx` e parar pelo PID do próprio processo                  |
| 2026-12-12 | Overpass com 502 "at capacity" e zero resultados para capitais       | instância pública sobrecarregada; busca por área do município pesada            | coordenadas da cidade pelo IBGE, busca `around:` e novas tentativas com espera     |
| 2026-12-12 | `npm install` falhou com `eslint@undefined` (ERESOLVE)               | a versão mais nova era recente demais e o `.npmrc` (`min-release-age`, hoje 7 dias) a recusa | escolher versões publicadas há mais de 7 dias (`npm view <pacote> time`)           |
| 2026-12-12 | `pr-hygiene` com "startup failure"                                  | o GitHub bloqueia `pull_request_target` em repositórios públicos                | usar `pull_request`                                                                |
| 2026-12-12 | check obrigatório parado em "Expected — Waiting"                    | o ruleset foi importado antes de o check rodar pela primeira vez                 | rodar o check num PR antes de torná-lo obrigatório                                 |
| 2026-12-12 | pre-commit, gitleaks e Semgrep bloqueados localmente                 | Smart App Control do Windows                                                     | validar com `python -m` e deixar gitleaks e Semgrep na CI                          |
| 2026-12-12 | consultas à API do GitHub falhando com 403                           | limite de requisições sem autenticação                                           | pedir um print à Ana ou usar o `gh` autenticado                                    |
