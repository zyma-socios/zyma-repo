# Triagem do beta interno — feedback Dudu + JV

> Feedback escrito recebido em 28/07/2026, complementado pela reunião gravada de 27/07/2026 (Yan, Victor, Eduardo).
> Cada item foi confirmado (ou refutado) contra o código.
> Classificação segue a skill `corrigir-bugs`: **bug de código** · **lacuna de spec** · **expectativa desalinhada** · **pedido de feature**.
> Complementa `docs/CONTEXTO-BETA-DEPLOY.md` e `docs/ROTEIRO-TESTE-DUDU-JV.md`.
> A fila de execução virou SPEC em `docs/specs/SPEC-CORRECOES-BETA.md`. O painel admin, discutido na mesma reunião, tem doc próprio em `docs/DESIGN-ADMIN.md`.

---

## 0. O que você precisa saber antes de ler a tabela

Cinco descobertas mudam a leitura de metade dos relatos:

**A. Um único `return` explica três relatos.** `apps/web/lib/actions/onboarding.ts:63-64` aplica o teto de assentos do plano **antes de existir plano**. Sem assinatura ativa, `entitlementLimit` cai em `ZERO_ENTITLEMENTS` (`packages/contracts/src/entitlements.ts:199-205`), o limite vem `0`, e `0 + 1 > 0` derruba o fluxo. Isso: (1) gera o erro "comporta até 0 profissional(is)", (2) impede a linha 66-73 de promover o fundador para `ADMIN,MEDICO` — por isso ele nasce só "gestão" mesmo marcando que atende, e (3) a resposta `atende` é perdida para sempre, porque só seria gravada no AuditLog depois do ponto de falha.

**B. O testador não conseguiu testar o scribe porque o LLM está no adapter errado.** `apps/web/lib/scribe-services.ts:45-49` avalia `LLM_ADAPTER=anthropic` **antes** do kill-switch `ANTHROPIC_LLM_DISABLED=1`. O comentário no `.env.local:55` diz "placeholder assume" — não assume. Com chave sem crédito, o worker lança, o draft vai a `FALHOU`, e nenhuma consulta gravada chega à revisão. É daí que vem "anamnese só aparece no manual".

**C. Risco clínico não reportado, mas presente.** `PlaceholderLLMAdapter` (`packages/core/src/adapters/placeholder.ts:77-106`) devolve um prontuário **clinicamente plausível e falso** — PA 130x80, Losartana, alergia a Dipirona, prescrição de Paracetamol — sem prefixo de aviso nos campos (só uma frase em `observacoes`). O `StubLLMAdapter` prefixa `[STUB]` em tudo; o Placeholder não. E `buildASR()` (`scribe-services.ts:38-40`) **não tem guarda de produção**: sem `DEEPGRAM_API_KEY`, produção cai silenciosamente numa transcrição fictícia de cefaleia. Esse conteúdo pode ser aprovado em `ProntuarioEntry` imutável com hash e assinado.

**D. O relato "e-mail errático" refuta o diagnóstico anterior.** Env faltando dá 100% de falha, não intermitência. A causa compatível com "às vezes": `email.ts:50-58` faz `throw`, mas o throw morre dentro do `runInBackgroundOrAwait` do Better Auth, que tem `catch` sem handler configurado em `lib/auth.ts`. Qualquer 429/403/5xx do Resend some sem rastro e a tela mostra "Verifique seu e-mail" mesmo assim. Env com escopo Preview **também** explica, se o testador alternou entre URL de preview e produção — mas por deploy seria determinístico.

**E. A reunião de 27/07 confirmou dois itens e mudou a prioridade de um.** O botão morto do estado vazio (B12) ganhou segunda testemunha — Victor, olhando a tela compartilhada do Dudu: *"esse botão de fato não tá funcionando não"*. A ausência de remover paciente (B24) foi constatada pelos três ao vivo, com o Yan achando que existia. E a lentidão (B22) deixou de ser vaga: Dudu demonstrou a ficha do paciente travando e Victor apontou o **financeiro como a área mais lenta** — o que bate com as queries sem teto que a investigação já tinha achado. Subiu para P1.

---

## 1. Tabela de triagem

Severidade: **P0** trava o beta ou compromete dado clínico · **P1** degrada uso real · **P2** polimento · **BL** backlog de produto.

| # | Quem | Área | Relato | Classificação | Sev | Causa raiz confirmada | Status |
|---|---|---|---|---|---|---|---|
| B1 | JV | auth | E-mail de confirmação errático | bug de código + env | P0 | `email.ts:40` no-op sem key; `throw` de `email.ts:50-58` engolido pelo `catch` do background task do Better Auth (`lib/auth.ts` sem handler). Rate limit descartado — não há rate limit no caminho de verificação | ⏳ |
| B2 | JV | onboarding | "Criar clínica e entrar" → "comporta até 0 profissional(is)" | bug de código | P0 | `onboarding.ts:59-64` roda `assertDoctorWithinPlan` antes de existir assinatura → `ZERO_ENTITLEMENTS.max_doctors = 0`. Pior: a org **já foi criada** em `onboarding/page.tsx:101`, então retry gera clínica órfã duplicada | ⏳ |
| B3 | JV | onboarding | Marca "atendo pacientes" no briefing mas vira só gestão | bug de código | P0 | Mesmo `return` de B2. A checkbox É lida (`onboarding.ts:45`) e a promoção a `ADMIN,MEDICO` existe (`:66-73`) — é inalcançável. `atende` não é persistido em lugar nenhum antes do gate | ⏳ |
| B4 | JV | billing | Loop "Assinatura da clínica inativa", sem saída | bug de código | P0 | `app-context.ts:144` → `billing.ts:93` redireciona toda página de `(app)`. O ramo não-ADMIN de `cobranca/page.tsx:84-100` renderiza **só um Alert**, sem ação. Deslogar não resolve: `auth.ts:157-168` reescolhe a membership mais antiga sem olhar assinatura. Não existe troca de clínica na UI | ⏳ |
| B5 | JV | scribe | F5 durante gravação → "Gravando" e depois "Aguardando o celular" | bug de código | P0 | `captureMethod` é persistido no banco mas **nunca lido de volta**: `encontros/[sessionId]/page.tsx:105-113` não passa o campo (que já está carregado em `:36-38`) e o SSE (`stream/route.ts:69-74`) não o envia. Pós-F5, `method=null` → `session-client.tsx:173-182` cai no `WaitingCard`, **que não tem nenhum botão**. Sessão presa em `CAPTURANDO` para sempre e áudio perdido (`chunksRef` só em memória) | ⏳ |
| B6 | JV | scribe | Encerrar gravação → carregamento infinito | bug de código | P0 | `finish()` em `recorder.tsx:142-177` é async **sem try/catch**, chamada como `onClick={finish}`. `setState("enviando")` nunca reverte em throw. Reprodução determinística: upload falha → `:168-170` manda "tente encerrar novamente" → segundo `rec.stop()` num recorder `inactive` lança `InvalidStateError` dentro do executor da Promise → trava. A mensagem de erro instrui o caminho que trava | ⏳ |
| B7 | ambos | scribe | (não reportado — causa raiz de "não consegui testar") | bug de código | P0 | `scribe-services.ts:45-49`: `LLM_ADAPTER=anthropic` curto-circuita antes do kill-switch `ANTHROPIC_LLM_DISABLED=1`. Chave sem crédito → worker lança → `FALHOU`. Nenhuma consulta com IA chega à revisão | ⏳ |
| B8 | — | scribe | (não reportado — risco clínico) | bug de código | P0 | `PlaceholderLLMAdapter`/`PlaceholderASRAdapter` devolvem prontuário e transcrição falsos e plausíveis sem prefixo de aviso; `buildASR()` não tem guarda de produção. Conteúdo fictício pode ser aprovado e assinado em registro imutável | ⏳ |
| B9 | JV | dados | Fuso horário desalinhado | bug de código | P0 | Sistêmico. `packages/core/src/time/sao-paulo.ts` existe e é testado, mas **fora do fluxo de WhatsApp** (`worker/whatsapp/route.ts:4` e `lib/whatsapp-inbound.ts:4`, que usam `toZonedParts`) **nenhuma tela, PDF, dashboard ou action do `apps/web` o usa**. Vercel roda em UTC → "Bom dia" às 21h, "consultas de hoje" = janela 21h–20h59, e **carimbo de hora errado em PDF assinado** (`lib/pdf.ts:78,151,267,310`; `lib/actions/signature.ts:234,407`). Lista completa na seção 3 | ⏳ |
| B10 | JV | export | "Exportar registro" não funciona | env + bug de código | P0 | `buildStorage()` faz `throw` em produção sem AWS (`scribe-services.ts:104-106`); o throw é engolido pelo catch genérico de `clinical-export.ts:182-185` → "Não foi possível gerar a exportação agora". `.env.local:37-39` tem o bloco AWS comentado. Suspeito nº 2: a rota do paciente não declara `maxDuration` (export é síncrono, com PDFs + zip) | ⏳ |
| B11 | JV | equipe | Não dá pra alterar o próprio papel | bug de código | P1 | `team-client.tsx:299-318`: ramo `self` só tem "Editar meu perfil". O comentário nas linhas 309-310 está factualmente errado — `team.ts:300-306` só bloqueia quando o papel novo **perde** ADMIN. `ADMIN → ADMIN,MEDICO` passa, e `ROLE_OPTIONS` (`:85`) já tem a opção | ⏳ |
| B12 | JV | pacientes | Botão "Novo paciente" não responde no estado vazio | bug de código | P1 | `board.tsx:243-248` usa `<Link href="/pacientes?novo=1">` em vez de `onClick`. Como o usuário **já está** em `/pacientes`, a navegação é soft, o client component não remonta, e `useState(openNewPatient)` (`patients-page-client.tsx:32`) nunca é relido. Funciona vindo de outra rota (`page.tsx:189`) — só falha aqui. **Segunda testemunha na reunião:** Victor, vendo a tela do Dudu — *"esse botão de fato não tá funcionando não"* | ⏳ |
| B13 | JV | scribe | Gravação não indica captação do microfone | bug de código | P1 | O medidor existe (32 barras, canvas), mas o `AudioContext` de `recorder.tsx:49` nasce `suspended` pela política de autoplay e **nunca recebe `resume()`** — não há um único `AudioContext.resume()` no repo. `getByteFrequencyData` devolve zeros → barras travadas em 3px (`:90-91`). Canvas é `aria-hidden` (`:245`), sem fallback textual | ⏳ |
| B14 | JV | pacientes | Observação/descrição não aparece na visão geral | bug de código | P1 | `Appointment.notes` existe (`schema.prisma:247`), é capturado (`appointment-dialog.tsx:283-287`), salvo (`appointments.ts:58`) e **já vem carregado** na query (`pacientes/[id]/page.tsx:91`, `findMany` sem `select`) — só não é renderizado (`:261-301`). A spec pedia (`handoff-dashboard.md:70`: data, tipo, título/queixa) | ⏳ |
| B15 | JV | pacientes | "Encontros" vs "Visão geral" — diferença não fica clara | bug de código + nomenclatura | P1 | Na ficha do paciente as duas abas renderizam **o mesmo nó** `timeline` (`pacientes/[id]/page.tsx:400` e `:415`) — sobreposição 100%. Além disso "Encontros" nomeia duas entidades: aba da ficha = `Appointment`; sidebar `/encontros` = `ConsultationSession`. `handoff-dashboard.md:24` mandava não fundir | ⏳ |
| B16 | JV | agenda | Não dá pra digitar/filtrar paciente nem profissional | lacuna de spec | P1 | `appointment-dialog.tsx:151` e `:239` são `<Select>` do Radix (sem busca). Não existe Combobox/Command no design system — mas `popover.tsx` existe e `docs/design-system-app.md:82` **especificava** "Combobox (busca de paciente) via command/popover". Agravante: `agenda/page.tsx:31-35` carrega `take: 1000` pacientes no select (o `take` está na linha 34) | ⏳ |
| B17 | JV | pacientes | "Próximo retorno" deveria listar qualquer agendamento futuro | **refutado** — copy | P1 | Não existe filtro por `type: "RETORNO"` em nenhuma query. `pacientes/[id]/page.tsx:130-133` já pega qualquer agendamento futuro não cancelado. O **rótulo** é que engana, em 6 lugares (`:620`, `pacientes/page.tsx:114`, `page.tsx:297`, `notifications.ts:97`, `briefing.ts:49-50` e o filtro "Com retorno" em `board.tsx:75,531`) | ⏳ |
| B18 | JV | UI | Logo Zyma no onboarding não navega | bug de código | P2 | `auth-shell.tsx:47-50` renderiza `<ZymaLogo>` solto, sem `<Link>`. No app logado funciona (`app-shell.tsx:216-226`). Decisão de produto: no onboarding o usuário está logado sem clínica e `/` redireciona de volta — o destino natural é o site institucional | ⏳ |
| B19 | JV | scribe | "Manual" aparece depois, mesmo já constando antes | lacuna de spec (nomenclatura) | P2 | Dois conceitos com o mesmo rótulo gravados no mesmo campo: tela 1 = **tipo de encontro** (`new-encounter.tsx:138-190`), tela 2 = **método de captura** (`session-client.tsx:381-394`). E `review-client.tsx:470` rotula "entrada manual" qualquer encontro com `transcript === null` — inclusive um gravado que falhou | ⏳ |
| B20 | Dudu | copy | "gate da gravação" soa estranho | expectativa desalinhada (copy) | P2 | `consent-gate.tsx:61-62`. Trocar "gate" por linguagem natural. Pendente: validar se o modal lista todos os pacientes ou só o da consulta — **não investigado, precisa de print** | ⏳ |
| B21 | Dudu | copy | "A análise clínica da IA chega com o scribe" / texto do plano | expectativa desalinhada (copy) | P2 | `pacientes/[id]/page.tsx:394-395` e `ajustes/cobranca/page.tsx:452-454`. Ambos falam de estado interno do produto para o usuário final | ⏳ |
| B22 | JV + Dudu | perf | Lentidão em interações gerais | bug de código | **P1** | **Subiu de P2 para P1: a reunião localizou.** Dudu demonstrou ao vivo a ficha de um paciente demorando a abrir; Victor: *"do financeiro foi a que mais demorou pra mim"*; Dudu: *"é porque aqui tem mais dados"*. Yan confirmou que não reproduz local. Bate com os suspeitos do código: `pacientes/[id]/page.tsx:91` carrega o histórico inteiro sem teto, `agenda/page.tsx:34` faz `take: 1000`. Financeiro é o alvo nº 1 | ⏳ |
| B23 | JV | segurança | Não existe "admin principal" | lacuna de spec | BL/P1 | Confirmado: `schema.prisma:143-163` (`member`) não tem owner; `auth.ts:206-208` usa `creatorRole: "ADMIN"`. **Buraco real:** `team.ts:345-373` só impede auto-remoção — um ADMIN convidado pode remover o fundador/pagante, cancelar a assinatura e exportar o acervo | ⏳ |
| B24 | JV | pacientes | Adicionar opção de remover paciente | lacuna de spec | BL | `patient:delete` existe na matriz (`permissions.ts:27,62`) mas o único call site é um teste. Não há action, UI, nem `deletedAt`/`archivedAt` no schema. **Hard delete é proibido** — retenção de 20 anos (CFM 1.821/2007), já premissa do sistema (`export-package.ts:355-356`). O padrão arquivar existe em financeiro e estoque | ⏳ |
| B25 | JV | notificações | Nada dispara quando chega o horário da consulta | pedido de feature | BL | Confirmado que não existe. Hoje: 3 tipos in-app (`consultas_hoje`, `retorno_proximo`, `whatsapp_escalado`), gerados **lazy 1×/dia no primeiro render** (`(app)/layout.tsx:28`). Sem cron, sem `vercel.json`, sem push, sem e-mail. WhatsApp existe com lead 24h/2h (`reminder.ts:16`) mas está desligado e nunca dispara no horário (`:95`) | ⏳ |
| B26 | JV | prontuário | Permitir editar campos personalizados | expectativa desalinhada + lacuna | BL | Três leituras: (a) "Personalizado" no roteiro é **tipo de encontro**, com 2 campos fixos por decisão explícita (`packages/contracts/src/encounter.ts:9-26`); (b) modelos de anamnese **são** editáveis, mas cada pergunta aponta para um dos 13 campos canônicos; (c) `ProntuarioTemplate` existe no banco (`schema.prisma:359-365`) e **não tem UI** — só é semeado. Ficha do paciente não tem custom field nenhum | ⏳ |
| B27 | JV | scribe | Adicionar modo ditador | pedido de feature | BL | O motor está 100% pronto e testado: `SCRIBE_DICTATION_PROMPT` (`prompt.ts:27`), `scribeSystemPromptFromMode` (`:49-50`), adapters já repassam `request.mode`. Falta: `mode` no `ScribeJobSchema` (`prontuario.ts:120-125`), `processDraft(draftId, { mode })` no worker (`worker/scribe/route.ts:110`), valor no enum `CaptureMethod` e um 4º card no chooser | ⏳ |
| B28 | JV | pacientes | Existe limite de registros na Visão Geral? | **refutado** | — | Não há `take` nem `slice` na timeline (`pacientes/[id]/page.tsx:91`, `:261`). Os números vizinhos são: 3 (documentos recentes, `:327`), 50 (procedimentos, `:173`), 5 (rascunhos no Início), 20 (`/encontros`), 15 (sino). Se ele viu um corte, pedir print. O problema real é o oposto: query sem teto | ⏳ |
| B29 | Dudu | encontros | Clico em "Novo encontro" e vou parar na agenda | bug de código | P0 | `encontros/novo/page.tsx:29` faz `redirect("/agenda")` quando o papel não tem `prontuario:create` (só MEDICO tem — `permissions.ts:65,87`). A regra está certa; o bug é que **5 dos 12 links para `/encontros/novo` não escondem o botão**: `app/(app)/page.tsx:182-187` (botão principal do Início, sem condição nenhuma), `agenda-today.tsx:78-83` e `:187-192`, `pacientes/[id]/page.tsx:250-257` e `:583-588`. Os outros 7 fazem certo (`encontros/page.tsx:153,201`, `pacientes/[id]:449`, `day-detail.tsx:47,88` e `event-block.tsx:161` via `canStart`, `first-steps.ts:216` via `podeAtender`). E o redirect é **100% silencioso** — 307 sem toast, sem query param, sem explicação | ⏳ |
| B30 | Dudu | auth | Preciso logar de novo toda hora | **refutado em parte** | P1 | O número dito na call (3 dias) não existe no repo. **Nem web nem admin definem `session.expiresIn`/`updateAge`** (o admin tem `session: { modelName: "AdminSession" }` em `admin-auth.ts:44`, e o web tem `databaseHooks.session` em `auth.ts:144-174` — nenhum dos dois toca a duração). Herdam o default do Better Auth 1.6.20: `expiresIn` **7 dias**, `updateAge` 24h. O achado real: a renovação deslizante é **neutralizada** — `nextCookies()` (`auth.ts:248`) desliga o refresh em render RSC, e o app só resolve sessão em RSC (`tenant.ts:7-9`). Quem só navega tem 7 dias **fixos** a partir do login; só server action renova | ⏳ |
| B31 | Dudu | estoque | Caixa de luva com 10 luvas confunde custo unitário | expectativa desalinhada (copy) | P2 | A regra "a unidade é a caixa" está escrita no código **antes** da reunião: `packages/contracts/src/estoque.ts:17-21`. Não existe `packSize`/fator de conversão em lugar nenhum, e o cálculo é `quantity × unitCostCents` (`stock.ts:64-66`) — consistente. A confusão vem de **um rótulo fixo**: `estoque-client.tsx:554-556` diz "Custo por unidade" mesmo com o seletor em "Caixa". A listagem já acerta (`:383-389` → "R$ 30,00 por caixa") | ⏳ |
| B32 | Dudu | site | Cadastro do site deve pedir só nome e WhatsApp (evento) | pedido de feature | P1 | Não existe formulário de lista de espera — só o de contato (`apps/site/components/contact-form.tsx`), com nome, e-mail, telefone opcional e **mensagem obrigatória de no mínimo 20 caracteres** (`contact.ts:38`). Nada é persistido: vai por e-mail via Resend (`api/contato/route.ts:74-85`). **Landmine:** rate limit de **3 envios por IP a cada 10 min** (`contact.ts:51`) — num evento com WiFi ou hotspot compartilhado, a 4ª pessoa em diante é bloqueada | ⏳ |

---

## 2. Fila de execução

Ordenada por **desbloqueio × custo**, não só por severidade.

### Onda 0 — env, sem código (faça hoje, ~20 min)

| Ação | Resolve |
|---|---|
| `RESEND_API_KEY` marcado **Production** na Vercel + redeploy | B1 (metade) |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `S3_BUCKET_AUDIO` na Vercel | B10, e destrava gravação/documentos |
| `QSTASH_TOKEN` + signing keys na Vercel | export da clínica (job fica "PENDENTE" para sempre sem isso) |
| `LLM_ADAPTER=gemini` e remover `ANTHROPIC_LLM_DISABLED` | B7 (workaround imediato; o bug de precedência continua) |
| **Rotacionar** a chave AWS de produção que está comentada em `apps/web/.env.local:37-39` | segurança |

Antes de mexer em código no B10: procure `[export:patient] falhou:` nos logs da Vercel. A exceção real está lá e fecha o diagnóstico em 30 segundos.

### Onda 1 — destrava o beta (P0, mais o B11 que anda junto)

1. **B2 + B3** — um arquivo, resolve dois relatos e o papel do JV
2. **B29 + B11** (B11 é P1, mas resolve no mesmo arquivo-mental) — esconder "Novo encontro" nos 5 pontos sem gate, redirect que explica, e liberar a troca do próprio papel. B2+B3 conserta contas **novas**; estas duas destravam as contas **já criadas** do Dudu e do JV. Sem isso eles continuam sem conseguir testar o clínico
3. **B7 + B8** — precedência do adapter e guarda de produção
4. **B5** — `captureMethod` do banco até o cliente + saída do `WaitingCard`
5. **B6** — `try/catch/finally` no `finish()`
6. **B4** — saída do loop de assinatura
7. **B9** — fuso horário (maior esforço; comece por `pdf.ts` + `signature.ts`)

### Onda 2 — P1

8. **B12** (empty state) · **B13** (medidor de mic) · **B14** (notes na timeline) · **B17** (copy do retorno) — pequenos e independentes
9. **B22** — performance: financeiro primeiro, depois ficha do paciente. Medir antes com o React Profiler ou log de duração de query, não chutar
10. **B30** — configurar `session.expiresIn` explicitamente (o default de 7 dias está implícito hoje) e decidir se vale ligar a renovação deslizante
11. **B32** — captação do evento. Se for usar num estande, o rate limit tem que sair junto — senão o formulário reduzido não resolve nada
12. **B15** (abas duplicadas) · **B16** (combobox) — precisam de decisão sua antes

### Onda 3 — P2 e backlog

B18, B19, B20, B21, B31 viram uma leva única de copy/UI. B23–B27 são decisão de produto — não corrija em silêncio.

---

## 3. Prompts prontos para o Claude Code

> Cada prompt é autocontido. Cole um por vez, na ordem. Todos pedem teste de regressão e aprovação antes de aplicar, seguindo a skill `corrigir-bugs`. Registre em `docs/BUGS.md` com o ID desta tabela.

### Prompt B2 + B3 — teto de assentos derruba a criação da clínica

```
Use a skill corrigir-bugs. Bugs B2 e B3 do docs/TRIAGEM-BETA.md — mesma causa raiz.

SINTOMA: ao clicar "Criar clínica e entrar" no onboarding, aparece "O plano atual
comporta até 0 profissional(is) de saúde. Faça upgrade em Ajustes, Cobrança."
O usuário fica travado; F5 destrava temporariamente mas a clínica já foi criada.
Efeito colateral: quem marcou "eu também atendo pacientes" nasce só como ADMIN,
sem MEDICO, e não há como corrigir depois pela UI.

CAUSA RAIZ (confirmada): apps/web/lib/actions/onboarding.ts:59-64 chama
assertDoctorWithinPlan() antes de existir qualquer assinatura. Sem assinatura ativa,
apps/web/lib/entitlements.ts:93-94 devolve zeroResolution(), e
packages/contracts/src/entitlements.ts:199-205 define ZERO_ENTITLEMENTS.max_doctors = 0.
Em apps/web/lib/actions/team.ts:93 a conta vira 0 + 1 > 0 → erro. O return na linha 64
torna inalcançável a promoção para ["ADMIN","MEDICO"] das linhas 66-73.

Agravante: apps/web/app/(onboarding)/onboarding/page.tsx:101 já criou a organização
antes da chamada. Em erro, page.tsx:123-126 só faz form.setError e return — clicar de
novo cria OUTRA clínica órfã.

O QUE FAZER:
1. O criador da clínica é o assento 1 e ainda não tem plano — o teto não deve valer
   para ele. Implemente um caminho de bootstrap em completeOnboardingProfile que pule
   assertDoctorWithinPlan quando a organização ainda não tem Subscription (ou tem
   Subscription em INCOMPLETE). Não remova o gate: ele continua valendo para promoção
   e convite via team.ts — esse é o cenário do Épico 14, 5.4 citado no comentário.
2. Torne completeOnboardingProfile idempotente: se o usuário já tem membership na org,
   não crie outra organização no retry. Verifique também o call site em page.tsx:101.
3. Persista a resposta `atende` ANTES de qualquer gate (organization.metadata), para
   que ela não se perca se algum caminho futuro falhar.

REGRESSÃO OBRIGATÓRIA:
- criar clínica com atende=true e sem Subscription → membership fica ["ADMIN","MEDICO"]
- criar clínica com atende=false → membership fica ["ADMIN"]
- chamar duas vezes seguidas → uma única organização
- promover um segundo MEDICO em org com plano SOLO (max_doctors=1) → AINDA bloqueia

Mostre o diff e espere aprovação antes de aplicar.
```

### Prompt B29 + B11 — "Novo encontro" cai na agenda, e ninguém consegue virar profissional

```
Use a skill corrigir-bugs. Bugs B29 e B11 do docs/TRIAGEM-BETA.md — mesma raiz de UX.

SINTOMA (relatado ao vivo na reunião de 27/07): "Clico em Novo encontro, ele tenta abrir a
aba de encontro, aí ele vai pra agenda." Sem mensagem, sem explicação.

CAUSA RAIZ (confirmada): apps/web/app/(app)/encontros/novo/page.tsx:29
  if (!can(ctx.memberRole, "prontuario", "create")) redirect("/agenda");
É o único redirect do arquivo. A REGRA ESTÁ CERTA — packages/contracts/src/permissions.ts:65
dá ao ADMIN só prontuario:["read_metadata"], e :87 dá ao MEDICO o "create". Existem 12 links
para /encontros/novo em apps/web: SETE respeitam a permissão e CINCO não.

FAZEM CERTO (use como referência):
- apps/web/app/(app)/encontros/page.tsx:123 define canRecord e usa em :153 e :201
- apps/web/app/(app)/agenda/page.tsx:92 define canStart, consumido por
  components/agenda/day-detail.tsx:47 e :88 e components/agenda/event-block.tsx:161
- apps/web/app/(app)/pacientes/[id]/page.tsx:449 usa canSeeProntuario
- apps/web/lib/first-steps.ts:216 usa podeAtender (definido em :77)

ESQUECERAM O GATE (corrigir):
- apps/web/app/(app)/page.tsx:182-187 — botão principal do Início, SEM condição nenhuma.
  É por aqui que o testador passou.
- apps/web/components/dashboard/agenda-today.tsx:78-83 — empty state "Nada agendado"
- apps/web/components/dashboard/agenda-today.tsx:187-192 — botão "Iniciar" por consulta
- apps/web/app/(app)/pacientes/[id]/page.tsx:250-257 e :583-588
  (note a inconsistência interna: :449 do MESMO arquivo já usa canSeeProntuario)

O QUE FAZER:
1. Propagar canRecord = can(ctx.memberRole,"prontuario","create") para os 5 pontos acima e
   envolver o botão, igual encontros/page.tsx:153.
2. O redirect tem que falar. Trocar redirect("/agenda") por uma tela ou por
   redirect("/agenda?motivo=sem-papel-clinico") com um Alert explicando: "Registrar encontro
   é do profissional de saúde. Sua conta está como Gestão." — e um link para Ajustes > Equipe.
3. B11: liberar "Trocar papel" na própria linha em
   apps/web/components/ajustes/team-client.tsx:299-318. O comentário de :309-310 afirma que o
   servidor bloqueia trocar o próprio papel — é FALSO. apps/web/lib/actions/team.ts:300-306 só
   bloqueia quando o papel novo PERDE ADMIN. ADMIN → ADMIN,MEDICO passa. ROLE_OPTIONS (:85) já
   tem a opção e o ChangeRoleDialog (:523-597) funciona sem alteração. Deixar as opções que
   removem ADMIN em `disabled` com tooltip. Corrigir o comentário.

CONTEXTO IMPORTANTE: hoje a ÚNICA forma de um fundador virar profissional de saúde é convidar
outra pessoa — /ajustes/perfil nem deixa editar o CRM (perfil/page.tsx:43 passa canEditCrm
gateado por signature:create, que é MEDICO-only) e o onboarding é inacessível depois que a
clínica existe ((onboarding)/layout.tsx:16). Isso trava os dois testadores hoje.

REGRESSÃO OBRIGATÓRIA:
- ADMIN puro não vê "Novo encontro" em NENHUM dos 12 pontos de entrada
- ADMIN,MEDICO vê nos 12
- teste de lint/grep: todo link para "/encontros/novo" em apps/web está dentro de uma condição
  de permissão. Este é o único critério que cobre a superfície inteira — testar só os 5
  corrigidos deixa metade sem rede.
- acessar /encontros/novo direto como ADMIN mostra explicação, não redirect mudo
- ADMIN consegue se promover a ADMIN,MEDICO pela UI e passa a ver os botões

Mostre o diff e espere aprovação antes de aplicar.
```

### Prompt B7 + B8 — adapter de LLM e conteúdo clínico falso

```
Use a skill corrigir-bugs. Bugs B7 e B8 do docs/TRIAGEM-BETA.md.

B7 — SINTOMA: nenhuma consulta gravada chega à revisão; o draft vai para FALHOU.
CAUSA RAIZ: apps/web/lib/scribe-services.ts:45-49 avalia
  if (adapter === "anthropic" || adapter === "claude") return new AnthropicLLMAdapter();
ANTES do fallback que respeita scribeProviders.llm — e scribeProviders.llm (linha 33)
é quem lê ANTHROPIC_LLM_DISABLED. Com LLM_ADAPTER=anthropic e chave sem crédito, o
kill-switch é ignorado, o worker lança e apps/web/app/api/worker/scribe/route.ts:124-146
marca FALHOU. O comentário em .env.local:55 ("placeholder assume") está errado.

B8 — RISCO CLÍNICO: packages/core/src/adapters/placeholder.ts:50-71 e :77-106 devolvem
transcrição e prontuário FALSOS e clinicamente plausíveis (PA 130x80, Losartana, alergia
a Dipirona, prescrição de Paracetamol) sem prefixo de aviso nos campos — só uma frase em
`observacoes`. Compare com stub-llm.ts:12-28, que prefixa [STUB] em todo campo. Pior:
buildASR() (scribe-services.ts:38-40) NÃO tem guarda de produção, ao contrário de
buildStorage() (:104-106) e buildQueue() (:123-125) — sem DEEPGRAM_API_KEY, produção cai
silenciosamente na transcrição fictícia. Esse conteúdo pode ser aprovado em ProntuarioEntry
imutável com hash (apps/web/lib/actions/scribe.ts:769-817) e assinado.

O QUE FAZER:
1. Reordenar buildLLM(): o kill-switch e a checagem de disponibilidade vêm ANTES do
   despacho por LLM_ADAPTER. Nunca devolver um adapter cuja credencial está desligada.
2. Adicionar guarda isProd em buildASR() espelhando buildStorage(): em produção, faltar
   provedor deve LANÇAR, nunca cair em placeholder.
3. Prefixar todos os campos de PlaceholderLLMAdapter e PlaceholderASRAdapter com
   [DEMONSTRAÇÃO], igual ao stub.
4. Marcar o draft gerado em modo demo (flag) e BLOQUEAR approveSession para esses drafts.
   Conteúdo fictício não pode virar registro imutável assinado.

REGRESSÃO OBRIGATÓRIA:
- LLM_ADAPTER=anthropic + ANTHROPIC_LLM_DISABLED=1 → devolve Placeholder, não Anthropic
- NODE_ENV=production sem DEEPGRAM_API_KEY → buildASR lança
- draft gerado por placeholder → approveSession recusa
- todo campo do placeholder contém o prefixo

Mostre o diff e espere aprovação antes de aplicar.
```

### Prompt B5 — sessão presa em "Aguardando o celular" após F5

```
Use a skill corrigir-bugs. Bug B5 do docs/TRIAGEM-BETA.md.

SINTOMA: ao dar F5 durante uma gravação iniciada no computador, a tela mostra "Gravando"
na lista e, ao entrar, "Aguardando o celular…" — mesmo sem nunca ter usado celular. Não há
como sair: a sessão fica em CAPTURANDO para sempre.

CAUSA RAIZ (confirmada): o método de captura é persistido no banco (ConsultationSession
.captureMethod, gravado em apps/web/lib/actions/scribe.ts:244) mas NUNCA é lido de volta.
Ele só existe em useState no cliente:
  apps/web/components/scribe/session-client.tsx:68-70
  const [method, setMethod] = useState<CaptureMethod|null>(isPairedDevice ? "CELULAR" : null);

A página servidora já carrega a sessão (apps/web/app/(app)/encontros/[sessionId]/page.tsx:36-38)
mas não passa captureMethod nas props (:105-113). O SSE também não envia
(apps/web/app/api/consulta/[id]/stream/route.ts:69-74 → { state, paired, draftState, error }).

Pós-F5 no desktop: isPairedDevice=false, method=null → a condição de session-client.tsx:167
  if (thisDeviceRecords && (isPairedDevice || method === "COMPUTADOR"))
é false → cai no WaitingCard de :173-182, que NÃO TEM NENHUM BOTÃO.

Segunda instância do mesmo bug, sem F5: no celular, "Gravar neste aparelho"
(session-client.tsx:300-315) chama chooseCapture mas nunca chama setMethod — o próprio
celular mostra "Aguardando o celular…".

O QUE FAZER:
1. Passar captureMethod={session.captureMethod} de page.tsx para SessionClient e usar como
   valor inicial de `method`.
2. Incluir captureMethod no payload do SSE, para o desktop reagir ao pareamento sem reload.
3. Reescrever a condição para depender do método PERSISTIDO:
   const thisDeviceRecords = captureMethod === "COMPUTADOR" || (captureMethod === "CELULAR" && isPairedDevice)
   (note que a `thisDeviceRecords` atual é lógica morta: A && (B||C) onde A = B||C||D).
4. Chamar setMethod("CELULAR") no handler mobile de :300-315.
5. Dar saída ao WaitingCard: botão "Voltar a escolher o método" (server action que volta
   CAPTURANDO → CONSENTIDA) e "Descartar consulta".

NOTA SEPARADA (não corrija junto, só registre): os chunks de áudio vivem só em memória
(recorder.tsx:31, chunksRef) — F5 durante a gravação perde o áudio. Persistir chunks é
tarefa própria.

REGRESSÃO OBRIGATÓRIA:
- sessão CAPTURANDO com captureMethod=COMPUTADOR + reload → renderiza Recorder, não WaitingCard
- sessão CAPTURANDO com captureMethod=CELULAR no desktop não pareado → WaitingCard COM saída
- "Voltar a escolher o método" leva a sessão de CAPTURANDO para CONSENTIDA

Mostre o diff e espere aprovação antes de aplicar.
```

### Prompt B6 — "Enviando" infinito ao encerrar a gravação

```
Use a skill corrigir-bugs. Bug B6 do docs/TRIAGEM-BETA.md.

SINTOMA: ao clicar "Encerrar", o botão fica em "Enviando" para sempre.

CAUSA RAIZ (confirmada): apps/web/components/scribe/recorder.tsx — finish() é async SEM
try/catch, chamada como onClick={finish} (:270 e :288), promise flutuante. setState("enviando")
(:142) só é revertido nos caminhos de erro tratados; qualquer throw deixa o botão
loading disabled (:294-298) permanentemente. Cinco pontos de falha:
- :144-147 new Promise<Blob>((resolve) => { rec.onstop = ...; rec.stop(); }) — sem reject,
  sem timeout, e rec.stop() pode lançar
- :156 await getAudioUploadUrl(...) — sem catch (buildStorage lança em prod sem S3)
- :162-166 await fetch(presign.data.url, { method: "PUT" }) — rede/CORS rejeita com TypeError
- :172-177 await finalizeRecording(...) — idem

REPRODUÇÃO DETERMINÍSTICA: upload falha → :168-170 mostra "Falha ao enviar o áudio. Tente
encerrar novamente." e faz setState("pausado"). Mas o MediaRecorder já parou (:146) e as
tracks do mic já foram encerradas (:148). O segundo clique chama rec.stop() num recorder
`inactive` → InvalidStateError dentro do executor da Promise → rejeição não tratada → trava.
A mensagem de erro instrui exatamente o caminho que trava a UI.

O QUE FAZER:
1. Envolver todo o corpo de finish() em try/catch/finally, com setState de recuperação no
   finally e mensagem de erro real ao usuário.
2. Trocar a Promise do onstop por new Promise((resolve, reject) => {...}) com rec.onerror = reject
   e um setTimeout de fallback (5s) resolvendo com o que houver em chunksRef.
3. Guardar rec.state !== "inactive" antes de stop().
4. NÃO parar as tracks do mic antes do upload ter sucesso — ou re-adquirir no retry.
5. AbortSignal.timeout() no fetch do PUT.
6. Reescrever a mensagem de :168-170 para não instruir o caminho quebrado.

REGRESSÃO OBRIGATÓRIA:
- getAudioUploadUrl rejeita → estado volta a "pausado" e o botão fica clicável
- fetch do PUT rejeita → idem, e um segundo clique não lança InvalidStateError
- onstop nunca dispara → o timeout resolve e o fluxo segue

Mostre o diff e espere aprovação antes de aplicar.
```

### Prompt B4 — loop sem saída da assinatura inativa

```
Use a skill corrigir-bugs. Bug B4 do docs/TRIAGEM-BETA.md.

SINTOMA: uma das contas mostra "Assinatura da clínica inativa. O acesso ao app está suspenso
até a assinatura ser regularizada. Fale com quem administra a clínica X." Qualquer navegação
volta para essa mensagem.

CAUSA RAIZ (confirmada): apps/web/lib/app-context.ts:144 → apps/web/lib/billing.ts:93 faz
redirect("/ajustes/cobranca") em toda página do grupo (app). O ramo não-ADMIN de
apps/web/app/(app)/ajustes/cobranca/page.tsx:84-100 renderiza SÓ um <Alert> — sem link, sem
botão, sem contato da gestão. O comentário na linha 88 removeu a trilha de propósito.

Correções ao diagnóstico anterior: logout EXISTE (app-shell.tsx:441-476, :694-703, :764-773)
e "Meu perfil" também é alcançável (perfil/page.tsx:19 usa skipBillingGate). O que NÃO existe
é troca de clínica — e deslogar não adianta, porque apps/web/lib/auth.ts:157-168 escolhe a
membership ativa MAIS ANTIGA sem olhar status de assinatura, caindo na mesma clínica bloqueada.

Por que a assinatura fica inativa em test mode: clínica nova não tem linha Subscription
(isSubscriptionActive(undefined) === false, packages/contracts/src/billing.ts:35-37), e o
ÚNICO promotor de INCOMPLETE → TRIALING/ACTIVE é o webhook
(apps/web/app/api/webhooks/stripe/route.ts:95-131). O retorno de sucesso do checkout não
sincroniza. Se o webhook falha (503 sem STRIPE_WEBHOOK_SECRET em :25-27, ou 400 de assinatura
inválida em :38-46), a clínica fica presa para sempre e em silêncio.

O QUE FAZER:
1. No ramo não-ADMIN de cobranca/page.tsx, renderizar ações reais: "Sair", "Meu perfil",
   nome e e-mail do(s) ADMIN da clínica, e — se o usuário tiver outra membership — um
   seletor de clínica.
2. Adicionar troca de clínica global no AppShell (hoje o único setActiveOrganization fora
   do onboarding está em app/acesso-suspenso/page.tsx:51).
3. Em auth.ts:157-168, preferir membership com assinatura ativa ao escolher a org da sessão.
4. Alertar via Sentry quando um tenant fica mais de N minutos em INCOMPLETE com
   stripeCustomerId preenchido — hoje esse estado é silencioso.

REGRESSÃO OBRIGATÓRIA:
- membro não-ADMIN em clínica bloqueada vê pelo menos 2 ações de saída
- usuário com 2 memberships (uma ativa, uma bloqueada) entra na ativa
- ADMIN em clínica bloqueada continua vendo a tela de checkout normalmente

Mostre o diff e espere aprovação antes de aplicar.
```

### Prompt B9 — fuso horário (o maior; considere quebrar em duas passadas)

```
Use a skill corrigir-bugs. Bug B9 do docs/TRIAGEM-BETA.md. Este é sistêmico —
NÃO tente resolver tudo num commit só. Faça a Passada 1 e pare para aprovação.

CAUSA RAIZ (confirmada): packages/core/src/time/sao-paulo.ts existe, está testado e define
CLINIC_TIMEZONE = "America/Sao_Paulo" (linha 19). Ele é usado por
packages/core/src/whatsapp/conversation.ts, packages/core/src/agenda/availability.ts e — no
apps/web — apenas por app/api/worker/whatsapp/route.ts:4 e lib/whatsapp-inbound.ts:4, que
importam toZonedParts. NENHUMA tela, PDF, dashboard ou action usa o helper. A Vercel roda em UTC (não há vercel.json
nem TZ em env; packages/core/src/time/sao-paulo.test.ts:15 documenta isso), então todo
date-fns / toLocale* / getHours() executado no servidor sai 3h deslocado, enquanto o cliente
sai certo — servidor e cliente discordando.

PASSADA 1 — o que tem consequência legal e o que o testador vê primeiro:
- apps/web/lib/pdf.ts:78 (Emitido em … às …), :151 (data do recibo), :267 (Aprovado em …)
  e :310 (Aprovado por {autor} em {data}) — carimbo de hora em documento médico
- apps/web/lib/actions/signature.ts:234 e :407 — new Date().toLocaleString("pt-BR") sem timeZone
- apps/web/app/(app)/page.tsx:136 — greetingFor(now.getHours()) → "Bom dia" às 21h de Brasília
- apps/web/app/(app)/page.tsx:73 — startsAt entre startOfDay(now) e endOfDay(now) → "consultas
  de hoje" = janela UTC = 21:00 de ontem até 20:59 de hoje
- apps/web/app/(app)/page.tsx:57 e :116

COMO CORRIGIR:
1. Exportar o helper de packages/core/src/time/sao-paulo.ts para o apps/web e criar
   apps/web/lib/date-format.ts com formatClinicDate / formatClinicDateTime / formatClinicTime,
   todos passando timeZone: CLINIC_TIMEZONE.
2. Trocar startOfDay/endOfDay/startOfWeek(now) em código de SERVIDOR pelo zonedDayRange()
   equivalente (sao-paulo.ts:146).
3. Adicionar regra de ESLint no-restricted-syntax proibindo toLocaleDateString/toLocaleTimeString/
   toLocaleString sem opção timeZone, e o `format` cru do date-fns em arquivos de servidor.
   Sem essa regra a correção volta a apodrecer.

PASSADA 2 (depois de aprovada a 1) — a lista completa está em docs/TRIAGEM-BETA.md seção 4.

REGRESSÃO OBRIGATÓRIA (rode a suíte com TZ=UTC, que é o ambiente real da Vercel):
- consulta às 21:30 de Brasília aparece em "consultas de hoje" do dia correto
- greetingFor às 22h de Brasília devolve "Boa noite"
- PDF emitido às 23h de Brasília carimba a data de Brasília, não a do dia seguinte
- filtro de documentos de/até cobre o dia civil brasileiro inteiro

Mostre o diff e espere aprovação antes de aplicar.
```

### Prompt B10 — exportar registro

```
Use a skill corrigir-bugs. Bug B10 do docs/TRIAGEM-BETA.md.

ANTES DE MEXER EM CÓDIGO: procure "[export:patient] falhou:" nos logs da Vercel. A exceção
real está lá (clinical-export.ts:182-185 loga antes de engolir) e confirma o diagnóstico.

SINTOMA: "Exportar registro" na ficha do paciente não funciona, sem explicação.

CAUSA RAIZ (provável, alta confiança): apps/web/lib/actions/clinical-export.ts:116
(exportPatientRecord) chama buildStorage(), que faz throw em produção sem AWS
(apps/web/lib/scribe-services.ts:104-106). O throw acontece DENTRO do try aberto em :127
(buildStorage() é a linha :128) e é engolido pelo catch genérico de :182-185, que devolve "Não foi possível gerar a exportação
agora." — mensagem que não distingue erro de configuração de erro de dado.
apps/web/.env.local:37-39 tem o bloco AWS de produção comentado, e docs/ENVS-POR-APP.md:43
já avisava que isso é pré-requisito, não opcional.

SUSPEITO Nº 2 (real): a exportação por paciente é SÍNCRONA — lê N PDFs do S3
(lib/export-package.ts:138), renderiza com pdf-lib e faz zipSync — e a rota
/pacientes/[id] não declara maxDuration, ao contrário dos workers (worker/export/route.ts:10
usa 300). Com S3 configurado e paciente com muitos documentos, estoura o limite padrão.

DESCARTADOS: runtime edge (não existe no repo); permissão (o botão só renderiza com
canSeeProntuario, e o erro seria explícito). ATENÇÃO ao rate limit: apps/web/lib/rate-limit.ts:6
é um Map em memória — em serverless o contador é por instância, então os tetos de 5/h e 1/dia
(packages/contracts/src/clinical-export.ts:170-171) são inconsistentes entre invocações.

O QUE FAZER:
1. Cadastrar as credenciais AWS na Vercel (fora do código) — rotacione a chave antes,
   ela está comentada em texto claro no .env.local.
2. Não engolir erro de configuração: mover buildStorage() para fora do try, ou criar um
   StorageConfigError distinguido no catch, com mensagem acionável.
3. Adicionar export const maxDuration = 300 na rota que hospeda a action, OU mover a
   exportação por paciente para a mesma fila QStash da exportação da clínica.
4. Trocar rate-limit.ts por Upstash Redis (o comentário nas linhas 2-4 já prevê isso;
   UPSTASH_REDIS_REST_* já está no .env.example).

REGRESSÃO OBRIGATÓRIA:
- sem AWS configurado, a action devolve mensagem de configuração, não a genérica
- com S3 fake configurado, exportação de paciente com 1 documento gera ZIP válido
- paciente com 30 documentos não estoura timeout

Mostre o diff e espere aprovação antes de aplicar.
```

### Prompt Onda 2 — leva única dos P1 pequenos (B11, B12, B13, B14, B17)

```
Use a skill corrigir-bugs. Cinco bugs pequenos e independentes do docs/TRIAGEM-BETA.md.
Um commit por bug, todos com teste de regressão. Mostre os diffs e espere aprovação.

── B11 — não dá pra trocar o próprio papel ──
apps/web/components/ajustes/team-client.tsx:299-318: o ramo `self` só oferece "Editar meu
perfil". O comentário das linhas 309-310 diz que o servidor bloqueia trocar o próprio papel —
é FALSO. apps/web/lib/actions/team.ts:300-306 só bloqueia quando o papel novo PERDE ADMIN:
  if (member.userId === ctx.userId && !nextRoles.includes("ADMIN")) return { ok:false, ... }
ADMIN → ADMIN,MEDICO passa. ROLE_OPTIONS (team-client.tsx:85) já inclui "ADMIN,MEDICO" e o
ChangeRoleDialog (:523-597) funciona sem alteração.
FAZER: incluir "Trocar papel" também no ramo `self`, com as opções que removem ADMIN em
`disabled` + tooltip explicando. Corrigir o comentário de :309-310 para a regra real.
REGRESSÃO: próprio ADMIN consegue virar ADMIN,MEDICO; não consegue virar só MEDICO;
último ADMIN da clínica continua bloqueado (removesLastAdmin, permissions.ts:123-131).

── B12 — botão "Novo paciente" morto no estado vazio ──
apps/web/components/dashboard/patients/board.tsx:243-248 usa <Link href="/pacientes?novo=1">.
Como o usuário JÁ está em /pacientes, a navegação é soft, o client component não remonta, e
apps/web/components/dashboard/patients/patients-page-client.tsx:32
  const [newOpen, setNewOpen] = useState(openNewPatient);
nunca é relido. Funciona vindo de outra rota (app/(app)/page.tsx:189) — só falha aqui.
FAZER: a plumbing já existe no arquivo (onRequestCreateStage/onRequestRename/onRequestDelete,
patients-page-client.tsx:93-95). Adicionar onRequestNewPatient e trocar o <Link> por
<Button onClick={...}>. Manter o suporte a ?novo=1 para os links externos.
REGRESSÃO: clicar no botão do empty state abre o dialog; /pacientes?novo=1 vindo do Início
continua abrindo.

── B13 — gravação não mostra captação do microfone ──
O medidor existe (32 barras em canvas), mas apps/web/components/scribe/recorder.tsx:49 cria
`new AudioContext()` fora de gesto do usuário e NUNCA chama resume() — não existe um único
AudioContext.resume() no repo. Pela política de autoplay ele nasce suspended (sempre no iOS
Safari, frequente no Chrome após F5/URL direta/QR), getByteFrequencyData devolve zeros e as
barras ficam travadas no piso de 3px (:90-91). O canvas é aria-hidden (:245), sem fallback.
FAZER: guardar o AudioContext num ref; await ctx.resume() dentro do onClick de "Começar a
gravar" E logo após o getUserMedia; adicionar nível textual com role="status" ("Captando
áudio") via RMS de getByteTimeDomainData; fechar o ctx no cleanup (:61-66 hoje vaza).
Bônus barato: avisar "não estamos ouvindo nada" se o RMS ficar ~0 por mais de 3s.
REGRESSÃO: com AudioContext mockado suspended, o componente chama resume() ao iniciar.

── B14 — observação não aparece na timeline do paciente ──
Appointment.notes existe (packages/db/prisma/schema.prisma:247), é capturado
(components/agenda/appointment-dialog.tsx:283-287), salvo (lib/actions/appointments.ts:58) e JÁ
vem carregado na query (app/(app)/pacientes/[id]/page.tsx:91 é findMany sem select) — só não
é renderizado em :261-301. Hoje só aparece em components/agenda/event-block.tsx:155.
FAZER: renderizar a.notes na <li> da timeline e adicionar o rótulo do tipo do agendamento
(APPT_TYPE_LABEL) junto da data — docs/handoff-dashboard.md:70 pedia data, tipo e
título/queixa, e faltam os dois últimos. Considerar incluir notes também no card do Início
(components/dashboard/agenda-today.tsx, a interface TodayAppointment nem tem o campo).
REGRESSÃO: agendamento com notes exibe o texto; sem notes não quebra o layout.

── B17 — "Próximo retorno" (é copy, não query) ──
REFUTADO como bug de dados: não existe filtro por type "RETORNO" em nenhuma query. 
app/(app)/pacientes/[id]/page.tsx:130-133 já pega qualquer agendamento futuro não cancelado.
O rótulo é que engana.
FAZER: renomear "Próximo retorno" → "Próxima consulta" e "Retornos agendados" → "Consultas
agendadas" em: pacientes/[id]/page.tsx:620, pacientes/page.tsx:114, app/(app)/page.tsx:297,
lib/notifications.ts:97, lib/briefing.ts:49-50, e o filtro "Com retorno" em
components/dashboard/patients/board.tsx:75 (badge em :531).
NÃO mexer em query nenhuma. Se o produto quiser mesmo distinguir retornos, isso é feature
nova — hoje o `type` do agendamento só alimenta preço (ClinicPricing), nunca leitura.
```

### Prompt B22 — performance (financeiro primeiro)

```
Use a skill testar-sistema para MEDIR antes, depois a skill corrigir-bugs para corrigir.
Bug B22 do docs/TRIAGEM-BETA.md.

SINTOMA (demonstrado ao vivo na reunião de 27/07, dois testadores): telas demoram a abrir.
Localização dada por eles: a ficha do paciente trava ao clicar, e o FINANCEIRO é a área mais
lenta — "é porque aqui tem mais dados". O dev não reproduz em ambiente local.

NÃO CHUTE. Meça primeiro:
1. Instrumente com log de duração por query (Prisma $on("query") ou console.time nas server
   actions) e rode contra o banco de produção do beta, não contra o seed local. A diferença
   entre local e produção é exatamente o volume de dados.
2. Separe: é tempo de query, de render RSC, ou de payload de rede?

SUSPEITOS JÁ IDENTIFICADOS NA LEITURA DE CÓDIGO (confirme antes de mexer):
- apps/web/app/(app)/pacientes/[id]/page.tsx:91 — db.appointment.findMany sem `take` e sem
  `select`: carrega o histórico INTEIRO do paciente, com todas as colunas. O comentário em
  apps/web/app/(app)/pacientes/page.tsx:34-44 mostra que o Épico 20 já corrigiu essa mesma
  classe de problema na listagem — a ficha ficou de fora.
- apps/web/app/(app)/agenda/page.tsx:34 — take: 1000 pacientes carregados para dentro de um
  <Select> (ver também B16).
- A tela de financeiro (apps/web/app/(app)/financeiro/page.tsx) e lib/finance.ts: verifique
  quantas queries rodam por render e se há N+1.

CORREÇÃO ESPERADA: `select` explícito em vez de findMany cru, `take` com paginação ou
"ver mais", e índices onde a medição apontar. Fix mínimo guiado por número, não refactor.

REGRESSÃO OBRIGATÓRIA: teste de carga com um paciente de 200 agendamentos e uma clínica com
2000 lançamentos financeiros; registre o antes e o depois em ms no docs/BUGS.md.
```

### Prompt B30 + B32 — sessão e captação do evento

```
Use a skill corrigir-bugs. Dois itens independentes do docs/TRIAGEM-BETA.md.

── B30 — sessão expirando ──
ANTES DE MEXER: o número citado na reunião (3 dias) não existe no repo. Nenhuma das duas apps
define `session.expiresIn` nem `session.updateAge` — o admin tem `session: { modelName:
"AdminSession" }` (admin-auth.ts:44) e o web tem `databaseHooks.session.create.before`
(auth.ts:144-174), mas nenhum toca a DURAÇÃO. Ambos herdam o default do Better Auth 1.6.20:
expiresIn = 7 dias, updateAge = 24h, freshAge = 24h
(node_modules/.../better-auth/dist/context/create-context.mjs:139-142 — confira, é node_modules
e pode mudar de linha entre versões; a versão 1.6.20 está confirmada no pnpm-lock.yaml).
O cookie usa o mesmo expiresIn (dist/cookies/index.mjs:47). `session.cookieCache` é opt-in e
simplesmente não está habilitado. rememberMe está OK: (auth)/login/page.tsx:51 manda
`values.remember ?? true`.

O ACHADO REAL: a renovação deslizante existe na lib (dist/api/routes/session.mjs:203-227) mas é
NEUTRALIZADA na navegação normal. O plugin nextCookies() — registrado em auth.ts:248 — desliga o
refresh em render RSC de propósito (dist/integrations/next-js.mjs:53-55: se RSC=1 e não é server
action, setShouldSkipSessionRefresh(true)). E o app resolve sessão exclusivamente em RSC
(apps/web/lib/tenant.ts:7-9); authClient.useSession() só é usado em um lugar
(app/(onboarding)/onboarding/page.tsx:74). Resultado: quem só NAVEGA tem 7 dias fixos a partir do
login. Só uma server action renova o cookie.

O QUE FAZER:
1. Configurar explicitamente em apps/web/lib/auth.ts:
     session: { expiresIn: 60*60*24*30, updateAge: 60*60*24 }
   Decisão do sócio na reunião: "o máximo que a gente puder botar é o melhor". 30 dias é um
   meio-termo defensável para um sistema com dado clínico — confirme antes de fixar.
2. Decidir sobre a renovação deslizante: montar authClient.useSession() no app-shell.tsx (dispara
   /api/auth/get-session, onde o cookie PODE ser escrito) OU aceitar a janela fixa e só aumentar
   o expiresIn. A segunda é mais simples e provavelmente suficiente.
3. ANTES DE FECHAR: peça ao Dudu a data/hora do login e do logout forçado. Se deu ~3 dias e não
   ~7, a causa está fora do código (troca entre URL de preview e produção — domínios diferentes,
   cookies diferentes — limpeza de cookies, ou outro device).

REGRESSÃO: teste que a sessão sobrevive a 8 dias de navegação simulada (mock de clock).

── B32 — cadastro do evento (nome + WhatsApp) ──
NÃO EXISTE formulário de lista de espera. O único de apps/site é o de contato
(apps/site/components/contact-form.tsx, usado em app/contato/page.tsx:50), com:
  name (:128-134, obrigatório, min 2) · email (:135-143, OBRIGATÓRIO) ·
  phone (:144-152, opcional, sem validação de formato) · message (:154-176, OBRIGATÓRIO com
  MÍNIMO DE 20 CARACTERES — packages/contracts/src/contact.ts:38) · honeypot (:181-190)
Nada é persistido: vai por e-mail via Resend (apps/site/app/api/contato/route.ts:74-85). Não
existe model ContactMessage no schema.

⚠️ LANDMINE QUE PRECISA SAIR JUNTO: packages/contracts/src/contact.ts:51 define
CONTACT_RATE_LIMIT = { max: 3, windowMs: 10*60*1000 } — 3 envios por IP a cada 10 minutos,
aplicado em route.ts:61-71. Num evento com WiFi ou hotspot compartilhado, todo mundo sai pelo
mesmo IP: da 4ª pessoa em diante todos veem "Você já enviou algumas mensagens agora há pouco".
Reduzir os campos sem mexer nisso NÃO resolve o problema do evento.

RECOMENDAÇÃO DE ESCOPO: em vez de mutilar o formulário de contato — que atende outro propósito
e cujo aviso "não escreva dados de paciente" (:167-170) faz sentido lá — crie uma rota /evento
com formulário e API próprios (nome + WhatsApp obrigatórios, rate limit próprio ou desligado,
mesmo honeypot). Mesmo trabalho, sem regressão no canal comercial.

Se ainda assim for para alterar o formulário existente: email vira optional (contact.ts:21-27),
phone vira obrigatório com validação de celular BR (:29-34), message vira optional e o .min(20)
cai (:35-39), `replyTo: email` (route.ts:76) vira condicional, e a mensagem de sucesso
(contact-form.tsx:105-107) para de prometer resposta por e-mail.

MIGRAÇÃO DE BANCO: nenhuma nos dois itens.

Mostre o diff e espere aprovação antes de aplicar.
```

### Prompt Onda 3 — leva de copy e UI (B18, B19, B20, B21, B31)

```
Leva de copy e navegação. Não são bugs de lógica — não precisam de teste de regressão,
mas precisam de revisão de texto. Use a skill copywriting-persuasivo para as reescritas.

── B18 — logo Zyma não navega no onboarding ──
apps/web/components/auth/auth-shell.tsx:47-50 renderiza <ZymaLogo> solto. No app logado
funciona: apps/web/components/dashboard/app-shell.tsx:216-226 envolve em <Link href="/">
com aria-label.
DECISÃO NECESSÁRIA ANTES: no onboarding o usuário está logado SEM clínica, e quem não tem org
é mandado de / para /onboarding por apps/web/lib/app-context.ts:107. (Cuidado: o inverso está em
app/(onboarding)/layout.tsx:16, que manda /onboarding → / quando JÁ existe activeOrganizationId.)
O efeito prático é o mesmo: um logo apontando para "/" devolve o usuário ao onboarding. Então o
destino natural é o site institucional (NEXT_PUBLIC_SITE_URL). Confirme antes.

── B19 — "manual" com dois significados ──
Colisão semântica: tela 1 (components/scribe/new-encounter.tsx:138-190) escolhe TIPO DE
ENCONTRO; tela 2 (components/scribe/session-client.tsx:381-394) escolhe MÉTODO DE CAPTURA.
Os dois gravam no mesmo campo captureMethod. Além disso
components/scribe/review-client.tsx:470 rotula "Sem transcrição (entrada manual)." qualquer
encontro com transcript === null — inclusive um gravado cujo processamento falhou. Esse é o
candidato mais literal para o relato "selecionei gravar e depois apareceu manual".
FAZER: (a) renomear tela 1 para "Consulta gravada / Procedimento / Exame / Anotação livre";
(b) renomear o card da tela 2 para "Sem gravação — digitar o prontuário"; (c) em
review-client.tsx:470, derivar o texto de session.captureMethod (que já está no banco) em
vez de inferir de transcript === null.

── B20 — "gate da gravação" ──
apps/web/components/scribe/consent-gate.tsx:61-62: "O consentimento do paciente é o gate da
gravação, registrado com data, hora e finalidade."
FAZER: reescrever sem jargão. O sentido é "sem consentimento não há gravação" — algo como
"A gravação só começa depois que o paciente consente. Registramos data, hora e finalidade."
PENDENTE, precisa de print do Dudu: ele perguntou se esse modal lista TODOS os pacientes ou
só o da consulta. Não investiguei — verifique a fonte da lista nesse componente.

── B21 — textos que expõem estado interno do produto ──
(a) app/(app)/pacientes/[id]/page.tsx:394-395: "Resumo automático dos registros. A análise
clínica da IA chega com o scribe." — "chega com o scribe" é roadmap interno; o usuário não
sabe o que é "o scribe" nem quando ele chega.
(b) app/(app)/ajustes/cobranca/page.tsx:452-454: "Cartão e histórico de faturas ficam no
portal do Stripe. Plano e cancelamento são aqui, porque mexem na sua equipe e no seu
prontuário." — a justificativa técnica não interessa ao usuário; ele quer saber onde clicar.
FAZER: reescrever as duas focando no que o usuário faz, não em por que o sistema é assim.

── B31 — "Custo por unidade" quando a unidade é caixa ──
REFUTADO como bug de modelo. A regra "a unidade é a caixa" está escrita no código desde antes
da reunião — packages/contracts/src/estoque.ts:16-21: "Quantidade é INTEIRO na unidade
declarada. Nada de fração: a unidade diz o que o número significa". Não existe packSize nem
fator de conversão em lugar nenhum do repo, e o cálculo é coerente:
quantity × unitCostCents (packages/core/src/estoque/stock.ts:64-66).
A confusão vem de UM RÓTULO FIXO: apps/web/components/estoque/estoque-client.tsx:554-556 diz
"Custo por unidade" mesmo com o seletor em "Caixa" — e "unidade" também é um dos valores do
seletor (StockUnit: UNIDADE, CAIXA, FRASCO, AMPOLA, ML, MG, G, PAR, METRO). Ironia: a listagem
já acerta em :383-389, renderizando "R$ 30,00 por caixa".
FAZER (custo zero, sem migração): rótulo dinâmico —
  <Label>Custo por {STOCK_UNIT_LABEL[unit]}</Label>   → "Custo por caixa"
e placeholder do nome (:532) sugerindo a embalagem: "Ex.: Luva de procedimento M (caixa c/ 100)".
NÃO IMPLEMENTAR a coluna de "unidades por embalagem" proposta na reunião sem decisão explícita —
ver seção 5 do docs/TRIAGEM-BETA.md.
```

---

## 4. B9 — lista completa dos pontos de fuso horário

Para a Passada 2 do prompt B9.

**Janelas de dia/semana calculadas no servidor em UTC**

| Arquivo:linha | Efeito |
|---|---|
| `app/(app)/page.tsx:73` | "consultas de hoje" = 21:00 de ontem → 20:59 de hoje |
| `app/(app)/page.tsx:57` | contador da semana com fronteira errada |
| `lib/notifications.ts:33,34,60,79` | contagem do dia errada; `dedupeKey` errado depois das 21h |
| `app/(app)/documentos/page.tsx:42-43` | `new Date("...T00:00:00")` sem offset → parseado em UTC |
| `lib/finance.ts:145-150` | fronteira de mês no fuso do processo |
| `app/(app)/financeiro/page.tsx:305,476-477,575-576` | recorte de 12 meses e período do gráfico |

**Formatação no servidor sem `timeZone`**

`app/(app)/page.tsx:116,136,247` · `app/(app)/pacientes/[id]/page.tsx:268,339,469,615,623` · `app/(app)/encontros/page.tsx:227` · `app/(app)/ajustes/cobranca/page.tsx:412` · `app/(app)/ajustes/page.tsx:76` · `lib/briefing.ts:38,46,50` · `lib/actions/financeiro.ts:1151,1385-1386`

**PDF e assinatura (prioridade máxima)**

`lib/pdf.ts:78,151,267,310` · `lib/actions/signature.ts:234,407`

**Cliente (fuso do navegador — certo para BR, mas inconsistente com o servidor)**

`components/agenda/appointment-dialog.tsx:78,84-85,101` · `components/dashboard/agenda-today.tsx:127,136,156` · `components/agenda/types.ts:29` · `components/agenda/time-grid.tsx:163` · `components/agenda/agenda-client.tsx:113,121,443` · `components/scribe/review-client.tsx:257` · `components/scribe/share-dialog.tsx:119` · `components/scribe/share-access.tsx:97` · `components/ajustes/clinic-export-card.tsx:128` · `components/financeiro/management-panel.tsx:35` · `components/financeiro/transaction-dialogs.tsx:45` (depois das 21h o campo "data" já vem com amanhã) · `components/dashboard/patients/new-patient-dialog.tsx:131` e `edit-patient-form.tsx:123` (data de nascimento aceita "amanhã" à noite)

**Correto, não mexer:** `app/api/calendar/[token]/route.ts:41-42` — o ICS emite instantes UTC com sufixo `Z`, que é inequívoco.

---

## 5. Decisões que são suas, não do código

Estes não viram prompt — viram conversa.

**B23 — admin principal (owner).** Hoje qualquer ADMIN convidado pode remover o fundador, cancelar a assinatura e exportar o acervo inteiro. Não há nada no modelo que proteja quem criou e paga. A correção mínima é `member.isOwner` com invariante de 1 por organização e bloqueio de ações de outros ADMINs sobre o owner. Decida se entra antes do beta externo — é o único item de backlog com cara de incidente.

**B24 — remover paciente.** Hard delete é proibido: retenção de 20 anos (CFM 1.821/2007), premissa já escrita no próprio produto. O caminho é **arquivar**, seguindo o padrão que financeiro e estoque já usam. Hard delete só quando o paciente nunca teve prontuário assinado nem documento emitido. (JA FEITO)

**B25 — notificação no horário.** Duas rotas diferentes: lembrete *para o médico* (novo tipo com lead 0 + um cron de verdade, porque hoje a geração é lazy no primeiro render e o sino só atualiza em refresh) ou lembrete *para o paciente* (já pronto no WhatsApp, falta ligar a flag e criar o schedule QStash — que hoje é conhecimento tácito num comentário, não versionado).

**B26 — campos personalizados.** Pergunte ao JV qual das três coisas ele quis dizer. Se for "editar o modelo de nota do prontuário", é barato: `ProntuarioTemplate` já existe no banco, falta a UI. Se for "criar campo novo na ficha do paciente", pense antes em exportação clínica e FHIR — `anamnese.ts:16-24` alerta contra criar um segundo lugar onde mora informação clínica.

**B27 — modo ditador.** O motor está pronto e testado. É meio dia de trabalho ligando os fios, não uma feature nova. Vale decidir se entra no beta.

**B31 — "unidades por embalagem" no estoque.** O Victor propôs na reunião uma coluna dizendo quantas unidades tem a caixa. Duas leituras, com custos muito diferentes:

- **Meramente informativo** (mostrar "caixa c/ 100" ao lado do nome): `packSize Int?` nullable, migração aditiva, não quebra saldo, nem `movementCostCents`, nem os testes de `stock.test.ts`. Barato.
- **Conversão de verdade** (comprar em caixa, dar baixa em unidade): `StockMovement.quantity` passaria a significar coisas diferentes conforme outra coluna — exatamente o que a decisão em `estoque.ts:16-21` evitou de propósito. Invalidaria o histórico já gravado (precisa backfill), quebraria `stockBalance`, `canWithdraw` e o cálculo de despesa. **Recomendo não fazer.**

Antes de qualquer migração, faça o conserto de rótulo (B31 na Onda 3) e veja se a confusão some. Aposto que some.

**B30 — duração da sessão.** O sócio pediu "o máximo que puder botar". Num sistema com prontuário isso tem limite: sessão longa em computador compartilhado de clínica é risco de acesso indevido a dado de paciente. 30 dias com renovação é defensável; 7 dias fixos (o de hoje) é conservador; "para sempre" não é. Decida o número antes de o dev implementar — e considere que a resposta certa pode ser sessão longa + reautenticação para ações sensíveis (assinar documento, exportar acervo), não sessão infinita.

**B22 — lentidão.** Agora tem localização (financeiro e ficha do paciente), mas ainda precisa de número. Instrumente contra o banco do beta, não contra o seed local — a diferença entre "rápido para o dev" e "lento para o testador" é volume de dado.

---

## 6. Itens que ficaram pendentes de informação

- **B20** — o modal de consentimento lista todos os pacientes ou só o da consulta? Precisa do print do Dudu.
- **B28** — se o JV viu um corte de registros na visão geral, precisa do print para saber qual dos números (3/50/5/20/15) ele encontrou.
- **B22** — onde exatamente a lentidão apareceu, e com quantos registros.
- **B1** — confirmar se ele alternou entre a URL de preview e a de produção. Isso decide se a intermitência é de env ou do erro engolido.

---

## 7. O que veio da reunião de 27/07 e não é bug

**Decisões tomadas na call:**

- **Aba de suporte/ouvidoria no admin é a prioridade nº 1** do painel administrativo (Eduardo, endossado pelos três). Detalhado em `docs/DESIGN-ADMIN.md`.
- **Prioridade de esforço:** Eduardo foi explícito — *"se for gastar token do Claude, gasta fazendo tema mesmo"*. Ou seja: design e usabilidade acima de métricas de estratégia no admin.
- **Não divulgar o link do app** na apresentação institucional. Yan pediu para o Dudu apresentar só o site institucional e não passar a URL do dashboard enquanto está em teste.
- **Aumentar a duração da sessão** — ver B30 e a ressalva na seção 5.

**Fora do escopo de software da Zyma** (registrado para não se perder, mas não vira código do produto):

- Disparo de WhatsApp para a lista do evento de networking (~50 contatos) — responsável Victor, com delay entre mensagens. Depende da planilha do Eduardo.
- Palestra na UNEB com demo do sistema — divulgação gratuita.
- Parceria "Agente G" — contato via amigo do pai do Eduardo.
- Cobranças pendentes: assinatura BR (Victor) e a API da Zyma com os parceiros (Eduardo).

A única peça de software desses itens é o **B32** (captação nome + WhatsApp), que já está na fila.

---

## 8. Segurança — fora do escopo do feedback, mas achado na investigação

`apps/web/.env.local` tem segredos reais em texto claro no disco: Anthropic, Deepgram, Resend, QStash, Stripe, Gemini e **um par de credenciais AWS de produção comentado** (`:37-39`). O `.gitignore:10` cobre o arquivo, então nada foi commitado — mas as credenciais marcadas `#Prod` num arquivo de desenvolvimento devem ser **rotacionadas** antes de irem para o cofre da Vercel.
