# Épico 21 — Parte 2: aplicação, entitlements e assentos

> Branch: `feat/planos-entitlements-p2` (base: `dev`)
> **Leia antes:** `prompt-claude-code-21-planos-entitlements.md`. Este arquivo é o **recorte do que ficou faltando** — as especificações continuam lá, e não foram duplicadas aqui de propósito, para não divergirem. Onde houver conflito, o 21 original vence.
> **Skills:** `conserta-design-ruim`, `design:ux-copy`. Confirme e registre no início do relatório.
> Ao final, rode `/security-review` — este épico mexe em cobrança e em acesso de médico.

---

## Já foi feito (não refaça)

A parte 1 entregou a metade "promessas", em `2f80f4f`:

- "API e multiunidade" removida da tabela **e** da FAQ de cobrança, onde aparecia em prosa
- Tabela comparativa gerada de um catálogo de capacidades, com teste garantindo que `api` e `multiunidade` não existem como chave
- "ICP-Brasil" saiu da célula ao lado do preço e virou seção "No roteiro", sem data
- Três das quatro cópias da lista de recursos unificadas no catálogo, incluindo o `plan-picker` do app
- Bloco 4 inteiro e a parte de copy do Bloco 3

Nada de schema foi tocado. A camada de entitlements no banco ainda não existe.

---

## O que falta, na ordem

### 1. Camada de entitlements — **comece por aqui**

**Bloco 2 do épico 21, íntegro.** Catálogo de capacidades em código (a parte 1 já criou — reaproveite), valores por plano no banco, sobrescrita por tenant, porta única `entitlements(tenantId)`, resolução fail-closed, e a trava de que **nenhuma server action do app escreve entitlement**.

Todo o resto lê daqui, então faça primeiro e faça direito.

Migrations: o Fabio autorizou aplicar no Neon. Vale a regra do Épico 15 — migration versionada, nunca `db push`, e **migration aplicada é imutável**.

### 2. Os furos de aplicação

**Blocos 1.1, 1.2, 1.4, 1.5 e 1.6 do épico 21.** Franquia contornável, gate não transacional, `syncSeatQuantity` silencioso, bug do piso em `countMedicoSeats`, e o consentimento de cobrança ao comprar assento.

Prioridade dentro deles: **1.1 primeiro** — é o furo que custa dinheiro de infra a cada uso.

### 3. Downgrade, assentos e cancelamento

**Bloco 1.3 do épico 21, íntegro**, incluindo o cancelamento na UI da Zyma (1.3.1b) que foi acrescentado depois.

**Estado do pré-requisito:** o Fabio já configurou o portal **na área restrita (test)** pelo Dashboard — cancelamento e troca de plano desligados, edição de e-mail desligada, cartão e faturas mantidos. **O live ainda não foi feito**, de propósito, e é item de checklist de lançamento.

#### 3.1 Fixar a configuração do portal no código

Configuração em painel é frágil: daqui a alguns meses alguém religa a troca de plano sem saber por que estava desligada, e a reconciliação de assentos volta a ser furada em silêncio. Traga a restrição para o código.

**Estenda `scripts/stripe-setup.mjs`** com um passo idempotente que garante a configuração do portal, no mesmo espírito do `ensureProduct` e do `ensureCoupon` que já existem ali. Como não há endpoint de busca para configuração de portal (só listagem), identifique a sua por `metadata`, listando e filtrando — mesmo padrão de chave estável usado nos produtos.

A configuração pretendida:

| Recurso | Estado |
|---|---|
| `payment_method_update` | habilitado |
| `invoice_history` | habilitado |
| `subscription_cancel` | **desabilitado** |
| `subscription_update` | **desabilitado** |
| `customer_update` | só endereço e tax id, **sem e-mail** |

O e-mail fica de fora porque alterá-lo no portal muda o cliente no Stripe e não a conta na Zyma — divergência silenciosa entre os dois sistemas.

Imprima o id ao final, como o script já faz com os `lookup_key`.

#### 3.2 Usar a configuração na criação da sessão

Passe o id no `createPortalSession` (`packages/core/src/adapters/stripe-payment.ts:157`). Siga a convenção do adapter: opção no construtor do `StripePaymentAdapter`, não leitura de env dentro do pacote.

Guarde o id em env por ambiente (test e live geram ids diferentes), com `.env.example` e `turbo.json` atualizados.

⚠️ **Trate a ausência da env como erro em produção, nunca como "usa o padrão".** Cair no padrão do painel em silêncio é exatamente como a porta reabre — e seria o pior tipo de regressão, porque não quebra nada visivelmente.

Benefício colateral: com isso pronto, rodar o script com a chave live resolve o pendente do live sem ninguém precisar repetir cliques no Dashboard.

### 4. Capacidade, não funcionalidade

`freeSecretaries` continua sendo número decorativo — `inviteMember` (`team.ts:115`) só olha `MEDICO`. Aplique.

Lembre da decisão do Bloco 3: **nenhum gate de funcionalidade por plano**, só de capacidade. Não crie feature flag comercial.

### 5. Preparo para o admin

**Bloco 5 do épico 21.** `UsageCounter` extensível por `kind`, registro do que permite atribuir custo depois (natureza, quantidade, tenant — sem valor em dinheiro cravado no dado), e a lista do que o admin vai precisar e ainda não existe.

---

## Três achados do mapeamento da parte 1 — incorpore

Vieram do relatório da parte 1 e não estavam nos prompts. Dois já são resolvidos estruturalmente pelo que está acima; confirme que ficaram fechados em vez de tratá-los como itens soltos.

**A. `getPlanLimits` ignora o status da assinatura.** Assinatura `CANCELED` que ainda tem `plan: "PRO"` devolve limites de Pro. É exatamente o padrão fail-open que o Bloco 2 proíbe — a resolução de entitlement tem que considerar status, não só plano. Deve morrer junto com a camada nova; **prove com teste**.

**B. O worker não checa nada.** `app/api/worker/scribe/route.ts` valida só o HMAC do QStash: nem franquia, nem assinatura ativa. É o outro lado do furo 1.1 — a instrução de "fechar no ponto de consumo, não em cada porta" existe justamente porque o custo é incorrido aqui. Ao fechar 1.1, o worker tem que ficar coberto. **Prove com teste** que job de clínica sem assinatura ativa ou sem franquia não roda ASR nem LLM.

**C. A rota `api/deepgram/token` não é chamada por ninguém.** Não é código morto: é a metade pronta do **P2b do plano original** (`docs/plano-execucao-mvp.md`), que era do JV — "plugar o token efêmero + streaming ao vivo no gravador, hoje batch/placeholder". A rota foi construída à espera de um recorder que nunca foi ligado.

**Não apague e não implemente o streaming aqui.** Só garanta que, quando o recorder for ligado, ela continue sendo o ponto que checa quota — e registre no relatório que a funcionalidade tem dono e está pendente.

---

## Verificação (DoD)

Vale o DoD do épico 21 original, menos os itens de tabela e copy já entregues na parte 1. Em especial:

- [ ] Skills disponíveis listadas no início do relatório
- [ ] **Nenhum caminho roda ASR ou LLM sem debitar franquia** — inclusive `finalizeRecording` direto e o worker (teste)
- [ ] Concorrência não estoura o limite (teste)
- [ ] Entitlement resolve considerando status; `CANCELED` não devolve limite de plano pago (teste)
- [ ] Nenhuma server action do app altera entitlement (teste)
- [ ] Falha no Stripe não desativa ninguém (teste)
- [ ] Sessão de membro inativo não cai na clínica onde ele perdeu o assento
- [ ] Convite que gera custo exige consentimento verificado no servidor
- [ ] Solo com gestor não-médico convida o primeiro médico
- [ ] `freeSecretaries` aplicado; nenhum gate de funcionalidade por plano
- [ ] Cancelamento na UI, com retenção CFM explicada e sem padrão escuro
- [ ] Configuração do portal criada pelo `stripe-setup.mjs` de forma idempotente, com o id impresso
- [ ] Id da configuração fixado no `createPortalSession`; ausência da env é erro em produção (teste)
- [ ] Pendência do portal em **live** destacada no relatório como item de lançamento
- [ ] Ausência de exportação de registro clínico registrada (não construir)
- [ ] `pnpm lint`, `check-types`, `test`, `build` verdes pelo turbo
- [ ] `/security-review` no diff
- [ ] Relatório em `docs/overnight/RELATORIO-PLANOS-ENTITLEMENTS-P2.md`

---

## Fora do escopo

Admin, API pública, multiunidade, exportação de dados clínicos, streaming do recorder, checklist de primeiros passos (Épico 22), Bloco 2 do Épico 18, IA e ICP.

As decisões comerciais já estão tomadas e escritas no épico 21. **Se aparecer uma nova, pare e pergunte em vez de escolher.**

E vale o que a parte 1 fez de certo: **se o escopo ficar grande demais para caber com qualidade, entregue uma fatia inteira e correta e pare**, dizendo com clareza onde parou. Isto é código de cobrança e de acesso de médico — o pior desfecho não é um bug, é desativar alguém com prontuário pendente ou cobrar sem avisar.
