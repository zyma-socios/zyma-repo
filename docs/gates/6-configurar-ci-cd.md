# Gate `configurar-ci-cd` — Sprint 6 (SPEC-ADMIN-OPERACAO)

- **Data**: 2026-08-20
- **Responsável**: `infra-developer` (Claude Code)
- **Gatilho**: alvo (b) do pentest (`docs/gates/6-verificar-seguranca-auth.md`
  §3) — o `security-auditor` confirmou, por leitura E pela palavra do dono
  (Build Command da Vercel = `next build` puro, sem lint), que nenhum
  mecanismo garantia o guard de fronteira clínica (`check-admin-access.mjs`,
  invariante 7) antes de um deploy real. DIV6/B37 já registravam a lacuna;
  este gate é a resposta em infra.
- **Branch / commit**: código já mergeado em `dev` local no commit `f49ead8`
  ("merge: CI/CD do sprint 6 — lint e guards de fronteira antes do deploy").
  Pushada para o remoto como `chore/admin-s6-ci-cd` — **ainda não há PR aberto
  nem merge em `origin/dev`/`origin/main`** (`origin/dev` segue em `a5aebbb`).
- **Veredito**: **entregue, com passos de ativação pendentes do dono.** O
  código do pipeline existe, está correto por leitura e a estrutura bate com
  o que o gate do pentest pediu — mas isto não é "concluído" no sentido de já
  estar em produção rodando: falta abrir o PR, ligar branch protection e
  confirmar o Build Command no painel da Vercel. Nenhuma dessas três coisas
  este agente pode fazer sozinho (acesso de painel/GitHub que não tenho).

> **Atualização 20/08/2026, pelo dono, depois deste gate.** Push feito (
> `origin/dev` em `65bde84`, inclui este sprint inteiro). Os outros dois
> itens foram TENTADOS e o resultado muda o veredito de "pendente" para
> "limite conhecido, não pendência aberta":
> - **Branch protection**: criada nos dois formatos do GitHub (Rulesets e
>   Branch protection rules clássicas) — as duas mostram "won't be
>   enforced on this private repository until you move to a GitHub Team
>   or Enterprise organization account". Decisão do dono: **não pagar o
>   upgrade** (orçamento free-tier). Ver `docs/CI-CD.md` §(a) — detalhe
>   completo e atualizado lá; este gate não repete.
> - **Build Command da Vercel**: `apps/web` (já deployado) está com
>   "Override" desligado e o campo vazio — sem Build Command customizado
>   competindo com o `vercel.json` novo. Falta só confirmar no PRÓXIMO
>   deploy (depois do merge) que o log mostra o comando com `lint`. `apps/
>   admin` **ainda não tem projeto na Vercel** (roda só local, fase D4) —
>   este item fica para quando o admin for deployado. Ver `docs/CI-CD.md`
>   §(b) para o detalhe completo.

---

## 1. O que foi exercido/entregue

Arquivos (já no commit `f49ead8`, revisados por leitura nesta sessão):

- `.github/workflows/ci.yml` — dois jobs, disparados em todo PR e em todo
  push para `dev`/`main`:
  - **`guards-e-tipos`**: `pnpm install --frozen-lockfile` → gera o Prisma
    Client (`@repo/db db:generate`) → `pnpm --filter admin lint` →
    `pnpm --filter web lint` → `pnpm --filter admin check-types` →
    `pnpm --filter web check-types`.
  - **`testes`**: mesma instalação → `pnpm --filter admin test` →
    `pnpm --filter web test`.
- `apps/admin/vercel.json` e `apps/web/vercel.json` — cada um propõe
  `"buildCommand": "cd ../.. && pnpm turbo run lint build --filter=<app>"`,
  fazendo o guard rodar **dentro do próprio build da Vercel**, não só no CI.
- `docs/CI-CD.md` — documento de operação já escrito, com runbook de "CI
  vermelho" e a limitação central nomeada (ver §2).

### O que o CI cobre

- **`apps/admin` + `apps/web`**, lint (que embute `check-admin-access.mjs` e
  `check-clinical-access.mjs` — os dois guards das invariantes 7 e 3 do
  AGENTS.md), `check-types` e testes dos dois apps.
- Isto fecha a lacuna que o alvo (b) do pentest apontou no nível de
  **PR/push**: qualquer PR contra `dev`/`main` roda os dois guards antes de
  ser mergeável (assumindo branch protection ligada — §3).

### O que fica de fora, e por quê

- **`apps/site`**: não toca dado clínico nem billing (é vitrine), e o
  `check-types` da raiz reprova ali por um problema ambiental **não
  relacionado** a este gate (**B371**, symlink pendurado do
  `@sentry/nextjs`). Incluir `site` no CI hoje deixaria o pipeline vermelho
  por um motivo que nada tem a ver com o guard clínico — não é o que a
  lacuna B37/DIV6 pedia.
- **`packages/db`**: seu `lint` roda `check-app-write-grants.mts` contra um
  banco real (com fallback `--pular-sem-banco`). Trazer isso para o CI sem
  um banco de CI dedicado é escopo maior do que este gate — já está
  registrado como follow-up 4 em `docs/BUGS.md` (linha do B37/DIV6), sem
  prazo.

---

## 2. A limitação central, sem suavizar

**O `vercel.json` proposto só funciona se o painel da Vercel não tiver um
Build Command customizado escrito por cima.** Pela forma como a Vercel
resolve configuração, um Build Command definido manualmente no painel do
projeto normalmente **tem prioridade** sobre o `vercel.json` do repositório.
O dono confirmou, no próprio gate do pentest (20/08, `6-verificar-seguranca-
auth.md` §3), que o Build Command real hoje **é `next build` puro** — o que
não diz se esse valor está gravado explicitamente no painel (e portanto vai
continuar vencendo o `vercel.json`) ou se é apenas o comportamento padrão sem
nenhuma customização (caso em que o `vercel.json` passa a valer assim que for
mergeado).

Este agente **não tem acesso ao painel da Vercel** nesta sessão — não há
como confirmar qual dos dois cenários é o real. Isto é uma **verificação
manual pendente do dono**, não um detalhe menor: enquanto não for
confirmada, a peça de deploy-time deste gate (a que fecha "o guard roda
mesmo se alguém pular o CI") é uma proposta em código, não uma garantia
operando.

Consequência prática, herdada de `docs/CI-CD.md`: **este CI cobre PR e push,
mas não é, por si só, um gate de deploy.** Sem as duas amarras da seção
seguinte, ainda é possível mergear um PR com o CI vermelho, ou fazer deploy
direto pela Vercel sem passar por PR nenhum — o guard não rodaria em nenhum
dos dois casos.

---

## 3. Passos manuais — só o dono pode fazer

Nenhum destes eu consigo aplicar sozinho (falta de acesso ao painel do
GitHub e da Vercel nesta sessão):

1. **Abrir o PR.** A branch já está pushada como `chore/admin-s6-ci-cd`
   (`origin/chore/admin-s6-ci-cd`); `origin/dev` ainda está em `a5aebbb`,
   sem este código. Falta abrir o PR de `chore/admin-s6-ci-cd` para `dev`
   (e, na sequência normal do fluxo do repo, `dev` para `main`) e mergear.
2. **Configurar branch protection no GitHub** — Settings → Branches → regra
   para `main` (e idealmente `dev`) → "Require status checks to pass before
   merging" → marcar `guards-e-tipos` e `testes` (os dois jobs de
   `ci.yml`) como obrigatórios. Sem isto, o CI roda mas um PR pode ser
   mergeado mesmo com ele vermelho — vira sinal ignorável, não trava.
3. **Confirmar/ajustar o Build Command no painel da Vercel, para os dois
   apps (`admin` e `web`)** — conforme §2: verificar se há um Build Command
   customizado gravado no painel de cada projeto. Se houver, ou apagar (para
   a Vercel usar o `vercel.json` do repo) ou substituir manualmente pelo
   mesmo comando (`cd ../.. && pnpm turbo run lint build --filter=<app>`).
   A primeira validação real, de qualquer forma, é olhar o log do preview
   deploy do próprio PR antes de mergear para `main`.

---

## 4. O que este gate NÃO fez

- Não reimplementou nem alterou `.github/workflows/ci.yml`,
  `apps/admin/vercel.json`, `apps/web/vercel.json` ou `docs/CI-CD.md` — o
  código já existia, mergeado em `dev` local, de uma sessão anterior. Este
  gate é o relatório formal que faltava, não uma nova rodada de
  implementação.
- Não configurou branch protection nem tocou o painel da Vercel — sem
  acesso nesta sessão, e é decisão/ação exclusiva do dono de qualquer forma
  (mudança de conta/segurança de plataforma).
- Não abriu o PR — decisão do dono sobre quando promover a branch.

---

## 5. Definition of done deste gate

- [x] Pipeline mínimo (lint + check-types + testes) existe e roda em todo
      PR/push, cobrindo os dois guards de fronteira clínica.
- [x] Proposta de deploy-time (`vercel.json`) escrita e documentada, com a
      limitação nomeada sem suavizar.
- [x] Custo: nenhum — GitHub Actions no plano gratuito de minutos do repo,
      sem serviço novo contratado.
- [x] Runbook de operação (`docs/CI-CD.md`) escrito antes deste gate.
- [ ] Rollback testado — não se aplica a este gate (não é deploy de app,
      é pipeline; reverter é `git revert` do commit do workflow).
- [ ] Branch protection ativa — pendente do dono (§3.2).
- [ ] Build Command da Vercel confirmado em produção — pendente do dono
      (§3.3), é a lacuna central deste gate.

**Veredito final**: entregue, com passos de ativação pendentes do dono — não
concluído no sentido de já estar em produção rodando.
