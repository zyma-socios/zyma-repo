# Gate `testar-sistema:features` — Sprint 7 da `SPEC-ASSISTENTE-IA`

> Rodado em 23/08/2026, modo 🟡 moderado. Escopo `:features`: os **22 acceptance
> criteria** das features 7.1–7.4 e os `casos_alternativos` de cada uma, mais o
> sensor mecânico de discriminação sobre os arquivos de risco.
> ⛔ Prefixo `assistente-ia-7-` obrigatório — `7-*` sem prefixo é de outra SPEC.

## Veredito

🟢 **PASSA** — **7 achados encontrados e CORRIGIDOS na mesma rodada**, todos
pelo **sensor mecânico**, nenhum pela leitura do código. Mais **6 achados 🔵 FORA
DO ESCOPO** (código pré-existente), registrados e deixados abertos.

⚠️ **O `AC-7.3.4` sai daqui como PARCIAL.** O que este gate mede dele é a metade
ESTRUTURAL (a opção existe no `SortSelect`); a medição de largura é do gate
`conserta-design-ruim` — e foi feita lá, com número.

## Baselines medidas

| pacote | antes (fim do sprint 6) | agora |
|---|---|---|
| `apps/admin` | 1233 | **1294 + 9 pulados** |
| `@repo/contracts` | 537 | **568** |
| `apps/web` | 872 + 56 pulados | **872 + 64 pulados** |
| `@repo/core` | 873 | **873** (intacto) |
| `@repo/db` | — | 65 + 147 pulados (intacto) |

⚠️ **Os 9 e os 64 "pulados" são os `.db` novos**, que só rodam com
`RUN_DB_TESTS=1`. Rodados em recorte: `ia-leitura.db` **9/9** e
`ai-spend-alert.db` **8/8**, verdes contra o Postgres de dev.

`pnpm lint` da raiz **verde**, com as quatro travas pré-turbo lidas no COMEÇO da
saída. `turbo run check-types` limpo nos 8 pacotes.

⚠️ **A suíte do `apps/admin` alternou de contagem UMA vez** (1293/1294) numa
rodada disparada logo depois de eu editar um arquivo de relatório — provável
corrida do file-watch. **Cinco rodadas seguidas depois: 1294 + 9 pulados, sem
variação.** Registrado porque "suíte que alterna de contagem não é flake até
prova", e a prova aqui é a repetição.

⚠️ **`git status` no início**: 2 arquivos modificados não commitados
(`SPEC-ICP-CERTILLION.json/.md`, de outra sessão). **No fim**: os mesmos 2, mais
o diff do sprint. Nenhum gate escreveu na árvore ao mesmo tempo que outro.

## Critério a critério

### Feature 7.1 — a aba `/financeiro/ia` + CRUD de preço

| critério | veredito | prova |
|---|---|---|
| `AC-7.1.1` | 🟢 PASSA | `ia-painel-na-tela.test.tsx:76` (sem consumo → frase, sem tabela) · `ai-painel.test.ts:51` (`estadoDoCusto`) · `ia-leitura.db.test.ts:135` (total contra o banco) |
| `AC-7.1.2` | 🟢 PASSA | `ia-painel-na-tela.test.tsx:88` — custo **sem `R$`**, tokens visíveis, aviso presente · `ia-leitura.db.test.ts:159` (a contagem de sem-preço vem de consulta própria) |
| `AC-7.1.3` | 🟢 PASSA | `ia-painel-na-tela.test.tsx` — nenhum controle de editar/apagar, e a vigência de cada linha na tela. ⚠️ A metade do BANCO é do `grants-dos-modulos-estreitos.test.ts` |
| `AC-7.1.4` | 🟢 PASSA | `ptax-sabotagem.test.ts` — cotação de VENDA, o DIA lido por `slice`, último dia útil, e valor zero/`NaN` recusado |
| `AC-7.1.5` | 🟢 PASSA | `ptax-sabotagem.test.ts` — timeout, rede fora, HTTP 500, corpo ilegível e janela vazia; **uma chamada, sem retentativa**; `TIMEOUT_DO_PTAX_MS === 3000` |
| `AC-7.1.6` | 🟢 PASSA | `ia-painel-na-tela.test.tsx` — "Banco Central" × "digitada", e "informado em real" para a ausência |
| `AC-7.1.7` | 🟢 PASSA | `ia-borda-auditada.test.ts` — trilha com o período, **fail-closed provado pela ORDEM**, e a auditoria antes da leitura |

### Feature 7.2 — medido ao lado de estimado

| critério | veredito | prova |
|---|---|---|
| `AC-7.2.1` | 🟢 PASSA | `ia-medido-ao-lado-do-estimado.test.tsx` — os dois rótulos, a diferença, o **sinal negativo**, o rótulo "por chamada", e a diferença ZERO como `+` |
| `AC-7.2.2` | 🟢 PASSA | mesmo arquivo — o aviso do B244 continua no ar com a coluna nova. ⚠️ O arquivo do sprint 12 (`custo-origem-na-tela.test.tsx`) continua verde |
| `AC-7.2.3` | 🟢 PASSA | "sem medição no período" ≠ "R$ 0,00"; "indisponível" com os tokens medidos |

### Feature 7.3 — a coluna `IA (mês)`

| critério | veredito | prova |
|---|---|---|
| `AC-7.3.1` | 🟢 PASSA | `ia-coluna-da-lista.test.tsx` — LINK com `sort=ia`, `aria-sort="descending"`, ida e volta de `?sort=ia&dir=desc` preservando filtro e busca, e a inversão na coluna ativa |
| `AC-7.3.2` | 🟢 PASSA | `"412 / 500"`; exceção mostra `"412 / 2000"` e **nunca** o do plano; `ilimitado` e `sem plano` como casos próprios |
| `AC-7.3.3` | 🟢 PASSA | marca em `usadas >= limite`, ausente abaixo, e ausente em plano sem teto |
| `AC-7.3.4` | 🟡 **PARCIAL** | as duas opções no `SortSelect`. ⛔ **A medição de largura é do gate de design** — e está lá, medida |
| `AC-7.3.5` | 🟢 PASSA | `"—"` para consumo zero e para clínica fora do mapa; `"0 / 500"` ausente |

### Feature 7.4 — o alerta em 75% e 95%

| critério | veredito | prova |
|---|---|---|
| `AC-7.4.1` | 🟢 PASSA | `ai-spend-alert.db.test.ts` — três chamadas, **um** e-mail, linha única no banco, e **nenhuma exceção capturada** |
| `AC-7.4.2` | 🟢 PASSA | assunto e corpo distintos; o pulo de 60%→97% dispara **os dois**, na ordem |
| `AC-7.4.3` | 🟢 PASSA | dois meses seguidos = **4 envios** |
| `AC-7.4.4` | 🟢 PASSA | sem teto: sem alerta, sem erro. ⚠️ A trava mora **no contrato** (`ai-painel.test.ts`), não só aqui — ver o achado A7 |
| `AC-7.4.5` | 🟢 PASSA | envio falhando: 0 e-mails, cruzamento REGISTRADO, falha CAPTURADA |
| `AC-7.4.6` | 🟢 PASSA | percentual, gasto, teto e mês no corpo; asserção de ausência de conversa. ⚠️ **limite declarado no próprio caso**: provar que um texto não contém o que ninguém pôs ali é quase tautológico |
| `AC-7.4.7` | 🟢 PASSA | Resend pendurado 30s → a função volta em **5,2s medidos**, e o estouro se anuncia no log |

## A campanha de mutação — e ela é o produto deste gate

⚠️ **NENHUM dos 7 achados veio de eu reler o código.** Todos vieram do sensor
`discriminacao.py`. É a lição do sprint 6 repetindo com outro sinal: lá as dez
mutações escolhidas à mão passaram todas de primeira.

| # | onde | mutação que sobreviveu | o que ela quebrava em silêncio |
|---|---|---|---|
| A1 | `quebra-tabela.tsx:85` | `semPrecoNoTodo === 1` | "1 chamadas" / "12 chamada" no aviso |
| A2 | `api-cost-block.tsx:304` | `estado === "parcial"` | 🔴 **a marca de PISO sumia** — o número, que é menor que a verdade, passava a ser lido como total |
| A3 | `api-cost-block.tsx:317/320` | `diferencaMicros >= 0` → `> 0` | 🔴 diferença EXATAMENTE zero virava `−R$ 0,00 — abaixo da régua`, sobre dois números idênticos |
| A4 | `api-cost-block.tsx:282/303` | plural de "chamada(s)" | concordância |
| A5 | `ai-usage.ts:629` | `>= 2000` → `> 2000` | o ano 2000 inteiro recusado — o vizinho usava ano 50 e passava dos dois jeitos |
| A6 | `ai-spend-alert.ts:148` | `skipDuplicates: true` → `false` | comportamento visível IDÊNTICO; o custo é **centenas de exceções por mês no Sentry** sobre algo esperado |
| A7 | `ai-spend-alert.ts:211` | `let expirou = false` → `true` | TODO envio bem-sucedido passava a registrar que estourou |

**Todos os sete corrigidos com caso próprio, e o sensor rerodado até secar.**

⚠️ **E o A7 revelou uma guarda redundante**: mutar a guarda de `null` do
`limiaresCruzados` no CONTRATO deixava os 8 casos do `.db` verdes, porque o
chamador tinha uma segunda guarda segurando. É o antipadrão que o docblock do
`aiQuotaWarning` já registrou nesta base. Conserto: a trava passou a existir **no
pacote onde o comportamento mora**, e não só no consumidor.

## Estado final do sensor

| arquivo | mutações | veredito |
|---|---|---|
| `quebra-tabela.tsx` | 4 | todas mortas |
| `clients-table.tsx` | 3 | todas mortas |
| `api-cost-block.tsx` | 20 | 5 sobrevivem — **todas em código do sprint 12**, ver 🔵 abaixo |
| `ptax.ts` | 10 | todas mortas. ⚠️ 2 "sobreviventes" são nas linhas de TIPO (`ok: true` / `ok: false` da união) — **furo declarado do sensor**: mutação em tipo não tem efeito em runtime |
| `ai-usage.ts` (contratos) | 16 | 1 sobrevive — pré-existente (`contagemUtil`, sprint 2) |
| `ai-spend-alert.ts` | 12 | todas mortas |

## 🔵 Fora do escopo — pré-existentes, não corrigidos

Todos em `api-cost-block.tsx` e `ai-usage.ts`, escritos no sprint 12 do admin e
no sprint 2 desta SPEC. **Não são regressões deste diff.** Não corrigidos por
disciplina de escopo: "uma dívida não se amplia para caber num critério".

1. `vemDaEnvFrom` — o `return false` do fim é ramo morto nas fixtures existentes;
2. `avgCostCents !== null` — controla a frase "Base: R$ X por consulta";
3. `if (!result.ok)` do `PeriodBody` — o ramo de erro brando;
4. e 5. plural de "consulta(s)" (duas linhas);
6. `contagemUtil` em `@repo/contracts` (`valor <= 0`).

## ☠️ Dois achados que NÃO são deste sprint e precisam de ID

- **`pnpm turbo run test` reprova na árvore LIMPA.** `playbook.test.ts` falha ao
  fazer `await import("@repo/core/adapters")` enquanto a suíte do `@repo/core`
  roda em paralelo. **Confirmado com `git stash`**: reproduz sem o diff deste
  sprint. Família da B379 ("worktree isola ARQUIVO, não CPU"). ⛔ **A medição
  que vale é por pacote, em série** — foi assim que as baselines acima saíram.
- **O `git stash` de controle invalidou o cliente do Prisma**: com o schema
  revertido, algo regenerou o cliente sem `AiSpendAlert`, e os 8 casos do
  `.db` passaram a falhar com `Cannot read properties of undefined`. Conserto:
  `pnpm db:generate`. ⚠️ Fica registrado porque o sintoma não aponta para a
  causa, e a próxima pessoa que rodar um controle com stash vai tropeçar igual.

## O que este gate NÃO mediu

- **largura, altura e toque** — é do `conserta-design-ruim`;
- **contraste e leitor de tela** — é do `acessibilidade`;
- **o papel `zyma_admin` de produção**: em dev o painel roda como
  `neondb_owner`, e um caso que passe aqui passa **por ser owner**. O BYPASSRLS
  de produção é conferido pelo arquivo de grants, não por execução;
- **a caixa de entrada** do alerta: o envio é dublado, por decisão da SPEC.
