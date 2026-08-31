# Variáveis de ambiente por app (para a Vercel)

> Fonte: `.env.example` (a verdade do repo) + varredura do `process.env` em cada app, 24/07.
> Regra de ouro: **segredo vai no painel da Vercel, por projeto — nunca no git.** O `.env.local` é só a sua máquina.
> Cada app é um **projeto Vercel separado**, com o Root Directory apontando para a pasta do app.

---

## 🔴 Qual papel vai em qual variável (a matriz)

**Feito em 07/08/2026:** produção passou a ser um **projeto Neon separado**
(`ep-solitary-paper-…`, `sa-east-1`, PG 17). Antes disso dev e produção eram a
mesma instância — e foi assim que o banco foi apagado em 06/08 (ver o bloco 🔴
do `AGENTS.md`).

São **dois eixos independentes**, e confundi-los é a fonte de metade dos erros:

| Eixo | Opções | Do que trata |
|---|---|---|
| **Papel** | `zyma_app` · `zyma_admin` · `neondb_owner` | permissão: quem pode o quê, e quem ignora RLS |
| **Endpoint** | pooled (`-pooler`) · direto | mecânica da conexão |

`DIRECT_URL` significa **"sem passar pelo pooler"**, não "como owner". Migration
não passa pelo pooler porque o PgBouncer em modo transação não preserva sessão,
e o advisory lock que impede duas migrations simultâneas se perde.

| Onde | `DATABASE_URL` | `DIRECT_URL` |
|---|---|---|
| **Vercel · web** | `zyma_app` + pooled | `zyma_app` + direto |
| **Vercel · admin** | `zyma_admin` + pooled | `zyma_admin` + direto |
| **Sua máquina (migrations)** | `neondb_owner` + pooled | `neondb_owner` + direto |

**O `DIRECT_URL` da Vercel recebe o papel RESTRITO, não o owner.** Nada em
runtime o lê — o `apps/admin/lib/env.ts` só valida que ele existe. Apontá-lo
para o papel restrito mantém o credencial de owner **fora da Vercel inteira**:
se alguém tentar rodar migration num build, falha com "permission denied" em vez
de aplicar. Fail-closed, como o `AGENTS.md` pede.

⚠️ **Senha com caractere especial precisa de percent-encoding.** `#` é o pior:
ele encerra a autoridade da URL e a string **nem é uma URL válida** (`#`→`%23`,
`@`→`%40`, `:`→`%3A`, `/`→`%2F`, `?`→`%3F`, `&`→`%26`, `%`→`%25`, `+`→`%2B`).
As senhas geradas pelo Neon (`npg_…`) são alfanuméricas e não precisam; as que
você escolhe para `zyma_app`/`zyma_admin`, sim.

⚠️ O Neon **não lista** `zyma_app` nem `zyma_admin` no console: são papéis
criados por SQL, não gerenciados por ele. Monte a string trocando usuário e
senha na que ele te dá.

---

## Antes do primeiro deploy (ordem importa)

1. **Projeto Neon de produção** — separado, região `sa-east-1` (residência LGPD
   do áudio clínico, mesma do bucket S3). Depois: `pnpm --filter @repo/db migrate:prod <host>`,
   que é o **único** caminho — ele roda só `migrate deploy`, exige que você digite
   o host de destino e recusa endpoint pooled. Nunca `migrate dev` (cria shadow
   database sozinho e oferece resetar), nunca `db push`.
2. **Papéis provisionados** no banco de produção, nesta ordem: `provision-app-role.sql`
   → `provision-admin-role.sql` → `grant-admin-write.sql` → prova com
   `check-app-write-grants.mts` (tem que sair ✓ nas quatro tabelas).
3. **Stripe:** rode `node scripts/stripe-setup.mjs` com a chave **live** — cria produtos, preços, cupom e a **configuração do portal**, e imprime o `STRIPE_PORTAL_CONFIGURATION_ID` live (que difere do de test).
4. **Webhook do Stripe live:** crie o endpoint apontando para `https://dashboard.zymaclinic.com.br/api/webhooks/stripe`, assinando os 8 eventos, e pegue o `whsec_` dele.

> Para o **beta com JV e Dudu** dá para subir em modo **test** do Stripe (cartão de teste, sem cobrança real). Live só quando for cliente pagando de verdade.

---

## App 1 — `web` (dashboard) · Root Directory `apps/web`

**Obrigatórias (sem elas o app não sobe ou quebra em produção):**

| Env | Valor em produção |
|---|---|
| `DATABASE_URL` | Neon **pooled**, papel `app_user` |
| `DIRECT_URL` | Neon **direto**, owner (migrations) |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | `https://dashboard.zymaclinic.com.br` |
| `NEXT_PUBLIC_APP_URL` | `https://dashboard.zymaclinic.com.br` |
| `NEXT_PUBLIC_SITE_URL` | `https://zymaclinic.com.br` |
| `STRIPE_SECRET_KEY` | `sk_live_…` (ou `sk_test_…` no beta) |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` do endpoint de produção |
| `STRIPE_PORTAL_CONFIGURATION_ID` | id impresso pelo setup ⚠️ ausência em prod = ERRO, não "usa padrão" |
| `STRIPE_COUPON_FOUNDER` | `FUNDADOR` |
| `STRIPE_COUPON_FOUNDER_MAX` | **opcional**, default `50` (B42): teto de resgates ao criar o cupom no `scripts/stripe-setup.mjs`. Lida SÓ pelo script (não é env de runtime, não precisa entrar na Vercel). ⚠️ passo manual pendente: recriar o cupom/promotion code **live** com as restrições do B42 (`first_time_transaction`+`max_redemptions`), pois os atuais nasceram sem e o Stripe não deixa editá-las depois. |

**Para o produto funcionar por inteiro (sem elas, cai em stub/placeholder):**

| Env | O que quebra sem |
|---|---|
| `DEEPGRAM_API_KEY` | transcrição vira placeholder (texto falso) |
| `ANTHROPIC_API_KEY` + `LLM_ADAPTER=anthropic` | estruturação do prontuário vira placeholder |
| `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BUCKET_AUDIO` | **`buildStorage()` faz `throw` em produção sem isto** — não é stub. Storage guarda áudio, PDFs de documento e o pacote de exportação. É pré-requisito de um beta que teste gravação, documentos ou exportação, não opcional. |
| `S3_KMS_KEY_ARN` | **Opcional.** Sem ele o S3 usa a criptografia padrão (`kmsKeyArn ?? undefined`). Não bloqueia. |
| `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY` | fila do scribe não processa. O worker é chamado em `NEXT_PUBLIC_APP_URL/api/worker/scribe` — então esse URL tem que ser o do deploy, não localhost. `QSTASH_URL` (região) é lido pelo SDK, opcional cadastrar. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | **OBRIGATÓRIAS em produção desde 31/08/2026** — backing store do rate-limit (`lib/rate-limit.ts`), sliding window compartilhado entre TODAS as instâncias serverless (fecha a dívida do `Map` em memória, B10). `getRedisClient()` **lança no primeiro uso** sem as duas em `NODE_ENV=production` — o `apps/web` não tem `lib/env.ts` central como o admin, então a checagem mora no próprio módulo, no mesmo estilo de `buildSignature()` recusando produção sem adapter. Em dev/test, ausência cai num limitador local em memória (aceitável: processo único) — não precisa cadastrar para rodar local. Pode ser o MESMO banco Upstash do `admin` (chaves namespaced por prefixo, sem colisão). ⚠️ **Política se o Upstash cair**: `kind: "write"` (senha, e-mail, assinatura, export clínico, share anônimo por link, importações, resposta de suporte, turno do assistente) fica fail-closed — RECUSA; `kind: "read"` (listagem de chamados, report de CSP) fica fail-open com aviso no log. |
| `RESEND_API_KEY`, `EMAIL_FROM` | e-mail transacional não sai (loga no servidor) |
| `SUPPORT_INBOX_EMAIL` | **ninguém na Zyma fica sabendo que a clínica abriu chamado.** Desde o sprint 3 do painel a fila `/suporte` existe e este e-mail deixou de ser o único sinal — mas continua sendo o único que CHEGA sozinho; sem ele alguém precisa lembrar de abrir o painel. Vazio não quebra a abertura (pula com o motivo no log), e é por isso que a ausência passa despercebida. O e-mail leva só categoria, clínica e id — nunca o assunto nem a mensagem, que são texto livre e podem conter dado de paciente. |
| `ADMIN_BASE_URL` | o botão "Abrir no painel" do e-mail interno de chamado aberto aponta para `http://localhost:3002`. **Não quebra nada, e é justamente o problema:** o e-mail chega bonito e o link não leva a lugar nenhum. Server-only de propósito (sem `NEXT_PUBLIC_`) — publicá-la no bundle do cliente anunciaria o endereço do backoffice para quem abre o app da clínica. Valor: a URL do App 3 (`https://admin.zymaclinic.com.br`). ⚠️ **Não** use `NEXT_PUBLIC_APP_URL`: ela resolve o dashboard da clínica, e o link cairia numa tela autenticada por OUTRA instância de auth. |

**Opcionais / flags:**

| Env | Nota |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | login com Google; sem elas o botão dá erro amigável |
| `SIGNATURE_ADAPTER=mock` | ICP-Brasil. O outro valor é `certillion`, e ele exige `CERTILLION_CLIENT_ID` + `CERTILLION_CLIENT_SECRET` (segredos, nunca no repo) e `CERTILLION_ENV=test\|production`. Opcionais: `CERTILLION_BASE_URL`, `CERTILLION_SIGNER_BASE_URL`, `SIGNATURE_MONTHLY_HARD_CAP` (default 200). ⚠️ **O `SIGNATURE_MONTHLY_HARD_CAP` deixou de ser declaração e virou freio real no sprint 5 (30/08/2026)**: é **disjuntor, não regra de negócio** — o limite mensal é da **credencial**, então dois tenants pequenos somados estouram, cada um dentro do próprio teto. ☠️ Mesma armadilha do `ASSISTANT_MONTHLY_BUDGET_CENTS`: o consumo **não** é somado direto de `SignatureAttempt` (RLS por tenant + runtime NOBYPASSRLS devolveriam **zero sem erro**, gate sempre aberto) — quem responde é a view **`signature_monthly_consumption`** (migration `20260830150000`). ⛔ E o teto **por plano** (`max_signatures_per_month`, seed SOLO 200 · CLINICA 700 · PRO 1.500) é *fail-closed*: **ausente, `podeAssinar` LANÇA e toda assinatura falha** — de propósito, porque teto que some não pode virar "ilimitado". ⛔ As `BRY_*` **não existem mais** — o adapter saiu do código em 24/08/2026 (D50). 🔴 `CERTILLION_ENV=test` **não é sandbox**: não existe sandbox nesta API, o endpoint é o mesmo e a assinatura é ICP real e cobrada; a flag só liga o aviso de limites no boot (regra R1). ⛔ Produção sem `SIGNATURE_ADAPTER` explícito **lança no boot** — cair no mock lá emitiria receita com tarja de teste. |
| `NEXT_PUBLIC_TERMS_DRAFT=1` | mantém o banner "versão preliminar" até o Dudu aprovar |
| `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_TRACES_SAMPLE_RATE`, `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN`, `LOG_LEVEL` | observabilidade (só `SENTRY_AUTH_TOKEN` é segredo) |
| `GEMINI_API_KEYS` | só se `LLM_ADAPTER=gemini` — **e também** o assistente conversacional (abaixo), que é outro port |
| `GEMINI_MODEL` | ⛔ **OBRIGATÓRIA quando `LLM_ADAPTER=gemini` — não há padrão em código, e sem ela o `GeminiLLMAdapter` LANÇA na construção** (20/08/2026). É deliberado: o padrão apodreceu **duas vezes** e o sintoma era 404 no meio da consulta, depois de o ASR já ter sido pago. **Setar na Vercel ANTES do deploy.** Valor em uso: `gemini-3.5-flash-lite` (medido mais barato — 185 tokens totais contra 796 do `gemini-3.5-flash`, que gasta 624 em raciocínio para a mesma saída). ⚠️ Descobrir candidatos é `GET https://generativelanguage.googleapis.com/v1beta/models?key=…`; **confirmar é uma chamada real** — aparecer no `ListModels` NÃO prova que o modelo aceita `generateContent` (medido: `gemini-2.5-flash` e `gemini-2.5-flash-lite` aparecem e dão 404). Aposentados hoje: `gemini-2.0-flash`, `gemini-2.5-flash`, `gemini-2.5-flash-lite`. ⚠️ **QUANDO exatamente ela lança, corrigido em 20/08/2026 (B394)**: `buildLLM` roda **POR JOB**, dentro do request do worker — não "no arranque", como o docblock do adapter chegou a prometer. A falha aparece no **primeiro job depois do deploy**. ✅ E ela **não custa cota do cliente**: o worker do scribe constrói o serviço **antes** de `consumeAiConsult` e do lease, justamente para que erro de configuração NOSSO não debite franquia ALHEIA. ⛔ Quem mudar essa ordem reabre a B394. |
| `ANTHROPIC_MODEL` | **opcional**, só quando `LLM_ADAPTER=anthropic`. Escolhe o modelo do `AnthropicLLMAdapter` (`packages/core/src/adapters/anthropic-llm.ts:116`). ✅ **Sem ela o padrão é `claude-haiku-4-5`** — o padrão foi **TROCADO** (não removido) em 20/08/2026 por decisão do dono, saindo de `claude-opus-4-8`, que era o tier MAIS CARO: **11,7× o `gemini-3.5-flash-lite`** na mesma consulta medida (R$ 0,02328 contra R$ 0,00199, PTAX 5,1862). As três razões da troca: 3× mais barato que o Sonnet, **único com preço já cadastrado em `AiModelPrice`** (sem preço, `costMicros` nasce 0 e a medição fica cega justamente no fallback), e o Sonnet tem preço promocional que vence em **31/08/2026**. ⚠️ **NÃO é simétrica à `GEMINI_MODEL`, e a assimetria é DELIBERADA**: lá o adapter é o PRIMÁRIO e falhar alto é certo; aqui ele é o **fallback da D128**, e fallback que lança por env faltando não existe justamente no dia em que o primário cai. Quem uniformizar os dois quebra um dos dois casos. Acrescentada em 20/08/2026 (**B391**), e **declarada no `globalEnv` do `turbo.json`** desde a **B397** — env fora de lá não entra na chave de cache do turbo. |

**Assistente conversacional (`AssistantPort` — SPEC-ASSISTENTE-IA):**

Port PRÓPRIO, separado do `LLM_ADAPTER` do scribe (D100): os dois podem rodar
em provedores diferentes, e é para isso que port existe. Nenhuma destas envs é
obrigatória — sem chave nenhuma, em dev, o assistente cai no stub e o fluxo
roda; em produção, faltar provedor utilizável é **fail-closed**, não stub.

| Env | Nota |
|---|---|
| `ASSISTANT_DISABLED` | `1` desliga o assistente inteiro (D113). **Precedência sobre todas as outras** — com ela ligada o adapter não é nem instanciado. |
| `ASSISTANT_ADAPTER` | `gemini` \| `anthropic` \| `stub`. Define a **CABEÇA da fila**, não a fila (D128) — provedor não utilizável nunca entra na ordem. Vazio: `gemini` primeiro (chave gratuita, D114). Valor **desconhecido é tratado como ausente**, com aviso no log. 🔴 Nenhum valor produz `deepseek` (D129) — o adapter existe no repo, e a trava é de teste. |
| `ASSISTANT_ANTHROPIC_MODEL` | override de modelo do lado Anthropic. Sem ela: `claude-haiku-4-5`. O padrão FICA porque a Anthropic é o **fallback** da D128, e fallback que lança por env faltando não existe justamente no dia em que o primário cai (B391). |
| `ASSISTANT_GEMINI_MODEL` | 🔴 **OBRIGATÓRIA para usar o Gemini no assistente — não há mais padrão** (mudou em 20/08/2026, B389). O padrão era `gemini-2.0-flash` e ele estava **MORTO**: 404 no `generateContent`, medido por chamada real. Ele foi **REMOVIDO e NÃO substituído** — escolher modelo é escolher custo (a B391 mediu 11,7× entre tiers), e a escolha é do dono, por env, **nunca alias móvel**. ⚠️ **A ausência dela não quebra o produto, e isso é desenho**: sem a env o Gemini deixa de ser `usable` e **nem entra na ordem** (D128, `assistantEnvFlags`), então a fila cai para o próximo provedor e a recusa continua sendo estado de PRODUTO — `buildAssistant` promete que nada ali lança. O construtor também recusa, como defesa em profundidade para quem instanciar o adapter direto. |

| `ASSISTANT_MONTHLY_BUDGET_CENTS` | Teto de gasto da EMPRESA com IA no mês, em centavos (D113). Ausente = sem teto. É o **segundo gate** da porta do assistente, logo depois do kill-switch. ⚠️ **Valor inválido é tratado como AUSENTE, não como zero** — zero significaria "teto zerado" e desligaria o assistente para todo mundo por causa de um erro de digitação, que é a falha mais cara possível aqui. ⚠️ Lida a CADA chamada e não uma vez no módulo: em serverless uma constante de topo congelaria o valor da primeira invocação da instância, e mudar a env exigiria deploy — o oposto de um freio de emergência. ☠️ O gasto NÃO é somado direto de `AiCallUsage`: ele tem RLS por tenant e o runtime é NOBYPASSRLS, então a soma voltaria **zero sem erro** e o gate ficaria sempre aberto. Quem responde é a view `ai_monthly_spend` (**D133**), com cache de 60s. |
| `ASSISTANT_FAB` | 🔴 **Interruptor de ROLLOUT da interface do assistente** (D122). `1` mostra o FAB; ausente ou qualquer outro valor esconde. ⚠️ **Ela NÃO vence o `ASSISTANT_DISABLED`** — com o kill-switch ligado o FAB some mesmo com `ASSISTANT_FAB=1`, e há teste para os dois sentidos (`assistant-exposicao-e-geometria.test.ts`). Quem lê é `apps/web/lib/assistant/exposicao.ts` (`deveMostrarAssistente`), consumido pelo `app/(app)/layout.tsx`. ⚠️ **Até o sprint 4 esta linha dizia que a env "ainda não tem consumidor"** e que só escondia uma maquete. Ganhou consumidor de verdade em 22/08/2026, quando a feature 4.3 entrou — o texto antigo ficou falso e é o tipo de defasagem que faz alguém ligar a env achando que não faz nada. |
| `CRON_SECRET` | 🔴 **Segredo do Vercel Cron da purga das conversas** (B415). A Vercel manda `Authorization: Bearer <valor>` ao chamar `/api/worker/purge-assistant`. ☠️ **A rota FALHA FECHADA**: sem esta env em produção ela responde **401 e não purga nada** — um endpoint que APAGA não pode ficar aberto porque alguém esqueceu de setar uma variável. ⚠️ **Consequência de esquecer**: nada quebra e nada avisa; a conversa simplesmente passa dos 30 dias que a tela promete. Confira com `curl -H "Authorization: Bearer $CRON_SECRET" "$URL/api/worker/purge-assistant?ensaio=1"` — o `ensaio` conta sem apagar. |

⚠️ As chaves são as MESMAS de cima (`ANTHROPIC_API_KEY`, `GEMINI_API_KEYS`) —
o assistente não tem chave própria. Consequência prática: revogar a chave do
Gemini mexe no scribe **e** no assistente.

### A ordem de precedência entre as quatro (AC-8.2.4)

⚠️ **Cada linha acima declarava a sua própria precedência, e nenhuma declarava a
ORDEM.** Quem precisasse saber "o teto esconde o botão?" tinha de ler quatro
células e deduzir. A ordem abaixo foi **exercitada** contra o código em
23/08/2026, não deduzida da leitura — o arquivo que a executa é
`apps/web/test/assistant-precedencia-das-envs.test.ts`.

| # | Env | Onde decide | O que vence |
|---|---|---|---|
| 1 | `ASSISTANT_DISABLED` | rota (gate 1) **e** `deveMostrarAssistente` | **tudo.** O botão some e a rota devolve 503 `disabled` — nem o banco é consultado |
| 2 | `ASSISTANT_MONTHLY_BUDGET_CENTS` | rota (gate 2) | tudo abaixo. 503 `budget_exceeded` |
| 3 | `ASSISTANT_FAB` | só `deveMostrarAssistente` | nada na rota |
| 4 | `ASSISTANT_ADAPTER` | rota (gate 6) | nada — só é consultada depois de tudo autorizado |

☠️ **A ASSIMETRIA ENTRE 1 E 2 É DELIBERADA, e é a linha mais fácil de "consertar"
por engano.** O kill-switch esconde o botão; o teto **não**. Com o teto cruzado o
FAB continua na tela e a pessoa recebe o estado de produto — *"o assistente volta
no dia 1º"* (D113). Esconder o botão aqui trocaria um limite explicado por um
sumiço inexplicado, que é exatamente o que a D113 proíbe ao dizer que teto
atingido é **estado**, nunca silêncio.

⛔ **A `ASSISTANT_FAB` NÃO É FRONTEIRA DE SEGURANÇA.** A rota não a consulta: uma
clínica sem o FAB que chame `/api/assistant/stream` direto é atendida
normalmente. Ela é ROLLOUT de interface (D122). Quem precisar barrar de verdade
usa a `ASSISTANT_DISABLED` (todo mundo) ou a franquia por clínica (D112).

---

## App 2 — `site` (institucional) · Root Directory `apps/site`

O site é enxuto: marketing + formulário de contato. **Não precisa** de banco, auth, Stripe, IA, AWS nem fila.

**Obrigatórias:**

| Env | Valor |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://zymaclinic.com.br` |
| `NEXT_PUBLIC_APP_URL` | `https://dashboard.zymaclinic.com.br` (os CTAs apontam para o app) |

**Formulário de contato (sem elas, o form loga em vez de enviar — o site não quebra):**

| Env | Nota |
|---|---|
| `RESEND_API_KEY` | mesma chave do web |
| `EMAIL_FROM` | remetente verificado no Resend |
| `CONTACT_INBOX_EMAIL` | caixa que recebe o contato; vazio cai em `contato@zymaclinic.com.br` |
| `CONTACT_FORM_SECRET` | **⚠️ setar em produção** (B45): segredo HMAC do anti-spam (tempo-mínimo-de-preenchimento) do formulário de contato. Sem ele o app NÃO quebra — cai num fallback PÚBLICO (está no código) e avisa uma vez —, mas aí o token é forjável e não vale entre instâncias serverless. Valor: string aleatória longa. Já está no `globalPassThroughEnv` do `turbo.json`. |

**Opcionais:** `NEXT_PUBLIC_TERMS_DRAFT=1`, e o mesmo bloco Sentry (`NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ORG/PROJECT/AUTH_TOKEN`).

---

## App 3 — `admin` (backoffice) · Root Directory `apps/admin`

Existe desde o épico do Admin. A lista é deliberadamente **sem nada clínico**:
nunca AWS de áudio, nunca chave de IA de processamento, nunca tabela de
paciente. O `scripts/check-admin-access.mjs` reprova o **lint** se qualquer
arquivo fora de `lib/business-data-access.ts` importar `@repo/db`.

O boot **falha alto** com env obrigatória faltando (`lib/env.ts`, chamado no
`instrumentation.ts`) — nunca vira erro no meio de uma request.

| Env | Valor em produção |
|---|---|
| `DATABASE_URL` | Neon **pooled**, papel `zyma_admin` (BYPASSRLS + GRANT no allowlist) |
| `DIRECT_URL` | Neon **direto**, `zyma_admin` — ver a matriz acima; **não** ponha o owner |
| `ADMIN_BETTER_AUTH_SECRET` | `openssl rand -base64 32`. ⚠️ **NUNCA** o `BETTER_AUTH_SECRET` do web: ele assina a sessão E cifra o segredo do TOTP. O schema recusa <32 chars e os placeholders conhecidos. |
| `ADMIN_BETTER_AUTH_URL` | URL do painel (CSRF e domínio do cookie). Opcional: em dev cai em `http://localhost:3002` |
| `STRIPE_ADMIN_RESTRICTED_KEY` | ⚠️ o schema **recusa qualquer chave live** hoje ("o Admin opera em modo TEST até liberação explícita de produção") e, em produção, exige `rk_` — nunca a secret completa. Levantar essa trava é decisão consciente, não configuração. |
| `ADMIN_AVG_COST_CENTS_PER_CONSULT` | opcional; sem ela o custo de IA aparece como "indisponível", nunca como número inventado |
| `RESEND_API_KEY`, `EMAIL_FROM` | **novas no sprint 3.** Mesma chave e mesmo remetente do web. Sem elas, responder um chamado GRAVA a resposta e o aviso do sino normalmente, mas o e-mail "o suporte respondeu" não sai — em produção isso vira `capturarFalha` (Sentry) em vez de silêncio, porque este é o tipo de e-mail de que ninguém reclama: a clínica só acha que o suporte sumiu. Em dev o conteúdo é logado no terminal. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | **OBRIGATÓRIAS em produção desde 31/08/2026** — backing store do rate-limit (`lib/rate-limit.ts`), sliding window compartilhado entre TODAS as instâncias serverless (fecha a dívida do `Map` em memória, que tinha teto por instância). Credenciais REST de um banco Upstash Redis (free tier serve). Boot falha sem elas em produção. Em dev/test, ausência cai num limitador local em memória (aceitável: processo único) — não precisa cadastrar para rodar local. ⚠️ **Política se o Upstash cair**: teto de ESCRITA (cupom, financeiro, suspensão, resposta de suporte) fica fail-closed — RECUSA, porque permitir ilimitado reabriria o buraco que esta troca fecha; teto de LEITURA fica fail-open com aviso no log — degradação aceitável em vez de travar a tela. |

**Por que o painel manda e-mail agora:** a resposta de suporte é uma transação
só, compartilhada com o web (`packages/db/src/support-reply.ts`), e ela recebe o
ENVIO como porta em vez de embutir o provedor. Quem responde pelo painel dispara
o mesmo e-mail que o web dispararia — com o mesmo template
(`@repo/core/email`), uma cópia só.

**A conta de admin não sai de env:** `pnpm --filter admin admin:create-user`,
que pede a senha oculta e imprime o QR do TOTP. Não há self-signup (D1). ⚠️ Ele
lê o `.env.local` do `apps/admin` — aponte-o para o banco certo antes de rodar,
ou você cria o admin no ambiente errado.

---

## Duas notas que evitam dor de cabeça

- **A Vercel já fornece** `VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA`, `NODE_ENV` — não precisa cadastrar. O código usa o commit sha para marcar a release no Sentry.
- **`UPSTASH_REDIS_REST_URL/TOKEN` deixaram de ser reservados em 31/08/2026** — tanto `apps/admin/lib/rate-limit.ts` quanto `apps/web/lib/rate-limit.ts` os leem de verdade agora (ver as linhas do `web` e do admin acima). Cadastre-os nos DOIS projetos Vercel (`web` e `admin`) antes do deploy: sem eles em produção o boot falha (a env é obrigatória nos dois). Os dois apps podem compartilhar o MESMO banco Upstash — as chaves já são namespaced por prefixo de rota (`cupom:`, `signature:`, `share:` etc.) e não colidem. `WORKER_URL` continua reservado — nenhum código o lê hoje (o worker URL é derivado de `NEXT_PUBLIC_APP_URL`).
- **Não precisa do domínio para subir.** Enquanto o `zymaclinic.com.br` não é comprado, use os `.vercel.app` e ajuste os `NEXT_PUBLIC_*URL` para eles; troque para o domínio real depois, num lugar só (o env).
