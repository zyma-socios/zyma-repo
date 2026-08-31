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
  Gemini/Anthropic (estruturação) + Deepgram (ASR) · **Certillion** para
  ICP-Brasil (**hoje em mock**; o fornecedor deixou de ser a BRy — ver
  `docs/specs/SPEC-ICP-CERTILLION.json`, D50) · Vercel.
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
| O jargão das travas (`COBERTAS`, âncora anti-vácuo, vermelho de asserção…) | a seção **Vocabulário das travas**, neste arquivo | reinventar um termo que já tem nome, ou usar um sem ler o que ele exige |
| Visual e tokens | `docs/design-system-app.md` + `packages/ui/src/styles/theme.css` | hardcode de cor/espaçamento/fonte |
| Referência de UI | `apps/web` é o padrão-ouro — antes de criar tela, ler a equivalente lá e espelhar estrutura/componentes | criar variante de componente que já existe em `packages/ui` |
| Bugs e correções | `docs/BUGS.md` é a FONTE; `docs/BUGS-ABERTOS.md` é extrato **gerado** dele (`python .claude/bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md`) — regenere depois de gate ou triagem | corrigir sem classificar contra a SPEC · **editar o `BUGS-ABERTOS.md` à mão** (é gerado: a edição some na próxima regeneração) · republicar contagem de bug em outro doc |
| **Custo e duração do scribe** | `docs/analise-pipeline-scribe-custo-e-duracao.md` — ✅ **DECIDIDO pelo dono em 20/08/2026**: manter o par Deepgram+Gemini (por resiliência e artefato clínico, **não** por custo), guarda de duração com aviso antes de cortar, e o Deepgram estimado em **95-98% do custo** de uma consulta | ⚠️ **repetir o argumento de custo contra fundir** — ele estava INVERTIDO e foi corrigido no doc: o Gemini transcreveria ~11,6× mais barato. Reabrir exige fato novo, não argumento novo |
| Pipeline e deploy | `docs/CI-CD.md` (desde 20/08/2026 — `.github/workflows/ci.yml` roda lint+guards+check-types de `admin`/`web`/`site`, os guards da raiz, e os testes de `admin`, `web`, `@repo/core`, `@repo/contracts` e `@repo/db` em PR e push; **desde 29/08/2026 com um `postgres:17` no runner e `RUN_DB_TESTS=1`**, exceto o `admin`; deploy continua Vercel, envs em `docs/ENVS-POR-APP.md`) | supor que o CI é gate de deploy sem checar branch protection — ver a limitação PR-time × deploy-time no próprio doc · supor que `pnpm test` local equivale ao CI: **sem `RUN_DB_TESTS=1` os casos de banco de `@repo/db` ficam `skipped` em silêncio** |
| Setup e operação | `docs/README.md` e `apps/web/README.md` | instrução não testada |
| **Acesso a dado clínico** | `docs/REGRA-ACESSO-DADO-CLINICO.md` — o build fiscaliza | ler `ProntuarioDraft`/`ProntuarioEntry` fora de `apps/web/lib/clinical-access.ts` |
| **Assinatura ICP-Brasil** | `docs/specs/SPEC-ICP-CERTILLION.json` (decisões **D50–D83** — ⚠️ a faixa colide com a `SPEC-ADMIN-OPERACAO`, **cite sempre a SPEC junto do `D*`**) + `docs/certillion/` — kit oficial do fornecedor, instalado em 24/08/2026: **regras R1–R16** em `certillion-skill.md`, contrato em `certillion-openapi.yaml`, códigos de erro em `certillion-troubleshooting.md`. **Ler as R1–R16 antes de tocar no adapter** | tratar o kit como regra do projeto — é doc de TERCEIRO, e onde ele diverge de um `D*`, o `D*` vence · encadear upload→assinar→baixar num método só (R2: é a causa nº 1 de cobrança dobrada) · supor que existe sandbox (não existe: toda assinatura é real e cobrada) |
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
> — **substitua, nunca acumule.** (O "Não repetir" do fim é a exceção: ali moram
> regras permanentes, que só saem quando o motivo delas deixa de valer.)
>
> Substituído na **virada de 30 para 31/08/2026** pelo `sincronizar-docs`, no
> fechamento do **sprint 5 da `SPEC-ICP-CERTILLION`** ("Controle de custo") — a
> versão anterior descrevia o sprint 4 fechado e mergeado. A narrativa fica nas
> `decisoes` da SPEC (**D85–D88**), em `sprints[4].gates_executados` (10
> registros, cada um com o commit em `contra`) e nos **7 relatórios** de
> `docs/gates/icp-certillion-5-*`.
>
> ⛔ **O `progress` deste sprint NÃO foi tocado por este gate** — quem escreve
> `progress`/`done` é o `evaluator`, e ele roda DEPOIS desta conciliação.

- 🔴 **A DATA ANUNCIADA PARA O DONO PERDER ACESSO A ESTA FERRAMENTA (25/08/2026)
  JÁ PASSOU, e ele seguiu operando** — dispensou criteria em 27/08 e 29/08,
  autorizou o push em 28/08 e tomou seis decisões em 30/08. 🙋 **O horizonte novo
  não foi dito, e ninguém deve supor um.** O que NÃO depende da data e continua
  valendo: quem continuar terá **só estes arquivos** — nem ele ao lado, nem
  histórico de conversa. Consequência prática: **o que não estiver escrito aqui
  ou numa SPEC não existe.**
- ✅ **AS TRÊS PRÉ-CONDIÇÕES DO SPRINT FORAM DISCUTIDAS COM O DONO ANTES DE
  QUALQUER CÓDIGO**, como o prompt exigia — e é por isso que este sprint não
  repetiu o padrão dos anteriores: **(1) a Q2 foi RESPONDIDA** (teto mensal
  **SOLO 200 · CLINICA 700 · PRO 1.500**), e o sprint saiu de `bloqueado`;
  **(2) quatro invariantes (INV-1 a INV-4) foram aprovadas ANTES dos criteria** —
  a INV-4 é a que mais custa esquecer: *consumo é o ato cobrado, linhas de
  `SignatureAttempt` com `transactionId` no mês, no fuso da clínica, **nunca**
  contagem por status* (B453/M15); **(3) os gates foram AMPLIADOS** com
  `acessibilidade` e `testar-sistema:discriminacao`.
- 🟢 **OS CINCO GATES FECHARAM TODOS VERDES**, e o placar por rodada está nos 10
  registros de `sprints[4].gates_executados`: `testar-sistema:features` r1 e r2
  (**16 🟢 · 1 ⏸️** nas duas) · `verificar-seguranca` r1 🟢 **com o S1 🟡** → r2
  🟢 **com o S1 FECHADO** · `testar-sistema:discriminacao` **r1 🔴 (81,5%, 5
  sobreviventes) → r2 🟢 100% (30/30)** · `conserta-design-ruim` e
  `acessibilidade` r1 🟢, **herdados na r2 por IDENTIDADE GIT**. ⏸️ O único item
  não medido por máquina é o **`AC-5.2.9:manual`** (375px, percurso de teclado e
  leitor de tela em rota autenticada) — 🙋 **é humano e continua pendente**.
- ✅ **O QUE FICOU IMPLEMENTADO** (commits `479b7b4`..`5320b95`): **5.1** — teto
  por plano atravessando as três camadas (`ENTITLEMENT_KEYS`/`PLAN_ENTITLEMENT_SEED`,
  `PLANS`, `PlanEntitlement`) + o **disjuntor global** (`podeAssinar` com corpo
  real, view `signature_monthly_consumption`, migration `20260830150000`);
  **5.2** — o painel `/financeiro/assinaturas` no admin, com a tabela de preço da
  Certillion como **constante única** (`packages/contracts/src/certillion-preco.ts`).
- ☠️ **A RODADA DE CORREÇÃO PÓS-GATES, e o achado mais caro dela**: o **S1** —
  *`podeAssinar(lote)` no painel é UX*, e uma server action é invocável por
  qualquer cliente autenticado, então **um médico que chamasse `signDocument`
  direto com o teto tomado era cobrado assim mesmo**: assinatura ICP-Brasil real,
  paga e irreversível **acima do teto**. A INV-1 só valia para quem entrava pela
  UI. Fechado em `7febbb7` (**D86**): o `portaoDeCobranca` reavalia
  `podeAssinar(1)` **dentro do `antesDeCobrar`**, no instante do ato cobrado e
  por ATO, não por lote. Entraram junto: a **A2** (teste da corrida na borda), as
  **4 sondas permanentes** de discriminação, a **M27** (ordem da tabela virou
  asserção), a **A4**, e a **B470** consertada (`079c5c0`).
- 🔴 **A BRANCH `feat/icp-s5-controle-de-custo` NÃO FOI MERGEADA NEM EMPURRADA.**
  Medido agora, não lembrado: a branch está **25 commits à frente de `dev`**
  (incluído este fechamento), e **`dev` está 61 commits à frente de
  `origin/dev`** — **86 commits do `origin/dev` até aqui**. ⛔ Autorização de push é
  **por vez, não permanente** — a última valeu para o sprint 3, em 28/08.
  Consequência para a próxima sessão: **todo o sprint 4 E o sprint 5 existem só
  nesta máquina.**
- 🔴 **AGORA SÃO QUATRO MIGRATIONS EM DEV E NENHUMA EM PRODUÇÃO, mais um GRANT.**
  A nova é `20260830150000_max_signatures_per_month_e_consumo_global` (aditiva:
  seed do teto por plano + a view do consumo global). ☠️ **Sem ela em produção,
  `podeAssinar` LANÇA e TODA assinatura falha.** Junto dela vai a linha nova de
  `packages/db/prisma/sql/grant-admin-write.sql` (`GRANT SELECT ON
  "SignatureAttempt" TO zyma_admin`) — **sem ela o painel do sprint 5 mostra
  ZERO sem erro nenhum**, que é a armadilha do RLS descrita mais abaixo. As
  quatro e o GRANT estão nomeados, com o efeito de cada um, em
  `docs/CHECKLIST-LANCAMENTO.md` **A5**. ⚠️ As migrations do ICP anteriores não
  têm registro de aplicação em produção em documento nenhum — rodar `migrate
  status` contra produção antes do deploy e decidir **pelo que ele responder**.
- ⚠️ **O CI GANHOU O BANCO DO ADMIN (B470 → `corrigido`, D88) E SEGUE COM ZERO
  RUNS.** O job `testes` passou a provisionar o `zyma_admin` antes do
  `migrate:deploy` e a rodar o admin com `RUN_DB_TESTS=1`. O que moveu o dono foi
  medição: **70,4% × 81,5%** de mortalidade na mesma campanha, com a mutação da
  **INV-4** no painel sobrevivendo do jeito que o CI rodava. ⛔ **A B470 NÃO virou
  `verificado`**, e a razão vale para tudo que está no `ci.yml`: **nada foi
  empurrado, então o workflow nunca rodou** — sintaxe validada por parser é
  intenção, não cobertura. **Olhe o primeiro run antes de confiar nele.**
- ✅ **A B424 FOI RESOLVIDA PARA ESTE SPRINT, E SÓ PARA ELE** (**D85**): a SPEC
  ganhou `meta.slug: icp-certillion` e os 17 criteria são
  `@spec:icp-certillion:AC-5.x.y`. Importava porque `AC-5.1.1`–`AC-5.1.3` e
  `AC-5.2.1`–`AC-5.2.7` **já eram publicadas pela `SPEC-ASSISTENTE-IA`** — sem o
  slug, o `spec_audit` diria "coberto" sobre o que ninguém executou. ⛔ **Os
  sprints 1–4 seguem legados sem slug, de propósito** (retagear reescreveria tags
  já medidas por 26 rodadas contra commits congelados): lá a conferência continua
  sendo **POR ARQUIVO**. O sprint 5 é a **referência** para SPEC nova.
- 🐛 **TRÊS IDs NOVOS SAÍRAM DESTE SPRINT** (B478–B480), todos **abertos** e
  nenhum deles bloqueando o fechamento: **B478** (🟡 — a bancada local não
  suporta dois gates com banco simultâneos: o `limpar()` deleta por **LIKE
  global** e dois executores se aniquilam; deu **vermelho falso** medido, e virou
  regra no "Não repetir") · **B479** (🔵 — teto 0 sem caso nomeado em contracts)
  · **B480** (🟡 — `<p>` dentro do agrupador do `<dl>` em `capital-de-giro.tsx:219-222`,
  axe *serious*: **é do sprint 13, FORA do escopo**, dono `frontend-developer`; o
  gate o viu porque a fileira do financeiro entra na bancada).
- 📊 **O LOG DE BUGS ESTÁ CONCILIADO** — `docs/BUGS-ABERTOS.md` é **gerado** de
  `docs/BUGS.md` (nunca editar à mão) e bate: **406 linhas · 62 abertas com o
  dono · 2 bloqueadas esperando terceiro · 342 fechadas** (🟡 23 · 🔵 39).
  ✅ **Nenhum 🔴 em aberto.** ⚠️ **Dos 62 abertos, 3 NÃO SÃO TRABALHO** e a
  próxima sessão vai reperguntar: **B403** e **B413** são *won't-fix* do dono
  (D135/D141, `SPEC-ASSISTENTE-IA`) e **B420** **não procede** (a medição é que
  errou). **Pendente real: 59.** As 2 bloqueadas são **B25** (templates na Meta) e
  **B80** (chave restrita do Stripe — depende do CNPJ).
- 📉 **A DÍVIDA DE VOCABULÁRIO DO `BUGS.md` ESTÁ DECLARADA, NÃO CONSERTADA**
  (régua `estado=existente-com-doc`): o `verificar_projeto.py` acusa **247 linhas
  em `corrigido` que nunca viraram `verificado`** e **69 fora do vocabulário**
  (`fechado` ×69 + 7 avulsas). ⛔ **Mutirão foi recusado de propósito**: promover
  247 linhas sem rodar o teste de regressão de cada uma seria afirmar verificação
  que ninguém fez. A saída é **por linha e sob demanda**, e três já estão
  nomeadas do sprint 4 (**B452/N4, B453/M15, B455/N1**, verificadas pelas r6/r3).
- ⚠️ **A NUMERAÇÃO `D*` COLIDE ENTRE SPECs E NINGUÉM DECIDIU AINDA.** `D50–D76`
  existem com conteúdos DIFERENTES na `SPEC-ICP-CERTILLION` (que agora vai até
  **D88**) e na `SPEC-ADMIN-OPERACAO` (D50–D76). Mantive a numeração local (é o
  que os commits e o `BUGS.md` já citam); **sempre cite a SPEC junto do `D*`**. É
  a mesma classe da B424, agora nas decisões — e a B424 já teve saída (slug),
  esta ainda não.
- 🙋 **PEDEM `D*` E NÃO TÊM**: **B431** (rate limit da rota anônima) · o **nome do
  paciente no log do servidor (stdout)**, que a D72 deliberadamente não fechou · e
  os **65 call-sites sem `try/catch`** (30% das escritas Prisma de `lib/actions/`).
  Os dois últimos são **pré-existentes e escopo de sprint próprio** — não os puxe
  para dentro de nenhum sprint em curso.
- ⚠️ **SPRINT 6 SEGUE RASCUNHADO** (`progress: rascunho`, marcado **NÃO
  EXECUTAR**): a via impressa com carimbo. Não passou pela `criar-specs`, então
  não tem criterion numerado nem gate derivado.
- **Não repetir** (a história de cada uma está no ID citado):
  - ☠️ **O ACCEPTANCE CRITERION ENUNCIA A PROPRIEDADE QUE TEM DE SER VERDADE,
    NUNCA O MECANISMO QUE A PRODUZ.** É a regra MÃE das duas de baixo: elas
    falam da trava, esta fala do alvo que a trava mira. Criterion que descreve
    **como** o código faz vira uma lista de mecanismos, e cada conserto satisfaz
    o mecanismo descrito deixando a propriedade descoberta **por outro caminho**
    — então o gate reprova de novo, por um defeito diferente, indefinidamente.
    **Lastro de reincidência: QUATRO rodadas do `testar-sistema:falhas` no
    sprint 4 da `SPEC-ICP-CERTILLION`, nenhuma reprovando pelo mesmo motivo**, e
    cada conserto verificado pelo próprio gate que o cobrou: F1–F4 → **N2** (as
    duas travas discordando por 8 min) → **N4** (o destrave decidindo pela
    CLASSE DO ERRO) → **resíduo do N4 + P10** (dois relógios para a mesma
    pergunta, um sem teto). Os `AC-4.2.*` cobravam *"`editEntryWithinWindow`
    recusa"*, *"expira por `SIGNATURE_TIMEOUT_MS`"*, *"assinatura que falha
    destrava a entry"* — **três mecanismos**. Em lugar nenhum estava escrito o
    que tinha de ser VERDADE: *uma assinatura paga nunca atesta um texto que
    mudou depois dela*. ☠️ **E o `AC-4.2.3` chegou a ENUNCIAR O PRÓPRIO
    DEFEITO** (*"destrava a entry em TODA classe de falha"*), com o "TODA classe"
    acrescentado na numeração de 29/08 — foi a regra do DOMÍNIO aplicada a uma
    propriedade errada, e **fortalecer o domínio da propriedade errada é pior
    que não varrer nada**, porque o criterion passa a PARECER rigoroso e seis
    rodadas de gate o leem sem questionar (B452). ⚠️ **O sintoma é o criterion
    citar função, arquivo, constante ou passo**: se ele nomeia `X` recusa, `Y`
    expira, `Z` é gravado, ele descreve a implementação de hoje — e o conserto
    de amanhã vai satisfazê-lo continuando errado. O mesmo vale no eixo visual:
    o `conserta-design-ruim` reprovou **DUAS vezes pelo MESMO defeito** porque a
    trava afirmava que *as strings diferem* quando a régua era *o médico
    distingue na tela*, e o `truncate` comia a diferença (B459). **A pergunta
    que separa**: *se eu trocar a implementação inteira por outra, este
    criterion continua cobrando a coisa certa?* Se a resposta depende de o
    código continuar parecido, é mecanismo. ✅ **E o teste barato**: escreva o
    criterion como uma frase que um médico entenderia sobre o produto, sem
    nomear nada do código — se não der, você ainda não sabe o que está cobrando.
  - ☠️ **TRAVA ESCRITA EM RESPOSTA A UM ACHADO PROVA A PROPRIEDADE, NUNCA A
    FORMA DO CONSERTO.** Consertado um defeito, o instinto é travar o formato do
    conserto — e o formato é justamente o que o próximo defeito contorna.
    **Lastro de reincidência: QUATRO episódios medidos num lote só, no sprint 3
    da `SPEC-ICP-CERTILLION` (B438), mais três no lote anterior (B437)**: a
    trava da entropia exigia `randomBytes(CONSTANTE)` e ausência de `createHash`
    — duas linhas passam por ela e derrubam para 40 bits · a de "não derivado do
    id" aferia a ARIDADE da função, e o CHAMADOR derivava do id · a do rodapé
    era lista de quatro frases proibidas, e a quinta redação afirmava igual · a
    do QR lia o PRIMEIRO `Do`, então um decoy invisível a satisfazia. ⚠️ **O
    sintoma é a trava citar o conserto**: se ela nomeia a função, o arquivo ou a
    frase que você acabou de escrever, ela guarda o seu conserto, não a
    propriedade. **A pergunta que separa**: *o que tem de ser VERDADE sobre a
    saída, independentemente de como o código chegue lá?* No caso da entropia,
    era "o protocolo é a codificação bijetiva dos bytes do CSPRNG" — verificável
    decodificando de volta, sem olhar o fonte. ⚠️ **Esta regra tem uma IRMÃ, e
    acertar só uma não basta**: a de baixo, sobre o DOMÍNIO. Escolher a
    propriedade certa e afirmá-la sobre um ponto é o defeito seguinte, medido no
    lote seguinte (B442).
  - ☠️ **A TRAVA AFIRMA SOBRE TODO O DOMÍNIO DA PROPRIEDADE, NUNCA SOBRE UM
    PONTO DELE.** Toda instância da classe, todo gerador, todo `kind`, toda
    entrada. **Fixture única prova o ponto; a SPEC cobra a função.** É a IRMÃ da
    regra acima e a ordem entre as duas importa: primeiro escolha a propriedade
    (não a forma do conserto), depois varra o domínio dela — a primeira foi
    seguida à risca no sprint 3 da `SPEC-ICP-CERTILLION` e **funcionou** (14 de
    14 sobreviventes convertidos); o que caiu foi o domínio. **Lastro de
    reincidência: QUATRO episódios medidos num lote só (B442)**, um por eixo —
    ⚠️ **a semente** (Q32: a trava dublava `randomBytes` por uma semente fixa com
    `s[i+8] === s[i] ^ 0x88`, então a mutação que corta a entropia pela metade
    era IDENTIDADE sobre ela: 64 bits com 2.088 casos verdes, distribuição por
    posição perfeita e 1.000 protocolos ainda distintos) · **o gerador** (Q03: a
    régua cobria 1 de 3, e o hash de integridade do prontuário ficava coberto por
    259,0 × 5,0pt com 1.133 casos verdes) · **o `kind`** (Q35: o espaço de
    entrada era uma CRUZ e não uma GRADE — o par corpo-denso × nome-comprido só
    existia em `RECEITA`, e a B439 inteira revivia em `ATESTADO` com 117 casos
    verdes) · **a mensagem** (Q23/Q24: quatro strings de uma fixture, e o prefixo
    de 11 caracteres de um erro real do Prisma passava entregando ORM e model).
    ⚠️ **O sintoma é o dublê**: a trava é honesta, mas o que ela alimenta é UM
    valor escolhido por você — e valor escolhido por quem escreve o teste tende a
    ser justamente o que a mutação preserva. **A pergunta que separa**: *sobre
    quantos elementos do domínio esta asserção é verdadeira — e a SPEC cobra
    quantos?*
  - ☠️ **CONSERTAR A INSTÂNCIA NÃO É CONSERTAR A CLASSE, e três gates mediram
    isso no mesmo sprint.** Achado o defeito num call-site, o conserto ali fecha
    o caso e deixa a família viva. **Lastro por ID (B433, B434, B435)**: o corpo
    do documento invadindo o QR foi consertado no corpo; o mesmo corpo
    estourando no eixo X foi consertado no corpo de novo; e o MESMO defeito
    seguia em tudo que desenhava texto sem passar por ali — a linha do médico, o
    cabeçalho de continuação, o `clinicName` e o `write` inteiro do prontuário,
    que era uma **cópia** da versão antiga. ✅ **O teste de que o conserto foi de
    classe**: algum call-site que você NÃO tocou passa a funcionar sozinho. Aqui
    foi o `clinicName` (B435).
  - ☠️ **REQUISITO LITERAL DA SPEC VIRA CRENÇA COMPARTILHADA, E GATE NÃO VALIDA
    A SPEC.** O rodapé do PDF afirmava *"Documento assinado digitalmente conforme
    ICP-Brasil"* na EMISSÃO, quando todo documento nasce `NAO_ASSINADO` —
    **SEIS gates aprovaram**, porque a feature 3.2 especifica a frase como
    requisito plano e todos conferiram se o rodapé EXISTE, não se é VERDADEIRO.
    O achado veio de uma pergunta de PRODUTO do dono (B432/D68), e o irmão dele
    no prontuário saiu junto (D69). ⚠️ Vale em dobro quando o artefato **sai do
    prédio** e é **imutável depois** (papel, PDF assinado, manifesto de
    exportação): não existe conserto posterior, só emissão nova. ✅ **A pergunta
    que falta em todo gate**: isto é verdade no instante em que é escrito?
  - ☠️ **A TRAVA VAI ONDE A DECISÃO É TOMADA, NUNCA NO CONSUMIDOR.** Testar o
    formatador e ler "coberto" deixa quem CHAMA o formatador livre para chamar
    outra coisa. **Lastro de reincidência, quatro vezes no sprint 2 da
    `SPEC-ICP-CERTILLION`, mesma causa**: o `AC-2.2.2` provado na TRADUÇÃO
    enquanto desligar o bloco que RENDERIZA deixava 58 casos verdes · o
    `AC-2.3.2` provado no formatador enquanto trocar a linha que o chama por
    "fale com o suporte da Zyma" deixava tudo verde · as duas telas do share
    provadas na ACTION e nenhuma montada · e o próprio conserto disso, na rodada
    seguinte, travado no PAINEL e não na ACTION que produz o código. ⚠️ **O
    sintoma é sempre o mesmo**: a sabotagem que apaga a decisão sobrevive, e a
    que a inverte morre — porque os casos existentes semeiam a decisão certa.
    **A pergunta que separa**: se eu APAGAR esta linha (não inverter), algum
    caso reprova?
  - ☠️ **CASAR FRASE NÃO É CASAR CLASSE, e o texto é de PRODUTO.** Comportamento
    que decide por regex sobre mensagem de erro quebra em silêncio no dia em que
    a copy melhorar. **Lastro por ID, duas vezes, mesma causa**: a **B421/D158**
    (`ehContextoEstourado("Schema is too complex.")` casava frase e não status) e
    o achado C1 do sprint 2 do ICP — o `router.refresh()` procurava
    `conecte o certificado` e o caminho literal da SPEC dizia *"Conecte seu
    certificado digital antes de assinar."*, então o painel seguia anunciando
    "Conectado até" numa sessão morta, com o número medido **idêntico ao de
    antes do conserto**. ✅ **A saída é a mesma nas duas**: a origem devolve um
    CÓDIGO (`code: "sessao_morta"`), e o consumidor decide por ele.
  - ☠️ **NO PRISMA HÁ QUATRO SENTINELAS PARECIDOS E SÓ UM APAGA.** `Prisma.DbNull`
    grava SQL NULL (escrita) · `{ equals: Prisma.DbNull }` compara (leitura) ·
    `Prisma.JsonNull` grava a string `'null'` e **não apaga** · `undefined`
    significa **"não toque neste campo"**. ⛔ **O `tsc` aceita as quatro
    caladas.** Achado A19 do sprint 2 do ICP: `credential: undefined` deixava o
    access token do PSC e o CPF do médico na linha, com o comentário ao lado
    jurando que apagava. ⚠️ **E a asserção tem de ser por IDENTIDADE**
    (`toBe(Prisma.DbNull)`): `not.toBeUndefined()` aprova três das quatro.
  - ☠️ **PREDICADO ESCRITO COMO LISTA DE ESTADOS MORTOS ENVELHECE; POR NEGAÇÃO,
    NÃO.** A pergunta certa não é "que status estão mortos?" — essa lista muda
    sem avisar — e sim "isto ainda dá para usar?". Sprint 2 do ICP, duas versões
    erradas em direções opostas antes de acertar: `status != 'ATIVA'` varria a
    sessão EM VOO; a lista fechada `status = 'EXPIRADA'` deixava `'REVOGADA'`
    guardando credencial para sempre. ⚠️ **E a negação sozinha não basta em SQL**:
    `NOT(… AND coluna > x)` com a coluna NULL avalia **NULL**, e linha que avalia
    NULL não entra no `WHERE` — o ramo do nulo é obrigatório e precisa ser
    próprio. Lógica de três valores, medida contra o Postgres.
  - ☠️ **LISTA DE CÓDIGOS DE ERRO É PARTIÇÃO DE UM CONJUNTO ABERTO — use para
    exceções conhecidas, NUNCA para decidir o caminho seguro. O default de uma
    trava de artefato é NÃO SOLTAR.** É a irmã da regra acima, um nível mais
    fundo: aquela é sobre listar ESTADOS, esta é sobre listar ERROS para escolher
    o ramo perigoso. O `catch` recebe as classes do `@repo/core` **mais os erros
    crus** que a rede e o runtime produzem — qualquer erro novo cai no `else`, e
    o `else` de uma trava é onde não se pode errar. **Lastro de reincidência por
    ID: TRÊS voltas na mesma invariante dentro de um único sprint (B452)** — o
    destrave era incondicional e apagava o carimbo alheio; virou condicional ao
    dono mas decidiu pela CLASSE do erro, por uma lista de dois códigos; e aí
    qualquer falha depois do passo cobrado destravava a entry, deixando uma
    assinatura ICP-Brasil **paga** atestar o texto que o médico já tinha
    corrigido — irreversível e sem segunda cobrança. ⚠️ **O sintoma é o
    predicado perguntar "que erro chegou?"** quando a propriedade é sobre o
    MUNDO: *"ainda existe operação paga que pode pousar sobre este artefato?"*.
    ✅ **A saída é fazer o FATO subir, não inverter o default** — inverter
    continuaria decidindo por código, só que ao contrário, e prenderia o artefato
    a cada erro pré-cobrança novo. O fato já existia tipado dentro do
    orquestrador; passou a subir por callback, e a action decide sobre ele.
    ⛔ **E não basta consertar o predicado**: a varredura que deveria cobri-lo
    enxergava **3 de 23** classes, e dois testes com `@spec:` **afirmavam o
    comportamento defeituoso** — domínio derivado dos exports, nunca de lista
    escrita à mão (a irmã do domínio, acima).
  - ☠️ **FILTRO OPCIONAL FALHA ABERTO. ESCOPO SE DECLARA, E O `tsc` COBRA.**
    `{ userId?: string }` com spread condicional degrada em silêncio para "sem
    filtro" quando o valor vem vazio — e num `withTenant` isso vira "a clínica
    inteira", porque `withTenant` isola a CLÍNICA e não a pessoa. Sprint 2 do
    ICP: foi assim que o saneamento varreu a sessão de outro médico. ✅ **A
    forma que fecha é união discriminada** (`{ escopo: "clinica-inteira" } |
    { escopo: "medico"; userId: string }`): o chamador declara e o compilador
    reprova quem não declarar.
  - ☠️ **AFIRMAÇÃO MINHA A UM GATE É TRATADA COMO PREMISSA — E EU JÁ AFIRMEI
    FALSO.** No sprint 2 do ICP eu escrevi no prompt do gate que "o espião agora
    confere o 3º argumento"; não conferia. O `qa-tester` foi ao `git diff` em vez
    de acreditar e me corrigiu — se tivesse acreditado, a sabotagem que apaga o
    escopo do saneamento teria atravessado a rodada com todos achando que estava
    coberta. ⚠️ É a mesma regra que já valia para COMENTÁRIO ("escreva o que foi
    MEDIDO ou escreva que não foi medido"), e ela vale para prompt de gate,
    relatório e mensagem ao dono. **Gate que aceita a minha palavra deixa de ser
    gate.**
  - ☠️ **TRAVA DE GEOMETRIA LIDA DO FONTE APROVA A GEOMETRIA ERRADA.** Um teste
    que lê classes do arquivo e refaz a conta prova a RELAÇÃO que você imaginou,
    não o que a tela faz — e ele passa exatamente quando você mais precisa que
    ele reprove. **Lastro por ID, três vezes, mesma causa**: o `AC-4.3.6`
    comparava contra `56` ignorando a `safe-area` e **por isso aprovava** o botão
    por cima da tab bar; e o `AC-6.1.5` do sprint 6 reprovou em **dois** lugares
    com o teste verde — o botão foi medido contra um slot de ícone que aquele
    cartão **não tem**, e em `/pacientes` um terceiro filho num `grid-cols-2`
    levou a fileira de 48px para 104px. ⚠️ **O conserto não é abandonar o teste
    de fonte**: é medir primeiro e deixar o teste guardando a ESTRUTURA que a
    medição escolheu. **Como medir aqui**: dev server de pé, folha de estilo
    COMPILADA, marcação real injetada e `getBoundingClientRect()` a 375px — a
    página autenticada não renderiza neste ambiente (`loading.tsx`).
    ⛔ **Limite da bancada, e ele já mordeu**: só existem na folha compilada as
    classes que o app **já usa** — variante candidata com classe nova mede errado
    e precisa de estilo inline.
  - ☠️ **COMENTÁRIO QUE AFIRMA UMA MEDIÇÃO É TRATADO COMO PROVA PELA PRÓXIMA
    SESSÃO — e envelhece em silêncio, porque nada o reconfere.** Escreva o que
    foi MEDIDO com o número, ou escreva que não foi medido. **Lastro por ID,
    quatro vezes, mesma causa**: **B412** · **B415** (o docblock do script de
    purga afirmava que a dívida estava registrada, e não estava) · o docblock do
    `AC-4.4.6` · e no sprint 6 o comentário de `/pacientes` afirmando *"nenhuma
    linha nova nos dois casos"* sobre uma medição que **nunca tinha sido feita** —
    a fileira dobrava de altura. ⚠️ Vale igual para relatório de gate: a 1ª rodada
    do sprint 5 reprovou por um relatório que afirmava uma medição inexistente.
    ☠️ **AMPLIADA no sprint 1 da `SPEC-ICP-CERTILLION` com DUAS FORMAS NOVAS da
    mesma causa — algo que PARECE prova e não é.** As duas têm lastro próprio, e
    nenhuma foi pega por leitura:
    **(a) TÍTULO DE TESTE que promete o que o corpo não prova.** O caso se
    chamava *"…um PDF carregável com a **tarja**"* e assertava `length > 0` —
    apagar o texto da tarja deixava `@repo/core` **914/914 verde**. É PIOR que
    teste ausente: ele compra confiança. ⚠️ E a razão de ninguém ver: testar
    texto de PDF exige **descomprimir o content stream e decodificar HEX** —
    busca nos bytes dá falso negativo **sempre** (o `pdf-lib` emite texto em HEX
    dentro de stream Flate), então a versão fraca era a única que "passava".
    **(b) NÚMERO ESCRITO ANTES DA ÚLTIMA MEDIÇÃO.** *Lastro: as duas rodadas do
    `evaluator` no mesmo sprint*, e nas duas ele pegou os números do relatório
    desatualizados — não por erro de conta, por **ORDEM**: foram escritos antes
    do último commit de teste. **Meça por último, ou não escreva número.**
  - ☠️ **"EU LI O CÓDIGO E ESTÁ CERTO" NÃO É PROVA — e isso foi registrado como
    se fosse DUAS VEZES no mesmo sprint.** `AC-1.3.4` e `AC-1.3.6` foram marcados
    como **provados** na SPEC sem um caso de teste sequer; o segundo tinha sido
    escrito na mesma sessão por quem o marcou. Quem derrubou foram as
    ferramentas: o **sensor de discriminação** (6 mutações sobreviventes em
    `buildSignature`, incluindo negar a guarda que É o critério) e o
    **`spec_audit`** (cruzando criteria contra tags de teste). **Lastro: 2
    criteria, mesma causa-raiz, sprint 1 da `SPEC-ICP-CERTILLION`.** ⚠️ A regra
    prática: criterion só vai para "provado" com o **comando e a saída** ao lado
    — e, em arquivo de risco, depois de o `discriminacao.py` matar as mutações.
  - ⚠️ **TRAVA QUE NÃO CASA O QUE FOI ESCRITA PARA CASAR.** A trava de
    neutralidade de fornecedor usava `/\bbry\b/i` — e **não casava
    `BrySignatureOptions`**, o símbolo exato que a D50 mandou remover (`\b` exige
    fronteira, e depois de "Bry" vem "S"). Quem a pegou foi o **caso meta**, que
    planta o símbolo de propósito e exige veredito vermelho. **Quarta ocorrência
    da família** guard-que-não-vê-o-que-foi-feito-para-ver (**B37** → **B375** →
    **B390** → esta), e a única barata, porque morreu no minuto em que nasceu.
    ✅ **A regra que sai daqui**: toda trava nova ganha um caso que a faz
    REPROVAR, e esse caso usa **as mesmas** expressões da trava, nunca uma cópia.
  - ☠️ **QUANDO A FERRAMENTA NÃO DEVOLVE AQUILO SOBRE O QUE A PERGUNTA É, A
    ASSISTENTE IMPROVISA — e o improviso é sempre pior que o silêncio.** Antes de
    consertar a voz dela, olhe a FORMA do que ela recebeu: a pergunta certa não é
    *"que ferramenta falta?"* e sim *"o que ela recebeu não bastava por quê?"*.
    **Lastro de reincidência por ID, três vezes, mesma causa**: **B402** (a
    leitura deu o instante em UTC → ela anunciou a hora em UTC, +3h em tudo) ·
    **B410** (deu `profissionalId` sem o nome → ela narrou o parâmetro e **pediu
    um ID a uma recepcionista**) · e o `estado_do_plano` sem o NOME do plano → ela
    descreveu o plano recitando as franquias, 315 caracteres onde cabiam 60
    (D140/D137). ⚠️ **Nas três eu diagnostiquei a voz primeiro** e só depois olhei
    o dado; nas três o conserto foi um campo, não um prompt.
  - ☠️ **PROMPT NÃO É TRAVA — mas há DUAS falhas diferentes aqui, e confundi-las
    custa caro.** Provado três vezes no sprint 4: endurecer o `voz.md` levou o
    travessão de 4 para 0 e ele voltou a 2 com o **mesmo** arquivo; o horário
    inventado sobreviveu a toda instrução de precisão; e o jargão apareceu com a
    proibição já escrita por extenso no arquivo. Os três só fecharam com trava de
    **servidor** (D138 avisa, D139 normaliza, D140 dá o dado que faltava).
    ⚠️ **A EXCEÇÃO, e ela é a metade que se esquece**: quando o modelo está
    **obedecendo uma regra ERRADA**, consertar a regra É o conserto — não é
    "pedir com mais força". Foi o caso do `AC-4.4.10`: a regra 4 do `recusas.md`
    mandava recusar tudo que não exigisse dado da clínica, e *"como explico ao
    paciente que atrasei?"* caía nela; a assistente recusava **corretamente** uma
    pergunta legítima. **A pergunta que separa os dois casos: ela sabia a regra e
    violou, ou seguiu uma regra mal desenhada?** No primeiro caso, trava de
    servidor; no segundo, conserte o texto.
  - ☠️ **FIXTURE ESCRITA A PARTIR DA CRENÇA DO CÓDIGO CONCORDA COM O DEFEITO — e
    o teste nunca discorda.** Quando o valor esperado sai da mesma suposição que
    o código faz, a asserção passa por construção. O esperado tem de vir de fonte
    **independente**: a spec, um literal conhecido, um exemplo feito à mão, ou o
    `.d.ts` instalado. **Lastro de REINCIDÊNCIA por ID, três vezes, mesma
    causa**: **B388** (a forma do `usageMetadata` do Gemini declarada de memória
    porque não há SDK — a primeira medição real teria gravado 1 token onde o
    Google cobrou 112) · **B351** (os status do Stripe escritos em minúscula "por
    crença", e o caso do caminho feliz reprovou) · **B402** (as fixtures do
    assistente gravadas em `12:00Z` enquanto o produto anunciava a hora em UTC —
    semeado e respondido concordavam, e o defeito atravessou 40 canárias, dois
    testes de banco e cinco gates). ⚠️ **O sintoma é sempre o mesmo e é
    silencioso**: suíte verde sobre comportamento errado. Ao escrever fixture de
    valor que o produto MOSTRA, escolha um número em que o certo e o errado sejam
    **diferentes** — `12:00Z` vira `09:00` em -03 e por isso separa; `09:00Z`
    viraria `06:00` e separaria também, mas `00:00Z` não separa dia nenhum.
  - ☠️ **FIXTURE COM INSTANTE ABSOLUTO CONFRONTADO COM O RELÓGIO É BOMBA-RELÓGIO
    — E NENHUMA TRAVA PEGA ESTA CLASSE.** É a irmã da regra acima pelo eixo do
    TEMPO: lá o valor esperado vem da crença do código, aqui ele vem de um
    instante de parede que o mundo ultrapassa. **Lastro por ID: B456**, achado
    por TRÊS gates independentemente no mesmo dia — a bancada cravava
    `signedAt: new Date("2026-08-29T11:50:00.000Z")` contra uma janela de 30 min,
    a janela fechou às **12:20:00Z** e o arquivo virou **5 vermelhos para todo
    mundo, em qualquer máquina, permanentemente**. ☠️ **O agravante é o que
    define a classe**: dois dos casos mortos carregavam `@spec:` e um deles era a
    **âncora anti-vácuo do arquivo** — o teste que prova que os outros medem
    alguma coisa morreu junto, e o arquivo seguiu rodando sem âncora. ✅ A forma
    certa é **relativa** (`new Date(Date.now() - 60_000)`) **onde o valor é
    confrontado com o relógio** — e só aí: instante absoluto que só alimenta
    `updatedAt` não é bomba, e relativizar tudo é imitar o conserto sem entender
    o defeito. ⚠️ **Não há rede**: o `check-fuso` procura aritmética de fuso à
    mão, não instante absoluto comparado com `new Date()` (**B472**). ⚠️ **A OUTRA
    irmã, pelo eixo da CONSTANTE**: fixture que envelhece *em função da própria
    constante sob teste* é identidade sobre a mutação dela — multiplicar a
    constante por 1000 não mexia em nada (M07, em **B457**), e é a mesma forma da
    "semente" da **B442**. O esperado vem de fonte independente do código: literal
    conhecido, spec, ou `.d.ts` instalado.
  - ☠️ **O JSDOM NÃO DECIDE O QUE É DO NAVEGADOR.** Foco, visibilidade e
    `inert`/`disabled` divergem, e a divergência é do tipo que **concorda com o
    código bugado**. **Lastro por ID**: **B401/B63** — o defeito reproduzia
    estruturalmente em jsdom mas o **axe dava zero** ali (a regra depende de
    foco, e foco passa por visibilidade), e o dublê do `motion` chegou a
    reproduzir o próprio B36 que o componente conserta. **Segunda ocorrência em
    22/08/2026**: o jsdom manteve o foco num `<textarea disabled>`, estado que
    navegador nenhum produz — pelo HTML, elemento `disabled` não é focável.
    **TERCEIRA ocorrência, sprint 5 da `SPEC-ASSISTENTE-IA`**: `fireEvent.click`
    **não move o foco para o botão** (o navegador move, no mousedown), e por isso
    um caso que afirmava provar a devolução do foco passava pelo foco de
    MONTAGEM — apagar o efeito que ele dizia medir deixava os 18 casos verdes.
    Quem viu foi o `evaluator`, não a suíte. ⚠️ Quando o caso depende de o foco
    estar em algum lugar, **coloque-o à mão antes** e assere que ele está lá:
    reproduzir o navegador é do teste, não do jsdom.
    ⚠️ **A regra não é "não teste em jsdom"** — é: quando a asserção depende de
    foco ou de visibilidade, o verde do jsdom **não é prova**, e afirmar o
    contrário (nos dois sentidos) é o erro. Registre como **não verificado** e
    mande para conferência no navegador, como foi feito no gate de
    acessibilidade do sprint 4.
  - ☠️ **O contexto de consumo é injetado na CONSTRUÇÃO do adapter de IA — quem
    memoizar `buildLLM()` carimba TODAS as linhas de `AiCallUsage` com o `refId`
    do primeiro job do processo.** E **não quebra nada**: as somas do mês seguem
    certas, o total bate com a fatura, nenhum teste fica vermelho — só a
    atribuição POR RASCUNHO fica errada, que é justamente o que o sprint 7 vai
    desenhar em tela e o que decide repasse entre sócios. Cachear construtor
    parece otimização óbvia e barata; aqui é o `refId` de todo mundo virando um
    só. **Mesma família do B67**: defeito que o ESLint não pega, o teste não
    acende e a leitura casual do código aprova. Se precisar de cache, cacheie o
    que não carrega contexto — nunca o adapter já construído. **A razão longa já
    está no código, e esta linha é PONTEIRO, não cópia**:
    `apps/web/lib/scribe-services.ts:55-60` (o `buildLLM`) e o alerta em
    `AiCallContext` (`packages/core/src/ports/usage-sink.ts`), repetido nos dois
    adapters — *"uma instância serve a UM `refId`"*. ⚠️ **O que não existe é
    MECANISMO**: nada impede a memoização, nenhum teste acende, e por isso a
    regra mora aqui — hoje ela depende de alguém lembrar.
  - ☠️ **LER COR LOGO DEPOIS DE ALTERNAR O TEMA MEDE A TRANSIÇÃO, NÃO A COR.**
    Todo elemento com `transition-colors` fica interpolando entre o valor antigo
    e o novo, e `getComputedStyle` devolve o valor DO MEIO — que não é nenhum dos
    dois tokens. **Lastro: B420**, aberta como 🟡 de contraste (3,40:1 num link de
    breadcrumb) e fechada como **falso positivo no mesmo dia**: com as transições
    mortas o mesmo link dá **8,43:1**. ⚠️ O sintoma engana porque tem cara de
    defeito real — os vizinhos leem o token novo e só o elemento que transiciona
    fica no antigo, o que parece inconsistência de design system.
    ⚠️ **O que fecha o diagnóstico é uma IMPOSSIBILIDADE, não uma suspeita**: se
    `color: inherit` no filho devolve valor diferente do computado do pai, não é
    cascata — só pode ser animação. `el.getAnimations().length` confirma.
    **Antes de medir cor depois de trocar de tema**: injete
    `*{transition:none!important;animation:none!important}` ou drene
    `getAnimations()`. ⛔ Esperar `setTimeout` NÃO basta — foi tentado com 500ms
    e a animação continuava viva.
    ⚠️ É a mesma família do 🟡 falso por `oklab()`/`color(srgb)` sem conversão, e
    o custo é o mesmo: **🟡 falso gasta a confiança nos verdadeiros** — este teria
    mandado alguém recalibrar um token que serve os dois apps.
  - ☠️ **PAPEL ERRADO NUMA TABELA COM RLS NÃO DÁ 403 — DÁ ZERO, SEM ERRO.** A
    policy é `USING ("tenantId" = current_setting(...))`; sem o tenant setado o
    predicado é `NULL`, nunca `TRUE`, e o `SELECT` volta **vazio com sucesso**.
    Nada lança, nada loga, e a única pista é o número ser 0. **Lastro por ID,
    DUAS vezes, mesma causa**: (1) o teto de gasto da D113 lia a TABELA e via **0
    linhas** enquanto o owner via 1994 micros — medido em 21/08/2026, e foi por
    isso que a view `ai_monthly_spend` existe; (2) no sprint 7 o primeiro
    `ia-leitura.db.test.ts` carregou o `.env` do `packages/db` (papel `zyma_app`)
    em vez do `.env.local` do admin, e **todos os nove casos leram zero** — a
    suíte apontou para a aritmética, e o defeito era o papel.
    ⚠️ **A consequência para TESTE é a que mais engana**: um caso de "não deve
    aparecer" passa por lista vazia, afirmando que o dado proibido não vazou
    quando na verdade não se olhou dado nenhum. Em toda conferência de tabela com
    RLS, tenha ao lado uma asserção que EXIGE conteúdo.
    ⚠️ **E em dev o painel é `neondb_owner`, em produção é `zyma_admin`**
    (`grant-admin-write.sql`): um caso que passe local passa **por ser owner** e
    não prova nada sobre produção. Quem for concluir alguma coisa sobre
    permissão confere QUAL papel está em uso antes.
  - ☠️ **Neste banco TODA tabela é gravável pelo `zyma_app` por padrão, por DUAS
    portas — não só a tabela NOVA.** A porta nova é o `ALTER DEFAULT PRIVILEGES`
    (linhas 52-53 de `20260721000001_app_role_grants`), que alcança tudo que
    nascer depois. A porta ANTIGA é o `GRANT … ON ALL TABLES IN SCHEMA public`
    (linha 48 do MESMO arquivo), que alcançou de uma vez as **33 tabelas do
    `0_init`** — e dessas, até 20/08/2026, **só UMA tinha muro**. ⚠️ **A
    formulação "toda tabela NOVA nasce gravável" é INCOMPLETA, e o custo dela
    está medido**: `terms_acceptance` — evidência jurídica de consentimento, com
    IP, sem `tenantId` e sem RLS, onde o GRANT é a ÚNICA parede — passou **oito
    ocorrências** da classe despercebida, porque toda vez que alguém revisava a
    regra ela mandava olhar só para o que era novo. Tabela só-leitura exige
    `REVOKE` **e** entrada em `TABELAS_SO_LEITURA`
    (`packages/db/scripts/check-app-write-grants.mts`); tabela que se declara
    append-only tem ainda o guard de classe
    (`packages/db/test/append-only-tem-muro.test.ts`), que casa a PALAVRA e não o
    conceito — furo declarado, ver `P10`. ⛔ **Isto NÃO autoriza um REVOKE em
    massa nas 33**: boa parte tem mutação legítima e a varredura quebraria o
    produto (`P11`, decidido: não agora). **Lastro: B385, B386, B387**, mais as
    oito ocorrências anteriores que o guard de grants já lista.
  - ☠️ **NUNCA embutir o corpo do erro do provedor na mensagem da exceção NEM no
    `cause`.** Ele pode conter o payload enviado (prontuário, fala do paciente,
    telefone), e o **Sentry serializa a cadeia de `cause`** — tirar da string e
    pendurar no `cause` reabre a mesma porta por dentro. Forma certa:
    `Provedor HTTP <status>.` e `cause` só com erro **local**. ☠️ **NÃO use
    `bry-signature.ts` como exemplo bom** — esta linha já disse isso e era
    **falso**: a mensagem dele é limpa, mas ele passa 500 chars do corpo no
    `cause` em 4 sites. Quem quiser modelo, leia
    `packages/core/src/adapters/gemini-llm.ts` e o teste ao lado. **Lastro: 6
    adapters consertados** (2 no sprint 1 da `SPEC-ASSISTENTE-IA`, 4 no sprint 4
    da `SPEC-PRE-PENTEST`). A trava é `scripts/check-provider-error-body.mjs`,
    no `lint` da raiz, **e ela não pega indireção** (furos declarados no topo do
    script — foi assim que o `bry` escondeu o defeito). Ver **B373**.
    ✅ **O `bry` FECHOU em 24/08/2026, e fechou pela REMOÇÃO, não pela trava** —
    sprint 1 da `SPEC-ICP-CERTILLION`, D50. Os 4 sites que passavam 500 chars do
    corpo no `cause` (a **B374**) sumiram junto com o arquivo, e a exceção que os
    guardava saiu do `EXCECOES` do script, que agora está **vazio** — o estado
    saudável. ⚠️ **Não leia isso como "a trava melhorou"**: os furos dela
    continuam todos de pé. O que mudou é que o único caso conhecido que ela não
    pegava deixou de existir. O teste que guardava a exceção foi substituído por
    um que assere **lista vazia E arquivo ausente** — as duas juntas, porque
    lista vazia com o arquivo de volta seria a B373 reaberta em silêncio.
  - ⚠️ **A tag `@spec:` vale no título do `it(` — em `describe(` ela NÃO é
    cobertura.** É o título do `it` que o `spec_audit` cruza e que o `evaluator`
    filtra; no `describe` a tag parece cobertura, conta zero e some na hora de
    provar. **Lastro: QUATRO ocorrências na MESMA sessão** (sprint 4 da
    `SPEC-PRE-PENTEST`) — (1) seis dos oito criteria na abertura; (2) o bloco de
    sabotagem promovido a permanente logo depois de o gate consertar; (3) a que
    o `sincronizar-docs` pegou; (4) o próprio arquivo escrito para consertar o
    achado da 1ª rodada do `evaluator`. ☠️ **Esta regra, escrita aqui, NÃO
    segurou nenhuma das quatro** — porque dependia de alguém lembrar. Por isso
    virou mecanismo: **`scripts/check-spec-tags.mjs`, ligado no `lint` da
    RAIZ**, com **4 furos declarados no topo do próprio script** (cobre grafia e
    não semântica · não entende `it.each` · não sabe se o criterion existe ·
    escopo `*.test.ts(x)` em `apps/` e `packages/`). Provado nos dois sentidos:
    tag no `describe` → exit 1 com arquivo e linha; corrigida → exit 0. **A
    regra fica porque explica o porquê; quem impede é o script.**
  - ⚠️ **TAG `@spec:` NOVA NASCE COM SLUG — `@spec:<slug-da-spec>:AC-x.y.z`.** A
    tag puramente numérica é ambígua entre SPECs, e a ambiguidade não é teórica:
    **`AC-5.1.1`–`AC-5.1.3` e `AC-5.2.1`–`AC-5.2.7` do sprint 5 do ICP JÁ eram
    publicadas pela `SPEC-ASSISTENTE-IA`**, com os testes das duas vivendo na
    mesma árvore. ☠️ **O modo de falha é o mais caro que um gate tem**: o
    `spec_audit` reporta o criterion como **coberto** por um teste que prova
    outra coisa — "verde" sobre o que ninguém executou. **Lastro: B424**, aberta
    em 24/08 e ainda **viva nos sprints 1–4 do ICP e nas outras SPECs**, onde a
    conferência continua sendo **POR ARQUIVO**. ✅ A saída está executada e é o
    molde: a SPEC declara `meta.slug`, os criteria levam o namespace, o
    `spec_audit` chaveia por slug e o `check-spec-tags.mjs` enxerga a forma nova
    (**D85** da `SPEC-ICP-CERTILLION`; sprint 5 é a referência). ⛔ **Não
    retagear sprint já medido**: as tags antigas foram cruzadas por gates contra
    commits congelados, e o valor de um relatório é ele ter medido a árvore que
    existia. **A regra vale para o que nasce daqui para frente.**
  - ☠️ **Lista de endereços num prompt é PISTA, nunca INVENTÁRIO — ela FECHA a
    busca sem avisar.** Quatro agentes trabalharam por uma lista de três e nenhum
    dos três era o que importava. **A pergunta certa é "QUEM MAIS PRODUZ ISTO?"**,
    e ela é um `grep`. ⚠️ **Prova parcial não sustenta afirmação total** — irmã da
    armadilha de escopo do **B371**, e foi ela que achou os três sites da B373.
  - ☠️ **Trava por varredura de texto cobre GRAFIA, não COMPORTAMENTO** nesta base
    (`check-fuso.mjs`, 6 furos declarados no próprio script). Quem propuser trava
    nova por `grep` **declara os furos no primeiro dia ou não a propõe**. O
    `check-audit-actions.mjs` foi **avaliado e RECUSADO** — não o reproponha
    (**B368**).
  - ☠️ **Não mexer nas duas escolhas do lease do scribe** (razão escrita nos
    arquivos): o perdedor devolve **409, não 200**, e o **fail-open** fica aberto
    — o lease é guarda de **custo**, não invariante de segurança. E **não propor
    teste de banco atrás de `RUN_DB_TESTS=1`** para o SQL dele: recusado, porque
    `packages/db` já tem 104 testes skipped e teste que ninguém roda é cobertura
    cega (**B369**).
  - ☠️ **A trava mora no PACOTE onde o comportamento mora.** Guarda que vive só
    no consumidor deixa a suíte do pacote DONO **verde sob mutação** — e quem
    roda só aquele pacote (o caminho normal de quem mexe nele) **não é avisado**
    de que acabou de quebrar a regra. Ao escrever ou mover uma trava a pergunta
    é **"de quem é esta DECISÃO?"**, nunca "onde é mais fácil montar o cenário":
    a resposta é o pacote que contém a lógica. Guarda no consumidor é **adição**
    — ele cobre a fiação —, jamais substituição. ⚠️ **Prova-se por mutação NO
    pacote dono**: mute a peça e rode **só a suíte dele**; verde ali é o defeito,
    ainda que o consumidor fique vermelho. **Lastro: DUAS ocorrências, por causas
    INDEPENDENTES** — (1) `packages/core/src/scribe/failure-message.ts` mora no
    `core` e o guarda dele mora inteiro em `apps/web`; sob a mutação M2 o
    `@repo/core` ficava verde (sprint 4 da `SPEC-PRE-PENTEST`). (2) A mutação que
    fazia `thinkingTokens` virar **quinta parcela de custo** matou **ZERO** testes
    em `@repo/contracts` — a camada **dona da aritmética** —, porque nenhum teste
    de mesa passava o campo; a proteção existia só no adapter (**B388**).
    **(3) TERCEIRA ocorrência, sprint 5 da `SPEC-ASSISTENTE-IA`**: o sensor de
    discriminação virou `select: { resumo: true }` em `false` dentro de
    `lerProposta` (no `@repo/db`) e a suíte do pacote continuou verde — quem
    pegava era a do `apps/web`, onde o cartão lê o campo. Projeção mutilada não
    dá erro: dá `undefined`, e o sintoma é o cartão de confirmação com o resumo
    VAZIO numa tela em que clicar muda o mundo.
    ⚠️ **Esta regra SUBSTITUI a antiga *"🔎 Observação, NÃO regra … vira regra se
    acontecer de novo por esta causa"***, que morava no instantâneo e saiu na
    substituição do Estado atual de 20/08 (última cópia em `28a1268`, linhas
    192-198). A condição que ela mesma escreveu está cumprida: aconteceu de novo,
    por outra causa. ⚠️ **Não há MECANISMO** — nenhum script confere de que lado
    da fronteira de pacote a trava mora, e é por isso que a regra mora aqui.
  - ☠️ **PERGUNTA DE ORDEM NÃO SE RESPONDE COM RELÓGIO: PARE O SEGUNDO PASSO.**
    "A roda antes de B" vira, por reflexo, uma asserção sobre carimbos ou
    duração — e toda asserção temporal traz um limiar, que é um número que você
    escolheu e a máquina não respeita. **Lastro no `AC-7.1.7`, duas tentativas,
    dois modos de falha diferentes**: a 1ª tinha o limiar em cima do valor mutado
    (49,7% contra um corte de 50%) e **liberaria a mutação**; a 2ª media
    numerador e denominador em **pools de conexão diferentes** e **reprovava
    código correto**, com o verde dependendo da ordem dos casos no arquivo.
    ✅ **O que funcionou**: `LOCK TABLE ... IN ACCESS EXCLUSIVE MODE` numa
    transação do owner PARA a segunda operação e deixa a primeira passar (tabelas
    diferentes) — dispara sem `await`, espera o bloqueio aparecer, e faz a
    pergunta com o segundo passo provadamente parado. Sem limiar, sem skew.
    ⚠️ **E a espera tem de ser FILTRADA pela relação**: `pg_stat_activity` sozinho
    responde "alguém está bloqueado no banco", que é global — qualquer lock
    alheio no mesmo instante libera a espera cedo. O join com `pg_locks` +
    `pg_class` por `relname` é uma cláusula. ⛔ E confira que o filtro **casa
    quando deve**: um filtro que devolvesse 0 sempre passaria no teste do filtro
    e faria a espera estourar o teto em código correto.
  - ☠️ **DUBLÊ CONFIRMA A FORMA QUE VOCÊ ESCREVEU — só o colaborador REAL
    confirma a forma que ele entrega.** O teste com dublê prova que o seu código
    chama o que você mandou chamar; ele **não** prova que a outra ponta faz o que
    você supôs. O sintoma é sempre o mesmo: suíte verde sobre um contrato que
    ninguém exercitou. **Lastro: TRÊS ocorrências, mesmo mecanismo** — (1) a
    `ClientePurga` (sprint 4) tinha teste, tinha dublê, e descrevia um cliente que
    **não compila**; ninguém viu porque o único chamador de produção estava fora
    do `tsconfig`. (2) A `rejeitarPropostaPendente` (sprint 5) era exercitada só
    pelo dublê do cartão: contra o banco, **três guardas sobreviviam à mutação**,
    inclusive o `count === 1`, cuja inversão faz a rejeição que FUNCIONOU
    responder *"não deu"* — e a que não funcionou responder *"pronto"*.
    ☠️ **(3) A B421, e ela é a mais cara**: o `fetch` espião do adapter aprovou um
    payload que a Anthropic **recusa inteiro** (`400 · "Schema is too complex."`).
    O catálogo do papel `ADMIN` cresceu para 17 ferramentas em modo estrito, e
    toda mensagem desse papel viraria 400 em produção — com a suíte verde do
    começo ao fim, porque dublê nenhum tem opinião sobre limite de schema do
    provedor.
    ⚠️ **A regra não é "não use dublê"**: é que o dublê cobre a FIAÇÃO, e o
    contrato do colaborador precisa de um caso contra ele mesmo. Quem achou as
    duas primeiras foi mutação; a terceira só apareceu numa **chamada paga real**.
    **Não há MECANISMO** — nenhum script sabe quais colaboradores estão dublados
    em qual suíte.
    ⚠️ **O corolário que a B421 acrescenta**: quando um catálogo/payload CRESCE
    entre uma medição real e a próxima, a medição velha **não transfere** — e a
    pergunta "o que mudou?" tem de listar as TRÊS partes do prefixo (`tools`,
    `system`, `messages`), não duas. O prompt do sprint 8 nomeava duas, e a que
    faltava era a que tinha mudado.
  - ☠️ **FERRAMENTA DE GATE QUE ESCREVE EM CAMINHO FIXO APAGA A EVIDÊNCIA DA
    RODADA ANTERIOR — e a rodada grátis apaga a paga.** O
    `canarias-de-voz.mts` gravava sempre em `docs/gates/assistente-ia-4-*`; um
    ensaio de **stub** (o modo que existe justamente para não gastar)
    sobrescreveu inteiro o relatório da rodada **paga** de 22/08. Nada avisou: o
    script imprimiu `relatório: …` em verde e saiu com sucesso. **Só não houve
    perda porque estava commitado.** ⚠️ O padrão `docs/gates/<sprint>-<gate>.md`
    já estava escrito nas regras — o script é que não obedecia ao próprio
    repositório, e ninguém notou porque só havia uma rodada. ✅ **O conserto tem
    duas camadas, e a segunda é a que importa**: o slug resolve para quem lembra
    de passá-lo; a **guarda que recusa ensaio por cima de rodada paga** resolve
    para quem esquece. ⛔ Toda ferramenta de gate que produz artefato datado
    precisa das duas.
  - **Não preencher `gates` retroativamente** no `SPEC-admin.json` nem no
    `SPEC-CORRECOES-BETA.json` (7/7 `done` os dois) — o achado do `spec_audit`
    sobre eles é **esperado**; não abra bug. **Não taggear as SPECs antigas com
    `@spec:AC-…`** — a `SPEC-ASSISTENTE-IA` **estreia a convenção**, e o **sprint
    4 da `SPEC-PRE-PENTEST` também a adota** (⚠️ esta linha dizia "e é a única
    que a usa", e envelheceu no mesmo dia). São **duas** SPECs; o resto continua
    sem tag de propósito. **Não substituir o `.claude/settings.json`** (mudança ali é
    **MERGE**). **Não reescrever** os status `fechado` antigos nem classificar a
    coluna Tipo das linhas antigas.
  - **Não "consertar"** `apps/web/app/api/deepgram/token/route.ts:33` (código de
    franquia num 402): **não tem consumidor no app**, e código estável em 402 é
    design correto de API. Deliberado, 17/08.
  - **Não abrir ID no `BUGS.md` para achado que nasce e morre dentro do sprint** —
    precedente já aplicado a **oito** achados (os cinco do sprint 3 da
    `SPEC-PRE-PENTEST`; o F2, o **E1** e o **E2** do sprint 1 do assistente — e os
    dois últimos nasceram na AVALIAÇÃO, não em gate, o que não muda a régua).
    ID é para o defeito que **sobreviveu**; o que
    nasceu e morreu tem sua evidência no relatório do gate. Contagem inflada por
    trabalho que funcionou é o que faz o rollup mentir.
  - ☠️ **Gate que roda suíte ou campanha de mutação trabalha em ÁRVORE ISOLADA
    (`git worktree`), e o veredito diz contra qual COMMIT vale — nunca "contra a
    árvore".** Árvore compartilhada não é inconveniência de agenda: ela troca o
    OBJETO da medição no meio da medição. **Lastro: os DOIS sentidos do mesmo
    defeito, na mesma noite** — no **B212** a mutação de um gate contaminou a
    LEITURA de outro; no **B213** a reescrita de um gate contaminou a EXECUÇÃO de
    outro, com a outra sessão commitando duas vezes durante o gate e varrendo o
    relatório dele, **ainda pela metade**, para dentro de um commit de refactor.
    Custo medido: campanha de mutação **refeita inteira** (os cinco resultados se
    repetiram, então nenhum achado dependia da árvore que sumiu — mas a rodada
    saiu dobrada), uma mutação **inconclusiva** por cair dentro da janela de
    reescrita, e duas travas quebradas por mudança de rótulo que ninguém do outro
    gate viu. ⚠️ **Enquanto não houver mecanismo, três obrigações**: (1) todo
    relatório de gate registra o `git status` do **início E do fim**; (2) dois
    gates não escrevem código na mesma árvore ao mesmo tempo — **quem chega
    depois espera ou isola**; (3) o veredito nomeia o **commit**. ⚠️ **Não há
    MECANISMO**: nada impede duas sessões de escreverem na mesma árvore, e
    `.claude/worktrees/` existe mas não é obrigatório — por isso a regra mora
    aqui. ⛔ **E isto NÃO autoriza rodar gates em paralelo dentro da mesma
    máquina achando que o worktree resolve tudo**: worktree isola ARQUIVO, não
    CPU nem banco. Quatro vitest concorrentes contra o mesmo Neon foi a **B379**,
    cujo mecanismo (transação estourando o teto de 5 s do Prisma) não tem nada a
    ver com árvore. Isolar árvore e **rodar suíte em série** são regras
    diferentes, e as duas valem.
  - ☠️ **UM GATE COM BANCO POR VEZ NA BANCADA — E "SEQUENCIAL DENTRO DA MINHA
    ORQUESTRAÇÃO" NÃO É ISSO.** A regra irmã acima isola ARQUIVO; esta isola o
    **BANCO**, e o worktree não a cobre: cinco árvores isoladas apontam para o
    mesmo Neon de dev. Antes de rodar suíte com `RUN_DB_TESTS=1`, confira que
    **nenhuma outra sessão de gate está medindo** — `pg_stat_activity` responde
    isso em uma linha. ⚠️ **Lastro de REINCIDÊNCIA com ID** (**B478**): o achado
    **A1** (sprint 5 do ICP, `testar-sistema:features` r1) mediu web e admin em
    paralelo dando `1 failed` e `2 arq failed` — **solo, ambas exit 0**,
    reproduzido 2× cada; a r2 rodou **tudo sequencial dentro da própria
    orquestração e colheu 2 runs vermelhos assim mesmo**, por colisão com OUTRA
    SESSÃO — o mesmo mecanismo, ampliado (**A6**). ☠️ **A causa é nominal, e é o
    que torna isto pior que lentidão**: o `limpar()` das fixtures deleta por
    **LIKE global** (`targetId LIKE 'bancada9999_%'`), **não por id de run** —
    dois executores do mesmo arquivo **varrem as fixtures um do outro**, e o
    sintoma é o pior possível: as fixtures somem **no meio do arquivo** (casos
    1–4 verdes, 5–7 sem dados), o que **parece defeito do produto**. ⛔ O custo
    de errar aqui não é o tempo perdido: é **culpar o próprio trabalho por um
    vermelho falso** (a lição da B423) ou, pior, mandar re-rodar até ficar verde.
    ✅ No CI o problema não existe — cada job tem Postgres próprio. **O conserto
    definitivo é do coder** (namespace único por run nas fixtures, prefixo com
    `randomUUID()`); enquanto ele não vem, quem segura é esta linha.
  - ☠️ **Regex de data/mês casa a FORMA e não a FAIXA: `\d{2}` aceita `13`, e o
    `Date` rola em SILÊNCIO para o ano seguinte.** Não vira erro; vira **resposta
    errada com cara de certa**, que é a pior classe deste produto. Medido:
    `zonedMonthRange(2026, 13)` devolve **janeiro de 2027** e `2026-99` devolve
    **março de 2034**. Quem digitou errado sabe que digitou; quem **recebe um
    número** acredita. Forma certa: `^\d{4}-(0[1-9]|1[0-2])$`, e a mensagem de
    recusa diz QUAL metade falhou (forma ou faixa), senão o próximo conserta a
    errada. ⚠️ **Lastro de REINCIDÊNCIA, não de impressão**: **B381** (o
    `ai-usage-report.mts` aceitava `2026-13` com exit 0) foi corrigida em
    **20/08/2026**, com trava e mutação matando 6 — e **um dia depois** o mesmo
    mecanismo nasceu de novo no catálogo de ferramentas do assistente (achado
    **F2** do gate `testar-sistema:falhas` do sprint 3), escrito por quem tinha
    acabado de ler o relatório onde a B381 estava descrita. O conserto da B381
    era local ao script e não podia ser outra coisa; **o que faltava era esta
    linha.** Vale para toda faixa fechada, não só mês: dia, hora, percentual,
    basis points.
  - ☠️ **A CLASSE DA FRASE DE ERRO SE DECIDE PELA CONSEQUÊNCIA DE REPETIR, NUNCA
    PELO VERBO.** Duas classes, e confundi-las custa nos dois sentidos. **Escrita**
    (repetir CRIA artefato): a frase **não pode afirmar falha** — quem chama não
    sabe se a gravação aconteceu (transação interativa: o COMMIT sai depois de o
    callback resolver) — e tem de mandar **CONFERIR**, com o gesto que torna a
    conferência possível junto. **Leitura idempotente** (repetir não cria nada):
    **pode** afirmar e **deve** mandar tentar de novo; segurar quem usa numa dúvida
    que não existe é o defeito oposto. ⚠️ **O verbo engana**: *conectar* é escrita
    e é da classe LEITURA (uma tentativa que não respondeu não deixou nada);
    *exportar* também. **Lastro**: B446 fatia 1 (`ALTERACAO_SEM_CONFIRMACAO` mandava
    conferir uma conexão com o PSC que **não existe** até o callback voltar —
    conselho vazio, que custa a mesma hesitação que o silêncio) e fatia 2 (as cinco
    superfícies de exportação e consentimento caíram todas em LEITURA, e a família
    é idempotente **por construção**). ✅ Em `packages/contracts` isso deixou de ser
    convenção e virou **compilador**: duas uniões de tipo literal, e o helper
    recusa a combinação errada. ⚠️ Frase nova nasce como **literal única** —
    concatenação colapsa a união para `string` e a trava evapora (medido nos dois
    sentidos: 0 erros com concatenação, 1 com literal).
  - ☠️ **VERMELHO DE ASSERÇÃO NÃO É VERMELHO DE EXPLOSÃO, E CONTÁ-LOS JUNTOS
    SUPERESTIMA A PRÓPRIA PROVA.** *Asserção* = o caso chegou à asserção e leu a
    propriedade falsa. *Explosão* = morreu com o erro cru antes da primeira
    asserção. Os dois contam como reprovar-antes; **só o primeiro prova que a trava
    mede a propriedade**. Uma bancada que só explode está medindo que o código
    quebra, não que ele mente. **Lastro**: B446 fatia 2 — 22 vermelhos, e só **4**
    eram asserção; os outros 18 morreram com `TypeError` antes de assertar.
    ⚠️ Ao relatar reprovar-antes, **separe os dois números**.
  - ☠️ **NÓ ÓRFÃO MANTÉM ARIA PARA SEMPRE, E LER ATRIBUTO DELE É MEDIR UM CADÁVER.**
    Sempre `document.body.contains(no)` **antes** de todo `getAttribute`. **Lastro
    de reincidência, duas vezes no mesmo lote**: um agente segurou a referência do
    botão, leu `aria-busy="true"` e ia relatar *"o `isPending` fica preso"* — o
    componente já tinha sido derrubado pelo React; e outro leu `aria-checked="true"`
    e ia relatar *"o checkbox fica marcado"* sobre uma árvore que **não existia
    mais**. ⚠️ E a causa de fundo, que vale por si: **rejeição não tratada em
    componente de cliente derruba a RAIZ**, não o componente — medido, o `<body>`
    foi de 63 para 11 caracteres (tela em branco); com fronteira de erro, o fallback
    substitui a subárvore. Quem esperava "a tela mente" encontra "a tela some".
  - ☠️ **CONJUNTO DERIVADO DE LISTA ESCRITA À MÃO É LISTA DE DESEJOS FANTASIADA DE
    TRAVA.** Uma trava de inventário que exige `varredura === COBERTAS ∪ PENDENTES`
    **passa** quando alguém move um arquivo de um conjunto para o outro sem fazer o
    trabalho — os dois lados mudam juntos e a equação fecha. **Lastro**: B446 fatia 3
    — a sabotagem que migrou um arquivo de `PENDENTES` para `COBERTAS` **sem grade
    que o montasse** deixou a equação VERDE. Quem pegou foi a **âncora de montagem**
    (toda coberta é montada pela grade que a lista), e ela é *load-bearing*, não
    decoração. ✅ **A regra**: todo conjunto de uma trava de inventário ou é
    **derivado de evidência** (existe teste que monta e exercita) ou tem **âncora
    própria que prove a evidência**. "Alguém listou" nunca é o critério.
  - ☠️ **PONTEIRO, NUNCA CÓPIA — E QUANDO A CÓPIA FOR INEVITÁVEL, A DIVERGÊNCIA TEM
    DE FICAR VERMELHA.** Duas listas com o mesmo item divergem na primeira vez que
    alguém edita só uma, e o modo de falha é **silencioso**: o item some entre os
    dois documentos, cada um supondo que o outro o carrega. **Lastro medido**: o
    **B278(b)** ficou **12 dias fora de qualquer lista de trabalho** — o `BUGS.md`
    declarava *"virou pendência de go-live"* e delegava para o
    `PENDENCIAS-GO-LIVE-ADMIN.md`, que não o tinha; e ele é a **causa de fundo** do
    B302 e do B311, os dois fechados **por cima** dele. ✅ Quando o dono pedir a
    cópia mesmo assim (visibilidade humana é razão legítima), a saída **não** é
    recusar: é escrever a trava que compara as duas **nas duas direções** — *o log
    esconde dívida que existe* **e** *o log cobra dívida que não existe* — com
    âncora que reprove quando o extrator cega.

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

## Vocabulário das travas (o jargão que este projeto criou)

> Estes termos nasceram dentro de mensagens de commit e docblocks durante o
> sprint 3 da `SPEC-ICP-CERTILLION` e a leva de correção que veio depois. Estão
> aqui porque **jargão que só existe no commit some na sessão seguinte** — e
> quem herdar isto tem só os arquivos.

- **Trava** — um caso de teste escrito para impedir que um defeito volte. ⚠️ Não
  é sinônimo de "teste": teste descreve o que o código faz; trava afirma o que
  ele **não pode deixar de fazer**. As duas regras que a governam estão no "Não
  repetir": ela prova a **propriedade** (nunca a forma do conserto) e afirma
  sobre **todo o domínio** dela (nunca sobre um ponto).
- **Âncora anti-vácuo** — caso que prova que o instrumento **mediu alguma
  coisa** antes de a asserção principal rodar. Sem ela, um extrator que passa a
  não casar nada devolve lista vazia e a trava fica **verde por vácuo**. ☠️ É a
  peça que salvou catorze medições desta casa de virarem veredito falso; toda
  varredura precisa de uma.
- **Vermelho de asserção × vermelho de explosão** — reprovar porque a asserção
  leu a propriedade falsa, versus reprovar porque o caso morreu com o erro cru
  antes de assertar. Só o primeiro prova que a trava mede a propriedade.
  **Separe os dois ao relatar.**
- **Grade (de família)** — arquivo de teste que monta cada superfície de uma
  família e a exercita em **todos** os desfechos (em voo · sucesso · recusa ·
  rejeição). O produto cartesiano é o ponto: espaço de entrada em **cruz** mede
  uma variável por vez e nunca encontra o cruzamento de duas.
- **META** — caso dentro de uma grade que lê o **fonte** e cobra o próprio
  inventário: superfície ou action nova **nasce vermelha**. Hoje são quatro.
- **VARREDURA · COBERTAS · PENDENTES** — os três conjuntos da trava de
  inventário (`apps/web/test/superficie-de-action-tem-dono.test.ts`).
  `VARREDURA` = o que o discriminador enxerga; `COBERTAS` = o que tem grade que
  o monta e clica; `PENDENTES` = a fila, com a fatia que leva cada um. A
  equação é `VARREDURA === COBERTAS ∪ PENDENTES` **e** interseção vazia.
  ⛔ **`COBERTAS` é DERIVADA de evidência, nunca escrita à mão** — o porquê está
  no "Não repetir", e a sabotagem que o provou está no commit `843c442`.
- **Discriminador** — o predicado que decide quem entra na `VARREDURA`. Hoje:
  importa `@/lib/actions/` por **declaração** E (`"use client"` OU
  `on(Click|Submit)=`). ⚠️ Todo discriminador tem furo; o furo se **declara no
  primeiro dia**, senão vira cobertura imaginária.
- **Roteamento** — o rótulo de fatia em cada entrada de `PENDENTES`. É **ordem
  sugerida, não compromisso**: nenhum caso afirma sobre ele além de exigir que
  não esteja em branco.
- **Sabotagem** — mutar o código de propósito para ver a trava reprovar.
  **Trava que não foi vista reprovando não vale**, e a mutação tem de ser
  restaurada com conferência (`sha256` ou `git status` vazio).
- **Fatia** — unidade de migração: um conjunto de superfícies + a grade que as
  cobre + a reconciliação do inventário. Fecha com as quatro suítes, o lint da
  raiz e o `check-types --force` verdes **antes** da seguinte começar.
- **Trava do ato cobrado** (sprint 4 do ICP) — o carimbo
  `SignatureAttempt.signingStartedAt`, tomado por `UPDATE` condicional numa
  operação só, que impede a **segunda cobrança** no mesmo artefato. ⚠️ **Não
  confundir com o `@@unique`**: o unique barra a segunda **LINHA**, nunca a
  segunda **COBRANÇA** (B451). Seu teto, `TRAVA_DO_ATO_COBRADO_MS` (10 min), é
  **palpite declarado**, não medição (D81), e é **alias** do teto da edição do
  prontuário — um número, dois nomes.
- **Bomba-relógio** (de fixture) — valor de teste que é um **instante de parede
  absoluto** confrontado com o relógio: passa hoje e reprova sozinho numa data
  futura, para todo mundo, sem ninguém ter mexido em nada (B456). ⛔ Nenhuma
  trava pega a classe.
- **Rodada muda** — rodada que não fica vermelha nem verde: fica **`skipped`**.
  Pior que ausência, porque tem cara de cobertura (B458). O antídoto da casa é
  **falhar alto** quando não dá para medir.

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
  - Rate limit em memória (`Map`) era dívida conhecida (B10, D121 de
    `SPEC-ASSISTENTE-IA`); trocado por Upstash Redis (free tier) em
    31/08/2026 nos dois apps (`fix/admin-rate-limit-upstash` e
    `fix/web-rate-limit-upstash`, nenhuma das duas mergeada ainda).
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
| **Assinatura ICP-Brasil** | mock, com tarja "SEM VALIDADE" no PDF | **DESTRAVADA em 31/07/2026** — a BRy respondeu, conta criada, 10 créditos de homologação. Era o sprint 7 da SPEC-WEB-SITE; **removido de lá em 20/08/2026** por decisão do dono — vira **SPEC própria**, a escrever depois da `SPEC-ASSISTENTE-IA` (levantamento preservado em `docs/specs/RASCUNHO-SPEC-ICP-BRASIL.md`). **Continua bloqueando go-live** até aquela SPEC fechar: documento assinado por mock é juridicamente nulo. |
| **IA (LLM)** | Gemini com chave gratuita. ⚠️ **Anthropic: a chave FUNCIONA e já pagou chamada** — 3 medidas em `AiCallUsage` (dev, 22/08/2026, `claude-haiku-4-5`) e ~80 na rodada de canárias do mesmo dia. **Saldo de hoje é desconhecido** — não mora no repositório | ⛔ **Esta linha dizia "Anthropic sem crédito" e estava desatualizada desde 22/08.** `LLM_ADAPTER` controla e o kill-switch tem precedência. |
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
