# Prompt — fechar B70, B71 e B68 antes do sprint 5

> Levantamento feito no código de `dev` antes de escrever. **Duas premissas
> mudaram:** o B70 e o B71 já estão corrigidos — o que falta em cada um não é o
> conserto, é outra coisa. Só o B68 é fix de verdade.

---

## Cole isto na sessão de código

```
Fechamento de B70, B71 e B68 · projeto Zyma (apps/web)

1. Rode `contexto-projeto` (Passo 0). Modo: PERGUNTE. Depois leia:
   - docs/BUGS.md — B68, B69, B70, B71.
   - apps/web/lib/plan-change.ts (applyPendingPlanChange, :219-280)
   - apps/web/lib/actions/plan-change.ts (caminho immediate, :239-285)
   - apps/web/test/plan-change-imediato.test.ts
   - packages/db/test/seats.plan-change.test.ts

2. B70 — NÃO é conserto, é LACUNA DE PROVA. Leia antes de mexer.

   O fix está lá e funciona: `applyPendingPlanChange` é chamado no caminho
   imediato (plan-change.ts:277-284), lê `deactivateUserIds` da intenção e
   grava `seatState: "INACTIVE"` via `member.updateMany`. Existe teste que
   afirma isso: `plan-change-imediato.test.ts:264`, "requires_choice no
   caminho imediato aplica deactivateUserIds".

   A lacuna: esse teste roda contra um `@repo/db` MOCKADO. Ele prova a
   lógica, não o efeito no banco. E a suíte que roda contra banco de
   verdade — `packages/db/test/seats.plan-change.test.ts`, sob
   `RUN_DB_TESTS` — NUNCA chama `applyPendingPlanChange`: ela simula as
   transições de intenção à mão (:193-198).

   Ou seja: o caminho que TIRA ACESSO DE MÉDICO nunca tocou um banco real
   em teste nenhum.

   O que fazer: acrescentar a `seats.plan-change.test.ts` (ou vizinho, sob
   o mesmo gate `RUN_DB_TESTS`) um caso que chame `applyPendingPlanChange`
   DE VERDADE contra o banco, com:
   - clínica em excedente (mais médicos ativos que o teto do destino);
   - intenção PENDENTE com `deactivateUserIds` de dois deles;
   - asserção: os dois viram `seatState: "INACTIVE"` com `seatReason`
     preenchido; os demais seguem `ACTIVE`; a intenção vira `APLICADA`; e o
     `AuditLog` ganha `plan.change_applied` com `deactivated` correto.
   - um segundo caso de idempotência: rodar de novo NÃO desativa ninguém
     a mais (é o cenário real do webhook chegando depois).
   - e um caso fail-closed: `deactivateUserIds` com JSON corrompido não
     desativa ninguém (o `catch` de plan-change.ts:242-246 promete isso e
     ninguém provou).

   Diga no relatório se rodou com RUN_DB_TESTS=1 e contra qual banco.
   ⚠️ Banco de DEV, nunca produção.

3. B71 — o conserto está incompleto, e o levantamento mostra onde.

   O link existe (`cobranca/page.tsx:477-486`, href `/ajustes/usuarios`) e a
   âncora `#trocar-de-plano` existe de verdade (:529). Mas a condição de
   render é `plan && extras === 0 && plan.extraDoctorCents`.

   Consequência: quem JÁ tem assento extra e quer mais um cai no ramo de
   `extras > 0` (:459-468), que NÃO tem link nenhum. É exatamente o mesmo
   beco que o B71 existe para fechar, uma casa adiante — e agora com um
   usuário que já demonstrou que compra assento.

   Leve o ponteiro para o ramo `extras > 0` também. Texto adequado ao
   contexto (lá já existe assento, então não é "adicionar o primeiro").

4. B68 — este é o conserto de verdade. São CINCO blocos, em DOIS arquivos:

   apps/web/components/financeiro/transaction-dialogs.tsx:314 (SettleDialog)
   apps/web/components/financeiro/transaction-dialogs.tsx:462 (EditTransactionDialog)
   apps/web/components/financeiro/finance-settings.tsx:407 (AccountDialog)
   apps/web/components/financeiro/finance-settings.tsx:537 (CategoryDialog)
   apps/web/components/financeiro/finance-settings.tsx:637 (RuleDialog)

   NÃO são seis. O sexto que uma sessão anterior citou —
   ajustes/team-client.tsx:394 — guarda por `presetRole`, uma string de
   preset, sem entidade e sem id. Não tem a classe de defeito. Não toque.

   O defeito: a guarda usa só a identidade da linha. Reabrir a MESMA linha
   depois de salvar não ressincroniza os campos, porque `lastId`/`lastKey`
   continua igual — o diálogo mostra o valor de antes do save.

   ⚠️ O CONSERTO TEM DUAS METADES, e só a primeira é óbvia:
   (a) fazer o diálogo re-sincronizar ao reabrir. O caminho mais limpo é
       `key=` na instância do diálogo, nos pais — ledger-list.tsx:312 e :317,
       finance-settings.tsx:377, :378 e :379 — o que REMOVE os cinco blocos
       em vez de consertá-los. Se optar por identidade composta em vez de
       remontagem, escreva o porquê.
       Atenção: `key={row.id}` sozinho reproduz o bug. A chave precisa mudar
       quando o DADO muda, não só quando a linha muda.
   (b) GARANTIR QUE O PAI TENHA DADO FRESCO. Se o save não revalida a lista,
       remontar o diálogo só vai remontá-lo com a MESMA linha velha, e o bug
       sobrevive ao conserto parecendo consertado. Verifique o que acontece
       depois de salvar em cada um dos cinco — `router.refresh()`,
       `revalidatePath`, ou nada — e RELATE antes de considerar fechado.

   Teste de regressão com o critério certo: abrir a linha, salvar um valor
   novo, reabrir A MESMA linha, e afirmar que o campo mostra o valor NOVO.
   Um teste que só abra duas linhas diferentes passa no código bugado.

5. Enquanto estiver no BUGS.md, corrija a defasagem de linha que o
   levantamento achou (só os números, não o texto):
   - B69 cita plan-change.ts:228-266 → hoje :257-269
   - B70 cita plan-change.ts:228-235 e :268-278 → hoje :277-284;
     e lib/plan-change.ts:207-241 → hoje :219-280
   - B71 cita cobranca/page.tsx:469-473 e :475-479 → hoje :477-486 e :487-496
   - B71 cita team-client.tsx:437-479 → hoje :432-482

6. Dois comentários que o B70 deixou MENTIROSOS e ninguém atualizou:
   - app/api/webhooks/stripe/route.ts:161 afirma "Este é o único ponto do
     sistema que desativa assento". Era verdade ANTES do B70; hoje o caminho
     imediato chega na mesma desativação. Comentário errado sobre quem
     desativa médico é pior que comentário nenhum.
   - schema.prisma:185 dá como exemplo de `seatReason` a string "downgrade
     para SOLO em 21/07", que não é mais o formato escrito (hoje é
     `troca de plano para ${plano}`).

7. VERIFICAÇÃO: `pnpm lint`, `pnpm check-types` e a suíte inteira verdes.
   Para o B68, rode a contraprova: com o fix em stash, o teste novo REPROVA.
   Se passar nos dois, o teste não está medindo o bug.

8. Feche com `boas-praticas-git-codigo`. Sugiro duas branches: uma para o
   B68 (que mexe em componente) e uma para B70+B71+docs (que são prova e
   ponteiro). Se preferir uma só, justifique.
   NÃO mergeie sem me dizer.
```

---

## O que mudou em relação ao que você pediu

**"Validar o B70 pelo código"** — o levantamento mostrou que já existe teste
afirmando a desativação, mas contra banco dublê. E a suíte que roda contra banco
real nunca chama a função. Então validar por código aqui significa **fechar essa
lacuna**, não reler o fix: um caso real de banco, sob `RUN_DB_TESTS`, no caminho
que tira acesso de médico.

**"Corrigir o B71"** — já está corrigido. O que sobrou é que o link só aparece
quando `extras === 0`; quem já tem assento extra continua sem ponteiro. É o mesmo
beco, uma casa adiante, e com um usuário que já provou que compra.

**"Corrigir o B68"** — esse sim. E são cinco blocos, não seis: o de
`team-client.tsx` guarda por preset de papel, sem entidade, e não tem a classe do
defeito. A armadilha é a metade (b): se o save não revalida a lista, remontar o
diálogo o remonta com a mesma linha velha e o bug sobrevive parecendo resolvido.
