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
   Client (`@repo/db db:generate`) → `lint` de **`admin`, `web` e `site`** →
   `check-types` de **`admin`, `web`, `site`, `@repo/core`, `@repo/contracts`
   e `@repo/db`** → os **guards da raiz** (`check-spec-tags.mjs` e
   `check-provider-error-body.mjs`).

   ⚠️ **Esta lista dizia `admin` + `web` e mais nada, e estava desatualizada em
   três levas** (29/08/2026): o `site` entrou em 21/08 (quando a **B371**
   fechou), os `check-types` de `core`/`contracts` entraram em 20/08, e o de
   `db` junto com o banco de CI. Ver a conferência contra o `ci.yml` no
   fechamento do sprint 4 da `SPEC-ICP-CERTILLION`.
2. **`testes`**: mesma instalação, mais um **serviço Postgres 17** no runner;
   o papel `zyma_admin` é criado **ANTES** de `pnpm --filter @repo/db
   migrate:deploy` (as migrations concedem privilégio a ele dentro de `IF
   EXISTS (pg_roles ...)` — criado depois, esses grants seriam pulados em
   silêncio), depois o LOGIN do `zyma_app` e a conferência dele (conecta, e
   não tem `SUPERUSER`/`BYPASSRLS`), o **allowlist do `zyma_admin`**
   (`packages/db/prisma/sql/grant-admin-write.sql`, o MESMO arquivo de
   produção) + LOGIN + a âncora invertida (conecta, `BYPASSRLS` **sim**,
   `SUPERUSER` **não**); então `pnpm --filter admin test` (**com
   `RUN_DB_TESTS=1` e `DATABASE_URL` do `zyma_admin`**, B470 fechada em
   30/08/2026), `web`, `@repo/core`, `@repo/contracts` e `@repo/db`.

   🔴 **`RUN_DB_TESTS=1` e a `DATABASE_URL` do papel `zyma_app` estão no `env`
   do JOB** — o passo do admin sobrepõe SÓ a `DATABASE_URL` (para o
   `zyma_admin`); a `DIRECT_URL` (owner do contêiner) segue sendo o
   instrumento de fixture dos `.db.test.ts`. ⚠️ A frase anterior dizia *"os
   três últimos"* e deixava o `web` de fora: era falsa e escondia justamente o
   que o sprint 4 fechou — **26 dos 36 casos** que não rodavam em PR nenhum
   vivem em `apps/web/**.db.test.ts`.

   ✅ **O banco de CI entrou em 29/08/2026**, por decisão do dono, e o motivo
   está medido: o gate `testar-sistema:discriminacao` do sprint 4 da
   `SPEC-ICP-CERTILLION` rodou a MESMA campanha de 51 mutações de dois jeitos e
   achou **78,4% mortas** com o banco ligado contra **51,0%** medindo como o CI
   rodava. Os **36 casos** da diferença são os que separam UMA assinatura
   ICP-Brasil cobrada de DUAS.

   ✅ **`apps/admin` entrou com banco em 30/08/2026 (B470, decisão do dono)**.
   A nota que ficava aqui ("roda sem `RUN_DB_TESTS` porque o job não
   provisiona o `zyma_admin`") era verdadeira e morreu pela raiz: o motivo
   medido foi o gate `testar-sistema:discriminacao` do sprint 5 da
   `SPEC-ICP-CERTILLION` — a mutação da INV-4 no painel sobrevivia como o CI
   rodava (mortalidade 70,4% × 81,5% da bancada), com toda a fiação de
   `business-data-access.ts` do dinheiro de assinaturas sem rede de PR.
   ⚠️ **O yml novo tem ZERO runs** (nada foi empurrado ao origin): a sintaxe
   foi validada por parser local; a prova real fica para o primeiro push —
   olhe o run antes de confiar nele (mesma regra da estreia do banco de CI).

**Por que este CI existe, e o que ele nunca deixou de cobrir**: os dois guards
de fronteira de dado clínico — `check-admin-access.mjs` (invariante 7 do
AGENTS.md, dentro de `pnpm --filter admin lint`) e `check-clinical-access.mjs`
(invariante 3, dentro de `pnpm --filter web lint` **e** dentro do próprio
`build` do web) — são os dois não-negociáveis que ele foi criado para fechar
(lacuna B37/DIV6). Tudo que entrou depois é ampliação, não troca de objetivo;
ver "Limitação" abaixo antes de ampliar mais.

⚠️ **Duas afirmações de exclusão morreram aqui e ficam registradas para ninguém
as reintroduzir**:

- **`apps/site`** — este texto dizia que ele não entrava por causa da **B371**
  (symlink pendurado do `@sentry/nextjs` derrubando o `check-types` da raiz).
  A B371 **fechou**, e o `site` **entrou em 21/08/2026** por decisão do dono,
  com `lint` e `check-types`. ⚠️ Ele segue sendo o **único app sem suíte de
  testes** — não há um `*.test.*` nele —, então `lint` + `check-types` é o teto
  do que existe para cobrar, não descuido.
- **`packages/db`** — a suíte de TESTES dele entrou no job `testes` em
  29/08/2026, com o Postgres do runner. 🙋 **O `lint` do pacote continua fora**,
  porque roda `check-app-write-grants.mts` contra um banco real — são duas
  coisas diferentes, e só a primeira foi resolvida. Esta é a **metade aberta da
  B425**; ela pede uma `D*` e não tem (ver `docs/BUGS.md`).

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
`next typegen && tsc --noEmit` — não instancia env em runtime).

⚠️ **A frase seguinte dizia "nem toca banco real, então não precisa de
`DATABASE_URL`", e deixou de valer em 29/08/2026**: o job `testes` sobe um
Postgres 17 no runner e define `DATABASE_URL`/`DIRECT_URL` apontando para ele.
⚠️ Isso **não** acrescenta segredo nenhum ao GitHub Actions: o banco é um
contêiner efêmero que morre com o job, e a senha (`zyma_ci`) está no próprio
`ci.yml` de propósito — esconder num secret daria a impressão errada de que
há dado ali dentro. ⛔ **Nenhuma credencial de Neon entra neste pipeline**, e
não deve entrar: o CI não fala com dev nem com produção.
Continua sem precisar de `STRIPE_*`/etc. O `vercel.json` acima, por outro lado, roda `next build`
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
