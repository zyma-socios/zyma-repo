# Relatório — Épico 21, parte 1: promessas dos planos e catálogo de capacidades

Branch: `feat/planos-entitlements` (base `dev` em `308adba`).

> ⚠️ **Este épico NÃO está completo.** O que entrou aqui é a metade
> "promessas" — o P0 que estava prestes a entrar num funil de pagamento. A
> metade "aplicação" (entitlements no banco, furos da franquia de IA, assentos
> e downgrade) **não foi feita**. A seção final lista o que falta, com o
> porquê. Não confie neste documento como se o épico tivesse fechado.

---

## Skills disponíveis (conferido no início)

| Skill | Disponível | Usada aqui |
|---|---|---|
| `conserta-design-ruim` | sim | não nesta parte (nenhuma tela nova) |
| `design:ux-copy` (plugin) | sim | não |
| `copywriting-persuasivo` | sim | sim — reescrita dos cards de plano por capacidade real |
| `anima-ai` | sim | não |

---

## O que entrou

### Bloco 4.1 — "API e multiunidade" removida

Estava marcada com check verde no Pro, ao lado de R$ 899/mês. Confirmei as
duas ausências no código antes de remover:

- **Multiunidade não existe.** Não há conceito de unidade ou filial em lugar
  nenhum do `schema.prisma`. O modelo é um tenant = uma organização = uma
  clínica, e o RLS inteiro é construído sobre `tenantId`.
- **API não existe.** Tudo em `apps/web/app/api/` é interno: auth, webhook do
  Stripe, worker do scribe, token do Deepgram, stream de consulta, callback da
  BRy, feed ICS. Não há chave de cliente, escopo, rate limit, versionamento
  nem documentação.

**Não construí nenhuma das duas**, como o prompt manda.

**E ela não estava sozinha na página.** A mesma promessa aparecia em prosa, na
FAQ de cobrança: *"Precisa de mais de uma unidade ou de API? Pro."* Só apareceu
porque fiz `grep` no site inteiro depois de mexer na tabela — auditar só a
tabela teria deixado passar. Reescrita para capacidade real.

### Bloco 4.2 — a tabela passou a ser gerada

Novo catálogo em [`packages/contracts/src/entitlements.ts`](packages/contracts/src/entitlements.ts).

A separação que o épico pede:

- **Quais capacidades existem** e o tipo de cada uma: em código, no catálogo.
- **Quanto cada plano concede:** derivado de `PLANS` hoje
  (`PLAN_ENTITLEMENT_SEED`), pronto para virar linha de banco na parte 2.
- **Exceção por cliente:** o formato já está desenhado (`EntitlementSource`,
  `EntitlementResolution`), mas **a tabela não existe ainda**.

A tabela do site agora sai de `buildPlanComparison()`. **Capacidade que não
está no catálogo não tem como aparecer** — é o que impede "API e multiunidade"
de voltar. Há teste garantindo que não existe chave `api` nem `multiunidade`.

Duas mudanças estruturais na tabela:

- **O que não diferencia plano nenhum virou lista**, fora da comparação. Três
  colunas de check verde idêntico não comparam nada.
- **"Assinatura digital ICP-Brasil: Em breve" saiu da comparação** e virou
  seção "No roteiro", separada, com borda tracejada e **sem data**. Check verde
  ao lado de preço é promessa contratual (CDC art. 30); "no roteiro" não é.

### Bloco 3 — diferenciação só por capacidade

Decisão do Fabio, aplicada: **"Multiagenda, equipe e papéis" saiu como
diferencial.** A tabela vendia isso como exclusivo de Clínica e Pro enquanto o
código entregava para todos — e a tabela é que estava errada. O Solo sempre
teve `freeSecretaries: 1` na própria definição, ou seja, sempre previu
recepção; e com `maxDoctors: 1`, "multiagenda" é discussão vazia.

Consequência aplicada: **nenhum gate de funcionalidade por plano foi criado.**
A diferenciação é profissionais, recepção e franquia de IA.

> **`freeSecretaries` continua decorativo.** O prompt manda aplicá-lo em
> `inviteMember` (que hoje só olha `MEDICO`). **Não fiz** — é parte da metade
> de aplicação, que não entrou.

### Bloco 4.4 — "Prioridade no suporte": REMOVIDA

Decisão registrada. É promessa operacional, não recurso, e não existe canal de
suporte além do formulário de contato criado no Épico 19 — não há o que
priorizar. Prometer prioridade num canal único é prometer nada com ênfase.

Se um dia houver SLA de resposta diferenciado que dê para cumprir e medir, ela
volta como capacidade do catálogo, com o número junto.

### Bloco 1.4 do arquivo menor — o Pro se diferencia sem inventar nada

Reescrito com `copywriting-persuasivo`, vendendo capacidade verificável:
6 profissionais inclusos, **sem teto de equipe**, recepção ilimitada e
franquia de IA ilimitada. Tudo isso já era verdade e estava escondido atrás de
duas linhas falsas.

---

## Bloco 4.3 — verificação item a item das afirmações de marketing

O artefato mais importante deste bloco. Cada afirmação que sobreviveu, com o
código que a sustenta:

| Afirmação no site | Sustentação | Veredito |
|---|---|---|
| "O áudio é descartado depois do processamento" | `app/api/worker/scribe/route.ts:105` → `storage.deleteObject(audioKey)`, com `AuditLog` `note: "audio_descartado"` em `:114` | ✅ verdadeiro |
| "Você é o autor do registro" / "nada entra sem sua aprovação" | `lib/actions/scribe.ts:583` — aprovar grava `approvedBy`; `signature.ts` só deixa o aprovador assinar | ✅ verdadeiro |
| "Link com segundo fator, prazo de validade e registro de cada acesso" | `PatientShareLink` tem `secondFactorType`, `secondFactorHash`, `expiresAt`, `revokedAt`; `ShareAccessLog` grava `at`, `ip`, `success` | ✅ verdadeiro |
| "Importe sua base por planilha (CSV ou Excel)" | `components/dashboard/patients/import-wizard.tsx` — papaparse (CSV) e SheetJS (XLSX), com pré-visualização | ✅ verdadeiro |
| "O celular vira microfone por QR code, sem instalar nada" | `lib/actions/scribe.ts:296` — `pairingTokenHash` + `pairingExpiresAt` + `pairingUsedAt` | ✅ verdadeiro |
| "Leve os horários para o calendário que você já usa" | `app/api/calendar/[token]/route.ts` — feed ICS | ✅ verdadeiro |
| "Cada clínica fica separada no banco" | RLS por `tenantId` em `packages/db/src/tenant.ts` + migration `20260721000000_security_rls` | ✅ verdadeiro |
| "14 dias de teste; a primeira cobrança só quando o teste termina" | `packages/core/src/adapters/stripe-payment.ts:137` — `trial_period_days` | ✅ verdadeiro |
| "Cupom FUNDADOR: 50% por 3 meses" | `scripts/stripe-setup.mjs:6,20` — cupom e promotion code | ✅ verdadeiro |
| "Arraste para reagendar" | `components/agenda/agenda-client.tsx` — `DndContext` com `onDragEnd` → `rescheduleAppointment` | ✅ verdadeiro |
| "Resolução CFM 2.381/2024" | `packages/contracts/src/legal.ts` | ✅ verdadeiro |
| "Sem fidelidade, cancele quando quiser" | `lib/actions/billing.ts` → `openCustomerPortal`; sem cláusula de fidelidade em lugar nenhum | ✅ verdadeiro |
| ~~"API e multiunidade"~~ | **nada** | ❌ **removida** |
| ~~"Multiagenda, equipe e papéis" como exclusivo~~ | o código entrega para todos | ❌ **removida** |
| ~~"Prioridade no suporte"~~ | não existe canal | ❌ **removida** |
| ~~"Precisa de mais de uma unidade ou de API? Pro"~~ (FAQ) | **nada** | ❌ **reescrita** |
| "A assinatura ICP-Brasil está a caminho" (FAQ da home) | adapters existem (`bry-signature.ts`, `mock-signature.ts`), fluxo é mock-first | ⚠️ mantida: é linguagem de roteiro, sem data e sem check ao lado de preço |

**Uma limitação que preciso declarar:** a tabela do site lê o catálogo em
código (`PLAN_ENTITLEMENT_SEED`), não o banco — `/planos` é página estática e
`apps/site` não tem Prisma. Quando o admin da parte 2 puder editar valor de
plano no banco, **o site não vai refletir sozinho**: vai precisar de rebuild,
ou a `/planos` vira dinâmica. Está anotado como decisão pendente, não
resolvida.

### Havia QUATRO cópias da lista de recursos, e elas divergiam

Só descobri isso no mapeamento do código, depois de já ter corrigido o site:

| Onde | Estado antes |
|---|---|
| `apps/site/app/planos/page.tsx` (tabela) | "Multiagenda" como `SOLO: false` |
| `apps/site/components/pricing.tsx` (card) | "Multiagenda" só no **CLINICA** |
| `apps/web/components/ajustes/plan-picker.tsx` | "Multiagenda" **não aparecia**; "Prioridade no suporte" sim |
| `apps/site/app/page.tsx` (home) | cópia parcial, só inclusos |

As quatro discordavam entre si. **As três primeiras agora saem do catálogo.**

O `plan-picker` importava: é a tela onde a pessoa decide pagar. Ter removido a
promessa do site e deixado no app seria pior do que não ter mexido — o cliente
veria "Prioridade no suporte" exatamente na hora de digitar o cartão.

---

## Verificação

- [x] Linha "API e multiunidade" removida — e a variante em prosa, na FAQ
- [x] Verificação item a item, com o código de cada afirmação (acima)
- [x] Decisão sobre "prioridade no suporte" registrada (removida)
- [x] Tabela gerada do catálogo; nenhum gate de funcionalidade por plano criado
- [x] Regressões preservadas: cadeia `?plano=`, preços de `PLANS`, canonical,
      sitemap, OG intactos
- [x] `pnpm lint` (6/6), `check-types` (7/7), `test` (4/4 · 159 testes),
      `build` (3/3) verdes pelo turbo
- [x] 15 testes novos do catálogo: seed reproduz `PLANS` exatamente, ausência e
      corrupção nunca viram ilimitado, comparação só fala de capacidade do
      catálogo

---

## ⛔ O que NÃO foi feito (a maior parte do épico)

Parei aqui de propósito, e é importante que fique claro por quê: **o que falta
é código de cobrança e de desativação de médico** — a área mais perigosa do
repo. Feito com pressa, o pior desfecho não é um bug, é desativar o acesso de
um profissional com prontuário pendente, ou cobrar R$ 129/mês de alguém sem
avisar. Preferi entregar uma fatia inteira e correta a começar sete.

Nada abaixo foi iniciado — não há migration pela metade nem schema alterado:

**Bloco 1.1/1.2 — furos da franquia de IA (o mais caro).** Mapeei a cadeia
inteira antes de parar, e ela está **pior do que o prompt descreve**. Deixo o
mapa aqui porque é o que faz a parte 2 começar andando:

| Ponto | Checa? | Consome? |
|---|---|---|
| `startConsultationWithConsent` (`scribe.ts:106`) | não | não |
| `chooseCapture` (`scribe.ts:172`) | sim, **fora** do `withTenant` (`:186`) | sim, dentro (`:201`) |
| `claimPairing` (`scribe.ts:313`) | sim, **fora** (`:322`) | sim, dentro (`:340`) |
| `getAudioUploadUrl` (`scribe.ts:356`) | **não** | não |
| `finalizeRecording` (`scribe.ts:393`) | **não** | não |
| `retryProcessing` (`scribe.ts:452`) | **não** | não |
| worker (`api/worker/scribe/route.ts:49`) | **não** — nem quota nem assinatura ativa | não |

Só 2 de ~8 pontos consomem, os dois no **início**, e **todo o custo real
(ASR + LLM, passos 6-9) está desprotegido**. `retryProcessing` chama
`service.retryDraft` → `llm.structure()` inline: loop de retry é LLM de graça.

Três achados que o prompt não menciona e que a parte 2 precisa tratar:

1. **`getPlanLimits` ignora o status da assinatura** (`lib/billing.ts:110-123`).
   Uma assinatura `CANCELED` que ainda tem `plan: "PRO"` devolve limites de
   Pro. O gate de app redireciona, mas o worker (que não checa assinatura)
   seguiria com franquia ilimitada.
2. **`UsageCounter` não tem nenhuma constraint de teto** — sem `CHECK`, sem
   coluna de limite. O teto só existe em TypeScript, fora da transação que
   incrementa. A condição precisa descer para o banco.
3. **A rota `api/deepgram/token` está órfã**: nada em `apps/web` a chama (o
   gravador usa `MediaRecorder` + upload de blob). Ela é o único ponto que
   checa quota corretamente, e não está no caminho. Vale decidir se remove ou
   se liga o streaming.

**Bloco 2 (metade do banco).** As tabelas `PlanEntitlement` e
`TenantEntitlementOverride` não existem, a função `entitlements(tenantId)` não
existe, e os gates continuam lendo `subscription.plan` direto. O catálogo em
código está pronto e desenhado para receber isso — a ponte é o próximo passo.

**Bloco 1.3 — assentos e downgrade.** Nada: sem estado de assento, sem UI de
troca de plano, sem etapa "quem permanece", sem agendamento de downgrade, sem
reconciliação. O webhook continua gravando `plan` sem validar contra a
contagem de médicos.

**Bloco 1.4/1.5/1.6.** `syncSeatQuantity` continua engolindo erro; o piso do
`countMedicoSeats` continua bloqueando o primeiro médico de uma Solo com gestor
não-médico; o convite que gera custo continua sem consentimento; o teto
continua sendo um beco sem saída.

**Bloco 3 — `freeSecretaries`** continua decorativo.

**Bloco 5 — terreno do admin.** Não tocado.

**`/security-review`** não rodado nesta parte: o diff aqui é catálogo, tabela e
copy, sem superfície nova de autorização. Ele é obrigatório na parte 2, que é
onde a cobrança entra.

**Épico 22 (checklist de primeiros passos)** não foi iniciado. Ele depende dos
entitlements para não sugerir configurar o que o plano não dá.

### Uma coisa que só você pode fazer

O item 1.3.1 manda **configurar o Customer Portal no Dashboard do Stripe, em
test e em live**, desabilitando a troca de plano e mantendo cartão, faturas e
cancelamento. Isso é a sua conta de pagamento — eu não faço. Precisa estar
feito **antes** de a UI de troca de plano entrar, senão existem dois caminhos
de downgrade e só um deles reconcilia os assentos.
