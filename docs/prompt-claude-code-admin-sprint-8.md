# Prompt de execução — SPEC-ADMIN-OPERACAO · Sprint 8 · Suspensão de clínica

> As sete perguntas foram respondidas em 09/08/2026 e viraram **D61 a D66** na
> SPEC. O sprint deixou de ser proposta.
>
> ⚠️ **A resposta à P27 mudou o tamanho do sprint.** A recomendação era "não
> pausa a cobrança na v1"; o dono classificou como inaceitável cortar acesso e
> continuar faturando. Então o painel passa a **escrever no Stripe**, e este
> sprint carrega o risco que o sprint 4 tinha, agora sobre a assinatura de um
> terceiro.

---

## As sete decisões, em uma linha cada

| | decisão |
|---|---|
| **D61** (P27) | suspender **pausa** a cobrança; reativar retoma. Operação em DOIS sistemas |
| **D62** (P25+P29) | e-mail sempre, com o motivo — e o motivo é **código fechado**, nunca prosa |
| **D63** (P28) | ver membros **sim**, mas por view estreita + leitura auditada com motivo. **Sem `GRANT SELECT ON "user"`** |
| **D64** (P24) | qualquer `AdminUser` suspende + e-mail para os **demais** admins |
| **D65** (P26) | clínica suspensa **continua exportando** o acervo. Obrigatório |
| **D66** (P30) | nada de suspensão parcial. Tudo ou nada |

---

## Cole isto na sessão de código

```
Sprint 8 — Suspensão de clínica · projeto Zyma (admin + web)

1. `contexto-projeto` (Passo 0 + briefing). Modo: PERGUNTE. Tipo: SaaS/
   produto próprio · 📱 mobile · 🛒 pagamento · dado de saúde. Workflow: W2.

2. Leia, nesta ordem:
   - AGENTS.md — regra 6 e as invariantes clínicas.
   - docs/specs/SPEC-ADMIN-OPERACAO.json — D61 a D66 (as sete respostas),
     mais D54, D59 e DIV1.
   - apps/admin/lib/stripe-admin.ts INTEIRO — é a porta que você estende, e
     os doc-comments explicam maxNetworkRetries:0, timeout e apiVersion fixa.
   - apps/web/lib/plan-change.ts — `applyPendingPlanChange` depois do B72/B74:
     CAS primeiro, tudo numa transação. É o MOLDE de escrita que muda estado
     de tenant, e este sprint repete a forma.
   - apps/admin/lib/business-data-access.ts e lib/admin-audit.ts.
   - packages/db/prisma/sql/grant-admin-write.sql.

3. O DESENHO CENTRAL — leia antes de codar.

   Suspender agora acontece em DOIS sistemas: o nosso (corta acesso) e o
   Stripe (pausa cobrança). Isso é transação distribuída, e ela não existe.
   O que existe é ORDEM e IDEMPOTÊNCIA.

   Ordem obrigatória: Stripe PRIMEIRO, banco depois.
   Por quê: Stripe falhando com o banco intocado deixa a clínica ATIVA e
   cobrada — que é o estado de hoje, ruim mas conhecido. Banco cortado com
   Stripe fora deixa a clínica SEM ACESSO E COBRADA, que é exatamente o
   desfecho que a D61 existe para impedir. Falhe para o lado recuperável.

   `idempotencyKey` explícita e determinística, como o sprint 4 faz. NÃO
   ligue maxNetworkRetries — a idempotência aqui é explícita, nunca por
   retry cego.

   Estado meio-aplicado é inaceitável em silêncio: se o banco falhar depois
   do Stripe ter pausado, isso vai para o Sentry COM os dois identificadores
   e a tela mostra o estado real, não um sucesso otimista. Mesma família do
   B70 — e o B70 nasceu exatamente de marcar "aplicada" sem aplicar.

4. FEATURE 8.1 — estado de suspensão (database):
   - campo de suspensão em `organization` (ou modelo próprio, justifique):
     estado, código do motivo, quem suspendeu, quando, e quando reativou.
   - o motivo é ENUM/código fechado (D62). Nada de String livre. A lista de
     códigos é decisão de produto — proponha 4 a 6 e me mostre antes.
   - acrescente o que for novo ao MODELS_PERMITIDOS de
     check-admin-access.mjs E ao grant-admin-write.sql, a dedo. O
     grant-admin-write.sql é allowlist explícito de propósito: tabela nova
     NÃO nasce acessível ao admin.

5. FEATURE 8.2 — o gate de suspensão no apps/web:
   - clínica suspensa perde acesso ao app.
   - ⚠️ EXCEÇÃO OBRIGATÓRIA (D65): a EXPORTAÇÃO DO ACERVO CLÍNICO continua
     funcionando. Reter registro médico por bloqueio comercial é risco
     jurídico maior que o problema que a suspensão resolve. Essa exceção
     precisa de TESTE PRÓPRIO — senão a próxima porta que alguém fechar
     leva a exportação junto e ninguém percebe.
   - a clínica suspensa continua conseguindo ABRIR CHAMADO (é como ela
     reclama de uma suspensão errada).
   - nada de suspensão parcial (D66): tudo ou nada.

6. FEATURE 8.3 — a ação no painel (api_endpoint):
   - Stripe primeiro, banco depois, com o tratamento de falha parcial do
     item 3.
   - recordAdminAudit com o CÓDIGO do motivo, e as literais novas no union
     tipado de admin-audit.ts.
   - dois e-mails, e eles são DIFERENTES:
     · para a CLÍNICA: rótulo neutro do código do motivo. Nunca acusação,
       nunca dado clínico.
     · para os DEMAIS AdminUsers (D64): quem suspendeu quem e por quê.
   - reativar desfaz os dois lados, na ordem inversa.

7. FEATURE 8.4 — a tela (frontend):
   - confirmação em DUAS etapas, como a D51 fez para cupom. Esta ação é mais
     destrutiva que aquela.
   - a etapa 2 diz, em texto, o que vai acontecer com a COBRANÇA — e diz que
     a clínica será avisada, e que ela continua podendo exportar o acervo.
     Quem clica precisa saber os três efeitos antes, não depois.
   - o estado de suspensão aparece na lista de clientes e no detalhe.

8. NÃO FAÇA NESTE SPRINT:
   - a onda 2 (ver membros, reenviar verificação, reset de senha, convites).
     A D63 a destravou, mas ela é sprint próprio.
   - RBAC (DIV1). A D64 decidiu que não antecipa.
   ⚠️ Se ao implementar você concluir que a D64 ficou insustentável depois da
   D61 — porque agora suspender move dinheiro —, PARE e me diga. Não
   implemente RBAC por conta própria, e não siga em silêncio achando ruim.

9. Gates:
   - testar-sistema:features → qa-tester
   - verificar-seguranca:full → security-auditor (escreve em cobrança de
     terceiro; o piso escala sem discussão)
   - testar-sistema:falhas → qa-tester (Stripe fora NO MEIO da operação é o
     caso central, não um extra)
   - conserta-design-ruim e acessibilidade → design-review
   Relatório de cada gate em docs/gates/8-<gate>.md.

10. Feche com evaluator e boas-praticas-git-codigo: branch
    feat/admin-s8-suspensao, base dev. NÃO mergeie.
```

---

## O que o evaluator vai cobrar

- Stripe fora **no meio** da operação → clínica continua ATIVA, banco intocado.
- Banco falhando depois do Stripe → Sentry com os dois ids, e a tela mostra o
  estado real. Nada de sucesso otimista.
- Clínica suspensa **exporta o acervo** — e existe teste que reprova se essa
  porta fechar.
- Clínica suspensa **abre chamado**.
- Reativar desfaz os dois lados.
- O e-mail da clínica traz rótulo neutro; o dos admins traz quem/quem/por quê.
- Motivo é código: não existe caminho que grave prosa na `AdminAuditLog`.
- Suspender duas vezes seguidas não cria segunda cobrança nem segunda pausa
  (idempotência explícita).

## O que eu vigiaria

**A ordem Stripe→banco é o sprint inteiro.** Invertê-la parece mais natural
(escreve local, depois integra) e produz exatamente o estado que a D61 proíbe.

**A exceção do export vai morrer sozinha** se não tiver teste. Ela é uma porta
que fica aberta enquanto todas as outras fecham — a próxima pessoa que
adicionar um gate vai fechá-la por simetria.

**A D64 envelheceu no mesmo dia em que nasceu.** Ela se apoia em "suspensão é
reversível em um clique"; a D61 acrescentou dinheiro à operação, e dinheiro não
volta com um clique. Não vou reabrir por conta própria, mas se o gate de
segurança levantar isso, a resposta certa provavelmente é antecipar o RBAC — e
não é decisão do agente.
