# Prompt — Sprint 6 da `SPEC-ASSISTENTE-IA`

> Escrito em 22/08/2026, logo depois de o sprint 5 fechar `done` por aprovação do
> `evaluator` na **2ª rodada**. Cita arquivo e IDs; **não cola o JSON** — quem
> executa lê a fonte canônica (`docs/specs/SPEC-ASSISTENTE-IA.json`, sprint 6).
>
> **Pré-requisito**: sprint 4 `done`. ✅ Está — e o 5 também, com a escrita no ar.
>
> ⚠️ **Este sprint é `risco: baixo` e 5 acceptance criteria — o menor da SPEC.**
> Não confunda pequeno com fácil: ele tem **duas divergências entre a SPEC e o
> código**, achadas lendo o código antes de o sprint começar. A **3.1 já foi
> decidida pelo dono (D145)** e trouxe um quarto gate; a **3.2 continua aberta** e
> é decisão de arquitetura de front. Estão na seção 3, e é por ela que se começa.
>
> ⚠️ Escrito para ser executado **sem o autor por perto**. Se algo aqui divergir
> da SPEC, **a SPEC manda** — e reporte a divergência.

---

## Cole isto na sessão de código

```
Sprint 6 — Insight onde o número está · SPEC-ASSISTENTE-IA · Zyma

## 1. O ritual, que não é burocracia

Rode a skill `painel` (ela faz handoff para `contexto-projeto`, Passo 0: modo,
tipo, workflow). Modo: MODERADO · Tipo: SaaS/produto próprio · Workflow: W2.
Ao fim do Passo 0, rode `python .claude/sessao.py --abrir`.

⚠️ O marcador da sessão MORRE a cada `SessionStart`. Se uma escrita for barrada
no meio do trabalho, é isso — rode `--abrir` de novo.

⚠️ `python .claude/sessao.py --status` aponta para o primeiro sprint
`in_progress` que encontra entre TODAS as SPECs — provavelmente não é este.
Ignore o que ele diz e confie neste prompt.

⚠️ **QUATRO gates** neste sprint, desde a **D145**: `testar-sistema:features` ·
`verificar-seguranca:full` · `conserta-design-ruim` · `acessibilidade`. ☠️ O
quarto entrou porque este sprint CRIA superfície de leitura nova — não confunda
com "frontend puro", que é o que a razão ANTIGA dizia.

⛔ **OS RELATÓRIOS SE CHAMAM `assistente-ia-6-*`, NUNCA `6-*`.** Os `5-*` e
`6-*` sem prefixo são de OUTRA spec, e escrever sem o prefixo apaga o trabalho
de outro sprint.

## 2. Leia, nesta ordem

- `AGENTS.md`: **Estado atual** inteiro, as **Invariantes clínicas e legais**, e
  o **"Não repetir"**, que ganhou duas regras novas no fechamento do sprint 5 —
  a do DUBLÊ e a terceira ocorrência do jsdom, e as duas mordem aqui, porque
  este sprint é de INTERFACE.
- `docs/specs/SPEC-ASSISTENTE-IA.json`, sprint 6 COMPLETO: 1 feature, 5 criteria
  taggeados `@spec:AC-6.1.*`, os **casos_alternativos** (metade do escopo) e o
  `page_structure`.
- As decisões: **D108** (o contexto vem por REFERÊNCIA, o servidor rebusca sob o
  RBAC de quem clicou — é a decisão que ESTE sprint materializa), **D122** (o
  `ASSISTANT_FAB` é o interruptor de rollout), **D125** (a voz), **D127** (só
  fala da Zyma).
- `apps/web/lib/assistant/surfaces.ts` INTEIRO — é o backend deste sprint, e ele
  já existe. Preste atenção no comentário do `Object.hasOwn`: o registro fechado
  já teve um furo por `__proto__` e o conserto está lá.
- `docs/gates/assistente-ia-5-*` — os cinco do sprint 5. Em especial o de
  `acessibilidade`, que conta um detector cego achado pelo `evaluator`, e o de
  `conserta-design-ruim`, que tem os números de contraste dos tokens medidos.

## 3. ☠️ DUAS DIVERGÊNCIAS ENTRE A SPEC E O CÓDIGO — leia ANTES de codar

Achadas lendo o código em 22/08/2026, antes de o sprint começar. **A 3.1 já tem
resposta do dono (D145); a 3.2 continua em aberto e não se resolve sozinha.**

### 3.1 — DUAS DAS QUATRO SUPERFÍCIES NÃO EXISTEM, e isso muda a lista de gates

O `AC-6.1.1` pede quatro: `dashboard.kpis`, `financeiro.resumo`, `agenda.dia`,
`pacientes.funil`.

O registro de `surfaces.ts` tem cinco, e são OUTRAS:
`financeiro.resumo` ✅ · `agenda.dia` ✅ · `paciente.ficha` · `plano.estado` ·
`encontros.pendencias`.

⛔ **`dashboard.kpis` e `pacientes.funil` NÃO EXISTEM.** Criá-las é escrever
resolvedor novo — leitura de dado sob `can()`, com `params` validados por Zod.

☠️ **E aqui está o problema de verdade**: o `gates_razao` deste sprint diz
*"frontend sobre backend já auditado; **nenhuma superfície de dado nova**"* — e
é por essa frase que ele tem TRÊS gates em vez de quatro, sem
`verificar-seguranca:full`. Se duas superfícies novas entram, **a premissa da
lista de gates deixa de valer**.

✅ **DECIDIDO PELO DONO em 22/08/2026 — D145**: as duas superfícies **são
criadas neste sprint**, e o sprint **ganha o `verificar-seguranca:full`** (quatro
gates). A razão está na decisão: manter três gates seria decidir por INÉRCIA de
uma frase escrita antes de alguém conferir o registro.

☠️ **A pergunta que sobra, e ela é sua para responder AQUI**: qual par
`{resource, action}` cada superfície nova usa. `pacientes.funil` tem candidato
natural (`patientStage:manage`). **`dashboard.kpis` NÃO tem recurso óbvio** — os
KPIs do painel cruzam agenda e financeiro, e cada um tem par próprio.
⛔ **Se a tentação for criar recurso novo na matriz ou usar o rótulo
`__publica`, PARE.** O `__publica` tem UM ocupante por decisão (a `buscar_ajuda`,
que não toca dado de clínica), e a D118 deixou essa trava justamente porque foi
assim que a ferramenta de estoque quase entrou sem par de permissão. Recurso novo
é decisão de produto, com `D*` próprio — leve ao dono.

### 3.2 — NÃO HÁ COMO ABRIR O PAINEL DE FORA, e o entregável exige isso

O entregável diz: *"o botão abre o assistente **já com a pergunta**"*. Hoje:

- `AssistantFab` (`components/dashboard/assistant-fab.tsx`) recebe **só**
  `memberRole`, e o estado `aberto` é dele, privado;
- ele é montado UMA vez, no `app/(app)/layout.tsx:150`;
- os quatro botões vão viver em cartões de **outras** telas;
- `use-conversa.ts:94` manda **`superficie: null`**, fixo — a porta aceita o
  campo (a rota lê `superficie` e chama `resolverContextoSeguro`), mas o cliente
  nunca o preenche.

Ou seja: **o caminho servidor está pronto desde o sprint 4 e o cliente nunca o
usou.** Este sprint é quem liga os dois.

⚠️ **Como atravessar do cartão até o painel é decisão de ARQUITETURA de
front**, não detalhe: contexto React no layout `(app)`, store, evento no
`window`, ou parâmetro de URL. **Proponha UMA, com a razão, e registre como
`D*`.** ⛔ Não invente um segundo `AssistantFab` montado por tela: dois painéis
vivos ao mesmo tempo é a receita para duas conversas simultâneas e dois botões
flutuantes disputando a mesma `safe-area`.

## 4. A feature, e o que já está pronto

**6.1 — `<AskAboutButton>` e as superfícies iniciais** (`frontend`)

O que **já existe** e você NÃO reescreve:
- o **registro fechado de superfícies** com `can()` por superfície, `params`
  validados por Zod e a guarda de `__proto__` (`surfaces.ts`);
- a **porta** que aceita `superficie` e resolve o envelope sem derrubar o turno
  se ela falhar (`route.ts`, `resolverContextoSeguro`);
- o **painel** com foco, Escape, região viva e as sugestões por papel — que já
  provam que dá para mandar uma pergunta pronta (`enviar(s)` nos chips).

O que **falta**, e é o sprint:
- o componente do botão, com **rótulo acessível PRÓPRIO por cartão**;
- a ponte cartão → painel (ver 3.2);
- o cliente passando a mandar `superficie` de verdade;
- **as duas superfícies que faltam** (`dashboard.kpis` e `pacientes.funil`), por
  decisão do dono na D145 — com resolvedor, `params` em Zod e par de permissão.

## 5. As cinco travas dos criteria, ditas em uma linha cada

1. **`AC-6.1.2` é o coração**: o corpo leva **APENAS** `{id, params}`. O teste
   INSPECIONA o payload e reprova se um número da tela viajar. ☠️ Isto é a D108
   inteira — o servidor rebusca sob o RBAC de quem clicou, e é isso que impede o
   cliente de mandar o número de outra clínica e receber uma explicação sobre ele.
2. **`AC-6.1.3` pede DUAS coisas, não uma**: o botão não renderiza para quem não
   pode ver a superfície **E** a rota chamada direto devolve **403**. Provar só
   a primeira é provar que o cliente esconde — e cliente não é trava.
3. **`AC-6.1.4`**: quatro rótulos DIFERENTES. "Pedir ajuda" quatro vezes é um
   leitor de tela lendo a mesma coisa quatro vezes.
4. **`AC-6.1.5`**: o botão é ícone no CABEÇALHO e **não acrescenta linha**.
   Medido a 375px, não estimado.
5. E o `entregavel` inteiro: *"o botão abre o assistente já com a pergunta 'o que
   explica o resultado de agosto?'; o servidor rebusca os números sob o RBAC de
   quem clicou; a resposta cita os dois maiores movimentos com link"*. **Cada
   afirmação precisa de um caso.**

## 6. Evidência antes de afirmar — a régua desta casa

- **Trava se prova por MUTAÇÃO.** Quebre de propósito, veja vermelho, reverta no
  `finally`. Teste que passa dos dois lados não é trava. ☠️ **No sprint 5 uma
  mutação SOBREVIVEU e o `evaluator` reprovou por isso**: um caso afirmava provar
  a devolução do foco e passava pelo foco de MONTAGEM.
- ☠️ **O JSDOM NÃO DECIDE O QUE É DO NAVEGADOR** — terceira ocorrência registrada
  no "Não repetir". `fireEvent.click` **não move o foco para o botão**. Se o seu
  caso depende de onde o foco está, **coloque-o à mão antes e assere que está
  lá**. Este sprint é de interface: você vai encostar nisso.
- ☠️ **DUBLÊ CONFIRMA A FORMA QUE VOCÊ ESCREVEU** — regra nova, com dois IDs de
  lastro. O teste do botão contra um `vi.fn()` prova que você chama o que mandou
  chamar; ele não prova que a rota aceita, nem que o `can()` recusa. O
  `AC-6.1.3` (o 403) **precisa da rota de verdade**.
- ⚠️ **`check-spec-tags` valida TAG existente, não COBERTURA** (B414). A tag vai
  no título do `it()`, **numa linha só** — título quebrado em duas linhas
  esconde a tag da varredura, e isso aconteceu no sprint 5.
- ⚠️ **`pnpm lint` da raiz ≠ `turbo run lint`**: quatro travas rodam ANTES,
  encadeadas por `&&`. **Leia o COMEÇO da saída**; `tail` corta justamente elas.
- ⚠️ **Env nova precisa entrar no `turbo.json`**, senão o eslint reprova.

## 6b. Baselines — remeça, não copie

Ao fim do sprint 5, em `dev`: `@repo/core` **873** · `@repo/contracts` **529** ·
`@repo/db` **212** com `RUN_DB_TESTS=1` · `apps/web` **805 + 50 pulados**.
Em recorte (B407): `assistant-escrita.db` 15 · `assistant-escrita-sabotagem.db`
5 · `assistant-marca-horario.db` 6.

⚠️ Estes números são o ponto de partida, **não a meta**. Meça de novo.

## 7. Limites que não se negociam

- ⛔ **D103 — nada clínico.** Nenhuma superfície nova pode resolver conteúdo de
  prontuário, transcrição, documento ou extração. Metadado, sim; conteúdo, não.
  O build fiscaliza.
- ⛔ **D108 — o cliente NUNCA manda o número.** Se você se pegar passando um
  valor "para economizar uma query", pare: é a decisão inteira invertida.
- ⛔ **O `progress` só se move pelo `evaluator`.**
- ⛔ **Nada de `migrate:prod`.** É do dono.
- ⛔ **Não empurre nada sem autorização explícita do dono.**
- ⛔ **`git add` é por CAMINHO — nunca `-A`, nunca `.`** Neste checkout convive
  trabalho de outra sessão (os dois arquivos da `SPEC-ICP-CERTILLION`).

## 8. Antes de marcar `review`

- **Os QUATRO gates** rodados (a D145 acrescentou o `verificar-seguranca:full`),
  com relatório em `docs/gates/assistente-ia-6-*`.
- `gates_executados` na forma canônica: `resultado` / `evidencia` /
  `achados_abertos`. É `achados_abertos` que o `evaluator` consome.
- **Cada critério com PASS/FAIL e a prova citada por `arquivo:linha`.**
- Rode o gate `sincronizar-docs` e depois chame o `evaluator`.
- ⚠️ **Ao briefar o `evaluator`, mande-o desconfiar de você.** No sprint 5 ele
  reprovou na 1ª rodada por uma prova cega, e na 2ª aplicou quatro mutações que
  o coder não tinha exercitado. Foi isso que fez as duas renderem.

## 9. O entregável

> No cartão de receita do mês, o botão abre o assistente **já com a pergunta**
> *"o que explica o resultado de agosto?"*; o servidor **rebusca** os números sob
> o RBAC de quem clicou; a resposta cita os dois maiores movimentos **com link**.
```

---

## O que o dono precisa saber antes de soltar isto

- **É o sprint mais barato da SPEC e o que mais depende de decisão sua.** As duas
  divergências da seção 3 param o trabalho no primeiro dia se ninguém decidir: as
  quatro superfícies do critério não são as cinco que existem, e o painel não tem
  porta de entrada externa.
- **A da lista de gates você já decidiu (D145)**: as duas superfícies entram e o
  `verificar-seguranca:full` entra com elas. O que sobra para você é menor e mais
  específico — o par `{resource, action}` de `dashboard.kpis`, que não tem
  candidato óbvio na matriz.
- **Nada aqui destrava o go-live.** A `P13` continua sendo o bloqueio, e ela é
  jurídica — você vai tratá-la com o Dudu.
- **Custo de API: zero.** Nenhum gate deste sprint chama provedor.
