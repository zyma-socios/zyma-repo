# Relatório - Dívida de banco e superfícies expostas (Épico 15)

Data: 2026-07-21 · Branch: `fix/banco-superficies` (base: `dev`)

Verificação pelo turbo, tudo verde: `pnpm lint` (6/6), `check-types` (7/7), `test` (4/4), `build` (3/3).

---

## Bloco 1 (P0) — `api/dev-storage` e varredura de rotas

### 1.1 — A rota existia no build de produção. Sim.

**Achado, e é o mais importante deste épico:** o 401 do Épico 14 não fechou a questão. A rota continuava **compilada e montada em produção** — verificado no build:

```
.next/server/app-paths-manifest.json → "/api/dev-storage/[key]/route"
.next/server/app/api/dev-storage/[key]/route.js  (924 bytes)
```

**Correção:** exclusão de **build**, não de runtime. O arquivo virou `route.dev.ts` e o `next.config.ts` só reconhece a extensão `dev.ts` como rota fora de produção:

```ts
pageExtensions: isProd ? ["tsx","ts","jsx","js"] : ["dev.ts","tsx","ts","jsx","js"]
```

**Provado nos dois sentidos:**
- produção: após rebuild, `dev-storage` **ausente** do `app-paths-manifest.json` e sem `route.js` compilado;
- desenvolvimento: rota viva e gateada — `401` sem sessão, `404` com sessão para chave inexistente.

### Calibragem do risco (o que dizer ao Dudu)

Isto é **achado de auditoria, não incidente reportável**, pelas evidências abaixo — mas a distinção depende de um fato que só você confirma (último item):

1. **Em produção a rota nunca serviu nada.** Mesmo montada, o handler tinha `if (NODE_ENV === "production") return 404` desde a origem. Não havia caminho para ler áudio em produção.
2. **A janela real de exposição era ambiente não-produção** (staging/homolog) — lá o `NODE_ENV` não é `production`, e até o Épico 14 não havia autenticação nenhuma: `GET` servia o objeto e `PUT` sobrescrevia qualquer chave.
3. **As chaves não são adivinháveis**: `tmp-audio/{tenantId}/{sessionId}/{timestamp}.webm` — dois cuids mais timestamp. Explorar exigiria conhecer a chave, que só vaza para quem já está autenticado na consulta.
4. **Pendente de confirmação sua:** existe (ou existiu) algum ambiente com `NODE_ENV != production` servindo **dado real de paciente**? Se a resposta for não — e tudo indica que o único ambiente é o dev local com dados de teste — não há dever de notificação sob a LGPD. Se for sim, muda a conversa.

> **Confirmado pelo Fabio em 21/07/2026: nunca houve paciente real em nenhum ambiente.** Todos os ambientes só tiveram dados de teste. Com isso, o achado do `dev-storage` fica **encerrado como auditoria, sem dever de notificação sob a LGPD**. Não é incidente reportável.

### 1.2 — Varredura de todas as rotas de API

| Rota | Autenticação | Autorização (papel/tenant) | Validação | PHI? | Achado |
|---|---|---|---|---|---|
| `worker/scribe` | Assinatura QStash (`Receiver.verify`), fail-closed; fallback interno só fora de produção | tenant do payload, usado **depois** da verificação; I/O via `withTenant` | `ScribeJobSchema` → 400 | sim | **corrigido:** `verify()` não amarrava a assinatura ao endpoint |
| `assinatura/callback` | Sessão exigida | `state` de uso único + dono + expiração, sob `withTenant` | `state` obrigatório | não | ver "aceitos" abaixo |
| `consulta/[id]/stream` | `getApiContext()` | papel + tenant + **autoria** | id como chave | sim | **corrigido:** faltava autoria |
| `deepgram/token` | `getApiContext()` | papel + assinatura + **quota de IA** | sem body | não | **corrigido:** faltava quota |
| `calendar/[token]` | anônima por desenho; lookup sob RLS via `withFeedToken` | tenant/usuário derivados do feed | strip de `.ics` | **não** | ok — VEVENT só tem UID/datas/`SUMMARY:Consulta (Zyma)`/STATUS; sem nome, sem DESCRIPTION/ATTENDEE |
| `webhooks/stripe` | HMAC sobre o raw body, antes de qualquer uso | tenant do metadata só após verificar | idempotência por `StripeEvent.id` | não | ok — 503 se faltar o segredo |
| `auth/[...all]` | Better Auth | plugin `organization` (ac/roles) | Better Auth | não | ok — sem debug/telemetria, sem `disableCSRFCheck` |
| `dev-storage/[key]` | sessão + clínica ativa | só sessão (não escopa por tenant) | key crua | sim | **fora do build de produção** (1.1) |

**Corrigidos neste épico:**
- **Autoria no SSE** (`consulta/[id]/stream`): papel e tenant não bastavam — qualquer MEDICO da clínica assinava o stream de **qualquer** sessão e lia estado do rascunho e `errorMessage` do pipeline de consulta conduzida por outra pessoa. Agora aplica a mesma regra do `assertSessionAuthor` das actions.
- **Quota de IA** (`deepgram/token`): as actions do scribe checam a franquia, esta rota não — clínica com franquia esgotada seguia cunhando token, o que é custo real fora do plano. Agora devolve 402.
- **QStash amarrado ao endpoint**: `receiver.verify` passou a receber `url`, senão uma mensagem legitimamente assinada para outro endpoint da mesma conta poderia ser reapresentada aqui.
- **Comentário do `proxy.ts`**: a exceção `api/deepgram` existia no matcher e não estava documentada. Só comentário; o matcher não mudou.

**Aceitos e registrados (baixo/informativo):**
- `assinatura/callback`: sem verificação de origem do BRy — aceitável no padrão OAuth (a troca do código é servidor-a-servidor); a confiança está em sessão + `state` de uso único + dono + expiração. Um `state` capturado pode ser reapresentado dentro dos 15 min se o `completeAuth` falhar, mas só pelo próprio dono logado.
- `auth.ts` sem `trustedOrigins`/`baseURL` explícitos: a validação de origem depende de `BETTER_AUTH_URL` estar setado no ambiente.
- `dev-storage`: a `key` não é escopada por tenant. Fora de produção o risco é restrito a staging com dado real (ver 1.1).

---

## Bloco 2 (P0) — Baseline de migrations reconstruído

### O que havia

`_prisma_migrations` com **uma linha `0_init` de 08/07** com `applied_steps_count = 0` e log vazio — isto é, um marcador de baseline para um arquivo que nunca foi commitado. A pasta `prisma/migrations/` não existia. Tudo desde então entrou por `db push`.

### 2.2 — O schema mentia sobre o banco? Não.

```
prisma migrate diff --from-url $DEV --to-schema-datamodel schema.prisma --script
→ -- This is an empty migration.
```

Sem divergência, então não houve reconciliação a decidir (a condição de "pare e pergunte" não disparou). O baseline foi gerado a partir do schema: `0_init/migration.sql`, 798 linhas, incluindo as FKs compostas do Épico 13.

### 2.3 a 2.5 — Segurança virou migration

| Migration | Conteúdo |
|---|---|
| `0_init` | Tabelas, enums, índices, FKs (inclusive compostas). |
| `20260721000000_security_rls` | RLS `ENABLE` + `FORCE` e `tenant_isolation` em todas as tabelas com `tenantId`, mais as duas policies do `CalendarFeed`. Era o `sql/enable-rls.sql`, movido — **uma cópia só**: os scripts `db:rls`/`db:grants` apontam para os arquivos de migration. |
| `20260721000001_app_role_grants` | GRANTs do papel de runtime + `ALTER DEFAULT PRIVILEGES` + **verificação** do invariante de segurança. |

**Nota sobre o invariante do papel.** A intenção era `ALTER ROLE zyma_app NOSUPERUSER NOBYPASSRLS`, mas o Postgres exige superuser para mexer nesses atributos e o owner do Neon não é. Em vez de fingir que corrige, a migration **verifica e falha alto**:

```sql
IF r.rolsuper OR r.rolbypassrls THEN
  RAISE EXCEPTION 'zyma_app tem SUPERUSER ou BYPASSRLS: o app ignoraria o RLS.';
```

É melhor quebrar o deploy do que subir um app que enxerga todos os tenants. O P0 de 13/07 deixa de valer por confiança e passa a ser barrado por artefato.

### 2.4 — Descompasso de papel corrigido

`provision-app-role.sql` provisionava **`app_user`**, um papel que nunca existiu. O runtime usa **`zyma_app`** e o runtime vence. O arquivo foi reescrito e ficou reduzido ao **único passo manual justificável**: dar `LOGIN` + senha (senha não vai para o git). Todo o resto — grants, default privileges — é migration.

### 2.6 — Baseline aplicado

A linha órfã `0_init` (marcador de 08/07, `applied_steps_count = 0`, arquivo inexistente) foi **removida** e as três migrations marcadas como aplicadas. Decisão e porquê: aquela linha não descrevia nada reproduzível e seu checksum apontava para um arquivo perdido; mantê-la só faria o histórico mentir de outro jeito. O nome `0_init` foi reaproveitado porque é honesto — é o baseline inicial, agora com o arquivo de fato no repo.

```
prisma migrate status → 3 migrations found · Database schema is up to date!
```

### Verificação obrigatória — feita, com banco descartável de verdade

Não havia docker, psql, neonctl nem chave de API da Neon. Mas o owner pôde criar um database no próprio projeto, então a verificação foi feita como o épico pede, e não por argumento indireto:

```
CREATE DATABASE zyma_shadow_tmp
DATABASE_URL=$SHADOW DIRECT_URL=$SHADOW prisma migrate deploy
  └─ 0_init  └─ 20260721000000_security_rls  └─ 20260721000001_app_role_grants
  All migrations have been successfully applied.

prisma migrate diff --from-url $SHADOW --to-url $DEV --script
```

```
-- This is an empty migration.
```

**Saída vazia:** um banco criado do zero, só com o que está no repositório, reproduz o dev exatamente. No banco recriado também foi conferido:

- RLS: **8/8** tabelas verificadas com `relrowsecurity` **e** `relforcerowsecurity`;
- **23 policies** criadas, incluindo as duas do `CalendarFeed` (`tenant_isolation`, `public_token_lookup`);
- `zyma_app` presente, `rolsuper=false`, `rolbypassrls=false`;
- **DEFAULT PRIVILEGES provado**: tabela criada **depois** do provisionamento já nasceu com `SELECT/INSERT/UPDATE/DELETE` para `zyma_app` — é exatamente a classe de bug que quebrou a `/agenda`, agora fechada.

O database descartável foi removido ao final (`DROP DATABASE ... WITH (FORCE)`; nenhum `zyma*` restante).

### 2.7 — Fluxo documentado

`packages/db/README.md` novo: o fim do `db push`, como criar migration (`migrate dev`) e aplicar (`migrate deploy`), a tabela das três migrations, os dois papéis e seus propósitos, o comando de verificação, e os scripts destrutivos.

---

## Bloco 3 — Higiene

**3.1 — Placeholder do Épico 13.** Ainda faz sentido: é ele que mantém válidos os 3 agendamentos reparados (e seus rascunhos). Está claramente identificável — nome `Paciente indisponível (dado migrado)`, criado em 20/07, na Clínica Yan, com os 3 agendamentos. Não se confunde com paciente real.

**3.2 — Scripts destrutivos.** `migrate-finance-v1.ts` e `repair-cross-tenant-appointments.ts` têm **dry-run por padrão** (`--apply` para executar) e agora estão documentados no README, com o que cada um faz e o estado de execução.

**3.3 — Migração financeiro v1→v2 em produção: segue aberta.** No dev não há o que migrar (`AppointmentPayment` = 0 linhas, ledger com consulta = 0). A pendência é de produção e agora tem caminho seguro: com migrations reais, dá para aplicar schema e rodar o script com `--apply` de forma revisável.

---

## Fora do escopo, anotado

- `dev-storage` não escopa a `key` por tenant (só relevante fora de produção, onde a rota existe).
- `auth.ts` sem `trustedOrigins`/`baseURL` explícitos.
- `migrate dev` precisa de shadow database; no Neon isso significa criar um database descartável no projeto. Documentado no README.
