# SPEC — Correções do beta interno · **encerrada**

> Espelho legível de `SPEC-CORRECOES-BETA.json` (fonte canônica, parseável por agentes).
> Origem: `docs/TRIAGEM-BETA.md` (28/07/2026) + reunião Zyma de 27/07/2026.
> Painel admin tem doc próprio: `docs/DESIGN-ADMIN.md`.

> ## ⚠️ NÃO USE ESTA SPEC COMO MODELO
>
> Ela foi **executada no beta interno** e está encerrada (7/7 `done`), mas os
> `gates` dos sprints estão **vazios** e o `progress` foi reconciliado
> **retroativamente**, em 17/08/2026 — não sprint a sprint durante a execução.
> **Não há relatório de evaluator por sprint aqui.**
>
> **Procurando um exemplo de como uma SPEC deste projeto se parece?** Abra
> `SPEC-PRE-PENTEST.json` ou `SPEC-ADMIN-OPERACAO.json`.
>
> **Por que os gates ficam vazios:** preencher gate em sprint já encerrado é
> inventar um controle que não rodou. A prova do que esta SPEC entregou é o
> **log de bugs** (32 dos 33 B1–B33 fechados em `docs/BUGS.md`), não o gate.
>
> **Para o verificador:** `spec_audit.py` e `verificar_projeto.py` vão
> continuar apontando "sprint sem gates" aqui. É esperado e **não é dívida a
> pagar** — não abra bug e não "conserte". ⚠️ **Se** esta SPEC for retomada
> (sprint voltando para `in_progress`), aí sim os `gates` entram — na
> retomada, não antes.

**Objetivo:** levar o beta de "os dois testadores não conseguem completar o roteiro" para "o roteiro de `docs/ROTEIRO-TESTE-DUDU-JV.md` roda ponta a ponta sem workaround".

**Fora de escopo:** features novas do admin, modo ditador (B27), admin principal (B23), arquivar paciente (B24), notificação no horário (B25), campos personalizados (B26), conversão de embalagem no estoque. Todos exigem decisão de produto antes de virar SPEC.

**Migração de banco:** uma só, e depende de decisão — `ProntuarioDraft.isDemo` para S2.F1 (ver **P6**). Se a marca de demonstração for guardada dentro do campo `structured`, nenhuma migração é necessária. Todo o resto é lógica, configuração ou UI. Campos que já existem e cobrem outras features: `organization.metadata` (S1.F1) e `ConsultationSession.captureMethod`, já nullable (S2.F2).

---

## Referência de UI

`apps/web` é o padrão-ouro. Dois espelhos concretos:

- **Gate de permissão em botão** → `apps/web/app/(app)/encontros/page.tsx:123,153` (`canRecord`)
- **Tela de bloqueio com saída** → o padrão de `Alert` + ações de `ajustes/cobranca/page.tsx`, mas *com* ações — o defeito daquela tela é justamente não ter nenhuma

Componentes vêm de `packages/ui`. Nenhum valor hardcoded fora dos tokens de `packages/ui/src/styles/theme.css`. Atenção: `packages/ui` **não tem** `table.tsx` nem componente de gráfico — se precisar de tabela, reusar `apps/admin/.../clients-table.tsx`. Confira antes se a Onda 0 de `docs/DESIGN-ADMIN.md` já criou `packages/ui/src/table.tsx`; se criou, use o componente em vez do padrão copiado.

---

## Convenções

| | |
|---|---|
| Branch | `fix/B<n>-descricao-curta` |
| Commit | `fix(escopo): descrição — corrige B<n>` |
| Registro | `docs/BUGS.md`, status `aberto → investigando → corrigido → verificado` |
| Aprovação | diff aprovado **antes** de aplicar, sem exceção para bug óbvio |
| Regressão | teste escrito **antes** do fix, provando que reproduz |

---

## S0 — Fundação de ambiente

**Risco:** baixo · **Pré-requisito:** nenhum · **~20 min** · Nenhum código muda.

**Entregável:** as três dependências externas (Resend, S3, QStash) respondendo em produção, verificadas por um envio real de cada.

Três dependências externas precisam responder em produção antes de qualquer correção fazer sentido.

**S0.F1 — Resend (B1).** `RESEND_API_KEY` com escopo Production + redeploy. Variável adicionada não entra em deploy já construído.
*Alternativos:* log ainda mostrando "No outgoing requests" → chave falsy, conferir espaço ou aspas no nome · 403 → domínio ou destinatário não verificado (`email.ts:14-16`) · 429 → teto do plano free, o que reforça a hipótese de intermitência de B1.
*AC:* outgoing request para o Resend no log · e-mail em menos de 2 min · "esqueci minha senha" também entrega (mesmo caminho `sendEmail`).

**S0.F2 — AWS e QStash (B10).** Rotacionar a chave de produção comentada em `.env.local:37-39` (esteve em texto claro em disco), depois cadastrar na Vercel. `buildStorage()` e `buildQueue()` fazem `throw` sem elas.
*Alternativos:* export ainda falhando → procurar `[export:patient] falhou:` no log, a exceção real está lá · erro de CORS → política do bucket precisa liberar o domínio de produção · exportação da clínica presa em "PENDENTE" → é o QStash.
*AC:* ZIP de um paciente com 1 documento contendo JSON + FHIR + PDF · exportação da clínica conclui · chave antiga fora do repo.

**S0.F3 — Adapter de IA (B7, workaround).** `LLM_ADAPTER=gemini` e remover `ANTHROPIC_LLM_DISABLED` — com a precedência atual essa variável não faz efeito e induz a erro. A correção de verdade é S2.F1.
*Alternativos:* draft ainda em FALHOU → ler o erro do worker, pode ser ASR e não LLM · sem `DEEPGRAM_API_KEY` → cai silenciosamente em transcrição fictícia (B8), **bloqueante para teste clínico real**.
*AC:* consulta gravada chega à revisão com conteúdo do áudio real · nenhum campo contém o texto fictício do placeholder (Losartana, Dipirona, cefaleia).

---

## S1 — Acesso e papéis: destravar os testadores

**Risco:** médio · **Pré-requisito:** S0 · **~1 dia** · Coder: fullstack

**Entregável:** usuário novo cria clínica, marca "eu também atendo", e registra um encontro sem convidar ninguém. Usuário preso como ADMIN se promove pela UI.

### S1.F1 — Teto de assentos não pode barrar a criação da clínica (B2 + B3)

`onboarding.ts:59-64` aplica o teto antes de existir plano → `ZERO_ENTITLEMENTS.max_doctors = 0` → `0 + 1 > 0` derruba. O `return` da linha 64 torna inalcançável a promoção a `['ADMIN','MEDICO']` das linhas 66-73.

Caminho: detectar bootstrap (org sem `Subscription`, ou em `INCOMPLETE`) e pular `assertDoctorWithinPlan`; persistir `atende` em `organization.metadata` **antes** de qualquer gate; tornar a action idempotente.

*Alternativos:* usuário já com membership → não cria segunda organização (hoje `onboarding/page.tsx:101` cria antes de chamar, e o retry gera clínica órfã) · `willBeMedico` sem CRM → mantém o erro atual, regra válida · org com assinatura ativa → teto volta a valer · duas requisições simultâneas → a segunda retorna ok sem duplicar.

*AC:* teste — `atende=true` sem Subscription resulta em `'ADMIN,MEDICO'` · `atende=false` resulta em `'ADMIN'` · chamar duas vezes gera uma organização · **não-regressão:** segundo MEDICO em plano SOLO continua bloqueado · manual em produção sem o erro de "0 profissional(is)".

### S1.F2 — Esconder "Novo encontro" de quem não pode (B29) · `tipo_ui: auth_acesso`

A regra do servidor está certa (`encontros/novo/page.tsx:29`; só MEDICO tem `prontuario:create`). Existem **12 links** para `/encontros/novo` em `apps/web`: sete respeitam a permissão, cinco não.

**Esqueceram o gate (corrigir):**

| Arquivo:linha | Situação |
|---|---|
| `app/(app)/page.tsx:182-187` | Botão principal do Início, **sem condição nenhuma** — foi por aqui que o testador passou |
| `agenda-today.tsx:78-83` | Empty state "Nada agendado" |
| `agenda-today.tsx:187-192` | Botão "Iniciar" por consulta do dia |
| `pacientes/[id]/page.tsx:250-257` e `:583-588` | Ficha do paciente — note que `:449` do mesmo arquivo já usa `canSeeProntuario` |

**Já corretos (usar como referência):** `encontros/page.tsx:153` e `:201` (`canRecord`, definido em `:123`) · `pacientes/[id]/page.tsx:449` · `agenda/day-detail.tsx:47` e `:88` e `agenda/event-block.tsx:161` (`canStart`, definido em `agenda/page.tsx:92`) · `lib/first-steps.ts:216` (`podeAtender`, `:77`).

*Alternativos:* ADMIN,MEDICO vê nos doze · SECRETARIA em nenhum · empty state que ficaria mudo para ADMIN ganha link para a agenda, não card vazio · décimo terceiro ponto no futuro quebra o AC3.

*AC:* manual com ADMIN puro (nenhum dos doze) e com ADMIN,MEDICO (todos) · **teste/lint garantindo que todo link para `/encontros/novo` está dentro de condição de permissão — é o único critério que cobre a superfície inteira; testar só os cinco corrigidos deixa metade sem rede** · 4 situações renderizadas · 375px.

### S1.F3 — Redirect que explica (B29) · `tipo_ui: auth_acesso`

Hoje é um 307 mudo. Vira estado explicativo.

**`page_structure`** — rota `/encontros/novo` (estado sem permissão), layout `app/(app)/layout.tsx`:

| Região | Componentes | Origem |
|---|---|---|
| header | `PageHeader` | `components/dashboard/page-header.tsx` (existente) |
| corpo | `Alert`, `AlertTitle`, `AlertDescription`, `Button` | `packages/ui` (existente) |

Conteúdo: título "Registrar encontro é do profissional de saúde"; corpo explicando que a conta está como Gestão e onde mudar; ações "Ir para Equipe" (primária) e "Voltar para a agenda".

*Alternativos:* sem permissão de ver a equipe → mostrar contato do ADMIN, sem link morto · papel corrigido em outra aba → recarregar funciona, nenhum cache impede.

*AC:* ADMIN puro vê a tela, não a agenda · texto sem jargão ("RBAC", "matriz", "gate") — validar com `copywriting-persuasivo` · destinos válidos para o papel · 375px.

### S1.F4 — Trocar o próprio papel (B11) · `tipo_ui: formulario`

`team-client.tsx:299-318` só oferece "Editar meu perfil" na própria linha. O comentário de `:309-310` afirma que o servidor bloqueia — **é falso**: `team.ts:300-306` só bloqueia quando o papel novo *perde* ADMIN.

Caminho: incluir "Trocar papel" no ramo `self`, com as opções que removem ADMIN em `disabled` + tooltip. `ROLE_OPTIONS` (`:85`) e `ChangeRoleDialog` (`:523-597`) já existem. Corrigir o comentário.

*Alternativos:* tentativa via API de virar só MEDICO → servidor continua bloqueando, **não relaxar** · último ADMIN → `removesLastAdmin` continua barrando · teto de assentos estourado → mensagem de `team.ts:317-320`, gate legítimo · sem CRM → bloquear promoção a MEDICO, coerente com `onboarding.ts:53-55`.

*AC:* teste — `updateMemberRole(self, ['ADMIN','MEDICO'])` ok · **não-regressão** — `updateMemberRole(self, ['MEDICO'])` continua erro · manual: ADMIN se promove e passa a ver "Novo encontro" nos doze pontos · comentário descreve a regra real.

---

## S2 — Scribe ponta a ponta

**Risco:** ALTO · **Pré-requisito:** S1 · **~2 dias** · Coder: fullstack

**Entregável:** consulta gravada no computador, com F5 no meio, chega à revisão com conteúdo real do áudio.

### S2.F1 — Adapter e conteúdo de demonstração (B7 + B8)

Dois problemas no mesmo arquivo. `buildLLM()` (`scribe-services.ts:45-49`) despacha por `LLM_ADAPTER` **antes** de olhar o kill-switch da linha 33. E o `PlaceholderLLMAdapter` devolve prontuário falso e plausível sem prefixo de aviso, enquanto o `StubLLMAdapter` prefixa `[STUB]` em tudo. `buildASR()` (`:38-40`) não tem guarda de produção, ao contrário de `buildStorage()` (`:104-106`).

Caminho: kill-switch antes do despacho; guarda `isProd` em `buildASR()`; prefixo `[DEMONSTRAÇÃO]` em todos os campos dos placeholders; marca de demo no draft; `approveSession` recusa draft marcado.

⚠️ **Decisão P6:** `ProntuarioDraft` não tem campo para a marca — os campos são `state`, `audioKey`, `transcript`, `structured Json?`, `templateId`, `editedFields Json?`, `errorMessage`. Ou entra `isDemo Boolean @default(false)` (a única migração desta SPEC) ou a marca mora dentro do `structured`. Coluna é mais honesta e indexável; JSON evita migração. Recomendo a coluna.

*Alternativos:* `LLM_ADAPTER` desconhecido → lançar em produção, não cair em fallback silencioso · **drafts de placeholder já no banco do beta** → identificar e marcar antes de ligar o bloqueio, senão o médico não entende por que não consegue aprovar · adapter real falhando → draft vai para FALHOU com mensagem, não para placeholder.

*AC:* testes para os quatro caminhos + manual com áudio real.

### S2.F2 — `captureMethod` governa a UI (B5) · `tipo_ui: fluxo_multietapa`

O método é persistido no banco e **nunca lido de volta**. Vive só em `useState` (`session-client.tsx:68-70`), que morre no reload. Nem a página (`[sessionId]/page.tsx:105-113`) nem o SSE (`stream/route.ts:69-74`) enviam o campo — embora ele já esteja carregado em `:36-38`.

Caminho: passar `captureMethod` como prop e no SSE; condição vira `captureMethod === 'COMPUTADOR' || (captureMethod === 'CELULAR' && isPairedDevice)` — a `thisDeviceRecords` atual é lógica morta, `A && (B||C)` onde `A = B||C||D`; `setMethod('CELULAR')` no handler mobile; `WaitingCard` ganha "Voltar a escolher o método" e "Descartar consulta".

*Alternativos:* F5 com `COMPUTADOR` → Recorder · celular que escolheu "gravar neste aparelho" → Recorder (segunda instância do bug, sem F5) · `captureMethod` null → MethodChooser · voltar a escolher com áudio já enviado → bloquear e explicar · dois dispositivos na mesma sessão → `pairingUsedAt` já resolve, manter.

*AC:* testes de componente para os três estados + action que volta a `CONSENTIDA` + manual com F5 · **nenhuma tela do fluxo sem ação**.

### S2.F3 — `finish()` nunca trava em "Enviando" (B6) · `tipo_ui: fluxo_multietapa`

Async sem `try/catch`, chamada como `onClick={finish}`. `setState("enviando")` (`:142`) não reverte em throw. Cinco pontos de falha entre `:144` e `:177`.

Reprodução determinística: upload falha → `:168-170` manda "tente encerrar novamente" → segundo `rec.stop()` num recorder `inactive` lança `InvalidStateError` dentro do executor da Promise → trava. **A mensagem de erro instrui o caminho que quebra.**

Caminho: `try/catch/finally`; Promise do `onstop` com `reject` + `rec.onerror` + timeout de 5s resolvendo com `chunksRef`; guarda `rec.state !== 'inactive'`; não encerrar as tracks antes do upload ter sucesso; `AbortSignal.timeout()` no PUT; reescrever a mensagem.

*AC:* mocks que rejeitam deixam o botão habilitado · dois cliques não produzem rejeição não tratada · `onstop` que nunca dispara resolve em até 6s · manual com rede desligada no meio.

### S2.F4 — Medidor de microfone (B13) · `tipo_ui: fluxo_multietapa`

O medidor existe (32 barras em canvas), mas o `AudioContext` (`:49`) nasce `suspended` pela política de autoplay e **nunca recebe `resume()`** — não há um único `AudioContext.resume()` no repo. `getByteFrequencyData` devolve zeros e as barras ficam no piso de 3px (`:90-91`). O canvas é `aria-hidden` (`:245`), sem fallback.

Caminho: `AudioContext` num ref; `await ctx.resume()` no `onClick` de "Começar a gravar" **e** após o `getUserMedia`; indicador textual com `role="status"` via RMS; `ctx.close()` no cleanup (hoje `:61-66` vaza em remount).

*Alternativos:* suspended no iOS Safari (sempre) e no Chrome após F5/QR → resume desperta · RMS ~0 por 3s → avisar "não estamos ouvindo nada", em vez de deixar gravar silêncio por 20 min · permissão negada → mensagem específica + caminho manual · múltiplos dispositivos de entrada → backlog.

*AC:* teste com `AudioContext` mockado em `suspended` chama `resume()` · RMS zero dispara aviso · desmontar chama `close()` · manual em iPhone Safari.

---

## S3 — Integridade do dado clínico

**Risco:** ALTO · **Pré-requisito:** S0 · **~2 dias em duas passadas** · Coder: backend

**Entregável:** nenhuma data exibida ou carimbada usa o fuso do processo, e uma regra de lint impede a reintrodução.

### S3.F1 — Fuso, passada 1: consequência legal e o que se vê primeiro (B9)

`packages/core/src/time/sao-paulo.ts` existe e é testado, mas fora do fluxo de WhatsApp nenhuma tela, PDF ou action do `apps/web` o usa. A Vercel roda em UTC — o próprio `sao-paulo.test.ts:15` documenta isso.

Alvos desta passada: `lib/pdf.ts:78,151,267,310` e `lib/actions/signature.ts:234,407` (carimbo em documento médico), e `app/(app)/page.tsx:57,73,116,136` ("Bom dia" às 21h; "consultas de hoje" = janela 21h–20h59).

Caminho: criar `apps/web/lib/date-format.ts` com `formatClinicDate/DateTime/Time`; trocar `startOfDay/endOfDay/startOfWeek(now)` de servidor por `zonedDayRange()`; regra ESLint `no-restricted-syntax` proibindo `toLocale*` sem `timeZone`. **Sem a regra, a correção volta a apodrecer.**

*Alternativos:* helper não exportado para o web → o caminho já existe, dois arquivos importam `toZonedParts` de `@repo/core` · clínica fora de São Paulo → backlog (`Clinic.timeZone`, previsto em `sao-paulo.ts:18`), mas não hardcodar de forma que impeça · regra quebrando arquivo de cliente legítimo → escopar para servidor ou exigir exceção justificada.

*AC:* rodar com `TZ=UTC` (o ambiente real) — consulta às 21:30 no dia certo · `greetingFor` às 22h devolve "Boa noite" · PDF às 23h carimba a data de Brasília · `pnpm lint` falha na reintrodução.

### S3.F2 — Fuso, passada 2 (B9)

O restante da lista de `docs/TRIAGEM-BETA.md` seção 4. Inclui `transaction-dialogs.tsx:45` (depois das 21h o campo "data" já vem com amanhã) e os `max` de data de nascimento.

**Não mexer** em `app/api/calendar/[token]/route.ts:41-42` — o ICS emite instantes UTC com sufixo `Z`, que é inequívoco e está correto.

### S3.F3 — Exportação com erro acionável (B10)

`buildStorage()` lança dentro do `try` (`clinical-export.ts:127-128`) e o throw é engolido pelo catch genérico de `:182-185`, virando "Não foi possível gerar a exportação agora" — mensagem que não distingue configuração de dado.

Caminho: `buildStorage()` fora do `try` ou `StorageConfigError` distinguido; `maxDuration = 300` na rota (o export por paciente é síncrono, com PDFs + zip) **ou** mover para a fila; trocar `rate-limit.ts` por Upstash Redis — o `Map` em memória torna os tetos de 5/h e 1/dia fictícios em serverless.

*AC:* sem AWS → mensagem de configuração distinta · paciente com 30 documentos sem timeout · manual em produção.

---

## S4 — Nenhuma tela sem saída

**Risco:** baixo · **Pré-requisito:** S1 · **~1 dia** · Coder: fullstack

**Entregável:** nenhum estado do app deixa o usuário sem uma ação possível.

### S4.F1 — Saída do bloqueio de assinatura (B4) · `tipo_ui: auth_acesso`

`app-context.ts:144` → `billing.ts:93` redireciona toda página de `(app)`. O ramo não-ADMIN de `cobranca/page.tsx:84-100` renderiza só um `Alert`, sem ação. E deslogar não resolve: `auth.ts:157-168` reescolhe a membership **mais antiga** sem olhar assinatura.

**`page_structure`** — acrescenta ao ramo existente uma região de ações:

| Região | Componentes | Origem |
|---|---|---|
| aviso | `Alert` + filhos | `packages/ui` (já usado aqui) |
| **ações** | `Button`, `Card` | `packages/ui` — **novo neste ramo** |

Conteúdo novo: contato do ADMIN, botão Sair, link Meu perfil, seletor de clínica quando houver outra membership. Mais: `auth.ts` passa a preferir membership com assinatura ativa; alerta no Sentry para tenant >30 min em `INCOMPLETE` com `stripeCustomerId`.

*Alternativos:* só uma clínica → contato + Sair, sem seletor morto · todas bloqueadas → cair na mais recente e explicar · webhook do Stripe falhando (503 sem secret, 400 de assinatura inválida) → o alerta do Sentry é o que evita a clínica ficar presa em silêncio · ADMIN → sem regressão.

*AC:* não-ADMIN vê ≥2 saídas · usuário com duas memberships entra na ACTIVE · ADMIN sem regressão · 375px.

### S4.F2 — Botão do estado vazio (B12) · `tipo_ui: listagem`

`board.tsx:243-248` usa `<Link href="/pacientes?novo=1">`. Como o usuário **já está** em `/pacientes`, a navegação é soft, o componente não remonta, e `useState(openNewPatient)` (`patients-page-client.tsx:32`) nunca é relido.

Caminho: adicionar `onRequestNewPatient` à plumbing que já existe em `:93-95` e trocar o `Link` por `Button onClick`. Manter `?novo=1` para os links externos.

*AC:* clicar no empty state abre o diálogo sem navegação · montar com `openNewPatient=true` abre · manual nos dois caminhos.

---

## S5 — Leitura clínica e desempenho

**Risco:** médio · **Pré-requisito:** S3 · **~2 dias** · Coder: fullstack

**Entregável:** ficha do paciente e financeiro abrem em tempo aceitável, e a timeline mostra o que o médico precisa para identificar o encontro.

### S5.F1 — Desempenho (B22). MEDIR antes de corrigir.

Dois testadores confirmaram ao vivo: a ficha do paciente trava, e **o financeiro é a área mais lenta**. O dev não reproduz local — a diferença é volume de dado.

Caminho: instrumentar com log de duração por query (`Prisma $on("query")`) contra o **banco do beta**, não o seed local; separar tempo de query, render RSC e payload; corrigir o que a medição apontar.

Suspeitos já levantados: `pacientes/[id]/page.tsx:91` (`findMany` sem `take` e sem `select`, histórico inteiro com todas as colunas — o Épico 20 já corrigiu essa mesma classe na listagem, a ficha ficou de fora) e `agenda/page.tsx:34` (`take: 1000` dentro de um Select).

*Alternativos:* medição não confirma os suspeitos → seguir o número, documentar o descartado · N+1 no financeiro → agrupar, não cachear · gargalo de render → streaming/Suspense, não índice · precisar de paginação na timeline → combinar com S5.F2.

*AC:* paciente com 200 agendamentos < 1,5s p95 · clínica com 2000 lançamentos < 2s p95 · antes/depois em ms no `docs/BUGS.md` · nenhuma query de listagem sem `take`.

### S5.F2 — Timeline e abas duplicadas (B14 + B15) · `tipo_ui: detalhe`

`Appointment.notes` existe, é capturado, salvo e **já vem carregado** — só não é renderizado (`:261-301`). E as abas "Visão geral" e "Encontros" da ficha injetam **o mesmo nó** `timeline` (`:400` e `:415`): sobreposição 100%.

Caminho: renderizar `notes` + rótulo do tipo; renomear a aba para "Consultas" (ela lista `Appointment`, enquanto a sidebar `/encontros` lista `ConsultationSession` — `handoff-dashboard.md:24` mandava não fundir); resolver a duplicação.

*Alternativos:* sem notes → não deixar espaço morto · notes longa (até 500 chars) → truncar com expansão · encontro avulso (`appointmentId` null) some da ficha → decidir e registrar (**P5**) · sem prontuário → manter o "Sem prontuário" atual.

### S5.F3 — Combobox com busca (B16) · `tipo_ui: formulario`

Os dois campos são `<Select>` do Radix, sem busca. Não existe Combobox no design system — mas `popover.tsx` existe e `docs/design-system-app.md:82` **já especificava** "Combobox (busca de paciente) via command/popover". A SPEC fecha o gap, não inventa.

Caminho: criar `packages/ui/src/command.tsx` (cmdk) e `combobox.tsx`; trocar os dois campos; busca server-side para paciente em vez do `take: 1000` — escala além de mil pacientes e ainda ajuda o S5.F1.

*Alternativos:* clínica com 3 pacientes → utilizável sem digitar · busca vazia → estado com "Cadastrar novo paciente" (link já existe) · um só profissional → manter o esconder atual · busca lenta → debounce sem travar digitação · **navegação por teclado é requisito, não extra**.

### S5.F4 — "Próximo retorno" é copy (B17)

Refutado como bug de dados: não existe filtro por `type` em nenhuma query. Renomear em seis lugares. **Nenhum diff em arquivo de query neste commit** — é o AC.

---

## S6 — Copy, sessão e captação

**Risco:** baixo · **Pré-requisito:** S1 · **~1 dia** · Coder: frontend

**Entregável:** nenhum texto da interface expõe jargão interno, e o formulário do evento aguenta uma fila de pessoas no mesmo WiFi.

**S6.F1 — Leva de copy (B18, B19, B20, B21, B31).** Logo do onboarding sem `Link` (decisão **P1**: quem não tem org é mandado de `/` para `/onboarding` por `apps/web/lib/app-context.ts:107`, então um logo apontando para `/` devolve o usuário ao onboarding — o destino natural é `NEXT_PUBLIC_SITE_URL`); "manual" com dois significados (e `review-client.tsx:470` rotulando "entrada manual" qualquer encontro com `transcript === null`, inclusive um gravado que falhou); "gate da gravação"; textos que expõem roadmap e justificativa técnica; "Custo por unidade" com o seletor em "Caixa".

Sobre o estoque: a regra "a unidade é a caixa" está escrita em `packages/contracts/src/estoque.ts:16-21` **antes** da reunião, e o cálculo é coerente. É rótulo, não modelo. Se o conserto de rótulo não resolver, aí sim avaliar `packSize` — com a ressalva da seção 5 da triagem.

**S6.F2 — Sessão (B30).** Nenhuma das duas apps define a **duração**: o admin tem `session: { modelName: "AdminSession" }` (`admin-auth.ts:44`) e o web tem `databaseHooks.session.create.before` (`auth.ts:144-174`), mas nenhum toca `expiresIn`/`updateAge` — herdam 7 dias / 24h do Better Auth 1.6.20. O número dito na reunião (3 dias) não existe no repo. O achado real: a renovação deslizante é neutralizada — `nextCookies()` desliga o refresh em render RSC e o app só resolve sessão em RSC. Quem só navega tem 7 dias **fixos**.

*Alternativos:* sessão muito longa → exigir reautenticação em ação sensível (assinar, exportar); computador compartilhado de clínica é o cenário real · admin pode ter política diferente (instância separada, exige 2FA) · se o medido for 7 dias → basta aumentar `expiresIn`.

**S6.F3 — Captação do evento (B32).** **Recomendação: rota `/evento` própria**, não mutilar o formulário de contato — ele atende outro propósito e o aviso "não escreva dados de paciente" faz sentido lá.

⚠️ O `CONTACT_RATE_LIMIT` de 3 envios por IP a cada 10 min (`contact.ts:51`) é o item que de fato mata a captação: num estande com WiFi compartilhado, da quarta pessoa em diante todos são bloqueados. Reduzir campos sem mexer nisso não resolve nada.

*AC:* 20 envios do mesmo IP em 10 min todos aceitos · WhatsApp inválido rejeitado com mensagem clara · `/contato` sem regressão · preenchimento em menos de 15s em 375px.

---

## Checklist de UI por sprint

Antes de marcar qualquer sprint com frontend como `done`:

- Consistência com `apps/web` como referência
- Zero valor hardcoded fora dos tokens de `packages/ui/src/styles/theme.css`
- As 4 situações renderizadas: loading, vazio, erro, sucesso
- Mobile ~375px verificado
- Passada de `conserta-design-ruim`
- Passada de `acessibilidade` em formulário e fluxo crítico (S1.F3, S1.F4, S2, S5.F3, S6.F3)

---

## Decisões pendentes do dono

| # | Sprint | Pergunta | Impacto |
|---|---|---|---|
| P1 | S6.F1 | Logo no onboarding leva ao site institucional ou a `/`? | baixo |
| P2 | S6.F2 | Duração de sessão: 7 dias (hoje), 30 dias, ou mais com reautenticação em ação sensível? | médio — dado clínico em computador compartilhado |
| P3 | S6.F3 | Rota `/evento` nova ou alterar o formulário de contato? | médio — alterar o de contato causa regressão comercial |
| P4 | S5.F2 | Visão geral vira resumo com "ver todos", ou a aba de consultas some? | baixo |
| P5 | — | Encontro avulso (`appointmentId` null) deve aparecer na ficha do paciente? | médio — hoje some |
| P6 | S2.F1 | Marca de draft de demonstração: coluna `ProntuarioDraft.isDemo` ou dentro do `structured`? | médio — é a única migração possível da SPEC |

## Pendente de informação dos testadores

- **B20** — o modal de consentimento lista todos os pacientes ou só o da consulta? Precisa de print do Dudu.
- **B28** — se o JV viu corte de registros na visão geral, qual dos números (3/50/5/20/15)?
- **B1** — o Dudu alternou entre a URL de preview e a de produção? Decide se a intermitência é de env ou do erro engolido.
- **B30** — data e hora exatas do login e do logout forçado.
