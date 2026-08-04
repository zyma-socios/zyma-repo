# Variáveis de ambiente por app (para a Vercel)

> Fonte: `.env.example` (a verdade do repo) + varredura do `process.env` em cada app, 24/07.
> Regra de ouro: **segredo vai no painel da Vercel, por projeto — nunca no git.** O `.env.local` é só a sua máquina.
> Cada app é um **projeto Vercel separado**, com o Root Directory apontando para a pasta do app.

---

## Antes do primeiro deploy (ordem importa)

1. **Banco de produção no Neon** — um banco separado do dev. Rode as migrations nele: `prisma migrate deploy` (nunca `db push`). O baseline reconstruído no Épico 15 garante que isso reproduz o schema.
2. **Papel `app_user` sem BYPASSRLS** provisionado no banco de produção (o `DATABASE_URL` usa ele; o `DIRECT_URL` usa o owner só para migrar).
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
| `RESEND_API_KEY`, `EMAIL_FROM` | e-mail transacional não sai (loga no servidor) |

**Opcionais / flags:**

| Env | Nota |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | login com Google; sem elas o botão dá erro amigável |
| `SIGNATURE_ADAPTER=mock` | ICP; `bry` + `BRY_CLIENT_ID/SECRET/BRY_ENV` quando a BRy entrar |
| `NEXT_PUBLIC_TERMS_DRAFT=1` | mantém o banner "versão preliminar" até o Dudu aprovar |
| `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_TRACES_SAMPLE_RATE`, `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN`, `LOG_LEVEL` | observabilidade (só `SENTRY_AUTH_TOKEN` é segredo) |
| `GEMINI_API_KEYS` | só se `LLM_ADAPTER=gemini` |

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

## App 3 — `admin` (a construir)

Ainda não existe. Quando construirmos, a lista dele será um **subconjunto do web** e deliberadamente **sem nada clínico**: banco (cliente base, cross-tenant), auth próprio de admin, e leitura de assinatura/uso/custo. Nunca AWS de áudio, nunca chave de IA de processamento, nunca tabela de paciente. Fecho a lista dele no épico do Admin.

---

## Duas notas que evitam dor de cabeça

- **A Vercel já fornece** `VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA`, `NODE_ENV` — não precisa cadastrar. O código usa o commit sha para marcar a release no Sentry.
- **`UPSTASH_REDIS_REST_URL/TOKEN` e `WORKER_URL` estão no `.env.example`/`turbo.json` mas nenhum código os lê hoje** (o Redis não é usado; o worker URL é derivado de `NEXT_PUBLIC_APP_URL`). Não precisa cadastrar nem cobrar do JV — são reservados/legado.
- **Não precisa do domínio para subir.** Enquanto o `zymaclinic.com.br` não é comprado, use os `.vercel.app` e ajuste os `NEXT_PUBLIC_*URL` para eles; troque para o domínio real depois, num lugar só (o env).
