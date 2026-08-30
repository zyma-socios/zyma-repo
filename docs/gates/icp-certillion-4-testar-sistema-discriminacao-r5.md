# Gate `testar-sistema:discriminacao` — sprint 4 da `SPEC-ICP-CERTILLION` (5ª rodada)

> ## 🔴 VEREDITO: REPROVA
>
> **As quatro lacunas da 4ª rodada estão FECHADAS, e os quatro números do coder
> conferem exatamente.** O N5 está guardado nas duas metades — pelo compilador
> *e* pela propriedade. Isso é progresso real e está medido abaixo.
>
> Reprovo por duas coisas que o lote novo trouxe:
>
> **1. O conserto do meu próprio achado da r4 TIROU uma trava que trabalhava.**
> O limiar `>= 20` tinha contador regressivo — eu estava certo —, mas ele também
> era a única coisa que guardava o **predicado** da varredura. A relação que o
> substituiu guarda a **lista de módulos** e mais nada: estreitar o predicado por
> nome encolhe o domínio varrido de **21 classes para 11** e **nada acende, em
> lugar nenhum**. Sob a forma anterior isso morria. Troquei um vício com
> cronômetro por um buraco que já está aberto.
>
> **2. Das 5 propriedades novas que este lote declara em prosa, a malha guarda 2.**
> A pior descoberta é a chave do PDF **assinado**: o comentário da action promete
> que a assinatura órfã *"nunca se confunde com a assinatura da versão corrente e
> nada o sobrescreve"* — e endereçá-la de volta pelo `id` passa **verde nos 2127
> casos do CI**. O registro de órfão continua apontando para bytes que a
> assinatura seguinte sobrescreveu: a palavra "recuperável" da D75 vira falsa sem
> nada acender.
>
> ⚠️ **O código de hoje está CERTO nos cinco caminhos.** As cinco sondas
> descartáveis que escrevi passam no pristino e reprovam sob a mutação. É
> reprovação de MALHA, não de produto — o conserto é escrever teste, não mexer em
> `lib/`.
>
> | Medida | 4ª rodada (ab856aa) | **5ª rodada (985a5b6)** |
> |---|---|---|
> | Escopo | a trava da entry e sua órbita | **o lote novo: pouso, chaves, órfão, fronteira, inventário** |
> | Mutações semânticas de defeito | 25 | **19** |
> | **Mortas COMO O CI RODA HOJE** | 20/25 — 80,0% | **14/19 — 73,7%** |
> | Sobreviventes | 5 (4 reais, 1 ⚪) | **5 — todos REAIS, zero equivalentes** |
> | Vermelhos de **ASSERÇÃO** (campanha de defeito) | 63 | **20** |
> | Vermelhos de **EXPLOSÃO** (campanha de defeito) | 0 | **0** |
> | Âncoras anti-vácuo | 7/7 mortas | **5/5 mortas** |
> | Sondas de refatoração que sobreviveram | 5/6 (a 6ª foi erro meu) | **6/6** |
> | Sondas descartáveis novas (verdes no pristino) | 5/5 | **5/5** |
> | Rodadas de vitest auditadas | 109 | **52** (+ 3 de `tsc`) |
>
> 📏 **As 4 lacunas da 4ª rodada estão FECHADAS e remedidas**: `P10` mata **2**,
> `P13` mata **1**, `P14` mata **1**, `P15` mata **1** — os quatro números do
> coder, **exatos**. O 5º (`P08` mata 2) **não confere** e a divergência é o fio
> que puxa o achado nº 1 — ver §4.

- **Alvo**: `985a5b6`, worktree exclusiva `.claude/worktrees/g4-disc5` (detached).
- **Medido em**: 29/08/2026. Árvore principal **não tocada**, salvo este arquivo.
  **`progress` não alterado.**
- **Banco**: papel **`zyma_app`** (B425 · B443). ⛔ `DIRECT_URL` do
  `neondb_owner` **não foi exportada** — ver §2.4.

> ### ⚠️ A ÁRVORE PRINCIPAL ANDOU ENQUANTO EU MEDIA — leia isto antes dos números
>
> Ao fechar este relatório, `C:\Users\fabio\dev\medicine` tinha **246 linhas não
> commitadas** em `signature.ts`, `pdf.ts`, `signature-attempt.ts` e
> `pdf-assinado-carrega-o-prontuario.test.ts` — trabalho do gate
> `testar-sistema:falhas` (r5), **que não é meu**. Não toquei em nada disso.
>
> ☠️ **E ele mexe exatamente na superfície do meu achado `Q03`**: a chave do PDF
> assinado passou de `<entryId>-<hashDoTexto>.pdf` para
> `<entryId>-<hashDoTexto>-<transactionId>.pdf`.
>
> **Todo número deste relatório é de `985a5b6`** e não descreve a árvore de quem
> o estiver lendo. O que a mudança em voo **não** altera é a pergunta do `Q03`:
> qualquer que seja o formato da chave, **nenhum caso reprova quando o
> endereçamento regride** — é lacuna de MALHA, e trocar o formato não a fecha.
> Quem reconciliar os dois gates precisa remedir o `Q03` sobre a árvore nova
> antes de dar a lacuna por resolvida.

---

## 0. O que eu REAPROVEITEI da 4ª rodada SEM remedir

A ordem delimitou. Registro exatamente o que carrego por confiança na rodada
anterior, sem ter rodado nesta:

| Superfície reaproveitada | O que a sustenta | Estado carregado |
|---|---|---|
| **Rótulo de artefato** | N09, N11, A06 da r3 | 🟢 + o 🔵 **N10** (separador sem trava) **continua aberto** |
| **Resumo do lote** | M42–M46, N13–N18, âncora A01 da r3 | 🟢 + o ⚪ N17 segue equivalente |
| **Franquia / teto por médico** | M06 e os três casos do teto, da r3 | 🟢 |
| **Mapa de perfis por artefato** | M47/M48, N12, R02 da r3 | 🟢 |

⛔ **O que NÃO reaproveitei e por quê**: tudo que toca `varrerClassesDeErro` foi
**remedido do zero** nesta rodada, porque a trava de inventário mudou de forma.
Se eu tivesse reaproveitado o 🟢 dela, o achado nº 1 deste relatório não
existiria.

---

## 1. 🔴 ACHADO CENTRAL — o conserto do meu achado da r4 removeu um guarda

### O que eu pedi, o que foi feito, e o que se perdeu

Na 4ª rodada eu medi que `toBeGreaterThanOrEqual(20)` tinha **contador
regressivo**: o `@repo/core` sozinho devolvia 18, então bastavam mais duas
classes lá para que encolher a derivação passasse em tudo. **Propus afirmar a
relação.** Foi feito, nos dois arquivos.

⚠️ **E eu não olhei o que o limiar guardava ALÉM da lista.** Ele guardava o
**predicado**. A relação não.

**Medido nesta rodada** (`Q13`): a lista de módulos fica **intacta** e o
predicado da varredura ganha uma linha que estreita por nome —
`if (!codigo.startsWith("signature")) continue;`.

| | pristino | sob `Q13` |
|---|---|---|
| domínio varrido | **21 classes** | **11 classes** |
| `@repo/core` sozinho | 18 | 8 |
| `@/lib/signature-attempt` sozinho | 3 | 3 |
| relação em `assinatura-tetos-das-travas` | 21 > 18 ✅ · 21 > 3 ✅ | **11 > 8 ✅ · 11 > 3 ✅ — passa** |
| âncora por módulo (`>= 3`) | 18 ✅ · 3 ✅ | **8 ✅ · 3 ✅ — passa** |
| âncora em `assinatura-trava-da-corrida` | passa | **passa** |
| **os 2127 casos do `apps/web`** | verdes | **verdes** |

☠️ **O que some**: `storage.failed`, `payment.failed`, `queue.failed`,
`not_found`, `draft.invalid_transition`, `asr.failed`, `llm.failed`,
`whatsapp.failed`, `intent.failed`, `storage.unconfigured`. Dez classes que o
`catch` de `signProntuario` **recebe de verdade** — o `putObject` do S3 lança
`storage.failed` no meio do caminho da assinatura. O sweep passa a varrer **13
posições em vez de 23**, aprovando um domínio que ninguém olhou. **É o N4b,
literalmente, pela porta do predicado.**

**Sob a forma anterior (`>= 20`) isto MORRIA**: 11 < 20. Não é opinião — é a
aritmética do próprio limiar que eu mandei tirar.

### E a relação nova tem, sim, o mesmo vício por outro caminho — em UMA das duas cópias

A ordem mandou verificar isso. **Tem, e o número é o mesmo: 2.**

As duas cópias da relação **não são a mesma relação**. Em
`assinatura-trava-da-corrida.test.ts`:

```
const dominio = await dominioDeErros();        // varredura + os 2 erros CRUS
...
const soDesteModulo = await varrerClassesDeErro([modulo]);   // sem os CRUS
expect(dominio.length).toBeGreaterThan(soDesteModulo.length);
```

O lado esquerdo carrega **+2** que o direito não carrega. Isso é uma **margem
embutida de exatamente 2** — o mesmo número da margem que eu reportei na 4ª
rodada, reaparecendo por outro caminho.

**Medido** (`Q11`, a derivação encolhida ao `@repo/core` sozinho):

| Caso | resultado sob `Q11` |
|---|---|
| `assinatura-tetos-das-travas` — a relação | 🟢 **reprova** (18 > 18 é falso) |
| `assinatura-trava-da-corrida` — a âncora do domínio | 🔴 **PASSA** (18+2 > 18 é verdade) |

Ou seja: o arquivo onde o sweep **realmente exercita a action** aprova a
derivação encolhida. Quem pega é só o irmão. **É por isso que o `P08` do coder
mata 1 e não 2** (§4).

**Proposta** (não apliquei — não conserto produção):
1. comparar maçã com maçã na cópia de `trava-da-corrida` — os CRUS entram nos
   dois lados, ou em nenhum;
2. acrescentar a trava que falta ao predicado. A sonda `[S5]` da §3 já é ela,
   pronta: *o domínio varrido cobre mais de uma família de erro* — relação, não
   limiar, e falsa exatamente quando a derivação é estreitada por nome.

---

## 2. O instrumento, conferido ANTES de qualquer número

### 2.1 Isolamento — por EXECUÇÃO, e em DUAS fronteiras

A worktree nasceu **sem `node_modules`**. `pnpm install --frozen-lockfile`
(17,2 s) + `pnpm db:generate`. Os symlinks resolvem para dentro dela — **e ler
symlink não é prova.** A prova é a execução, em cada pacote de que este sprint
depende:

| Mutação plantada FORA de `apps/web` | Efeito na suíte rodada daqui |
|---|---|
| `throw` em `loteSegueApos` (`packages/core/src/assinatura/falha.ts`) | **9 casos falham** |
| um campo removido de `DEFAULT_TEMPLATES` (`packages/contracts/src/scribe.ts`) | **1 caso falha** — e é a anti-encolhimento do arquivo novo do N5 |
| restaurado | **432/432 verde** |

O `node_modules` juncionado que a ordem alertava **não existe aqui**, e está
provado nas duas fronteiras que o N5 atravessa.

### 2.2 Determinismo, antes do número

| escopo | b1 | b2 |
|---|---|---|
| 28 arquivos (assinatura · pdf · verificação · clinical-access) | **432/432** | **432/432** |

**Duas linhas de base idênticas, zero flaky**, antes de qualquer medição.

### 2.3 Dois erros do MEU instrumento, declarados

☠️ **Erro 1 — o `--silent` engoliu um argumento, e a minha comparação aprovou
duas execuções que nunca rodaram.** `vitest --silent test/x.ts` é interpretado
como `--silent=test/x.ts` e aborta. As duas baselines devolveram `None`, e o meu
`if f1==f2` imprimiu **"IDÊNTICAS"** sobre `None == None`. É a asserção sobre o
objeto errado, a minha classe de erro dominante. Corrigido nos dois lados: a
flag (`--silent=true`) e um `assert` que reprova quando a execução não produz
JSON. **Nenhum número deste relatório vem de antes dessa correção.**

☠️ **Erro 2 — a sonda `[S3]` reprovava no código PRISTINO.** Eu abria a janela
de edição envelhecendo o carimbo da entry, e envelhecer o carimbo torna o
destrave um **no-op** (conserto do F3: o `finally` é condicional ao carimbo
*desta* execução). A sonda media a minha fixture, não o produto. Reescrita para
mudar o `contentHash` direto — que é a divergência que importa, sem forjar
relógio. **Se eu tivesse acreditado na primeira leitura, teria reportado uma
lacuna que não existe.**

⚠️ **Erro do instrumento evitado a tempo**: os arquivos são CRLF em disco e o meu
escritor os converteria para LF, tornando toda mutação um diff do arquivo
inteiro. Corrigido antes da campanha e conferido: cada mutação produz
`1 insertion(+), 1 deletion(-)`.

### 2.4 ⛔ O que eu me RECUSEI a medir, e o que custou

`DIRECT_URL` aponta, nesta máquina, para o **`neondb_owner`**. A ordem proíbe, o
`MEMORY` desta casa registra um banco apagado por uma URL apontada para o lugar
errado, e eu ia rodar 52 suítes com código mutado. **Não exportei.**

O preço, medido: **6 arquivos** do `apps/web` não coletam
(`ai-spend-alert`, `assistant-escrita`, `assistant-escrita-sabotagem`,
`assistant-franquia`, `assistant-marca-horario`, `assistant-ponta-a-ponta`) — os
mesmos 6 da 4ª rodada.

⚠️ **Isso não contamina o veredito, e a razão é verificável**: medi **0
referências** a `signature`, `signProntuario`, `clinical-access`, `splitEntry`,
`classes-de-erro`, `assinarComRetomada`, `contentHash` ou `renderProntuarioPdf`
em qualquer um dos 6. E a classificação é **diferencial**: base e mutante veem o
mesmo conjunto não coletado.

⛔ **Continua sem resposta deste gate**: se o `migrate:deploy` do CI produz um
banco equivalente do zero. Só o CI rodando transforma isso em fato.

---

## 3. Os 5 sobreviventes — cada um com a sonda que o acendeu

☠️ **Os cinco foram re-medidos contra o comando INTEIRO do CI** (`vitest run` no
`apps/web`, **2127 casos**): **zero vermelhos novos nos cinco**. São
sobreviventes do CI, não do meu recorte. E **nenhum é equivalente**: cada um tem
uma sonda descartável que passa no pristino e reprova sob a mutação.

### 🔴 `Q03` — a assinatura paga órfã pode ser SOBRESCRITA pela versão seguinte

`signed/${tenant}/prontuario/${entry.id}-${hashDoTexto}.pdf` volta a ser
`…/${entry.id}.pdf`. **Sobrevive.** O irmão (`Q02`, a chave do PDF de origem)
morre com 2 — só a metade **assinada** está descoberta.

O comentário da action promete, em tantas palavras:

> *"a chave é endereçada pelo hash do texto que ele atesta, então ele nunca se
> confunde com a assinatura da versão corrente e **nada o sobrescreve**"*

**Dano**: o bloco do órfão grava na trilha `signedPdfKey` apontando para os bytes
pagos. Com a chave endereçada pelo `id`, a próxima assinatura bem-sucedida
**escreve por cima deles**. A trilha continua dizendo "recuperável" e o artefato
não existe mais — a assinatura ICP-Brasil real, paga e irreversível é destruída
pelo produto, em silêncio. É a metade que a D75 existe para impedir.

```
[S1/Q03] a assinatura órfã e a da versão nova não ocupam a MESMA chave
  1. o texto muda com a assinatura em voo  → órfã registrada, com `signedPdfKey`
  2. o médico assina o texto corrigido     → pousa, com `signedPdfKey` própria
  🔴 as duas chaves são diferentes?
```

| | pristino | sob `Q03` |
|---|---|---|
| `[S1/Q03]` | ✅ passa | 🔴 **reprova** |

### 🔴 `Q13` — o predicado da varredura encolhe e o domínio some (§1)

**Teste que falta**: `[S5]`, e ela cabe em três linhas.

```
[S5/Q13] o domínio varrido cobre mais de UMA família de erro
  const familias = new Set(inteiro.map((c) => c.codigo.split(".")[0]));
  expect(familias.size).toBeGreaterThan(1);
```

| | pristino | sob `Q13` |
|---|---|---|
| `[S5/Q13]` | ✅ passa (10 famílias) | 🔴 **reprova** (1 família) |

### 🟡 `Q05` — a recusa de assinar sem `contentHash` não tem trava nenhuma

O bloco inteiro — 20 linhas de docblock que se chamam **"A PEÇA QUE FALTAVA NO
N4-RESIDUAL"** — pode ser **apagado** e a suíte de 2127 casos não pisca.

**Dano**: entry anterior ao Épico 30 (a coluna é `String?` por causa dela) recebe
uma assinatura ICP-Brasil real, paga e irreversível que **ninguém consegue
amarrar a uma versão do registro** — que é, nas palavras do próprio código, "a
doença inteira".

```
[S2/Q05] entry sem contentHash não é assinada NEM cobrada
  🔴 r.ok === false  ·  cobranças === 0  ·  icpSignedAt === null
```

| | pristino | sob `Q05` |
|---|---|---|
| `[S2/Q05]` | ✅ passa | 🔴 **reprova** |

### 🟡 `Q06` — a liberação da trava no caminho do órfão, invertida

`umaAssinaturaPagaPodePousar = false` → `= true` **dentro do bloco do órfão**.
**Sobrevive.** O comentário ao lado diz o custo:

> *"Segurar a entry seria mantê-la travada por 10 minutos afirmando 'há
> assinatura em voo' sobre um episódio encerrado, que é o custo que o N2 cobrou."*

**Dano**: o N2 de volta, na janela do órfão. O médico acabou de ver "confira o
texto e assine novamente" e fica 10 minutos sem poder editar nem reassinar.

```
[S3/Q06] depois do órfão a entry é LIBERADA — episódio encerrado
  🔴 signingStartedAt === null, com a âncora do custo (cobranças === 1)
```

| | pristino | sob `Q06` |
|---|---|---|
| `[S3/Q06]` | ✅ passa | 🔴 **reprova** |

### 🟡 `Q09` — o órfão de MENTIRA não tem trava

A pergunta `if (!(await repositorio.temAssinaturaPagaPendente(alvo))) return;`
some, e a trilha passa a registrar órfão em **toda** reimpressão de PDF por texto
mudado. **Sobrevive** — as duas travas novas do órfão afirmam que ele **existe**
quando deve; **nenhuma** afirma que ele **não existe** quando não deve.

O docblock diz exatamente o que se perde:

> *"Órfão de mentira na trilha gasta a atenção que o órfão de verdade vai
> precisar."*

```
[S4/Q09] reimprimir PDF de texto velho SEM cobrança não registra órfão
  entry com pdfKey de outra versão e NENHUMA tentativa paga
  🔴 zero linhas `prontuario.signature_orphaned`
```

| | pristino | sob `Q09` |
|---|---|---|
| `[S4/Q09]` | ✅ passa | 🔴 **reprova** |

---

## 4. Os oito itens que a ordem mandou mutar — um a um

| # | O que a ordem pediu | Mutação | Medido |
|---|---|---|---|
| **1** | anular a condição do `contentHash` no pouso | `Q01` | 🟢 **morre (1)** — o caso do N4-residual, como previsto |
| **2** | as chaves voltam a ser endereçadas pelo `id` | `Q02` (origem) | 🟢 morre (2) |
| | | **`Q03` (assinado)** | 🔴 **SOBREVIVE** (§3) |
| | | `Q04` (as duas) | 🟢 morre (2) — **e mata pela metade errada**: quem acende é o `Q02` embutido |
| **3** | remover a recusa de assinar sem `contentHash` | **`Q05`** | 🔴 **SOBREVIVE** (§3) |
| **4** | inverter a liberação da trava no órfão | **`Q06`** | 🔴 **SOBREVIVE** (§3) |
| **5** | apagar UMA das duas origens do registro de órfão | `Q07` (`…antes_de_assinar`) | 🟢 morre (1) |
| | | `Q08` (`…antes_de_pousar`) | 🟢 morre (1) |
| | …e a pergunta que separa órfão de ruído | **`Q09`** | 🔴 **SOBREVIVE** (§3) |
| **6** | o embrulho duplo **com** cast de resgate | `Q10` | 🟢 **morre (1)** — ver abaixo |
| **7** | julgar o `set` de `criarEstadoDaCobranca` (`P09`) | — | ⚪ **decisão do coder ACEITA** — ver §4.2 |
| **8** | sondas de refatoração devem sobreviver | §5 | **6/6** |
| — | remedição das 4 lacunas da r4 | `Q16`–`Q19` | 🟢 **4/4, números exatos** — §4.3 |
| — | o inventário: a relação nova tem o mesmo vício? | `Q11`–`Q15` | 🔴 **tem** — §1 |

### 4.1 ✅ O N5 está guardado nas DUAS metades — a alegação do compilador confere

O coder alega prova de classe **pelo compilador**. **Confirmei mutando, e a
demonstração fecha nos dois lados:**

| | `tsc --noEmit` | a suíte |
|---|---|---|
| pristino | **exit 0** (medido antes de tudo — B423) | 432/432 |
| embrulho duplo **sem** cast de resgate | 🟢 **TS2322** em `lib/clinical-access.ts(245,3)` | — |
| embrulho duplo **com** cast de resgate (`Q10`) | ⚠️ **exit 0** — o cast desliga o `tsc` | 🟢 **reprova (1)** |

O vermelho do `Q10` é `pdf-assinado-carrega-o-prontuario.test.ts ::
todo campo do modelo de nota chega ao PDF que vai ao provedor`. ☠️ **É a prova de
que a trava guarda a PROPRIEDADE e não o tipo**: com o cast, o compilador aprova
o embrulho — exatamente como aprovou o N5 original — e a trava pega assim mesmo,
porque ela afirma sobre **os bytes que o provedor recebeu**. Era esta a pergunta
da ordem, e a resposta é sim.

### 4.2 ⚪ O `P09` — julgo que o coder está CERTO, e digo com o que medi

A pergunta era: *a propriedade que o `set` protege (um terceiro chamador futuro
não nasce mudo) está guardada por algo, ou não está?*

**Medido, não lido de docblock:**

1. Hoje há **exatamente dois** escritores de `estado.cobrada` —
   `signature-attempt.ts:657` (a retomada pura) e `:954` (`tentarAssinar`). Não
   há um terceiro.
2. **Os dois instantes que existem estão guardados**: `Q16` (a retomada pura
   nasce muda) mata **2**, e o irmão da r4 (`P11`, `tentarAssinar` mudo) matava
   **3**.
3. O `set` em si continua sem trava — e **não pode ter uma que não seja sobre a
   forma**. A única asserção possível seria
   `Object.getOwnPropertyDescriptor(estado, "cobrada").set !== undefined`, que é
   afirmar a sintaxe.

**Veredito**: ⚪ **não é lacuna, e a decisão do coder é a certa.** O `set` é uma
defesa de PROJETO cujo valor é tornar o teste desnecessário, não estar testado.
Com uma qualificação que fica registrada: ele **reduz a chance de esquecer**, não
substitui a trava — no dia em que nascer o terceiro escritor, a trava daquele
instante tem de ser escrita de qualquer forma.

### 4.3 ✅ As 4 lacunas da r4, remedidas — e o 5º número que NÃO confere

| Lacuna da r4 | Mutação | Coder alega | **Medido** |
|---|---|---|---|
| `P10` — a retomada pura nasce muda | `Q16` | 2 | 🟢 **2** ✅ exato |
| `P13` — o caminho feliz nunca solta | `Q17` | 1 | 🟢 **1** ✅ exato |
| `P14` — solta antes de gravar | `Q18` | 1 | 🟢 **1** ✅ exato |
| `P15` — `transactionId: { not: null }` some | `Q19` | 1 | 🟢 **1** ✅ exato |
| `P08` — a derivação encolhida | `Q11` | **2** | 🟡 **1** ❌ |

☠️ **A divergência do `P08` é o fio que puxa o achado nº 1, e por isso ela vale
mais que o número.** `P08`, como a 4ª rodada o definiu, é a derivação encolhida
ao **`@repo/core` sozinho**. Ele mata **1** — só a relação em
`assinatura-tetos-das-travas`. A âncora irmã, em `assinatura-trava-da-corrida`,
**passa**, por causa da margem embutida de 2 que a §1 mede.

O número **2** do coder está certo para as **outras duas** formas de encolher a
derivação, e eu medi as duas: `Q12` (só o nosso módulo) mata 2, e `Q15` (a
constante encolhida) mata 2. Só a que a r4 nomeou `P08` mata 1.

### 4.4 O restante do inventário

| Mutação | Medido |
|---|---|
| `Q12` — a derivação vira só `@/lib/signature-attempt` (o N4b literal) | 🟢 morre (2) |
| `Q14` — a varredura devolve **vazio** | 🟢 morre (2) |
| `Q15` — a **constante** `MODULOS_COM_ERRO_DE_ASSINATURA` encolhe para um | 🟢 morre (2) |
| **`Q13`** — a constante fica intacta e o **predicado** encolhe | 🔴 **SOBREVIVE** (§1) |

---

## 5. As sondas de refatoração — 6 de 6

Mutações que **preservam a propriedade e mudam a forma**. Aqui **morrer é a má
notícia**. A malha cresceu de novo e continua prendendo propriedade, não sintaxe.

| sonda | o que muda | resultado |
|---|---|---|
| `R10` | a chave do PDF sai de variável intermediária (mesma string) | ✅ sobrevive |
| `R11` | `pousou === 0` vira `pousou < 1` | ✅ sobrevive |
| `R12` | o reaproveitamento devolve `pdfKeyDoTexto` em vez de `entry.pdfKey` | ✅ sobrevive |
| `R13` | o guard do órfão deixa de ser early-return | ✅ sobrevive |
| `R14` | o `?? {}` da fronteira vira comparação explícita com `null`/`undefined` | ✅ sobrevive |
| `R15` | a recusa sem hash usa `=== null` em vez de falsy | ✅ sobrevive |

---

## 6. As âncoras anti-vácuo — 5/5, nenhuma superfície nova é vazia

Um `throw` no CORPO. Suíte idêntica = a função não executa.

| Âncora | Superfície nova | Resultado |
|---|---|---|
| A10 | `registrarAssinaturaOrfa` | 🟢 morta (2 asserção) |
| A11 | `splitEntry` — a fronteira achatada do N5 | 🟢 morta (38 explosões) |
| A12 | `varrerClassesDeErro` | 🟢 morta (8 explosões) |
| A13 | `criarEstadoDaCobranca` | 🟢 morta (27 asserção + 9 explosão) |
| A14 | `temAssinaturaPagaPendente` (implementação **real**) | 🟢 morta (2 + 7) |

**Nenhuma das superfícies novas é vácuo.** O que falta nas cinco lacunas não é
execução — é **asserção**.

---

## 7. Achado fora da campanha — a B424 está VIVA, e este sprint alimentou

☠️ Medido **por ARQUIVO**, como o `MEMORY` desta casa manda:

```
@spec:AC-4.2.3 aparece em 5 arquivos, de DOIS domínios diferentes:
  SPEC-ICP-CERTILLION  AC-4.2.3  → 16 usos (assinatura-trava-da-corrida ×11 +
                                   .db ×3 + tetos-das-travas ×2)
  SPEC-ASSISTENTE-IA   AC-4.2.3  →  5 usos (assistant/loop, assistant/service,
                                   ai-usage-orcamento-de-tempo)
```

As duas SPECs publicam um `AC-4.2.3`, e o sprint 4 **acrescentou 5 usos novos** da
tag colidida (os 5 casos novos em `assinatura-trava-da-corrida.test.ts`). Um
`spec_audit` que conte por TAG dirá "coberto" sobre a soma de dois criteria que
não têm nada a ver um com o outro.

⚠️ **Isto não contamina nenhum número deste relatório** — medi por execução, nunca
por tag. É achado de doc, e é o mesmo da B424, com dívida crescendo.

---

## 8. Saúde da suíte e veredito de arquitetura

| Faixa | Sinal medido | Leitura |
|---|---|---|
| 🟢 **Confortável** | `apps/web` **2127 casos em 94 s**; `@repo/core` **973 em 12 s**; `@repo/contracts` **611 em 4 s**; `@repo/db` **210 em 8 s**. Soma ≈ **2 min**. | Muito abaixo dos 10 min. **Paralelizar continua desnecessário** — e ficou *mais rápido* que a 4ª rodada (era ≈3 min). |
| 🟢 **Confortável** | Determinismo: 2 linhas de base idênticas em 432 casos, **zero flaky em 52 rodadas**. | A suíte é medível. Nada aqui repete o padrão "travas invertidas e dublês". |
| 🟡 **Atenção** | A margem de **2 classes** da âncora de domínio em `assinatura-trava-da-corrida` (§1). | **Terceira rodada em que uma margem de 2 aparece nesta trava**, sempre por um caminho novo. Barato de fechar: os CRUS nos dois lados da comparação. |
| 🟡 **Atenção** | `testTimeout` de 30 s — **item herdado da 2ª rodada, quarta rodada em aberto**. Nesta, 52 execuções, **zero estouros**. | A margem só aparece sob carga. Continua decisão do dono; não é bloqueio deste gate. |
| 🟡 **Atenção** | **6 arquivos** do `apps/web` exigem `DIRECT_URL` de papel owner para **colar**. Idêntico à 4ª rodada. | Quem mede fora do CI escolhe entre não medi-los e expor o owner. Provei que nenhum alcança o código deste sprint (§2.4), mas a estrutura é frágil. |
| 🟡 **Atenção** | `prontuario.signature_orphaned` é **escrito e nunca lido**: zero consumidores em `apps/admin`, zero alertas, zero telas. | Este projeto tem PRECEDENTE do contrário — a D51 tornou `coupons-orfaos.tsx` uma *mitigação obrigatória*. Órfão declarado que ninguém lê não é declaração, é log. |

⛔ **Carga e p95 não são deste gate** e não os inventei: quem os mede é
`testar-sistema:carga`. Nenhum número de latência sai daqui.

---

## 9. Prova de restauração

```
$ git -C .claude/worktrees/g4-disc5 status --porcelain
(vazio)
$ git -C .claude/worktrees/g4-disc5 rev-parse --short HEAD
985a5b6
$ grep -rn "SONDAS r5\|ANCORA-VACUO\|ISO-CORE\|zz-sonda" apps packages
(só o cache do vitest em node_modules/.vite — não versionado)
$ ls apps/web/test/zz-sonda-dominio-r5.test.ts
No such file or directory
```

Os drivers restauram com `git checkout -- .` **depois de cada mutação** e
conferem `git status --porcelain`; uma restauração suja **aborta a campanha**
(`raise SystemExit`), então nenhum número deste relatório pode ter saído de uma
árvore contaminada. A árvore principal `C:\Users\fabio\dev\medicine` **não foi
tocada** — este arquivo é a única escrita nela.
