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
> Substituído em 23/08/2026 ao fim do **sprint 7 da `SPEC-ASSISTENTE-IA`**.
> **Cortada aqui a narrativa da execução** — as decisões estão em `decisoes` da
> SPEC, os achados dos gates em `gates_executados` e nos relatórios, os dois
> pareceres em `evaluator_rodada_1` e `evaluator_rodada_2`, e o que ganhou lastro
> desceu para "Não repetir".

- 🔴 **O DONO PERDE ACESSO A ESTA FERRAMENTA EM 25/08/2026.** Quem continuar
  depois disso não terá nem ele ao lado nem o histórico de conversa — **só estes
  arquivos**. Consequência prática: **o que não estiver escrito aqui ou numa SPEC
  não existe.** Antes de decidir qualquer coisa "porque parece óbvio", procure em
  `decisoes` da SPEC do assunto e em "Não repetir" abaixo. ⚠️ **Nada disto
  autoriza pressa**: o modo de falha desta semana não é lentidão, é decisão
  tomada duas vezes em sentidos opostos.
- ✅ **SPRINT 7 DO ASSISTENTE: `done`, 22 de 22 criteria PROVADOS.** Os CINCO
  gates rodados (`docs/gates/assistente-ia-7-*`) e **QUATRO rodadas** do
  `evaluator` — as duas primeiras reprovaram, a 3ª e a 4ª foram chamadas pelo
  dono só para o `AC-7.1.7`, que era o resíduo. ⛔ **O `progress` só se move pelo
  `evaluator`**; foi ele quem escreveu o `done`.
  ⛔ **`assistente-ia-7-`, NUNCA `7-*`** — os nomes sem prefixo são de outra SPEC.
- ☠️ **O `AC-7.1.7` LEVOU TRÊS PROVAS, E AS DUAS PRIMEIRAS ERAM TEMPORAIS.** A
  pergunta ("a auditoria roda ANTES da consulta") parecia pedir relógio, e não
  pedia. A 1ª afirmava *"carimbo < metade da janela"* sobre uma premissa errada
  (quatro `groupBy` em `Promise.all` custam UMA ida ao banco, não quatro) e caía
  em cima do limiar: o `evaluator` mediu uma amostra em 49,7% que **passaria**
  com a mutação. A 2ª calibrava a ida na mesma execução e ainda **reprovava
  código correto** rodando sozinha, 3/3 — numerador e denominador vinham de
  **pools de conexão diferentes**, e o verde dependia da ORDEM DOS CASOS no
  arquivo, que ninguém escreveu de propósito.
  ✅ **A que ficou não mede tempo: ela PARA a leitura.** `LOCK TABLE
  "AiCallUsage" IN ACCESS EXCLUSIVE MODE` numa transação do owner trava os
  `groupBy` e **não** trava o `INSERT` da auditoria (outra tabela) — dispara a
  leitura sem `await`, espera o bloqueio APARECER em `pg_locks` (condição, nunca
  `sleep` cego), conta a trilha com a leitura provadamente parada, solta no
  `finally`. Sem limiar, sem skew, sem dublê. ⚠️ **Generalize**: quando a
  pergunta é de ORDEM, pare o segundo passo em vez de cronometrar o primeiro.
- ☠️ **O QUE O SPRINT 7 FEZ**: o painel passou a ENXERGAR o custo de IA —
  `/financeiro/ia` nova (KPIs, quebra por tipo e por modelo, preços append-only
  com PTAX), o `Medido por chamada` ao lado do estimado na ficha, a coluna
  `IA (mês)` na lista, e o alerta de teto em 75%/95%.
- ☠️ **EXISTEM DOIS NÚMEROS CHAMADOS "MEDIDO" NO PAINEL, E OS DOIS ESTÃO
  CERTOS.** `/financeiro/custos` = recarga ÷ consultas (conferência contra a
  **FATURA**); `/financeiro/ia` e a ficha = soma de `AiCallUsage.costMicros`
  (**ATRIBUIÇÃO** por cliente). ⛔ Nunca rotule os dois com a mesma palavra. E há
  uma TERCEIRA razão para não baterem, que está na tela: `AiCallUsage` cobre só o
  **LLM** — o Deepgram segue sem medição, então a soma por chamada é **PISO**.
- ⚠️ **AS TRÊS DECISÕES NOVAS, e nenhuma deve ser reaberta**: **D154** (a
  idempotência do alerta é a tabela `AiSpendAlert`, com `@@unique(period,
  threshold)`; deduzir a travessia do próprio dado foi CONSIDERADO e RECUSADO,
  porque quebra sob concorrência e sob o cache de 60s da D113) · **D155** (o teto
  vira uma função só, em `@repo/contracts`) · **D156** (a coluna `IA (mês)` é
  **FRANQUIA**, não custo — e `ia` entra como terceiro eixo de ordenação, contra
  o que o `ClientSortBySchema` dizia, com a medição e o gatilho de reabertura
  escritos lá). ✅ **A D156 foi RATIFICADA pelo dono em 23/08/2026**, e a linha
  `dados` do `page_structure` da 7.3 — que dizia o contrário e contradizia o
  próprio bloco — foi corrigida no mesmo ato. ⚠️ A correção é o que importa aqui:
  deixada de pé, a próxima sessão releria a contradição e decidiria de novo,
  possivelmente para o outro lado.
- ✅ **AS DUAS MIGRATIONS DO SPRINT 7 ESTÃO APLICADAS EM PRODUÇÃO** (dono,
  23/08/2026): `20260823120000_ai_spend_alert` e
  `20260823120100_ai_spend_alert_sem_email_sent`, com o bloco de produção do
  `packages/db/.env` comentado de volta em seguida. ✅ **E o muro foi
  CONFERIDO LÁ, na mesma janela**: `db:check-grants` contra produção devolveu
  `AiSpendAlert  SELECT, sem UPDATE/DELETE` e `OK: nenhuma tabela de leitura
  está gravável por zyma_app` — 18 tabelas verdes. ⚠️ Isto é diferente de "a
  migration rodou": é o catálogo real do Postgres de produção respondendo.
  ⚠️ **São duas migrations para uma tabela de propósito**: a coluna `emailSent` nasceu impossível de atualizar (a mesma
  migration que a criou revogou o `UPDATE` do papel que escreve a linha). ⛔
  Migration aplicada não se edita — nem quando a única aplicação é o banco de dev
  de quem escreveu.
- ☠️ **O DEFEITO MAIS CARO DO SPRINT NÃO ERA DO SPRINT (B417)**:
  `ASSISTANT_MONTHLY_BUDGET_CENTS=0` **desligava o assistente para toda
  clínica**, em silêncio. A guarda era `n < 0`, `"0"` passava, e teto zero está
  sempre cruzado. ⚠️ O comentário logo acima dela dizia impedir exatamente isso —
  e não havia teste nenhum sobre aquela função. Corrigido pela **D155**.
- ☠️ **AS DUAS RODADAS DO `evaluator` ACHARAM 5 BLOQUEIOS, E OS CINCO ERAM SUÍTE
  VERDE SOBRE COMPORTAMENTO NÃO PROVADO.** Nenhum era bug de produto. O padrão
  se repetiu três vezes: **teste que monta a própria instância prova o
  componente, nunca o resolvedor**; **dublê que reproduz a ordem que ele afirma
  medir**; e **asserção temporal cujo limiar cai em cima do valor mutado**.
  ⚠️ **Essa última é a mais instrutiva do sprint, e levou DUAS tentativas ainda
  temporais até cair a ficha.** A 1ª afirmava `carimbo < metade da janela` porque
  eu supus que quatro `groupBy` custavam quatro idas ao banco — eles rodam em
  `Promise.all` e custam **uma**; com a auditoria depois o carimbo cai em ~50%,
  em cima do limiar, e o `evaluator` mediu uma amostra em 49,7% que teria
  passado. A 2ª trocou o limiar para separar UMA ida de DUAS e calibrava a ida na
  mesma execução: matava a mutação em 5/5, e ainda assim **reprovava código
  correto** quando o caso rodava sozinho, 3/3 — o numerador saía do cliente do
  owner (morno) e o denominador do cliente da aplicação, que paga ~250ms de
  handshake **dentro** da janela medida. O verde dependia da ordem dos casos no
  arquivo. ✅ **A 3ª não mede tempo** (`LOCK TABLE`, detalhe no bullet do sprint
  acima). Medido: árvore limpa **3/3 passa** sozinha e no arquivo inteiro; as
  mutações das duas leituras reprovam **3/3 cada**, e reprovam pela ASSERÇÃO, não
  por estouro de teto.
- ⚠️ **O SENSOR DE DISCRIMINAÇÃO NÃO ALCANÇA `business-data-access.ts`, e foi por
  isso que um bloqueio passou.** Ele mutila em ORDEM DE LINHA; o arquivo tem
  ~4.900 linhas e o bloco do sprint 7 começa na 4.300 — com `--max` razoável ele
  só varre os `select` de coluna do topo. ⛔ Quem for varrer esse arquivo precisa
  de `--max` na casa das centenas, ou de recortá-lo. As mutações do sprint 7 ali
  foram feitas **à mão**.
- ☠️ **UM 🟡 QUE EU ABRI NÃO EXISTIA (B420), e o `evaluator` aceitou o erro
  junto.** Contraste do breadcrumb reportado a 3,40:1 no escuro; o valor real é
  **8,43:1**. A varredura lia a cor logo depois de alternar o tema, pegando o
  valor INTERPOLADO — o `<a>` é o único elemento com `transition-colors`.
  ⚠️ **O sinal estava no próprio relatório**: duas cores para o mesmo token, que
  é assinatura de animação, não de defeito. Virou regra em "Não repetir".
- ⚠️ **TRÊS BUGS PRÉ-EXISTENTES ABERTOS, achados pelos gates**: **B418** (`turbo
  run test` reprova por **timeout** do `await import("@repo/core/adapters")` —
  medido 5.017 a 9.382ms contra o teto de 5s, **também fora do turbo**; dois
  casos ganharam teto explícito, que é contenção e não conserto) · **B408** (13
  dependências `high`) · **B407**. Mais 6 mutações que sobrevivem em código dos
  sprints 12/2. ✅ **B419 CORRIGIDO** (o B271 estava vivo na navegação de mês).
- ⚠️ **A SUÍTE SÓ É CONFIÁVEL COM A MÁQUINA DESCARREGADA.** Com dev server e
  tarefas de fundo, o `apps/web` reprovou 4 casos por TIMEOUT em arquivos que
  nada têm a ver com o sprint, e todos passaram em isolamento. ⛔ **A medição que
  vale é por pacote, em série.** Baselines: `@repo/contracts` **568** ·
  `@repo/core` **873** · `@repo/db` 65+147 pulados · `@repo/ui` **97** ·
  `apps/admin` **1307 + 21 pulados** · `apps/web` **872 + 64 pulados**.
  ⚠️ **Os "pulados" são os `.db`** — só rodam com `RUN_DB_TESTS=1`. Em recorte:
  `ia-leitura.db` 18 · `ia-auditoria.db` 3 · `ai-spend-alert.db` 8.
- ⚠️ **PAPEL ERRADO NUMA TABELA COM RLS NÃO DÁ 403: DÁ SILÊNCIO.** Em dev o
  painel é `neondb_owner` (`apps/admin/.env.local`) e o runtime é `zyma_app`
  (`packages/db/.env`); em produção o painel é `zyma_admin`, com BYPASSRLS.
  ⛔ **Um teste que passe local passa POR SER OWNER** e não prova nada sobre
  produção.
- ⚠️ **`AC-7.4.6` e o FOCO do `PrecoDialog` ficam com prova DECLARADAMENTE
  PARCIAL**: a asserção de que o e-mail não leva conversa é quase tautológica (o
  corpo é montado de quatro números), e a navegação por teclado dentro do diálogo
  é **NÃO VERIFICADA**, não aprovada. O comportamento dele tem 13 casos.
- 🙋 **`P13` ABERTO E BLOQUEIA O GO-LIVE** (não o merge): nome de paciente vai a
  provedor de LLM de terceiro. ✅ **O dono vai tratá-la com o Dudu** — **não
  reabra o assunto com ele**. ⚠️ O sprint 7 NÃO mexeu no tamanho dela: o painel
  agrega números e nomes de clínica, nunca nome de paciente — e há teste contra o
  Postgres provando que a leitura devolve AGREGADO, nunca linha com `refId`.
- 🙋 **`P9` — o texto dela diz que "precisa existir antes do sprint 7"** e ela
  segue parcialmente aberta. Não aparece em nenhum dos cinco relatórios. Na
  prática o sprint não escreve rotina de erasure, e o `evaluator` não bloqueou
  por ela — mas se aquilo era pré-requisito, **quem decide é o dono**.
- ✅ **`CRON_SECRET` ESTÁ SETADA NA VERCEL** (dono, 23/08/2026) — a purga das
  conversas (B415) deixou de ser pendência. Vercel Cron diário às 06:00 UTC →
  `/api/worker/purge-assistant`, que **itera as clínicas** e purga sob
  `withTenant`. ⚠️ **O que ainda ninguém observou é uma execução real**: a rota
  falha FECHADA (sem a env, 401 e não purga nada), então o modo de falha é
  **silêncio do ponto de vista do produto**. ⛔ Confira a primeira execução com
  `?ensaio=1`, que conta sem apagar — e lembre que o relógio só começa a doer 30
  dias depois da primeira conversa.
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
    da `SPEC-PRE-PENTEST`), **e o `bry` de pé por decisão do dono** — o adapter
    vai deixar de existir; mantê-lo reabre o item. A trava é
    `scripts/check-provider-error-body.mjs`, no `lint` da raiz, **e ela não pega
    indireção** (furos declarados no topo do script — foi assim que o `bry`
    escondeu o defeito). Ver **B373**.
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
    ninguém exercitou. **Lastro: DUAS ocorrências, mesmo mecanismo** — (1) a
    `ClientePurga` (sprint 4) tinha teste, tinha dublê, e descrevia um cliente que
    **não compila**; ninguém viu porque o único chamador de produção estava fora
    do `tsconfig`. (2) A `rejeitarPropostaPendente` (sprint 5) era exercitada só
    pelo dublê do cartão: contra o banco, **três guardas sobreviviam à mutação**,
    inclusive o `count === 1`, cuja inversão faz a rejeição que FUNCIONOU
    responder *"não deu"* — e a que não funcionou responder *"pronto"*.
    ⚠️ **A regra não é "não use dublê"**: é que o dublê cobre a FIAÇÃO, e o
    contrato do colaborador precisa de um caso contra ele mesmo. Quem achou as
    duas foi mutação, não leitura. **Não há MECANISMO** — nenhum script sabe
    quais colaboradores estão dublados em qual suíte.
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
