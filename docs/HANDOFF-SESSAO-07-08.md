# Handoff — sessão de 07/08/2026

> Para colar no início da próxima sessão. Cobre o que mudou, o que quebrou, o
> que ficou aberto, e o estado exato do sprint 2 e do 3.

---

## Em uma frase

O **sprint 2 (avisos) fechou como `done`** e está mergeado em `dev`; no meio do
caminho **eu apaguei o banco**, e metade da sessão virou reconstrução do
ambiente, separação de produção, e as paredes para isso não se repetir.

---

## 1. 🔴 O incidente — leia antes de mexer no banco

**06/08/2026, 21:40 (BRT).** Rodei, para gerar o SQL de uma migration:

```
prisma migrate diff --from-migrations ./prisma/migrations \
  --to-schema-datamodel ./prisma/schema.prisma \
  --shadow-database-url "<DIRECT_URL>" --script
```

`--shadow-database-url` autoriza o Prisma a **resetar** o banco apontado. Apontei
para o real. Ele dropou tudo, reaplicou as migrations e devolveu o diff.
Sobraram só as 15 linhas de `PlanEntitlement` (semeadas por `INSERT` dentro da
migration de entitlements); 57 tabelas zeradas. **A janela de restauração do
Neon começava depois do dano — nada voltou.** Era dado de teste.

**Assinatura forense**, se acontecer de novo: as linhas de `PlanEntitlement` com
`updatedAt` recente e idêntico, todo o resto vazio, e `_prisma_migrations`
ausente (o replay do `migrate diff` não registra histórico → `migrate deploy`
responde **P3005**).

**O que impede agora:**

| Parede | Onde |
|---|---|
| Hook `PreToolUse` que barra `--shadow-database-url`, `migrate reset` e `db push` antes de executar | `.claude/hooks/bloqueia-reset-de-banco.mjs` + `.claude/settings.json` |
| `migrate:prod` — o único caminho para migration em produção: só `deploy`, exige digitar o host, recusa endpoint pooled | `packages/db/scripts/migrate-prod.mts` |
| A topologia real do banco, que o `AGENTS.md` não registrava | bloco 🔴 no `AGENTS.md` |

⚠️ O hook **não alcança `prisma migrate dev`** — ele cria shadow database
sozinho e oferece resetar ao detectar drift. Por isso o `migrate:prod` existe.

---

## 2. Produção agora é um banco separado

Feito em 07/08. Antes eram a mesma instância Neon.

| | dev | produção |
|---|---|---|
| Endpoint | `ep-falling-mouse-ac8j4kxb` | `ep-solitary-paper-acgp34ew` |
| Região / PG | sa-east-1 / 17 | sa-east-1 / 17 |
| `zyma_app` | ✓ | ✓ |
| `zyma_admin` | não existe | ✓ |
| Muros de escrita (4 tabelas) | ✓ | ✓ **(B55 fechado)** |
| `PlanPricing` | ✓ 6 linhas (Stripe test) | vazio — **espera o Stripe live** |
| Contas/clínicas de teste | ✓ | vazio, como deve ser |

**A matriz de papel por variável está em `docs/ENVS-POR-APP.md`.** Resumo:
`DIRECT_URL` significa "sem pooler", **não** "como owner". Na Vercel os dois
levam o papel restrito; o owner nunca sai da máquina.

**Rotina para migrar produção:** descomentar o bloco de prod no
`packages/db/.env` → `pnpm --filter @repo/db migrate:prod <host>` → **comentar
de volta na mesma hora**. Enquanto o bloco está ativo, tudo que lê aquele
arquivo fala com produção como owner, fora da RLS.

---

## 3. Sprint 2 — `done`

`SPEC-ADMIN-OPERACAO`, mergeado em `dev` (nada no `origin`).

- **2.1** `Announcement` global (sem `tenantId`/RLS, D50) + `AnnouncementRead`
  **com** `tenantId` e **sob** RLS. A assimetria é o ponto — a SPEC dizia o
  contrário e foi corrigida.
- **2.2** `/avisos` no admin, reusando o mecanismo de navegação em voo do sprint
  1 (extraído para `apps/admin/lib/navegacao-em-voo.ts`; os 52 testes daquele
  sprint passaram sem alteração).
- **2.3** entrega no sino do `apps/web`, fan-out na leitura.

**Os quatro gates 🟢**, validados por mutação em duas rodadas independentes. O
`evaluator` devolveu o sprint na 1ª rodada porque o `testar-sistema` tinha
ficado condicional e as correções entraram depois dele.

**Dois defeitos meus que os gates pegaram:** o sino era inalcançável por teclado
(link e "Dispensar" soltos dentro de `role="menu"`), e o `zyma_app` herdou
escrita em `Announcement` pelo `ALTER DEFAULT PRIVILEGES` — abrindo uma via de
publicar para toda a base sem passar pela trilha de auditoria.

---

## 4. Sprint 3 — ainda NÃO destravado (correção: eu tinha dito o contrário)

**`sprints[2].pre_requisito` no JSON é `7`, não `1`.** O sprint 3 (fila de
suporte) tem busca por assunto no baseline dele — se rodar antes do sprint 7
(busca/paginação da lista de clientes, que corrige o B48), essa segunda busca
nasce com o mesmo defeito de acento. A própria SPEC registra a ordem:
`sprints[6].nota_de_sequencia` diz que o sprint 7 "roda ENTRE o sprint 2 e o
3". **Prompt pronto:** `docs/prompt-claude-code-admin-sprint-7.md`. Rode-o
antes de tentar o sprint 3.

O que mudou a favor do sprint 3 nesta sessão (continua valendo, só a ordem que
estava errada):

- **O `/suporte` está exposto no nav** do app, para todos os papéis
  (`apps/web/components/dashboard/nav.ts:77`). A "decisão pendente" que o prompt
  do sprint 2 menciona já estava tomada no código.
- **Existe e-mail de aviso quando uma clínica abre chamado**
  (`apps/web/lib/support-inbox.ts`, env `SUPPORT_INBOX_EMAIL`). Ele leva **só**
  categoria, clínica e id — nunca assunto nem corpo, que são texto livre e podem
  conter dado de paciente. **Sem link, de propósito: a tela de fila é o sprint 3.
  Quando ela existir, o template ganha o botão** (`supportTicketOpenedEmail` em
  `lib/email-templates.ts`).
- O sprint 3 vai precisar do `zyma_admin` com GRANT em `SupportTicket` e
  `SupportMessage` — hoje o `grant-admin-write.sql` **não os concede**. É um
  passo novo lá, no mesmo molde do `Announcement`.

---

## 5. Ambiente de teste — como reconstruir

```
pnpm --filter web seed:contas   # largura: 6 contas, 22 clínicas, 6 avisos
pnpm --filter web seed:dev      # profundidade: 1 clínica, 6 encontros
pnpm --filter admin admin:create-user --email … --name …   # o AdminUser
```

Seis contas, senha `SenhaForte123`, uma por bifurcação do guard:
`admin-qa@zyma.dev` (ADMIN,MEDICO) · `medico-qa@` (MEDICO puro) ·
`secretaria-qa@` · `sem-clinica-qa@` (onboarding) · `assento-pausado-qa@` ·
`sem-assinatura-qa@` (gate de cobrança).

⚠️ `admin:create-user` lê o `.env.local` do `apps/admin` — aponte para o banco
certo antes de rodar.

---

## 6. O que o sprint 7 (entre o 2 e o 3) tem para medir

O seed já deixou o **B48 reproduzível com número**, no banco de dev:

```
"clinica"  alcança  3 de 22
"clínica"  alcança 10 de 22
CNPJ sem pontuação  →  0 resultados
```

São exatamente os dois defeitos que o sprint 7 corrige (D58: normalização no
CÓDIGO, coluna `searchKey` por extensão do Prisma Client).

---

## 7. Aberto, com dono

| ID | O quê | Dono |
|---|---|---|
| B50 | nav de 4 itens nasce cortado em 375px | `design-mobile` |
| B51 | `[&_svg]` do `DropdownMenuItem` vaza para conteúdo composto | `frontend-developer` |
| B52 | sino inteiro entrega corpo a 12px, fora da escala do DS | `frontend-developer` |
| B53 | pílula `neutral` dá 1,03:1 contra a linha zebrada | dono da paleta |
| B54 | editor de avisos usa fuso do navegador, tabela usa São Paulo fixo | `fullstack-developer` |
| B36 | foco após exclusão bem-sucedida | — |

**Nunca executado por ninguém:** a conferência **visual autenticada** de
`/avisos` em 375px. Agora é possível (há `AdminUser` e clínicas), mas não foi
feita.

**Decisões do dono, registradas:** os segredos do Better Auth **não** serão
trocados entre dev e produção (com o mesmo `BETTER_AUTH_SECRET`, um cookie
emitido no localhost vale em produção — irrelevante sem clínica real, vira
caminho de acesso quando houver).

---

## 8. Números

741 testes verdes: `web` 302 · `admin` 162 · `@repo/ui` 69 ·
`@repo/contracts` 208. `lint` e `check-types` OK nos cinco pacotes.
