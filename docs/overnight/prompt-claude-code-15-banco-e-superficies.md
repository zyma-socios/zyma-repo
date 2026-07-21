# Épico 15 — Dívida de banco e superfícies expostas

> Branch: `fix/banco-superficies` (base: `dev`)
> Origem: achados dos Épicos 13 e 14. Nenhum é feature; todos são coisas que impedem levar o produto a produção com segurança.
> Ao final, rode `/security-review` no diff.

**Por que este épico existe:** hoje ninguém consegue reconstruir o banco a partir do repositório, e existe pelo menos uma rota servindo PHI sem autenticação. As duas coisas são baratas de resolver agora e caras depois que houver paciente real.

---

## Bloco 1 (P0) — `api/dev-storage` e varredura de rotas

O Épico 14 encontrou `apps/web/app/api/dev-storage/[key]/route.ts` **servindo áudio de consulta sem autenticação nenhuma** e aplicou um 401. Isso não fecha a questão.

**1.1 — a pergunta que ainda não foi respondida: essa rota existe no build de produção?**

Um 401 dentro do handler ainda deixa a rota montada e o código no bundle. Verifique e garanta que ela **não exista** em produção — checagem de `NODE_ENV` no nível do módulo, ou exclusão do build, não apenas um guard dentro do `GET`. Se estiver montada em prod hoje, registre isso no relatório de forma destacada: é a diferença entre "achado de auditoria" e "incidente reportável", e muda o que precisa ser dito ao Dudu.

Confirme também o que essa rota servia e por quanto tempo: se áudio de consulta esteve acessível por URL sem sessão em algum ambiente com dado real, isso tem consequência de notificação sob a LGPD. Se só houve dado de teste, registre isso explicitamente — a distinção importa.

**1.2 — varredura de TODAS as rotas de API**

Para cada handler em `apps/web/app/api/**/route.ts`, tabule no relatório: autenticação exigida, autorização (papel/tenant), validação de entrada, e se trafega PHI.

| Rota | O que verificar |
|---|---|
| `worker/scribe` | É chamada pelo QStash. **A assinatura do QStash é verificada?** Se não, qualquer um dispara processamento e potencialmente injeta payload. |
| `assinatura/callback` | Callback do BRy. Verifica assinatura/origem, ou aceita qualquer POST? |
| `consulta/[id]/stream` | SSE com dado clínico. O Épico 14 pôs 403 — confirme que checa **tenant e autoria**, não só sessão. |
| `deepgram/token` | Emite token efêmero. Tem gate de papel e de quota? Um token vazado vira custo. |
| `calendar/[token]` | Anônimo por design, sem PHI. Confirme que o ICS realmente não vaza nome de paciente. |
| `webhooks/stripe` | HMAC verificado ✓ (Épico 2). Só confirme que segue assim. |
| `auth/[...all]` | Better Auth. Confirme que não há rota de debug exposta. |
| `dev-storage/[key]` | Ver 1.1. |

Qualquer rota que não caiba nesse quadro, adicione.

---

## Bloco 2 (P0) — reconstruir o baseline de migrations

### Estado atual (já apurado, não reinvestigue)

- Existe `_prisma_migrations` no banco com **um único registro `0_init` de 08/07**, e **não existe** `packages/db/prisma/migrations/` no repositório.
- Tudo desde então entrou via `db push`: tabelas do financeiro v2 (Épico 12) e as FKs compostas (Épico 13).
- `CalendarFeed` tinha **duas policies de RLS que não estavam em nenhum SQL do repo** (Épico 14 versionou; é sintoma do mesmo problema).
- `packages/db/prisma/sql/provision-app-role.sql` provisiona um papel **`app_user`**, enquanto o runtime usa **`zyma_app`**.

Traduzindo: o banco de dev é a fonte da verdade de fato, e o repositório não o descreve. Não há caminho revisável para produção, e o P0 de segurança de 13/07 (papel sem BYPASSRLS) está aplicado por confiança, não por artefato.

### Objetivo

Ao final deste bloco, `prisma migrate reset` num banco descartável tem que produzir um schema **idêntico** ao de dev, incluindo RLS, policies, papel e grants.

### Passos

**2.1** Trabalhe num **banco descartável** (branch do Neon ou Postgres local). Não experimente no dev.

**2.2** Gere a migration inicial a partir do estado atual do dev:
```bash
npx prisma migrate diff \
  --from-empty --to-schema-datasource packages/db/prisma/schema.prisma \
  --script > packages/db/prisma/migrations/0_init/migration.sql
```
Compare com o banco real (`--from-url` do dev `--to-schema-datamodel`) e resolva qualquer divergência: se aparecer diferença, o `schema.prisma` está mentindo sobre o banco e isso precisa ser reconciliado **antes** de baselinar.

**2.3** Traga para dentro de migrations o que hoje é passo manual: `enable-rls.sql` e o provisionamento de papel. Podem ser migrations próprias, idempotentes (`DROP POLICY IF EXISTS`, `CREATE ROLE IF NOT EXISTS`), rodando **depois** da criação das tabelas. O objetivo é que nenhum passo de segurança dependa de alguém lembrar de rodar `pnpm db:rls`.

**2.4** Corrija o descompasso de papel: o repo diz `app_user`, o runtime usa `zyma_app`. **O runtime vence** — é o que está em produção. Renomeie no SQL e confirme que o script provisiona exatamente o papel que o `DATABASE_URL` usa, `NOSUPERUSER` e `NOBYPASSRLS`.

**2.5** Adicione `ALTER DEFAULT PRIVILEGES` ao provisionamento, para que **toda tabela criada depois** já nasça com os grants do papel de runtime. Sem isso, a próxima tabela nova repete a classe de bug que quebrou a `/agenda`.

**2.6** Baseline no dev (que já tem os objetos):
```bash
npx prisma migrate resolve --applied 0_init
```
Confira o que fazer com a linha `0_init` órfã de 08/07 antes — se o nome colidir, resolva de forma que o histórico fique honesto, e explique a decisão no relatório.

**2.7** Documente o fluxo novo no `README.md` do `packages/db`: como criar migration, como aplicar em produção (`migrate deploy`), e o fim explícito do `db push` fora de protótipo local.

### Verificação obrigatória deste bloco

```bash
# num banco descartável, do zero:
npx prisma migrate reset --force
# depois:
npx prisma migrate diff \
  --from-url "$DISPOSABLE_URL" --to-url "$DEV_URL" --script
```
O segundo comando tem que sair **vazio**. Se sair qualquer coisa, o baseline não descreve o banco e o bloco não está pronto. Cole a saída no relatório.

Verifique também, no banco recriado: RLS habilitado **e forçado** em todas as tabelas esperadas, policies presentes, papel de runtime existente sem BYPASSRLS, e grants aplicados — inclusive numa tabela criada após o provisionamento, para provar que o DEFAULT PRIVILEGES funciona.

---

## Bloco 3 — higiene que os épicos anteriores deixaram

**3.1** O Épico 13 criou um paciente placeholder na Clínica Yan para reapontar 3 agendamentos cross-tenant. Verifique se ele ainda faz sentido existir e se está claramente identificável como dado de reparo (não como paciente real).

**3.2** O script de reparo `migrate-finance-v1.ts` e o do Épico 13 continuam no repo. Confirme que ambos têm dry-run default e estão documentados no README — script destrutivo sem documentação é acidente futuro.

**3.3** Registre no relatório o estado da pendência de migração do financeiro v1→v2 em produção (`--apply`), que segue aberta desde a Onda 2 e agora depende deste épico para ter um caminho seguro.

---

## Verificação (DoD)

- [ ] `api/dev-storage` comprovadamente ausente do build de produção, com evidência no relatório
- [ ] Quadro de todas as rotas de API preenchido, com autenticação e autorização confirmadas uma a uma
- [ ] `migrate diff` entre banco recriado do zero e o dev sai **vazio** (saída colada no relatório)
- [ ] RLS, policies, papel e grants todos versionados em migrations, nenhum passo manual restante
- [ ] `provision-app-role.sql` provisiona o papel que o runtime realmente usa
- [ ] `ALTER DEFAULT PRIVILEGES` provado com uma tabela criada depois
- [ ] `README.md` do `packages/db` com o fluxo novo e o fim do `db push`
- [ ] `pnpm lint`, `check-types`, `test`, `build` verdes pelo turbo
- [ ] Relatório em `docs/overnight/RELATORIO-BANCO-SUPERFICIES.md`

---

## Fora do escopo

Design, financeiro ERP, site, IA, ICP. Se esbarrar, anote no relatório.

**Se em 2.2 o `schema.prisma` divergir do banco real de forma que exija decisão** (coluna que existe só de um lado, tipo diferente), **pare e pergunte**. Reconciliar schema com dado é o tipo de coisa que não se adivinha.
