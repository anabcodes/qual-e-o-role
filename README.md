# roteiro-de-viagens

> Se não está na pipeline, não é boa prática: é intenção.

Os portões de qualidade vêm antes do código: todo PR precisa passar por eles.
A base foi adaptada do repositório
[Workshops-Agentic-Payments-2026-02](https://github.com/gabrielmissio/Workshops-Agentic-Payments-2026-02).
O mapa completo de cada camada está em [`docs/pipeline.md`](docs/pipeline.md).

## Estrutura

```
.github/
  workflows/pr.yml          portão do PR: quality, infra, semgrep, secrets, workflows, dependency-review
  workflows/pr-hygiene.yml  título do PR (Conventional Commits) e label de tamanho
  workflows/codeql.yml      CodeQL (TypeScript e Actions)
  dependabot.yml            npm e GitHub Actions, agrupados e com cooldown
  rulesets/main.json        regras da main como código (aplicar com scripts/apply-ruleset.sh)
  CODEOWNERS
  pull_request_template.md
.pre-commit-config.yaml     camada local
.semgrep/                   regras próprias do Semgrep (IAM no CDK) e seus testes
apps/ services/ packages/   código TypeScript (npm workspaces)
infra/                      toda a AWS em CDK, com cdk-nag e testes de asserção
docs/                       requisitos e pipeline
AGENTS.md                   regras, arquitetura e passo a passo do projeto
```

## Começando

Requisitos: Node 24 ou mais novo (`.nvmrc`) e [uv](https://docs.astral.sh/uv/) para o pre-commit e o Semgrep.

```bash
npm ci                            # instala as dependências travadas no package-lock
cp .env.example .env              # preencha as chaves de API (nunca vai para o Git)
npm run check                     # o mesmo que a CI roda: formatação, lint, tipos e testes com cobertura
npm run synth                     # gera o CloudFormation em infra/cdk.out e roda o cdk-nag, sem falar com a AWS

uvx pre-commit install            # instala os hooks de pre-commit e commit-msg
uvx pre-commit run --all-files    # roda tudo uma vez

uvx semgrep scan --metrics=off --config p/default --config .semgrep/
```

Os commits seguem o padrão [Conventional Commits](https://www.conventionalcommits.org/)
(`feat: ...`, `fix: ...`, `ci: ...`). O hook `commit-msg` confere isso localmente.
