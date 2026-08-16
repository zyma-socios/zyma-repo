# Prompt — B72 a B76, antes do sprint 5

> **Mergeie as duas branches pendentes primeiro.** `fix/B70-B71-prova-e-ponteiro`
> e `fix/B68-dialogos-dado-velho`. O B72–B74 mexe exatamente nas linhas de
> `plan-change.ts` que a primeira tocou; começar antes do merge é conflito
> garantido.

Duas branches, porque são duas naturezas:

- **B72 + B73 + B74** — os três vivem dentro de `applyPendingPlanChange`, na
  mesma função e em linhas que se cruzam. Separá-los criaria conflito consigo
  mesmos, pelo mesmo motivo que juntou B69 e B70.
- **B75 + B76** — diálogos. O B75 mexe em `use-restore-focus`, que é
  compartilhado, então ele merece cuidado próprio.

---

## Cole isto na sessão de código — parte 1 (B72, B73, B74)

```
B72 + B73 + B74 · aplicação da troca de plano · projeto Zyma (apps/web)

1. Rode `contexto-projeto` (Passo 0). Modo: PERGUNTE. Depois leia:
   - docs/BUGS.md — B70, B72, B73, B74 (o B70 é o contexto dos três).
   - apps/web/lib/plan-change.ts — applyPendingPlanChange inteira.
   - apps/web/lib/actions/plan-change.ts — a guarda de lastAdmin (:135) e o
     caminho imediato (:239-285).
   - apps/web/app/api/webhooks/stripe/route.ts:169 — a outra chamada.
   - packages/db/test/seats.plan-change.test.ts — a prova de banco do B70,
     que é onde os casos novos entram.

2. ANTES DE CODAR — os três se resolvem juntos, e isso não é coincidência.

   O B72 (corrida) pede um compare-and-swap na conclusão da intenção. O B74
   (RLS) pede que o `member.updateMany` saia do cliente base e entre no
   `withTenant`. Repare: se as TRÊS escritas da função entrarem numa
   transação `withTenant` única, com o CAS como PRIMEIRA instrução, os dois
   se fecham de uma vez — o Postgres serializa, e um rollback desfaz também
   a reivindicação.

   A ordem importa e tem armadilha nos dois sentidos:
   - reivindicar DEPOIS de desativar → duas execuções gravam AuditLog em
     duplicata (é o B72 como está hoje);
   - reivindicar ANTES, FORA de transação → se a desativação falhar, a
     intenção fica APLICADA sem ter aplicado nada. Que é o B70 de volta,
     agora silencioso.
   Dentro de UMA transação, nenhum dos dois acontece. É esse o desenho.

3. B72 — CAS: `updateMany` com `where: { id, status: "PENDENTE" }`. Se
   `count === 0`, outra execução ganhou: retorne sem fazer nada, sem erro.
   Não é caso excepcional — é o webhook chegando depois do caminho
   imediato, que é o fluxo NORMAL de todo upgrade.

4. B74 — `member.updateMany` passa a rodar sob `withTenant`, junto das
   outras duas escritas. Hoje ele é a única escrita de tabela de tenant da
   função fora do RLS, e a inconsistência está dentro de uma função só.

5. B73 — revalidar `lastAdmin` NO MOMENTO DA APLICAÇÃO, não só na porta.
   No caminho imediato os dois acontecem no mesmo request e a distância é
   zero; no fim de ciclo a intenção espera até um mês, e a equipe muda
   nesse intervalo.
   Regra: quem virou último admin é PULADO, não bloqueia os outros, e o
   motivo entra no AuditLog. Fail-closed do lado humano — deixar médico com
   acesso é recuperável; tirar a administração da clínica, não. É a mesma
   doutrina que o `catch` de JSON corrompido já aplica (plan-change.ts:242).

6. TESTES — em packages/db/test/seats.plan-change.test.ts, sob RUN_DB_TESTS,
   junto dos casos que o B70 criou. Os critérios, que são o ponto:

   B72: o caso sequencial de idempotência que já existe NÃO pega isto — ele
   passa com o bug, porque desativar duas vezes dá o mesmo estado. O que
   pega é contar `AuditLog`: depois de duas aplicações da MESMA intenção,
   deve existir UMA linha de `plan.change_applied`, não duas. Se conseguir
   disparar as duas concorrentes de verdade, melhor; se não, ao menos o
   sequencial contando auditoria.

   B73: intenção PENDENTE nomeando alguém que, no momento da aplicação, é o
   ÚLTIMO admin. Asserção: ele continua ACTIVE, os outros alvos são
   desativados, e o AuditLog registra o motivo do pulo.

   B74: caso cross-tenant. Clínica A aplica, clínica B tem membro com o
   mesmo userId no `deactivateUserIds`. Asserção: o membro da B fica
   intocado. Hoje quem segura isso é só o `organizationId` no where.

7. Rode a contraprova: com o fix em stash, cada caso novo REPROVA. Se algum
   passar nos dois, ele não está medindo o bug — reescreva antes de seguir.

8. Rode com RUN_DB_TESTS=1 contra o banco de DEV. Confirme o bloco de prod
   comentado em packages/db/.env ANTES de qualquer coisa, e verifique a
   limpeza no fim em vez de presumir.

9. Feche com `boas-praticas-git-codigo`: branch fix/B72-B74-aplicacao-intencao,
   base dev. NÃO mergeie.
```

---

## Cole isto na sessão de código — parte 2 (B75, B76)

```
B75 + B76 · diálogos · projeto Zyma (apps/web + packages/ui)

1. Leia: docs/BUGS.md B36, B75, B76 · packages/ui/src/use-restore-focus.ts ·
   apps/web/components/financeiro/finance-settings.tsx (AccountDialog,
   CategoryDialog e RuleDialog) · o CancelTransactionDialog em
   apps/web/components/financeiro/transaction-dialogs.tsx.

2. B75 NÃO é bug do financeiro — é furo do B36, e o B36 foi fechado como
   resolvido sem esse cruzamento ser medido.

   O mecanismo: `autoFocus` roda no commit, ANTES do `onOpenAutoFocus` de
   onde o use-restore-focus captura quem abriu. O gatilho nunca é capturado,
   e ao fechar o foco cai no <body>.
   A prova já existe e é por contraste: o RuleDialog, no MESMO arquivo, não
   tem `autoFocus` e devolve o foco certo.

   Duas coisas obrigatórias:
   (a) o conserto vale para QUALQUER diálogo com autoFocus, não para estes
       dois. Se a correção for arquivo a arquivo, está errada.
   (b) varra o repo atrás de `autoFocus` dentro de DialogContent e
       AlertDialogContent, nos dois apps, e RELATE a lista. O B36 mediu 26
       de 33 arquivos e ainda assim deixou este cruzamento passar.

   Restrição: o RuleDialog funciona hoje. Qualquer desenho que o quebre para
   consertar os outros dois está trocando um bug por outro.

3. B76 — CancelTransactionDialog reseta o checkbox "excluir também as
   próximas" só no SUCESSO. Marcar e fechar sem confirmar deixa a opção
   ligada, e ela reaparece marcada na próxima abertura, em QUALQUER linha.
   É família do B68, mas pior: o que persiste é a opção destrutiva, e ela
   apaga lançamentos futuros.
   O B68 acabou de estabelecer o padrão (remontagem em vez de guarda) —
   use o mesmo, não invente um terceiro.

4. TESTES, com o critério certo:
   B75: abrir um diálogo COM autoFocus a partir de um gatilho, fechar, e
   afirmar que o foco voltou ao gatilho — não que "não é body".
   B76: marcar o checkbox, fechar SEM confirmar, reabrir, afirmar
   desmarcado. Um teste que só confira depois do sucesso passa com o bug.
   Contraprova em stash nos dois.

5. Feche com `boas-praticas-git-codigo`: branch fix/B75-B76-dialogos,
   base dev. NÃO mergeie.
```

---

## Por que nesta ordem

O B74 é o que mais te interessa resolver antes do sprint 5, e não pelo risco
atual — não há vazamento provado, o `tenantId` vem certo. É porque o **sprint 6
é o pentest do admin**, e uma escrita de tabela de tenant fora do RLS é
exatamente o que um pentest acha e devolve com nome feio. Consertar agora custa
uma transação; consertar no sprint 6 custa um achado 🔴 e uma volta.

O B75 entra antes do 5 por outro motivo: **o sprint 5 tem gate de
`acessibilidade`**. Ele vai bater nisso de qualquer forma. Melhor que a base já
esteja certa do que o gate reprovar por dívida herdada e a discussão virar sobre
escopo.
