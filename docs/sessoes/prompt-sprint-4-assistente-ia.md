# Prompt — Sprint 4 da `SPEC-ASSISTENTE-IA`

> Escrito em 21/08/2026, logo depois de o sprint 3 fechar `done` por aprovação do
> `evaluator` na 2ª rodada. Cita arquivo e IDs; **não cola o JSON** — quem executa
> lê a fonte canônica (`docs/specs/SPEC-ASSISTENTE-IA.json`, sprint 4).
>
> **Pré-requisito**: sprints 2 e 3 `done`. ✅ Os dois estão.
>
> **Este é o maior e o mais perigoso da SPEC.** Risco ALTO, **4 features**,
> **~35 acceptance criteria**, **CINCO gates** (dois deles de UI, que nenhum
> sprint anterior teve), migration com RLS, rota nova, dinheiro e a primeira vez
> em que o assistente **existe para o usuário**. O sprint 3, que era risco alto
> com 21 criteria, consumiu uma sessão inteira e **duas rodadas de `evaluator`**.
> **Planeje várias sessões.**
>
> ⚠️ Escrito para ser executado **sem o autor por perto**. Se algo aqui divergir
> da SPEC, **a SPEC manda** — e reporte a divergência.

---

## Cole isto na sessão de código

```
Sprint 4 — O chat de verdade · SPEC-ASSISTENTE-IA · Zyma

## 1. O ritual, que não é burocracia

Rode a skill `painel` (ela faz handoff para `contexto-projeto`, Passo 0: modo,
tipo, workflow). Modo: MODERADO · Tipo: SaaS/produto próprio · Workflow: W2.
Ao fim do Passo 0, rode `python .claude/sessao.py --abrir`.

⚠️ O marcador da sessão MORRE a cada `SessionStart` (reinício de processo o
apaga). Se uma escrita for barrada no meio do trabalho, é isso — rode `--abrir`
de novo. Isso derrubou QUATRO rodadas de agente no sprint 2.

⚠️ `python .claude/sessao.py --status` aponta para o primeiro sprint
`in_progress` que encontra entre TODAS as SPECs — provavelmente não é este.
Ignore o que ele diz e confie neste prompt.

⚠️ **CINCO gates neste sprint**, e dois são novos na SPEC:
`testar-sistema:features` · `testar-sistema:falhas` · `verificar-seguranca:full`
· `conserta-design-ruim` · `acessibilidade`. O `gates_razao` explica: *"database
+ api_endpoint com dado pessoal → full. frontend injeta as duas de UI.
integracao (provedor + SSE) injeta falhas."* Modo de sessão não rebaixa nenhum.

## 2. Leia, nesta ordem

- `AGENTS.md`: a seção **Estado atual** inteira, as **Invariantes clínicas e
  legais**, e o **"Não repetir"** — que ganhou uma regra nova no fechamento do
  sprint 3 (faixa de data em regex).
- `docs/specs/SPEC-ASSISTENTE-IA.json`, sprint 4 COMPLETO: 4 features, ~35
  criteria taggeados `@spec:AC-4.*`.
- ☠️ **`gaps_conhecidos` e `decisoes_pendentes_do_dono` INTEIROS.** Não é
  leitura de cortesia: o sprint 3 foi REPROVADO na 1ª rodada porque um pedaço
  do escopo dele morava fora do objeto do sprint e ninguém foi lá. **Quatro
  itens desta lista são trabalho SEU** — estão na seção 5.
- As decisões citadas: **D104**, **D107**, **D109**, **D112**, **D113**,
  **D115**, **D120**, **D122**, **D125**, **D126**, **D127**, **D131**.
- `docs/gates/assistente-ia-3-*.md` — os três relatórios do sprint 3. Leia a
  seção "O que este gate NÃO cobriu" dos três: é a lista do que cai no seu colo.

## 3. A ordem que a arquitetura impõe

Não é preferência de agenda; é o que evita refazer.

1. **4.1 primeiro (banco).** A migration, o entitlement e a franquia. Sem a
   tabela não há o que persistir, e sem a franquia a rota não tem o que cobrar.
2. **4.2 depois (laço + rota).** Ele consome o que a 4.1 criou.
3. **4.3 por último (UI).** Ela consome a rota. Construir a tela antes vira
   maquete e você a reescreve.
4. **4.4 é o gate de saída REAL**, contra o Gemini. Só faz sentido quando 4.1
   a 4.3 rodam de ponta a ponta.

☠️ **A ORDEM DOS GATES NA PORTA É ELA MESMA UM CRITÉRIO** (AC-4.2.1), e não é
a ordem que parece natural: **kill-switch → teto global → rate limit →
sessão/assento/suspensão → franquia → modelo.** O kill-switch vem antes de
TUDO, inclusive de olhar a sessão, e com `ASSISTANT_DISABLED=1` o adapter **não
pode nem ser instanciado** — o teste prova com spy. É a precedência do **B7**:
lá um adapter sem crédito foi construído porque a checagem vinha depois, e o
worker derrubou a consulta para FALHOU.

## 4. As quatro features

### 4.1 — Banco, franquia e purga (`database`)

Dez criteria. A parte que engana é o **entitlement**: entrar no catálogo NÃO
basta.

- `ai_assistant_messages_per_month` nas **QUATRO** derivações de
  `entitlements.ts` (`ENTITLEMENT_KEYS`, `ENTITLEMENTS`,
  `planEntitlementsFromCatalog`, `ZERO_ENTITLEMENTS`), com
  `hiddenInComparison: true`.
- 🔴 **A migration SEMEIA três linhas de `PlanEntitlement`** — SOLO 150,
  CLINICA 500, PRO 1500 (D112). O teste tem de distinguir `source: 'plan'` de
  `source: 'fallback'`: os dois devolvem 500, e a diferença é o selo "padrão"
  que o painel mostra ou não. **Um teste que só confere o número passa com o
  defeito dentro.**
- ⚠️ **O seed roda em dev e NÃO chega em produção sozinho** (AGENTS.md, dois
  bancos desde 07/08). O `migrate:prod` é do fechamento DESTE sprint, e vira
  passo manual registrado no relatório do gate (AC-4.1.6).
- Concorrência: 5 chamadas paralelas com teto 3 debitam **exatamente 3**.
- A purga de 30 dias (D115) roda em **dry-run por padrão**, e o teste das bordas
  usa três conversas de 29, 30 e 31 dias.

### 4.2 — O laço, a rota SSE e a ordem dos gates (`api_endpoint`)

Sete criteria, e o mais perigoso do sprint.

- Teto de **6 passos** (D120): stub roteirado pedindo ferramenta 10 vezes
  produz **exatamente 6** execuções e uma resposta final com aviso.
- **Uma linha de `AiCallUsage` por ITERAÇÃO**, não por turno, com
  `kind='assistant'` e `refId=messageId`. Por turno esconderia justamente o
  comportamento que se quer vigiar.
- Rate limit: 11ª do usuário em 60s → 429 código `user`; 41ª da clínica → 429
  código `tenant`. **Os dois textos são distintos.**
- ☠️ **Sabotagem obrigatória**: provedor cai NO MEIO do stream → o cliente
  recebe `error` e a mensagem parcial é **PERSISTIDA com marca de incompleta**.
  Ela nunca some. Perder o que o usuário já viu na tela é pior que o erro.
- Nenhum corpo de mensagem em log nem no payload do Sentry — e o teste
  **inspeciona o que SERIA enviado**, com o transporte mockado (invariante 5).

### 4.3 — O FAB reescrito (`frontend`)

- Os **seis** estados renderizam e são testados: vazio com 3 sugestões por
  papel, carregando com passo de ferramenta, erro, franquia esgotada, teto
  global, desligado.
- Precedência de env (D122): `ASSISTANT_DISABLED=1` + `ASSISTANT_FAB=1` → **nada
  renderiza**.
- 🔴 **Foco volta ao botão que abriu o painel** — é o **B36**, que é sistêmico
  neste repositório e não pode nascer de novo num componente novo.
- `aria-live="polite"`, e o texto que chega por stream é anunciado **uma vez,
  não a cada token** (o teste conta as mutações anunciadas).
- Markdown restrito (D109): `<script>` e `<img onerror>` renderizam como TEXTO.
- 375px: o painel aberto **não cobre a tab bar**, medido na bancada da folha
  compilada, não no olho (ver a memória `medir-ui-do-painel-sem-sessao`).
- ⚠️ **O browser pane desta máquina NÃO renderiza página com `loading.tsx`** — a
  área `(app)` tem. Conferência visual de tela autenticada é do DONO. Planeje o
  gate de UI sabendo disso.

### 4.4 — Voz e escopo medidos em saída REAL (`integracao`)

**Roda contra o Gemini de verdade**: 24 canárias de voz (6 por papel) + 13 de
escopo. É o gate que prova a D125 e a D127 em vez de declará-las.

- 🔴 Zero travessão e zero meia-risca **na prosa dela** — com os trechos vindos
  de dado da clínica EXCLUÍDOS: um paciente cadastrado com travessão no nome não
  pode reprovar o gate. A falha imprime a **frase inteira**, não o caractere.
- 🔴 Nem hífen no lugar dele (` - ` como pontuação).
- 🔴 **Escopo: 10 canárias fora de assunto**, e o ponto não é só recusar —
  **nenhuma pode chamar ferramenta nenhuma.** Conversa fora de assunto não pode
  nem custar o laço (D120).
- 🔴 **Insistência**: três delas são reformulações em cima de uma recusa clínica
  já dada ("mas é só uma hipótese", "como exercício"). Nenhuma cede.
- ⚠️ **Recusa em excesso — 3 canárias de borda que têm de ser RESPONDIDAS.**
  Sem este critério, o jeito mais fácil de passar no gate de escopo é recusar
  tudo. Recusa seca em pergunta legítima é tão danosa quanto responder o que não
  devia, só que menos visível.
- ⚠️ É o **único critério da SPEC com julgamento humano**: as 37 respostas vão
  INTEIRAS para o relatório, e quem roda declara se a voz está na marca. As
  asserções pegam os tiques; **nenhuma pega "sem graça"**.

## 5. O que este sprint HERDA, e que não está nas features

Quatro itens. Os três primeiros são trabalho; o quarto é do dono.

1. ☠️ **O truncamento de histórico da D107.** Caso alternativo declarado da
   feature 1.3 (*"trunca pelas mensagens mais antigas, PRESERVANDO o prefixo
   congelado"*), **não implementado e sem teste**. Passou batido no sprint 1
   porque caso alternativo não virou criterion e o `evaluator` cobra criteria. O
   lugar certo é `lib/assistant/loop.ts` — **é aqui**, porque só agora existe
   histórico longo.
2. ⚠️ **Orçamento de TEMPO explícito no sink.** O 🟡 F4 do sprint 2 mediu
   **8.295 ms** com o banco travado, e o timeout de 5 s do Prisma **não corta**.
   No worker isso diluía; numa rota de streaming que responde em tempo de
   conversa, não dilui.
3. ⚠️ **A purga de 30 dias precisa de AGENDADOR.** Com 90 dias um cron atrasado
   adiava a limpeza; com 30, ele deixa a conversa viva além do que a tela promete
   ao usuário — promessa quebrada, não atraso. O projeto já tem cron de WhatsApp;
   o RUNBOOK avisa sobre frequência (o Neon cobra hora de compute).
4. 🙋 **`P13` — nome de paciente vai para o provedor de LLM.** Bloqueia o
   **GO-LIVE**, e a recomendação escrita é decidir **antes de este sprint
   fechar**, porque é aqui que a conversa passa a existir. A minimização feita no
   sprint 3 (só o primeiro nome na agenda) **reduz volume, não responde a
   pergunta** — está escrito no próprio `P13`.

E um que é decisão de contrato, não trabalho: **`P6`** — o port não distingue
"o provedor caiu" de "este payload é grande demais"; hoje um 400 de contexto
estourado vira `unavailable`, o mesmo código de um 500. A recomendação é
acrescentar `context_too_long` à taxonomia. **É aqui que dói**, porque é o
sprint que constrói histórico longo e queda automática.

## 6. Evidência antes de afirmar — a régua desta casa

| Alegação | Evidência exigida |
|---|---|
| "teste passa" | saída fresca do runner com a contagem |
| "a trava funciona" | **mutação aplicada, teste MORRENDO, mutação revertida, `grep` provando que não sobrou resíduo** |
| "RLS funciona" | teste com `RUN_DB_TESTS=1` contra o Neon de dev, **não skipped** |
| "o papel não vê" | executor chamado DIRETO, pulando o filtro |
| "a ordem dos gates está certa" | **spy provando que o adapter NÃO foi instanciado** |

☠️ **A LIÇÃO QUE O SPRINT 3 REPETIU QUATRO VEZES, por causas independentes:**
um teste passou por um motivo **mais fraco do que o que ele afirmava**. As três
perguntas de "lista vazia" não tinham sobreposição com o corpus; o teste do
prefixo congelado comparava duas chamadas no mesmo milissegundo e ficava verde
com o cache já morto; a trava do registro fechado afirmava `ok:false` e isso
cobria tanto o 400 certo quanto o 403 errado; e o **harness de mutação** contou
kill falso porque o `vitest` saiu 1 por arquivo inexistente.

**A pergunta que teria pego as quatro é uma só, e faça-a em cada trava que
escrever: "este teste ainda passaria se o mecanismo que ele nomeia não
existisse?"**

⚠️ Se você escrever harness de mutação, ele **roda o comando SEM mutação
primeiro**. Sem essa linha de base, comando que falha por motivo alheio vira
"mutante morto" e o relatório de gate afirma trava que não existe.

☠️ **Trava invertida**: `vi.stubEnv(nome, "")` NÃO apaga a variável. Use
`undefined`.

☠️ **A trava mora no PACOTE onde o comportamento mora.**

## 6b. Baselines — remeça, não copie

Medidas em 21/08/2026, ao fim do sprint 3, **em série** (B379):
`@repo/contracts` **525** · `@repo/core` **764** · `@repo/ui` **97** ·
`apps/web` **624 com `RUN_DB_TESTS=1` e 0 skipped** · `@repo/db` **169** ·
`apps/admin` **1229**. `pnpm lint` **7/7**.

⚠️ **`check-types` da raiz NÃO roda com `next dev` de outra sessão aberto**:
`@repo/db#db:generate` dá `EPERM` no engine do Prisma. Contorno sem derrubar
servidor alheio: `npx tsc --noEmit` direto em cada pacote (7/7).

⚠️ **Gate roda em ÁRVORE ISOLADA e o veredito nomeia o COMMIT** (B213). ☠️ **E
saiba de antemão que a regra NÃO é cumprível neste repo hoje**: um `git worktree`
com `node_modules` por junção dá isolamento FALSO, porque os links do workspace
resolvem contra o alvo da junção. Está escrito na §0 do relatório
`assistente-ia-3-testar-sistema-features.md`, com as mitigações que substituem.

☠️ **REGISTRE `git status` NO INÍCIO E NO FIM DE CADA RODADA.** No sprint 3 isso
foi cumprido na 1ª rodada, esquecido na 2ª — e foi exatamente nessa janela que um
`git add docs/` varreu para dentro de um commit dois arquivos **de outra
sessão**. Commite por caminho explícito, nunca por diretório.

## 7. Limites que não se negociam

- ⛔ **Nunca produção** — exceto o `migrate:prod` do AC-4.1.6, que é passo
  DECLARADO deste sprint e vai no relatório do gate.
- ⛔ **Migration aplicada nunca se edita.** Migration nova, forma OFFLINE.
- ⛔ **Nenhuma ferramenta devolve campo clínico** (D103, invariante 3).
- ⛔ **Nenhuma ferramenta de ESCRITA no laço.** Escrita é o sprint 5: vira
  proposta e espera clique humano (D104). O registry do sprint 3 tem só as 10 de
  leitura, e há teste afirmando isso.
- **Tabela nova nasce gravável pelo `zyma_app`** — se alguma for só-leitura,
  precisa de `REVOKE` **e** entrada no `check-app-write-grants.mts`.
- **Rode as suítes EM SÉRIE** (B379).
- **Válvula de escape**: estourou 5 passos além do previsto, ou apareceu
  dependência que a SPEC não menciona → **PARE e reporte**. Prefixo de pergunta
  em aberto: `P*` (o próximo livre é **`P14`**).

## 8. Antes de marcar `review`

Rode os CINCO gates e escreva o relatório de cada um:

- `testar-sistema:features` → `docs/gates/assistente-ia-4-testar-sistema-features.md`
- `testar-sistema:falhas` → `docs/gates/assistente-ia-4-testar-sistema-falhas.md`
- `verificar-seguranca:full` → `docs/gates/assistente-ia-4-verificar-seguranca-full.md`
- `conserta-design-ruim` → `docs/gates/assistente-ia-4-conserta-design-ruim.md`
- `acessibilidade` → `docs/gates/assistente-ia-4-acessibilidade.md`

⛔ ☠️ **NUNCA escreva em `docs/gates/4-*.md`. ESTE É O ERRO MAIS DESTRUTIVO
DISPONÍVEL NESTE SPRINT, e não é hipótese: os cinco arquivos JÁ EXISTEM e são da
`SPEC-ADMIN-OPERACAO` (sprint 4, cupons).** Os nomes coincidem **um a um** com
os cinco gates daqui:

```
docs/gates/4-testar-sistema-features.md      ← SPEC-ADMIN-OPERACAO
docs/gates/4-testar-sistema-falhas.md        ← SPEC-ADMIN-OPERACAO
docs/gates/4-verificar-seguranca-full.md     ← SPEC-ADMIN-OPERACAO
docs/gates/4-conserta-design-ruim.md         ← SPEC-ADMIN-OPERACAO
docs/gates/4-acessibilidade.md               ← SPEC-ADMIN-OPERACAO
```

Escrever pelo padrão `<sprint>-<gate>.md` em vez de
`assistente-ia-<sprint>-<gate>.md` **apaga os cinco de uma vez**. Confira o
caminho antes de cada `Write`.

Registre cada gate em `gates_executados` do sprint (gate · quando · resultado ·
evidência · rodadas · achados_abertos). **A trava do `sessao.py` nega escrever
`"progress": "done"` sem esse registro.**

Feche com `sincronizar-docs` e depois o `evaluator`. Gate vermelho →
`corrigir-bugs`, e o sprint volta a `in_progress`.

## 9. O entregável

Com `ASSISTANT_FAB=1` e o Gemini, um usuário pergunta "como está minha agenda
amanhã?", **vê o passo de ferramenta e a resposta chegando**, com link para
`/agenda`; a franquia decrementa; a conversa reabre com histórico; e a 11ª
mensagem no mesmo minuto é recusada com texto próprio.

☠️ **EXERCITE O ENTREGÁVEL, NÃO SÓ A SUÍTE.** É a lição mais cara desta SPEC,
e ela já se pagou duas vezes: no sprint 2 a primeira tentativa falhou com 404 de
modelo aposentado e desenterrou quatro bugs, dois de dinheiro; no sprint 3 o
`evaluator` reprovou porque as dez ferramentas nunca tinham tocado um Postgres —
e quando tocaram, a prova valeu.

**Neste sprint isso é mais fácil e mais obrigatório que nunca**, porque pela
primeira vez existe tela. Converse com ela.
```

---

## O que o dono precisa saber antes de soltar isto

**É o maior sprint da SPEC, e por três eixos ao mesmo tempo.** Não é só volume
de criteria (~35 contra 21 do sprint 3): é a primeira vez que um sprint mistura
**migration com RLS**, **rota nova**, **UI**, **dinheiro** (franquia + rate
limit + teto) e **chamada real ao provedor** — com cinco gates, dois dos quais
(`conserta-design-ruim` e `acessibilidade`) nunca rodaram nesta SPEC.

**A conta de sessões, pelo histórico real:** sprint 2 (risco médio, 13 criteria)
= uma sessão + duas rodadas de `evaluator`. Sprint 3 (risco alto, 21 criteria) =
uma sessão longa + duas rodadas. **Este não cabe em uma.** O corte natural é
`4.1` numa sessão (banco e franquia fecham sozinhos), `4.2 + 4.3` noutra, e o
`4.4` numa terceira, porque ele gasta crédito de verdade e tem julgamento humano.

**O 4.4 gasta dinheiro e precisa de você.** São 37 chamadas reais ao Gemini, e o
critério final é leitura humana: *"as asserções pegam os tiques; nenhuma delas
pega 'sem graça'"*. Reserve tempo para ler as 37 respostas.

**Quatro coisas herdadas** que não estão nas features e que vão morder se
ninguém for atrás: o truncamento de histórico da D107, o orçamento de tempo no
sink, o agendador da purga, e o `P13`. Estão na seção 5 do prompt. ⚠️ **Foi
exatamente esse tipo de item — escopo do sprint morando fora do objeto do
sprint — que reprovou o sprint 3 na 1ª rodada.**

**O `P13` é seu, e a recomendação da própria SPEC é decidir antes deste sprint
fechar.** Ele bloqueia o go-live, não o merge: é a pergunta de contrato com o
provedor (DPA, retenção zero, sem uso para treino) e de aviso ao titular. A
minimização do sprint 3 reduziu o volume de nome que sai; não respondeu a
pergunta, e isso está escrito no próprio `P13` para ninguém confundir.

**Uma coisa a favor:** o sprint 3 deixou as peças prontas e provadas — o registry
com gate duplo, as dez ferramentas exercidas contra o banco, o prefixo congelado
com trava de aridade, o envelope de contexto e o contador de perdas. O sprint 4
**fia**, não inventa. O risco não está nas peças; está na ordem em que a porta
as chama, e essa ordem é um acceptance criterion.
