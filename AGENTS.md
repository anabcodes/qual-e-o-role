# AGENTS.md

Instruções para agentes de IA (Claude Code, Copilot, Cursor etc.) que trabalham neste repositório.
Estas regras valem para toda sessão. Na dúvida, pergunte antes de agir.

## Regras obrigatórias

### 1. Nada vai para o repositório sem permissão explícita

O agente **não** executa, sem a permissão explícita da pessoa responsável **naquele momento**:

- `git commit`, `git push`, `git merge`, `git rebase`, `git tag`
- criação ou exclusão de branch remota, abertura ou merge de PR
- qualquer comando que altere o GitHub (issues, releases, settings, rulesets)

Uma permissão vale só para a ação pedida. Ela não se estende a ações futuras.

Pode sem pedir: comandos de leitura (`git status`, `git log`, `git diff`, `git branch`)
e mudanças nos arquivos locais, que ficam para a pessoa revisar.

### 2. Nunca trabalhar direto na `main`

Toda mudança (funcionalidade, correção, documentação, pipeline) começa numa branch nova,
criada a partir da `main` atualizada, **antes** de alterar qualquer arquivo:

```bash
git checkout main && git pull
git checkout -b <tipo>/<descricao-curta>   # ex.: feat/cadastro-de-roteiro, fix/data-invalida, docs/regras-agente
```

O `<tipo>` segue os de Conventional Commits (`feat`, `fix`, `docs`, `ci`, `refactor`, `test`, `chore`...).
Uma branch por assunto. A mudança chega na `main` só por PR com *squash merge*.
Se perceber que está na `main` com arquivos alterados, pare e mova as mudanças para uma branch nova.

### 3. Nenhum comando real na AWS

O agente **nunca** executa comandos que falem com uma conta AWS. Só a pessoa responsável faz isso.
Exemplos: `aws ...`, `cdk deploy`, `cdk destroy`, `cdk bootstrap`, `cdk diff` contra a conta,
`sam deploy`, `terraform apply`/`plan` com credenciais.

Pode: escrever código de infraestrutura, rodar testes e `synth` locais que não usam credenciais.
O agente não lê, não cria e não altera credenciais (`~/.aws/`, variáveis `AWS_*`, `.env`).

### 4. Privacidade

Commits usam a identidade global do Git (e-mail `noreply` do GitHub).
Não exponha o e-mail pessoal em commits, arquivos ou serviços externos.

## Como trabalhamos

- **Fluxo:** branch nova (regra 2) → PR → checks verdes → *squash merge*. A `main` é protegida pelo ruleset.
- **Mensagens:** [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `ci:`...).
  O título do PR vira a mensagem do commit na `main`.
- **Pipeline:** o mapa das camadas e dos checks obrigatórios está em [`docs/pipeline.md`](docs/pipeline.md).
  O nome de cada job é o `context` exigido em `.github/rulesets/main.json`: renomeou um, mude o outro junto.
- **Exceções** a ferramentas de qualidade (Semgrep, zizmor...) ficam no código e sempre com o motivo.
- **Actions** fixadas por SHA, com a tag num comentário, e `permissions` mínimas em todo workflow.
  Não use `pull_request_target`: o GitHub o bloqueia em repositórios públicos.

## Ambiente local

O Smart App Control do Windows bloqueia os executáveis que o pre-commit gera, o gitleaks e o Semgrep.
Não o desative. Valide localmente com `uvx --from pre-commit-hooks python -m pre_commit_hooks.<hook>`
e `uvx zizmor .github/workflows`. Gitleaks e Semgrep rodam na CI.

## Pendências

- [ ] **Decidir a stack** do projeto (linguagem, framework, banco, hospedagem).
- [ ] Com a stack definida, acrescentar a camada da linguagem numa única mudança:
  - job `quality` em `.github/workflows/pr.yml` (formatação, lint, tipos, testes com cobertura ≥ 80%)
  - hooks da linguagem no `.pre-commit-config.yaml`
  - ecossistema da linguagem no `.github/dependabot.yml`, com cooldown e grupos
  - linguagem na matriz do `.github/workflows/codeql.yml`
  - `quality` nos checks obrigatórios de `.github/rulesets/main.json`, reaplicando o ruleset depois
  - um comando local que rode o mesmo que a CI (ex.: `npm run check`)
  - dependências fixadas e instalação sem scripts na CI (ex.: `.npmrc` com `save-exact` e `ignore-scripts`)
- [ ] Se houver infraestrutura AWS com CDK: cdk-nag no synth, job `infra` e regras Semgrep de IAM.
- [ ] Tornar o CodeQL um check obrigatório.
- [ ] Review por agente, fase 1 (só comenta).
