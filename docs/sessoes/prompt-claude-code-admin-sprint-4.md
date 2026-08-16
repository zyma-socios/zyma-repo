# Prompt de execução — SPEC-ADMIN-OPERACAO · Sprint 4 · Controle de cupons

> `pre_requisito: 1`, satisfeito desde 06/08 — este sprint nunca esteve preso ao 3.
> `coder_agent_id: backend-developer` · `risco: alto`.
>
> O piso de segurança escala para **full** sem discussão: é integração que mexe
> em pagamento.

---

## O que já existe — reusar, não redescobrir

**1. A porta do Stripe já resolveu o problema difícil.**
`apps/admin/lib/stripe-admin.ts` é a única porta do painel para o Stripe, e já
traz as decisões com o porquê escrito:

- `maxNetworkRetries: 0` no cliente inteiro — deliberado. Criar recurso no Stripe
  não é idempotente por natureza; retry automático produz dois. A idempotência é
  **explícita**, por `idempotencyKey` determinística que a action compõe.
- `timeout: 20_000` explícito — pendurar numa request travada é pior que falhar
  rápido com o banco intocado.
- `apiVersion: "2026-06-24.dahlia"` fixa.
- `StripeAdminError` tipado, para a action traduzir em 502 sem vazar o SDK.

**2. O molde do órfão já foi escrito.** `apps/admin/lib/actions/plans.ts:188-211`
— Price criado no Stripe, cópia local não gravada, hoje só logado para
reconciliação manual. A D51 registra que com cupom é pior: é desconto ativo que
ninguém sabe que existe.

**3. Herança de graça do sprint 3:** `apps/admin/lib/rate-limit.ts` (chave por
admin — a `api_spec` do 4 pede 429 no rate limit do Stripe e o módulo já existe),
`AdminActionErrorCode` já com `bad_gateway` e `rate_limit`, `lib/email.ts` +
`capturarFalha`, `Table`, `navegacao-em-voo`, o padrão `list-url`, `loading.tsx`
com skeleton.

**4. O GRANT de `SELECT` na `AdminAuditLog` já existe e nunca foi exercido** — o
guard do sprint 3 avisa isso a cada lint (`⚠️ concedido e não exercido`). O
`listOrphanCoupons` é quem vai exercê-lo. Ninguém precisa "descobrir" que falta
permissão: não falta.

---

## Quatro pegadinhas — três conferidas no código agora

**PEGADINHA 1 — o ramo `live` do Badge é inalcançável, e a resolução não é deste
sprint.**

A feature 4.2 pede Badge test/live "visualmente alarmante", e um acceptance
criterion diz "o modo da chave é visível na tela". Mas `apps/admin/lib/env.ts:52-62`
**recusa o boot** com chave `sk_live_`/`rk_live_`. O ramo `live` nunca renderiza
e não tem caminho real de teste.

**Resolução: o critério muda, a env não.** O Badge lê o estado real e mostra
TEST; o ramo `live` é provado por **teste unitário** com o valor injetado.
Relaxar a env é decisão de **D8** e pertence ao checklist de go-live, não a um
sprint de cupom — deixar isso pegar carona aqui é como uma trava de produção
morre: no meio de outra coisa, sem ninguém decidir.

**PEGADINHA 2 — a forma da API de Promotion Code. NÃO copie o fallback do script.**

`scripts/stripe-setup.mjs:274-300` tenta `promotion[type]=coupon` +
`promotion[coupon]` e cai no antigo `coupon` quando o erro é `parameter_unknown`.
Parece que há uma ambiguidade a resolver. **Não há.**

O script fala **REST cru**, sem header de versão — então ele pega a versão
default da conta, que pode ser anterior ao changelog de 2025-09-30. Por isso o
fallback. O `stripe-admin.ts` fala **SDK com `apiVersion` fixada em
`2026-06-24.dahlia`**, que é *posterior* à mudança. Nessa versão o polimórfico é
a única forma válida e a antiga é recusada.

Ou seja: **no admin, só a forma polimórfica**, sem try/catch de fallback. Copiar
o fallback para cá seria cargo cult — o ramo antigo é código morto que nunca
executa e que um dia alguém vai "consertar" achando que é caminho vivo.

**PEGADINHA 3 — a paginação do Stripe não é a do painel, e isso colide.**

Pela D51 não há tabela local: a lista de cupons é lida do Stripe a cada carga. E
o Stripe pagina por **cursor** (`starting_after`), não por offset. Todas as
outras listas do painel usam `skip`/`take` com número de página em `searchParams`
— e o sprint 7 acabou de consertar exatamente o caminho que fazia isso errado.

A tentação vai ser reusar o padrão de página numerada. Não dá: cursor não tem
"página 3". Decida explicitamente — "carregar mais" com cursor na URL, ou lista
sem paginação enquanto o volume for pequeno, com o teto escrito no código. **O
que não pode é simular offset puxando tudo e fatiando em memória**, que é o
defeito do B22 e o que o sprint 7 removeu.

**PEGADINHA 4 — o FUNDADOR não nasceu na tela, e o estado vazio precisa dizer.**

O cupom FUNDADOR (50% × 3 meses) vem de `scripts/stripe-setup.mjs`, com
`max_redemptions` e `restrictions[first_time_transaction]` aplicados na criação
— travas do B42, **imutáveis depois**. Se a tela mostrar lista vazia sem
explicar, alguém cria um FUNDADOR duplicado pela UI, sem as travas.

---

## Decisões tomadas — não reabrir

- **D51** — CRUD escrevendo direto no Stripe, **sem tabela local**. Nenhuma
  migration, nenhum GRANT novo, nada em `check-app-write-grants.mts`. Quem
  propuser tabela de cupom está reabrindo a D51, cujo motivo é "duas fontes de
  verdade para algo que cobra dinheiro". A consequência (órfão) é aceita, com
  três mitigações **obrigatórias**: confirmação em duas etapas, `metadata` de
  origem, e a tela de reconciliação.
- **D54** — qualquer `AdminUser` cria cupom. RBAC não é antecipado (DIV1).
- **DIV5** — reconciliação **automática** fica de fora; o sprint entrega a
  listagem manual.

---

## Cole isto na sessão de código

```
Sprint 4 — Controle de cupons · projeto Zyma (admin)

1. Rode `contexto-projeto` (Passo 0 + briefing). Modo: PERGUNTE. Tipo: SaaS/
   produto próprio · 📱 mobile · 🛒 pagamento · dado de saúde. Workflow: W2.

2. Leia, nesta ordem:
   - AGENTS.md — regra 6 e as invariantes.
   - docs/specs/SPEC-ADMIN-OPERACAO.json, sprint 4 completo, mais D51, D54,
     DIV5 e `convencao_de_avaliacao`.
   - apps/admin/lib/stripe-admin.ts INTEIRO, com os doc-comments. É a porta
     que você estende — maxNetworkRetries:0, timeout, apiVersion fixa e
     StripeAdminError já estão decididos e explicados.
   - apps/admin/lib/actions/plans.ts:188-211 — o precedente de órfão, que é
     o molde do tratamento.
   - scripts/stripe-setup.mjs:230-305 — como o FUNDADOR nasceu e por que ele
     tem travas imutáveis (B42).
   - apps/admin/lib/rate-limit.ts e o AdminActionErrorCode (sprint 3).

3. ABRA PELO loading.tsx DE /planos. Ele não existe (Início, Clientes e o
   detalhe do cliente têm), está no caso_positivo 6 da 4.2 e na file_structure.
   Dez minutos, fecha uma assimetria antiga, e te dá o padrão na mão antes de
   encostar no Stripe.

4. FEATURE 4.1 — createCoupon / listCoupons / deactivateCoupon / listOrphanCoupons:
   - TUDO pela porta stripe-admin.ts. Nada de segundo cliente Stripe.
   - idempotencyKey EXPLÍCITA e determinística por operação, como o
     createPlanPrice já faz. NÃO ligue maxNetworkRetries.
   - metadata.origem='admin' em todo cupom criado pela UI — é o que torna a
     reconciliação possível.
   - Promotion code: SÓ a forma polimórfica (promotion[type]=coupon +
     promotion[coupon]). NÃO copie o try/catch de fallback do
     stripe-setup.mjs: aquele script fala REST cru sem versão; aqui a
     apiVersion é 2026-06-24.dahlia, posterior à mudança, e a forma antiga
     é recusada. O fallback aqui seria código morto.
   - listOrphanCoupons cruza cupons com metadata.origem='admin' contra a
     AdminAuditLog. É a PRIMEIRA leitura dessa tabela no painel; o GRANT de
     SELECT já existe (o guard avisa "concedido e não exercido").
   - Validação no ZOD, antes de qualquer chamada: percentOff junto de
     amountOffCents → 400 SEM tocar o Stripe; repeating sem durationInMonths
     → 400 SEM tocar o Stripe. Código duplicado → 409 com mensagem em pt-BR.
   - Toda ação no AdminAuditLog com payload completo, e as literais novas no
     union tipado de admin-audit.ts.

5. FEATURE 4.2 — tela /cupons:
   - Badge de modo: mostra TEST a partir do estado real. O ramo `live` é
     PROVADO POR TESTE UNITÁRIO, não por caminho real — env.ts:52-62 recusa
     o boot com chave live, e relaxar isso é decisão de D8, fora deste sprint.
     Ajuste o acceptance criterion para refletir isso.
   - Paginação: o Stripe pagina por CURSOR (starting_after), não por offset.
     NÃO reuse o padrão de página numerada das outras listas, e NÃO puxe tudo
     para fatiar em memória (é o B22, que o sprint 7 acabou de remover).
     Escolha cursor na URL ou lista sem paginação com teto escrito — e deixe
     a escolha comentada no código.
   - Criar e desativar exigem CONFIRMAÇÃO EM DUAS ETAPAS (D51).
   - Estado vazio precisa DIZER que o FUNDADOR vem de script e tem travas
     imutáveis — senão alguém cria um duplicado sem elas.
   - Tela de reconciliação listando os órfãos.
   - loading.tsx com skeleton; filtros em searchParams pelo
     navegacao-em-voo.ts.

6. Gates (ver convencao_de_avaliacao):
   - testar-sistema:features → qa-tester
   - verificar-seguranca:full → security-auditor (integração que mexe em
     pagamento; o piso escala sem discussão)
   - testar-sistema:falhas → qa-tester (Stripe fora, 429, credencial
     expirada — os três, não só o caminho feliz)
   - conserta-design-ruim e acessibilidade → design-review

7. Feche com evaluator e boas-praticas-git-codigo: branch
   feat/admin-s4-cupons, base dev.

Gate vermelho → corrigir-bugs e o sprint volta a in_progress.
```

---

## O que o evaluator vai cobrar

- Criar cupom pela UI e vê-lo no Stripe **com** o `metadata` de origem.
- Aplicar o promotion code num checkout de teste → o desconto acontece.
- Desativar impede novo uso e **não** afeta quem já usa.
- `percentOff` + `amountOffCents` juntos → 400 **sem chamar o Stripe**.
- `repeating` sem `durationInMonths` → 400 **sem chamar o Stripe**.
- Promotion code duplicado → 409 com mensagem em português.
- `listOrphanCoupons` lista um órfão de verdade (force um: crie no Stripe e
  impeça a auditoria).
- Toda ação no `AdminAuditLog` com payload completo.
- `testar-sistema:falhas` cobre Stripe fora, 429 e credencial expirada.

Os dois "sem chamar o Stripe" são o coração do sprint: a validação é do Zod, não
do Stripe recusando. Um teste que passe porque o Stripe devolveu erro não prova
nada — prova que a rede funciona.

## Fora de propósito

Redesenho do painel (sprint 5: B49, B50, B52, B53, B56, B57 e os B61–B64 do
sprint 3) · RBAC (DIV1) · reconciliação automática (DIV5) · filtros de
`/clientes` (D57/DIV8).

## O que continua te esperando do sprint 3 — nada bloqueia este

```
janela de corte   migration 20260807010000 (searchKey)
                  migration 20260807020000 (a view)
                  grant-admin-write.sql — PRÉ-CONDIÇÃO do 1º deploy do painel;
                  produção já usa zyma_admin, e sem ele o painel sobe cego
quando subir      ADMIN_BASE_URL · RESEND_API_KEY · EMAIL_FROM no App 3
```

## Depois deste

Sprint 5 (redesenho das 6 telas — onde caem os seis bugs de UI acumulados) e
depois o 6 (pentest do admin, `release: true`), que fecha a fase.
