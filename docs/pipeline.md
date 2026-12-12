# A pipeline é a arquitetura: onde cada camada vive neste repositório

Adaptado de [Workshops-Agentic-Payments-2026-02](https://github.com/gabrielmissio/Workshops-Agentic-Payments-2026-02).
A stack ainda não foi definida, então aqui está só a base que não depende de linguagem.
As camadas marcadas como *quando houver stack* entram junto com o código.

| Camada                       | O que garante                                          | Onde está                                                                                    |
| ---------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| 1 · Local                    | YAML/JSON válidos, segredos, mensagem de commit, workflows, antes do push | [`.pre-commit-config.yaml`](../.pre-commit-config.yaml), [`.editorconfig`](../.editorconfig) |
| 2 · Portão do PR             | lint, tipos, testes com cobertura                       | *quando houver stack*: job `quality` em [`pr.yml`](../.github/workflows/pr.yml)              |
| 2 · Título do PR             | Conventional Commits                                   | [`pr-hygiene.yml`](../.github/workflows/pr-hygiene.yml) job `pr-title`                       |
| 2 · Tamanho do PR            | label `size/*`, só aviso                               | [`pr-hygiene.yml`](../.github/workflows/pr-hygiene.yml) job `pr-size`                        |
| 2 · Regras de merge          | checks obrigatórios, 1 aprovação, CODEOWNERS, squash   | [`rulesets/main.json`](../.github/rulesets/main.json), [`CODEOWNERS`](../.github/CODEOWNERS) |
| 3A · Dependências            | PRs agrupados, cooldown, security imediato             | [`dependabot.yml`](../.github/dependabot.yml), job `dependency-review`                       |
| 3C · SAST                    | Semgrep em todo PR, CodeQL                             | job `semgrep`, [`codeql.yml`](../.github/workflows/codeql.yml)                               |
| 3C · Segredos                | gitleaks local e na CI                                 | pre-commit `gitleaks`, job `secrets`                                                         |
| CI como superfície de ataque | actions por SHA, permissões mínimas, sem injeção       | job `workflows` (zizmor), `permissions:` em cada workflow                                    |
| 4 · Review                   | humano, guiado pelo template                           | [`pull_request_template.md`](../.github/pull_request_template.md)                            |

## Checks obrigatórios

Os nomes abaixo são os `context` exigidos pelo ruleset. Renomear um job quebra o merge: mude os dois juntos.

| Check               | Ferramenta                                  | Bloqueia?             |
| ------------------- | ------------------------------------------- | --------------------- |
| `semgrep`           | `p/default`                                 | Só severidade `ERROR` |
| `secrets`           | gitleaks no histórico                       | Sim                   |
| `workflows`         | zizmor                                      | Sim                   |
| `dependency-review` | dependência nova com vulnerabilidade        | Só `high` ou acima    |
| `pr-title`          | Conventional Commits                        | Sim                   |
| `pr-size`           | label de tamanho                            | Não, só aviso         |
| `codeql (actions)`  | CodeQL `security-extended`                  | Ainda não             |

## Exceções: sempre no código, sempre com motivo

- **Semgrep**: `// nosemgrep: <rule-id>` na linha, com um comentário explicando o porquê.
- **zizmor**: `# zizmor: ignore[<audit>]` com justificativa, como em `pr-hygiene.yml`.

Toda exceção passa por review. O `CODEOWNERS` exige dono para `.github/` e para o pre-commit.

## Supply chain

- Actions fixadas por SHA, com a tag num comentário (o Dependabot atualiza as duas).
- Imagem do Semgrep fixada por digest.
- Dependabot com grupos e cooldown de 7 dias. Security updates não esperam.
- Quando houver stack: lockfile commitado, instalação sem scripts na CI (`npm ci --ignore-scripts`
  ou equivalente) e versões exatas.

## Ativando no GitHub (uma vez)

1. Aplicar o ruleset: `./scripts/apply-ruleset.sh` (precisa do `gh` com permissão de admin; rode depois
   que o primeiro PR tiver rodado os checks). Sem o `gh`: Settings → Rules → Rulesets → Import a ruleset
   e escolher o `main.json`.
2. Settings → Code security: ligar **Dependabot alerts/security updates**, **Secret scanning** e **Push protection**.
3. Settings → General → Pull Requests: permitir só *squash merge* (o título do PR vira a mensagem do commit).

O ruleset dá bypass a admins só via PR (`bypass_mode: pull_request`), para uma pessoa mantendo o
repositório sozinha conseguir fazer merge. Com mais pessoas no time, remova o bypass.

## Próximos passos

- [ ] Definir a stack e acrescentar a camada da linguagem: job `quality`, hooks no pre-commit,
      ecossistema no Dependabot, linguagem no CodeQL e `quality` no ruleset
- [ ] Se houver infra AWS com CDK: cdk-nag no synth, job `infra` e regras Semgrep de IAM
- [ ] Tornar o CodeQL obrigatório
- [ ] Review por agente, fase 1 (só comenta)
