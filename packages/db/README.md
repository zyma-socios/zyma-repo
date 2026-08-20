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

## Comandos de operação (só-leitura, seguros de rodar)

| Comando | O que faz |
|---|---|
| `pnpm --filter @repo/db ai-usage:report [AAAA-MM]` | Soma o consumo medido de IA do período, por `kind` e por `provider/model`. Sem argumento, usa o mês corrente. É a conferência manual da fatura do provedor **enquanto não existe tela** (sprint 7). |
| `pnpm --filter @repo/db db:check-grants` | Confere, contra o catálogo real, que nenhuma tabela de leitura ficou gravável pelo `zyma_app`. Roda também no `lint` do pacote, com `--pular-sem-banco`. |
| `pnpm --filter @repo/db db:sonda-rls-cobranca` | Sonda de RLS em `TenantCharge`. |

⛔ **`db:grants` NÃO é desta lista.** Apesar do nome, ele **derruba** paredes de
escrita (`GRANT … ON ALL TABLES`), e já foi rodado por engano uma vez — **B301**.
Ele recusa sem `--sim-eu-quero-reabrir` e imprime o que vai derrubar. Se rodar
por acidente, o conserto é `prisma/sql/restaurar-revokes-zyma-app.sql`.

⚠️ **Ao ler o `ai-usage:report`, saiba o que ele ainda não sabe** (todos abertos
no `docs/BUGS.md`, e todos produzem `R$ 0,00` que se lê como "não gastamos
nada"):

- **B380** — argumento **vazio** (`ai-usage:report "$MES"` com a variável não
  definida, o caso normal em cron) imprime "mês corrente" **sem ter consultado o
  mês corrente**. Passe o período explicitamente até isto fechar.
- **B381** — a validação confere a **forma**, não a **faixa**: `2026-13` é aceito
  e imprime zero com exit 0.
- **B382** — o relatório **só enxerga linha cujo tenant é uma `Organization`**.
  Clínica que saiu leva o gasto dela junto da conta. O total é um piso.
- **B383** — o aviso de `priceRuleId` NULO **afirma** que não havia preço
  cadastrado. Pode ter sido falha ao **ler** o preço, e as duas ficam idênticas
  no banco.

A saída já traz o escopo impresso (papel, número de clínicas varridas) e uma nota
de que zero sob RLS pode ser escopo, não ausência de gasto. **Leia essa nota** —
ela é o que separa "não gastamos" de "não pude ver".

## Testes

`test/rls.isolation.test.ts` prova o isolamento (inclusive que a FK composta
rejeita `Appointment` cross-tenant). Precisa de banco real:

```bash
RUN_DB_TESTS=1 pnpm --filter @repo/db test
```
