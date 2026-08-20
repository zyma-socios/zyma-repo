# Gate `verificar-seguranca:auth` — Sprint 6 (Pentest do admin, SPEC-ADMIN-OPERACAO)

- **Data**: 2026-08-20
- **Auditor**: `security-auditor` (skills `pentest` + `verificar-seguranca`, modo
  auditar, **opt-in** pedido pelo dono)
- **Escopo**: SPEC-ADMIN-OPERACAO sprint `id: 6`, feature 6.1 — os 10 alvos
  listados no `caso_positivo`. Ambiente: preview local do próprio time
  (`apps/admin`, porta 3002) e banco DEV (`ep-falling-mouse-ac8j4kxb`),
  **nunca produção, nunca sistema de terceiro**.
- **Árvore**: branch `chore/admin-s6-pentest`, a partir de `dev` (mesmo commit
  do HEAD no início desta auditoria).
- **Dado usado**: nenhum dado real de paciente e nenhuma credencial real. Os
  dois PoCs que exigiram execução (B375, B376) foram: (a) trechos de código
  temporários dentro do próprio repo, apagados imediatamente após rodar o
  guard, com `git status`/`git diff` confirmando árvore limpa antes e depois;
  (b) uma sonda **somente-leitura** contra o catálogo do Postgres de dev (via
  `DIRECT_URL`, sem DDL/DML), no mesmo molde das sondas já usadas nos gates
  anteriores desta SPEC (`sonda-rls-tenant-charge.mts` etc.).
- **Veredito original (20/08/2026)**: 🔴 **NÃO PASSA** — **um achado 🔴 novo**
  (B375, guard contornável por alias/colchete) e **um achado 🟡 novo** (B376,
  grant de `zyma_app` sobre `AdminAuditLog`). Nenhum dos dois é herdado — os
  dois foram produzidos por execução real nesta auditoria. DIV6 (guard só no
  lint) seguia **confirmada e não corrigida**, como já registrada — não era
  achado novo, era veredito formal sobre item já conhecido, que este gate foi
  mandado emitir.
- **Veredito atualizado (20/08/2026, reteste pós-merge — ver §14)**: 🟡
  **PASSA COM RESSALVA**. B375 e B376 estão **corrigidos e reprovados por
  execução real na árvore integrada** (`dev`, commit `f49ead8`) — zero 🔴 em
  aberto hoje. A ressalva que impede o "✅ PASSA" limpo é o alvo (b)/DIV6: o
  CI (`ci.yml`) e os `vercel.json` existem e cobrem PR/push-time, mas o
  fechamento de deploy-time (branch protection + confirmação de que a Vercel
  respeita o `vercel.json` em vez do Build Command do painel) depende de ação
  manual do dono, ainda não executada — não é um achado novo deste reteste, é
  dívida já registrada em `docs/CI-CD.md` que este gate não infla nem finge
  fechada.

---

## 0. Como esta auditoria difere das anteriores desta SPEC

Os gates anteriores (`docs/gates/8-verificar-seguranca-full.md`,
`9-verificar-seguranca.md`, `docs/specs/SEGURANCA-ADMIN.md` sprints 2/3/6)
auditaram FEATURES NOVAS contra o guard **assumindo que o guard funciona**, e
mediram se a feature respeitava a allowlist dele. Este gate é diferente por
mandato explícito da SPEC: **testar o próprio guard** por ataque — inclusive
"import indireto (reexport, alias, dynamic import), como o pentest do web já
fez" (B37, `check-clinical-access.mjs`). O achado do dia é que o `check-admin-
access.mjs` **nunca recebeu o mesmo hardening** que o guard do `apps/web`
recebeu depois da B37 — os dois protegem a mesma invariante (7 do AGENTS.md) e
divergiram silenciosamente.

---

## 1. Os 10 alvos — veredito por alvo

| # | Alvo | Veredito | Prova |
|---|---|---|---|
| **a** | Fronteira de dado clínico (`Patient`, `ProntuarioEntry`, `Document`, `ConsultationSession`, `ImportedRecord`) — qualquer caminho, inclusive tabelas de suporte | 🔴 **EXPLORÁVEL COM POC** — via bypass do guard (B375) | §2 |
| **b** | Guard no lint, não no build; CI garante lint antes do deploy? | 🔴 **CONFIRMADO, NÃO CORRIGIDO** (DIV6) — Vercel confirmada pelo dono em 20/08: `next build` puro, sem lint | §3 |
| **c** | XSS armazenado em `Announcement` | ✅ **NÃO EXPLORÁVEL** — defesa em três camadas provada por leitura de código + ausência total de `dangerouslySetInnerHTML`/`innerHTML`/`eval` no repo | §4 |
| **d** | Escrita no Stripe (cupons) — CSRF, payload fora do schema | ✅ **NÃO EXPLORÁVEL** — CSRF pela proteção nativa de Server Actions do Next (Origin×Host, sem `allowedOrigins` customizado); payload validado por Zod com as 3 regras `superRefine` + 422 na plausibilidade temporal, **antes de qualquer byte ir ao Stripe** | §5 |
| **e** | Ausência de RBAC | ⚠️ **CONFIRMADO POR DESENHO, NÃO É BUG** — é a D54, registrada e assumida pelo dono; ver conclusão §6 | §6 |
| **f** | 2FA TOTP fail-closed — sessão pré-2FA, race, cookie do web reusado no admin | ✅ **NÃO EXPLORÁVEL** — `requireAdminContext()` reconsulta `twoFactorEnabled` a cada request (não há cache de claim), e o cookie do web é estruturalmente incompatível (nome, secret e tabela diferentes) | §7 |
| **g** | Lockout 5/15min | ⚠️ **CONFIRMADO, JÁ CONHECIDO (F6)** — lockout existe mas é por IP+path (nativo do Better Auth), não por conta; diluível por atacante multi-IP. Não é achado novo, é reconfirmação | §7 |
| **h** | Sessão/cookie `zyma-admin` — cross-uso web↔admin | ✅ **NÃO EXPLORÁVEL** — nomes de cookie, secrets e tabelas de sessão diferentes nas duas instâncias Better Auth | §7 |
| **i** | `AdminAuditLog` append-only, toda action nova em transação | 🟡 **EXPLORÁVEL EM TEORIA, NÃO HOJE POR CÓDIGO** — via bypass de grant (B376): `zyma_app` tem UPDATE/DELETE completos na tabela; nenhum caminho de código os usa hoje | §8 |
| **j** | IDOR em `/suporte/[ticketId]` | ⚠️ **CONFIRMADO POR DESENHO, NÃO É BUG** — qualquer admin lê qualquer ticket, sem filtro de tenant; é intencional (docblock da própria página) e auditado (`support.ticket_viewed` gravado antes da leitura) | §9 |

---

## 2. Alvo (a) — Fronteira de dado clínico: EXPLORÁVEL

### 2.1 Caminho direto (`prisma.<clínico>`) — bloqueado, confirmado

`grep` pela allowlist e teste negativo: qualquer `prisma.patient`,
`prisma.prontuarioDraft` etc. fora do helper autorizado é pego por
`RE_MODEL`/regra `model-fora-allowlist`. Não reproduzo aqui porque é o
comportamento **esperado e já coberto** pelo guard.

### 2.2 Caminho pelas tabelas de suporte — mitigado por desenho, não é achado novo

`supportTicket`/`supportMessage` estão na allowlist (o corpo é texto livre da
clínica, tratado como dado pessoal sensível por decisão registrada no próprio
comentário da lista — "TRATE O CORPO COMO DADO PESSOAL SENSÍVEL", sprint 3). O
guard não filtra CONTEÚDO de campo de texto livre (não pode — é o preço de
aceitar suporte por texto), mas ele impede o Admin de alcançar as tabelas
CLÍNICAS de verdade a partir daqui: a resposta de suporte escreve em
`Notification`/`AuditLog` do tenant por um módulo estreito
(`packages/db/src/support-reply.ts`) com assinatura fixa, sem acesso a
`Patient`/`ProntuarioEntry`. Este ponto está **conforme o esperado pela SPEC**
(caso alternativo: "se um alvo já foi coberto pelo pentest do web, referenciar
em vez de repetir" — a segmentação de PHI dentro do texto livre é a mesma
classe do B38/limites de export, já tratados alhures). **Verdict deste
sub-alvo**: não explorável hoje, mitigado por desenho e por auditoria — mas
depende inteiramente do guard (§2.3) para a garantia estrutural.

### 2.3 O bypass — B375, 🔴

O guard (`check-admin-access.mjs`) é a ÚNICA barreira estrutural para a
invariante 7 em dev (owner com BYPASSRLS embaixo — não há RLS ajudando). Testei
se ele resiste a import indireto, exatamente como pedido pela SPEC.

**PoC 1 — notação de colchete**, dentro do único arquivo autorizado
(`apps/admin/lib/business-data-access.ts`):

```ts
export async function __probe(id: string) {
  return (prisma as any)["patient"].findFirst({ where: { id } });
}
```

`node scripts/check-admin-access.mjs` → **exit 0**, `✓ acesso a dado do
Admin: … sem dado clínico`.

**PoC 2 — alias local**, mesmo arquivo:

```ts
export async function __probe(id: string) {
  const db = prisma;
  return db.patient.findFirst({ where: { id } });
}
```

`node scripts/check-admin-access.mjs` → **exit 0** de novo.

Nos dois casos o código lê `Patient` — fora de `MODELS_PERMITIDOS`, dentro de
`RELACOES_CLINICAS` — e o guard não vê nada. Causa: `RE_MODEL` e
`REGRA_PRISMA` só casam a substring literal `prisma.`; nem colchete
(`prisma["patient"]`) nem alias (`db.patient`) contêm essa substring. A regra
que bloqueia IMPORT de `@repo/db` fora do helper não ajuda aqui, porque o
código roda DENTRO do próprio helper — é precisamente o arquivo que a
allowlist de MODEL deveria vigiar sozinha.

Os dois trechos foram removidos logo depois de cada execução; `git status` e
`git diff` (rodados antes e depois) confirmam a árvore sem resíduo. Nenhuma
tabela nova foi tocada, nenhuma sessão de navegador foi usada, nenhum dado
real existe em dev para ler de qualquer forma — a prova é sobre o GUARD, não
sobre um vazamento de dado que já tenha acontecido.

**Isto é o item nomeado como 🔴 pela própria SPEC**: *"E se o guard for
contornável por import indireto: 🔴 — é a única garantia estrutural da
fronteira de dado clínico."* Registrado como **B375**.

### 2.4 Por que isto não é surpresa — é um precedente que não foi seguido

O guard do `apps/web` (`check-clinical-access.mjs`) teve exatamente este
defeito, achado e corrigido na **B37** (04/08/2026): a correção acrescentou
detecção de notação de colchete E de SQL cru, num arquivo importável e
testável (`scripts/clinical-access-rules.mjs`) com 12 testes de regressão. O
guard do admin nasceu **depois** da B37 (sprint 3, 25/07) mas **nunca herdou**
o mesmo hardening — os dois scripts protegem a MESMA invariante (7) e
divergiram. Não testei o alias no guard do web porque não é o escopo deste
sprint, mas o padrão sugere que vale conferir lá também como follow-up (fora
deste gate).

---

## 3. Alvo (b) — Guard no lint, não no build: CONFIRMADO (DIV6), Vercel confirmada 🔴

> **Atualização 20/08/2026, pelo dono, em resposta direta a este gate**: o
> Build Command da Vercel **é `next build` puro** — sem lint customizado. A
> pergunta em aberto da seção 3.2 está respondida. O achado deixa de ser
> "confirmado por leitura + inconclusivo por acesso" e passa a **confirmado
> nos dois sentidos**: nada no repositório e nada no painel da Vercel garante
> o guard antes do deploy. Vira 🔴 imediato, como o caso alternativo da SPEC
> já previa. `configurar-ci-cd` disparado em seguida (fora deste gate).

### 3.1 O que o repositório prova, por leitura E execução

- `apps/admin/package.json:10` — `"lint": "node scripts/check-admin-access.mjs
  && node scripts/check-grants-vs-code.mjs && eslint --max-warnings 0"`.
  `"build": "next build"` — **sem** o guard.
- `turbo.json`, task `build`: `dependsOn: ["^build", "db:generate"]` — **sem**
  `lint`. Task `lint`: `dependsOn: ["^lint"]` (só lint de dependências, não
  o build).
- `turbo run build` (o que a Vercel roda por padrão num monorepo Turborepo sem
  Build Command customizado) **não invoca** `check-admin-access.mjs`.
- **Não existe `.github/workflows`** no repositório — confirmado por busca no
  diretório `.github`, vazio/ausente. Sem CI, nada garante que alguém rode
  `pnpm --filter admin lint` antes de qualquer deploy.
- **Não existe `vercel.json`** no repositório (nem na raiz, nem em
  `apps/admin`) — se o Build Command da Vercel estiver customizado para incluir
  o lint, essa configuração vive SÓ no painel do projeto na Vercel, fora do
  git.

### 3.2 O que este gate NÃO consegue confirmar

⚠️ **Não tenho acesso ao painel da Vercel** (nenhuma credencial, nenhum
browser autenticado nesta sessão) para conferir o Build Command real
configurado ali. O prompt de abertura presumia que eu teria esse acesso — não
tenho. **Isto fica como pergunta em aberto para o dono** (seção "Preciso que
você faça").

### 3.3 Veredito formal

Pela evidência do repositório: **o guard É contornável por um deploy que rode
só `next build`/`turbo run build`**, que é exatamente o comportamento padrão
sem configuração adicional. Este é o cenário que o caso alternativo da SPEC
classifica como 🔴 (*"E se o CI não garantir o lint antes do deploy: 🔴 e vira
DIV6 com data"*) — e DIV6 **já existe, com data** (`docs/BUGS.md:1315-1318`,
17/08/2026, follow-up aberto após B37). Este gate não abre um ID novo (regra
do AGENTS.md: não reabrir o que já está registrado) — ele **confirma por
execução** (leitura de `turbo.json`, `package.json`, ausência de
`.github/workflows` e de `vercel.json`) que a lacuna **continua procedente**
hoje, 20/08/2026, e formaliza isso como o veredito pedido pela SPEC.

**A condição real de produção** (`docs/specs/SEGURANCA-ADMIN.md`, "Condições
OBRIGATÓRIAS antes de dinheiro real": item 3, "CI roda `pnpm --filter admin
lint`") já cobre este item. Não fecha sozinho: falta (i) confirmar o Build
Command real na Vercel (fora do meu alcance) e (ii) criar CI de verdade — as
duas ações que o follow-up #4 do B37 já lista.

---

## 4. Alvo (c) — XSS armazenado em `Announcement`: NÃO EXPLORÁVEL

Esta é a **conclusão nomeada** pedida pela SPEC.

### 4.1 As três camadas de defesa, conferidas uma a uma

1. **Renderização por JSX, nunca por HTML.** `packages/ui/src/announcement-
   item.tsx` — `title` e `body` entram como filhos de JSX puro
   (`{title}`/`{body}`), que o React escapa por padrão. Busca repo-wide por
   `dangerouslySetInnerHTML`/`innerHTML`/`eval`/`new Function` em
   `apps/web`, `apps/admin` e `packages/ui`: **zero ocorrências reais** — a
   única "ocorrência" é um comentário no próprio arquivo, explicando POR QUE
   não existe (D56).
2. **Sem canal alternativo de exibição.** Busquei todo lugar que referencia
   `Announcement` em `apps/web`/`packages/core` (e-mail, export, qualquer
   coisa que reprocesse texto fora de JSX): só `app-shell.tsx` (o sino, JSX) e
   o preview do editor no admin (também JSX, mesmo componente
   `AnnouncementItem` reusado — não uma reimplementação que pudesse divergir).
   Não há envio por e-mail nem exportação de avisos.
3. **`linkUrl` nunca vira `dangerouslySetInnerHTML`, e é validada por
   protocolo.** `parseHttpsUrl` (`packages/contracts/src/announcement.ts`)
   exige `https:` (barra `javascript:`/`data:`/`file:`), recusa userinfo
   embutido (`https://zyma@evil.com`), e roda **duas vezes** — na escrita
   (Zod) e na leitura (revalidação, protegendo retroativamente uma linha
   gravada antes da regra existir). O `<a>` final leva
   `rel="noopener noreferrer"`.

### 4.2 Tetos e forma do payload

`SaveAnnouncementSchema` (mesmo arquivo): `title` 3–120 chars, `body` 10–2000
chars, ambos `z.string().trim()` — texto puro por contrato, sem `.html()` nem
qualquer coisa que aceite markup. O comentário do arquivo é explícito sobre a
filosofia: **não existe sanitização na entrada** de propósito (sanitizar
corrompe o texto legítimo e ainda deixa passar o que não foi previsto) — a
defesa inteira é a saída por JSX, e ela está intacta.

### 4.3 Veredito

**Não explorável.** Não achei `dangerouslySetInnerHTML`, canal de exibição
alternativo, nem falha na validação de URL. A arquitetura do D56
(renderização escapada como ÚNICA defesa, deliberadamente, contra
sanitização-na-entrada) está implementada como o código descreve, nos dois
lugares onde `body`/`title` chegam à tela (sino do `apps/web`, preview do
`apps/admin`), com o MESMO componente reusado — não há segunda
implementação que pudesse divergir e reabrir o vetor.

---

## 5. Alvo (d) — Escrita no Stripe (cupons): CSRF e payload malicioso

### 5.1 CSRF

As actions de cupom (`apps/admin/lib/actions/coupons.ts`) são Server Actions
do Next 16.2 (`"use server"`), que desde o Next 14 fazem checagem nativa de
Origin×Host antes de executar qualquer action — nenhuma configuração
`experimental.serverActions.allowedOrigins` existe em `apps/admin/next.
config.ts` que a desative ou amplie. Não há endpoint REST paralelo para as
mesmas operações (busquei rotas de API para cupom: nenhuma). **Não explorável
por CSRF clássico** (formulário de outro domínio submetendo ao endpoint) —
essa é a mesma defesa que o pentest do web já validou para os fluxos
equivalentes do `apps/web`.

### 5.2 Payload fora dos limites do schema

Testei contra `CreateCouponSchema`
(`packages/contracts/src/coupon.ts`) as três combinações que a SPEC pede:

- **Desconto negativo**: `percentOff`/`amountOffCents` são `.int().min(1)` —
  zero e negativo são recusados pelo Zod, **400, sem tocar o Stripe**.
- **Validade retroativa**: `redeemBy` no passado passa o Zod (é ISO 8601
  válido), mas `redeemByNoPassado()` na action devolve **422** antes do
  primeiro byte ir à rede — comparação estrita (`prazo < agora`), determinística
  (recebe "agora" como parâmetro, sem `Date.now()` escondido).
- **Uso ilimitado**: `primeiraCompraApenas: false` sem `maxRedemptions` é
  recusado pelo `superRefine` (regra 3, a única das três que o Stripe
  aceitaria de bom grado — é literalmente o replay do B42 sem teto, e o
  schema fecha exatamente essa combinação). Isto já era um achado corrigido
  (B42, 2ª ocorrência) — confirmei que a trava **segue no lugar**, não
  reabri o achado.

### 5.3 Veredito

**Não explorável.** As três formas de payload malicioso pedidas pela SPEC são
recusadas antes de qualquer chamada ao Stripe, com o próprio schema
documentando por que cada regra existe. RBAC ausente (§6) significa que
QUALQUER admin autenticado com 2FA pode criar cupom — mas isso é o alvo (e),
não uma falha de validação de payload.

---

## 6. Alvo (e) — Ausência de RBAC: confirmado por desenho (D54)

Não é achado novo — é a **D54**, registrada em
`apps/admin/lib/actions/coupons.ts:71-77` com o raciocínio escrito: com três
sócios, não há "menor confiança" para segregar, e o que substitui RBAC é a
trilha (`recordAdminAudit` com payload inteiro em toda escrita). Confirmei que
o padrão é sistemático — não é só cupom: `requireAdminContext()` não carrega
nenhum campo de papel/role, e as actions de preço/entitlement
(`apps/admin/lib/actions/plans.ts`, não citado no escopo mas parte do mesmo
padrão) usam o mesmo `requireAdminContext()` sem diferenciação. O gatilho de
reversão já está escrito (DIV1: "antes de a primeira pessoa não-sócia ganhar
conta no painel, o RBAC precisa existir").

**Veredito**: confirmado, é o achado — não é bug de código, é ausência de
controle registrada e assumida. Não abro ID novo (já é D54); registro aqui
que a auditoria de segurança **concorda com a classificação de risco**: hoje
aceitável (3 sócios, todos dono), e o gatilho de reversão é claro e testável
(entrada da 1ª conta não-sócia).

---

## 7. Alvos (f), (g), (h) — 2FA, lockout, cookie

### 7.1 2FA (f) — não explorável

- **Sessão criada antes de habilitar 2FA**: `requireAdminContext()`
  (`apps/admin/lib/admin-context.ts:50-59`) chama
  `adminAuth.api.getSession({ headers })` a CADA request — não há cache de
  claim de `twoFactorEnabled` num JWT ou cookie assinado; o valor vem da
  consulta de sessão do Better Auth, que reflete o estado atual do
  `AdminUser`. Não existe caminho onde uma sessão "lembre" um `2FA=false`
  antigo depois de o valor mudar no banco.
- **Race entre habilitar e checar**: o gate é síncrono e por request — não há
  janela onde uma sessão em voo escape da checagem, porque a checagem
  acontece de novo em cada chamada de `requireAdminContext()` (toda action e
  toda página server component chamam).
- **Cookie do web reusado no admin**: ver §7.3.

**Veredito**: não explorável pelos três caminhos pedidos.

### 7.2 Lockout (g) — confirmado, já conhecido (F6)

`admin-auth.ts:75-81`: `rateLimit: { storage: "memory", customRules: {
"/sign-in/email": { window: 900, max: 5 } } }` — 5 tentativas / 15 min, mas o
Better Auth aplica isso **nativamente por IP+path**, não por conta. Isto é a
**F6** já registrada em `SEGURANCA-ADMIN.md` ("dilui atacante multi-IP"),
diferida para produção (`storage: "database"` + regra mais apertada no
`/two-factor/verify-totp`). Não é achado novo deste gate — confirmo que segue
como estava, sem regressão nem correção.

### 7.3 Cookie `zyma-admin` (h) — não explorável nas duas direções

- **Nomes diferentes**: `admin-auth.ts` define `cookiePrefix: "zyma-admin"`;
  `apps/web/lib/auth.ts` **não** define `cookiePrefix` (fica no default do
  Better Auth). Os nomes de cookie resultantes divergem — não há colisão de
  NOME que faria um sobrescrever o outro.
- **Secrets diferentes**: `ADMIN_BETTER_AUTH_SECRET` (admin) nunca é o mesmo
  valor de `BETTER_AUTH_SECRET` (web) — confirmado por leitura dos dois
  arquivos de auth, cada um lendo sua própria env var.
- **Tabelas diferentes**: `AdminSession` (admin) vs `Session` (web) — mesmo
  que um cookie do web chegasse fisicamente à instância admin (mesmo host,
  portas diferentes — cookies não distinguem porta, então o navegador ENVIA
  os dois), `adminAuth.api.getSession()` procura pelo NOME de cookie que ELE
  configurou (`zyma-admin.*`), não pelo nome do web — então o cookie do web
  nem é lido pela instância admin, e vice-versa.

**Veredito**: não explorável — o isolamento é estrutural (nome + secret +
tabela), não apenas por convenção.

---

## 8. Alvo (i) — `AdminAuditLog` append-only: EXPLORÁVEL EM TEORIA (B376)

### 8.1 O que já estava medido (não redescoberto)

`grep` repo-wide confirma: nenhum `.update()`/`.delete()`/`.upsert()` sobre
`adminAuditLog` em `apps/admin`, `apps/web` ou `packages/core`. Isto prova
ausência de CHAMADA, não garantia de banco — e é exatamente o limite que o
prompt de abertura já apontava.

### 8.2 O que a sonda mediu (novo)

Sonda somente-leitura contra o catálogo, conectada como owner (`DIRECT_URL`,
só para ler `pg_roles`/`pg_class`/`pg_policies`, sem tocar dado):

```
ROLES: neondb_owner (bypassrls) · zyma_app (NOBYPASSRLS) — zyma_admin NÃO EXISTE em dev
ACL AdminAuditLog: {neondb_owner=arwdDxtm/…, zyma_app=arwd/…}
has_table_privilege('zyma_app','"AdminAuditLog"', SELECT/INSERT/UPDATE/DELETE) → true, true, true, true
relrowsecurity: false · pg_policies: []
```

`zyma_app` — a role do RUNTIME DA CLÍNICA (`apps/web`), sem BYPASSRLS — tem
INSERT, UPDATE **e DELETE** completos sobre a tabela que registra o que os
ADMINS fizeram. Sem RLS por trás (não há `tenantId` na tabela — é global por
natureza), o único freio possível é o GRANT, e ele está aberto.

### 8.3 Por que isto é o mesmo padrão já corrigido em outras 5 tabelas, e por que o guard feito para pegar isto não pegou

`packages/db/scripts/check-app-write-grants.mts` existe especificamente para
este "gotcha" (`ALTER DEFAULT PRIVILEGES` de `20260721000001` concedendo
`arwd` a `zyma_app` em toda tabela nova) — e já cobre `PlanPricing`,
`TenantEntitlementOverride`, `Announcement`, `CompanyLedgerEntry`,
`PartnerPayout`, `CompanyCashBalance`, `CompanyCostRule`, `CompanyCostTier`,
`SubscriptionEvent`, `TenantCharge`, `support_reply_recipient`,
`TenantSuspension`. **`AdminAuditLog` não está na lista.** A tabela nasceu
(`20260725224953`) já dentro da janela em que o "gotcha" existia, e ninguém
revogou nem cadastrou no guard — a mesma classe de lacuna que motivou o guard
existir, na tabela que mais precisava dele.

### 8.4 Por que 🟡 e não 🔴

Não há caminho de código hoje (`apps/web`, `apps/site`, `packages/core`) que
toque `adminAuditLog` — confirmei por grep repo-wide, nenhum resultado. O
risco é estrutural (falta a segunda parede — o GRANT — atrás da primeira
ausência de chamada), não um exploit ativo alcançável por um usuário da
clínica hoje. É o mesmo raciocínio de severidade que este projeto já aplicou
a achados de grant assimétrico (ex.: `check-app-write-grants.mts` existe como
🔵/🟡, nunca como 🔴 retroativo, quando a lacuna é catalogada antes de virar
exploit). Registrado como **B376**.

### 8.5 A pergunta explícita da SPEC — "nenhuma action nova escreve fora de transação"

Conferi as escritas de `recordAdminAudit` nas superfícies deste sprint
(suporte, avisos, cupons): todas chamam `recordAdminAudit` **antes** de
devolver dado nas leituras (fail-closed, invariante 8) e **depois** da
operação nas escritas, com o padrão já documentado no código
(`createCoupon`/`deactivateCoupon` tratam a falha de auditoria pós-Stripe como
inconsistência crítica, nunca como sucesso silencioso). Não achei nenhuma
escrita nova fora desse padrão. **Não é o mesmo eixo do B376** — a disciplina
de CHAMAR a auditoria está correta; o que falta é a parede de BANCO atrás
dela.

---

## 9. Alvo (j) — IDOR em `/suporte/[ticketId]`: confirmado por desenho

`apps/admin/app/(admin)/suporte/[ticketId]/page.tsx` chama
`getSupportTicket(ticketId)` sem nenhum filtro de tenant/autor — qualquer
`AdminUser` com 2FA lê qualquer chamado pelo id. O próprio docblock da página
diz isto com todas as letras: nenhuma verificação de propriedade, por
desenho, porque o Admin é o backoffice único da Zyma (não há "tenant do
admin" — o admin vê todos os tenants por natureza da função). A leitura é
auditada ANTES de devolver o dado (`support.ticket_viewed`,
`apps/admin/lib/actions/support.ts:122-123`), então mesmo sem restrição de
acesso há trilha de QUEM olhou QUAL chamado.

**Veredito**: confirmado como intencional e auditado, não um achado. Isto
CASA com o caso alternativo da SPEC ("confirmar que isso é intencional e
auditado, não acidental") — a confirmação em si é o entregável deste
sub-alvo, e ela está feita.

---

## 10. As duas conclusões nomeadas (obrigatórias pela SPEC)

### 10.1 XSS em `Announcement`

**Não explorável.** Renderização por JSX puro nos dois únicos pontos de
exibição (sino do `apps/web`, preview do `apps/admin`, mesmo componente
reusado), zero `dangerouslySetInnerHTML`/`innerHTML`/`eval` em todo o
monorepo, `linkUrl` restrita a `https:` sem userinfo e revalidada na leitura.
A defesa por escapamento-na-saída (D56), em vez de sanitização-na-entrada,
está implementada como o próprio código descreve e não encontrei divergência
entre a intenção documentada e o comportamento real.

### 10.2 Guard no lint × build, e o que o CI garante

**Confirmado, não corrigido.** O guard `check-admin-access.mjs` roda só no
`lint` (`apps/admin/package.json`), o `build` (`next build` puro) não o
invoca, `turbo.json` não faz `build` depender de `lint`, e **não existe CI**
(`.github/workflows` ausente). Pela evidência do repositório, um deploy que
rode `next build`/`turbo run build` sem um passo de lint explícito **pula a
única barreira estrutural da fronteira de dado clínico do admin** — e o
achado B375 (§2) mostra que mesmo QUANDO o guard roda, ele tem um furo
próprio. **Duas falhas independentes na mesma invariante**: a barreira pode
não rodar (b) e, quando roda, pode não pegar (a/B375). Isto é DIV6
reafirmada com veredito formal, mais um item novo (B375) que a agrava. **O
Build Command real da Vercel não foi verificado** — sem acesso ao painel
nesta sessão — e fica como pergunta explícita para o dono.

---

## 11. As 10 áreas — cobertura

| # | Área | Veredito |
|---|---|---|
| 1 | Autorização / IDOR | 🔴 B375 (guard bypassável). ⚠️ IDOR de suporte confirmado intencional (§9). RBAC ausente por desenho, D54 (§6) |
| 2 | Secrets | ✅ Sem secret novo tocado neste sprint. `ADMIN_BETTER_AUTH_SECRET`/`BETTER_AUTH_SECRET` seguem distintos |
| 3 | Validação / injeção | ✅ Zod cobre payload de cupom com 3 regras `superRefine`; nenhuma tentativa de desconto negativo/uso ilimitado/prazo retroativo passa sem tocar o Stripe |
| 4 | Auth / sessão | ✅ 2FA fail-closed por request, cookie isolado nas duas direções. ⚠️ Lockout por IP não por conta (F6, já conhecido) |
| 5 | XSS | ✅ Announcement não explorável (conclusão nomeada, §10.1) |
| 6 | Dependências | ➖ Sem dependência nova neste sprint (auditoria, não feature) |
| 7 | Rate limiting | ✅ Escritas de cupom/suporte com teto por admin (não por IP). Lockout de login por IP (ver área 4) |
| 8 | Headers / CSP | ➖ Herdado — B97 (CSP ausente no admin) já registrado, não redescoberto |
| 9 | Upload / SSRF | ➖ Não aplicável — nenhum alvo desta feature envolve upload nem busca de URL de usuário |
| 10 | LGPD / exposição | 🟡 B376 (grant de `zyma_app` sobre `AdminAuditLog`, sem PHI direto mas quebra a garantia de trilha auditável). Suporte trata corpo como dado pessoal sensível por decisão já registrada |

---

## 12. Definition of done deste gate

- [x] 10 áreas percorridas na ordem
- [x] Cada achado com prova executada (guard rodado de verdade, sonda de
      catálogo real), não com leitura de código isolada
- [x] Os 10 alvos com veredito explícito (não explorável | explorável com
      PoC | inconclusivo — nenhum "seguro" sem prova)
- [x] As duas conclusões nomeadas (§10)
- [x] Achados 🔴/🟡 viraram linha em `docs/BUGS.md` (B375, B376) com
      reprodução
- [x] Nenhum dado real de paciente nem credencial real usada
- [x] **Zero 🔴** — cumprido no reteste de 20/08/2026 (§14): B375 corrigido e
      reprovado por execução na árvore integrada (`dev`, `f49ead8`)
- [x] Correção aplicada e retestada — por `backend-developer` (autorização do
      dono), não por este auditor; reteste independente em §14 confirma por
      execução, não por leitura do changelog do `docs/BUGS.md`

---

## 13. Resumo executivo (para o dono)

1. **O guard que protege dado de paciente no painel tem um furo, e eu provei
   por execução, não por leitura.** Escrevendo `db.patient` em vez de
   `prisma.patient` (ou `prisma["patient"]` em vez de `prisma.patient`) dentro
   do único arquivo autorizado a tocar o banco, o guard passa verde mesmo lendo
   a tabela de pacientes. É o **mesmo defeito** que já foi achado e consertado
   no guard do `apps/web` há duas semanas (B37) — só que nunca foi copiado
   para o guard do admin. **Isto bloqueia o fechamento do sprint** até
   corrigir e retestar (B375).
2. **Mesmo se o guard estivesse perfeito, ele pode não rodar no deploy.** O
   comando de build da Vercel, do jeito que o repositório está configurado
   hoje, NÃO passa pelo guard — só o comando de lint passa, e não existe CI
   forçando isso antes de publicar. **Não consigo confirmar se o painel da
   Vercel tem uma configuração manual que já cobre isso** — só você tem esse
   acesso.
3. **O aviso que aparece para toda a base de clientes (Announcement) está
   seguro contra o ataque de maior alcance do painel** (injetar HTML/script no
   texto do aviso). Tentei os caminhos óbvios e todos foram bloqueados pela
   forma como o React renderiza o texto.
4. **Achei uma segunda porta, menor, na trilha de auditoria do admin**: o
   banco de dados permite que o app da clínica apague ou altere os registros
   de "o que um admin fez" — hoje nenhum código usa essa porta, mas ela existe
   e devia estar fechada, como já foi fechada em cinco outras tabelas
   parecidas (B376).
5. **Ausência de RBAC e o fato de qualquer admin ver qualquer chamado de
   suporte são escolhas suas já registradas, não bugs** — só confirmei que
   continuam sendo o que a documentação diz que são.

---

## 14. Reteste na árvore integrada (dev, pós-merge)

- **Data**: 2026-08-20
- **Auditor**: `security-auditor`, mesmo papel do pentest original — não é o
  `backend-developer`/`infra-developer` que aplicaram as correções
- **Motivo**: as 4 branches deste sprint (relatório do pentest, fix de B375,
  fix de B376, CI/CD) foram todas mergeadas em `dev` (`bbbff9d`, `3f119cc`,
  `593a79a`, `f49ead8`). Mandato: não repetir a auditoria inteira — confirmar
  por execução, na árvore integrada, que os dois achados fecharam de fato, e
  emitir veredito formal atualizado.
- **Árvore**: `dev` local, commit `f49ead8` (HEAD no início deste reteste),
  working tree limpo antes de começar (`git status --short` vazio).
- **Escopo do reteste**: só B375, B376 e a existência dos artefatos de CI/CD
  do alvo (b). Não repeti os alvos (c)–(j) — nada mudou neles desde o gate
  original e o mandato não pediu.

### 14.1 B375 — reteste do guard `check-admin-access.mjs`

| Passo | Comando | Resultado |
|---|---|---|
| 1. Baseline antes de plantar PoC | `node apps/admin/scripts/check-admin-access.mjs` | `exit 0` — `✓ acesso a dado do Admin: … sem dado clínico` |
| 2. Plantar os 2 PoCs originais em `apps/admin/lib/business-data-access.ts` (colchete `(prisma as any)["patient"]` e alias `const db = prisma; db.patient`) | — | árvore com diff de 9 linhas, confirmado por `git diff --stat` |
| 3. Guard com PoCs plantados | `node apps/admin/scripts/check-admin-access.mjs` | **`exit 1`** — aponta as duas linhas exatas: `lib/business-data-access.ts:4175 [model-fora-allowlist]` (`db.patient`, trecho `db.patient`) e `:4170 [model-fora-allowlist-colchete]` (`(prisma as any)["patient"]`), citando explicitamente "o mesmo furo da B37" |
| 4. Remover os 2 PoCs | `git checkout -- apps/admin/lib/business-data-access.ts` | `git status --short` e `git diff` do arquivo **vazios** — árvore limpa, sem resíduo |
| 5. Guard depois da remoção | `node apps/admin/scripts/check-admin-access.mjs` | `exit 0` de novo — volta ao baseline |
| 6. Suíte de regressão nova, isolada | `pnpm exec vitest run test/admin-access-guard.test.ts` (a partir de `apps/admin`) | **16/16 testes passando**, `exit 0` |

**Veredito**: **B375 fechado, confirmado por execução real na árvore
integrada.** O guard agora detecta as duas variantes exatas do PoC original
(colchete e alias) que antes passavam verde, e volta ao estado limpo depois
de removidas. A suíte de regressão dedicada (16 casos) está presente e verde.

Nota lateral (fora do escopo do reteste, não é regressão de B375): ao rodar a
suíte completa de `admin` via `pnpm --filter admin test -- admin-access-guard`
(que ignorou o filtro e rodou todos os 72 arquivos), um teste não-relacionado
falhou por timeout — `test/playbook.test.ts`, `"o estorno do Stripe é um
evento tratado"`. Rodado em isolamento, `admin-access-guard.test.ts` passa
limpo (16/16); o timeout do `playbook.test.ts` é de um teste de webhook do
Stripe, sem relação com o guard de acesso a dado clínico. Não investiguei
mais fundo — fora do mandato deste reteste — mas registro para não esconder
um sinal vermelho visto durante a execução.

### 14.2 B376 — reteste do grant de `AdminAuditLog`

| Passo | Comando | Resultado |
|---|---|---|
| 1. Guard oficial contra o banco de dev | `node --env-file=.env --import tsx scripts/check-app-write-grants.mts` (a partir de `packages/db`) | `exit 0` — `AdminAuditLog` aparece na lista com **"sem acesso nenhum"**, junto com `CompanyCashBalance`/`CompanyCostRule`/`CompanyCostTier`/`CompanyLedgerEntry`/`PartnerPayout` |
| 2. Sonda independente, somente-leitura, via `DIRECT_URL` (owner) | script temporário rodando `has_table_privilege('zyma_app','"AdminAuditLog"', <priv>)` para os 4 privilégios | `{ SELECT: false, INSERT: false, UPDATE: false, DELETE: false }` — os quatro `false`, confirmando o relato do guard por uma via de prova separada do próprio guard |

A sonda também tentou ler `relacl` via `pg_class` para exibir o ACL completo,
mas essa segunda query falhou (`ERROR: no binary output function available
for type aclitem`, um problema de serialização do driver do Prisma com o
tipo `aclitem`, não uma falha de acesso) — **irrelevante para o veredito**,
porque o `has_table_privilege` (o dado que importa) já retornou antes desse
erro, com os quatro `false` confirmados. O script temporário
(`packages/db/scripts/__probe-b376-reteste.mjs`) foi apagado logo após a
execução; nenhuma DDL/DML foi rodada, nenhum dado real de paciente foi
tocado, produção não foi acessada.

**Veredito**: **B376 fechado, confirmado por execução real E por prova
independente do relato do próprio guard.** `zyma_app` não tem mais nenhum
privilégio sobre `AdminAuditLog` — nem leitura, nem escrita.

### 14.3 Alvo (b)/DIV6 — CI/CD: existe na árvore, fechamento de deploy-time é dívida do dono

Não é mais "achado a corrigir neste sprint" — a correção completa depende de
ação manual do dono no painel da Vercel/GitHub, fora do alcance de qualquer
agente. Confirmei que o que `configurar-ci-cd` prometeu (`docs/CI-CD.md`)
está de fato na árvore mergeada:

- `.github/workflows/ci.yml` existe: dois jobs (`guards-e-tipos`, `testes`),
  disparados em todo PR e em push para `dev`/`main`. `guards-e-tipos` roda
  `pnpm --filter admin lint` (que inclui `check-admin-access.mjs`) e
  `pnpm --filter web lint` (que inclui `check-clinical-access.mjs`), mais
  `check-types` dos dois apps. `testes` roda `pnpm --filter admin test` e
  `pnpm --filter web test`.
- `apps/admin/vercel.json` e `apps/web/vercel.json` existem, cada um com
  `buildCommand": "cd ../.. && pnpm turbo run lint build --filter=<app>"` —
  a proposta que faria o guard rodar dentro do próprio build da Vercel,
  falhando o deploy se `check-admin-access.mjs`/`check-clinical-access.mjs`
  reprovarem.
- `docs/CI-CD.md` documenta, com honestidade, exatamente os dois passos
  manuais que faltam e que nenhum agente pode aplicar: (a) branch protection
  no GitHub exigindo os dois jobs antes de merge, e (b) confirmar que a
  Vercel usa o `buildCommand` do `vercel.json` do repo em vez do Build
  Command customizado do painel (que hoje é `next build` puro, por
  confirmação do dono no gate original).

**Veredito**: os artefatos prometidos existem e cobrem PR/push-time
integralmente. **Deploy-time não está fechado** — não porque falte código,
mas porque as duas amarras finais são ação humana fora do repositório. Isto
não é um achado novo deste reteste: é a mesma dívida que `docs/CI-CD.md` já
registra abertamente, e este gate não a infla para "corrigido" nem a rebaixa
para "não fez nada" — os dois estariam errados.

### 14.4 Veredito consolidado do reteste

| Item | Veredito original | Veredito no reteste (pós-merge) |
|---|---|---|
| B375 (guard bypassável) | 🔴 explorável com PoC | ✅ **corrigido, reprovado por execução** — guard pega as 2 variantes, 16/16 testes de regressão verdes |
| B376 (grant aberto) | 🟡 explorável em teoria | ✅ **corrigido, reprovado por execução + sonda independente** — zero privilégio de `zyma_app` sobre `AdminAuditLog` |
| Alvo (b)/DIV6 (CI/deploy) | 🔴 confirmado, nada garantia o guard antes do deploy | 🟡 **CI existe e cobre PR/push-time**; deploy-time depende de 2 ações manuais do dono, ainda pendentes — dívida aberta, não achado novo |

**Zero 🔴 em aberto hoje.** O sprint 6 não tem mais bloqueador de segurança
por código — o que resta é uma dependência de ação humana fora do
repositório (branch protection + Build Command da Vercel), já documentada e
já sinalizada ao dono desde o gate original.
