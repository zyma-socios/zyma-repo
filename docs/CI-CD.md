# CI/CD

> Criado em 20/08/2026, fechamento do sprint 6 da `SPEC-ADMIN-OPERACAO`,
> em resposta ao alvo (b) do pentest (`docs/gates/6-verificar-seguranca-auth.md`
> §3) que confirmou — por leitura E execução — que nenhum mecanismo
> garantia o guard de fronteira clínica antes de um deploy real. Antes
> desta data **não existia `docs/CI-CD.md`** (o `AGENTS.md` registrava
> essa ausência explicitamente); a linha do mapa de documentação foi
> atualizada para apontar aqui.

## O que existe

`.github/workflows/ci.yml` — GitHub Actions, dois jobs, em **todo PR** e
em **todo push para `dev`/`main`**:

1. **`guards-e-tipos`**: `pnpm install --frozen-lockfile` → gera o Prisma
   Client (`@repo/db db:generate`) → `pnpm --filter admin lint` →
   `pnpm --filter web lint` → `pnpm --filter admin check-types` →
   `pnpm --filter web check-types`.
2. **`testes`**: mesma instalação, depois `pnpm --filter admin test` e
   `pnpm --filter web test`.

**Por que só admin + web, não o monorepo inteiro com `turbo run
build`/`test` de tudo**: os dois guards de fronteira de dado clínico —
`check-admin-access.mjs` (invariante 7 do AGENTS.md, dentro de
`pnpm --filter admin lint`) e `check-clinical-access.mjs` (invariante 3,
dentro de `pnpm --filter web lint` **e** dentro do próprio `build` do
web) — são os dois não-negociáveis que este CI existe para fechar. Rodar
`apps/site` e os `packages/*` neste pipeline é possível depois, mas não
é o que a lacuna B37/DIV6 pedia; ver "Limitação" abaixo antes de decidir
ampliar.

`apps/site` não entra porque não toca dado clínico nem billing (é
vitrine) e porque o `check-types` da raiz reprova ali por um problema
ambiental pré-existente e não relacionado (**B371**, symlink pendurado do
`@sentry/nextjs`) — incluir `site` no CI hoje faria o pipeline vermelho
por um motivo que nada tem a ver com o que este CI fiscaliza.

`packages/db` fica de fora porque seu `lint` roda
`check-app-write-grants.mts` contra um banco real (com `--pular-sem-banco`
como fallback) — trazer isso para o CI sem banco de CI dedicado é escopo
maior do que esta tarefa, e o item já está registrado como follow-up 4 em
`docs/BUGS.md` (linha do B37/DIV6) sem prazo.

## O que NÃO existe (limitação clara: PR/push-time × deploy-time)

**Este CI cobre PR e push. Ele NÃO é, por si só, um gate de deploy.** A
Vercel builda cada app (`admin`, `web`, `site` são três projetos Vercel
separados, Root Directory por app) **independente do GitHub Actions**,
a menos que alguém configure uma das duas amarras abaixo. Sem elas, é
possível:

- mergear um PR com o CI vermelho (se branch protection não exigir o
  check), ou
- fazer um deploy direto pela CLI/painel da Vercel sem passar por PR
  nenhum,

e em nenhum dos dois casos o guard roda antes do ar. **Isto continua
sendo verdade depois desta tarefa** — o CI fecha a lacuna de "ninguém
rodou o guard", não a de "alguém pode pular o CI".

Duas amarras fecham isso, e nenhuma delas o agente de infra consegue
aplicar sem acesso ao painel do GitHub/Vercel:

### (a) Branch protection no GitHub — TENTADA, não aplicável neste plano

**Atualização 20/08/2026, pelo dono.** As regras foram criadas nos dois
formatos que o GitHub oferece — **Rulesets** (`Settings → Rulesets`) e
**Branch protection rules clássicas** (`Settings → Branches → Add rule`,
exigindo os jobs `guards-e-tipos`/`testes`) — e **as duas** mostram o
mesmo aviso: *"Your \[protected branch/ruleset\] rules for your branch
won't be enforced on this private repository until you move to a GitHub
Team or Enterprise organization account."* Confirmado nos dois formatos,
não é um formato certo e outro errado — **é o repositório privado numa
conta de organização, sem plano Team/Enterprise, que bloqueia os dois**.

**Decisão do dono: não upgradar o plano do GitHub** (orçamento free-tier,
mesma régua do `AGENTS.md`). Por isso este item **não é um TODO com
prazo — é um limite aceito da conta atual**. As regras ficam configuradas
e visíveis (documentam a intenção), mas **nenhuma delas bloqueia merge
hoje**: um PR com o CI vermelho pode ser mergeado normalmente. Se algum
dia o plano mudar (ex.: a conta virar Team por outro motivo), as regras
já criadas passam a valer sem trabalho adicional — não precisam ser
recriadas.

### (b) Build Command da Vercel incluindo lint — proposto em código, não aplicado sozinho

O dono confirmou (20/08, gate do pentest) que o Build Command real da
Vercel **é `next build` puro**, sem lint. Este PR acrescenta
`apps/admin/vercel.json` e `apps/web/vercel.json`:

```json
{ "buildCommand": "cd ../.. && pnpm turbo run lint build --filter=admin" }
```

(o de `web` troca só o `--filter`). Isso faz o **guard rodar dentro do
próprio build da Vercel** — se `check-admin-access.mjs` ou
`check-clinical-access.mjs` falhar, o build falha e **nada é publicado**.
É a peça que fecha deploy-time de verdade, não só PR-time.

⚠️ **Isto está proposto, não verificado em produção.** Estado por app,
confirmado pelo dono em 20/08:

- **`apps/web` (já deployado)**: no painel, `Settings → Build and
  Deployment → Build Command` está com o toggle **"Override" desligado**
  e o campo vazio (placeholder cinza `turbo run build`, o default
  detectado). **Sem Build Command customizado escrito ali**, o que é a
  condição boa — nada no painel compete com o `apps/web/vercel.json`
  novo. Mas isso **ainda não é a prova**: o painel reflete o último
  deploy feito a partir do branch de produção da Vercel (provavelmente
  `main`), e o `vercel.json` só chega lá quando este PR mergear e um
  deploy novo rodar a partir dele. **Falta**: depois do merge, olhar o
  log do deploy seguinte e confirmar que ele mostra `cd ../.. && pnpm
  turbo run lint build --filter=web` (não `turbo run build` puro) —
  só aí o achado (b) fecha de verdade para o `web`.
- **`apps/admin` (ainda NÃO deployado na Vercel — roda só local, fase D4
  de `docs/specs/SEGURANCA-ADMIN.md`)**: não há projeto na Vercel para
  conferir Build Command hoje. O `apps/admin/vercel.json` fica pronto e
  inerte até o dia do primeiro deploy — quando isso acontecer, repetir a
  mesma checagem do `web` faz parte do checklist de ir ao ar do admin,
  não deste sprint.
- **Não consegui rodar `pnpm` nesta máquina** (a política de Device
  Guard da organização bloqueia o binário do pnpm neste ambiente) —
  então o comando do `vercel.json` foi escrito a partir da leitura de
  `package.json`/`turbo.json`, não confirmado por execução local.

## Segredos que os apps precisam para RODAR (não para este CI)

Este CI não builda com `next build` completo (só `check-types`, que é
`next typegen && tsc --noEmit` — não instancia env em runtime) nem toca
banco real, então não precisa de `DATABASE_URL`/`STRIPE_*`/etc. no
GitHub Actions. O `vercel.json` acima, por outro lado, roda `next build`
de verdade — e o `apps/web/build` já embutia o guard antes desta tarefa
(`"build": "node ../../scripts/check-clinical-access.mjs && next build"`,
`apps/web/package.json:9`); o `turbo run build` já dependia das envs que
a Vercel já tem cadastradas (`docs/ENVS-POR-APP.md`). Nada novo a
cadastrar por causa deste CI.

## Runbook rápido

- **CI vermelho num PR**: abrir o log do job (`guards-e-tipos` ou
  `testes`), rodar o mesmo comando localmente (`pnpm --filter admin
  lint`, por exemplo) para reproduzir antes de propor fix.
- **CI verde mas quero saber se o guard rodaria no deploy real**: olhar
  o preview deploy do PR na Vercel (uma vez que o `vercel.json` estiver
  ativo) — o log de build mostra `pnpm turbo run lint build` e, dentro
  dele, a saída de `check-admin-access.mjs`/`check-clinical-access.mjs`.
- **Branch protection está configurada mas NÃO é aplicada** (repo
  privado de organização, sem plano Team/Enterprise — decisão consciente
  de não pagar o upgrade, ver (a) acima): um PR pode ser mergeado com o
  CI vermelho mesmo com as regras criadas. Trate isso como limite
  aceito da conta, não como pendência com dono.
