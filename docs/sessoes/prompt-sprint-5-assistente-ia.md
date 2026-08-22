# Prompt — Sprint 5 da `SPEC-ASSISTENTE-IA`

> Escrito em 22/08/2026, logo depois de o sprint 4 fechar `done` por aprovação do
> `evaluator` na **4ª rodada**. Cita arquivo e IDs; **não cola o JSON** — quem
> executa lê a fonte canônica (`docs/specs/SPEC-ASSISTENTE-IA.json`, sprint 5).
>
> **Pré-requisito**: sprint 4 `done`. ✅ Está, e mergeado em `dev`.
>
> ☠️ **Este é o sprint em que a IA passa a MEXER no dado.** Até aqui ela só lia.
> Risco ALTO, 3 features, 14 acceptance criteria, **cinco gates** — os mesmos do
> sprint 4, e pela mesma razão escrita no `gates_razao`: *"escrita em dados de
> paciente e financeiro a partir de entrada de modelo → o piso mais alto, sem
> discussão."*
>
> ⚠️ **São menos criteria que o sprint 4 (14 contra ~35) e isso NÃO quer dizer
> menos trabalho.** O sprint 4 gastou uma sessão inteira e quatro rodadas de
> `evaluator` — e nenhuma delas o reprovou por código: foram todas erro de
> MOLDURA (detector cego, fixture sem o mecanismo, gate registrado verde com o
> relatório vermelho, assinatura humana re-carimbada). Planeje várias sessões.
>
> ⚠️ Escrito para ser executado **sem o autor por perto**. Se algo aqui divergir
> da SPEC, **a SPEC manda** — e reporte a divergência.

---

## Cole isto na sessão de código

```
Sprint 5 — Agir pelo usuário · SPEC-ASSISTENTE-IA · Zyma

## 1. O ritual, que não é burocracia

Rode a skill `painel` (ela faz handoff para `contexto-projeto`, Passo 0: modo,
tipo, workflow). Modo: MODERADO · Tipo: SaaS/produto próprio · Workflow: W2.
Ao fim do Passo 0, rode `python .claude/sessao.py --abrir`.

⚠️ O marcador da sessão MORRE a cada `SessionStart`. Se uma escrita for barrada
no meio do trabalho, é isso — rode `--abrir` de novo. Derrubou quatro rodadas de
agente no sprint 2 e ainda mordeu no 4.

⚠️ `python .claude/sessao.py --status` aponta para o primeiro sprint
`in_progress` que encontra entre TODAS as SPECs — provavelmente não é este.
Ignore o que ele diz e confie neste prompt.

⚠️ **CINCO gates**: `testar-sistema:features` · `testar-sistema:falhas` ·
`verificar-seguranca:full` · `conserta-design-ruim` · `acessibilidade`. Modo de
sessão não rebaixa nenhum.

⛔ **OS RELATÓRIOS SE CHAMAM `assistente-ia-5-*`, NUNCA `5-*`.** Já existem
`5-acessibilidade.md`, `5-conserta-design-ruim.md`, `5-testar-sistema-features.md`
e `5-design-dashboards.md` em `docs/gates/`, e são de OUTRA spec. Escrever sem o
prefixo apaga o trabalho de outro sprint.

## 2. Leia, nesta ordem

- `AGENTS.md`: a seção **Estado atual** inteira, as **Invariantes clínicas e
  legais**, e o **"Não repetir"** — que ganhou duas regras novas no fechamento do
  sprint 4, e as duas mordem aqui.
- `docs/specs/SPEC-ASSISTENTE-IA.json`, sprint 5 COMPLETO: 3 features, 14
  criteria taggeados `@spec:AC-5.*`, e os **casos_alternativos** de cada uma —
  eles são metade do escopo, não decoração.
- As decisões: **D101** (ferramenta é invólucro sobre a action), **D102**
  (`can()` duas vezes), **D103** (nada clínico), **D104** (proposta +
  confirmação), **D123** (`href` montado pelo executor), **D132** (primeiro
  nome), **D140** (a ferramenta devolve NOME, não id).
- `docs/gates/assistente-ia-4-*.md` — os SEIS relatórios do sprint 4. Em
  especial a 2ª passada do `testar-sistema:features` e a seção final dele sobre
  a purga: as duas contam como um gate envelhece no mesmo dia.
- ☠️ **`gaps_conhecidos` e `decisoes_pendentes_do_dono` INTEIROS.** O sprint 3
  foi reprovado na 1ª rodada porque um pedaço do escopo dele morava fora do
  objeto do sprint e ninguém foi lá.

## 3. A ordem que a arquitetura impõe

5.1 → 5.2 → 5.3, e não é preferência: o cartão não existe sem a action, e a
action não existe sem a tabela.

⚠️ **Escreva o teste ANTES da implementação, e COMMITE os dois separados.** O
`evaluator` observou nas QUATRO rodadas do sprint 4 que a ordem red→green não
tem rastro em commit nenhum: teste e implementação vieram sempre juntos, e
"escrevi o teste antes" virou alegação em vez de evidência. Não é sanável
retroativamente. Aqui é feature de risco ALTO — a ordem é a prova.

## 4. As três features

### 5.1 — `AssistantProposal` + expiração (`database`)

Migration aditiva, RLS, índice `(state, expiresAt)`.

☠️ **FK COMPOSTA `(id, tenantId)`, não FK simples.** A checagem de chave
estrangeira do Postgres **NÃO passa pela RLS** — a policy e a FK deixam passar
escrita cross-tenant pelo meio das duas. O sprint 4 aprendeu isso na
`AssistantMessage` e a conferência de produção valida a composta **pelas duas
colunas**. Toda FK desta tabela que atravesse tenant é composta.

⚠️ **A expiração é do RELÓGIO, na LEITURA** — nunca de um job. Proposta com
`expiresAt` no passado é EXPIRED mesmo que varredura nenhuma tenha rodado, e há
teste com data manipulada. (Se você está pensando "e um cron?": leia a B415
antes. A purga do sprint 4 provou o custo de depender de agendador.)

⚠️ **A transição PENDING→CONFIRMED é condicional NO UPDATE**, no molde do
`incrementUnderLimit` que o repo já usa. Duas confirmações paralelas: uma
executa, a outra leva 409. Teste de corrida, não raciocínio.

⚠️ **Tabela nova nasce gravável pelo `zyma_app`** — aqui isso é o CERTO (o
runtime grava a proposta). Rode `check-app-write-grants.mts` mesmo assim, para o
grant ser decisão e não acidente.

⛔ **NUNCA edite uma migration já aplicada.** E o `--shadow-database-url`
apontado para o banco real APAGOU o banco em 06/08/2026 — há hook bloqueando
desde 07/08, mas saiba por que ele existe.

⛔ **`migrate:prod` é do DONO, não seu.** Você não tem, nem deve ter, credencial
de produção. O sprint 4 resolveu isso com um script SOMENTE-LEITURA que o dono
roda e cola a saída (`packages/db/scripts/conferir-sprint4-prod.mts`, com fusível
de host). **Faça o irmão dele para o sprint 5** — é o que fecha o critério de
migration sem você tocar em produção.

### 5.2 — Executores, `confirmAssistantProposal`, gate duplo e auditoria (`auth`)

As 7 ferramentas de escrita: `agendar_consulta`, `remarcar_consulta`,
`cancelar_consulta`, `cadastrar_paciente`, `mover_paciente_de_estagio`,
`lancar_recebimento`, `abrir_chamado_de_suporte`.

☠️ **A invariante 3 é o coração deste sprint**: NENHUM executor de escrita é
alcançável a partir do laço. O `AC-5.2.2` pede o teste que roteira o stub para
chamar `agendar_consulta` e assere que **a agenda continua VAZIA** e que nasceu
uma proposta PENDING. Se esse teste passar com o executor alcançável, ele não
está medindo nada.

☠️ **Os argumentos vêm do BANCO** (D104/`AC-5.2.3`). A `confirmAssistantProposal`
recebe **um** parâmetro — o id — e há teste de assinatura provando que não há por
onde o cliente injetar outra coisa. `pacienteId` trocado no devtools entre a
proposta e o clique não muda **nada** do que é executado. Isso está no entregável.

⚠️ **`can()` roda DE NOVO na confirmação** (D102). Proposta criada por
ADMIN,MEDICO e confirmada depois de o papel virar SECRETARIA → 403. A permissão
de ontem não autoriza a escrita de hoje.

⚠️ **DOIS `AuditLog` por confirmação**: o `via:'assistant'` e o da própria
action. Um só não distingue o que a pessoa FEZ do que ela AUTORIZOU a IA a fazer.

⚠️ **Action que recusa vira motivo legível.** Conflito de horário não pode virar
erro genérico — o cartão mostra o motivo DA ACTION e a proposta fica REJECTED com
ele.

☠️ **A lição mais cara do sprint 4 mora aqui, e é sobre o CARTÃO**: *quando a
ferramenta não devolve aquilo sobre o que a pergunta é, a assistente improvisa.*
Três ocorrências, mesma causa (B402, B410, `estado_do_plano`), e nas três o
conserto foi **um campo**, não um prompt. O cartão precisa do NOME do paciente e
do NOME do profissional, não dos ids — está no entregável, e é a D140 aplicada
de novo. **Se você se pegar consertando a VOZ, olhe primeiro a FORMA do que ela
recebeu.**

### 5.3 — O cartão de proposta (`frontend`)

Foco ao aparecer, anúncio, Esc **fecha e não confirma**, contagem regressiva,
seis estados, e 375px com botão alcançável sem rolagem dentro do painel.

⚠️ **Vencido: o botão SAI do DOM.** `disabled` mentiria sobre ainda ser possível.

⚠️ **O sprint 4 abriu TRÊS bugs de UI que este cartão pode repetir**: B405 (o
`role="dialog"` prometendo contrato que a implementação não cumpria), B406 (caixa
nascendo junto com a região viva e não sendo anunciada) e a 🔴 do gate de design
(geometria sob a tab bar). Leia os três antes de escrever o cartão — são o mesmo
componente uma camada acima.

⚠️ **A 375px, conferir no DevTools NÃO basta para safe-area**: `env(safe-area-
inset-bottom)` vale **zero** lá. O sprint 4 só fechou aquela 🔴 quando o dono
olhou no aparelho.

## 5. O que este sprint HERDA, e que não está nas features

1. ⚠️ **`horariosSuspeitos` é superfície visível ao usuário SEM critério que a
   cubra.** O laço emite (D138) e o `evaluator` apontou isso nas três últimas
   rodadas. Este sprint mexe no laço e no cartão — é a chance natural. ⛔ **Mas
   não invente o critério sozinho**: proponha ao dono e registre como `D*`. O
   sprint 4 apanhou por redefinir régua sem decisão.
2. ⚠️ **B407 ABERTA**: a suíte do `apps/web` com `RUN_DB_TESTS=1` reprova um caso
   DIFERENTE a cada rodada, por `testTimeout` de 5s sob contenção. **Não é sinal
   confiável.** Rode os arquivos `.db` em recorte isolado e a `@repo/db` inteira;
   declare o que não rodou, como o sprint 4 declarou.
3. ⚠️ **B408 ABERTA** (6 dependências `high` em produção), agendada pelo dono
   para a preparação de produção. Não é sua.
4. ☠️ **Dívida de fidelidade declarada (D131)**: as leituras do assistente são
   camada de SERVIÇO e as telas continuam com a query delas. ✅ **Aqui você anda
   na direção contrária, e isso é bom**: as 7 ferramentas de escrita chamam as 7
   actions de PRODUÇÃO (D101 cumprida de verdade). Não recrie lógica de escrita.
5. ⚠️ **`P13` continua aberta e bloqueia o GO-LIVE**, não o merge. Não tente
   resolvê-la; não a use como desculpa para parar.

## 6. Evidência antes de afirmar — a régua desta casa

- **Trava se prova por MUTAÇÃO.** Quebre o código de propósito, veja o teste
  ficar vermelho, e **reverta no `finally`**. Teste que passa dos dois lados não
  é trava. No sprint 4 uma mutação matou exatamente 2 dos 10 casos — e o retrato
  certo é esse, não "matou todos".
- ☠️ **Um teste que só olha "respondeu 200?" passa no código defeituoso** quando
  o defeito não produz erro. Foi assim na B415: `deleteMany` cross-tenant
  apagando zero linhas e devolvendo 200. Aqui o análogo é uma confirmação que
  "deu certo" sem ter escrito nada. **Assere POR ONDE o código passou.**
- ☠️ **Dublê confirma a forma que VOCÊ escreveu; só o chamador real confirma a
  forma que o Prisma entrega.** A `ClientePurga` tinha teste, tinha dublê, e
  descrevia um cliente que não compila — ninguém viu porque o único chamador de
  produção estava fora do `tsconfig`.
- ⚠️ **`check-spec-tags` valida TAG existente, não COBERTURA** (B414). Critério
  sem nenhum teste taggeado passa verde. A tag vai no título do `it()`, nunca no
  `describe`.
- ⚠️ **`pnpm lint` da raiz ≠ `turbo run lint`**: quatro travas rodam ANTES do
  turbo, encadeadas por `&&`. Se uma reprova, o turbo NEM RODA — e "7/7 verde"
  pode estar sobre um gate vermelho. **Leia o COMEÇO da saída**; `tail` corta
  justamente as travas.
- ⚠️ **Env nova precisa entrar no `turbo.json`**, senão o eslint reprova com
  `turbo/no-undeclared-env-vars`.

## 6b. Baselines — remeça, não copie

Ao fim do sprint 4, em `dev`: `@repo/core` **873** · `@repo/contracts` **529** ·
`@repo/db` **189** com `RUN_DB_TESTS=1` · `apps/web` **771 + 25 pulados** ·
`apps/admin` **1233**. `pnpm lint` da raiz verde (4 travas + 7/7).

⚠️ Estes números são o ponto de partida, não a meta. **Meça de novo** — copiar
baseline foi como o sprint 4 quase publicou um gate desatualizado.

## 7. Limites que não se negociam

- ⛔ **D103 — nada clínico.** Nenhuma ferramenta toca `ProntuarioDraft`,
  `ProntuarioEntry`, `ProntuarioAddendum`, `ConsultationSession.transcript`,
  `Document` ou `ImportedRecord.extraction`. O build fiscaliza.
- ⛔ **D118 — estoque fica INTEIRO fora**, nem leitura.
- ⛔ **Invariante 3**: escrita só por proposta confirmada por humano.
- ⛔ **Invariante 5**: corpo de conversa não vai para log nem para o Sentry, e
  corpo de erro de provedor não entra em mensagem nem em `cause`.
- ⛔ **Nada de `migrate:prod`.** É do dono.
- ⛔ **Não empurre nada sem autorização explícita do dono.**
- ⛔ **`git add` é por CAMINHO — nunca `-A`, nunca `.`** Neste checkout convive
  trabalho de outra sessão (os dois arquivos da `SPEC-ICP-CERTILLION`), e ele já
  vazou para dentro de um commit uma vez.

## 8. Antes de marcar `review`

- Os cinco gates rodados, com relatório em `docs/gates/assistente-ia-5-*`.
- `gates_executados` na forma canônica: `resultado` / `evidencia` /
  `achados_abertos`. É `achados_abertos` que o `evaluator` consome.
- **Cada critério da 5.x com PASS/FAIL e a prova citada por arquivo:linha.** O
  sprint 4 abriu uma fresta de processo por ter uma feature inteira sem
  pass/fail por critério, e o `evaluator` a achou.
- Rode o gate `sincronizar-docs` e depois chame o `evaluator`.
- ⛔ **NÃO mova o `progress` você mesmo.** Quem move é o `evaluator`. No sprint 4
  um coder escreveu `done` num commit que declarava dois critérios vermelhos, e
  a 3ª rodada teve de desfazer.
- ⚠️ **Ao briefar o `evaluator`, mande-o desconfiar de você.** Nas quatro rodadas
  do sprint 4 o que ele achou foi erro de MOLDURA do coder, nunca erro de código.
  Foi isso que fez as quatro renderem.

## 9. O entregável

> *"Marca retorno da Maria pra quinta às 14h"* produz um cartão que nomeia
> paciente, data, hora e profissional; o clique cria a consulta pela
> `createAppointment`; a agenda mostra; o `AuditLog` tem duas linhas; e um
> `pacienteId` trocado no devtools entre a proposta e o clique **não muda nada**
> do que é executado.

São seis afirmações. **Cada uma precisa de um caso**, e o do devtools é o que
separa este sprint de uma demo bonita.
```

---

## O que o dono precisa saber antes de soltar isto

- **É o sprint em que a IA passa a escrever.** Até aqui, o pior caso era ela
  dizer uma bobagem. A partir daqui, o pior caso é uma consulta agendada, um
  paciente criado ou um recebimento lançado que ninguém pediu. A D104 (proposta +
  confirmação) é o que segura isso, e ela só vale se a invariante 3 for medida —
  não declarada.
- **O sprint 5 NÃO destrava o go-live.** A `P13` continua sendo o que bloqueia, e
  ela é jurídica. Vale lembrar que o dossiê está pronto desde 22/08 e que você
  decidiu enviá-lo ao Dudu quando a SPEC inteira fechar — o custo dessa escolha
  está escrito na própria pendência.
- **Sobra uma decisão sua no meio do caminho**: o `horariosSuspeitos` é superfície
  visível ao usuário e não tem critério que a cubra. O `evaluator` apontou três
  vezes. Este sprint é a chance natural de fechar, e a decisão de COMO é sua.
- **Não há canária neste sprint** — nenhum gate chama provedor. Custo de API:
  zero.
