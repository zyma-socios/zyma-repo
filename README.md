# Medicine — Prontuário assistido por IA (multi-tenant)

Monorepo Turborepo (pnpm) da plataforma de prontuário médico assistido por IA,
multi-tenant e isolado por clínica via **Row-Level Security (RLS)** no Postgres.

> **Sprint 1 — Fundação:** base multi-tenant de pé, schema + RLS + login (Better
> Auth) + ports de integração (ASR/LLM). Marco **M1**: áudio → rascunho salvo,
> isolado por tenant.

## Arquitetura

```
medicine/
├── apps/
│   └── web/              # Next.js 16 (App Router, TS strict) + Better Auth
├── packages/
│   ├── contracts/        # Schemas Zod — fronteiras de dados (sem Prisma/Next)
│   ├── core/             # Lógica de negócio AGNÓSTICA: ports, adapters,
│   │                     #   máquina de estados, ProntuarioService
│   ├── db/               # Prisma client + schema + RLS + repositórios
│   ├── ui/               # Componentes compartilhados
│   ├── eslint-config/    # Config ESLint compartilhada
│   └── typescript-config/# tsconfig compartilhado
└── turbo.json
```

Princípio: a **lógica de negócio mora em `packages/core`**, fora das Server
Actions do Next — para o mobile futuro (Expo) reaproveitar sem reescrever.

### As duas metades do cadeado (isolamento)

1. **Better Auth** resolve, na sessão, a clínica ativa: `session.activeOrganizationId`
   é o `tenantId`. `organization` (Better Auth) = **Clínica** = tenant.
2. **RLS** usa esse `tenantId` (via `app.current_tenant`) para o **banco** impedir
   uma clínica de ver dados de outra — mesmo com bug na aplicação.

Toda query de domínio passa por `forTenant(tenantId)` (em `@repo/db`), que seta
`app.current_tenant` (transaction-local) antes de cada query. Sem contexto de
tenant, o RLS é **fail-closed** (retorna zero linhas).

> ⚠️ **Gotcha crítico de RLS:** o *owner* da tabela ignora RLS por padrão. Por
> isso `prisma/sql/enable-rls.sql` aplica `FORCE ROW LEVEL SECURITY` em todas as
> tabelas de domínio. Em produção, rode o app com um papel não-owner
> (`prisma/sql/provision-app-role.sql`).

## Pré-requisitos

- Node ≥ 20 (testado em 24), pnpm 11.
- Contas de infra (configurar antes de subir): **Neon** (Postgres, `sa-east-1`),
  **Vercel** (`gru1`), **AWS S3 + KMS** (`sa-east-1`), **Upstash** (QStash/Redis).

## Setup

```bash
pnpm install

# 1. Variáveis de ambiente (ver .env.example):
#    - apps/web/.env.local      (app Next.js)
#    - packages/db/.env         (Prisma CLI)
cp .env.example apps/web/.env.local
cp .env.example packages/db/.env   # edite com a URL do Neon

# 2. Gerar o Prisma Client
pnpm db:generate

# 3. Aplicar o schema no Neon + ativar RLS
pnpm db:migrate          # cria as tabelas (prisma migrate dev)
pnpm db:rls              # ENABLE + FORCE ROW LEVEL SECURITY + políticas

# 4. (opcional) Seed de desenvolvimento
pnpm db:seed

# 5. Subir o app
pnpm dev                 # http://localhost:3000
```

## Comandos

| Comando | O que faz |
|---|---|
| `pnpm dev` | Sobe tudo (turbo) |
| `pnpm build` | Build de produção |
| `pnpm check-types` | Typecheck de todos os pacotes |
| `pnpm lint` | ESLint |
| `pnpm test` | Testes (vitest) |
| `pnpm db:generate` | Gera o Prisma Client |
| `pnpm db:migrate` | `prisma migrate dev` (precisa de DB) |
| `pnpm db:rls` | Aplica RLS (precisa das tabelas criadas) |
| `pnpm db:seed` | Seed de dev |
| `pnpm db:studio` | Prisma Studio |
| `pnpm auth:generate` | Regenera o schema do Better Auth (ao mudar plugins/campos) |

### Testes que falam com o banco (`RUN_DB_TESTS=1`)

Os testes que tocam Postgres de verdade ficam atrás da flag `RUN_DB_TESTS=1` —
sem ela são pulados, para `pnpm test` não falhar em máquina sem infra. Eles não
vivem só no `@repo/db`: o `apps/web` também tem arquivos `*.db.test.ts`.

```bash
pnpm db:migrate && pnpm db:rls
RUN_DB_TESTS=1 pnpm --filter @repo/db test
RUN_DB_TESTS=1 pnpm --filter web test     # os *.db.test.ts do app
```

🔴 **Ligar a flag sem exportar `DATABASE_URL` PARA A RODADA INTEIRA**, no
`apps/web`. Isso é deliberado (D82 da `SPEC-ICP-CERTILLION`): antes, os arquivos
de banco ficavam `skipped` e a rodada não ficava vermelha, ficava **muda** —
`total=39 passed=0 failed=0`, com cara de verde. A mensagem diz o que fazer:

```
RUN_DB_TESTS=1 sem DATABASE_URL: os testes de banco ficariam `skipped` e a
rodada pareceria verde. Exporte a DATABASE_URL do papel `zyma_app` …
```

⚠️ **Use a `DATABASE_URL` do papel `zyma_app`** (bloco de dev em
`packages/db/.env`) — ⛔ **nunca** a `DIRECT_URL` do `neondb_owner`: papel com
`BYPASSRLS` aprova tudo e transforma toda asserção de isolamento em cobertura
imaginária (B425 · B443).

⚠️ **`pnpm test` sem a flag continua devolvendo os casos de banco do `@repo/db`
como `skipped`, em silêncio** — o conserto acima cobre o `apps/web` e só ele.
Quem precisa de sinal confiável usa o CI, que roda tudo com um `postgres:17`
próprio (`docs/CI-CD.md`).

**Prova do isolamento (RLS)**: `packages/db/test/rls.isolation.test.ts` cria
duas clínicas, insere um paciente em cada e confirma que A não vê B, B não vê A,
e que sem tenant é fail-closed.

## Schema & máquina de estados

Tabelas de auth (Better Auth, sem RLS): `user`, `session`, `account`,
`verification`, `organization`, `member`, `invitation`.

Tabelas de domínio (com `tenantId` + RLS): `Patient`, `Appointment`,
`ProntuarioDraft`, `ProntuarioEntry`, `AuditLog`, `Consent`.

O `ProntuarioDraft` é uma máquina de estados:

```
GRAVANDO → TRANSCREVENDO → ESTRUTURANDO → AGUARDANDO_REVISAO → APROVADO
                                                                   │
                                                       gera ProntuarioEntry
                                                          (imutável)
```

Só `APROVADO` (ação humana do médico) gera o `ProntuarioEntry`. Cada transição é
registrada no `AuditLog`. Implementação: `@repo/core` `ProntuarioService`.

## Ports de integração (`@repo/core`)

| Port | Implementação | Status |
|---|---|---|
| `ASRPort` | Deepgram (`@deepgram/sdk` v5, nova-3, pt-BR) | real |
| `LLMPort` | Anthropic / Claude (tool-use → JSON) | real |
| `StoragePort` | AWS S3 (SSE-KMS, presigned URLs) | real |
| `SignaturePort` | **Certillion** (PSC em nuvem, PAdES AD-RB) — `CertillionSignatureAdapter`; `MockSignatureAdapter` sob `SIGNATURE_ADAPTER=mock` | **real, nunca deployado** |
| `WhatsAppPort` | placeholder (pós-MVP) | stub |

⚠️ **A linha do `SignaturePort` dizia *"placeholder (ICP-Brasil depois)"* até
30/08/2026, e era falsa desde o sprint 1 da `SPEC-ICP-CERTILLION`.** O adapter é
real e assina de verdade — **na Certillion não há sandbox: toda assinatura é
real, cobrada e irreversível**. ⛔ **"nunca deployado" é literal**: o épico
inteiro vive em `dev`, e quatro migrations mais um GRANT são pré-requisito de
produção (`docs/CHECKLIST-LANCAMENTO.md` A5). Qual adapter produziu cada
assinatura fica **gravado na linha do documento** — sem isso, um documento
assinado pelo mock passaria a parecer válido no instante em que
`SIGNATURE_ADAPTER=certillion` entrasse no ar.

Handoff para o worker (JV): `buildProntuarioService(tenantId)`
(`apps/web/lib/prontuario.ts`) entrega o service já escopado por tenant, com os
adapters reais — é o ponto de consumo do pipeline áudio → rascunho.

## Infra (a configurar)

Ver `.env.example`. Pontos de atenção:
- **Neon**: use a URL **pooled** (`-pooler`) como `DATABASE_URL` e a **direta**
  como `DIRECT_URL` (migrations). Pooler em modo transação (necessário p/ RLS).
- **S3**: ative **SSE-KMS** e uma **lifecycle policy** (áudio é transitório).

## Git flow

`main` → `dev` → `feature/*`. Trabalho do dia-a-dia em `feature/*`, merge em
`dev`, merge em `main` (com review obrigatório / branch protection no GitHub)

## Notas técnicas

- Pacotes internos usam o padrão **JIT** do Turborepo (exportam TS-fonte; o Next
  transpila via `transpilePackages`). Imports relativos sem extensão.
- `package.json#prisma` ainda é usado (deprecação só no Prisma 7); migrar para
  `prisma.config.ts` quando subir para a v7.
