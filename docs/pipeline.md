# A pipeline é a arquitetura: onde cada camada vive neste repositório

Adaptado de [Workshops-Agentic-Payments-2026-02](https://github.com/gabrielmissio/Workshops-Agentic-Payments-2026-02).
Stack: TypeScript em tudo, num monorepo com npm workspaces (veja a seção 4 do [`AGENTS.md`](../AGENTS.md)).
O mesmo comando roda localmente e na CI: `npm run check`.

| Camada                       | O que garante                                          | Onde está                                                                                    |
| ---------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| 1 · Local                    | YAML/JSON válidos, segredos, mensagem de commit, workflows, formatação, lint e tipos, antes do push | [`.pre-commit-config.yaml`](../.pre-commit-config.yaml), [`.editorconfig`](../.editorconfig) |
| 2 · Portão do PR             | Prettier, ESLint (`strictTypeChecked`), `tsc --noEmit`, Vitest com cobertura ≥ 80% | job `quality` em [`pr.yml`](../.github/workflows/pr.yml)                                     |
| 2 · Infra (AWS)              | `synth` do CDK com cdk-nag, sem credenciais e sem falar com a AWS | job `infra` em `pr.yml`, que volta junto com a pasta `infra/` (passo P4) |
| 2 · Título do PR             | Conventional Commits                                   | [`pr-hygiene.yml`](../.github/workflows/pr-hygiene.yml) job `pr-title`                       |
| 2 · Tamanho do PR            | label `size/*`, só aviso                               | [`pr-hygiene.yml`](../.github/workflows/pr-hygiene.yml) job `pr-size`                        |
| 2 · Regras de merge          | checks obrigatórios, PR sem aprovação obrigatória (projeto de uma pessoa), squash | [`rulesets/main.json`](../.github/rulesets/main.json), [`CODEOWNERS`](../.github/CODEOWNERS) |
| 3A · Dependências            | PRs agrupados, cooldown, security imediato             | [`dependabot.yml`](../.github/dependabot.yml), [`.npmrc`](../.npmrc), job `dependency-review` |
| 3C · SAST                    | Semgrep em todo PR (com as regras de IAM do projeto), CodeQL | job `semgrep`, [`codeql.yml`](../.github/workflows/codeql.yml)                               |
| 3C · Segredos                | gitleaks local e na CI                                 | pre-commit `gitleaks`, job `secrets`                                                         |
| CI como superfície de ataque | actions por SHA, permissões mínimas, sem injeção       | job `workflows` (zizmor), `permissions:` em cada workflow                                    |
| 4 · Review                   | humano, guiado pelo template                           | [`pull_request_template.md`](../.github/pull_request_template.md)                            |

## Checks obrigatórios

Os nomes abaixo são os `context` exigidos pelo ruleset. Renomear um job quebra o merge: mude os dois juntos.

| Check               | Ferramenta                                  | Bloqueia?             |
| ------------------- | ------------------------------------------- | --------------------- |
| `quality`           | Prettier · ESLint · `tsc` · Vitest (cobertura ≥ 80%) | Sim, depois de entrar no ruleset |
| `infra`             | `npm run synth` (CDK + cdk-nag), a partir do P4 | Sim, depois de entrar no ruleset |
| `semgrep`           | `p/default` + [`.semgrep/`](../.semgrep) (IAM no CDK) | Só severidade `ERROR` |
| `secrets`           | gitleaks no histórico                       | Sim                   |
| `workflows`         | zizmor                                      | Sim                   |
| `dependency-review` | dependência nova com vulnerabilidade        | Só `high` ou acima    |
| `pr-title`          | Conventional Commits                        | Sim                   |
| `pr-size`           | label de tamanho                            | Não, só aviso         |
| `codeql (...)`      | CodeQL `security-extended` (TypeScript e Actions) | Ainda não             |

## Exceções: sempre no código, sempre com motivo

- **Semgrep**: `// nosemgrep: <rule-id>` na linha, com um comentário explicando o porquê.
- **zizmor**: `# zizmor: ignore[<audit>]` na linha, com justificativa.
- **cdk-nag**: `Validations.of(construct).acknowledge({ id, reason })` junto do recurso, com o motivo.
  Um achado sem justificativa derruba o synth e o teste de cdk-nag da infra.

Toda exceção aparece no diff do PR, com o motivo, para a revisão da Ana. O `CODEOWNERS` marca a Ana como dona
de tudo; a aprovação dele não é obrigatória enquanto o projeto tem uma pessoa só.

## Supply chain

- Actions fixadas por SHA, com a tag num comentário (o Dependabot atualiza as duas).
- Imagem do Semgrep fixada por digest.
- Dependabot com grupos e cooldown de 7 dias. Security updates não esperam.
- Lockfile commitado e `npm ci --ignore-scripts` na CI.
- [`.npmrc`](../.npmrc): versões exatas, sem scripts de instalação (vetor do worm Shai-Hulud) e
  `min-release-age=7`, que recusa versões publicadas há menos de 7 dias (o mesmo cooldown do Dependabot).
- Dependabot no npm: minor/patch agrupados por semana, cooldown de 7 dias (14 para major).
  O TypeScript fica abaixo da 6.1 enquanto o `typescript-eslint` não aceitar versões novas.
  O CDK (`aws-cdk`, `aws-cdk-lib`, `constructs`, `cdk-nag`) sobe num PR só.

## Ativando no GitHub (uma vez)

1. Aplicar o ruleset: `./scripts/apply-ruleset.sh` (precisa do `gh` com permissão de admin; rode depois
   que o primeiro PR tiver rodado os checks). Sem o `gh`: Settings → Rules → Rulesets → Import a ruleset
   e escolher o `main.json`.
2. Settings → Code security: ligar **Dependabot alerts/security updates**, **Secret scanning** e **Push protection**.
3. Settings → General → Pull Requests: permitir só *squash merge* (o título do PR vira a mensagem do commit).

O ruleset dá bypass a admins só via PR (`bypass_mode: pull_request`), para uma pessoa mantendo o
repositório sozinha conseguir fazer merge. Com mais pessoas no time, remova o bypass.

## Próximos passos

A evolução da pipeline (camada TypeScript, infra com cdk-nag, CodeQL obrigatório) está nos passos da seção 6 do
[`AGENTS.md`](../AGENTS.md).
