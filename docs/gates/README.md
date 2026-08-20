# Relatórios de gate

Um arquivo por gate rodado: `docs/gates/<sprint>-<gate>.md`.

> ⚠️ **O número é o do sprint, e a pasta atende MAIS DE UMA SPEC.** Até 15/08
> todos os arquivos eram da `SPEC-ADMIN-OPERACAO`, e o número bastava. Desde
> 17/08 há também a `SPEC-PRE-PENTEST`, cujo sprint 1 tem os quatro arquivos
> `1-*.md` — e a `SPEC-ADMIN-OPERACAO` também tem um sprint 1, que **não tem
> artefato por decisão** (ver "O que NÃO existe", abaixo). Não houve colisão no
> disco, mas houve na leitura: **cada relatório nomeia a spec no título**, e
> arquivo novo deve fazer o mesmo. Se um dia dois sprints com o mesmo número
> precisarem de artefato, o desempate é prefixar a spec no nome do arquivo — não
> reaproveitar o número.

> **Sprint 5 (10/08/2026)** — os quatro gates do redesenho do painel:
> `5-design-dashboards.md`, `5-acessibilidade.md`, `5-conserta-design-ruim.md`
> e `5-testar-sistema-features.md`. O blueprint que os antecede, com as decisões
> de conjunto e os desvios da implementação, está em `docs/BLUEPRINT-ADMIN-S5.md`.

A convenção (o que o arquivo precisa ter, quem escreve) mora na **regra 2 do
`AGENTS.md`**. Aqui não se repete — aqui fica só o índice e o que ainda não
existe.

> **O `:` do nome do gate vira `-` no arquivo.** `verificar-seguranca:full` →
> `4-verificar-seguranca-full.md`. Não é estética: `:` em nome de arquivo é
> ilegal no Windows, e o modo como cada ferramenta falha é pior que um erro —
> o Git Bash troca o `:` por `U+F03A` em silêncio (o git passa a versionar um
> nome que ninguém digitou), o Node escreve num *alternate data stream* do
> NTFS (cria um arquivo `4-verificar-seguranca` com um fluxo oculto `full.md`)
> e o PowerShell recusa o caminho com `NotSupportedException`. Testado neste
> repositório em 09/08/2026, que é a razão de a regra existir escrita.

## O que existe

### `SPEC-PRE-PENTEST`

| Sprint | Gate | Veredito | Arquivo |
|---|---|---|---|
| 1 | `testar-sistema:features` | 🟢 com ressalva | [`1-testar-sistema-features.md`](1-testar-sistema-features.md) |
| 1 | `testar-sistema:falhas` | 🟢 | [`1-testar-sistema-falhas.md`](1-testar-sistema-falhas.md) |
| 1 | `acessibilidade` | 🟢 no que dá para medir sem sessão | [`1-acessibilidade.md`](1-acessibilidade.md) |
| 1 | `sincronizar-docs` | 🟢 | [`1-sincronizar-docs.md`](1-sincronizar-docs.md) |
| 2 | `testar-sistema:features` | 🟢 (critério 9 em 🟡) | [`2-testar-sistema-features.md`](2-testar-sistema-features.md) |
| 2 | `testar-sistema:falhas` | 🟢 | [`2-testar-sistema-falhas.md`](2-testar-sistema-falhas.md) |
| 2 | `conserta-design-ruim` | 🟢 | [`2-conserta-design-ruim.md`](2-conserta-design-ruim.md) |
| 2 | `sincronizar-docs` | 🟢 | [`2-sincronizar-docs.md`](2-sincronizar-docs.md) |
| 3 | `testar-sistema:features` | 🟢 (9/9 por mutação) | [`3-testar-sistema-features.md`](3-testar-sistema-features.md) |
| 3 | `testar-sistema:falhas` | 🟢 (4 achados; 3 travados) | [`3-testar-sistema-falhas.md`](3-testar-sistema-falhas.md) |
| 3 | `conserta-design-ruim` | 🟢 (7 correções aplicadas pelo gate) | [`3-conserta-design-ruim.md`](3-conserta-design-ruim.md) |
| 3 | `acessibilidade` | 🟢 (3 correções aplicadas pelo gate) | [`3-acessibilidade.md`](3-acessibilidade.md) |
| 3 | `sincronizar-docs` | 🟢 · **2 passadas** | [`3-sincronizar-docs.md`](3-sincronizar-docs.md) |
| **4** | `verificar-seguranca:full` | 🟢 (1 achado 🟡 morto no gate) | [`pre-pentest-4-verificar-seguranca-full.md`](pre-pentest-4-verificar-seguranca-full.md) |
| **4** | `testar-sistema:features` | 🟢 (8/8 · 5 mutações mortas) | [`pre-pentest-4-testar-sistema-features.md`](pre-pentest-4-testar-sistema-features.md) |
| **4** | `testar-sistema:falhas` | 🟢 (1 achado 🔴 morto no gate) | [`pre-pentest-4-testar-sistema-falhas.md`](pre-pentest-4-testar-sistema-falhas.md) |
| **4** | `sincronizar-docs` | 🟢 | [`pre-pentest-4-sincronizar-docs.md`](pre-pentest-4-sincronizar-docs.md) |
| **4** | `sincronizar-docs` (rerun) | 🟢 (passada corretiva **pós-`evaluator`**) | [`pre-pentest-4-sincronizar-docs-rerun.md`](pre-pentest-4-sincronizar-docs-rerun.md) |

⚠️ **As linhas do sprint 3 faltavam neste índice** — os cinco arquivos existiam
desde 17/08 e a tabela parava no sprint 2. Índice que omite não mente menos que
texto errado: quem procurava o gate do sprint 3 concluía que não houve.
Acrescentadas em 18/08 pelo `sincronizar-docs` do sprint 4.

☠️ **O sprint 4 é o primeiro desta spec a usar o desempate por prefixo, e a
regra pegou pela SEGUNDA vez** (a primeira foi a `SPEC-ASSISTENTE-IA`): os
`4-*.md` desta pasta **já são da `SPEC-ADMIN-OPERACAO`**. Os `1-` a `3-` desta
spec não colidiram e ficam como estão — renomear arquivo de gate quebraria as
referências já escritas em três SPECs e no `AGENTS.md`. **Arquivo novo prefixa.**

A ressalva do `features` é a mesma do `acessibilidade`, e está nos dois de
propósito: **o jsdom não reproduz o defeito de foco do B64**, então a trava do
critério 4 vale como regressão daqui para a frente e não como prova de que o
defeito existia. Medição em navegador continua pendente (o painel exige 2FA).

### `SPEC-ASSISTENTE-IA`

⚠️ **A primeira spec a usar o desempate por prefixo.** O sprint 1 dela colidiria
com o sprint 1 da `SPEC-PRE-PENTEST`, que já tem os quatro `1-*.md`. A regra do
topo deste arquivo previa o caso; 17/08/2026 foi o dia em que ela pegou.

| Sprint | Gate | Veredito | Arquivo |
|---|---|---|---|
| 1 | `testar-sistema:features` | 🟢 (2 ressalvas 🟡) | [`assistente-ia-1-testar-sistema-features.md`](assistente-ia-1-testar-sistema-features.md) |
| 1 | `testar-sistema:falhas` | 🟡 (2 achados: 1 morto, 1 virou `P6`) · **deixou passar o E1** | [`assistente-ia-1-testar-sistema-falhas.md`](assistente-ia-1-testar-sistema-falhas.md) |
| 1 | `sincronizar-docs` | 🟢 · **2 passadas** (a 1ª rodou antes do `evaluator` e envelheceu) | [`assistente-ia-1-sincronizar-docs.md`](assistente-ia-1-sincronizar-docs.md) |

O `falhas` produziu dois achados, e nenhum era regressão. O **F2** (corpo do
erro do provedor entrando na mensagem, com PHI provado por sabotagem) **nasceu
e morreu no sprint**, por decisão do dono — nos DOIS adapters, incluindo o
`cause`, que o Sentry serializa. O **F1** (contexto estourado tipado como
`unavailable`, o que enganaria a queda automática da D128) virou **`P6`** na
SPEC, porque mexe na taxonomia de erro, que é contrato.

☠️ **O gate também achou três sites do mesmo padrão FORA deste sprint** —
`gemini-llm.ts:133` (o scribe, ditado clínico, em produção), `deepseek-intent.ts:115`
e `meta-whatsapp.ts:95`. Não foram tocados; o do scribe é mais grave que o que
foi consertado aqui. ✅ O `sincronizar-docs` os registrou como **B373** no
`docs/BUGS.md` — cinco sites, um único mecanismo, e a regra derivada está no
"Não repetir" do `AGENTS.md` citando o ID.

### `SPEC-ADMIN-OPERACAO`

| Sprint | Gate | Veredito | Arquivo |
|---|---|---|---|
| 4 | `testar-sistema:features` | 🟢 | [`4-testar-sistema-features.md`](4-testar-sistema-features.md) |
| 4 | `testar-sistema:falhas` | 🟢 | [`4-testar-sistema-falhas.md`](4-testar-sistema-falhas.md) |
| 4 | `verificar-seguranca:full` | 🔴→🟢 | [`4-verificar-seguranca-full.md`](4-verificar-seguranca-full.md) |
| 4 | `conserta-design-ruim` | 🟢 | [`4-conserta-design-ruim.md`](4-conserta-design-ruim.md) |
| 4 | `acessibilidade` | 🟢 | [`4-acessibilidade.md`](4-acessibilidade.md) |

Os cinco são **reconstruções retroativas**, escritas pelo `docs-writer` em
09/08/2026 a partir do que ficou registrado na SPEC — não são o relatório que
o dono do gate escreveu na hora, porque esse relatório nunca existiu como
arquivo. Cada um declara isso no próprio cabeçalho, em "Proveniência". Trate-os
como o que são: o melhor registro disponível, não a prova de primeira mão.

## O que NÃO existe, e não vai ser inventado

**Sprints 1, 2, 3 e 7 fecharam `done` sem relatório de gate.** Não há arquivo
para eles e não haverá: escrever hoje um relatório de um gate que rodou em
julho, a partir de resumo de terceiro, produziria um documento com a aparência
de prova e o conteúdo de lembrança. Isso é pior que a ausência — a ausência
pelo menos é honesta sobre o que não se sabe.

| Sprint | Gates que rodaram sem artefato | Onde está o registro que sobrou |
|---|---|---|
| 1 | `testar-sistema:features`, `conserta-design-ruim`, `acessibilidade` | `sprints[0].gates_resultado` |
| 2 | + `verificar-seguranca:piso` | `sprints[1].gates_resultado` |
| 3 | + `verificar-seguranca:full`, `testar-sistema:falhas` | `sprints[2].gates_resultado` e `.avaliacao_do_evaluator` |
| 7 | `testar-sistema:features`, `verificar-seguranca:piso` | `sprints[6].gates_resultado` |

O sprint 4 só tem artefato porque foi reconstruído a partir de um registro
excepcionalmente detalhado (o `avaliacao_do_evaluator` daquele sprint corrobora
gate por gate, com arquivo e linha). Os quatro acima não têm registro nessa
densidade, e é por isso que a linha é traçada aqui e não mais atrás.

**Daqui para a frente vale a regra 2 do `AGENTS.md` sem exceção.** O sprint 6 é
`release: true`; entrar num release com gate sem artefato é o cenário que esta
pasta existe para impedir.
