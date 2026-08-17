# Guia de setup — AWS (S3) e Sentry

> Levantado do código em 24/07. Passo a passo para provisionar o que falta antes do deploy do `web`.

---

# Parte 1 — AWS / S3

## Por que precisa

Storage é onde **todo arquivo do produto** mora. Não é opcional: `buildStorage()` (`apps/web/lib/scribe-services.ts:104`) faz **`throw` em produção** se a AWS não estiver configurada — não cai em stub, quebra. E não é só o áudio: rastreando o uso do `StoragePort`, ele aparece em 15 arquivos.

## Onde é usado (por que "é a gaveta de tudo")

O adapter S3 (`packages/core/src/adapters/s3-storage.ts`) faz upload, download por URL presigned, leitura e delete. Quem consome:

| Fluxo | Arquivo | O que guarda |
|---|---|---|
| Gravação da consulta | `lib/actions/scribe.ts`, `components/scribe/recorder.tsx`, `api/worker/scribe` | áudio (upload presigned pelo navegador → ASR baixa → **apaga** após processar) |
| Documentos | `lib/actions/documents.ts`, `lib/actions/signature.ts` | PDF de receita, atestado, pedido de exame |
| Financeiro | `lib/actions/financeiro.ts` | recibo e anexos de lançamento |
| Exportação clínica | `lib/clinical-export.ts`, `lib/export-package.ts`, `api/worker/export` | o pacote (zip) de portabilidade LGPD |
| Compartilhamento | `lib/actions/share.ts` | o documento que o paciente acessa por link |

Ou seja: sem S3, um médico no beta **não grava consulta, não gera receita/atestado, não exporta e não compartilha**. É o pré-requisito que mais destrava teste.

As operações que o código realmente faz (definem a permissão IAM): `PutObject`, `GetObject`, `DeleteObject`, e URLs presigned (que não exigem permissão extra). KMS só se você ativar SSE-KMS.

## Como pegar — passo a passo no Console AWS

**1. Criar o bucket** (Console → S3 → Create bucket)
- Nome: escolha um (ex.: `zyma-storage-prod`) — vira o `S3_BUCKET_AUDIO`.
- Região: **South America (São Paulo) `sa-east-1`**. Manter o dado em repouso no Brasil ajuda o argumento de LGPD (o armazenamento primário fica no país).
- **Block all public access: LIGADO.** Isto é PHI — o bucket nunca é público. O acesso é sempre por URL presigned de 15 minutos que o app gera; nunca link direto.
- Encryption: pode deixar a padrão (SSE-S3). SSE-KMS é o passo opcional 5.

**2. CORS do bucket** (bucket → Permissions → Cross-origin resource sharing) — **não pule, senão o upload de áudio pelo navegador falha em silêncio.** O gravador sobe o áudio direto do navegador por URL presigned, e isso exige CORS:
```json
[
  {
    "AllowedOrigins": ["https://dashboard.zymaclinic.com.br", "https://SEU-APP.vercel.app"],
    "AllowedMethods": ["PUT", "GET"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 3000
  }
]
```
(Troque pelo domínio real; no beta, use o `.vercel.app` do projeto web.)

**3. Criar o usuário IAM** (Console → IAM → Users → Create user)
- Nome: ex. `zyma-app-prod`. **Sem** acesso ao console (só programático).
- Anexe uma policy inline de **menor privilégio** — só este bucket, só as três ações:
```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
    "Resource": "arn:aws:s3:::zyma-storage-prod/*"
  }]
}
```
(Troque o nome do bucket. O `/*` é nos objetos; se algum dia precisar listar, adiciona `s3:ListBucket` no ARN sem `/*` — hoje o código não lista, então não precisa.)

**4. Gerar as chaves** (o usuário → Security credentials → Create access key → "Application running outside AWS")
- Copia `Access key ID` → `AWS_ACCESS_KEY_ID`.
- Copia `Secret access key` → `AWS_SECRET_ACCESS_KEY`. **Só aparece uma vez** — guarda na hora, direto no env da Vercel.

**5. (Opcional) KMS para criptografia gerenciada** (Console → KMS → Create key)
- Só se quiser SSE-KMS em vez da criptografia padrão do S3. Cria uma chave simétrica, copia o ARN → `S3_KMS_KEY_ARN`, e adiciona `kms:GenerateDataKey` e `kms:Decrypt` (nessa chave) à policy do usuário.
- **Dispensável para o beta** — sem ele o código usa a criptografia padrão do S3. O `.env.example` já trata como opcional.

**6. 🔴 Regras de ciclo de vida** (bucket → Management → Lifecycle rules) — **não é "recomendado": é controle de PHI com dono.**

> ⚠️ Este item dizia **"(Recomendado)"** até 17/08/2026. Deixou de ser
> recomendação porque o gate `testar-sistema:falhas` do sprint 3 da
> `SPEC-PRE-PENTEST` mediu o caso que a torna necessária: se a invocação do
> worker do scribe é **morta pelo runtime** (estouro de `maxDuration`), nada do
> `catch`/`finally` roda e o áudio da consulta **fica no bucket**. O que o apaga
> nesse caminho é esta regra, e mais nada.

- **Prefixo `tmp-audio/`: ✅ ATIVA em produção — confirmada no console pelo dono em 17/08/2026.**
  - Bucket **`zyma-prod-storage`** · regra **`audio-cycle`** · status **Habilitado**
  - Escopo filtrado, prefixo **`tmp-audio/`** · versão atual: Dia 0 (objetos carregados) → **Dia 1: objetos expiram**
  - Carregamentos multipart incompletos: excluídos após **1 dia** · sem limite mínimo/máximo de tamanho
  - ✅ **O prefixo bate com o que produção escreve de verdade**: `tmp-audio/{tenantId}/{sessionId}/{ts}.webm` (`apps/web/lib/actions/scribe.ts:563`). Não era garantido — o achado F7 do mesmo gate encontrou fixtures usando `audio/…`, e regra apontada para o prefixo errado não pega objeto nenhum.
  - ✅ **As duas perguntas que ficaram abertas em 17/08 FECHARAM no mesmo dia, com resposta do dono** (B365 e B366, as duas fechadas em `docs/BUGS.md`): (a) o **versionamento do `zyma-prod-storage` está DESABILITADO** — logo expirar a versão atual apaga o objeto **de verdade**, e o bloco *"Ações de versões desatualizadas"* da regra dizer "Nenhuma ação definida" **não é problema**: não há versão desatualizada para sobreviver ao *delete marker*. ⚠️ **Quem habilitar versionamento neste bucket no futuro reabre exatamente este furo** e precisa acrescentar a expiração de versões desatualizadas à regra `audio-cycle`. (b) **Existe bucket de storage de dev, com as MESMAS configurações** — a cobertura de retenção vale nos dois ambientes, o que satisfaz o *"não existe 'é dado de teste, tudo bem' nem em dev"* do `AGENTS.md`: a voz gravada numa sessão de QA expira pela mesma regra.
- Prefixo de exportação (`exports/` ou o que o pacote usar): expirar em alguns dias. O pacote de portabilidade é PHI e não deve ficar eterno. ⏳ **Ainda pendente** — rastreado no `docs/CHECKLIST-LANCAMENTO.md`.

## Envs a setar (no projeto `web` da Vercel + seu `.env.local`)

```
AWS_REGION=sa-east-1
AWS_ACCESS_KEY_ID=…          (do passo 4)
AWS_SECRET_ACCESS_KEY=…      (do passo 4, segredo)
S3_BUCKET_AUDIO=zyma-storage-prod
S3_KMS_KEY_ARN=…             (opcional, só se fez o passo 5)
```

Só o `web` precisa. O `site` não usa storage.

---

# Parte 2 — Sentry

## Por que precisa

Para **ver os erros que o Dudu e o JV encontrarem** sem depender de print. O Épico 24 já implementou a integração e, importante, o **scrubbing que nunca deixa PHI nem segredo saírem no evento** — então ligar o Sentry não vaza dado de paciente. Sem ele, o app sobe normal; você só fica cego para as falhas.

## Onde é usado

`apps/web/lib/observability.ts` e o `next.config.ts` dos dois apps. As envs (do `.env.example`):
- `NEXT_PUBLIC_SENTRY_DSN` — runtime (navegador e servidor). **Não é segredo** (só permite *escrever* eventos no seu projeto).
- `SENTRY_TRACES_SAMPLE_RATE` — amostragem (`0.05` é um bom começo; worker e webhook sobem para 100% sozinhos).
- `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` — **só no build**, para subir o source map e o stack trace vir legível. **Só o `AUTH_TOKEN` é segredo.**
- `ZYMA_RELEASE` — na Vercel não precisa: o `VERCEL_GIT_COMMIT_SHA` já marca a release.
- `LOG_LEVEL` — `info` em produção.

## Como pegar — passo a passo

**Não rode o wizard do Sentry** (`@sentry/wizard`) — a integração já está feita no código; o wizard sobrescreveria. Você só precisa pegar os valores.

1. Cria conta em **sentry.io** (tier grátis serve).
2. Cria **dois projetos** do tipo **Next.js**: um para o `web`, um para o `site` (ou um só, se quiser tudo junto). Cada projeto tem um **DSN** próprio (Project → Settings → Client Keys (DSN)) → é o `NEXT_PUBLIC_SENTRY_DSN` de cada app.
3. Pega o **slug da organização** (`SENTRY_ORG`) e o **slug do projeto** (`SENTRY_PROJECT`) — aparecem na URL e nas configurações.
4. Cria um **Auth Token** (Settings → Auth Tokens → Create) com escopo de upload de release/source map (algo como `project:releases` + `org:read`) → `SENTRY_AUTH_TOKEN`. Esse é o único segredo.

## Envs a setar

**Projeto `web`:**
```
NEXT_PUBLIC_SENTRY_DSN=…      (DSN do projeto web)
SENTRY_TRACES_SAMPLE_RATE=0.05
SENTRY_ORG=…
SENTRY_PROJECT=…             (o projeto web)
SENTRY_AUTH_TOKEN=…          (segredo)
LOG_LEVEL=info
```

**Projeto `site`:** o mesmo, trocando o `NEXT_PUBLIC_SENTRY_DSN` e o `SENTRY_PROJECT` pelos do projeto site.

---

## Ordem sugerida

1. AWS (bucket + CORS + IAM + chaves) — é o que destrava o teste de verdade.
2. Sentry (conta + DSN + token) — 10 minutos, e você passa a enxergar os bugs do beta.
3. Stripe portal config id — você já pegou.
4. QStash — já veio do JV.

Com esses quatro, o `web` sobe com tudo funcionando para o beta. O que fica de fora (DeepSeek, ICP real, WhatsApp, controlados) continua esperando o advogado ou decisão sua, e não impede o teste.
