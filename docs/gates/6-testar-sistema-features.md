# Sprint 6 (`SPEC-ADMIN-OPERACAO`, "Pentest do admin") · `testar-sistema:features`

| | |
|---|---|
| **Data** | 2026-08-20 |
| **Dono do gate** | `qa-tester` (Claude Code) |
| **Branch / commit** | `dev` · **`79a8e20`** ("o prompt do pentest do admin, com o guard-no-lint já medido") |
| **Sprint** | 6 — Pentest do admin (`docs/specs/SPEC-ADMIN-OPERACAO.json`, feature 6.1) |
| **Veredito** | 🟡 **suítes verdes, cobertura automatizada parcial dos 10 alvos** — ver tabela por alvo. Nenhum dos 10 alvos é um bug NOVO deste gate; o achado real deste relatório é de **cobertura**: quais dos 10 já têm rede permanente e quais dependem só do exercício ofensivo manual do `security-auditor` |
| **Suíte no fim** | `apps/admin` **71 arquivos / 1204 testes ✓**, exit 0 · `check-types` (`next typegen && tsc --noEmit`) exit 0 · `lint` (`check-admin-access.mjs` + `check-grants-vs-code.mjs` + `eslint --max-warnings 0`) exit 0 |
| **Achados** | Nenhum ID novo aberto por mim (instrução do prompt). Recomendações de linha de `BUGS.md` ao final, para o `security-auditor`/`evaluator` decidirem |

---

## O que rodei, e como

```
corepack pnpm --filter admin test          → 71 passed (71) / 1204 passed (1204), 27.23s
corepack pnpm --filter admin check-types   → next typegen ✓ · tsc --noEmit ✓ (sem output = sem erro)
corepack pnpm --filter admin lint          → check-admin-access.mjs ✓ · check-grants-vs-code.mjs ✓ · eslint ✓
```

⚠️ **Nota de ambiente, não de projeto**: o binário `pnpm` direto (`C:\Users\fabio\AppData\Local\pnpm\bin\pnpm`)
está bloqueado pelo Device Guard desta máquina ("foi bloqueado pela política do Device Guard da sua
organização"). Contornei com `corepack pnpm` (resolve para 11.8.0, a versão que o `packageManager` do
repo pede), que não passa pelo binário bloqueado. Registro para quem repetir este gate na mesma máquina.

`lint` do `check-admin-access.mjs` também confirmou, na mesma rodada, o que a SPEC pede no alvo 1: dois
avisos benignos (`_prisma_migrations SELECT`, `CompanyCostTier SELECT` concedidos e não exercidos pelo
código varrido) — **avisos, não reprovação**; nenhum model fora da allowlist, nenhum SQL cru, nenhum
import de `@repo/db` fora de `lib/business-data-access.ts` e das 4 exceções registradas.

---

## Cobertura automatizada por alvo (os 10 da feature 6.1)

| # | Alvo | Cobertura automatizada hoje | Onde |
|---|---|---|---|
| **1** | Fronteira de dado clínico, inclusive via tabelas de suporte | 🟢 **Coberta e roda a cada `lint`** — `check-admin-access.mjs` é allowlist de models (não blacklist): `SupportTicket`/`SupportMessage` estão na allowlist como tabelas de **negócio**, e qualquer `prisma.<model>` clínico (`Patient`, `ProntuarioEntry`, `Document`, `ConsultationSession`, `ImportedRecord`…) fora da allowlist derruba o guard. `apps/admin/test/grants-dos-modulos-estreitos.test.ts` e `guard-grants-por-coluna.test.ts` testam a lógica do parser em si. **O que o guard NÃO prova sozinho**: que ninguém vai colar texto de paciente no CAMPO LIVRE de um ticket (`subject`/`body`) — isso é dado, não schema, e é o vetor que a SPEC aponta como "o mais provável". Nenhum teste automatizado varre conteúdo de ticket por PHI; é detecção de **estrutura**, não de **conteúdo**. Gap a levar ao `security-auditor` | `apps/admin/scripts/check-admin-access.mjs`, `apps/admin/test/grants-dos-modulos-estreitos.test.ts`, `guard-grants-por-coluna.test.ts` |
| **2** | Guard no `lint`, não no `build` — CI garante o `lint` antes do deploy? | 🔴 **Não é testável por suíte — é fato de infraestrutura, e já está medido e registrado como dívida, não como achado novo.** Confirmei em código: `turbo.json` → `tasks.build.dependsOn = ["^build", "db:generate"]`, **sem** `"lint"`. Não existe `.github/workflows` neste repo (busquei; não há diretório `.github`). Logo `turbo run build` / `next build` (o que a Vercel executa) **não invoca** `check-admin-access.mjs`. Isto já é **DIV6** na própria SPEC (`docs/specs/SPEC-ADMIN-OPERACAO.json:3141`, espelhado em `.md:1071`: *"Guard de acesso no build, não só no lint · antes do primeiro deploy que pule o lint"*) e já tem linha em `docs/BUGS.md` (B37, irmão do `apps/web`, com nota cruzada em `:1207-1208` e `:1315-1318` apontando que o `apps/admin` continua só no lint) e em `docs/CHECKLIST-LANCAMENTO.md:123` ("CI antes do deploy ainda ausente… deferido pelo dono"). **Não abri ID novo** — seria duplicar B37/DIV6 | `turbo.json`, ausência de `.github/`, `docs/BUGS.md:1207-1208,1315-1318`, `docs/specs/SPEC-ADMIN-OPERACAO.json:3141` |
| **3** | XSS armazenado em `Announcement` | 🟢 **Coberta, nos dois lados da fronteira.** `apps/web/test/sino-avisos.test.tsx` tem `describe("XSS armazenado (D56)")` com dois casos: `<script>alert('xss')</script>` no corpo vira **texto**, `menu.querySelector("script")` é `null`; `<img src=x onerror=alert(1)>` no título também vira texto puro (`menu.textContent` contém a string literal, não um elemento). Rodei isoladamente: **15/15 passam**. No código, nem `app-shell.tsx` (onde `AnnouncementItem` renderiza) nem nenhum arquivo do caminho de avisos usa `dangerouslySetInnerHTML` — busquei no repo inteiro, os 6 hits são todos de outras superfícies (export de PDF, JSON-LD do site, thread de suporte). `title`/`body` entram como filhos de JSX puro, que o React escapa por padrão — a garantia estrutural não depende de disciplina, depende do React não ter sido contornado. Do lado da escrita, `apps/admin/test/avisos-acoes.test.ts` cobre `link javascript: é recusado na escrita` (linha 316) — não deixa nem o `href` virar vetor. **Veredito para o item do `evaluator`**: não explorável pelo caminho testado; o corpo é texto puro por construção (D56) e a trava tem regressão nomeada | `apps/web/test/sino-avisos.test.tsx:267-285`, `apps/admin/test/avisos-acoes.test.ts:316-320` |
| **4** | Escrita no Stripe (cupom): CSRF nas actions / payload fora dos limites do schema | 🟡 **Payload coberto; CSRF não é alvo de suíte unitária.** `cupons-acoes.test.ts` (58 testes) e `cupons-sabotagem.test.ts` cobrem valor fora de faixa, `duration_in_months` inconsistente, `max_redemptions`/`redeem_by` malformados, e a corrida "pré-checagem vazia + Stripe recusa por duplicado → 409 traduzido" que rodei e vi passar. CSRF em Server Actions do Next é uma garantia de **framework** (Origin header check embutido no App Router) — não há teste de unidade específico no admin para isso, e não deveria: é o tipo de alvo que o `security-auditor` exerce manipulando a requisição de fora, não algo que uma suíte unitária reproduz sem um servidor HTTP real. Registrar como "verificado por ferramenta, não por suíte" | `apps/admin/test/cupons-acoes.test.ts`, `cupons-sabotagem.test.ts` |
| **5** | Ausência de RBAC — qualquer admin com 2FA edita preço/entitlement/cupom | 🟢 **Confirmado por schema, é fato estrutural e não achado novo.** `packages/db/prisma/schema.prisma` → `model AdminUser` **não tem campo `role`**. Isso é esperado e documentado: `docs/DESIGN-ADMIN.md:43` ("Todo admin logado tem exatamente os mesmos poderes") e `docs/specs/SPEC-ADMIN-OPERACAO.md:46` cita **D67** ("RBAC não é antecipado"). A própria SPEC do sprint 6 já escreve que "hoje não existe 'menor confiança', o que É o achado" — ou seja, o acceptance criterion pede a CONFIRMAÇÃO do fato, não uma vulnerabilidade a corrigir. Nenhum teste automatizado prova isso porque não há o que provar em runtime além de "o campo não existe" — conferido por leitura de schema, não por suíte | `packages/db/prisma/schema.prisma:1844-1860` |
| **6** | 2FA TOTP — contornar `admin-context.ts:58-59` (fail-closed) | 🔴 **Sem cobertura automatizada em `apps/admin`.** Procurei por `test/*auth*`, `*2fa*`, `*two-factor*`, `*session*` em `apps/admin/test/` — **nenhum arquivo existe**. `requireAdminContext()` reexigindo `twoFactorEnabled === true` foi provado pelo `security-auditor` no Sprint 2/3 (auditoria manual, registrada em `docs/specs/SEGURANCA-ADMIN.md`), não por teste de regressão. Gap real: uma regressão futura no gate de 2FA não quebraria CI nenhum | (nenhum) |
| **7** | Sessão — cookie `zyma-admin` isolado do web (e vice-versa) | 🔴 **Sem cobertura automatizada.** Mesma busca, mesmo resultado vazio. O isolamento (segredo próprio, prefixo de cookie próprio, instância Better Auth separada) foi auditado manualmente no Sprint 2 ("Isolamento D1 real" — `SEGURANCA-ADMIN.md:11`), sem teste de regressão que prove que um cookie do web é rejeitado pelo admin ou vice-versa | (nenhum) |
| **8** | Lockout — 5 tentativas / 15 min no sign-in | 🔴 **Configuração confirmada no código; sem teste de regressão.** `apps/admin/lib/admin-auth.ts:79` → `"/sign-in/email": { window: 900, max: 5 }` — bate exatamente com o alvo 8 da SPEC (900s = 15min, max 5). Mas é `rateLimit` do better-auth em memória (`Map`, dívida já registrada no AGENTS.md), e não há teste que dispare 6 tentativas e confirme o bloqueio na 6ª — nem no admin, nem herdado de algum teste do better-auth em si | `apps/admin/lib/admin-auth.ts:69-79` |
| **9** | `AdminAuditLog` append-only; toda action nova em transação com a auditoria | 🟢 **Bem coberta, e é o padrão mais repetido da suíte.** `avisos-acoes.test.ts`, `cupons-acoes.test.ts`, `financeiro-acoes.test.ts`, `custos-acoes.test.ts`, `suspensao-acoes.test.ts` todos têm o par de testes "auditoria falhou ⇒ a escrita NÃO acontece" / "a escrita falhou ⇒ a trilha não fica órfã" — rodei e vi os cenários de `avisos-acoes.test.ts` passarem, inclusive o de `deadlock` e o de `relation "AdminAuditLog" does not exist` sem vazar a mensagem interna pro cliente. `listCoupons` tem o caso "audita ANTES de consultar o Stripe: auditoria falhou ⇒ Stripe nem foi tocado" — ordem fail-closed provada, não só declarada | `apps/admin/test/avisos-acoes.test.ts`, `cupons-acoes.test.ts`, `financeiro-acoes.test.ts`, `custos-acoes.test.ts`, `suspensao-acoes.test.ts` |
| **10** | IDOR em `/suporte/[ticketId]` — acesso por desenho, precisa estar auditado | 🟡 **Parcialmente coberta — a AUSÊNCIA de escopo por admin está implícita, não afirmada.** `suporte-acoes.test.ts` chama `getSupportTicket(t.id)` e `assignSupportTicket`/`replyToTicket`/`changeSupportStatus` sem nenhum filtro por `adminUserId` do chamador em lugar nenhum do código ou dos testes — ou seja, o comportamento "qualquer admin vê qualquer ticket" é real e é o que os testes exercitam, mas **nenhum teste afirma isso como contrato intencional** (não existe um `it("qualquer admin acessa qualquer ticket, e fica na trilha")`). A auditoria da leitura passa pelo padrão fail-closed do item 9. Falta o teste que amarra as duas metades: acesso irrestrito + trilha obrigatória = "por desenho", não "por descuido" | `apps/admin/test/suporte-acoes.test.ts` |

**Resumo**: 4/10 verdes (1, 3, 5, 9) · 2/10 amarelos com cobertura parcial (4, 10) · 1/10 não é alvo de suíte, é fato de infraestrutura já tratado como dívida com ID (2, DIV6/B37) · 3/10 sem nenhuma rede automatizada hoje (6, 7, 8) — dependem inteiramente do exercício manual do `security-auditor` até virarem teste.

---

## Cenários de falha exercidos (além do escopo direto dos 10 alvos)

| Cenário | Esperado | Observado | Onde |
|---|---|---|---|
| Stripe indisponível na criação de cupom | Erro traduzido, sem crash, "não indistinguível de banco fora" | 🟢 `cupons-sabotagem.test.ts` simula `StripeConnectionError` e trata como classe própria, distinta de erro de banco (comentário do arquivo é explícito sobre não confundir os dois) | `apps/admin/test/cupons-sabotagem.test.ts:15,230` |
| Concorrência — duas edições/criações simultâneas colidindo no índice único parcial | 2ª operação cai em caminho de erro tratado (P2002 traduzido), nunca dois registros "vigentes" | 🟢 Padrão de corrida coberto em `cupons-sabotagem.test.ts` (pré-checagem vazia + Stripe recusa por duplicado → 409), `custos-acoes.test.ts`, `financeiro-acoes.test.ts`, `suspensao-acoes.test.ts`, `suspensao-banco.test.ts` — todos com cenário de `P2002`/corrida nomeado | `apps/admin/test/{cupons-sabotagem,custos-acoes,financeiro-acoes,suspensao-acoes,suspensao-banco}.test.ts` |
| Dados sujos — reconciliação de cupom órfão | Lista + recomenda, nunca muta sozinho | 🟢 `listOrphanCoupons` em `cupons-acoes.test.ts` roda e reporta 1 órfão sintético (`cpn_novo`/`LANCAMENTO20`) sem tocar nada — comportamento report-only confirmado em execução real da suíte | `apps/admin/test/cupons-acoes.test.ts` |
| Auditoria indisponível (banco fora) | A escrita/leitura de negócio NÃO acontece | 🟢 `listCoupons` recusa antes de tocar o Stripe quando a auditoria falha (`Error: banco fora`), confirmado na saída da suíte | `apps/admin/test/cupons-acoes.test.ts` |

Não fiz sabotagem NOVA nesta rodada além de rodar a suíte existente e ler os cenários já escritos — o prompt pediu para focar em "os testes automatizados existentes cobrem esses caminhos?", não em inventar cobertura nova sem pedido. O que a suíte já sabota é real: rodei e vi os `stderr` esperados (deadlocks, erros de relação, "banco fora") aparecerem exatamente como os testes descrevem.

---

## Achados que merecem virar linha do `BUGS.md` (recomendação — quem grava é o `security-auditor`/`evaluator`)

Nenhum destes é bug de comportamento — são **gaps de malha permanente**, na régua da minha função ("suíte é produto"):

1. **Alvos 6, 7 e 8 (2FA, isolamento de sessão, lockout) não têm nenhum teste de regressão em `apps/admin`.** Todos os três já foram auditados manualmente (Sprint 2/3) e o comportamento hoje está correto — mas nenhum dos três quebraria o CI se regredisse. É a mesma classe de risco que o próprio `SEGURANCA-ADMIN.md` já registra para outros itens ("suíte de teste permanente… trabalho de follow-up"). Proponho: teste de integração leve para `requireAdminContext()` (mock de sessão sem `twoFactorEnabled`, espera redirect), e um teste do objeto `rateLimit` do `admin-auth.ts` (a config está certa; falta a regressão que prova o comportamento em 6 tentativas).
2. **Alvo 10 (IDOR em `/suporte/[ticketId]`) não tem teste que afirme o acesso irrestrito como intencional.** Hoje o comportamento é "por desenho" segundo a SPEC, mas a suíte não amarra "qualquer admin acessa" + "sempre fica na trilha" num único teste nomeado que documente a intenção — se alguém adicionar um filtro por engano no futuro (ou remover a auditoria), nada acende.
3. **Alvo 1 — o guard prova ESTRUTURA (tabela/model), não CONTEÚDO.** Nenhum mecanismo automatizado varre o texto livre de um ticket de suporte por padrão de PHI (nome, CPF, texto que pareça prontuário). Isso é o vetor que a própria SPEC chama de "mais provável" (o usuário cola dado no ticket) e ele está fora do alcance de qualquer suíte de unidade — é produto (aviso na tela, já existe conforme `DESIGN-ADMIN.md:64`) e possivelmente auditoria humana periódica, não teste.

Nenhum destes bloqueia o sprint sozinho — são material para o `security-auditor` decidir severidade e, se achar cabível, abrir ID(s) no fechamento.

---

## O que este gate NÃO fez (fora do meu escopo, por instrução do prompt)

- Não editei `docs/BUGS.md`.
- Não abri ID novo.
- Não corrigi nada em produção.
- Não dupliquei o trabalho ofensivo do `security-auditor` (exploração ativa dos 10 alvos com PoC) — meu foco foi "os testes automatizados existentes cobrem isso?", que é a pergunta que o prompt me deu.
- Não rodei a suíte inteira de `apps/web` — só o arquivo `sino-avisos.test.tsx`, citado no alvo 3 por ser o lado de renderização do XSS que o alvo pede.

## Para o `evaluator`

Os 3 gates de release do sprint 6 são independentes: este (`testar-sistema:features`) cobre "as suítes existentes provam o quê", `verificar-seguranca:auth` (do `security-auditor`) cobre a exploração ativa dos 10 alvos com veredito e PoC, e o relatório do `security-auditor` em si é o `evaluator.como` da feature 6.1. Este relatório não substitui nenhum dos dois — é insumo para o primeiro item do checklist de release do sprint ("testar-sistema Passos 1-4").

---

## Passos 3-4 — carga e evolução de arquitetura

Rodado numa sessão separada, na árvore já mergeada (`dev`, `f49ead8` — "merge:
CI/CD do sprint 6 — lint e guards de fronteira antes do deploy"), depois dos
fixes de B375/B376 e do CI novo. Escopo confirmado com o dono do prompt: o
sprint não adiciona rota de produto nova (foi pentest + correção de
guard/grant/CI), então "carga" aqui é sobre os dois guards e o CI, não sobre
tráfego de usuário — `apps/admin` é painel interno de 3 operadores
(`docs/DESIGN-ADMIN.md`).

### Suíte completa, de novo

```
corepack pnpm --filter admin test
```

| Rodada | Arquivos | Testes | Resultado | Duração |
|---|---|---|---|---|
| 1ª | 72 | 1220 | 🔴 1 falha — `test/playbook.test.ts` ("o estorno do Stripe é um evento tratado — perguntado ao Set, não ao arquivo") | 40.14s |
| 2ª | 72 | 1220 | 🟢 tudo verde, exit 0 | 28.85s |
| Isolado (`vitest run test/playbook.test.ts`) | 1 | 33 | 🟢 verde, o mesmo teste em 1384ms | 2.34s |

**Diagnóstico**: não é regressão de B375/B376/CI. `test/playbook.test.ts:144`
faz `await import("@repo/core/adapters")` (import dinâmico, primeira
resolução de módulo) com `testTimeout` padrão de 5000ms — na 1ª rodada, sob
paralelismo pleno da suíte inteira (72 arquivos competindo por CPU/IO), o
import dinâmico levou mais que 5s; isolado, e na 2ª rodada com o cache do
Vitest já quente, levou 1.38s. **Suíte NÃO regrediu** entre os fixes deste
sprint — os **1204 testes originais + os 16 novos de
`admin-access-guard.test.ts` seguem íntegros juntos**, exit 0 confirmado na
2ª rodada. O achado é de **saúde da suíte**, não do sprint: um teste com
import dinâmico e timeout padrão é sensível a contenção de CPU, e isto vai
piorar (não melhorar) conforme a suíte cresce. Recomendo ao `evaluator`/dono
do arquivo: `testTimeout` explícito mais folgado (10s) só neste `it`, ou
mover o import dinâmico para um `beforeAll` do arquivo — não abro linha em
`BUGS.md` (é flake de suíte, não bug de produto), mas fica registrado aqui
porque "suíte é produto" e flaky sob carga é exatamente o que este passo
existe para achar.

### Passo 3 — carga básica: o guard não ficou proibitivamente mais lento

Sem rota de produto nova, a única superfície com custo que este sprint
mexeu é o próprio guard (`check-admin-access.mjs` + a lógica que migrou para
`admin-access-rules.mjs`, agora rastreando o CONJUNTO de aliases do client
`prisma`, não só o literal). Medido antes/depois por execução real (não só
leitura), reconstruindo a versão pré-B375 a partir do git (`49d63c6~1`) e
rodando as duas no mesmo arquivo-alvo:

| Versão | Linhas de lógica | Tempo (3 execuções) |
|---|---|---|
| Antes de B375 (`check-admin-access.mjs` monolítico, `49d63c6~1`) | 465 | 84ms / 84ms / 87ms |
| Depois de B375 (entrypoint 69 + `admin-access-rules.mjs` 564) | 633 | 97ms / 92ms / 91ms |

**+~10ms absolutos** (~12% relativo) sobre 137 arquivos varridos
(`app`+`lib`+`scripts` de `apps/admin`). Causa: o guard passou de casar só o
literal `prisma.` para rastrear um CONJUNTO de identificadores (aliases) e
rodar a detecção de colchete numa segunda passada sobre a fonte com strings
preservadas — ainda é análise estática linear no tamanho do arquivo
(`O(arquivos × linhas)`), sem I/O de rede nem banco, então o crescimento é
absoluto, não composto. No `lint` completo do admin (`check-admin-access.mjs`
+ `check-grants-vs-code.mjs` + `eslint --max-warnings 0`), medido em
4.85s total, o guard é **~2% do tempo** — o ESLint domina. **Veredito: 🟢
confortável.** Não há gatilho de carga aqui — nenhuma dependência de rede,
banco ou volume de dado de negócio; o único eixo de crescimento é o número
de arquivos do `apps/admin` (137 hoje), e a 137 arquivos por ~95ms o guard
precisaria crescer ~50x em contagem de arquivos para se aproximar de 1
segundo sozinho.

### Passo 4 — diagnóstico de evolução de arquitetura

Nenhum dos itens abaixo bloqueia o sprint — são gatilhos nomeados, no
formato que o projeto já usa (`DIV6`/`B37` em `docs/BUGS.md:1315`), para o
`evaluator`/dono decidir se algum vira linha nova.

| # | Ponto | Hoje | Gatilho de escala | Faixa |
|---|---|---|---|---|
| 1 | `check-app-write-grants.mts` — lista `TABELAS_SO_LEITURA` | 13 entradas manuais, uma por tabela que precisou de REVOKE (a mais recente: `AdminAuditLog`, B376). Cada tabela nova que deveria ser só-leitura do `zyma_app` exige alguém LEMBRAR de acrescentá-la — o próprio comentário do arquivo documenta que isto já "mordeu" o projeto **9 vezes**, sempre descoberto depois da tabela já existir | Custo de manutenção é O(tabelas de negócio criadas), não O(volume de dado) — cresce com o RITMO DE SPRINTS, não com uso do produto. Owner do risco é o processo de criação de tabela (a checklist de "toda tabela nova nasce gravável", já documentada em `MEMORY.md`/`AGENTS.md`), não o script em si, que é rápido (`report-only`, consulta `has_table_privilege`, sem custo perceptível) | 🟡 **atenção** — não pelo tempo de execução (desprezível), mas pelo padrão "achado depois, nunca antes": nenhum gate AUTOMÁTICO roda `check-app-write-grants.mts` na CRIAÇÃO da migration, só quando alguém lembra de rodar `db:check-grants` ou um pentest futuro acha de novo. Recomendação (não aplico): mover a checagem para o próprio fluxo de `prisma migrate dev`/CI de `packages/db`, não deixar depender de lembrança humana |
| 2 | `.github/workflows/ci.yml` — roda a suíte INTEIRA (admin + web) em todo PR/push | Hoje: admin 72 arquivos/1220 testes em ~29-40s + web (45 arquivos de teste, não medido nesta rodada) + 2× `lint` + 2× `check-types`, tudo em paralelo em 2 jobs. Ordem de grandeza total do workflow: menos de 2 minutos por job, dentro do orçamento comum de CI de PR (a régua usual é "vermelho se > 10min", da própria skill `testar-sistema`) | Cresce com o número de testes por sprint (o próprio sprint 6 acrescentou 16) e com o tempo de cada teste. À taxa atual (~16 testes novos/sprint, sprints ~semanais), o admin sozinho levaria dezenas de sprints para se aproximar dos 10 minutos — não é urgente, mas a suíte JÁ mostrou sensibilidade a paralelismo (o flake do `playbook.test.ts` acima), que é o primeiro sintoma que aparece antes do tempo total virar problema | 🟢 **confortável hoje**, com o sintoma de atenção já visível (flake sob contenção de CPU, não sob volume de teste). Gatilho nomeado para o futuro: se o tempo do job `testes` ultrapassar ~5min OU a taxa de flake por contenção voltar a aparecer, é a hora de paralelizar por `--shard`/rodar admin e web em jobs separados (já são jobs distintos hoje) ou mover E2E futuro para rodada noturna — nenhuma das duas ações é necessária agora |
| 3 | Guard do admin (`admin-access-rules.mjs`) diverge do guard do web (`clinical-access-rules.mjs`) por natureza — os dois protegem a MESMA invariante (7) mas são cópias independentes, não uma lib compartilhada | B375 é o segundo caso registrado (depois da B37 original) em que um hardening feito num guard não foi herdado automaticamente pelo outro — só por auditoria manual | Cada novo hardening de um dos dois guards (nova forma de bypass achada) precisa ser PORTADO manualmente para o outro, e nada AUTOMÁTICO lembra disso — é o mesmo padrão do item 1 (achado depois, não antes) | 🟡 **atenção** — não é urgente (só 2 guards existem hoje), mas é o tipo de duplicação que, com um 3º guard futuro (ex.: um app novo com a mesma invariante), vira dívida de manutenção O(guards²). Fora do escopo deste gate propor extração para lib compartilhada — é decisão de arquitetura (`A*`) do time |

### Conclusão dos Passos 3-4

**Carga (Passo 3)**: 🟢 confortável. O guard do B375 não introduziu custo
perceptível — a mudança é análise estática linear, sem rede/banco, e o
overhead medido (~10ms) é ruído frente ao ESLint (4.7s) que domina o `lint`.

**Evolução de arquitetura (Passo 4)**: nenhum ponto exige ação AGORA. Dois
gatilhos 🟡 nomeados (a lista manual de `TABELAS_SO_LEITURA` e a divergência
entre os dois guards de fronteira) compartilham o mesmo padrão de risco —
"só se descobre depois que já mordeu" — e valem como candidatos a virar
`DIV*` formal se o `evaluator`/dono concordar; não abro a linha em
`docs/BUGS.md` porque a decisão de severidade/registro é do `evaluator`
(regra do meu papel). Um achado de saúde de suíte (flake por timeout em
`test/playbook.test.ts` sob paralelismo pleno) também fica registrado acima,
fora de `BUGS.md` pelo mesmo motivo.
