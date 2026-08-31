# Prompt — Sprint 7 da `SPEC-ASSISTENTE-IA`

> Escrito em 23/08/2026, logo depois de o sprint 6 fechar `done` por aprovação do
> `evaluator` na **2ª rodada**. Cita arquivo e IDs; **não cola o JSON** — quem
> executa lê a fonte canônica (`docs/specs/SPEC-ASSISTENTE-IA.json`, sprint 7).
>
> **Pré-requisito**: sprint 2 `done`. ✅ Está — e o 6 também, com o botão no ar.
>
> ☠️ **ESTE É O MAIOR SPRINT DA SPEC**: `risco: médio`, **4 features**, **22
> acceptance criteria** e **CINCO gates**. Não dá para tratá-lo como o 6.
>
> ⚠️ **Escrito para ser executado sem o autor por perto.** 🔴 **E desta vez isso
> não é figura de linguagem: o dono perde acesso à ferramenta em 25/08/2026.**
> Se algo aqui divergir da SPEC, **a SPEC manda** — e reporte a divergência.

---

## Cole isto na sessão de código

```
Sprint 7 — O painel enxerga o custo · SPEC-ASSISTENTE-IA · Zyma

## 1. O ritual, que não é burocracia

Rode a skill `painel` (ela faz handoff para `contexto-projeto`, Passo 0: modo,
tipo, workflow). Modo: MODERADO · Tipo: SaaS/produto próprio · Workflow: W2.
Ao fim do Passo 0, rode `python .claude/sessao.py --abrir`.

⚠️ O marcador da sessão MORRE a cada `SessionStart`. Se uma escrita for barrada
no meio do trabalho, é isso — rode `--abrir` de novo. Aconteceu duas vezes no
sprint 6.

⚠️ `python .claude/sessao.py --status` aponta para o primeiro sprint
`in_progress` que encontra entre TODAS as SPECs — provavelmente não é este.
Ignore o que ele diz e confie neste prompt.

⚠️ **CINCO gates**: `testar-sistema:features` · `verificar-seguranca:full` ·
`testar-sistema:falhas` · `conserta-design-ruim` · `acessibilidade`.
☠️ O `:falhas` entrou pela **D130** com a feature 7.4 — alerta por e-mail é
`integracao` com serviço externo, e o `AC-7.4.7` é uma sabotagem do Resend.

⛔ **OS RELATÓRIOS SE CHAMAM `assistente-ia-7-*`, NUNCA `7-*`.** Os `7-*` sem
prefixo são de OUTRA spec, e escrever sem o prefixo apaga trabalho alheio.

## 2. Leia, nesta ordem

- `AGENTS.md`: **Estado atual** inteiro e o **"Não repetir"**, que ganhou DUAS
  regras no fechamento do sprint 6 — a da trava de geometria lida do fonte e a
  do comentário que afirma medição não feita. As duas mordem aqui.
- ☠️ **E procure no "Não repetir" a regra do `buildLLM()` memoizado.** Ela
  termina dizendo, com todas as letras, que a atribuição por rascunho errada é
  *"justamente o que o sprint 7 vai desenhar em tela e o que decide repasse
  entre sócios"*. **Este sprint é o que EXPÕE aquele defeito se ele existir.**
- `docs/specs/SPEC-ASSISTENTE-IA.json`, sprint 7 COMPLETO. ⚠️ Leia inteiro o
  bloco `⚠️_relacao_com_o_sprint_12_do_admin` — ele responde de antemão a
  pergunta "isto não é duplicado?" e contém a armadilha nº 1 do sprint.
- As decisões: **D110** (o custo é carimbado na chamada), **D111** (a cotação é
  SNAPSHOT, nunca rebuscada), **D112** (a franquia por clínica), **D113** (o
  teto global), **D116** (estimado e medido coexistem), **D130** (o alerta).
- `apps/web/lib/ai-usage.ts` INTEIRO — é a metade de trás deste sprint e ela já
  existe.
- `apps/web/lib/ai-quota-notice.ts`, o docblock do `aiQuotaWarning`. **Ele já
  resolveu, com a lição escrita, exatamente a armadilha que o `AC-7.4.4`
  nomeia.** Não redescubra: reuse a forma.
- `docs/gates/assistente-ia-6-*` — os quatro do sprint 6. Em especial o de
  design, que tem a tabela de seis larguras e o método da bancada.

## 3. ☠️ O QUE JÁ EXISTE — não reescreva, e confira antes de duvidar

Auditado por código em 23/08/2026, antes de o sprint começar. **Muito mais está
pronto do que a descrição do sprint sugere.**

| o que | onde | estado |
|---|---|---|
| `AiModelPrice` completo | `schema.prisma:2514` | ✅ tem `usdToBrl`, `usdToBrlDate`, `usdToBrlSource`, `effectiveFrom`, `createdByAdminId` e `@@unique([provider, model, effectiveFrom])` |
| `UsdToBrlSourceSchema` (`'ptax' \| 'manual'`) | `packages/contracts/src/ai-usage.ts:81` | ✅ existe |
| GRANT do admin | `packages/db/prisma/sql/grant-admin-write.sql:390,404` | ✅ `SELECT` em `AiCallUsage`, `SELECT, INSERT` em `AiModelPrice` |
| soma do mês + teto + cache 60s | `apps/web/lib/ai-usage.ts:233,272,297` | ✅ `tetoDoMesEmCentavos`, `gastoDoMesEmMicros`, `tetoGlobalCruzado` |
| a armadilha do limiar com teto nulo | `apps/web/lib/ai-quota-notice.ts:60-90` | ✅ resolvida, com a lição escrita |
| `SortSelect` da lista de clientes | `apps/admin/.../clientes/_components/sort-select.tsx` | ✅ existe e já é `xl:hidden` pelo B49 |
| aviso do B244 + "indisponível" ≠ "zero" | `.../clientes/[tenantId]/_components/api-cost-block.tsx` | ✅ os dois já estão lá |
| `recordAdminAudit` | `apps/admin/lib/actions/*.ts` | ✅ em uso em três actions |
| allowlist de models do painel | `apps/admin/scripts/admin-access-rules.mjs:181` | ✅ `aiCallUsage` e `aiModelPrice` JÁ estão lá, com justificativa |
| `zyma_admin` com `BYPASSRLS` | `grant-admin-write.sql:39` | ✅ criado assim, e o SQL VERIFICA em runtime |

☠️ **O `GRANT SELECT, INSERT` do `AiModelPrice` — SEM `UPDATE`, SEM `DELETE` —
é o BANCO impondo o append-only que o `AC-7.1.3` pede à TELA.** Não é
coincidência, está escrito na razão do grant. Quer dizer: se a tela oferecer
editar, o Postgres recusa. Prove os DOIS lados.

## 4. ☠️ O QUE O CÓDIGO DESMENTE OU ACRESCENTA — leia ANTES de codar

Achado lendo o código em 23/08/2026. **São três itens e eles NÃO têm o mesmo
peso**, o que importa para não gastar o dono à toa:

- **4.1** é uma ARMADILHA de query, não uma decisão.
- **4.2** era decisão de arquitetura e **JÁ FOI TOMADA** (D153, 23/08) — leia como
  instrução, não como pergunta.
- **4.3** é trabalho novo já previsto pelos critérios, sem decisão pendente.

✅ **NENHUM DOS TRÊS ESPERA O DONO.** Foi de propósito: ele perde acesso em
25/08, e um sprint que trava no primeiro dia esperando decisão ficaria sem dono.

⚠️ **E uma ressalva sobre este prompt, que vale mais que qualquer item abaixo:
a 4.1 esteve errada DUAS vezes.** Na 1ª por conferência no arquivo errado; na 2ª
por eu ter lido "tenant nulo = gasto da Zyma" sem ler a frase seguinte do mesmo
docblock, que diz **"nenhuma hoje"**. Quem apontou a segunda foi o dono, não uma
releitura minha. Os dois erros ficaram registrados dentro da seção de propósito:
**quem lê um prompt de sessão precisa saber quanto pode confiar nele sem
reconferir** — e a resposta honesta aqui é "confira o docblock do campo antes de
agir sobre o que eu digo dele".

### 4.1 ⚠️ "GASTO DA ZYMA" E "GASTO POR CLÍNICA" SÃO O MESMO DINHEIRO

**O guard do admin JÁ ESTÁ PRONTO — e este parágrafo já disse o contrário.**
A versão anterior deste prompt afirmava que `aiCallUsage` e `aiModelPrice`
faltavam no `MODELS_PERMITIDOS` e que o lint reprovaria na primeira query.
**Falso.** Os dois estão lá (`apps/admin/scripts/admin-access-rules.mjs:181-182`),
com um docblock de 25 linhas explicando cada um. ☠️ **O erro foi conferir o
arquivo errado**: `check-admin-access.mjs` *importa* a lista, `admin-access-rules.mjs`
é quem a *define* — e a conclusão saiu de um `grep` no primeiro. É a mesma classe
que reprovou o sprint 6 duas vezes: **afirmação verdadeira sobre o objeto errado**.
Fica registrado porque o prompt do sprint 6 acertou justamente por ter conferido
antes, e um prompt que erra a conferência é pior que um que não a faz.

**⚠️ E ESTE PARÁGRAFO JÁ ESTEVE ERRADO DUAS VEZES.** A 2ª versão dizia que *"o
gasto da Zyma são exatamente as linhas de `tenantId` NULO"*. **Também falso**, e
quem apontou foi o dono. O docblock do campo é explícito
(`schema.prisma:2419-2429`):

> *"linha de `tenantId` NULO é chamada que não é de clínica (**nenhuma hoje**)"*

☠️ **NÃO HÁ SEPARAÇÃO ENTRE "gasto da Zyma" E "gasto das clínicas" — é o MESMO
DINHEIRO, olhado por dois recortes.** Toda chamada de IA do produto é feita em
nome de alguma clínica (scribe, importação, assistente), e **quem paga o provedor
por todas elas é a Zyma**. Então:

- **"quanto a Zyma gastou no mês"** = a **SOMA DE TUDO**, que é exatamente o que
  a view `ai_monthly_spend` e o `tetoGlobalCruzado` já calculam.
- **"quanto cada clínica consumiu"** (7.2 e 7.3) = a mesma tabela **agrupada por
  `tenantId`**.

⛔ **Os dois números somam o mesmo total. Isso não é redundância, é ATRIBUIÇÃO** —
é o que permite ver qual clínica puxa o custo, e é a razão de a 7.3 pedir
`usadas / limite` em vez do número solto.

**`tenantId` nulável é um lugar RESERVADO, não um recorte em uso**: existe para o
dia em que a Zyma fizer uma chamada que não é de nenhuma clínica, e nasceu
nulável em vez de string vazia para não entrar nas somas por tenant como se fosse
uma clínica.

✅ **O BYPASSRLS continua sendo necessário, mas por outra razão** — e ela é a que
importa: `zyma_admin` é criado com **`BYPASSRLS`**
(`packages/db/prisma/sql/grant-admin-write.sql:39`, com verificação em runtime
nas linhas 44-52) porque o painel lê **ATRAVESSANDO TODAS AS CLÍNICAS**. Sob a
policy, cada leitura veria uma clínica só, e não existe "a clínica atual" no
painel. ⚠️ **Não é por causa das linhas NULAS** — elas são zero hoje.

⛔ **E em DEV o caminho é outro**: o `grant-admin-write.sql` diz que o painel roda
como *owner* em dev e `zyma_admin` em produção. Um teste que passe local por ser
owner não prova nada sobre produção — confira qual role está em uso antes de
concluir.

⚠️ **A armadilha que SOBRA, e ela é real**: no dia em que existir uma linha de
tenant nulo, toda soma "por clínica" escrita hoje vai **silenciosamente deixá-la
de fora** (`NULL = 'x'` nunca é TRUE), e o total por clínica deixará de bater com
o total geral. Não é problema deste sprint, mas o `GROUP BY` que ele escrever é
quem vai carregar isso — **deixe escrito no código qual das duas somas você
quis**.

### 4.2 ✅ DECIDIDO (D153): `groupBy` DIRETO, e NENHUMA view nova

**A view `ai_monthly_spend` não serve para nenhuma das três telas.** Ela agrupa
**só por `period`** (`migration.sql:59-71`): devolve `total_micros` e `chamadas`,
e nada mais. Não tem `kind`, não tem `model`, **não tem `tenantId`** — e o sprint
precisa dos três (7.1 por `kind` e por `provider+model`; 7.2 e 7.3 por `tenantId`).

⛔ **NÃO CRIE VIEW NOVA. NÃO ESCREVA MIGRATION.** Agregue com `groupBy` do Prisma
dentro do `apps/admin`, filtrando por `period`. Decisão do dono em 23/08/2026,
**tomada antes de o sprint começar** para não travar no primeiro dia.

☠️ **O ÍNDICE JÁ EXISTE E FOI CRIADO PARA ESTA TELA.** A migration
`20260820130000_ai_usage` traz `AiCallUsage_period_kind_idx` com este comentário:

> *"Soma GLOBAL do mês por tipo de chamada — **a leitura do painel da Zyma**, que
> roda cross-tenant (papel `zyma_admin`, BYPASSRLS) e por isso não pode se apoiar
> no índice de cima, cuja primeira coluna é o tenant."*

Alguém no sprint 2 já previu esta tela e deixou o índice pronto. Os três
disponíveis: `(tenantId, period)` para a ficha do cliente · `(period, kind)` para
o painel e para a lista · `(createdAt)`.

☠️ **E a razão que criou a view existente NÃO se aplica ao painel** — é o que
mais engana aqui. Ela nasceu porque o runtime da clínica (`zyma_app`) é
**NOBYPASSRLS** e não conseguia somar cross-tenant; a própria migration diz que
*"conceder BYPASSRLS ao runtime resolveria em uma linha e abriria o consumo de
toda a base"*. **O painel já tem `BYPASSRLS`.** Copiar o desenho por semelhança
seria decidir por INÉRCIA — o mesmo modo de falha que a D145 nomeou.

**Volume dimensionado** (não estimado a esmo), por `entitlements.ts:133-173`: Pro
= 1.500 mensagens/mês, e **cada mensagem grava 2–3 linhas** porque o laço volta ao
modelo. Clínica no teto ≈ 4–5 mil linhas/mês; 50 clínicas de perfil misto,
50–150 mil. Um `groupBy` com `period` na primeira coluna do índice opera nessa
faixa sem esforço.

⚠️ **O QUE VOCÊ HERDA JUNTO COM A DECISÃO, e o gate vai cobrar**: o painel passa
a tocar a **tabela de chamadas**, não um agregado. ⛔ **O
`verificar-seguranca:full` tem alvo nomeado por isso** — provar que a query
devolve **AGREGADO, nunca linha de chamada com `refId`**. É o que preserva a
intenção do "objeto estreito" da view sem pagar a migration.

⚠️ **`model` NÃO está indexado**: agrupar por `(period, provider, model)` filtra
pelo índice e agrupa em memória. Irrelevante nesta faixa; é o **gatilho de
reabertura** escrito na D153. Se a tela ficar lenta, virar view é refactor local
— e o `groupBy` fica como referência do número certo.

### 4.3 ⚠️ NÃO EXISTE NADA DE PTAX — nem adapter, nem port, nem fetch

O `usdToBrlSource` já sabe distinguir `'ptax'` de `'manual'`, e o schema já
guarda a data. **Mas ninguém busca cotação em lugar nenhum do repositório.** Os
critérios `AC-7.1.4` e `AC-7.1.5` são **integração externa NOVA**, com timeout
de 3s, sem retentativa, e com fallback manual que nunca bloqueia o cadastro.

⚠️ **Isso encosta nas 4 defesas da `integrar-servicos`** e na regra do
`check-provider-error-body` (que roda no lint): ⛔ **nunca embutir o corpo do
erro do provedor na mensagem NEM no `cause`** — o Sentry serializa a cadeia.
Leia `packages/core/src/adapters/gemini-llm.ts` como modelo, **não** o
`bry-signature.ts` (a exceção declarada dele é justamente o antipadrão).

## 5. ☠️ A ARMADILHA Nº 1 DO SPRINT: os DOIS "Medido"

A SPEC dedica um bloco inteiro a isto e ele é o parágrafo mais importante do
sprint. Em resumo:

Depois deste sprint o painel terá **dois números chamados "Medido", com
aritméticas diferentes, e os DOIS estarão certos**:

- `/financeiro/custos` (sprint 12 do admin, já implementado): **recarga de IA do
  período ÷ consultas do período** — conferência contra a FATURA;
- `/financeiro/ia` (esta 7.2): **soma de `AiCallUsage.costMicros`** — tokens ×
  preço, por chamada — ATRIBUIÇÃO por cliente.

⛔ **ROTULE OS DOIS PELA FONTE**: "medido por chamada" × "medido pela recarga".
Rótulo idêntico para números que discordam é como nasce o bug de número errado
que não tem número errado.

⚠️ **E há uma terceira razão para eles não baterem, que precisa estar NA TELA**:
o `AiCallUsage` cobre só o **LLM**. ☠️ **O Deepgram segue sem medição**, então a
soma por chamada é **PISO, não total**. Uma tela que chame isso de "o custo de
IA" está mentindo por omissão.

## 6. As quatro features, e onde cada uma dói

**7.1 — aba `/financeiro/ia` + CRUD de preço** (7 criteria). Página NOVA no
admin. O mais fácil de errar é o `AC-7.1.2`: sem `AiModelPrice` cadastrado,
mostrar **TOKENS** e dizer que o custo está indisponível. ⛔ **R$ 0,00 ali é
mentira com cara de número** — e a distinção "sem consumo" × "indisponível" já
está cravada no `api-cost-block.tsx`; herde-a, não a reinvente.

**7.2 — Medido ao lado de Estimado** (3 criteria). O `AC-7.2.2` é uma trava
contra você mesmo: o aviso do B244 **não pode** ser removido por "agora temos o
medido". A DIFERENÇA entre os dois é a informação, e ela só se lê se as duas
origens continuarem visíveis. ⚠️ Diferença negativa aparece **com o sinal** —
esconder é o jeito de a estimativa nunca ser corrigida.

**7.3 — coluna "IA (mês)"** (5 criteria). O `AC-7.3.2` pede **usadas / limite**
("412 / 500"), não o número solto — sem denominador ninguém sabe se a clínica
está confortável ou raspando. ⛔ E **exceção por tenant mostra o limite DA
EXCEÇÃO**. O `AC-7.3.4` é regressão do **B49**: a coluna só a partir de `xl`, e
a opção entra no `SortSelect` para 640–1280px. ⚠️ **Isso se mede na bancada**,
com o método do gate de design do sprint 6 — e mede-se em MAIS DE UMA largura,
que é a lição que custou uma reprovação lá.

**7.4 — alerta em 75% e 95%** (7 criteria, `integracao`). A superfície de teste
está declarada na SPEC: **`apps/web/lib/ai-usage.ts` e o `EmailPort` com stub —
não a caixa de entrada.** Idempotência por `mês+limiar`, no molde do débito de
franquia (`consumeAssistantMessage`). ⚠️ O caso alternativo mais fácil de
esquecer: **gasto pula de 60% para 97% numa chamada só → dispara os DOIS
e-mails**, senão o histórico mente sobre o mês.

## 7. Evidência antes de afirmar — a régua desta casa

- **Trava se prova por MUTAÇÃO.** Quebre de propósito, veja vermelho, reverta no
  `finally`. ☠️ **E não confie na SUA lista de mutações**: no sprint 6 as dez
  que o coder escolheu à mão passaram TODAS de primeira, e os cinco achados
  vieram do sensor mecânico, da medição física e do `evaluator`.
  **Rode `scripts/discriminacao.py`** (skill `testar-sistema`, `--sujo` porque a
  árvore terá trabalho não commitado).
- ☠️ **ASSERÇÃO VERDADEIRA SOBRE O OBJETO ERRADO** — foi assim que o sprint 6
  reprovou, duas vezes. Um teste afirmava que o botão ocupa a mesma caixa do
  ícone: verdade, **num cartão que não tem ícone**. Outro montava os próprios
  quatro botões em vez de ler os quatro do produto. **Pergunte de cada caso: ele
  exercita a INSTÂNCIA que o critério nomeia, ou uma que eu construí?**
- ☠️ **TRAVA DE GEOMETRIA LIDA DO FONTE APROVA A GEOMETRIA ERRADA** (regra nova).
  Meça com a bancada: dev server de pé, folha COMPILADA, marcação real,
  `getBoundingClientRect()`. ⚠️ **Em mais de uma largura.** ⛔ E o limite da
  bancada: **só existem na folha compilada as classes que o app JÁ USA** —
  variante candidata com classe nova mede errado.
- ☠️ **COMENTÁRIO QUE AFIRMA UMA MEDIÇÃO É TRATADO COMO PROVA** (regra nova, 4
  IDs de lastro). Escreva o número medido, ou escreva que não mediu.
- ⚠️ **`check-spec-tags` valida TAG existente, não COBERTURA** (B414). A tag vai
  no título do `it()`, **numa linha só**.
- ⚠️ **`pnpm lint` da raiz ≠ `turbo run lint`**: quatro travas rodam ANTES,
  encadeadas por `&&`. **Leia o COMEÇO da saída.** ⚠️ E aqui rodam TRÊS guards
  do admin além delas — `check-admin-access`, `check-grants-vs-code` e o de
  dado clínico.
- ⚠️ **Env nova precisa entrar no `turbo.json`**, senão o eslint reprova.
  (`ASSISTANT_MONTHLY_BUDGET_CENTS` já está; `RESEND_API_KEY`, confira.)

## 7b. Baselines — remeça, não copie

Ao fim do sprint 6, em `dev` (`878e3a9`, empurrado): `@repo/core` **873** ·
`@repo/contracts` **537** · `apps/web` **872 + 56 pulados** (sem banco) ·
`pnpm lint` da raiz **verde**. Em recorte com banco (B407):
`assistant-superficies-sprint6.db` **6** · `assistant-escrita.db` 15 ·
`assistant-escrita-sabotagem.db` 5 · `assistant-marca-horario.db` 6.

⚠️ **Você vai mexer em `apps/admin`, que o sprint 6 não tocou** — meça a
baseline dele antes de começar.

## 8. Limites que não se negociam

- ⛔ **D111 — a cotação é SNAPSHOT.** Nunca rebuscada. Um relatório de julho que
  muda de número em setembro porque o dólar mudou é pior que relatório nenhum.
- ⛔ **Preço é APPEND-ONLY** — na tela e no banco. O grant não dá `UPDATE`.
- ⛔ **Invariante 8: sem `recordAdminAudit`, sem dado.** Vale para a LEITURA.
- ⛔ **Nada de conteúdo de conversa no e-mail** (invariante 5), e o `AC-7.4.6`
  manda o teste asserir a AUSÊNCIA.
- ⛔ **O `progress` só se move pelo `evaluator`.**
- ⛔ **Nada de `migrate:prod`.** É do dono. ✅ **E este sprint não deveria
  precisar de migration nenhuma**: a D153 mandou agregar por `groupBy`, e o
  schema de `AiModelPrice` já tem todos os campos que os critérios pedem. Se
  você se pegar escrevendo uma, **pare e confira se não é a view que a D153
  recusou** — e, se for outra coisa, ela espera a janela de corte, que é do dono.
- ⛔ **Não empurre nada sem autorização explícita do dono.**
- ⛔ **`git add` é por CAMINHO — nunca `-A`, nunca `.`** Neste checkout convive
  trabalho de outra sessão (os dois arquivos da `SPEC-ICP-CERTILLION`).

## 9. Antes de marcar `review`

- **Os CINCO gates** rodados, com relatório em `docs/gates/assistente-ia-7-*`.
- `gates_executados` na forma canônica: `resultado` / `evidencia` /
  `achados_abertos`. É `achados_abertos` que o `evaluator` consome.
- **Cada critério com PASS/FAIL e a prova citada por `arquivo:linha`.**
- Rode o gate `sincronizar-docs` e depois chame o `evaluator`.
- ⚠️ **Ao briefar o `evaluator`, mande-o desconfiar de você, e liste onde.** No
  sprint 6 ele reprovou a 1ª rodada com três bloqueios e achou mais dois na 2ª,
  todos reais. Foi isso que fez as duas renderem.

## 10. O entregável

> Em `/financeiro/ia` o sócio vê quanto a Zyma gastou de IA no mês, quebrado por
> scribe/importação/assistente e por modelo; em `/clientes` ordena por consumo;
> e na ficha do cliente vê estimado e medido lado a lado com a diferença
> visível.
```

---

## O que o dono precisa saber antes de soltar isto

- ✅ **NENHUM DOS TRÊS ITENS DA SEÇÃO 4 ESPERA VOCÊ.** A 4.2 era a única decisão
  de verdade e você a tomou em 23/08 (**D153**: `groupBy` direto, sem view nova,
  porque o índice desta tela já existe desde o sprint 2 e a restrição que criou a
  view não vale no painel). A 4.1 e a 4.3 nunca foram decisão. ⚠️ **Isso foi
  buscado de propósito**: um sprint que trava no primeiro dia esperando decisão
  ficaria sem dono depois de 25/08.
- **É o maior sprint da SPEC** — 4 features, 22 criteria, 5 gates, e o único que
  atravessa `apps/admin` e `apps/web` ao mesmo tempo. Não cabe numa sessão.
- **A metade de trás já existe.** `ai-usage.ts` tem soma do mês, teto e cache; o
  schema de preço tem todos os campos que os critérios pedem; os GRANTs estão
  postos. O que falta é sobretudo **tela** e a **integração do PTAX**.
- ⚠️ **Este sprint expõe em tela a atribuição por `refId`** — e o "Não repetir"
  do `AGENTS.md` já avisa que um `buildLLM()` memoizado carimbaria todas as
  linhas com o `refId` do primeiro job, sem quebrar nada e sem teste vermelho.
  Se o número por cliente vier estranho, **olhe ali antes de olhar a query.**
- **Custo de API**: o gate `:falhas` sabota o **Resend**, não um provedor de LLM.
  O `AC-7.1.4` chama o **Banco Central**, que é gratuito. Nenhum gate deste
  sprint queima crédito de IA.
- **Nada aqui destrava o go-live.** A `P13` continua sendo o bloqueio, e ela é
  jurídica.
