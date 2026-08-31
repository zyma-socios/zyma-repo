# `evaluator` — sprint 5 da `SPEC-ICP-CERTILLION` ("Controle de custo")

- **Data**: 31/08/2026 · **rodada**: 1ª · **modo**: FULL
- **Alvo**: branch `feat/icp-s5-controle-de-custo`, HEAD `324ff57`
- **HEAD de código congelado**: **`5320b95`** — conferido por
  `git diff 5320b95..HEAD --stat`: os 11 arquivos do delta são
  `AGENTS.md`, `README.md`, `docs/**` e a própria SPEC. **Zero linhas em
  `apps/` ou `packages/`.** O que avaliei é o que os gates mediram.

---

## Veredito

🟢 **`done` DELIMITADO** — **16 🟢 · 0 🔴 · 0 🟡 · 1 ⏸️ = 17**.
O ⏸️ é o `AC-5.2.9:manual` (375px em navegador real), que ninguém executou e
que eu **não** marco como passou.

## Bloqueia o fechamento

**Nada bloqueando.** Nenhum criterion reprovou; os 5 gates têm as 10 rodadas
registradas, cada uma com `contra`, relatório em disco e resultado que confere
com o texto do relatório; nenhuma `Q*` aberta afeta a entrega (a Q2, que
bloqueava o sprint, está respondida e os três números batem com o código em
três lugares independentes).

## Preciso que você faça (dono)

1. 🙋 **O piso de teste-antes não foi seguido na 5.1, e isso é decisão sua.**
   A 5.1 é `auth` **e** toca dinheiro — categoria de risco, onde a régua da casa
   (`criar-specs/references/autofill-por-categoria.md`) pede o commit do teste
   **vermelho antes** do commit que o faz passar. O histórico mostra o inverso:
   `925c761` (o corpo real de `podeAssinar`) precede `67f48a5`; `7febbb7` (a
   garantia de servidor da INV-1) precede `f12cd3f`, que a prova.
   **Não reprovei, e a razão é medição, não complacência**: a propriedade que a
   ordem red→green aproxima — *o teste discrimina de verdade* — foi medida
   diretamente pelo gate `testar-sistema:discriminacao` (r1 achou **5
   sobreviventes reais**; a r2 mediu **30/30 mortas, incluindo as 3 mutações
   novas do portão do S1**). Fabricar um 🔴 aqui seria reprovar pela forma
   quando o fundo está provado. ⛔ **Mas a própria régua diz que abrir mão do
   piso numa feature de risco é `D*` datada com dono** — e `D*` quem escreve é
   você, não eu. Registrar ou cobrar o piso na próxima é sua decisão.
2. 🙋 **`AC-5.2.9` (375px em navegador real) é passo seu** e segue pendente.
   Junto dele seguem sem medição as coisas que só existem no aparelho: leitor de
   tela e toque real.
3. 🙋 **B479** (teto 0 sem caso nomeado) — resíduo ou primeiro item do próximo
   sprint. Aplicando a régua de valor: o gate **mediu** que o braço aritmético de
   teto 0 é o mesmo de "franquia zerada" (testado), que o hard cap `"0"` é
   testado como interruptor e que o admin exibe teto 0 *fail-closed* com selo
   próprio (testado) — a guarda que falta **nomeia** a borda, não descobre
   comportamento novo. Por isso ela não vira 🔴 na minha mão; vira sua decisão.
4. 🙋 **B480** (a11y `<p>` dentro do `<dl>`, `capital-de-giro.tsx:219-222`) — é
   superfície do **sprint 13** e tem dono (`frontend-developer`). Uma edição de
   uma linha, se você quiser que entre já.
5. 🙋 **B477** segue aberto esperando decisão sua + `product-manager` (o que a
   trilha `signature_orphaned` PROMETE).

---

## 1. Os 17 criteria — cada um executado, cada um com evidência minha

Suítes rodadas **sequencialmente** e sozinhas na bancada (regra da B478), com
`RUN_DB_TESTS=1`, `DATABASE_URL` do papel **`zyma_app`** para o `web` (nunca a
`DIRECT_URL`) e o `.env.local` do **`zyma_admin`** para o `admin`:

| Suíte | Resultado | Exit |
|---|---|---|
| `pnpm --filter @repo/contracts test` | 30 arq / **730 passam** | **0** |
| `pnpm --filter web test` (`RUN_DB_TESTS=1`) | 141 arq / **2193 passam, 1 skipped** | **0** |
| `pnpm --filter admin test` (`RUN_DB_TESTS=1`) | 91 arq / **1375 passam** | **0** |
| `pnpm --filter admin lint` | `check-admin-access` + `check-grants-vs-code` + eslint | **0** |
| `pnpm lint` (raiz) | 4 travas pré-turbo frescas (incl. `check-spec-tags` ✓) + turbo 7/7 | **0** |
| `pnpm check-types` | 8/8 | **0** |

⚠️ O guard do runner é honesto e eu bati nele: a 1ª tentativa do `web` **sem**
`DATABASE_URL` exportada deu **exit 1 com erro explícito** ("os testes de banco
ficariam `skipped` e a rodada pareceria verde") — falhar alto em vez de pular em
silêncio é exatamente o que a B425/B443 pediram. O 1 skipped do `web` é de
`paciente-e-acervo-responde.test.tsx`, de outra SPEC; **nenhum caso do sprint 5
ficou skipped** (`signature-quota.db.test.ts` = **18/18 RODOU**).

**Cobertura de tag conferida POR ARQUIVO (B424), e só com o slug (D85)**: os
`grep` por `@spec:icp-certillion:AC-5.*` devolvem 9 arquivos, e cada criterion de
5.1.1–5.2.7 tem pelo menos um caso. Tag sem slug não foi contada em lugar nenhum.

### Feature 5.1 — teto por plano

| Criterion | Veredito | Evidência que EU executei |
|---|---|---|
| **AC-5.1.1** | 🟢 | Três fontes independentes, conferidas por mim: `billing.ts` (`maxSignaturesPerMonth` 200/700/1500), a migration `20260830150000` (`INSERT ... 'SOLO' 200 · 'CLINICA' 700 · 'PRO' 1500`) e **o banco de dev vivo** (`SELECT "plan","value" FROM "PlanEntitlement"` → `SOLO 200 · CLINICA 700 · PRO 1500`). Nenhum é `unlimited`. Testes: `signature-quota.db` (CLINICA resolve **700** com `source: "plan"`) e `planos-editor-teto-de-assinaturas` (a chave aparece e é selecionável no editor **sem alteração manual**). |
| **AC-5.1.2** | 🟢 | `pnpm --filter @repo/contracts test` → **exit 0**, 730/730, com `entitlements.test.ts` ("o seed cobre TODA chave do catálogo, em todo plano") verde. |
| **AC-5.1.3** | 🟢 | 4 casos verdes, incluindo *"a ACTION chamada DIRETO com o teto tomado é recusada no servidor, ANTES do ato cobrado (S1/INV-1)"* e *"duas assinaturas SIMULTÂNEAS com 1 vaga estouram no MÁXIMO por 1"*. **+ bancada minha** (abaixo): 200/200 → recusa com a frase de upgrade, **zero chamadas ao port**, soma no banco inalterada. |
| **AC-5.1.4** | 🟢 | `signature-quota.db` (o ponto (4,2) da SPEC contra o banco) + 3 casos em `@repo/contracts` que varrem a **grade** {vagas} × {lote}. **+ bancada minha**: com 199/200, lote de 1 passa e lote de 2 é recusado com *"só cabe 1"*. |
| **AC-5.1.5** | 🟢 | 3 casos no banco + 2 em contracts: o global recusa **com franquia de plano sobrando**, o alerta cruza os 80% **antes** de bater, e as duas camadas provadas **separadas**. |
| **AC-5.1.6** | 🟢 | Consulta manual conta para o teto **sem uma linha de franquia de IA no tenant**; esgotar a franquia de IA não mexe no teto (eixos independentes). |
| **AC-5.1.7** | 🟢 | 4 casos com relógio controlado: o instante que já é setembro em UTC ainda é agosto na clínica, a virada zera, a view recorta pelo MESMO fuso e **o delta do mês seguinte é ZERO** (conserto do A4). |
| **AC-5.1.8** | 🟢 | Override prevalece sobre o plano com `source: "override"` (D46) + o editor de exceção do admin lista a chave nova. |

### Feature 5.2 — o consumo no painel

| Criterion | Veredito | Evidência que EU executei |
|---|---|---|
| **AC-5.2.1** | 🟢 | `assinaturas-pagina`: a ordem no documento é **filtro → indicadores → consumo por cliente**, e o filtro fica no cabeçalho. (A hierarquia também foi confirmada por **geometria** pelo gate de design.) |
| **AC-5.2.2** | 🟢 | O `?periodo=` chega **igual às duas leituras**; URL torta cai no mês corrente **para as duas** — nenhum widget congela. |
| **AC-5.2.3** | 🟢 | 7 casos em 3 arquivos: vazio com texto próprio (nunca zero inventado), erro no widget com retry, e **KPIs caídos com detalhe de pé** e vice-versa. |
| **AC-5.2.4** | 🟢 | 6 casos verdes (incl. a sonda M23, a linha de borda **desemparelhada** asserida por período). **+ bancada minha** (abaixo): o KPI do painel = literal à mão = `count(*)` cru com bordas UTC escritas à mão. |
| **AC-5.2.5** | 🟢 | Faixa atual e distância para a próxima; na última faixa a tela **diz que não há próxima** em vez de inventar. + 3 casos de `certillion-preco`. |
| **AC-5.2.6** | 🟢 | Todo número de custo sai rotulado **ESTIMATIVA** com a data da proposta ao lado. |
| **AC-5.2.7** | 🟢 | 6 casos: selo aos 80% do **próprio** teto, ausência abaixo disso, escalada "no teto", ausência em período passado, e a sonda M25 (**exceção 3 vence o catálogo 700 do plano**). |
| **AC-5.2.8** | 🟢 | `pnpm --filter admin lint` **exit 0**, com `"signatureAttempt"` em `MODELS_PERMITIDOS` (`admin-access-rules.mjs:198`) e o `check-grants-vs-code` verde nos 29 alvos. |
| **AC-5.2.9** | ⏸️ | `:manual`. **Não executado por ninguém.** Não invento veredito. |

## 2. O `evaluator.como` da SPEC — as duas coisas, com bancada MINHA

A SPEC me manda *"estourar o teto de um plano em ambiente de teste e confirmar
bloqueio com mensagem de upgrade; conferir a contagem do painel contra a soma
direta no banco"*. Fiz as duas com fixtures minhas, em arquivos descartáveis que
**apaguei ao fim** (`git status` limpo, conferido) — relatório de coder e de gate
são insumo, não veredito.

**(a) Estourar o teto DO PLANO — 3/3 verdes, exit 0.** Tenant novo no plano
**SOLO**, teto vindo do **seed** (sem override), com
`SIGNATURE_MONTHLY_HARD_CAP=1000000` para que o disjuntor global não mascarasse a
camada do plano:

- âncora: tenant zerado → `restante = 200`, e o port **não** foi tocado;
- 199 cobradas → lote de 1 passa (`restante = 1`); lote de 2 é recusado com
  *"Este lote tem 2 assinaturas e só cabe 1 na franquia do mês. Reduza a seleção
  para 1 ou amplie o plano."*;
- **200/200 → `ok: false`, `restante: 0`** e a frase literal *"A franquia de
  assinaturas digitais do plano acabou neste mês. **Amplie o plano** para
  continuar assinando — tentar de novo não muda o teto."*. Repetir devolve a
  mesma frase; a frase **não** manda esperar (o defeito que a D86 fechou);
  `buildSignature` recebeu **zero** chamadas e a soma no banco continuou em 200 —
  **nada foi cobrado acima do teto [INV-1]**.

**(b) A contagem do painel × a soma direta — 4/4 verdes, exit 0.** Fixture minha
num período que a bancada do coder não usa (`9998-05`), com duas referências que
**não** passam pela função do produto:

- `readKpisDeAssinaturas` devolveu **4**, igual ao literal do meu desenho
  (cobrada+aplicada, `ERRO` **com** `transactionId` — pagou —, a linha das 23h de
  31/05 em SP, e a de outro tenant) **e** igual ao `count(*)` cru com as bordas
  `9998-05-01T03:00Z` → `9998-06-01T03:00Z` escritas à mão. A `INICIADA` sem
  `transactionId` **não** entrou [INV-4];
- a linha de borda **não vaza**: o painel de `9998-06` é **zero**;
- o detalhe por tenant bate por tenant (**3** e **1**);
- **[INV-2]** um ato cobrado novo aparece na leitura seguinte — a soma é do
  **instante** da exibição.

## 3. Os 10 registros de gate — conferidos um a um

Os 5 gates do sprint, r1 e r2, todos com `contra`, relatório em disco e resultado
coerente com o texto do relatório:

| Gate | r1 | r2 |
|---|---|---|
| `testar-sistema:features` | 🟢 `5a36caa` | 🟢 `5320b95` — re-executei as 3 suítes e cheguei às **mesmas contagens** (730 · 2193+1 · 1375) |
| `verificar-seguranca:full` | 🟢 com **S1 🟡** levado ao dono | 🟢 `5320b95` — S1 **fechado** (D86), S3 fechado de quebra |
| `testar-sistema:discriminacao` | 🔴 **REPROVOU** (22/27 na bancada, 19/27 como o CI rodava; 5 sobreviventes reais) | 🟢 **30/30 (100%)**, na bancada **e** na config do CI novo |
| `conserta-design-ruim` | 🟢 `5a36caa` (+ os consertos da worktree) | 🟢 **herdado por identidade git** |
| `acessibilidade` | 🟢 axe 4.12.1 em **navegador real** | 🟢 **herdado por identidade git** |

**A herança eu verifiquei por mim, não aceitei pelo texto** — herança sem prova é
gate não rodado:

```
git diff f3b4a3e..5320b95 -- apps/admin/app apps/admin/lib/business-data-access.ts \
                             apps/admin/lib/actions packages/ui   →  VAZIO
```

E fui além do que o registro pedia, porque `f3b4a3e` é *posterior* ao `5a36caa`
que os relatórios r1 nomeiam: `f3b4a3e` é **só os dois `.md`** (conferido por
`git show --stat`), e o último commit que tocou UI é o `df955fb` —
`git diff df955fb..5320b95` nas mesmas quatro superfícies também é **vazio**. A
UI que o axe e a régua de design mediram é, byte a byte, a que está no HEAD
congelado.

⚠️ O 🔴 da r1 da discriminação **não é problema**: é a mecânica funcionando. O
código de produção estava certo nos 27 pontos e o que reprovou foi a **malha** —
os 5 sobreviventes viraram testes permanentes e morreram nomeados na r2.

## 4. Pendências cruzadas (`Q*` — o prefixo desta SPEC é `Q`, não `P`)

| Id | Estado | Afeta o sprint 5? |
|---|---|---|
| **Q2** | ✅ **respondida em 30/08** — SOLO 200 · CLINICA 700 · PRO 1.500 | Era **a** bloqueante. Resposta registrada na pergunta **e** batendo com o código em 3 lugares (catálogo, migration, banco vivo). Destravada. |
| Q1, Q4, Q5 | ✅ respondidas | não |
| **Q3** | 🟡 **ABERTA** — base legal e contrato de operador (DPA) com a e-Sec/Certillion | **Não bloqueia**: está declarada como de **go-live, não de merge** (mesmo formato da P13 da SPEC-ASSISTENTE-IA). Fica no aviso. |

`spec_audit` (`--estrutura --root .`): **19 erros, ZERO deles do sprint 5** —
são a dívida de schema dos sprints 0–3 (D79) e o sprint 6, que ainda não foi
numerado (sem tags, sem `page_structure`, sem `invariantes`, como declarado no
`meta.convencao_de_tag`). ⚠️ Eram **6** no fechamento do sprint 4 e são 19 agora:
a dívida está **crescendo**, e ela é de outro sprint.

## 5. Review de 2 gates (o julgamento por cima do mecânico)

**Gate 1 — conformidade.** *Nothing less*: os 17 criteria têm código que os
cumpre. *Nothing more*: varri o diff `e93ceb4..5320b95` de `apps`, `packages` e
`.github` — **37 arquivos, e cada superfície tem criterion ou nota que a
justifica**. Os dois que olhei com desconfiança:

- `apps/admin/lib/actions/signatures.ts` (98 linhas) — **só leitura**, duas
  actions separadas *porque* o AC-5.2.3 exige que a falha de um widget não
  derrube o outro. Não há escrita: quem grava é a orquestração do `web`, e o
  override de teto já tem dono em `entitlements.ts` (D46). Nada a mais.
- `painel-financeiro.tsx` (±18) — **não** ganhou o 3º atalho: a medição do gate
  de design (cabe a 375px, **quebra a 640px**) virou trava de ausência, como a
  `notas.ponto_de_entrada_da_5_2` previa. Decisão do dono respeitada nos dois
  sentidos.

E o que mais me preocupava, uma **regressão silenciosa em criterion já fechado**:
`apps/web/test/signature-quota.test.ts` foi **apagado** (86 linhas, tag
`@spec:AC-4.3.10` do sprint 4, já `done`). Conferi: **o AC-4.3.10 não ficou
órfão** — a metade que continua valendo (a ORDEM: franquia consultada antes da
primeira assinatura) vive em `apps/web/test/assinatura-lote.test.tsx`, com dois
casos taggeados, verdes na minha execução. Os 10 casos apagados **afirmavam o
stub** `{ok:true,restante:null}` e estavam avisados por escrito de que reprovariam
quando o corpo real chegasse — reescrevê-los é o conserto, não afrouxamento.

**Gate 2 — qualidade.** Erro em borda: os dois `catch` do admin **logam**
(`capturarFalha`) e devolvem erro tipado que a tela mostra no widget — nada
engolido, nada virando `null`. O portão da 5.1 **lança** em vez de devolver
`false`, e o desvio tem razão de produto escrita e validada (D86): um `false` ali
viraria *"aguarde alguns minutos"*, que é **mentira** para quem estourou o teto
do mês. Testes de comportamento, não de implementação: as asserções leem a recusa
devolvida e a **contagem de chamadas ao port**, e a referência de contagem nasce
de soma direta no banco — nunca da função que o produto usa. A ordem red→green é
o único item do Gate 2 que não fecha; está no bloco do dono, com a razão de eu
não ter fabricado um 🔴 a partir dele.

---

## O que este `done` NÃO afirma

1. **Que alguém viu a tela a 375px num navegador de verdade.** O `AC-5.2.9` é
   `:manual` e está pendente — e com ele seguem sem medição o leitor de tela e o
   toque real. O que existe é forte, mas é outra coisa: axe 4.12.1 em navegador
   real sobre a marcação, contraste medido no DOM nos dois temas e 0px de
   transbordo a 375px em 9 cenários na bancada. **Ninguém abriu a página servida,
   autenticada, num aparelho.**
2. **Que o CI protege isto.** A B470 está `corrigido` no `ci.yml` e tem **ZERO
   runs** — nada foi empurrado ao origin. Um workflow que nunca rodou é intenção,
   não cobertura (D88 diz isso com todas as letras). Vale para o job novo do
   admin **e** para a prova de que os `.db.test.ts` dele saem do skip.
3. **Que produção tem o teto.** A migration `20260830150000` e o
   `GRANT SELECT ON "SignatureAttempt" TO zyma_admin` **só existem em dev**, e as
   duas doem de formas opostas: sem o seed, `podeAssinar` **lança e toda
   assinatura falha** (*fail-closed* de propósito); sem o GRANT, o painel mostra
   **zero sem erro nenhum**. Está nomeado no bloqueio A5 do
   `CHECKLIST-LANCAMENTO`, junto das outras três migrations do épico.
4. **Que o custo estimado bate com a fatura.** A D87 escolheu *volume × preço da
   faixa*, **sem** piso mensal, a partir de dois textos da proposta que se
   contradizem. Se a fatura aplicar a franquia como piso, a estimativa fica
   **abaixo** dela nos meses de pouco volume. Por isso todo número sai rotulado
   ESTIMATIVA — e por isso o conserto é uma função só.
5. **Que a assinatura ICP real funciona ponta a ponta.** Continua valendo o que o
   `done` do sprint 4 já delimitava (D60 / bloqueio A6): ninguém nunca viu.
6. **Que os 🟡 dos gates sumiram.** B477, B478, B479, B480 seguem **abertos**. A
   B478 em especial: a regra "um gate com banco por vez" é **procedimento**, e
   procedimento depende de quem roda obedecer — o conserto técnico (namespace por
   run nas fixtures) **não foi feito**.
7. **Que o teste veio antes do código.** Não veio, na 5.1 — ver o item 1 do bloco
   do dono. O que está provado é que os testes **discriminam** (30/30), que é
   outra afirmação.
8. **Que a doc está inteira.** O `G7` de `gaps_conhecidos` ainda diz *"Depende da
   Q2 [...], que segue aberta"* — resíduo do `sincronizar-docs`: a Q2 foi
   respondida e a feature está construída. Corrigi o `meta.status`, que estava
   parado em 24/08; o `G7` fica apontado para quem for fechar o épico.

---

## Sobre a minha própria medição

Zero linhas de produto tocadas por mim. Os dois arquivos de bancada que escrevi
para o `evaluator.como` foram apagados e o `git status` está limpo — o único
arquivo que este papel deixa é este relatório e os dois campos que escrevi na
SPEC (`progress` e `evaluator_relatorio` do sprint 5).
