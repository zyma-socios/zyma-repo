# Épico 24 — Observabilidade (Sentry + logs estruturados)

> Branch: `feat/observabilidade` (base: `dev`)
> Ao final, rode `/security-review` — o maior risco deste épico é registrar PHI ou segredo num log.

**Por que existe:** era o P5 do plano original, antes do soft launch. Hoje, se um webhook do Stripe falhar em produção, você descobre pelo cliente reclamando. O tratamento de erro atual é `console.error` espalhado (`[billing]`, `[webhook:stripe]`, `[scribe]`...), que some no vazio em produção.

---

## Bloco 0 — a regra que não pode ser violada nunca

**Nenhum log, evento de erro ou breadcrumb pode conter PHI ou segredo.** Num app médico isto é a linha que separa observabilidade de vazamento.

Proibido registrar, em qualquer nível: transcrição, texto de prontuário, nome/CPF/contato de paciente, chave de áudio, conteúdo de documento, e qualquer segredo (chave Stripe, API key, `DATABASE_URL`, token). Identificadores opacos (tenantId, sessionId, userId) são permitidos e são o que liga os pontos.

Configure o scrubbing **na fonte** (antes de sair do processo), não confiando na config do provedor. E escreva um teste que prova que um erro carregando dado sensível é enviado com o campo mascarado.

---

## Bloco 1 — Sentry nos dois apps

`apps/web` e `apps/site`. Captura de exceção no servidor e no cliente, com:

- contexto útil e não-sensível: tenantId, userId, rota, release/commit;
- source maps para stack trace legível, sem expor código no cliente;
- environment separando dev/preview/produção — erro de dev não polui o painel de produção;
- `tracesSampleRate` moderado (custo cresce rápido); o scribe e o webhook merecem taxa maior que o resto.

DSN por env, em `.env.example` e `turbo.json`. Sem DSN, o app roda normal e não envia nada — mesmo espírito dos outros adapters (o produto tem que subir em qualquer máquina).

---

## Bloco 2 — logger estruturado no lugar do `console`

Crie um logger com níveis (debug/info/warn/error), saída JSON em produção e legível em dev, sempre com `tenantId` e `requestId` quando existirem. Substitua os `console.error`/`console.info` de caminho crítico — não precisa varrer o repo inteiro num épico só, priorize os pontos do Bloco 3.

O logger aplica o mesmo scrubbing do Bloco 0. É a segunda linha de defesa: se alguém passar dado sensível sem querer, o logger corta.

---

## Bloco 3 — instrumentar o que dói quando falha silencioso

Cada um destes hoje falha calado. Instrumente com log estruturado e, onde marcado, evento no Sentry com severidade:

| Ponto | Por quê |
|---|---|
| Webhook do Stripe (`app/api/webhooks/stripe/route.ts`) | Falha aqui = assinatura fora de sincronia. Já tem `console.error`; vira erro rastreável com o `event.id`. |
| Pipeline do scribe (worker, ASR, LLM) | É o core e o mais caro. Falha, latência e taxa de erro por etapa. |
| `syncSeatQuantity` (`lib/billing.ts`) | O "rastro acionável" que o Épico 21b pediu mora aqui: hoje engole exceção e o médico extra não é cobrado. Vira evento, não `console.error`. |
| Resolução de entitlement | Fail-closed é correto, mas cada fechamento por falha (não por regra) precisa ser visível — senão cliente pagante é bloqueado e ninguém sabe. |
| Auth e convites | Falha de login/convite é fricção que você não vê pelo suporte. |
| Reconciliação de excedente (Épico 21b) | Quando detectar clínica em excedente, tem que gritar em algum lugar. |

---

## Bloco 4 — alertas e saúde

- **Alertas** para o que exige ação humana: pico de falha de pagamento, falha recorrente do webhook, taxa de erro do scribe acima do normal, qualquer erro na resolução de entitlement. Documente onde o alerta cai (e-mail, o que for) no relatório.
- **Health check** simples que verifica banco e dependências críticas, para o deploy saber que subiu são.
- **Contexto de release**: todo evento carrega o commit, para você saber se um erro é novo ou regressão.

---

## Verificação (DoD)

- [ ] **Teste provando que erro com PHI/segredo sai mascarado** — o item mais importante
- [ ] Sentry nos dois apps, com environment e release separados
- [ ] Sem DSN, os apps sobem e não enviam nada
- [ ] Logger estruturado nos pontos do Bloco 3; scrubbing aplicado nele também
- [ ] `syncSeatQuantity`, webhook e entitlement deixam rastro acionável
- [ ] Alertas documentados; health check no ar
- [ ] Nenhum segredo ou PHI em log, evento ou breadcrumb (revisado no `/security-review`)
- [ ] `pnpm lint`, `check-types`, `test`, `build` verdes pelo turbo
- [ ] Relatório em `docs/overnight/RELATORIO-OBSERVABILIDADE.md`

---

## Fora do escopo

APM pago completo, dashboards elaborados, tracing distribuído fino. O objetivo é enxergar falha antes do cliente, não montar centro de operações. IA, ICP, admin. Se esbarrar, anote.
