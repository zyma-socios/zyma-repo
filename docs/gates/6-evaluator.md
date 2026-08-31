# Evaluator — Sprint 6 (`SPEC-ADMIN-OPERACAO`, "Pentest do admin")

- **Data**: 2026-08-20
- **Evaluator**: `evaluator`
- **Escopo avaliado**: feature 6.1, os 7 acceptance criteria, os 2 gates
  declarados (`testar-sistema:features`, `verificar-seguranca:auth`) e o
  bloco de fechamento em full que o criterion 7 exige por `release: true`.
- **Árvores examinadas** (nada mergeado em `dev`, cada uma no seu
  branch/worktree — ver seção 5):
  - `chore/admin-s6-pentest` (`37892bb`) — o relatório do pentest.
  - `fix/B375-guard-alias-bracket` (`42ee9a0`, worktree `medicine-b375`).
  - `fix/B376-revoke-admin-audit-log` (`64be6e9`, worktree `medicine-b376`).
  - `chore/admin-s6-ci-cd` (`e4e640d`).

## Veredito: 🔴 `in_progress`

O relatório do pentest em si é de alta qualidade e cumpre 6 dos 7
acceptance criteria com evidência real. Mas o **gate de segurança
declarado no sprint está, no seu próprio registro, `NÃO PASSA`** (B375
🔴), e a regra do `AGENTS.md` (nº 6) é direta: *"Gate de
`verificar-seguranca` com 🔴 em aberto bloqueia mesmo que todos os
acceptance criteria tenham passado."* Isso sozinho já reprova o
fechamento. Some-se a isso o bloco de fechamento em full (criterion 7)
incompleto — só `testar-sistema` Passo 1 tem relatório, faltam os
Passos 2 (parcial, embutido), 3 e 4 — e o resultado é `in_progress`.

## Bloqueia o fechamento

1. **`verificar-seguranca:auth` está 🔴 NÃO PASSA no relatório de
   registro** (`docs/gates/6-verificar-seguranca-auth.md`, §12: *"Zero
   🔴 — NÃO cumprido"*, *"Correção aplicada — não apliquei"*). Existem
   fixes reais para B375 e B376 (ver seção 4 — **eu reproduzi as duas
   provas de forma independente e ambas se sustentam**), mas eles vivem
   em branches/worktrees separados, não mergeados, e **não existe um
   relatório de RETESTE** (`docs/gates/6-verificar-seguranca-auth-
   rerun.md`, no padrão que este mesmo projeto já usa nos sprints 9, 10
   e 12) confirmando, pela mão do `security-auditor`, que o achado
   fechou. O veredito formal do gate continua sendo o que está escrito:
   reprovado.
2. **Bloco de fechamento em full (criterion 7) incompleto.** A SPEC pede
   `testar-sistema` Passos 1–4 porque `release: true`. O que existe:
   - Passo 1 (features): `docs/gates/6-testar-sistema-features.md` —
     completo, com evidência de execução real (`corepack pnpm --filter
     admin test/check-types/lint`).
   - Passo 2 (falhas): **não tem relatório próprio**, mas a seção
     "Cenários de falha exercidos" do mesmo relatório cobre Stripe
     indisponível, concorrência/corrida e auditoria indisponível — dá
     para aceitar como cumprido em espírito, embora fora do padrão de
     arquivo (`6-testar-sistema-falhas.md`) que outros sprints desta
     mesma SPEC usam.
   - Passo 3 (carga) e Passo 4 (stress da arquitetura): **ausentes por
     completo** — nem executados, nem justificados como não-aplicável.
     Um sprint de pentest não introduz endpoint novo de alto tráfego, o
     que provavelmente tornaria os dois um "N/A" rápido — mas isso
     precisa estar ESCRITO, não presumido. Criterion 7 não fecha sem
     isso.
3. **`configurar-ci-cd` foi feito, e bem, mas sem o relatório-arquivo
   que o `AGENTS.md` exige** (regra 2: "o relatório é um arquivo...
   `docs/gates/<sprint>-<gate>.md`"). O trabalho está em
   `chore/admin-s6-ci-cd` (`e4e640d`) — `.github/workflows/ci.yml`,
   `docs/CI-CD.md`, os dois `vercel.json` propostos — e é honesto sobre
   o que NÃO resolve sozinho (branch protection e Build Command real da
   Vercel continuam manuais). Falta só formalizar como
   `docs/gates/6-configurar-ci-cd.md` — conteúdo já existe em
   `docs/CI-CD.md`, é preencher a casca do relatório.

## Preciso que você faça

- **Decidir a ordem de fechamento**: recomendo mergear
  `fix/B375-guard-alias-bracket` e `fix/B376-revoke-admin-audit-log` em
  `chore/admin-s6-pentest` (ou direto em `dev`, se preferir integrar já),
  então pedir ao `security-auditor` um reteste formal (arquivo
  `-rerun`) confirmando B375/B376 fechados na árvore final antes de eu
  reavaliar.
- **Confirmar se aceita Passos 3–4 do `testar-sistema` como N/A
  justificado** para este sprint (pentest, sem novo endpoint de alto
  tráfego) — se sim, um parágrafo do `qa-tester` dizendo isso e por quê
  já resolve o criterion 7 nesse ponto; se não, alguém precisa rodar
  carga básica mesmo assim.
- **Branch protection no GitHub e Build Command real da Vercel**
  (`docs/CI-CD.md`, seção "O que NÃO existe") continuam passos manuais
  só seus — nenhum agente tem acesso. Isso não bloqueia o `progress` do
  sprint (o criterion pede "configurar-ci-cd", não "branch protection
  configurada"), mas bloqueia a condição real de produção descrita no
  próprio `SEGURANCA-ADMIN.md`.

---

## 1. Os 7 acceptance criteria — pass/fail com evidência

| # | Criterion | Veredito | Evidência |
|---|---|---|---|
| 1 | Cada um dos 10 alvos com veredito explícito | 🟢 PASS | `docs/gates/6-verificar-seguranca-auth.md` §1, tabela com os 10 alvos (a–j), cada um com veredito explícito (explorável com PoC / não explorável / confirmado por desenho / confirmado, já conhecido) — nenhum "seguro" sem prova |
| 2 | Conclusão explícita sobre XSS em `Announcement` | 🟢 PASS | §10.1: "Não explorável", com as 3 camadas de defesa checadas (JSX puro, sem canal alternativo, `linkUrl` restrita a `https:`). Busca repo-wide por `dangerouslySetInnerHTML`/`innerHTML`/`eval` confirmada por mim em texto (zero ocorrências reais, só um comentário explicativo) |
| 3 | Conclusão explícita sobre guard no lint×build e sobre o CI | 🟢 PASS | §10.2: "Confirmado, não corrigido" — e a atualização de 20/08 no próprio arquivo (o dono confirmando Build Command `next build` puro) fecha a pergunta que estava em aberto na §3.2 original, tornando o achado 🔴 confirmado nos dois sentidos, não mais parcialmente inconclusivo |
| 4 | Conclusão explícita sobre fronteira de dado clínico via tabelas de suporte | 🟢 PASS | §2.2: conclusão própria e nomeada — as tabelas de suporte não dão acesso a `Patient`/`ProntuarioEntry` porque a escrita de resposta passa por um módulo estreito (`support-reply.ts`) sem parâmetro que escolha tabela clínica; risco de PHI em texto livre é tratado como mitigação de produto (aviso na tela), não do guard |
| 5 | Achados 🔴/🟡 com linha em `docs/BUGS.md` e reprodução | 🟢 PASS | B375 (`docs/BUGS.md:2246`) e B376 (`docs/BUGS.md:2247`) — ambos com reprodução detalhada (comandos, saída, causa raiz) |
| 6 | Nenhum dado real de paciente ou credencial real usada | 🟢 PASS | Relato do gate (dado usado: PoCs em código próprio + sonda somente-leitura). Reproduzi o PoC de B375 eu mesmo (worktree `medicine-b375`) e confirmei `git status`/`git diff` limpos antes e depois — nenhum resíduo |
| 7 | Release: bloco de fechamento em full — `testar-sistema` 1-4 + `verificar-seguranca` completa + `configurar-ci-cd` se necessário | 🔴 **FAIL** | Ver "Bloqueia o fechamento" acima — Passos 3/4 do `testar-sistema` ausentes; `verificar-seguranca:auth` está 🔴 sem reteste documentado; `configurar-ci-cd` feito em código mas sem relatório-arquivo |

## 2. Os 2 gates declarados no sprint

| Gate | Relatório | Resultado |
|---|---|---|
| `testar-sistema:features` | `docs/gates/6-testar-sistema-features.md` (2026-08-20, `qa-tester`) | 🟡 Suítes verdes (71→confirmei 72 arquivos/1220 testes na árvore com o fix de B375, ver §3), cobertura automatizada PARCIAL dos 10 alvos (4/10 verdes, 3/10 sem rede nenhuma: 2FA, cookie, lockout). Não é um bug — é um achado de cobertura, correto reportar assim |
| `verificar-seguranca:auth` | `docs/gates/6-verificar-seguranca-auth.md` (2026-08-20, `security-auditor`) | 🔴 **NÃO PASSA**, por registro próprio. B375 🔴, B376 🟡. O próprio gate lista isto como bloqueador do `done` do sprint até correção + reteste — condição ainda não satisfeita por relatório formal, embora os fixes existam e eu os tenha verificado por execução independente (§3, §4) |

## 3. Verificação independente que eu rodei (não apenas li o autorrelato)

Reproduzi as provas dos dois achados, no worktree correspondente a cada
fix, sem depender do relato do coder:

**B375** (`medicine-b375`, branch `fix/B375-guard-alias-bracket`):
```
$ node apps/admin/scripts/check-admin-access.mjs
✓ acesso a dado do Admin: ...                          # baseline, exit 0

# plantei os dois PoCs em apps/admin/lib/business-data-access.ts:
#   (prisma as any)["patient"].findFirst(...)
#   const db = prisma; db.patient.findFirst(...)

$ node apps/admin/scripts/check-admin-access.mjs
⛔ ACESSO A DADO FORA DA REGRA DO ADMIN
  lib/business-data-access.ts:4175  [model-fora-allowlist]
  lib/business-data-access.ts:4170  [model-fora-allowlist-colchete]
  2 ocorrência(s).                                       # exit 1

$ git checkout -- apps/admin/lib/business-data-access.ts
$ node apps/admin/scripts/check-admin-access.mjs
✓ acesso a dado do Admin: ...                          # exit 0, árvore limpa
```
Confirma exatamente a prova que `docs/BUGS.md` alega para B375. Também
rodei `corepack pnpm --filter admin lint` nessa árvore (exit 0) e
`corepack pnpm --filter admin test` (72 arquivos / 1220 testes, todos
verdes — 16 testes a mais que a baseline de 1204, o arquivo novo
`admin-access-guard.test.ts`).

**B376** (`medicine-b376`, branch `fix/B376-revoke-admin-audit-log`):
```
$ corepack pnpm --filter @repo/db db:check-grants
  ✓ AdminAuditLog                sem acesso nenhum
  ...
  OK: nenhuma tabela de leitura está gravável por zyma_app.
```
Rodado contra o banco de DEV real (`ep-falling-mouse-ac8j4kxb`, nunca
produção) — confirma que o `REVOKE ALL` da migration
`20260820120000_admin_audit_log_revoke_app_write` está aplicado e que o
guard `check-app-write-grants.mts` agora vigia a tabela.

**Conclusão desta seção**: os dois fixes funcionam, de verdade, na
árvore onde vivem. O que falta não é qualidade do conserto — é a
formalização do reteste (o gate de segurança precisa reabrir e fechar
com um veredito próprio) e a integração das árvores.

## 4. Estado multi-branch — condição pendente, não resolvida por mim

Nada disto está em `dev`:

| Branch/worktree | Commit | Onde | Conteúdo |
|---|---|---|---|
| `chore/admin-s6-pentest` | `37892bb` | branch local, HEAD atual | o relatório do pentest (B375, B376 abertos) |
| `fix/B375-guard-alias-bracket` | `42ee9a0` | branch local + `origin`, worktree `medicine-b375` | conserto do B375, testado e confirmado por mim |
| `fix/B376-revoke-admin-audit-log` | `64be6e9` | branch local, worktree `medicine-b376`, **não pushada** | conserto do B376, testado e confirmado por mim |
| `chore/admin-s6-ci-cd` | `e4e640d` | branch local + `origin` | CI/CD, `vercel.json` propostos, `docs/CI-CD.md` |

Isto **não bloqueia**, por si só, o `progress` do sprint 6 — o
`entregavel` declarado é "relatório de achados, pronto para virar
entrada de `corrigir-bugs`", e o relatório existe e é bom. O que
bloqueia é o conjunto de gates/criteria acima. Mas é uma condição
**adicional e distinta** para "pronto para produção": mesmo que eu
aprovasse o `progress` do sprint hoje, nada do que foi encontrado ou
corrigido está no código que a Vercel builda. Antes de qualquer
go-live:

1. Abrir PR de `chore/admin-s6-pentest` → `dev` (o relatório em si).
2. Mergear `fix/B375-guard-alias-bracket` e `fix/B376-revoke-admin-
   audit-log` em cima (ou direto em `dev`) — sem `gh` nesta máquina,
   ninguém confirmou se PRs já foram abertos.
3. Mergear `chore/admin-s6-ci-cd` — e só depois disso o `.github/
   workflows/ci.yml` passa a rodar de verdade em PR/push.
4. Rodar o reteste de `verificar-seguranca:auth` na árvore final
   integrada.
5. Pendências manuais já listadas pelos próprios agentes, nenhuma delas
   automatizável: **branch protection** no GitHub (`docs/CI-CD.md`,
   "(a)") e **confirmar que o `vercel.json` realmente vence o Build
   Command do painel** (`docs/CI-CD.md`, "(b)") — ou apagar o Build
   Command customizado do painel.

## 5. ASM/Perguntas cruzadas

Prefixo do projeto: `P*`. Nenhuma pergunta aberta (`decisoes_pendentes_
do_dono`) referencia o sprint 6 ou a feature 6.1 — P20–P33 estão todas
`RESOLVIDA`/`RESOLVIDAS`, nenhuma afeta esta entrega. Nada bloqueando
por este eixo.

## 6. Definition of done desta avaliação

- [x] Os 7 criteria executados com evidência (6 pass, 1 fail — reportado
      acima, não escondido)
- [x] Gates do sprint conferidos com relatório e resultado — os dois
      têm relatório; um deles é 🔴
- [x] Verificação independente de B375 e B376, não só leitura do
      autorrelato
- [x] Tabela de Perguntas (P*) cruzada — nenhuma aberta afeta a entrega
- [x] Estado multi-branch documentado como condição pendente separada
- [x] Relatório entregue e `progress` da SPEC atualizado
- [x] Zero conserto feito por mim — reportei os PoCs, revertei os
      arquivos aos originais nos worktrees, não corrigi nada
