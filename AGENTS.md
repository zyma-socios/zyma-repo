# AGENTS.md — Constituição do projeto para agentes de IA

> Este arquivo é lido por QUALQUER agente (Claude, Gemini, Codex, Cursor...)
> no início de toda sessão. CLAUDE.md e GEMINI.md são só ponteiros para cá.
> Mantenha-o ENXUTO: regra que não vale para toda sessão mora nos docs
> específicos abaixo.

## Projeto

- **Produto**: Zyma — prontuário eletrônico com scribe por IA para clínicas
  e consultórios pequenos no Brasil. A consulta é gravada, a IA estrutura a
  nota, o médico revisa e aprova; agenda, financeiro, estoque e documentos
  (receita, atestado, pedido de exame) completam o dia a dia.
- **Stack**: Turborepo + pnpm · Next.js 16.2 (App Router, RSC) · React 19.2 ·
  TypeScript strict · Prisma + PostgreSQL (Neon) com **RLS por tenant** ·
  Better Auth com plugin organization (e uma segunda instância isolada para
  o admin, com 2FA TOTP obrigatório) · Tailwind v4 + `packages/ui` ·
  AWS S3 · QStash · Stripe · Resend · Sentry (com scrubbing de PHI) ·
  Gemini/Anthropic (estruturação) + Deepgram (ASR) · BRy para ICP-Brasil
  (**hoje em mock**) · Vercel.
  Três apps: `apps/web` (dashboard clínico, porta 3000), `apps/site`
  (institucional), `apps/admin` (backoffice, porta 3002).
- **Estado**: beta interno **encerrado** — a triagem B1–B33 foi corrigida e
  mergeada em `dev`. Pendente de go-live (ver bloqueios abaixo).
- **Tipo de projeto**: SaaS/produto próprio · 📱 mobile (o scribe grava pelo
  celular) · 🛒 pagamento (Stripe) · **dado de saúde** — a régua de
  segurança e de PRD roda no piso mais alto, independente do modo da sessão.
  O **modo de trabalho** (minimalista/moderado/full) NÃO mora aqui: é
  perguntado a cada sessão.

## Mapa da documentação (fonte da verdade de cada assunto)

| Assunto | Doc | Nunca |
|---|---|---|
| O quê e por quê (produto) | ⚠️ **não existe PRD do produto.** Só `docs/PRD-ADMIN.md` (painel). As decisões `D*` vivem nas SPECs | re-decidir o que tem `D*` |
| Como, sprints, contratos | `docs/specs/SPEC-*.json` (canônico) + `.md` espelho | divergir do `api_spec`/`data_models` |
| Organização do código | `docs/arquitetura-mvp.md` | import atravessando fronteira de módulo |
| Visual e tokens | `docs/design-system-app.md` + `packages/ui/src/styles/theme.css` | hardcode de cor/espaçamento/fonte |
| Referência de UI | `apps/web` é o padrão-ouro — antes de criar tela, ler a equivalente lá e espelhar estrutura/componentes | criar variante de componente que já existe em `packages/ui` |
| Bugs e correções | `docs/BUGS.md` | corrigir sem classificar contra a SPEC |
| Pipeline e deploy | ⚠️ **não existe `docs/CI-CD.md`.** Deploy é Vercel; envs em `docs/ENVS-POR-APP.md` | migration automática contra produção |
| Setup e operação | `docs/README.md` e `apps/web/README.md` | instrução não testada |
| **Acesso a dado clínico** | `docs/REGRA-ACESSO-DADO-CLINICO.md` — o build fiscaliza | ler `ProntuarioDraft`/`ProntuarioEntry` fora de `apps/web/lib/clinical-access.ts` |
| Estado do deploy e do beta | `docs/CONTEXTO-BETA-DEPLOY.md` · `docs/TRIAGEM-BETA.md` | supor que algo está no ar sem conferir a env |
| Bloqueios de lançamento | `docs/CHECKLIST-LANCAMENTO.md` | anunciar go-live com item vermelho |

## 🔴 Dois bancos Neon desde 07/08/2026. Migration em dev NÃO chega em produção sozinha.

Até 06/08 eram a mesma instância; **07/08 separou** produção para um endpoint
próprio, depois do incidente abaixo. A matriz completa de variável×papel está
em `docs/ENVS-POR-APP.md` — resumo:

| | dev | produção |
|---|---|---|
| Endpoint | `ep-falling-mouse-ac8j4kxb` | `ep-solitary-paper-acgp34ew` |
| Região / PG | sa-east-1 / 17 | sa-east-1 / 17 |
| `zyma_admin` | não existe | existe |
| `PlanPricing` | 6 linhas (Stripe test) | vazio — espera o Stripe live |
| Clínicas/contas | de teste | vazio, como deve ser |

`DIRECT_URL` significa **"sem pooler"**, não "como owner": na Vercel os dois
(`DATABASE_URL`/`DIRECT_URL`) levam o papel restrito; o `neondb_owner` **nunca
sai da máquina**. Os comentários do código que dizem "em dev … em produção"
(`grant-admin-write.sql`, `provision-admin-role.sql`,
`business-data-access.ts`, `check-admin-access.mjs`) falam do **papel**, e
continuam certos — mas hoje o papel também implica banco diferente.

> **06/08/2026, 21:40 — o banco (então único) foi APAGADO.** Um
> `prisma migrate diff` com `--shadow-database-url` apontado para o
> `DIRECT_URL`. `--shadow-database-url` autoriza o Prisma a **resetar** o
> banco apontado: ele dropou tudo, reaplicou as 30 migrations e devolveu o
> diff. 57 tabelas zeradas, incluindo `organization`, `user`, `Patient` e
> `AdminUser`. A janela de restauração do Neon começava **depois** do dano.
> Nada voltou. A separação de bancos do dia seguinte é consequência direta
> disto — não elimina o risco de dropar, só tira a produção da linha de fogo
> de um comando rodado em dev.

Por isso: **toda operação de banco continua sendo tratada como arriscada, em
QUALQUER dos dois.** Não existe "é dado de teste, tudo bem" nem em dev — as
contas QA e o histórico de sondas deste projeto vivem lá. Antes de qualquer
comando que toque schema, conferir se ele pode dropar — e um hook
(`.claude/hooks/bloqueia-reset-de-banco.mjs`) barra `--shadow-database-url`,
`prisma migrate reset` e `prisma db push` antes de executarem, nos dois
bancos igualmente (o hook não distingue).

Para gerar o SQL de uma migration, a forma **offline**, que não conecta em
banco nenhum:

```
prisma migrate diff --from-schema-datamodel <antigo>.prisma \
  --to-schema-datamodel <novo>.prisma --script
```

**Aplicar em dev não aplica em produção.** Migration rodada por
`pnpm --filter @repo/db migrate:deploy` (ou `prisma migrate deploy` direto)
lê o bloco de dev do `packages/db/.env` — produção fica intocada até alguém
rodar o passo manual abaixo. Já aconteceu de duas migrations ficarem
pendentes em produção por dias (B47 e o `searchKey` do sprint 7, ambas
fechadas em 07/08 num único `migrate:prod` — um `migrate deploy` aplica
TUDO que está pendente, não uma migration por vez).

**Rotina para migrar produção** (`packages/db/scripts/migrate-prod.mts` —
único caminho, só sabe rodar `migrate deploy`, exige digitar o host de
destino antes de aplicar):

1. Descomentar o bloco `#Prod` em `packages/db/.env`.
2. `pnpm --filter @repo/db migrate:prod <host>` — o `<host>` é o hostname do
   `DIRECT_URL` de produção sem o domínio (hoje `ep-solitary-paper-acgp34ew`);
   o script imprime o alvo e recusa seguir se o que você digitou não bater.
3. **Comentar o bloco de volta na mesma hora.** Enquanto ativo, tudo que lê
   aquele `.env` fala com produção como `neondb_owner`, fora da RLS.

## Regras para todo agente, toda sessão

1. **Contexto antes de código**: rode a skill `contexto-projeto` — Passo 0
   (modo de trabalho, tipo, workflow) e briefing (≤20 linhas) antes de
   implementar. Divergência doc↔código se REPORTA, nunca se resolve em
   silêncio.
2. **Gates antes de `done`**: o campo `gates` do sprint na SPEC lista o que
   precisa ter rodado e passado. Aqui **toda** feature que toca paciente,
   prontuário, documento, upload ou pagamento sobe `verificar-seguranca`
   para full — não é opcional por modo de sessão. Gate vermelho ou sem
   relatório bloqueia o fechamento. **O relatório é um arquivo**, escrito
   por quem RODOU o gate: `docs/gates/<sprint>-<gate>.md`, com data,
   veredito, o que foi exercido e os achados. O `:` do nome do gate vira
   `-` (`4-verificar-seguranca-full.md`) — `:` é ilegal em nome de arquivo
   no Windows. Relato em conversa não é relatório.
3. **Trabalhe pela SPEC**: implemente a feature designada, com seus casos
   alternativos e acceptance criteria. Escopo fora da SPEC = perguntar antes.
   **Nenhum sprint entra em `review` sem `acceptance_criteria`.** Quem os
   escreve é o `product-manager`, na **abertura** do sprint — antes do coder.
   Coder que receber sprint sem critério **para antes de codar** e chama o
   `product-manager`; `evaluator` que receber sprint sem critério devolve para
   `in_progress` sem avaliar. Critério escrito **depois** da implementação é
   prova mais fraca — descreve o que foi feito, não o que era preciso: se for
   inevitável, nasce marcado com data e motivo, e o `evaluator` o trata como
   tal. Régua para escrever: critério é o que se **roda**, com o resultado
   observável dito; lista em que tudo passa é lista escrita para caber.
4. **Git**: padrão da skill `boas-praticas-git-codigo` — branch própria
   `tipo/spec-ref-slug`, conventional commits, PR pelo template com
   briefing. NUNCA force push; NUNCA commitar segredo. Base é `dev`.
5. **Código**: anatomia de módulos do `docs/arquitetura-mvp.md`; TS strict;
   validação na borda com Zod em `packages/contracts` (o mesmo schema serve
   cliente e servidor); comentários no padrão da skill `documentar-codigo`.
6. **UI**: só tokens do design system; estados completos (loading, vazio,
   erro, sucesso); mobile ~375px verificado; autoauditoria com
   `conserta-design-ruim` + `acessibilidade` antes do PR. Dashboard e painel
   admin passam pela skill `design-dashboards` (blueprint antes de código)
   **uma vez por redesenho de painel, não por sprint**: ela desenha o
   CONJUNTO das telas, e sprint que acrescenta seção a um painel já
   desenhado herda o blueprint em vez de refazê-lo.
7. **Fim de tarefa**: acceptance criteria RODADOS, `progress` da SPEC
   atualizado, docs tocadas se contrato mudou.

## Invariantes clínicas e legais (não se negocia por sprint)

Estas nasceram de decisão registrada e o código as fiscaliza. Quebrar
qualquer uma é bug 🔴, não escolha de implementação.

1. `ProntuarioEntry` só nasce de `approveDraft`, com `contentHash`, e **não
   tem `updatedAt`**. Depois de 30 min ou da assinatura ICP (o que vier
   primeiro), a correção é por **adendo** — que também não se edita nem se
   apaga.
2. Quem aprova é quem conduziu o encontro; quem assina é quem aprovou; quem
   emite documento é quem conduziu. Tudo fail-closed no servidor.
3. Conteúdo clínico só sai de `apps/web/lib/clinical-access.ts` —
   `scripts/check-clinical-access.mjs` **falha o build** se for lido de outro
   lugar. Metadado (existência, data, contagem, `contentHash`) ≠ conteúdo.
4. Prontuário e documento **nunca** são apagados — retenção de 20 anos
   (CFM 1.821/2007). Paciente se **arquiva**; hard delete só quando nada
   está vinculado.
5. Consentimento só é gravado quando o ato consentido aconteceu, com `scope`
   e `termVersion` próprios. Não se registra na trilha um ato que não houve.
6. PDF original nunca é sobrescrito: assinatura escreve em chave nova.
7. O `apps/admin` **não vê dado clínico**. `scripts/check-admin-access.mjs`
   reprova o **lint** (não o build) se qualquer arquivo importar `@repo/db`
   fora de `lib/business-data-access.ts`. Toda tabela nova entra na allowlist.
8. Auditoria do admin é fail-closed: sem `recordAdminAudit`, sem dado.
9. Datas passam por `apps/web/lib/date-format.ts` com fuso da clínica. A
   regra de ESLint proíbe `toLocaleDateString`/`format`/`startOf*` crus em
   `app/**` e `lib/**` — a Vercel roda em UTC e isso já carimbou hora errada
   em documento assinado uma vez (B9).
10. Nada de conteúdo de IA em modo demonstração vira registro aprovado — o
    `DEMO_MARKER` bloqueia `approveSession`.

## Agentes do time

Roster em `.claude/agents/` (15 agentes). Ciclo: `product-manager`
(PRD/SPEC/escopo) → `design`/`design-mobile` → coder conforme
`coder_agent_id` da SPEC (`frontend-developer`, `backend-developer`,
`fullstack-developer`, `node-developer`, `python-developer`,
`ai-developer`, `infra-developer`) → `design-review` (se UI) →
`qa-tester` (roda suítes e cenários de falha) e `security-auditor` (se
auth/pagamento/dado sensível) → `evaluator` (valida acceptance criteria,
cobra os gates e atualiza `progress` — **não roda os gates nem conserta**)
→ `docs-writer` (sync).

## Skills instaladas

Processo: `criar-prd` · `criar-specs` · `contexto-projeto` ·
`design-system-figma` · `criar-design-system` · `design-dashboards` ·
`boas-praticas-git-codigo` · `modular-arquitetura` · `documentar-codigo` ·
`verificar-seguranca` · `testar-sistema` · `corrigir-bugs` · `pentest`
(opt-in) · `configurar-ci-cd` · `consultar-stacks`.
Ecossistema: `conserta-design-ruim` · `acessibilidade` · `anima-ai` ·
`3d-wow` · `copywriting-persuasivo` · `metadata-seo` ·
`arquitetura-software` · `proposta-comercial`.

## Restrições do projeto

- **Orçamento de infra: free tier, com duas exceções conscientes.** Não há
  verba mensal de infraestrutura. Os gastos aceitos são **crédito de IA** e
  **crédito de assinatura ICP-Brasil (BRy)** — os dois em modelo de recarga
  automática, porque são custo variável atrelado a uso clínico real. A
  assinatura médica custa 1,10 crédito por documento, já com os metadados
  (decisão D49). Consequências práticas, não teóricas:
  - Antes de propor serviço novo, confirmar que tem free tier que atende —
    e dizer qual é o teto. Serviço sem free tier precisa de aprovação.
  - **S3**: o free tier são 5 GB por 12 meses. Feature que guarda arquivo
    em volume (ex.: migração de acervo em foto) tem custo real e precisa de
    teto declarado.
  - **Neon**: free tier limita horas de compute. Cron de alta frequência
    acorda o banco — o RUNBOOK do WhatsApp já registra isso.
  - **IA**: preferir Gemini (chave gratuita) ao Anthropic enquanto não
    houver crédito. `LLM_ADAPTER` controla, e o kill-switch tem precedência
    (B7).
  - Rate limit em memória (`Map`) é dívida conhecida; a troca prevista é
    Upstash Redis, que tem free tier.
- **Compliance**: LGPD + dado de saúde (art. 5º, II) · CFM 1.821/2007
  (prontuário, 20 anos) · CFM 2.381/2024 (documento eletrônico) ·
  ICP-Brasil / Lei 14.063/2020 para assinatura.
- **Idioma**: código e identificadores em inglês; comentários, doc, copy de
  interface e mensagem de erro em **pt-BR**.
- **Bloqueios de go-live** (ver `docs/CHECKLIST-LANCAMENTO.md`): política de
  privacidade e termos em rascunho (`NEXT_PUBLIC_TERMS_DRAFT=1`) pendentes
  de revisão jurídica · assinatura ICP em mock (tarja "SEM VALIDADE") ·
  termo de consentimento de gravação com texto placeholder. Consentimento
  colhido sobre placeholder não sustenta base legal.

## Pendências estruturais (não implemente em cima sem checar)

Quatro coisas estão paradas esperando terceiros ou decisão. Agente que
encontrar código relacionado deve REPORTAR, não "consertar" nem construir
em cima achando que é descuido.

| Item | Estado | Espera |
|---|---|---|
| **Assinatura ICP-Brasil** | mock, com tarja "SEM VALIDADE" no PDF | **DESTRAVADA em 31/07/2026** — a BRy respondeu, conta criada, 10 créditos de homologação. Virou o **sprint 7** da SPEC-WEB-SITE. **Continua bloqueando go-live** até aquele sprint fechar: documento assinado por mock é juridicamente nulo. |
| **IA (LLM)** | Gemini com chave gratuita; Anthropic sem crédito | crédito. `LLM_ADAPTER` controla e o kill-switch tem precedência. |
| **Importação de acervo em LOTE** (SPEC-WEB-SITE sprint 3) | **stand-by**, decidido em 30/07/2026 | o ICP. Ver abaixo. |
| **Conta Stripe de produção** (e a permissão da chave do painel) | a config de produção do Stripe está deliberadamente por ÚLTIMO | o cadastro de **CNPJ e pessoa física** que vincula a conta. Decisão do dono, 11/08/2026. Ver abaixo. |

**Por que a importação em lote parou:** migrar acervo existe para justificar
a clínica trocar de sistema. Enquanto o prontuário não tem assinatura com
validade jurídica, migrar o acervo para cá não resolve o problema dela —
ela continua dependendo do papel. Construir o lote agora seria investir na
ponta errada da corrente.

**O que continua de pé:** os sprints 1 e 2 estão mergeados e o caminho de
**foto única** existe (anexar, extrair, revisar, exportar). O stand-by é só
do lote — não desfaça o que está no ar.

**Por que o Stripe de produção ficou por último:** vincular a conta depende
do cadastro de CNPJ e pessoa física, que está em andamento. Até isso fechar,
**nada de produção do Stripe é acionável** — e agente nenhum deve tratar isso
como descuido de configuração nem tentar contornar em código.

⚠️ **O que fica pendurado nessa espera, e quebra em silêncio se for esquecido:**
a **restricted key do painel precisa de `subscriptions.write`**. Ela hoje tem
escrita só em Prices, Products e Subscription Schedules — e `Subscription
Schedules` **não é** `Subscriptions` na matriz do Stripe. **Suspender uma
clínica** (`apps/admin/lib/stripe-admin.ts`) chama `subscriptions.update` para
pausar a cobrança, então a operação **funciona em dev e falha na primeira
suspensão real em produção**. Em dev a chave é a `sk_test_` completa do web
como stand-in, que é justamente o que esconde o problema aqui.

O caminho, quando a conta existir: Dashboard → Developers → API keys → a chave
restrita → **Subscriptions: Write** e **Invoices: Read**. A segunda entrou em
13/08/2026 com a D68: o Financeiro lê FATURAS PAGAS para saber quanto entrou de
verdade — a alternativa (plano × assentos × preço) é o que *deveria* ser cobrado e
ignora inadimplência, cupom e reembolso, que são as três coisas que corroem margem. Confirmar no mesmo passo que ela **não**
ganhou `Customers` nem `Invoices` junto. Depois de mexer, atualizar
`docs/specs/SEGURANCA-ADMIN.md:159-160` e o docblock de `stripe-admin.ts`, que
passariam a mentir. O erro do painel já **nomeia essa permissão** no texto, para
quem estiver de plantão não investigar rede e id de assinatura à toa.

**Antes de descongelar** a importação em lote, revisitar três coisas nesta ordem: o teto de
`ai_imports` (hoje `"unlimited"` em todo plano, e o orçamento é free tier);
a estratégia de storage (guardar original × comprimir × expirar por janela);
e o `pre_requisito_bloqueante` A-1 registrado no sprint 3.
