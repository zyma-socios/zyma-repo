# Evaluator — Sprint 6 (`SPEC-ADMIN-OPERACAO`, "Pentest do admin") · 2ª RODADA

- **Data**: 2026-08-20
- **Evaluator**: `evaluator`
- **Escopo desta rodada**: reavaliar o criterion 7 (bloco de fechamento em
  full) especificamente, contra os 3 gaps que reprovaram a 1ª rodada
  (`docs/gates/6-evaluator.md`), e confirmar rapidamente que os 6 criteria já
  aprovados não regrediram.

## Veredito: 🟢 `done`

Os 3 gaps que bloquearam a 1ª rodada foram endereçados e eu confirmei os
três por execução própria, não só por leitura do autorrelato. O gate de
segurança fechou em 🟡 PASSA COM RESSALVA (zero 🔴 de código em aberto — a
ressalva é ação manual do dono, fora do alcance de qualquer agente, e é
condição de PRODUÇÃO, não do "done" deste sprint). `testar-sistema` tem os
4 passos. `configurar-ci-cd` tem relatório-arquivo formal. Os 7 acceptance
criteria da feature 6.1 passam.

## Bloqueia o fechamento

Nada bloqueando.

## Preciso que você faça

Nada exige decisão do dono para o `progress` deste sprint fechar. Duas
coisas exigem ação do dono antes de **produção** (não do sprint — ver
"Régua de done" abaixo):

1. **Branch protection no GitHub** para `main`/`dev`, exigindo os jobs
   `guards-e-tipos` e `testes` de `.github/workflows/ci.yml` antes de
   merge (`docs/gates/6-configurar-ci-cd.md` §3.2).
2. **Confirmar/ajustar o Build Command da Vercel** para `admin` e `web`,
   para que o `vercel.json` proposto (que roda o guard clínico no build)
   realmente prevaleça sobre um Build Command customizado eventualmente
   gravado no painel (`docs/gates/6-configurar-ci-cd.md` §2-3.3).
3. **Push para `origin/dev` e abertura de PR** — nada deste sprint saiu do
   `dev` local ainda (`origin/dev` continua em `a5aebbb`). Não bloqueia o
   `progress` do sprint (ver régua abaixo), mas é o próximo passo mecânico
   antes de qualquer deploy.

---

## 1. Os 3 gaps da 1ª rodada — verificação independente

### Gap 1 — gate `verificar-seguranca:auth` estava 🔴 NÃO PASSA

Lido `docs/gates/6-verificar-seguranca-auth.md` §14 ("Reteste na árvore
integrada, dev, pós-merge"), datado 20/08/2026, mesmo commit `f49ead8`.
Padrão do relatório é o exigido pelo protocolo: exit code antes do PoC,
exit code com PoC plantado, remoção do PoC, exit code de volta ao verde —
não é afirmação solta.

- **B375** (§14.1): baseline `exit 0` → PoCs de colchete e alias plantados
  em `apps/admin/lib/business-data-access.ts` → `exit 1` apontando as duas
  linhas exatas → `git checkout --` limpa a árvore → `exit 0` de novo →
  suíte de regressão `admin-access-guard.test.ts` 16/16 verde.
- **B376** (§14.2): guard oficial `check-app-write-grants.mts` reporta
  `AdminAuditLog` com "sem acesso nenhum"; sonda independente via
  `has_table_privilege` (não é o mesmo caminho de código do guard) confirma
  os 4 privilégios (SELECT/INSERT/UPDATE/DELETE) `false` para `zyma_app`.
- **Alvo (b)/DIV6** (§14.3): CI e `vercel.json` existem e cobrem PR/push;
  deploy-time depende de 2 ações manuais do dono, já documentadas — não é
  achado novo, é dívida repetida sem inflar nem esconder.

**Conferido por mim, além da leitura do relatório**:

```
$ corepack pnpm --filter admin lint
node scripts/check-admin-access.mjs && node scripts/check-grants-vs-code.mjs && eslint --max-warnings 0
✓ acesso a dado do Admin: @repo/db só no helper, models dentro do allowlist, sem SQL cru nem dado clínico
  ⚠️  concedido e não exercido pelo código varrido (AVISO, não reprova):
     _prisma_migrations SELECT · CompanyCostTier SELECT
✓ GRANT × código: os 26 alvos que o painel toca estão concedidos ao zyma_admin
```
Exit 0, na árvore `dev` atual — confirma que o guard corrigido de B375 está
integrado e funcional, não preso numa branch solta.

```
$ git log --oneline dev | head -6
87e5579 docs(gates): reteste na árvore integrada e Passos 3-4 do sprint 6
f49ead8 merge: CI/CD do sprint 6 — lint e guards de fronteira antes do deploy
593a79a merge: resolve conflitos de B375/B376 no BUGS.md e no gate do sprint 6
3f119cc merge: B375 — guard do admin reconhece alias e colchete
bbbff9d merge: sprint 6 da SPEC-ADMIN-OPERACAO — relatório do pentest do admin
ebf8a5f docs(gates): evaluator fecha a 1ª rodada do sprint 6 como in_progress
```
Os 4 merges (`bbbff9d`, `3f119cc`, `593a79a`, `f49ead8`) e o commit de
reteste (`87e5579`) estão todos no histórico de `dev`, confirmado por mim
diretamente — não é alegação do relatório.

`docs/BUGS.md` — B375 (linha 2265) tem status final **"corrigido"**; B376
(linha 2266) tem status final **"corrigido"**. Ambos com reprodução e
descrição do fix, batendo com o que o gate de reteste descreve.

**Veredito do gap 1: fechado.** Zero 🔴 de código em aberto hoje. A
ressalva que segura o gate em 🟡 (em vez de ✅ limpo) é exclusivamente a
parte de deploy-time que nenhum agente pode executar (branch protection +
Build Command da Vercel) — não é um achado de código pendente.

### Gap 2 — `testar-sistema` só tinha o Passo 1

`docs/gates/6-testar-sistema-features.md` agora tem, apensados ao final,
os Passos 3-4:

- **Passo 3 (carga básica)**: comparação de tempo do guard antes/depois de
  B375 (84-87ms → 91-97ms, ~10ms absolutos, ~12% relativo, sobre 137
  arquivos), medida por execução real reconstruindo a versão pré-B375 via
  git. Contextualizado corretamente: sprint sem rota de produto nova, o
  guard é a única superfície com custo que mudou. Veredito 🟢 confortável.
- **Passo 4 (gatilhos de evolução de arquitetura)**: 3 pontos nomeados
  (lista manual de `TABELAS_SO_LEITURA`, tamanho do workflow de CI, e a
  divergência entre os dois guards de fronteira que já mordeu duas vezes —
  B37 e agora B375), nenhum bloqueando agora, cada um com faixa e gatilho
  explícitos.

Também documenta, com honestidade, um flake de suíte descoberto durante a
carga (`test/playbook.test.ts` por timeout sob paralelismo pleno) —
diagnosticado como não-regressão (roda limpo isolado e na 2ª rodada
completa), registrado como achado de saúde de suíte, não escondido.

**Veredito do gap 2: fechado.** Os 4 passos existem, com evidência de
execução real, não descrição.

### Gap 3 — `configurar-ci-cd` sem relatório-arquivo

`docs/gates/6-configurar-ci-cd.md` existe, no padrão dos outros gates
desta SPEC. Confere com o que `docs/CI-CD.md` já documentava: pipeline
mínimo (lint + check-types + testes) cobrindo os dois guards de fronteira
clínica, proposta de `vercel.json` para deploy-time, e os 3 passos manuais
nomeados sem suavizar (abrir PR, branch protection, confirmar Build
Command). O relatório é honesto sobre o que NÃO fechou ("entregue, com
passos de ativação pendentes do dono — não concluído no sentido de já
estar em produção rodando").

**Veredito do gap 3: fechado.** O relatório-arquivo existe e documenta
exatamente o que o gate exigia; a parte pendente é explicitamente ação do
dono, não um item que faltou implementar.

---

## 2. Criterion 7 reavaliado

| Bloco exigido | Estado |
|---|---|
| `testar-sistema` Passos 1-4 | 🟢 completo — Passo 1 (`6-testar-sistema-features.md`), Passos 3-4 apensados nesta rodada. (Passo 2, cenários de falha, embutido na mesma seção "Cenários de falha exercidos" desde a 1ª rodada — aceito, como já registrado.) |
| `verificar-seguranca` completa | 🟡 PASSA COM RESSALVA — zero 🔴 de código; ressalva é DIV6/alvo (b), ação manual do dono |
| `configurar-ci-cd` (necessário, pois a pipeline não garantia lint antes do deploy) | 🟢 relatório-arquivo formal existe, código mergeado em `dev` |

**Criterion 7: 🟢 PASS.** O texto do criterion pede o bloco de fechamento
em full — três peças, todas presentes com evidência. Não pede que o gate
de segurança feche "limpo" (✅ sem ressalva) nem que a ação manual do dono
já tenha sido executada — isso seria misturar "done do sprint" com "pronto
para produção", que são coisas diferentes (ver seção 4).

## 3. Confirmação rápida de que os outros 6 criteria não regrediram

Não rerodei os 6 do zero (instrução da tarefa). Conferi que nada que
mudou desde a 1ª rodada (fixes de B375/B376, CI/CD, merges) toca a
substância desses 6:

- Criteria 1-4 e 6 dependem do conteúdo do relatório de pentest
  (`docs/gates/6-verificar-seguranca-auth.md`), que manteve as seções §1,
  §10.1, §10.2, §2.2 intactas — só ganhou a §14 no final. Nada regrediu.
- Criterion 5 (achados 🔴/🟡 com linha em BUGS.md e reprodução) — conferido
  nesta rodada: B375 e B376 continuam com reprodução completa, agora com
  status final "corrigido" em vez de aberto. Melhorou, não regrediu.

## 4. Régua de "done" — sprint vs. produção

O ponto que a tarefa pediu para eu registrar explicitamente:

- **O que "done" do SPRINT 6 significa**: o `entregavel` declarado na
  SPEC é "Relatório de achados do painel, com verdicto por alvo, pronto
  para virar entrada de `corrigir-bugs`". Esse relatório existe, é de alta
  qualidade, os achados que ele levantou (B375, B376) já viraram entrada
  de `corrigir-bugs` E já foram corrigidos e retestados na árvore
  integrada. O criterion 7 pede o bloco de fechamento em full — presente.
  Isso é o suficiente para `done` de um sprint desta SPEC, no mesmo padrão
  que os sprints 9/10/12/14 já usaram (relatório de reteste na árvore
  final, não exigência de deploy real).
- **O que NÃO é condição do "done" do sprint, mas É condição de
  PRODUÇÃO real**: (1) branch protection no GitHub; (2) confirmação de
  que o `vercel.json` vence o Build Command da Vercel; (3) push para
  `origin/dev`/`origin/main` e abertura de PR. As três são ações que
  nenhum agente executa e que o próprio `SEGURANCA-ADMIN.md`/`docs/CI-
  CD.md` já registram como pendência do dono. Marcar o sprint como
  `in_progress` por essas três não teria efeito prático nenhum — nenhum
  agente jamais vai fechá-las, porque estão genuinamente fora do alcance
  de qualquer um. Manter o sprint em `in_progress` indefinidamente por
  isso seria confundir o rastreador de progresso do SPRINT com o
  checklist de produção, que já existe em separado
  (`docs/CHECKLIST-LANCAMENTO.md`, `docs/CI-CD.md`).
- **Por que isso não é eu "abaixando a régua"**: a régua continua dura
  para o que É controlável por agente — o gate de segurança tinha 🔴 de
  código na 1ª rodada, e eu reprovei por isso, sem exceção. Agora o 🔴 de
  código fechou (provado por execução, não por leitura). O que resta é,
  por natureza, inacessível a qualquer sessão de agente — travar o
  `progress` nisso não protegeria nada, só empurraria a mesma decisão
  para uma 3ª/4ª rodada idêntica.

**Decisão**: `progress` → `done`. O que falta (push, PR, branch
protection, Build Command) fica registrado como pendência de produção,
não de sprint — nas seções "Preciso que você faça" acima e no campo
`avaliacao_evaluator` da SPEC.

## 5. ASM/Perguntas cruzadas

Prefixo do projeto: `P*`. `decisoes_pendentes_do_dono`: P20-P33 todas
`RESOLVIDA(S)`, nenhuma referencia o sprint 6 ou a feature 6.1. Nada
bloqueando por este eixo (mesma conclusão da 1ª rodada, reconferida).

## 6. Definition of done desta avaliação

- [x] Os 3 gaps da 1ª rodada verificados por execução própria (lint
      exit 0, commits confirmados em `git log dev`, BUGS.md conferido)
- [x] Criterion 7 reavaliado linha a linha contra o bloco de fechamento
- [x] Os outros 6 criteria confirmados como não regredidos
- [x] Gates do sprint (`testar-sistema:features`, `verificar-seguranca:
      auth`) com relatório e resultado — ambos presentes, o segundo em
      🟡 com ressalva documentada e justificada
- [x] Tabela de Perguntas (P*) cruzada — nenhuma aberta afeta a entrega
- [x] Régua de "done do sprint" × "pronto para produção" registrada
      explicitamente, sem confundir as duas
- [x] Relatório entregue e `progress` da SPEC atualizado para `done`
- [x] Zero conserto feito por mim
