# roteiro-de-viagens

> Se não está na pipeline, não é boa prática: é intenção.

Os portões de qualidade vêm antes do código: todo PR precisa passar por eles.
A base foi adaptada do repositório
[Workshops-Agentic-Payments-2026-02](https://github.com/gabrielmissio/Workshops-Agentic-Payments-2026-02).
O mapa completo de cada camada está em [`docs/pipeline.md`](docs/pipeline.md).

## Estrutura

```
.github/
  workflows/pr.yml          portão do PR: semgrep, secrets, workflows, dependency-review
  workflows/pr-hygiene.yml  título do PR (Conventional Commits) e label de tamanho
  workflows/codeql.yml      CodeQL (Actions; a linguagem entra depois)
  dependabot.yml            GitHub Actions, agrupado e com cooldown
  rulesets/main.json        regras da main como código (aplicar com scripts/apply-ruleset.sh)
  CODEOWNERS
  pull_request_template.md
.pre-commit-config.yaml     camada local
docs/pipeline.md
```

## Começando

Requisitos: [uv](https://docs.astral.sh/uv/) para rodar o pre-commit e o Semgrep.

```bash
uvx pre-commit install            # instala os hooks de pre-commit e commit-msg
uvx pre-commit run --all-files    # roda tudo uma vez

uvx semgrep scan --metrics=off --config p/default
```

Os commits seguem o padrão [Conventional Commits](https://www.conventionalcommits.org/)
(`feat: ...`, `fix: ...`, `ci: ...`). O hook `commit-msg` confere isso localmente.
