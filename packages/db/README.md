# @repo/db

Prisma + Postgres (Neon) com **RLS multi-tenant**. Este README descreve como o
schema muda e por que o `db push` acabou.

## O fim do `db push` (Épico 15, 21/07/2026)

Até aqui o schema mudava por `prisma db push` e a segurança (RLS, policies,
grants) era um passo manual que alguém precisava lembrar de rodar. O resultado:
o banco de dev virou a fonte da verdade e o repositório não o descrevia — havia
policies no banco que não existiam em nenhum SQL do repo, e foi assim que a
`/agenda` quebrou.

Agora **tudo é migration**. `db push` fica reservado a protótipo local e
descartável; nunca em dev compartilhado, nunca em produção.

## Fluxo de mudança de schema

```bash
# 1) edite prisma/schema.prisma, depois gere a migration:
pnpm --filter @repo/db exec prisma migrate dev --name descricao_curta

# 2) aplique em produção (CI/deploy):
pnpm --filter @repo/db exec prisma migrate deploy
```

`migrate dev` precisa de um **shadow database**. No Neon, crie um database
descartável no mesmo projeto (`CREATE DATABASE zyma_shadow_tmp`) e aponte
`shadowDatabaseUrl` para ele, ou use um Postgres local.

## As migrations

| Migration | O que faz |
|---|---|
| `0_init` | Baseline: todas as tabelas, enums, índices e FKs (inclusive as **compostas** `(tenantId, patientId)` do Épico 13). |
| `20260721000000_security_rls` | `ENABLE` + `FORCE ROW LEVEL SECURITY` e a policy `tenant_isolation` nas tabelas com `tenantId` (22 de 23, ver exceção abaixo), mais as duas policies do `CalendarFeed`. Idempotente. |

> **Uma exceção deliberada:** `PatientShareLink` tem `tenantId` e fica **fora**
> do RLS, porque o portal do paciente resolve o link por hash do token sem
> sessão (logo sem `app.current_tenant`). Ela não guarda PHI, e o isolamento
> depende do código em `share.ts`. É a única tabela nessa situação.
| `20260721000001_app_role_grants` | GRANTs do papel de runtime + `ALTER DEFAULT PRIVILEGES` (toda tabela criada depois já nasce acessível). **Falha alto** se `zyma_app` tiver SUPERUSER ou BYPASSRLS. |

As duas de segurança são idempotentes de propósito: re-rodar é seguro, e os
scripts `db:rls` / `db:grants` apontam para **os mesmos arquivos** (uma cópia
só, sem risco de divergir da migration).

## Papéis do banco

Dois papéis, com propósitos separados:

- **`zyma_app`** — runtime (`DATABASE_URL`, pooled). `NOSUPERUSER`,
  `NOBYPASSRLS`: jamais ignora RLS.
- **`neondb_owner`** — só migrations (`DIRECT_URL`, não-pooled).

O **único passo manual** de provisionamento é `prisma/sql/provision-app-role.sql`,
que dá `LOGIN` + senha ao `zyma_app`. Ele é manual porque define uma senha, e
senha não vai para o git — todo o resto (grants, default privileges) é migration.

## Verificar que o repo descreve o banco

```bash
# um banco descartável, do zero, só com as migrations:
DATABASE_URL="$SHADOW" DIRECT_URL="$SHADOW" prisma migrate deploy

# e então: a saída TEM que ser vazia
prisma migrate diff --from-url "$SHADOW" --to-url "$DEV_URL" --script
```

Se sair qualquer coisa, o repositório voltou a mentir sobre o banco.

## Scripts de dado (destrutivos — leia antes de rodar)

Ambos são **idempotentes** e rodam em **dry-run por padrão**; só alteram dado
com `--apply`.

| Script | Para que serve |
|---|---|
| `prisma/migrate-finance-v1.ts` | Converte `AppointmentPayment` (v1, deprecado) em `FinanceTransaction` (ledger v2). No dev não há nada a migrar (0 linhas). **Pendente em produção.** |
| `prisma/repair-cross-tenant-appointments.ts` | Repara `Appointment` apontando para `Patient` de outra clínica. Políticas: `reassign` (default, não destrutivo) ou `delete`. Já rodado no dev em 20/07 (3 linhas, `reassign`). |

```bash
pnpm --filter @repo/db exec tsx prisma/migrate-finance-v1.ts            # dry-run
pnpm --filter @repo/db exec tsx prisma/migrate-finance-v1.ts --apply    # executa
```

Diagnósticos só-leitura ficam em `scripts/` (`diag-cross-tenant.mjs`,
`diag-calendarfeed.mjs`).

## Testes

`test/rls.isolation.test.ts` prova o isolamento (inclusive que a FK composta
rejeita `Appointment` cross-tenant). Precisa de banco real:

```bash
RUN_DB_TESTS=1 pnpm --filter @repo/db test
```
