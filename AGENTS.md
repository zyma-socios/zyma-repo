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
| Visual e tokens | `docs/design-system-app.md` + `packages/ui/src/styles/theme.css` | hardcode de cor/espaçamento/fonte |
| Referência de UI | `apps/web` é o padrão-ouro — antes de criar tela, ler a equivalente lá e espelhar estrutura/componentes | criar variante de componente que já existe em `packages/ui` |
| Bugs e correções | `docs/BUGS.md` | corrigir sem classificar contra a SPEC |
| **Custo e duração do scribe** | `docs/analise-pipeline-scribe-custo-e-duracao.md` — ✅ **DECIDIDO pelo dono em 20/08/2026**: manter o par Deepgram+Gemini (por resiliência e artefato clínico, **não** por custo), guarda de duração com aviso antes de cortar, e o Deepgram estimado em **95-98% do custo** de uma consulta | ⚠️ **repetir o argumento de custo contra fundir** — ele estava INVERTIDO e foi corrigido no doc: o Gemini transcreveria ~11,6× mais barato. Reabrir exige fato novo, não argumento novo |
| Pipeline e deploy | `docs/CI-CD.md` (desde 20/08/2026 — `.github/workflows/ci.yml` roda lint+guards+check-types+testes de admin/web em PR e push; deploy continua Vercel, envs em `docs/ENVS-POR-APP.md`) | supor que o CI é gate de deploy sem checar branch protection — ver a limitação PR-time × deploy-time no próprio doc |
| Setup e operação | `docs/README.md` e `apps/web/README.md` | instrução não testada |
| **Acesso a dado clínico** | `docs/REGRA-ACESSO-DADO-CLINICO.md` — o build fiscaliza | ler `ProntuarioDraft`/`ProntuarioEntry` fora de `apps/web/lib/clinical-access.ts` |
| **Assinatura ICP-Brasil** | `docs/specs/SPEC-ICP-CERTILLION.json` (decisões D50–D59) + `docs/certillion/` — kit oficial do fornecedor, instalado em 24/08/2026: **regras R1–R16** em `certillion-skill.md`, contrato em `certillion-openapi.yaml`, códigos de erro em `certillion-troubleshooting.md`. **Ler as R1–R16 antes de tocar no adapter** | tratar o kit como regra do projeto — é doc de TERCEIRO, e onde ele diverge de um `D*`, o `D*` vence · encadear upload→assinar→baixar num método só (R2: é a causa nº 1 de cobrança dobrada) · supor que existe sandbox (não existe: toda assinatura é real e cobrada) |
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
> Substituído em 24/08/2026 ao fim do **sprint 8 da `SPEC-ASSISTENTE-IA`**.
> **Cortada aqui a narrativa da execução** — as decisões estão em `decisoes` da
> SPEC, os achados dos gates em `gates_executados` e nos três relatórios de
> `docs/gates/assistente-ia-8-*`, e o que ganhou lastro desceu para "Não repetir".
>

- 🔴 **O DONO PERDE ACESSO A ESTA FERRAMENTA EM 25/08/2026.** Quem continuar
  depois disso não terá nem ele ao lado nem o histórico de conversa — **só estes
  arquivos**. Consequência prática: **o que não estiver escrito aqui ou numa SPEC
  não existe.** Antes de decidir qualquer coisa "porque parece óbvio", procure em
  `decisoes` da SPEC do assunto e em "Não repetir" abaixo. ⚠️ **Nada disto
  autoriza pressa**: o modo de falha desta semana não é lentidão, é decisão
  tomada duas vezes em sentidos opostos.
- ✅ **A `SPEC-ASSISTENTE-IA` FECHOU INTEIRA — os 8 sprints em `done`.** O sprint
  8 passou na **2ª rodada** do `evaluator` (24/08/2026), com os 9 criteria
  provados por execução dele, não por leitura do meu relatório. O registro está
  em `evaluator_rodada_1`, `evaluator_rodada_2` e `evaluator_relatorio` do sprint
  8 na SPEC. ⛔ **Nada foi empurrado** — commits locais em
  `feat/assistente-s8-modelo-pago`.
- 🔴 **FECHAR ESTA SPEC É O GATILHO DA `P13`, e isso não é metáfora**: o campo
  `quando_o_dossie_vai` dela diz *"quando a SPEC-ASSISTENTE-IA inteira fechar"*.
  Acabou de fechar. ⛔ A `P13` bloqueia o **GO-LIVE**, não o merge — é o
  enquadramento jurídico de nome de paciente indo a provedor de LLM de terceiro,
  e o dono trata com o Dudu. **Não reabra o assunto com ele.**
- 🙋 **O QUE O `evaluator` DEIXOU PARA O DONO, e nada disso bloqueia**: confrontar
  a conta com a **fatura** da Anthropic (ninguém abriu o painel do provedor — os
  números são `costMicros` calculado); o `AC-8.2.3` **nunca teve olho humano**
  (passa por render da página de produção, mas o painel autenticado não sobe
  neste ambiente por causa do 2FA); e a **B408** volta à mesa, porque a condição
  que o próprio dono escreveu em 22/08 (*"depois que todas as SPECs fecharem"*)
  acabou de acontecer.
- ✅ **A VOZ FOI ASSINADA**: Yan Ferreira, `2026-08-24T01:37:44Z`, no CRU ao lado
  das 40 respostas que ela julga — e não só no relatório, que é a lição da B412.
  ⛔ Ela vale para ESTE conjunto: rodada nova a derruba por desenho.
- ✅ **A `P8` FECHOU** (dono, 24/08): fusível de host nos TRÊS scripts que leem
  consumo de todas as clínicas, incluindo o `ai-usage-report.mts` que a originou
  no sprint 2. ☠️ **E a régua desceu para o NÚCLEO**
  (`packages/db/src/fusivel-de-host.ts`, 18 casos) depois de o `evaluator`
  apontar que a primeira versão nascera **copiada verbatim em três `.mts`** — e
  `scripts/` está fora do `include` do tsconfig (que é `**\/*.ts` e **não casa
  `.mts`**), então as três cópias ficaram fora do typecheck E das suítes.
  *"check-types 8/8 e testes verdes"* não dizia nada sobre elas.
- ☠️ **DUAS REGRESSÕES MINHAS NESSA MESMA CASCA, e as duas são a mesma lição.**
  (1) O fusível obrigatório quebrou o **mês default** do `ai-usage-report`:
  `--aplicar-em <host>` sem mês passou a ser lido como PERÍODO, e o docblock
  seguia prometendo *"sem argumento ele usa o mês corrente"* — um caminho que a
  **B380** construiu de propósito, porque o default existe para o recorte do
  relatório ser o MESMO da gravação (senão discordam na virada do mês, a B352).
  (2) O fusível disparava **depois** de conectar: com o endpoint Neon adormecido,
  rodar sem a flag morria com erro de conexão em vez da mensagem certa.
  ⚠️ **Os 5 casos da B380 não pegaram a (1)** porque testam o núcleo — o que
  quebrou foi a FIAÇÃO na casca. Por isso a leitura de `argv` também desceu.
- ☠️ **O SPRINT QUASE MORREU NA B421, E ELA É A LIÇÃO MAIS CARA DA SEMANA.** A
  primeira rodada paga falhou INTEIRA com `HTTP 400 · "Schema is too complex."`.
  **Não era saldo** — a conta tem crédito, conferido com chamada direta. Com
  `strict: true` nas 17 ferramentas do papel `ADMIN`, a Anthropic recusa a
  requisição inteira. Medido: 10 ferramentas ✅ · 14 ✅ · **15, 16 e 17 ⛔** · 17
  sem `strict` ✅ · 17 com strict no `claude-sonnet-4-5` **⛔ também**.
  ⚠️ **Não é contagem** (quinze passam se forem outras quinze) e **não é limite
  do Haiku**: é orçamento de COMPLEXIDADE agregada em modo estrito.
  ⛔ **O efeito seria total para gestão**: `ADMIN` e `ADMIN,MEDICO` (17
  ferramentas) quebrariam em toda mensagem; `MEDICO` (12) e `SECRETARIA` (10)
  funcionariam — um rollout que quebra conforme o CARGO de quem pergunta.
  ✅ **D157**: `strict` fica só nas de LEITURA. As de escrita não executam quando
  o modelo as chama (D104) e o argumento é revalidado com Zod em
  `validateToolCall` — e essas duas paredes foram **exercitadas**, não lidas.
  ☠️ **POR QUE A SUÍTE NÃO VIU**: os testes do adapter usam `fetch` espião, e as
  sete ferramentas de escrita entraram **quatro horas depois** da última rodada
  paga. *"Dublê confirma a forma que você escreveu; só o colaborador REAL
  confirma a forma que ele entrega."*
- ☠️ **O QUE O SPRINT 8 FEZ**: provou que o caminho pago funciona ponta a ponta e
  **quanto ele custa**, com número de fatura. Mais: o painel deixou de falar no
  futuro sobre o teto já cruzado (`AC-8.2.3`), a ordem de precedência das quatro
  envs virou bloco declarado **e exercitado** no `ENVS-POR-APP.md`, e nasceu uma
  bancada de medição de custo (`canario-medido`, `ler-consumo`,
  `analisar-canario`, `medir-prefixo`).
- ☠️ **O CUSTO POR MENSAGEM TEM DOIS NÚMEROS, E OS DOIS SÃO VERDADE.** 20
  conversas · 59 mensagens · 110 chamadas · **R$ 1,15** no total, em 24/08.
  **Medido**: R$ 0,0195/mensagem (−37,4% da estimativa). **Frio** (uma escrita de
  cache por conversa, calculado): R$ 0,0416 (+33,8%). ⚠️ A rodada foi contínua e
  pagou **ZERO escritas de cache em 110 chamadas** — publicar só a média seria
  meia verdade. ✅ A estimativa da SPEC fica ENTRE os dois cenários.
- ⚠️ **O PREFIXO CONGELADO MEDE 10.771–11.549 TOKENS, e VARIA POR CARGO.** Medido
  pelo `count_tokens` (gratuito). A seção `custos` da SPEC estima ~6.000 — erra
  **44–48% para baixo**. ☠️ **E ele é por CARGO** porque `buildRegistry` muda as
  FERRAMENTAS e ferramenta é prefixo (D107): uma clínica com três papéis distintos
  paga TRÊS escritas de cache por janela, não uma. O custo por mensagem acerta
  apesar disso porque o cache absorve o prefixo maior — **se o cache falhar, o
  erro do prefixo aparece inteiro na fatura**.
- ✅ **D158 — O `400` DO PROVEDOR É PERMANENTE ATÉ PROVA EM CONTRÁRIO.** Decidido
  por você em 24/08/2026. ⛔ **A `P6` NÃO foi reaberta** — ela foi decidida em
  20/08 e implementada no sprint 4; o que a B421 mostrou é que o conserto dela
  casava **frase** (`ehContextoEstourado("Schema is too complex.")` → `false`,
  medido) e não classe. ☠️ **A inversão é o desenho**: ninguém enumera de antemão
  as frases que um provedor inventa; o STATUS, sim — `400` quer dizer *"seu
  pedido está errado"*, não *"eu caí"*. Agora é a EXCEÇÃO que se nomeia.
  ⚠️ **A régua para classificar qualquer erro novo**: *"mandar o MESMO payload a
  OUTRO provedor tem chance de funcionar?"*. `429`/`5xx`/timeout → sim. **`401`
  → SIM** (a chave de lá é outra) e por isso continua `unavailable`, com caso
  guardando — quem lê "400 é permanente" tende a generalizar para "erro de
  cliente é permanente" e desligaria a queda automática justamente na falha que
  ela existe para cobrir. `400` → não.
  ✅ **A metade de PRODUTO é parte da decisão**: código próprio no SSE e texto
  próprio, porque `provider` diz "tente de novo" e a pessoa tentaria para sempre.
  ⚠️ A exaustividade do texto é do TIPO (`Record<AssistantStreamErrorCode, …>`),
  não de teste — código sem texto reprova no `tsc`.
- 🟡 **B422 CORRIGIDA — o log do fail-open do teto não dizia nada.** É o ÚNICO
  sinal de que o freio do caixa não foi aplicado, e a chamada passava o objeto de
  CAMPOS na posição do ERRO: saía `errorName: "NaoErro"`, `message:
  "[object Object]"`, sem período. ⚠️ O vizinho dez linhas acima sempre esteve
  certo — dois call-sites da mesma função, um certo e um errado, e **nada acende**
  (nem ESLint, nem tipo: `unknown` aceita qualquer coisa).
- 🟡 **O RUNNER DAS CANÁRIAS APAGAVA EVIDÊNCIA PAGA COM UMA RODADA GRÁTIS.**
  Aconteceu em 24/08: um ensaio de STUB sobrescreveu inteiro o relatório da
  rodada paga de 22/08, e só não houve perda porque estava commitado. O caminho
  era fixo em `assistente-ia-4-*`. ✅ Corrigido em duas camadas: `--rodada <slug>`
  **e** uma guarda que ABORTA ensaio de stub por cima de cru de rodada paga.
- 🔵 **A RODADA DE CANÁRIAS NÃO GRAVA `AiCallUsage`** (conferido: zero linhas). O
  `consumo` que o runner passa é literal, sem `sink`. ⚠️ Consequência que não
  estava escrita: o custo das rodadas de voz é **invisível ao painel**
  `/financeiro/ia` — aparece só na fatura, mais uma razão para aquela soma ser
  PISO, ao lado do Deepgram.
- ⚠️ **UMA DECISÃO NOVA, e só uma**: a **D157** (o `strict` só na leitura), com o
  gatilho de reabertura escrito — se o catálogo de LEITURA crescer, o teto volta a
  morder e aí **não há de onde tirar `strict`**.
- ✅ **NENHUMA MIGRATION NESTE SPRINT**, então não há janela de corte pendente e o
  `db:check-grants` contra produção do sprint 7 continua valendo.
- 🙋 **`P13` ABERTO E BLOQUEIA O GO-LIVE** (não o merge): nome de paciente vai a
  provedor de LLM de terceiro. ✅ **O dono vai tratá-la com o Dudu** — **não
  reabra o assunto com ele**. ⚠️ O sprint 8 NÃO mexeu no tamanho dela.
- 🙋 **`P9` — o texto dela diz que "precisa existir antes do sprint 7"** e ela
  segue parcialmente aberta. Na prática nenhum sprint escreveu rotina de erasure,
  e o `evaluator` não bloqueou por ela — mas se aquilo era pré-requisito, **quem
  decide é o dono**.
- ✅ **`CRON_SECRET` ESTÁ SETADA NA VERCEL** (dono, 23/08/2026) — a purga das
  conversas (B415) deixou de ser pendência. Vercel Cron diário às 06:00 UTC →
  `/api/worker/purge-assistant`, que **itera as clínicas** e purga sob
  `withTenant`. ⚠️ **O que ainda ninguém observou é uma execução real**: a rota
  falha FECHADA (sem a env, 401 e não purga nada), então o modo de falha é
  **silêncio do ponto de vista do produto**. ⛔ Confira a primeira execução com
  `?ensaio=1`, que conta sem apagar — e lembre que o relógio só começa a doer 30
  dias depois da primeira conversa.
- ⚠️ **B418 SEGUE ABERTA**: `await import("@repo/core/adapters")` custa 5–9,4 s
  sob contenção contra o teto padrão de 5 s do vitest, **e também fora do turbo**.
  Um vermelho ali não é regressão, é tempo. ⚠️ **A suíte só é confiável com a
  máquina descarregada** — meça a baseline antes de concluir qualquer coisa.
- ⚠️ **Mexeu em `knowledge/*.md`? rode
  `node packages/core/scripts/compile-knowledge.mjs`.** O `.md` é a fonte e o
  módulo TS é o que o runtime importa (D106).
- ⚠️ **PARE O DEV SERVER ANTES DE `db:generate`.** Ele segura
  `query_engine-windows.dll.node` e o generate falha com `EPERM`. E depois de um
  `git stash` que reverta o `schema.prisma`, **regenere** — o cliente fica sem os
  models novos e o sintoma (`Cannot read properties of undefined`) não aponta
  para a causa.
- **Não repetir** (a história de cada uma está no ID citado):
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
