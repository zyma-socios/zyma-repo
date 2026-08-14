# Sprint 10 · `testar-sistema:features` — REEMISSÃO

| | |
|---|---|
| **Data** | 2026-08-14 |
| **Dono do gate** | `qa-tester` (Claude Code) |
| **Árvore declarada** | `dev` @ **`243507c`** — o gate começou em `a62ffd8` e a árvore se moveu embaixo dele; ver *Árvore declarada*, abaixo |
| **Substitui** | `docs/gates/8-10-testar-sistema-features.md` (13/08), **só na metade do sprint 10**. O veredito do sprint 8 daquele arquivo continua valendo e não foi reexaminado aqui |
| **Veredito** | 🟡 **APROVA COM RESSALVA — 0 🔴 em aberto** |
| **Fecha** | **B308** |
| **Método** | Mutação. 26 mutações aplicadas uma a uma sobre a superfície do sprint 10, suíte inteira rodada em cada uma, arquivo restaurado por `git checkout --` |

**O que muda em relação a 13/08.** Aquele gate reprovava o sprint 10 por **B91**
(a compra de assento nunca virava evento — o pedido literal que originou o
sprint) e **B90** (a paginação perdia evento no empate de borda). Os dois estão
fechados na árvore, e aqui eles não foram conferidos por leitura: cada um levou
uma **mutação que desfaz o conserto**, e as três reprovam.

| Bug | Mutação que desfaz o conserto | Resultado |
|---|---|---|
| **B90/B101** | os três `{ lte: corteDoBanco }` de volta para `{ lt: … }` | ☠️ **6 testes vermelhos** em `timeline-paginacao.test.ts` e `timeline-paginacao-sabotagem.test.ts` |
| **B91** | `if (Date.now() < 0) await tx.subscriptionEvent.create(…)` em `billing.ts` | ☠️ **4 vermelhos** — mas só **depois** da trava nova; ver **B321** |
| **B100** | apagar `<VoltarAoTopo>` do ramo vazio de `timeline.tsx` | ☠️ **2 vermelhos** em `timeline-vazio.test.tsx` |

O 🟡 do veredito não é achado em aberto: são as três coisas que este gate **não
alcança** e declara na seção *O que continua sem verificação*.

---

## ⚠️ Árvore declarada, e por que esta seção vem antes dos números

**A árvore se moveu durante o gate — quarta ocorrência (B326).** Enquanto a
primeira bateria de mutação rodava, o `design-review`, trabalhando na mesma
working tree, escreveu em `app/(admin)/financeiro/custos/_components/formato.ts`
e `test/custos-formato.test.ts` (o conserto do B309).

O efeito não foi só desperdício: **a primeira bateria reportou totais de 974 e
976 testes onde a base era 972**, oscilando conforme o arquivo mutado — números
que não descrevem mutação nenhuma. Ela foi **inteiramente descartada**. Só depois
de três execuções limpas seguidas devolverem **972** é que a bateria foi refeita,
e é dela que sai tudo o que está escrito abaixo. Nenhum veredito deste relatório
vem da passada contaminada.

É a régua de `travas-invertidas-e-dubles`, aplicada: **suíte que alterna de
contagem não é flake até prova; estabeleça determinismo antes de medir mutação.**

**Onde a árvore parou.** O gate abriu em `a62ffd8`; as mutações rodaram contra
`a62ffd8` **mais os dois arquivos de custos ainda não commitados** do
`design-review`; e, perto do fim, esse trabalho virou o commit **`243507c`**
(*"B309 — a maiúscula do mês…"*), que é o conteúdo que já estava sob medição. É
por isso que a árvore declarada no cabeçalho é `243507c` e não `a62ffd8`: os dois
descrevem o mesmo conteúdo, e citar o commit de abertura seria citar uma árvore
que não é a que rodou.

As superfícies são **disjuntas** — `financeiro/custos/` não toca nada do sprint
10 (conferido), e a suíte final de 1013 foi rodada com tudo dentro.

---

## Números

| | Antes | Depois |
|---|---|---|
| `apps/admin` | **972** (50 arquivos) | **1013** (54 arquivos) — 15,4 s |
| `apps/web` | **412** + 6 skipped (37 arquivos) | **419** + 6 skipped (38 arquivos) |
| `tsc --noEmit` | limpo | **limpo** nos dois apps |
| `check-clinical-access.mjs` | ✓ | ✓ |
| `check-admin-access.mjs` | ✓ | ✓ |
| `check-grants-vs-code.mjs` | ✓ (25 alvos) | ✓ |

Suíte do `apps/admin` em **15,4 s** — bem dentro do teto de 10 minutos da régua.
Nenhuma linha de código de produção foi tocada por este gate: o portão duro do
`qa-tester` foi respeitado, e as 26 mutações foram revertidas por
`git checkout --` no `finally` de cada iteração.

---

## O que este gate mediu: 26 mutações

**A régua, e ela é do próprio projeto.** O B303 (14/08) a escreveu ao fechar a
terceira ocorrência da mesma forma: *"feature nova só está entregue quando existe
uma mutação que a APAGA da tela e reprova. Cobertura das partes não substitui."*
B141, B190 e B303 são as três. **A quarta existe e é o B320.**

### As que MORRERAM na primeira passada (8 de 26)

A malha do sprint 10 já era boa **na camada de dados** — e isso não é elogio de
cortesia, é o que as mutações mostraram:

| # | O que a mutação apaga | Quem pegou |
|---|---|---|
| M13 | `\|\| algumaFonteCheia` do `temMais` | `timeline-paginacao-sabotagem` |
| M15 | o desempate por `id` na ORDENAÇÃO | as duas suítes de paginação (4) |
| M16 | o `id` do descarte `jaMostrado` (o cursor volta a ser só data) | as duas suítes (6) |
| M17 | a lista fechada abre — VISITA vira fato na aba | `timeline-acoes` + sabotagem |
| M18 | o `adminUserId` (QUEM fez) da linha da trilha | sabotagem |
| M23 | o estado vazio deixa de distinguir as duas ausências | `timeline-vazio` |
| B90 | `lte` → `lt` nas três queries | as duas suítes (6) |
| B100 | `<VoltarAoTopo>` fora do ramo vazio | `timeline-vazio` (2) |

### As que SOBREVIVERAM (18 de 26) — todas classificadas

⚠️ **Nenhuma foi classificada como equivalente, e nenhuma como deliberadamente
não travada.** As quinze são buraco real, e têm uma causa comum: **`timeline.tsx`
só tinha teste de render para os dois estados VAZIOS**, e `getClientTimeline` não
tinha nenhum.

| # | O que a mutação apaga | Suíte | Classe | Vira |
|---|---|---|---|---|
| M1 | `if (eventos.length > 0) return null` — **a aba inteira em branco** | 972 ✅ | 🔴 buraco real | **B320** |
| M2 | `descreverEvento` → `titulo: e.tipo` (código cru na tela) | 972 ✅ | 🔴 buraco real | B320 |
| M3 | o `<h3>` do dia (o agrupamento some) | 972 ✅ | 🟡 buraco real | B320 |
| M4 | a hora da linha | 972 ✅ | 🟡 buraco real | B320 |
| M6 | fuso do agrupamento: São Paulo → UTC (família B9) | 972 ✅ | 🟡 buraco real | B320 |
| M7 | o link "Ver eventos mais antigos" (teto silencioso) | 972 ✅ | 🟡 buraco real | B320 |
| M8 | o selo da FONTE | 972 ✅ | 🔵 buraco real | B320 |
| M22 | `default` → "Evento desconhecido" | 972 ✅ | 🔵 buraco real | B320 |
| M14 | `{ value: "historico" }` de `client-tabs.tsx` (a aba some da navegação) | 972 ✅ | 🟡 buraco real | B320 |
| M11 | `timeline={null}` em `page.tsx` (a aba vira erro permanente) | 972 ✅ | 🟡 buraco real | B320 |
| M5c | `<AvisoDeInicio>` da página COM eventos | 972 ✅ | 🟡 buraco real | **B324** |
| M5b | o aviso vira `hidden` (a trava media presença, não visibilidade) | 972 ✅ | 🟡 buraco real | B324 |
| M9 | `recordAdminAudit` desligado (**acceptance criterion literal**) | 972 ✅ | 🟡 buraco real | **B322** |
| M10 | o cursor da URL ignorado (paginação morta ponta a ponta) | 972 ✅ | 🟡 buraco real | B322 |
| M19 | `requireAdminContext().catch(…)` — o portão para de barrar | 972 ✅ | 🟡 buraco real | B322 |
| M12 | o allowlist de `metadata` → `Object.keys` (o B95 de volta) | 972 ✅ | 🟡 buraco real | **B323** |
| M21 | o teto de prosa (300 caracteres) | 972 ✅ | 🔵 buraco real | B323 |
| **B91** | `if (Date.now() < 0)` antes de `tx.subscriptionEvent.create` | 412 ✅ | 🔴 buraco real | **B321** |

### Duas mutações minhas que não valeram, e ficam registradas

Método também erra, e esconder isso seria o defeito que este gate está aqui para
combater:

1. **M5 acertou o alvo errado.** A âncora de 6 espaços era substring da linha de
   10 espaços do ramo VAZIO, e o `String.replace` pega a primeira ocorrência. A
   mutação morreu — pelo motivo errado. Refeita como **M5c**, com âncora única, e
   aí sobreviveu.
2. **A primeira mutação do B90 era equivalente por construção** (`void
   corteDoBanco;` não muda comportamento nenhum). Ela "sobreviveu" sem significar
   nada. Refeita como `lte` → `lt`, que é o conserto de verdade — e mata 6.

---

## Achados

Sete, **B320–B326** (a faixa B309–B319 ficou com o `design-review`, que rodava em
paralelo). Cinco fechados com trava nesta sessão; dois ficam.

### 🔴 B320 — a feature 10.3 inteira podia sumir da tela (QUARTA ocorrência)

Uma linha em `_components/timeline.tsx` e a linha do tempo não renderiza evento
nenhum, com **972/972 verdes**. Junto dela, mais oito mutações na mesma
superfície — a tradução inteira, a hora, o agrupamento, o fuso, o link de
paginação, o selo de fonte, o `default`, a entrada da aba em `client-tabs.tsx` e a
ligação em `page.tsx`.

**A causa é uma só**, e é a mesma que deixou o B100 ser dado por corrigido sem
estar: o único teste de render de `timeline.tsx` cobria os dois estados VAZIOS.
O caminho com eventos — que É a feature — não tinha nada. Não havia o que ficar
vermelho.

**Fechado** com `test/timeline-render.test.tsx` (15) e
`test/timeline-pagina-liga.test.tsx` (5).

### 🔴 B321 — a trava do defeito central do sprint é textual

`subscription-events-escrita-local.test.ts` prova o conserto do B91 **lendo o
arquivo-fonte** (`expect(ler("lib/billing.ts")).toContain("subscriptionEvent")`,
mais uma comparação de `indexOf`). Prefixar a escrita com `if (Date.now() < 0)`
deixa a string no lugar, mata o evento e **não derruba nada**: 412 verdes.

É exatamente a fragilidade que o gate de 13/08 já tinha anotado sobre o B87 —
*"o teste afirma `fonte.includes(…)`; ele passaria com `: false`"* — agora sobre
o achado mais caro do sprint. **Teste que lê o fonte prova que alguém DIGITOU uma
coisa; só a execução prova que ela ACONTECE.**

**Fechado** com `apps/web/test/assento-vira-evento.test.ts` (7), que roda
`syncSeatQuantity` de verdade e mede o efeito.

### 🟡 B322 — `getClientTimeline` não tinha um único teste

Auditoria da leitura (**acceptance criterion literal do 10.2**, dado por atendido
em duas avaliações seguidas por leitura de código), cursor da URL e portão de
admin: as três mutações sobreviveram. **Fechado** com 14 travas, que também
registram por execução duas decisões que só viviam em comentário — a auditoria
antes da leitura (fail-closed) e o erro virando resultado em vez de exceção.

### 🟡 B323 — as defesas do B95 nunca foram exercidas

Allowlist de `metadata` e teto de prosa. **Fechado** com 7 travas.

### 🟡 B324 — a `armadilha_de_retroatividade`, na metade que importa

A SPEC escreve a armadilha com todas as letras, e o `AvisoDeInicio` existe por
causa dela — mas só o estado VAZIO estava travado. Apagar o aviso da página **com
eventos** deixava tudo verde.

E é ali que a leitura falsa acontece: **uma clínica de 2025 com três linhas desde
o corte é pior que uma sem linha nenhuma.** A lista cheia parece completa, e quem
lê não tem motivo para desconfiar do silêncio anterior. Vazio levanta suspeita;
lista curta, não.

Segunda mutação, mais fina, também sobreviveu: pôr `hidden` no parágrafo.
`getByText` acha texto dentro de `[hidden]` sem reclamar — a trava media
**presença na árvore**, não presença na tela. **Fechado** com três travas, uma
delas de visibilidade.

### 🔵 B325 — resíduo do B124

Docblock interno de `timeline-paginacao.test.ts` ainda dizia *"🔴 O DEFEITO … o
gêmeo evapora"* acima de um teste verde que prova o contrário. **Corrigido.** A
régua do B124 vale para o arquivo inteiro, não só para o que o relatório imprime.

### 🔵 B326 — a árvore compartilhada, e o custo que ela quase cobrou

Ver *Árvore declarada*. **Aberto** — é de orquestração.

---

## O que CONTINUA sem verificação

Declarado com todas as letras, porque é o que o 🟡 significa.

1. **O caminho ponta a ponta Stripe → webhook → tabela → aba, com evento REAL.**
   Em dev não há Stripe de verdade; os 30 eventos que o dono viu em 13/08 foram
   inseridos direto no banco. A trava nova do B321 fecha a metade NOSSA do
   caminho (a escrita na origem, exercida de verdade); a metade do Stripe segue
   sem exercício.
2. **A aba em 375px e em dark mode, medidas.** O dono deu os critérios visuais
   por atendidos em 13/08 e dispensou a evidência em imagem — decisão dele,
   registrada na SPEC. Este gate não vê tela.
3. **A RLS do `SubscriptionEvent` sob papel `NOBYPASSRLS`.** `zyma_admin` não
   existe em dev. Continua o mesmo não-verificado de 10/08 e 13/08.
4. **A sonda de catálogo do 10.1 não foi repetida aqui.** Ela foi rodada hoje
   pelo `evaluator` (RLS `enabled`+`forced`, uma policy `tenant_isolation`,
   índice `(tenantId, occurredAt)`, enum com 7 tipos, `zyma_admin` com SELECT e
   mais nada) e este gate se apoia nela em vez de duplicá-la. **Vale dizer o que
   isso não cobre:** migration aplicada em dev não chega em produção sozinha.

---

## Veredito de arquitetura (3 faixas)

**🟡 atenção — um gatilho, e ele é o MESMO de 13/08, sem piorar.**

A leitura da aba dispara três queries em paralelo, cada uma buscando 26 linhas, e
funde no máximo 78 objetos em memória. Duas das três fontes têm índice que atende
a query exata; `AdminAuditLog` tem `(targetTenantId)` e `(createdAt)`
**separados**, e a query é `WHERE targetTenantId = ? AND action IN (…) ORDER BY
createdAt DESC LIMIT 26`.

**A ironia continua sendo o mecanismo:** as linhas descartadas são as VISITAS, que
são justamente as que mais crescem — e a `client.timeline_viewed` que a própria
aba grava ao abrir entra nessa conta. Quanto mais o painel é usado, mais linhas
são lidas e jogadas fora por página de histórico.

- **Medido hoje**, na trilha de dev: `finance.viewed` sozinha já tem **298**
  linhas, contra 3 de `cost_rule_set`, 2 de `entry_created` e 1 de
  `revenue_imported` — a proporção visita/fato é de **quase 50 para 1** na aba
  mais nova do painel. É a curva que o gatilho previu, ainda em volume
  irrelevante.
- **O gatilho, mantido:** índice composto `(targetTenantId, createdAt DESC)`
  quando a `AdminAuditLog` passar de ~100 mil linhas **ou** a maior clínica passar
  de ~2 mil linhas próprias. Os dois são consultáveis com um `count`.
- **Nada em faixa "agir".** Nenhum outro sinal apareceu: a aba é RSC na mesma
  rota que já existia, não há cold start novo, e as conexões não são disputadas —
  o painel tem um operador.

**Carga (Passo 3) não foi rodada, e continua não fazendo sentido rodar.** A
volumetria do PRD não descreve pico para tela de backoffice com um usuário;
fabricar um k6 contra isso produziria um número bonito e sem significado. O
número que este gate mediu no lugar — a proporção visita/fato acima — diz mais
sobre o futuro desta query do que qualquer p95 sintético.

**Registro para o sprint 9 (Financeiro), repetido de 13/08 porque continua de
pé:** se ele agregar `SubscriptionEvent` por PERÍODO e não por tenant, o índice
`(tenantId, occurredAt)` não serve — vai precisar de um por `occurredAt`.

---

## Reprodutibilidade

```sh
# suítes
cd apps/admin && npx vitest run     # 1013 verdes, 54 arquivos
cd apps/web   && npx vitest run     # 419 verdes + 6 skipped

# typecheck
node ../../node_modules/typescript/bin/tsc --noEmit   # em apps/admin e apps/web

# guards
node scripts/check-clinical-access.mjs
node apps/admin/scripts/check-admin-access.mjs
node apps/admin/scripts/check-grants-vs-code.mjs

# as travas novas, isoladas
cd apps/admin && npx vitest run test/timeline-render.test.tsx \
                                test/timeline-leitura-auditada.test.ts \
                                test/timeline-metadata.test.ts \
                                test/timeline-pagina-liga.test.tsx
cd apps/web   && npx vitest run test/assento-vira-evento.test.ts
```

**As mutações.** O runner viveu no scratchpad da sessão (fora do repositório, de
propósito: ele reescreve arquivo de produção e não pode ser executado por
engano). Ele aplica uma substituição literal, roda `npx vitest run`, e restaura
por `git checkout --` num `finally` — inclusive quando a suíte estoura. Cada
mutação está descrita neste relatório em texto suficiente para ser refeita à mão
em um minuto, e **cada `it()` novo nomeia no docblock qual mutação ele mata**, que
é a forma de a próxima pessoa saber o que está afrouxando se mexer na asserção.

Nenhum banco foi tocado. Nenhuma migration, nenhum `--shadow-database-url`,
nenhum `reset`, nenhum `db push`. Produção não foi tocada nem consultada.
