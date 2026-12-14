# Qual é o rolê?

Do "não sei o que fazer" ao rolê decidido, numa conversa: um agente que sugere lugares perto, conforme a hora, quem
vai e o tempo, e compra por x402 só a informação que muda a resposta. Requisitos em
[`docs/requisitos.md`](docs/requisitos.md).

> Se não está na pipeline, não é boa prática: é intenção.

Os portões de qualidade vêm antes do código: todo PR precisa passar por eles.
A base foi adaptada do repositório
[Workshops-Agentic-Payments-2026-02](https://github.com/gabrielmissio/Workshops-Agentic-Payments-2026-02).
O mapa completo de cada camada está em [`docs/pipeline.md`](docs/pipeline.md), e as instruções para agentes de
código estão no [`AGENTS.md`](AGENTS.md).

O código do produto (seller e buyer com x402) ainda vai ser escrito, passo a passo (seção 6 do `AGENTS.md`). Por
enquanto, o repositório tem o pipeline, a fundação TypeScript e os requisitos.

## Estrutura

```
.github/
  workflows/pr.yml          portão do PR: quality, semgrep, secrets, workflows, dependency-review
  workflows/pr-hygiene.yml  título do PR (Conventional Commits) e label de tamanho
  workflows/codeql.yml      CodeQL (TypeScript e Actions)
  dependabot.yml            npm e GitHub Actions, agrupados e com cooldown
  rulesets/main.json        regras da main como código (aplicar com scripts/apply-ruleset.sh)
  CODEOWNERS
  pull_request_template.md
.semgrep/                   regras próprias do Semgrep (IAM no CDK), com testes
packages/shared/            tipos e utilitários compartilhados (USDC e rede x402)
.pre-commit-config.yaml     camada local
docs/pipeline.md
```

## Começando

Requisitos: Node 24 (veja o [`.nvmrc`](.nvmrc)) e [uv](https://docs.astral.sh/uv/) para rodar o pre-commit e o
Semgrep.

```bash
npm ci                            # instala as dependências travadas no package-lock (sem scripts de instalação)
npm run check                     # formatação, lint, tipos e testes com cobertura: o mesmo que a CI

uvx pre-commit install            # instala os hooks de pre-commit e commit-msg
uvx pre-commit run --all-files    # roda tudo uma vez

uvx semgrep scan --metrics=off --config p/default --config .semgrep/
```

Configuração local: copie o [`.env.example`](.env.example) para `.env`. O `.env` nunca vai para o Git.

Os commits seguem o padrão [Conventional Commits](https://www.conventionalcommits.org/)
(`feat: ...`, `fix: ...`, `ci: ...`). O hook `commit-msg` confere isso localmente.
