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
| **Onde cada doc mora** | `docs/ESTRUTURA.md` — raiz = vivo · `sessoes/` efêmero · `anexos/` html+pdf · `gates/` trilha | criar arquivo novo de contexto no fechamento em vez de escrever no Estado atual |

## Composição (que normas regem este projeto)

> Registrada em 17/08/2026 pelo seletor da skill `normas`. As superfícies
> foram derivadas do código (`apps/site` 6 páginas · `apps/web` com login ·
> `apps/admin` · rotas de API · scribe e assistente com entrada em linguagem
> natural · Stripe), não declaradas de memória.

```
Composição: estado=existente-com-doc · regime=pessoal · preset=livre · visibilidade=aberta
Ativas: [inst★2, dash, admin, api, bot] · Módulo: [billing] · Planejadas: []
Classe: A+B · Normas: NR-02 v1.0 · NR-03 v1.0 · NR-04 v1.0 · NR-06 v1.0 ·
        NR-07 v1.0 · NR-08 v1.0 · ISO-SEG v1.0 · ISO-LGPD v1.0 ·
        ISO-A11Y v1.0 · ISO-PERF v1.0 · ISO-OPS v1.0 · ISO-ENTREGA v1.0
        (todas com vigência 13/08/2026)
Aprovações: []
```

**De onde sai cada superfície**

| Superfície | Onde vive | Norma | Por quê |
|---|---|---|---|
| `inst` ★2 | `apps/site` | NR-02 | 6 páginas (home, sobre, planos, contato, privacidade, termos) = classe **INST-Vitrine**. ★2 liga `reduced-motion` como [DEVE] em tudo que anima |
| `dash` | `apps/web` | NR-03 | área logada de usuário final — a fronteira dash×admin é **quem opera**, e aqui quem opera é a clínica |
| `admin` | `apps/admin` | NR-04 | painel interno, quem opera é o dono do produto. Toda ação administrativa entra na trilha de auditoria |
| `api` | rotas de API | NR-06 | inclui o webhook cru do Stripe |
| `bot` | scribe + assistente IA | NR-08 | **entrada em linguagem natural** — é a superfície que se esconde dentro de outra e passa batido |
| `billing` | Stripe | NR-06 + NR-07 | módulo, não superfície: ativa o ciclo de vida da assinatura (preço no servidor, conciliação, dunning) |

**Classe A+B — as duas, não uma escada.** `A` = dado sensível (prontuário,
ditado clínico); `B` = dinheiro (assinatura). São eixos ortogonais e o grau
de cada ISO pega o requisito mais alto entre eles. E as **4 defesas** da
`integrar-servicos` (assinatura verificada, idempotência nos dois sentidos,
evento cru gravado, replay possível) valem por haver dinheiro —
independentemente da classe de dado, em qualquer modo de trabalho.

**`estado=existente-com-doc` é o que impede a adoção de virar mutirão**: a
norma aplica ao **trabalho novo**, imediatamente; ao que já existe, por
vigência — na próxima revalidação (W6) ou numa feature grande, com o prazo
de adequação anotado como dívida no `BUGS.md`. **Não** saia auditando o
projeto inteiro contra as 12 normas hoje.

## Estado atual  <!-- substituído ao fim de cada sprint pelo gate sincronizar-docs -->

> Instantâneo, não histórico. Log de bug mora em `docs/BUGS.md`. Esta seção
> responde: "o que a sessão anterior já sabia e eu não deveria reperguntar?"
> — **substitua, nunca acumule.**
>
> Atualizada em 17/08/2026, ao fim da sessão do **sprint 3 da
> `SPEC-PRE-PENTEST`** (franquia de IA como feature + retry do scribe), depois da
> **segunda** passada do `sincronizar-docs`.

- **Sprint 3 da `SPEC-PRE-PENTEST`**: **cinco gates passaram**
  (`docs/gates/3-*.md`), 9 acceptance criteria exercidos com mutação nomeada E
  rodada, e **cinco** achados nasceram e morreram na execução — F1 (orçamento de
  tempo do worker), F2 (reentrega derrubando sessão PRONTA), F4 (órfão de PHI), o
  canal do toast, e ☠️ **o código cru `franquia_ia_esgotada` chegando ao médico no
  fim da gravação**. ✅ **O F3 entrou depois dos gates, autorizado pelo dono** — o
  lease de `apps/web/lib/scribe-lease.ts` fecha a **B357**.
  ✅ **`progress: done`, e este `done` É APROVAÇÃO DO `evaluator`, por avaliação**
  — ao contrário do sprint 2, que fechou por **decisão do dono**. A distinção é o
  que o sprint 2 ensinou e fica escrita nos dois lugares. Os 9 critérios rodados
  com **20 mutações** (árvore conferida por md5 a cada volta), e o `evaluator`
  exerceu por conta própria o **lease do F3**, que nenhum gate de teste viu.
  Veredito em `sprints[2].avaliacao_do_evaluator`. ⚠️ Dali nascem **B370** (`limit
  === null` é redundante em runtime, e o docblock a defende como load-bearing),
  **B371** (`check-types` da raiz reprova) e **B372** (`zonedNextMonthStart` sem
  guarda, segundo ponto com a forma da D80).
- **Antes dele**: sprints 1 e 2 mergeados em `dev`. ⚠️ O 2 fechou por **DECISÃO
  DO DONO, não por aprovação do `evaluator`** (ele reprovou três vezes) — importa
  porque `done` que parece veredito e não é vira a afirmação falsa do
  B100/B70/B336. Dele seguem valendo `saoPauloMonthStartUtc` **sem guarda**
  (**D80**) e `check-fuso.mjs` com **6 furos medidos**.
  **Outros**: `SPEC-ADMIN-OPERACAO` 12 e 13 `in_progress` · 6 (pentest do painel)
  `pending`, que é o que esta SPEC existe para destravar · 11 `archived`.
- **Árvore**: branch **`feat/pre-pentest-s3-franquia-e-retry`**, **no mesmo commit
  que `dev`** (`4826b1d`) — **todo o sprint 3 está na árvore de trabalho, NÃO
  COMMITADO**; `dev` local está 93 commits à frente de `origin/dev`. ⚠️ Quem
  commitar inclui `AGENTS.md`, os dois arquivos da SPEC, `docs/BUGS.md`,
  `docs/BUGS-ABERTOS.md`, `docs/guia-setup-aws-sentry.md`,
  `docs/CHECKLIST-LANCAMENTO.md` e os cinco `docs/gates/3-*.md` — o sprint 2
  registrou 33 linhas de `Estado atual` que ficaram sem commit.
- **Suítes no fechamento**: `web` **52 (51+1 skipped) · 541 (535+6)** · `core`
  45/584 · `contracts` 22/488 · `admin` 71/1204 · `db` 26 (+104 skipped) · `ui`
  92. **`pnpm lint --force` 7/7 com 0 cached**, `check-fuso` ✓,
  `check-clinical-access` ✓. ⚠️ **`pnpm check-types` da raiz REPROVA**: 6 de 8,
  `site#check-types` falha por `@sentry/nextjs` com symlink pendurado —
  ambiental, anterior ao sprint (**B371**). Limpo em `web`, `core`, `contracts`,
  `admin`. Números menores circulam nos gates e na 1ª passada do
  `sincronizar-docs`: instantes de uma árvore que se moveu, não erro.
- ☠️ **Duas armadilhas de medição, e as duas mordem quem está com pressa:**
  (1) **número medido enquanto outro agente edita a árvore não é número** — mordeu
  três agentes aqui (suíte "não-determinística" que era mutação concorrente;
  `check-types` vermelho falso; contraste 21:1 em tudo porque a aba estava numa
  rota 404 sem CSS). Remédios: árvore estável antes de medir (`*.mutbkp` vazio +
  `md5sum` com intervalo) e **sentinela de bancada** (abortar se um token conhecido
  não resolver). A direção perigosa é o **verde falso**.
  (2) ☠️ **"limpo" sem dizer EM QUÊ é afirmação de escopo — e escopo não declarado
  vira escopo inteiro na cabeça de quem lê.** O `sincronizar-docs` rodou
  `check-types` em três pacotes e publicou "check-types limpo" como se fosse do
  monorepo; a raiz reprovava (**B371**). **Todo número de trava sai com o escopo
  colado nele**, e `pnpm lint` 7/7 vindo do cache não é medição — use `--force`.
- ☠️ **Travar o MECANISMO, não o PALPITE.** O `ASR_TIMEOUT_SECONDS` foi a 150 e
  **voltou a 90 sem uma linha de teste tocada**, porque a trava do adapter afirma
  que o teto existe e é finito (`maxRetries: 0`), nunca o valor. O orçamento do
  worker é 280s: com 150 a 2ª tentativa nem inicia. ⚠️ **A dívida permanece** —
  ninguém cronometrou uma transcrição real de 30–40 min (**B363**, antes do
  sprint 6).
- ✅ **Retenção de áudio no S3: RESOLVIDA, não pergunte de novo.** Regra
  `audio-cycle` ativa no `zyma-prod-storage`, prefixo `tmp-audio/`, expira em 1
  dia; **versionamento desabilitado** (apaga de verdade) e **há bucket de dev com
  as mesmas configurações**. Registrada como **controle de PHI com dono** no guia
  da AWS e no `CHECKLIST-LANCAMENTO.md`.
- **Em aberto**: de **298** IDs no `docs/BUGS.md`, **40 abertos com você** e
  **2 bloqueados esperando terceiro** — B25 (templates de WhatsApp na Meta) e B80
  (chave restrita do Stripe, depende do CNPJ). As linhas do sprint 3 são
  **B357–B369**; **B357, B365 e B366 fecharam**.
- **Ferramental em `.claude/`**: `sessao.py` (`--status`), `verificar_projeto.py`,
  `bugs_abertos.py`, `spec_audit.py`. ⚠️ **`docs/BUGS-ABERTOS.md` é GERADO, nunca
  editado à mão** (`python .claude/bugs_abertos.py docs/BUGS.md -o
  docs/BUGS-ABERTOS.md`) — já esteve errado por **57 unidades** por ser mantido à
  mão. Os hooks da trava de sessão estão MESCLADOS no `.claude/settings.json`, ao
  lado do `bloqueia-reset-de-banco.mjs`. **Editar arquivo exige rodar o `painel`
  antes.**
- **Regra de processo RECUSADA pelo dono** ("não vale a pena"): exigir que número
  em relatório venha com o comando que o produz. **Sem regra, o remédio é medir
  antes de escrever, e não há mecanismo guardando isso.**
- **Não repetir**:
  - ☠️ **Lista de endereços num prompt é PISTA, nunca INVENTÁRIO — ela FECHA a
    busca sem avisar.** Caso de 17/08: o prompt listou três lugares onde
    `franquia_ia_esgotada` apareceria; **quatro agentes** trabalharam pela lista e
    **nenhum dos três era o que importava** (o vazamento estava em
    `components/scribe/recorder.tsx`). Pior: o `sincronizar-docs` conferiu os
    mesmos três e **registrou a afirmação como falsa** — correção que quase
    enterrou o defeito. **A pergunta certa é "QUEM MAIS PRODUZ ESTE CÓDIGO DE
    ERRO?"**, e ela é um `grep` pela constante. ⚠️ **Prova parcial não sustenta
    afirmação total** — vale em dobro para corrigir registro, que afirma sobre o
    repositório inteiro. Irmã da armadilha de escopo do B371.
  - ☠️ **Nesta base, trava por varredura de texto cobre GRAFIA, não
    COMPORTAMENTO** — o `check-fuso.mjs` é a prova, com 6 furos declarados no
    próprio script. Quem propuser trava nova por `grep` **declara os furos no
    primeiro dia ou não a propõe**. Caso concreto: o `check-audit-actions.mjs`
    (`auditLog.create` × `AuditActionSchema`, ligado ao lint) foi **avaliado e
    RECUSADO em 17/08** — **não o reproponha**. Consequência aceita e escrita:
    typo em nome de ação entra na trilha sem ninguém reclamar; manter a lista é
    **convenção, não mecanismo**, e isso está dito no próprio
    `packages/contracts/src/audit.ts`. Ver **B368**.
  - ☠️ **Não mexer nas duas escolhas do lease do scribe**, as duas com a razão
    escrita nos arquivos: (a) o perdedor devolve **409, não 200** — 200 é "feito"
    (é o F2) e encerraria a mensagem no QStash, deixando o rascunho **encalhar**
    na janela de ~60s entre a morte do worker (300s) e o TTL (360s); (b) o
    **fail-open** de `scribe-lease.ts` fica aberto — o lease é guarda de **custo**,
    não invariante de segurança, e falhar fechado trocaria "pagar duas vezes" por
    "perder a consulta e deixar PHI no bucket".
  - ☠️ **Não propor teste de banco atrás de `RUN_DB_TESTS=1`** para o SQL do
    lease. **Avaliado e RECUSADO em 17/08**: `packages/db` já tem **104 testes
    skipped**, e teste que ninguém roda é **cobertura cega**. A lacuna fica
    **nomeada** (**B369**) — quem mexer naquele SQL precisa saber que os 10 casos
    verdes não cobrem MVCC nem travamento de linha.
  - Não preencher `gates` retroativamente no `SPEC-admin.json` nem no
    `SPEC-CORRECOES-BETA.json` (os dois 7/7 `done`) — gate em sprint encerrado é
    inventar controle que não rodou. Os dois já carregam o `aviso_de_leitura`
    dizendo que estão sem gates e que **não são modelo de referência**; o achado
    do `spec_audit` sobre eles é **esperado**. Não abra bug, não conserte.
  - Não taggear as SPECs antigas com `@spec:AC-…` de uma vez (o `spec_audit`
    tolera legado); não substituir o `.claude/settings.json` (acumula hooks de
    donos diferentes — mudança ali é **MERGE**); não reescrever os 65 status
    `fechado` antigos para `verificado` nem classificar a coluna Tipo das 278
    linhas antigas (vocabulário novo vale daqui para frente).
  - Não "consertar" `apps/web/app/api/deepgram/token/route.ts:33`, que devolve o
    código de franquia num **402**: ela **não tem consumidor no app**, e código
    estável em 402 é design correto de API. Deliberado, 17/08.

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
