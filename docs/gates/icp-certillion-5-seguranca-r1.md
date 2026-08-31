# Gate `verificar-seguranca:full` — sprint 5 da `SPEC-ICP-CERTILLION`

> **"Controle de custo"** — teto de assinaturas por plano, disjuntor global da
> credencial ICP-Brasil e painel de consumo no admin. Sprint de DINHEIRO
> (cobrança + matriz de planos) numa app com dado de saúde. Piso máximo pelo
> `gates_razao`. Composição do projeto: **classe A+B**, superfícies `dash`
> (**NR-03**) e `api` (**NR-06**), módulo `billing` (**NR-06 + NR-07**),
> `ISO-SEG` + `ISO-LGPD`.

| | |
|---|---|
| **Data** | 30/08/2026 (local, -03) |
| **Contra o quê medi** | o **HEAD CONGELADO `5a36caa`** da branch `feat/icp-s5-controle-de-custo` (`git rev-parse HEAD` = `5a36caa2029f9b28946c9058203b9c5958b540f0`). Delta `dev...HEAD` = 32 arquivos, 3.466 inserções, 124 remoções |
| **Modo** | SÓ-LEITURA — provei os findings e trago correção pronta; NÃO editei código nem criei commit. Única escrita: este relatório |
| **Banco** | ⛔ Produção **não tocada**. Prova executável rodada em processo local (suíte `@repo/contracts`, dados sintéticos) |
| **Migration** | `20260830150000_max_signatures_per_month_e_consumo_global` — aditiva (seed + view + grants), rollback declarado no cabeçalho |
| **Vazamento ativo?** | **Não.** Nenhum secret público, nenhum dado exposto na internet, nenhum endpoint anônimo aberto. Nada interrompeu a auditoria |

## Veredito

# 🟢 APROVA — nenhum 🔴 em aberto

O sprint não introduz IDOR, injeção, secret vazado nem auth quebrada. A view
global segue o precedente **medido** da `ai_monthly_spend` (agregado sem
sujeito, sem `security_invoker`, grants estreitos); o hard cap é **fail-closed**
comprovado; a leitura do admin é **auditada antes de servir** (fail-closed) e
**não toca PHI**; o filtro de período é validado e o único `$queryRaw` é
parametrizado sobre valor derivado no servidor.

**Há um 🟡 que exige DECISÃO DO DONO antes do release**, não conserto meu: a
invariante **INV-1** ("nenhuma assinatura é cobrada acima do teto — nem do
plano, nem do global"), que é a razão-de-ser do sprint, é reforçada **só no
cliente**. As server actions que cobram (`signDocument`/`signProntuario`) não
reconferem a franquia. Isso é **deferimento deliberado e documentado** pelo
fatiamento do sprint (o próprio docblock de `signature-quota.ts` o registra) —
por isso não é 🔴 surpresa, mas é risco que o **dono aceita ou fecha**, não eu.

⚠️ **Nenhum finding deste gate expõe dado de paciente, e nenhum é explorável
por terceiro anônimo.** O S1 exige sessão autenticada de um médico da própria
clínica; o custo é dinheiro da credencial da Zyma, nunca PHI.

| # | Sev | Uma linha | Terceiro anônimo? | Dado de paciente? |
|---|---|---|---|---|
| **S1** | 🟡 | **A franquia (plano + disjuntor global, INV-1) é reforçada só no painel-cliente.** `signDocument`/`signProntuario` são endpoints invocáveis e não reconferem `podeAssinar` — um médico autenticado que chame a action direto é cobrado acima do teto | não (exige sessão) | não |
| **S2** | 🔵 | `GRANT SELECT` na tabela **crua** `SignatureAttempt` para `zyma_admin` é table-wide — o painel só lê 3 colunas agregadas, mas o grant habilita `userId`, `targetId`, `sourceSha256` a qualquer query futura do admin | não | não (hash/ids, não conteúdo) |
| **S3** | 🔵 | O disjuntor global tem a **janela de concorrência** conhecida (contagem antecipada × ato cobrado) — aceita pela SPEC, mas some por completo junto com o conserto do S1 | não | não |

---

## S1 — 🟡 INV-1 vive no cliente; a cobrança no servidor não a reforça

**Onde.**
- Gate implementado: `apps/web/lib/signature-quota.ts:145` (`podeAssinar`).
- Único chamador: `apps/web/components/scribe/signature-panel.tsx:560` — **componente de cliente**, antes do laço.
- Caminho da cobrança: `apps/web/lib/actions/signature.ts:669` (`signDocument`) e `:885` (`signProntuario`). O único portão que passam ao orquestrador é `antesDeCobrar: portaoDeAssinatura(ctx.userId)` (`:745`, `:1431`) — que é o **rate limit** (20/5 min, anti-abuso), **não** a franquia.
- `packages/core/src/assinatura/*` (orquestração 4.1): grep por `podeAssinar|max_signatures|SIGNATURE_MONTHLY_HARD_CAP|decidirFranquia` = **zero**. A cobrança não conhece o teto.

**Prova conceitual.** Server actions do Next são endpoints POST invocáveis por
qualquer cliente autenticado com o id da action (presente no bundle da página).
O fluxo normal passa pelo painel, que chama `podeAssinar(lote)` e bloqueia. Mas
um médico autenticado que:
1. tenha a franquia do plano esgotada (ou o disjuntor global no teto), e
2. invoque `signDocument({documentId})` direto — pulando o painel, ou ignorando
   um `podeAssinar` que devolveu `ok:false` —

é **cobrado assim mesmo**: a action valida papel (`assertCanSign`), CRM, dono
(`doc.createdBy === ctx.userId`), sessão ativa e o rate limit — e cobra. Nenhum
desses cinco é a franquia. INV-1 diz "nenhuma assinatura é cobrada acima do
teto"; como está, a garantia só é verdadeira para quem entra pela UI.

**Por que o disjuntor global agrava.** O teto por plano é auto-infligido (a
clínica estoura a própria margem). O **hard cap global** (D57) existe para
proteger a credencial COMPARTILHADA de 200/mês contra a soma de TODOS os
tenants — "evita o pior cenário, a assinatura parar para todo mundo". Como ele
também só vive no cliente, **um** tenant abusivo/comprometido, chamando a action
direto, pode furar as 200/mês da instalação inteira (até ~20/5 min pelo rate
limit em memória, que é por-instância e serverless — dívida já registrada no
`AGENTS.md` e no gate do sprint 4, S3). É exatamente o cenário que o disjuntor
promete conter.

**Por que 🟡 e não 🔴.** Quatro razões, todas verdadeiras ao mesmo tempo:
1. **Deferimento deliberado e documentado** — `signature-quota.ts:100-103`:
   *"Fechar a janela por completo exigiria serializar a contagem com o ato
   cobrado dentro da orquestração da 4.1 — um segundo ponto de contato que o
   fatiamento do sprint proíbe de propósito."* A SPEC coloca a fronteira de
   teste e o método do evaluator em `podeAssinar` **por desenho**.
2. Exige **sessão autenticada** de médico — sem vetor anônimo.
3. **Zero PHI**, zero leitura cross-tenant de dado — o dano é dinheiro da
   credencial da Zyma.
4. O rate limit continua como backstop (fraco, mas existe).

**A decisão que é do dono, não minha.** INV-1 foi **aprovada pelo dono** como
invariante do sprint. Como implementada, ela é uma garantia de UI, não de
servidor. Duas saídas legítimas:
- **Aceitar** o deferimento e registrar `D*` com data e dono ("o teto de
  assinaturas é reforçado no cliente; o reforço no servidor é a serialização
  da 4.1, adiada para sprint futuro"). Risco assumido: margem + credencial
  vulneráveis a insider autenticado.
- **Fechar** agora, com a correção abaixo.

**Correção pronta (se o dono optar por fechar).** Reconferir a franquia no
servidor, no caminho da cobrança, dentro do `antesDeCobrar` que a orquestração
já invoca imediatamente antes do ato cobrado — o ponto onde a contagem e a
cobrança ficam serializadas na mesma transição. Esboço, em
`apps/web/lib/actions/signature.ts`, compondo com o portão de rate limit atual
em vez de substituí-lo:

```ts
// antesDeCobrar passa a ser AND de duas guardas: anti-abuso (rate limit) E
// franquia (INV-1) — reavaliada no servidor, no instante do ato cobrado.
function portaoDeCobranca(ctx: AppContext): () => Promise<boolean> {
  const rate = portaoDeAssinatura(ctx.userId);            // já existe
  return async () => rate() && (await podeAssinar(1)).ok; // 1 = este ato
}
```

com `assinarComRetomada` aceitando um `antesDeCobrar` assíncrono. Reavaliar por
**ato** (não por lote) fecha o furo com o menor delta e mantém o cliente como
UX (a mensagem amigável continua vindo de `podeAssinar(lote)` no painel). ⚠️
Isto é o "segundo ponto de contato" que o fatiamento evitou — por isso é
decisão do dono, e não um patch que eu aplico sozinho num gate só-leitura.

---

## S2 — 🔵 `GRANT SELECT` table-wide numa tabela com colunas mais ricas que o uso

**Onde.** `packages/db/prisma/sql/grant-admin-write.sql` (linha final):
`GRANT SELECT ON "SignatureAttempt" TO zyma_admin`.

**O quê.** O painel (`business-data-access.ts`) só lê colunas neutras:
`tenantId`, contagem, `bytesSent`/`bytesReceived`, e faz `groupBy tenantId`.
Mas o grant é da **tabela inteira**, e `SignatureAttempt` também tem `userId`
(o médico), `targetId` (id do Document/ProntuarioEntry) e `sourceSha256` (hash
SHA-256 do PDF). Qualquer query futura do admin — ou um bug — pode lê-las sob
BYPASSRLS, cross-tenant.

**Por que 🔵 e não mais.** Nada disso é PHI direto: `sourceSha256` é hash
irreversível, `targetId`/`userId` são identificadores opacos (o médico, não o
paciente) — a nota estrutural em `admin-access-rules.mjs` está correta ao dizer
que **não existe campo com conteúdo de paciente**. E o desenho da casa já é
grant table-level + guard no módulo `business-data-access` (o mesmo de
`aiCallUsage`). É endurecimento, não brecha: o risco é latente (leitura futura
não-auditada de `targetId`/`sourceSha256`), não presente.

**Endurecimento sugerido (não bloqueia).** Se a casa quiser reduzir a
superfície, expor a leitura do admin por uma **view estreita**
(`tenantId`, `createdAt`, `transactionId`, bytes) com SELECT, como já se fez
para `signature_monthly_consumption` e para `support_reply_recipient` (D59) —
mantendo a tabela crua sem grant ao `zyma_admin`. Custo-benefício é do dono;
registro como opção.

---

## S3 — 🔵 Janela de concorrência do disjuntor global (aceita pela SPEC)

**Onde.** `apps/web/lib/signature-quota.ts:92-103` e `packages/contracts/src/signature-quota.ts:151-190`.

**O quê.** A contagem (`podeAssinar`) é antecipada e o ato cobrado vem depois;
dois lotes simultâneos na borda do teto podem estourar por até o tamanho de um
lote (≤ 4, ou ≤ 8 no maior lote). A SPEC aceita explicitamente ("estourar por 1
é aceitável, por 50 não"), e a contagem roda em transação (snapshot
consistente). Registro só para completude: **o conserto do S1 (reavaliação por
ato dentro do `antesDeCobrar`) fecha esta janela como efeito colateral**, porque
serializa contagem e cobrança. Sem o S1, permanece como está — e está dentro do
que a SPEC declarou.

---

## O que resistiu (as 10 áreas, na ordem)

### 1. Autorização / IDOR — 🟢 (com a ressalva do S1)
- **Actions do admin** (`getKpisDeAssinaturas`, `getConsumoDeAssinaturasPorTenant`, `apps/admin/lib/actions/signatures.ts`): `requireAdminContext()` **fora** de todo `try/catch` (sessão ausente vira `redirect`, não "erro interno"), rate limit por admin, período normalizado. Leitura cross-tenant é o **contrato** do painel admin (BYPASSRLS, D5), não IDOR.
- **Override de teto por tenant** (`setEntitlementOverride` → `writeEntitlementOverride`): a alteração de teto de cliente exige `requireAdminContext()`, valida forma (Zod, 400) e faixa de sanidade (422), confere existência da clínica na transação (404), e **muta + audita na MESMA transação**. Quem pode alterar teto de cliente é o admin autenticado — correto.
- **`podeAssinar`** (web): `requireAppContext()` + escopo `withTenant(ctx.tenantId)` na contagem do tenant. Sem vazamento cross-tenant no número do próprio médico.

### 2. Secrets — 🟢
Diff varrido: nenhuma chave, token ou credencial hardcoded. A única string `sk_test_*` (`apps/web/test/signature-quota.db.test.ts:73`) é stub de bancada (`||=`, só preenche se ausente), placeholder de teste — não é segredo real.

### 3. Validação de input / injeção — 🟢
- Filtro de período (URL → action): `PeriodoSchema` (regex `AAAA-MM` + refine de mês) no web; `normalizaPeriodo` no admin valida contra **allowlist** `periodosDisponiveis()`. Período inválido cai no mês corrente — reordena, nunca derruba.
- Único `$queryRaw` do sprint (`signature-quota.ts:254`): parametrizado (`${mes}`) e `mes = usagePeriod(agora)` é **derivado no servidor**, não input do usuário. Sem `$queryRawUnsafe`. O admin usa o query builder do Prisma (parametrizado).

### 4. Auth/sessão — 🟢
Sem mudança de sessão/cookie/reset no delta. Actions herdam `requireAppContext`/`requireAdminContext` já auditados.

### 5. XSS — 🟢
Componentes novos (`kpis-de-consumo.tsx`, `detalhe-por-tenant.tsx`) renderizam via JSX (React escapa). Sem `dangerouslySetInnerHTML`, sem `href` dinâmico com input de usuário. Nome do tenant sai como texto.

### 6. Dependências — 🟢
Nenhuma dependência nova no delta.

### 7. Rate limiting & abuso — 🟢 no que o sprint toca
Actions de leitura do admin têm rate limit por admin. O rate limit da assinatura (20/5 min) permanece — e é o backstop (fraco, dívida conhecida) do S1.

### 8. Headers & CSP — 🟢
Fora do escopo do delta; sem regressão introduzida.

### 9. Upload & SSRF — 🟢
Sem upload novo; sem fetch de URL vinda do usuário no delta.

### 10. LGPD / exposição de dados — 🟢
- **View `signature_monthly_consumption`**: duas colunas agregadas (`period`, `assinaturas`). **Nenhum** `tenantId`, alvo, médico ou byte. SELECT para `zyma_app` e `zyma_admin`; INSERT/UPDATE/DELETE revogados. Sem `security_invoker` — deliberado, idêntico à `ai_monthly_spend` (o owner enxerga todos os tenants; a contrapartida — agregado sem sujeito — está declarada). O `zyma_app` lê o agregado **global**, que é aceitável porque é o número que o disjuntor exige e não revela quem.
- **Auditoria da leitura** (`signature_consumption.viewed`): gravada **antes** de servir (fail-closed — se a auditoria falha, o dado não sai), metadata só `period` + `alvo` (`kpis`/`por-tenant`), sem `targetTenantId` (leitura da instalação inteira), classe `global`. Nenhum PHI.
- **Alerta de 80%** (`captureIssue` em `podeAssinar:179`): payload `{ usadoGlobal, hardCap, mes }` — números agregados, sem PHI, sem sequer `tenantId`. O `warn` de env inválida leva `{ tenantId }` (id opaco, já logado noutros pontos). Nada de paciente em log/Sentry.
- Admin **não lê PHI** por aqui: `SignatureAttempt` não tem campo clínico, e o guard `check-admin-access` fiscaliza o import (só `business-data-access` toca `@repo/db`).

---

## Fail-open × fail-closed — provado

| Cenário | Comportamento | Prova |
|---|---|---|
| `SIGNATURE_MONTHLY_HARD_CAP` inválida | cai no default **200** (nunca "sem teto") + `problema` logado | `lerHardCapDeAssinaturas` (`packages/contracts/src/signature-quota.ts:62`); suíte `@repo/contracts` verde (727 passed, `pnpm --filter @repo/contracts test`) |
| View ausente (migration não aplicada) | `$queryRaw` **LANÇA** → recusa chega ao painel como erro, nunca zero calado | `contarAtosCobradosGlobaisNoMes` (`signature-quota.ts:249`); docblock e teste db `signature-quota.db.test.ts` |
| Auditoria falha antes da leitura admin | erro sobe, dado **não é servido** | `readKpisDeAssinaturas`/`readConsumoDeAssinaturasPorTenant` (`business-data-access.ts`) — `recordAdminAudit` antes, fora de try |
| Override com JSON quebrado no banco | `undefined` **não** vira teto zero (guarda `excecao !== undefined`) | `readConsumoDeAssinaturasPorTenant` |

**Prova executável rodada:** `pnpm --filter @repo/contracts test` → **727 passed**
(inclui a grade `{vagas} × {lote}` de `signature-quota.test.ts` e o seed
`billing`/`entitlements`). Dados sintéticos, processo local, produção intocada.

---

## Reteste

Não houve correção a retestar (gate só-leitura; nenhum 🔴). O S1, se o dono
optar por fechar, deve voltar para reteste **com prova de concorrência** (2
chamadas diretas a `signDocument` na borda do teto → contar chamadas ao port da
Certillion = 0 acima do cap), na régua do sprint 4.

---

## Resumo executivo (para o founder)

O controle de custo está **seguro para ir ao ar**: ninguém de fora acessa nada,
nenhum dado de paciente vaza, e as travas de dinheiro que dependem de ambiente
(teto quebrado, banco fora do ar) **falham fechando** — param a assinatura em
vez de deixar passar. **Uma decisão é sua, não de engenharia:** o teto de
assinaturas hoje é conferido na tela do médico, não no servidor que cobra. Na
prática, um médico logado que force a mão pode passar do teto e gastar da nossa
credencial ICP-Brasil — não é vazamento, é dinheiro. O time deixou isso para um
próximo passo **de propósito** (fechar exige mexer no coração da assinatura). Ou
você **aceita e registra** (com data e dono), ou pede para **fechar agora** — a
correção já está desenhada, é pequena, e fecha de quebra a brecha de duas
assinaturas simultâneas na borda do teto.
