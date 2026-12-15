<div align="center">

# 📍 Qual é o rolê?

**Do “não sei o que fazer” ao rolê decidido, numa conversa. Um agente sugere poucos lugares bons e perto e compra
por x402 só a informação que muda a resposta, dentro de um teto por pedido.**

![AWS](https://img.shields.io/badge/AWS-us--east--1-FF9900?logo=amazonwebservices&logoColor=white)
![CDK](https://img.shields.io/badge/IaC-AWS%20CDK-E7157B?logo=amazonwebservices&logoColor=white)
![Bedrock](https://img.shields.io/badge/Bedrock-Claude%20Haiku%204.5-8A2BE2)
![x402](https://img.shields.io/badge/x402-v2%20·%20Base%20Sepolia-0052FF)
![TypeScript](https://img.shields.io/badge/TypeScript-Node%2024-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/Frontend-React%2019-61DAFB?logo=react&logoColor=black)

**🌐 [Abrir o app](https://main.d32kty6qw338rq.amplifyapp.com)** · acesso só por convite

</div>

---

## ✨ Visão geral

A pessoa diz o que está com vontade, ou que não sabe, e recebe até 5 lugares em Campo Grande (MS), com mapa, que
combinam com a hora, com quem vai e com o tempo:

> 🗨️ _"quero ver o pôr do sol hoje, a pé"_ → 🔎 busca grátis no banco de lugares → 💳 compra o **Guia** do parque e o
> **Clima e céu** → ✅ _"o Parque das Nações Indígenas, a 650 m; sem chuva até as 18h, pôr do sol às 18h41"_

> [!NOTE]
> **Os pagamentos são reais, em rede de teste.** Cada compra percorre o fluxo x402 v2 na **Base Sepolia** com
> USDC de teste e aparece no BaseScan. Nenhum dinheiro de verdade é usado.

**O que o projeto entrega:**

- 🛒 **Seller:** uma API com três rotas pagas por x402 (duas concorrentes e uma complementar) e um catálogo grátis
  com o preço, a cobertura e a atualização de cada oferta. Sem login: qualquer cliente x402 compra.
- 🤖 **Buyer:** um agente autônomo (Strands + Claude Haiku 4.5) que decide o que buscar, se vale comprar, o quê e
  quando parar. Não há sequência fixa no código.
- 💰 **Orçamento:** o app paga as compras, com duas travas só no backend: um teto por pedido (0,05 USDC, mudado
  só por quem administra, na tela ou na CLI) e uma cota por pessoa e por dia (0,30 USDC). O chat e o modelo não
  mudam nenhuma das duas.
- 🔐 **Carteira no KMS:** a chave privada nasce e fica no AWS KMS; só a role de pagamento assina, depois de validar
  rede, ativo, destinatário e valor contra o saldo.
- 🎟️ **Acesso por convite:** login no Cognito sem cadastro aberto; toda rota do buyer exige token.
- 🗳️ **Além do desafio:** conversas guardadas na conta, "Meus lugares" (Quero ir e Já fui) e votação do rolê por
  link público, sem conta.

---

## 📑 Sumário

- [Arquitetura](#️-arquitetura)
- [Rotas pagas e catálogo](#-rotas-pagas-e-catálogo)
- [Como avaliar e fazer o deploy](#-como-avaliar-e-fazer-o-deploy)
- [Carteira e orçamento](#-carteira-e-orçamento)
- [Evidências](#-evidências)
- [Cenários](#-cenários)
- [Viabilidade econômica](#-viabilidade-econômica)
- [Qualidade e pipeline](#-qualidade-e-pipeline)
- [Desenvolvimento com IA](#-desenvolvimento-com-ia)

---

## 🏗️ Arquitetura

```mermaid
flowchart TB
    U(["👤 Pessoa convidada"])
    G(["👥 Grupo, sem conta"])
    X(["🧾 Qualquer cliente x402"])

    WEB["💻 Site React + Vite<br/>Amplify Hosting ou localhost:5173"]
    COG["🔐 Cognito<br/>só por convite"]

    subgraph APIGW["🚪 API Gateway (HTTP API)"]
        RB["/tarefas, /config, /conversas…<br/>autorizador JWT do Cognito"]
        RS["/catalogo, /lugar/ficha,<br/>/lugar/guia, /clima-e-ceu<br/>públicas"]
        RV["/v/{id}<br/>votação pública"]
    end

    subgraph BUYER["🤖 Buyer"]
        LAPI["λ BuyerApi<br/>cria a tarefa (202)"]
        LAG["λ BuyerAgente<br/>Strands + ferramentas"]
        LPAG["λ BuyerPagamento<br/>valida e assina"]
    end

    BR["🧠 Bedrock<br/>Haiku 4.5 + Guardrail"]
    KMS["🔑 KMS<br/>secp256k1"]
    LSEL["λ SellerApi<br/>x402 v2"]
    FAC["🏦 Facilitador x402.org<br/>Base Sepolia"]
    FONTES["🌍 Wikidata · Wikipedia ·<br/>Commons · MET Norway"]

    subgraph DDB["🗄️ DynamoDB + S3"]
        T[("Tarefas")]
        O[("Orcamento")]
        C[("Conversas · MeusLugares<br/>· Votacoes")]
        K[("Cache")]
        S3[("S3: arquivo da cidade")]
    end

    U --> WEB
    WEB -.->|login SRP| COG
    WEB -->|token| RB
    G --> RV
    X --> RS
    RB -.->|valida o JWT| COG
    RB --> LAPI
    RV --> LAPI
    LAPI -->|assíncrono| LAG
    LAG --> BR
    LAG -->|"{ tarefaId, url }"| LPAG
    LPAG -->|kms:Sign| KMS
    LPAG -->|pagamento x402| RS
    RS --> LSEL
    LSEL --> FAC
    LSEL --> FONTES
    LSEL --> K
    LAPI --> T & C
    LAG --> T & S3
    LPAG --> O

    classDef front fill:#fff1ea,stroke:#ff5c34,color:#221b3a
    classDef auth fill:#f1eefb,stroke:#4a3f8f,color:#221b3a
    classDef api fill:#e6f0ff,stroke:#3b82f6,color:#221b3a
    classDef buyer fill:#fff4d6,stroke:#ffc21a,color:#221b3a
    classDef dados fill:#dff0e3,stroke:#2f7a4d,color:#221b3a
    class WEB front
    class COG,KMS auth
    class RB,RS,RV api
    class LAPI,LAG,LPAG,LSEL,BR buyer
    class T,O,C,K,S3 dados
```

| Etapa | O que acontece |
| --- | --- |
| 1. Login | O site entra no **Cognito** (SRP), sem cadastro aberto. |
| 2. Pedido | `POST /tarefas` passa pelo **autorizador JWT** do API Gateway. Sem token: **401**, e a Lambda nem roda. Com token: a api grava a tarefa e responde **202** com o id. |
| 3. Agente | A Lambda do agente roda assíncrona (o API Gateway corta em 30 s). O **Haiku 4.5**, com o **Guardrail**, escolhe as ferramentas: buscas grátis no arquivo da cidade, o catálogo e as compras. |
| 4. Compra | A ferramenta paga só manda `{ tarefaId, url }` para a **Lambda de pagamento**. Ela lê a oferta 402, valida tudo contra o teto, reserva, assina no **KMS** e paga o **seller**, que liquida pelo **facilitador**. |
| 5. Resposta | O código monta a lista de compras, os bloqueios e o total; o site consulta `GET /tarefas/{id}` até terminar. |

**Stack:** TypeScript em tudo (monorepo com npm workspaces) · React 19 + Vite + MapLibre/OpenFreeMap · Lambda
Node 24 (Arm) · API Gateway HTTP API · DynamoDB · S3 · KMS · Cognito · Bedrock · AWS CDK com cdk-nag · Vitest.

```
apps/web/          site (React)
services/seller/   API das rotas pagas e do catálogo
services/buyer/    API do buyer, agente, carteira, conversas, votação
packages/shared/   USDC e rede x402 compartilhados
infra/             CDK (um stack, QualEORole, em us-east-1)
docs/              requisitos e pipeline
```

---

## 🛒 Rotas pagas e catálogo

A **Ficha** e o **Guia** concorrem: os dois respondem "que lugar é esse?". A Ficha é mais barata e cobre mais
lugares; o Guia é mais rico, mas só existe para lugares conhecidos. O **Clima e céu** é a informação complementar.

| Rota | Preço (USDC de teste) | O que entrega | Cobertura | Atualização |
| --- | --- | --- | --- | --- |
| `GET /lugar/ficha?nome&lat&lon` | 0,01 | ficha do Wikidata: o que é, desde quando, patrimônio, site e foto | ampla: qualquer lugar com item no Wikidata | na hora |
| `GET /lugar/guia?nome&lat&lon` | 0,03 | resumo da Wikipedia e até 3 fotos do Commons, com autor e licença | estreita: só lugares com artigo | na hora |
| `GET /clima-e-ceu?lat&lon` | 0,02 | chuva e temperatura por hora (12 h), pôr do sol e lua, da MET Norway | qualquer coordenada | pelo `Expires` da MET Norway |
| `GET /catalogo` | grátis | as três ofertas acima, com preço, rede, ativo e destinatário | — | — |

- **Sem pagamento:** `402` com a oferta no cabeçalho `PAYMENT-REQUIRED` (x402 v2, `eip155:84532`, USDC
  `0x036CbD53842c5426634e7929541eC2318f3dCF7e`).
- **Sem o dado na fonte:** `404`, sem liquidar o pagamento. Nada é inventado.
- **Fontes e termos:** lidos antes de integrar; todas permitem uso comercial e cobrar pelo dado entregue
  ([requisitos, seção 5](docs/requisitos.md#5-fontes-e-termos-de-uso)).

---

## 🚀 Como avaliar e fazer o deploy

| Cenário | Para quem | Conta AWS? |
| --- | --- | --- |
| [**A. Avaliar o projeto**](#a-avaliar-o-projeto) | usar o app que já está no ar, pelo navegador | ❌ nada a instalar |
| [**B. Rodar e testar do zero**](#b-rodar-e-testar-a-partir-de-um-clone-limpo) | conferir o código e os testes, sem AWS | ❌ só Node |
| [**C. Deploy na sua conta**](#c-deploy-manual-na-sua-conta) | recriar toda a infraestrutura | ✅ a sua |

> [!IMPORTANT]
> **O deploy é sempre manual**, pelo terminal, com o CDK. A CI só roda lint, testes, segurança e o `cdk synth`;
> nenhum workflow tem credencial da AWS.

### A. Avaliar o projeto

O app está no ar, no **Amplify Hosting**, e fala com a API na AWS. Não precisa clonar nem instalar nada.

**1. Peça um convite** abrindo uma [issue](https://github.com/anabcodes/qual-e-o-role/issues/new) com o e-mail
que vai usar (ou pelo canal da avaliação). Chega por e-mail uma senha temporária, que vale 3 dias.

**2. Abra <https://main.d32kty6qw338rq.amplifyapp.com>**, entre com o convite e crie a senha nova (12
caracteres, com maiúscula, minúscula, número e símbolo). Permita a localização, ou escolha um ponto em Campo
Grande no "Mudar": é a cidade coberta.

<details>
<summary>Rodar o site na sua máquina, contra a mesma API</summary>

```bash
npm ci
npm run dev:aws -w apps/web   # http://localhost:5173
```

O `dev:aws` usa o [`apps/web/public/config.aws.json`](apps/web/public/config.aws.json), que já vem no
repositório com a API e o login publicados. Use exatamente `http://localhost:5173`: é a única origem local que
o CORS da API aceita.

> 🔒 **Não são segredos:** são os ids que todo site com Cognito entrega ao navegador (o cliente é público, sem
> secret). Sem um convite, levam só ao login e a respostas `401`.

</details>

### B. Rodar e testar a partir de um clone limpo

Pré-requisito: **Node 24** ([`.nvmrc`](.nvmrc)).

```bash
git clone https://github.com/anabcodes/qual-e-o-role.git && cd qual-e-o-role
npm ci            # instala o que está travado no package-lock, sem scripts de instalação
npm run check     # formatação, lint, tipos e testes com cobertura ≥ 80%: o mesmo que a CI
npm run synth     # gera o CloudFormation com o cdk-nag, sem falar com a AWS
```

Para ver o seller de verdade na sua máquina (consulta as fontes reais, mas não liquida nada):

```bash
cp .env.example .env              # e ponha um contato real no CONTATO_USER_AGENT
npm run local -w services/seller  # http://localhost:4021
curl -i "http://localhost:4021/catalogo"
curl -i "http://localhost:4021/clima-e-ceu?lat=-20.4537&lon=-54.5736"   # 402 com a oferta
```

O fluxo completo local (seller, buyer e site com um login local) existe para desenvolvimento, mas o agente chama o
Bedrock: ele precisa de credenciais da AWS ([`AGENTS.md`](AGENTS.md), P10).

### C. Deploy manual na sua conta

**Pré-requisitos:** AWS CLI v2 com um perfil (SSO ou `aws configure`), Node 24, acesso ao **Claude Haiku 4.5** no
Bedrock em `us-east-1` e um endereço `0x…` para **receber** os pagamentos (ex.: uma conta da MetaMask).

```bash
aws sso login --profile <perfil> && export AWS_PROFILE=<perfil> AWS_REGION=us-east-1
cd infra
npx cdk bootstrap -c sellerPayTo=0x<recebedor> -c contatoUserAgent=<seu contato>   # só na primeira vez
npx cdk deploy    -c sellerPayTo=0x<recebedor> -c contatoUserAgent=<seu contato>   # ~10 min, stack QualEORole
```

O `sellerPayTo` e o contato do User-Agent (exigido pela MET Norway e pela Wikimedia) existem só no comando: o
deploy recusa seguir sem eles. Depois do deploy:

| Passo | Comando |
| --- | --- |
| Convidar alguém | `aws cognito-idp admin-create-user --user-pool-id <UserPoolId> --username <e-mail> --user-attributes Name=email,Value=<e-mail> Name=email_verified,Value=true "Name=name,Value=<nome>"` |
| Endereço da carteira do buyer | `CHAVE_CARTEIRA_ID=<ChaveCarteiraId> npm run endereco -w services/buyer` |
| USDC de teste | [faucet da Circle](https://faucet.circle.com/): **USDC**, **Base Sepolia**, endereço do buyer. O buyer não precisa de ETH: o facilitador paga o gás. |
| Teto fora do chat | `TABELA_ORCAMENTO=<TabelaOrcamento> npm run teto -w services/buyer -- 0.03` |
| Cota diária por pessoa | `TABELA_ORCAMENTO=<TabelaOrcamento> npm run cota -w services/buyer -- 0.30` |
| Teto pela tela (admin) | `aws cognito-idp admin-add-user-to-group --user-pool-id <UserPoolId> --username <e-mail> --group-name admin` |
| Site local | copiar a saída `ConfigLocal` para `apps/web/public/config.aws.json` e `npm run dev:aws -w apps/web` |
| Site no ar (Amplify) | `npm run build:aws -w apps/web` e `AMPLIFY_APP_ID=<AmplifyAppId> npm run publicar-site -w infra` |

O site no ar usa o **Amplify Hosting** sem Git: o deploy ganha `-c amplify=true -c apiUrl=<ApiUrl>` (a saída
`ApiUrl` de um deploy anterior), e o build sobe à mão, num zip, sem minutos de build. O Amplify cuida da
própria distribuição, então não precisa de permissão de CloudFront, e o custo é só o espaço e o tráfego do site
(centavos por mês neste uso). Com o `apiUrl`, o Amplify repassa `/v/*` para a API, e o link da votação fica no
domínio do site. Com permissão para o CloudFront, `-c cloudfront=true` cria em vez disso o bucket do site e a
distribuição, e o CORS passa a aceitar esse domínio. Para remover: `npx cdk destroy`. A chave KMS, o User Pool e as tabelas de tarefas,
orçamento, conversas e lugares ficam **retidos de propósito**, para não perder a carteira nem dados por engano.

---

## 💰 Carteira e orçamento

### Custódia e quem pode assinar

| | |
| --- | --- |
| **Chave** | KMS `ECC_SECG_P256K1`, uso `SIGN_VERIFY`. A chave privada nunca sai do KMS: não há variável de ambiente, arquivo, prompt nem log com ela. |
| **Endereço** | derivado da chave pública (`kms:GetPublicKey`); a assinatura EIP-712 sai do KMS com `s` baixo e `v` recuperado ([`kms.ts`](services/buyer/src/carteira/kms.ts)). |
| **Quem assina** | só a role `RolePagamento`, da Lambda `BuyerPagamento`. A política da **própria chave** nega `kms:Sign` a qualquer outra identidade, inclusive a quem administra a conta ([`carteira.ts`](infra/lib/carteira.ts)). A conta continua dona da chave (o padrão da AWS, para ela nunca ficar sem dono): para outra identidade assinar, alguém precisaria antes trocar a política com `kms:PutKeyPolicy`, o que fica registrado. |
| **Auditoria** | toda chamada `Sign` e toda mudança na política da chave (`PutKeyPolicy`) ficam no CloudTrail; cada compra fica na tabela `Orcamento`, com reserva, confirmação ou liberação e o hash da transação. |

| Role (Lambda) | Pode | Não pode |
| --- | --- | --- |
| `BuyerPagamento` | `kms:Sign` e `GetPublicKey` na chave; ler e gravar o `Orcamento` | chamar o Bedrock, ler tarefas ou conversas |
| `BuyerAgente` | Bedrock (só o Haiku e o Guardrail configurados); invocar a de pagamento; tarefas; ler o `Orcamento` | assinar; mudar o teto |
| `BuyerApi` | tarefas, conversas, lugares, votações, `Orcamento` (abrir o pedido, ler a cota e, para o grupo `admin`, o teto); invocar o agente; `kms:GetPublicKey` | assinar |
| `SellerApi` | tabela `Cache` | tudo do buyer |

### O que é garantido em código, e não pelo modelo

```mermaid
flowchart LR
    A["🤖 Agente pede<br/>{ tarefaId, url }"] --> B{"url de um<br/>seller permitido?"}
    B -- não --> X["⛔ bloqueado"]
    B -- sim --> C["📄 lê a oferta 402"]
    C --> D{"rede Base Sepolia,<br/>ativo USDC,<br/>destinatário certo?"}
    D -- não --> X
    D -- sim --> E{"valor ≤ saldo?<br/>teto − confirmados<br/>− reservas pendentes"}
    E -- não --> X
    E -- sim --> Q{"cabe na cota<br/>de hoje da pessoa?"}
    Q -- não --> X
    Q -- sim --> F["🔒 reserva no saldo e na cota<br/>(uma escrita, tudo ou nada)"] --> G["🔑 assina no KMS<br/>e paga"]
    G --> H["✅ confirma com o<br/>recibo de liquidação"]
```

- **Quem paga é o app.** A carteira é uma só, então as travas são do operador, e não de cada pessoa:
  - **teto por pedido** (cada mensagem é uma tarefa), copiado do backend na hora de criar a tarefa: padrão 0,05,
    zero desliga as compras. Muda pela CLI (até 1) ou pelas "Opções avançadas" (de 0 a 0,05), só para quem está
    no grupo `admin` do Cognito; para as outras contas, a api responde `403`;
  - **cota por pessoa e por dia**: 0,30 USDC por padrão, pela CLI. Soma as compras de todos os pedidos da pessoa
    no dia (de Campo Grande) e impede que uma conta gaste a parte das outras. Toda pessoa vê nas "Opções
    avançadas" quanto já usou e quanto resta.
- **A Lambda de pagamento aceita só `{ tarefaId, url }`.** O modelo não tem como mandar um teto, um valor ou um
  destinatário.
- **Bloqueado não é erro:** a ferramenta devolve "bloqueado" com o motivo, nada é assinado, e o agente replaneja.
- **Reserva pendente:** se o seller não responde depois do pagamento, não dá para saber se ele liquidou. A reserva
  fica pendente e continua contando no saldo daquele pedido. Para resolver, confira o endereço do buyer no
  [BaseScan](https://sepolia.basescan.org/): sem a transação, a reserva pode ser liberada à mão na tabela
  `Orcamento`.
- **Limites do agente:** 16 chamadas de ferramentas, 12 turnos e 1 pergunta por pedido.
- **Escopo:** prompt de sistema + **Bedrock Guardrails** (tópicos negados, ataque ao prompt e filtros de conteúdo)
  + só ferramentas do produto. Fora do escopo: recusa padrão e gasto zero.

---

## 📸 Evidências

> Registros do deploy real em `us-east-1`, em 15/12/2026 (horários em UTC). As capturas ficam em
> [`docs/evidencias/`](docs/evidencias/).

### Integração x402: as ofertas HTTP 402

```bash
API=https://jys0oqqjq4.execute-api.us-east-1.amazonaws.com
curl -si "$API/lugar/ficha?nome=Parque%20das%20Na%C3%A7%C3%B5es%20Ind%C3%ADgenas&lat=-20.4537&lon=-54.5736"
curl -si "$API/lugar/guia?nome=Parque%20das%20Na%C3%A7%C3%B5es%20Ind%C3%ADgenas&lat=-20.4537&lon=-54.5736"
curl -si "$API/clima-e-ceu?lat=-20.4537&lon=-54.5736"
```

As três rotas responderam `HTTP/1.1 402 Payment Required` (16h12). O cabeçalho `PAYMENT-REQUIRED`, decodificado
(base64 → JSON), traz a oferta de cada uma:

| Rota | x402 | Rede | Valor (unidades de USDC) | Ativo | Recebedor |
| --- | --- | --- | --- | --- | --- |
| `GET /lugar/ficha` | v2, `exact` | `eip155:84532` (Base Sepolia) | `10000` = **0,01** | USDC `0x036C…CF7e` | `0x96d0…B3De` |
| `GET /lugar/guia` | v2, `exact` | `eip155:84532` | `30000` = **0,03** | USDC `0x036C…CF7e` | `0x96d0…B3De` |
| `GET /clima-e-ceu` | v2, `exact` | `eip155:84532` | `20000` = **0,02** | USDC `0x036C…CF7e` | `0x96d0…B3De` |

### Compra confirmada na Base Sepolia

No pedido _"Quero ver o pôr do sol hoje com meu namorado, a pé"_, o agente comprou o **Clima e céu** (0,02). A
transação [`0xfdd0…4ac8`](https://sepolia.basescan.org/tx/0xfdd0150c3b3afd52fce321143912aa3d16d5853f9cf3305e17de5a9ef3d14ac8)
foi confirmada às 16h18 (**Success**): 0,02 USDC da carteira do buyer (`0xd407…f1bf`) para o seller. O dado
entregue aparece na resposta: _"Chuva prevista entre 12h e 23h"_, com a previsão hora a hora da MET Norway.

| Resposta com a compra | A transação no BaseScan |
| --- | --- |
| ![Resposta com o Clima e céu comprado](docs/evidencias/01-compra-util.png) | ![Transação confirmada no BaseScan](docs/evidencias/02-basescan.png) |

### Teste de acesso

```bash
# 1. Contagem das tarefas e das compras, antes.
aws dynamodb scan --table-name <TabelaTarefas> --select COUNT --query Count
aws dynamodb scan --table-name <TabelaOrcamento> --select COUNT --query Count

# 2. Sem token.
curl -si -X POST "$API/tarefas" -H 'content-type: application/json' -d '{"mensagem":"um bar perto"}'

# 3. A mesma contagem, depois: tem que ser igual.

# 4. Com o token de uma conta convidada (copiado do cabeçalho Authorization no navegador).
curl -s -X POST "$API/tarefas" -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"mensagem":"um bar perto","texto":"um bar perto","posicao":{"lat":-20.4537,"lon":-54.5736}}'
```

Sem token, a resposta é `HTTP/1.1 401 Unauthorized`, com `www-authenticate: Bearer` e `{"message":"Unauthorized"}`.
Quem barra é o autorizador JWT do API Gateway, **antes** de a Lambda rodar: não há como criar tarefa nem iniciar
compra. A Lambda ainda confere o token de novo (`aws-jwt-verify`), e os testes cobrem o `401` sem nada gravado.

Resultado (16h35):

| Passo | Resposta |
| --- | --- |
| 1. Antes | 60 tarefas e 81 registros de orçamento |
| 2. Sem token | `HTTP/1.1 401 Unauthorized` · `{"message":"Unauthorized"}` |
| 3. Depois | 60 tarefas e 81 registros de orçamento: **nada foi criado** |
| 4. Com token | a tarefa criada e rodando: `{"id":"f889115a-…","conversaId":"6ba4a3c0-…","estado":"em_andamento"}` |

### Carteira e orçamento

- **Custódia e quem assina:** a chave da carteira fica no KMS e só a role de pagamento tem `kms:Sign` (veja
  [Carteira e orçamento](#-carteira-e-orçamento)).
- **Teto configurado fora do chat**, pela CLI, antes do pedido do teto insuficiente:

  ```text
  $ npm run teto -w services/buyer -- 0.03
  Teto por tarefa: 0.03 USDC de teste.
  ```

- **Compra autorizada:** o Clima e céu (0,02), confirmado no BaseScan (acima).
- **Compra bloqueada:** o Guia (0,03), barrado antes da assinatura, no cenário do teto insuficiente (abaixo): _"Teto
  insuficiente: a compra custa 0.03 USDC e o saldo da tarefa é 0.01 USDC."_ Ela não tem transação: nada foi
  assinado.

---

## 🧪 Cenários

Todos em Campo Grande, partindo do Parque das Nações Indígenas ("Mudar" no cabeçalho), numa conversa nova, com o
teto configurado **fora do chat** (`npm run teto` ou "Opções avançadas") antes do pedido.

| Cenário | Pedido | Teto | Resultado | Evidência |
| --- | --- | --- | --- | --- |
| 🟢 Compra útil | "Quero ver o pôr do sol hoje com meu namorado, a pé" | 0,05 | Compra o **Clima e céu** (0,02). A chuva prevista entre 12h e 23h muda a resposta: o agente indica o horário do pôr do sol e o parque a 10 m. Gasto 0,02. | [print](docs/evidencias/01-compra-util.png) |
| 🟡 Teto insuficiente | "Quero ver o pôr do sol hoje no Parque das Nações Indígenas, a pé. Me conta o que tem no parque, com fotos, e se vai chover." | 0,03 | Compra o **Clima e céu** (0,02) e tenta o **Guia** (0,03), que é **bloqueado antes da assinatura**: sobrou 0,01. O agente responde com o que tem. Gasto 0,02. | [print](docs/evidencias/03-teto-insuficiente.png) |
| ⚪ Dados gratuitos suficientes | "Quero jogar boliche com os amigos hoje à noite, vamos de carro" | 0,05 | Responde só com a busca grátis no banco de lugares (dois boliches, com endereço) e mostra _"Nada foi comprado nesse pedido."_ Gasto **zero**. | [print](docs/evidencias/04-gratis.png) |

**Quando o concorrente atende melhor:** a Ficha (0,01, Wikidata) e o Guia (0,03, Wikipedia e fotos) vendem
informação sobre o mesmo lugar. Para um lugar conhecido, como o Parque das Nações Indígenas, o Guia é a compra
certa, porque traz o resumo e as fotos. Trocando o lugar por um de bairro, um bar, por exemplo, que não tem artigo
na Wikipedia, o Guia não atende, e a **Ficha** passa a ser a melhor compra: mais barata e com cobertura maior. Com
pouco teto sobrando (0,01 ou 0,02), a Ficha também é a única que cabe.

| Teto insuficiente | Dados gratuitos suficientes |
| --- | --- |
| ![Guia bloqueado pelo teto](docs/evidencias/03-teto-insuficiente.png) | ![Resposta sem compras](docs/evidencias/04-gratis.png) |

--- | --- |
| ![Compra útil](docs/evidencias/01-compra-util.png) | ![Teto insuficiente](docs/evidencias/03-teto-insuficiente.png) |
| ![Dados gratuitos suficientes](docs/evidencias/04-gratis.png) | |

---

## 📊 Viabilidade econômica

Simulação de **um endpoint, o `GET /clima-e-ceu`, na Base Mainnet**, a **0,02 USDC** por consulta, em
`us-east-1`. Preços consultados em 15/12/2026.

**Hipóteses**

- 1 USDC = US$ 1. Volumes: **1.000** e **100.000** consultas pagas por mês (o primeiro cabe na franquia do
  facilitador; o segundo, não).
- Liquidação pelo **facilitador CDP**: 1.000 liquidações grátis por mês e US$ 0,001 por liquidação depois. O
  facilitador paga o gás, então nem o seller nem o buyer têm gás.
- Nível gratuito da AWS **ignorado** (a conta pode já usá-lo): conta conservadora.
- Lambdas Arm; o seller com 256 MB e cerca de 1,5 s por consulta paga (verificar, buscar na MET Norway e liquidar)
  e 0,1 s pela oferta 402. A MET Norway é grátis.
- Buyer: um pedido com uma compra. Tokens do primeiro pedido medido no log `uso_do_modelo` (3 chamadas ao modelo,
  9.188 tokens lidos do cache, 5.277 gravados e 15 de entrada cheia), mais **1.000 de saída (estimado)**. O
  Guardrail avalia a mensagem nova (1 unidade de texto) e a saída de cada chamada ao modelo (3 unidades).

### Seller: custo por consulta

| Item | Conta | US$ por consulta |
| --- | --- | --- |
| API Gateway (HTTP API) | 2 requisições × US$ 1,00/milhão | 0,000002 |
| Lambda: requisições | 2 × US$ 0,20/milhão | 0,0000004 |
| Lambda: computação | 0,25 GB × 1,6 s × US$ 0,0000133334/GB-s | 0,0000053 |
| DynamoDB (cache) | 1 leitura × US$ 0,125/milhão + 1 escrita × US$ 0,625/milhão | 0,0000008 |
| **AWS, total** | | **≈ 0,0000085** |
| Dados (MET Norway) | grátis, com crédito | 0 |
| Liquidação (CDP) | 0 até 1.000/mês; depois US$ 0,001 | 0 ou 0,001 |

### Seller: resultado mensal

| | 1.000 consultas | 100.000 consultas |
| --- | --- | --- |
| Receita (0,02 USDC) | US$ 20,00 | US$ 2.000,00 |
| Liquidação CDP | US$ 0,00 | 99.000 × 0,001 = US$ 99,00 |
| AWS | US$ 0,01 | US$ 0,85 |
| **Resultado** | **+ US$ 19,99** | **+ US$ 1.900,15** |
| **Preço de equilíbrio** | **≈ US$ 0,00001** por consulta | **≈ US$ 0,0010** por consulta |

O seller não tem custo fixo (tudo é serverless e a fonte é grátis), então ele dá lucro desde a primeira venda. O
preço de equilíbrio é quase todo a taxa do facilitador. Com liquidação própria, o custo seria o gás da Base: a
documentação estima cerca de US$ 0,002 de execução na L2 para 200 mil gás (com ETH a US$ 2.000), e uma
transferência de USDC usa bem menos, mais a taxa de dados da L1.

### Buyer: custo por pedido com uma compra

| Item | Conta | US$ por pedido |
| --- | --- | --- |
| Consulta paga | Clima e céu | 0,0200 |
| Inferência: cache lido | 9.188 × US$ 0,11/milhão | 0,0010 |
| Inferência: cache gravado | 5.277 × US$ 1,375/milhão | 0,0073 |
| Inferência: saída | 1.000 × US$ 5,50/milhão | 0,0055 |
| Guardrail | 4 unidades × (US$ 0,15 + 0,15 + 0,08)/mil | 0,0015 |
| Lambdas (agente 1 GB × 20 s; pagamento) | ≈ 20 GB-s × US$ 0,0000133334 | 0,0003 |
| Custódia: `kms:Sign` | US$ 0,15 por 10 mil (ECC, fora da franquia) | 0,000015 |
| **Total variável** | | **≈ 0,0356** |
| Custódia: chave KMS | US$ 1/mês, fixo | — |

| | 1.000 pedidos | 100.000 pedidos |
| --- | --- | --- |
| Consultas pagas | US$ 20,00 | US$ 2.000,00 |
| Inferência, Guardrail e Lambdas | US$ 15,60 | US$ 1.560,00 |
| Custódia (chave + assinaturas) | US$ 1,02 | US$ 2,50 |
| **Custo do buyer** | **US$ 36,62** | **US$ 3.562,50** |

**Leitura:**

- **Seller:** viável desde a primeira venda; o preço de equilíbrio é quase só a taxa do facilitador.
- **Buyer:** decidir a compra custa quase tanto quanto o dado (≈ US$ 0,015 de modelo e Guardrail, contra 0,02 da
  consulta). O cache do prompt já corta a maior parte da entrada; o próximo ganho está em menos chamadas ao modelo.
- **Risco do operador:** como o app paga, o gasto do buyer cresce com o uso. A cota diária limita o pior caso a
  0,30 USDC de compras por pessoa por dia (mais a inferência), o que deixa o custo previsível por convite.

**Fontes:** [facilitador CDP](https://docs.cdp.coinbase.com/x402/core-concepts/facilitator) ·
[taxas da Base](https://docs.base.org/base-chain/network-information/network-fees) ·
[KMS](https://aws.amazon.com/kms/pricing/) · [Lambda](https://aws.amazon.com/lambda/pricing/) ·
[API Gateway](https://aws.amazon.com/api-gateway/pricing/) ·
[DynamoDB on-demand](https://aws.amazon.com/dynamodb/pricing/on-demand/) ·
[Bedrock e Guardrails](https://aws.amazon.com/bedrock/pricing/). O preço do Haiku 4.5 no perfil `us.` (US$ 1,10
de entrada, 5,50 de saída, 0,11 de cache lido e 1,375 de cache gravado por milhão) é o do perfil geográfico, 10%
acima do global (US$ 1/5).

---

## ✅ Qualidade e pipeline

> Se não está na pipeline, não é boa prática: é intenção.

| Job (obrigatório no PR) | O que faz |
| --- | --- |
| `quality` | Prettier, ESLint (`strictTypeChecked`), `tsc` estrito e Vitest com cobertura ≥ 80% (hoje ~96%, 478 testes) |
| `infra` | `cdk synth` com o **cdk-nag** e testes de asserção nas variantes local, Amplify e CloudFront |
| `semgrep` | regras padrão e regras próprias de IAM no CDK ([`.semgrep/`](.semgrep/)) |
| `secrets` | gitleaks |
| `workflows` | zizmor nos workflows (Actions fixadas por SHA, permissões mínimas) |
| `dependency-review` | dependências novas com vulnerabilidade ou licença barrada |

Exemplo de PR com todos os jobs verdes: [#26](https://github.com/anabcodes/qual-e-o-role/pull/26).

Mais: CodeQL, Dependabot com cooldown, título do PR em Conventional Commits, `squash merge` na `main` e
`min-release-age` de 7 dias no npm. Testes **sem AWS de verdade**: `aws-sdk-client-mock`, Bedrock com um modelo
roteirizado, Cognito e KMS com chaves geradas na memória. Detalhes em [`docs/pipeline.md`](docs/pipeline.md).

---

## 🤖 Desenvolvimento com IA

O projeto foi feito com o **Claude Code**, comigo no controle: escolhendo cada passo, decidindo e revisando antes
de seguir. A base é o [**`AGENTS.md`**](AGENTS.md), o contexto que qualquer agente (ou pessoa) lê para continuar o
projeto sem depender de uma conversa.

```mermaid
flowchart LR
    A["👩‍💻 Peço um passo<br/>(P1…P12, M1…M13)"] --> B["🌿 Branch nova<br/>a partir da main"]
    B --> C["⚙️ Agente implementa<br/>e roda o check"]
    C --> D["🔍 Reviso e<br/>autorizo o PR"]
    D --> E["🚀 Eu faço<br/>o deploy"]
    E --> F["📝 Pendências e<br/>erros registrados"]
    F --> A
```

| Prática | Como apareceu |
| --- | --- |
| 📜 **Regras explícitas** | o agente não faz commit, push ou PR sem permissão naquele momento, nunca roda nada contra a AWS, não lê o `.env` e nunca vê a chave da carteira |
| 📄 **Termos antes do código** | cada fonte de dados teve a licença lida antes da integração; uma fonte central saiu porque proibia revender o dado |
| 🚫 **A IA nunca inventa** | o que o app mostra vem de uma fonte, com horário; mocks só nos testes |
| 🎨 **Design como fonte de verdade** | as telas seguem um artefato de design; cada divergência vira uma pendência |
| 🧠 **Erros aprendidos** | cerca de 30 lições registradas (ex.: o CloudFormation atualizou o estágio antes das rotas e travou o rollback) |
| 🏷️ **Transparência** | os commits feitos com o agente levam `Co-Authored-By: Claude` |

> 💡 A IA acelerou a escrita do código; a engenharia (o que fazer, em que ordem, com que limites e como validar)
> ficou comigo.
