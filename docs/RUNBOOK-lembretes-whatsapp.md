# Runbook — Lembretes de consulta por WhatsApp (B25)

O código dos lembretes (regra de disparo, sweeper, conversa/webhook) já está pronto e
testado. Ele **não dispara** até três coisas serem ligadas — todas de infra/negócio, fora
do código. Este runbook versiona o que antes vivia só num comentário.

## Como funciona

- Um **QStash Schedule** chama `POST /api/worker/whatsapp-sweep` a cada 30 min (o endpoint já
  verifica a assinatura do QStash). Funciona em **qualquer plano da Vercel** (o Vercel Cron do
  Hobby só roda 1×/dia, insuficiente).
- O sweeper varre a agenda de cada clínica e enfileira um job por consulta devida
  (lembrete 24h/2h + acompanhamento pós-consulta), respeitando opt-in de contato (LGPD),
  assinatura ativa e a janela de `REMINDER_WINDOW_MIN` (60 min).
- O worker de disparo (`/api/worker/whatsapp`) envia o template pela conta certa.

O intervalo (30 min) é MENOR que a janela (60 min) de propósito: sem isso um lembrete cairia
entre duas passadas e nunca sairia.

## Custo (Neon)

- **Com a feature desligada: zero.** O sweeper checa `whatsappRemindersEnabled` ANTES de
  qualquer query e retorna na hora — o cron só bate um `200` vazio, não toca o banco.
- **Com a feature ligada:** cada passada faz ~1 query para listar clínicas + ~2 por clínica na
  janela. O volume de dados é pequeno; o que pesa no Neon é **manter o compute acordado** (o
  banco dorme após ~5 min ocioso e cada passada o acorda). Mitigações:
  - Cadência de 30 min (padrão) em vez de 15 → metade das passadas.
  - Restringir o horário: `SWEEP_CRON="0,30 6-22 * * *"` deixa o banco dormir de madrugada.

## Passos para ligar (todos do seu lado)

1. **WhatsApp Business (Meta)** — conta configurada e as envs na Vercel:
   - `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`.
2. **Templates aprovados pela Meta** — hoje os nomes são placeholders (`..._PENDENTE`).
   Registre no WhatsApp Manager, aguarde a aprovação (dias) e aponte:
   - `WHATSAPP_TEMPLATE_LEMBRETE_24H`, `WHATSAPP_TEMPLATE_LEMBRETE_2H`,
     `WHATSAPP_TEMPLATE_FOLLOWUP`. **Sem template aprovado, nada é enviado** — o gargalo real.
3. **Ligar a feature** — `NEXT_PUBLIC_FEATURE_WHATSAPP_REMINDERS=1`.
   - É `NEXT_PUBLIC_` (inlined no build): **exige um redeploy** para valer.
4. **Criar o schedule do QStash** (versionado). É o ÚLTIMO passo — só depois dos templates
   aprovados e da flag ligada; antes disso o schedule não faz nada útil.

   `QSTASH_TOKEN` e `NEXT_PUBLIC_APP_URL` aqui são valores de **produção** (o QStash não
   alcança `localhost`), passados na hora de rodar — **não** vão no `.env.local`. Da raiz do
   repo:

   ```bash
   # bash / Linux / macOS
   QSTASH_TOKEN=... NEXT_PUBLIC_APP_URL=https://app.zymaclinic.com.br pnpm --filter web whatsapp:schedule
   ```
   ```powershell
   # Windows PowerShell
   $env:QSTASH_TOKEN="..."; $env:NEXT_PUBLIC_APP_URL="https://app.zymaclinic.com.br"; pnpm --filter web whatsapp:schedule
   ```

   Idempotente: rodar de novo não duplica. Para restringir o horário (poupar compute do Neon),
   passe o cron como argumento — ex.: `... pnpm --filter web whatsapp:schedule "0,30 6-22 * * *"`
   (a cada 30 min, só das 6h às 22h).

## Verificação

- Console do QStash → Schedules: a entrada `.../api/worker/whatsapp-sweep` deve aparecer.
- Sem a feature ligada, o endpoint responde `{ ok: true, disabled: true }` (não faz nada) —
  seguro deixar o schedule antes de ligar a env.
- Com opt-in de contato num paciente de teste e uma consulta na janela, a passada enfileira o
  job (resposta `{ ok: true, enfileirados: N }`).
