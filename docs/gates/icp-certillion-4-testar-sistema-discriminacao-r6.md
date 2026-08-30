# Gate `testar-sistema:discriminacao` — sprint 4 da `SPEC-ICP-CERTILLION` (6ª rodada, FINAL)

> 🟢 **VEREDITO FINAL: APROVA — ver o Adendo ao fim.** O 🔴 abaixo é o veredito
> contra `a4e8b1e` e fica como registro: a única lacuna real (`M9`/N7-c) fechou
> em `a9f0e17` com a implantação da sonda `[S6]` como trava permanente, e a
> mutação foi **remedida por este gate: MORTA no CI (1 asserção)**.

> ## 🔴 VEREDITO em `a4e8b1e`: REPROVA — por UMA lacuna, e ela é exatamente o sobrevivente declarado
>
> **Tudo o que a r5 pediu foi entregue e confere.** As cinco lacunas (Q03, Q05,
> Q06, Q09, Q13) estão fechadas com os números do coder EXATOS, a margem de 2
> saiu da âncora e a forma que a substituiu mata 2 onde antes matava 1, o N6/N7/N8
> estão guardados, e a malha continua prendendo propriedade (6/6 sondas de
> refatoração sobrevivem). É a melhor rodada do sprint — e por isso a reprovação
> é pequena e cirúrgica.
>
> **Reprovo porque a razão estrutural do sobrevivente declarado `N7-c` é FALSA
> — provado por execução, não por argumento.** O comentário do código afirma:
> *"pelo caminho do produto, a linha que cobre os bytes atestados é sempre também
> a mais recentemente tocada, porque `entry.pdfKey` e o `abrir` da tentativa
> andam juntos. As duas [buscas] concordam em todo cenário alcançável hoje."*
> A premissa esconde uma terceira perna: **a COBRANÇA não anda junto com os
> dois**. O `pdfKey` persiste no render, ANTES de `assinarComRetomada` — e uma
> execução que morre entre os dois (Certillion fora do ar no `requestSignature`)
> deixa a linha dos bytes atestados aberta e NÃO PAGA. Nesse estado, a busca
> exata devolve `null` (honesto) e a busca larga devolve **a linha paga de OUTRO
> episódio** — o `transactionId` adivinhado que a B474 proíbe, pela porta que o
> conserto da B474 abriu. A sonda `[S6]` (§3) monta o cenário só com falhas de
> infra reais: **verde no pristino, vermelha sob a mutação**. Pela regra da
> ordem, o sobrevivente vira lacuna real — e a sonda já é o teste que falta.
>
> ⚠️ **O código de produção está CERTO no caminho medido** (`null` honesto,
> nenhum identificador inventado). É reprovação de MALHA: o conserto principal é
> teste, não `lib/` — com um achado de produto anexo no MESMO canto (§3.1) que o
> dono pode preferir consertar junto, mudando a cara do teste.
>
> | Medida | 5ª rodada (985a5b6) | **6ª rodada (a4e8b1e)** |
> |---|---|---|
> | Escopo | o lote novo: pouso, chaves, órfão, fronteira, inventário | **as 5 lacunas da r5 + N6/N7/N8 + o sobrevivente declarado** |
> | Mutações semânticas de defeito | 19 | **13** |
> | **Mortas COMO O CI RODA** (`vitest run` no `apps/web`, 2137 casos) | 14/19 — 73,7% | **11/13 — 84,6%** |
> | Sobreviventes | 5 — todos reais | **2 — 1 lacuna REAL (`M9`/N7-c) + 1 ⚪ equivalente (`M13`)** |
> | Vermelhos de **ASSERÇÃO** (campanha de defeito) | 20 | **18** |
> | Vermelhos de **EXPLOSÃO** (campanha de defeito) | 0 | **0** |
> | Âncoras anti-vácuo | 5/5 mortas | **4/4 mortas** (41 vermelhos) |
> | Sondas de refatoração que sobreviveram | 6/6 | **6/6** |
> | Sondas descartáveis novas (verdes no pristino) | 5/5 | **1/1** (`[S6]`) |
> | Rodadas de vitest auditadas | 52 (+3 tsc) | **32** (+2 `tsc`) |
>
> 📏 **Os números do coder, remedidos com o MEU classificador — todos exatos**:
> chave sem `transactionId` mata **1** ✅ · chave de volta ao `id` mata **2** ✅ ·
> sanitização não injetiva mata **1** ✅ · Q13 **acende** ✅ (mata 1) ·
> Q05/Q06/Q09 mortas ✅ (1 cada) · N7-c sobrevive ✅ (era o que ele declarou —
> a divergência é sobre o PORQUÊ, e ela decide o gate).

- **Alvo**: `a4e8b1e`, worktree exclusiva `.claude/worktrees/g4-disc6` (detached;
  `56c409d` da árvore principal é ancestral). Medido em 29–30/08/2026.
- Árvore principal **não tocada**, salvo este arquivo. **`progress` não alterado.**
- **Banco**: papel **`zyma_app`** (conferido por `assert` no driver antes de
  toda rodada). ⛔ `DIRECT_URL` (owner) **não foi exportada** — recusa idêntica
  às r4/r5, preço em §2.4.

---

## 0. O que eu REAPROVEITEI da r5 SEM remedir — e por quê posso

O diff `985a5b6..a4e8b1e` toca **6 arquivos** fora de `docs/`:
`actions/signature.ts`, `pdf.ts`, `signature-attempt.ts`, os dois testes de
assinatura/pdf e o dublê da idempotência. Reaproveito o que não mora em nenhum
deles:

| Superfície | O que a sustenta | Estado carregado |
|---|---|---|
| **Rótulo de artefato** | N09/N11/A06 (r3) | 🟢 + o 🔵 N10 segue aberto |
| **Resumo do lote** | M42–M46, N13–N18 (r3) | 🟢 + ⚪ N17 segue equivalente |
| **Franquia / teto por médico** | M06 e os casos do teto (r3) | 🟢 — os CASOS mudaram de fixture (texto em vez de bytes), a propriedade e o código guardado não |
| **Mapa de perfis por artefato** | M47/M48, N12, R02 (r3) | 🟢 |
| **N5 nas duas metades** (compilador + propriedade) | Q10 e o `tsc` da r5 §4.1 | 🟢 — `clinical-access.ts` e `splitEntry` intocados |
| **P09 (o `set` da cobrança)** | ⚪ da r5 §4.2 | mantido — mesma situação |
| **P10/P13/P14/P15** | remedidas na r5 (Q16–Q19, exatas) | 🟢 |

⛔ **Remedido do zero**: tudo que mora nos 6 arquivos do diff — as chaves, o
órfão, a busca paga, o render, o inventário de erros (a âncora mudou de forma).

---

## 1. As 5 lacunas da r5 + a margem — fechadas, com os MEUS números

| Lacuna da r5 | Mutação r6 | Coder alega | **Medido (subset 504 casos)** | Quem acendeu |
|---|---|---|---|---|
| `Q03` — chave assinada volta ao `id` | `M1` | 2 | 🟢 **MORTA (2, asserção)** ✅ | os dois casos novos de colisão de chave |
| — chave sem `transactionId` (N8) | `M2` | 1 | 🟢 **MORTA (1)** ✅ | *"o MESMO texto assinado por transações diferentes…"* |
| — sanitização não injetiva | `M3` | 1 | 🟢 **MORTA (1)** ✅ | idem — o par `TX/2026/08/29#7` × `TX_2026_08_29_7` colide |
| `Q05` — recusa sem `contentHash` anulada | `M4` | morta | 🟢 **MORTA (1)** ✅ | `(S2/Q05)` com a âncora de controle |
| `Q06` — liberação invertida no órfão | `M5` | morta | 🟢 **MORTA (1)** ✅ | `(S3/Q06)` — coluna E edição real |
| `Q09` — a pergunta do órfão some | `M6` | morta | 🟢 **MORTA (1)** ✅ | `(S4/Q09)` — a metade negativa existe agora |
| `Q13` — predicado estreitado por nome | `M11` | acende | 🟢 **MORTA (1)** ✅ | a trava das FAMÍLIAS (a `[S5]` que propus, implantada) |
| margem de 2 — derivação encolhida ao `@repo/core` | `M12` | — | 🟢 **MORTA (2)** — na r5 matava **1** | as DUAS relações, agora comparando a mesma coisa |

A margem fechou de verdade: os crus saíram dos dois lados da comparação e a
trava `dominio.length === classes.length + CRUS.length` prende os crus no
domínio exercitado. **Terceira margem de 2 desta trava, enfim sem quarta.**

### E os consertos N6/N7/N8, remedidos por fora dos números do coder

| Conserto | Mutação r6 | **Medido** |
|---|---|---|
| **N6** — o render volta a carimbar o relógio (`new Date()`) | `M10` | 🟢 **MORTA (1)** — o caso dos dois renders separados por 1,1 s REAIS, com o renderizador de verdade |
| **N7** — `textoAtestado` regride ao hash de agora nas duas origens | `M7` | 🟢 **MORTA (3)** — as duas origens + a trava inline do F-series |
| **N7** — o formato da chave muda num lado só do par ida-e-volta | `M8` | 🟢 **MORTA (4)** — a promessa *"quem muda um só, a ida-e-volta reprova"* é verdadeira |
| **N8** — ver `M2` acima | — | 🟢 MORTA (1) |

---

## 2. O instrumento, conferido ANTES de qualquer número

### 2.1 Isolamento — por EXECUÇÃO, nas duas fronteiras

Worktree nascida sem `node_modules`; `pnpm install --frozen-lockfile` (15,9 s) +
`db:generate`. Prova por execução, não por leitura de symlink:

| Mutação plantada FORA de `apps/web` | Efeito na suíte rodada daqui |
|---|---|
| `throw` em `loteSegueApos` (`packages/core`) | **9 casos falham** |
| campo removido de `DEFAULT_TEMPLATES` (`packages/contracts`) | **1 caso falha** — a anti-encolhimento do domínio de campos |
| restaurado | **504/504 verde** |

### 2.2 Determinismo e linha de base

- `tsc --noEmit` **exit 0 no pristino**, medido antes de tudo (B423).
- Subset (assinatura · pdf · verificação · clinical · signature · billing):
  **b1 = b2 = 504 casos, 0 falhas** — duas linhas idênticas, zero flaky.
- Suíte inteira: **2137 casos em 80 s**, 6 falhas pré-existentes de COLETA (§2.4)
  — idênticas em toda rodada; a classificação é diferencial.

### 2.3 Erros do MEU instrumento nesta rodada, declarados

☠️ **Erro 1 — o console cp1252 do Windows × os emojis nos nomes de teste.** O
primeiro `print` de um nome de caso morto matou o driver inteiro
(`UnicodeEncodeError`) DEPOIS de medir e restaurar a `M1`. Corrigido (stdout
reconfigurado para UTF-8); a `M1` foi reconstruída **do JSON persistido da
própria execução**, não de memória — e nenhum número deste relatório vem de
antes da correção.

☠️ **Erro 2 — duas quedas de sessão no meio da campanha.** A segunda derrubou o
driver com a `M5` APLICADA e não restaurada. A worktree foi conferida
(`git status --porcelain`), restaurada, e a `M5` re-rodada do zero; a rodada
interrompida foi descartada sem produzir número. O driver passou a gravar
resultado a cada mutação e a sair LIMPO entre mutações (orçamento de tempo),
para queda nenhuma voltar a deixar árvore suja.

⚠️ Evitado a tempo, herdado da r5: arquivos CRLF — o escritor byte a byte
preserva, e cada mutação conferiu `git diff --numstat` mínimo antes de rodar.

### 2.4 ⛔ O que eu me recusei a medir, e o preço

`DIRECT_URL` desta máquina é o **`neondb_owner`**. Não exportei (ordem, e o
precedente do banco apagado em 06/08). Preço idêntico ao das r4/r5: **6
arquivos** (`ai-spend-alert`, `assistant-escrita`×2, `assistant-franquia`,
`assistant-marca-horario`, `assistant-ponta-a-ponta`) não coletam. Nenhum
referencia código deste sprint (verificado na r5 por grep de 8 símbolos;
inalterado), e base e mutante veem o mesmo conjunto.

⛔ Segue sem resposta deste gate: se o `migrate:deploy` do CI produz banco
equivalente do zero — só o CI transforma isso em fato.

---

## 3. 🔴 O ACHADO — a razão estrutural do `N7-c` é falsa, e a sonda que a quebra

**A mutação** (`M9`): em `registrarAssinaturaOrfa`, a busca que nomeia QUAL
assinatura paga é a órfã troca `{ escopo: "estes-bytes", sourceSha256 }` por
`{ escopo: "qualquer-conteudo" }`. **Sobrevive aos 2137 casos do CI e ao
`tsc --noEmit` (exit 0 — mutante justo).** Até aqui, tudo como o coder declarou.

**A premissa declarada**: *`entry.pdfKey` e o `abrir` da tentativa andam juntos,
logo a linha dos bytes atestados é sempre a mais recente — as duas buscas
concordam em todo cenário alcançável.*

**O que a premissa esquece**: a busca larga não devolve "a linha mais recente" —
devolve a linha mais recente **PAGA** (`transactionId: { not: null }`). E a
cobrança NÃO anda junto com o par: o `pdfKey` persiste no render, ANTES de
`assinarComRetomada`. Execução que morre entre os dois deixa a linha dos bytes
atestados aberta e **não paga** — fora do alcance da busca larga, que então
devolve a linha paga de OUTRO episódio.

**A sonda `[S6]`** — só falhas de infra reais, nenhum relógio forjado, texto
mudado pela mesma convenção das travas `ORIGENS_DO_ORFAO` do próprio arquivo:

```
ex.1  T1 é assinado e PAGO (tx-1); o DOWNLOAD morre (rede).       → L1 paga, pendente
ex.2  o médico corrige para T2; o render acontece, pdfKey → K2,
      e a Certillion cai no requestSignature, ANTES de cobrar.    → L2 aberta, NÃO paga
ex.3  o médico corrige para T3 e assina; o órfão é registrado
      com pdfKeyAtestado = K2 → bytes de T2 → sha de L2.
      🔴 pristino: busca exata não acha linha PAGA para estes bytes → signatureId: null
      🔴 sob M9:  busca larga devolve L1 → signatureId: "tx-1" — o episódio ERRADO
```

| | pristino | sob `M9` |
|---|---|---|
| `[S6]` (58 casos do arquivo, 13 s) | ✅ **passa** — mede o produto, não a bancada | 🔴 **reprova** (asserção) |

**Veredito do item**: a ordem mandava aceitar como declarado SE a razão
estrutural fosse verdadeira. Ela não é: **existe caminho alcançável em que as
duas buscas divergem de forma observável na trilha** — e é precisamente o dano
da B474 (nomear a transação de outro episódio). O sobrevivente é **lacuna
REAL**, e a sonda `[S6]` é o teste que falta, pronto, verde no pristino. Isto —
uma mutação distinguível sem teste que a distinga — é o que reprova o gate.

### 3.1 Achado de PRODUTO no mesmo canto (não é o que reprova; precisa de dono)

No cenário da sonda, o registro pristino da ex.3 sai com
`textoAtestado: <hash de T2>` — mas **nenhuma assinatura paga cobre T2** (quem
está paga e pendente é a de T1, cujo próprio registro de órfã já foi escrito na
ex.2). O docblock define `textoAtestado` como *"o hash do texto que a assinatura
PAGA realmente cobre"* — a definição é violada num canto alcançável: quando o
`pdfKey` andou sem cobrança, a reconstrução narra como "atestado" um texto que
ninguém pagou. O dano é menor que o da B474 (o identificador sai `null`, não
inventado), mas a trilha ainda "parece resposta".

**Proposta** (decisão do coder/dono, não minha): a mesma regra que já vale para
o `signatureId` — *sem linha paga correspondente aos bytes, não se afirma* —
aplicada ao `textoAtestado` (sai `null`, ou a origem é marcada como
`reconstruida_sem_correspondencia`). Se o produto for consertado assim, o teste
da lacuna do §3 muda de cara (a divergência passa a ser matável por um caso mais
simples); os dois caminhos fecham a lacuna.

---

## 4. A campanha completa — 13 defeitos, 4 âncoras, 6 sondas

Subset de 504 casos por mutação; kills transferem para a suíte inteira (subconjunto),
e **os 2 sobreviventes foram re-medidos contra os 2137 casos do CI: seguem vivos lá**.

| # | Mutação | Medido | Vermelhos |
|---|---|---|---|
| M1 | chave assinada volta ao `id` | 🟢 morta | 2 asserção |
| M2 | chave assinada sem `transactionId` | 🟢 morta | 1 |
| M3 | `encodeURIComponent` → sanitização não injetiva | 🟢 morta | 1 |
| M4 | recusa sem `contentHash` anulada | 🟢 morta | 1 |
| M5 | liberação do órfão invertida | 🟢 morta | 1 |
| M6 | a pergunta que separa órfão de ruído some | 🟢 morta | 1 |
| M7 | `textoAtestado` regride às duas origens iguais | 🟢 morta | 3 |
| M8 | formato da chave muda num lado do par | 🟢 morta | 4 |
| **M9** | **busca exata → busca larga (N7-c)** | 🔴 **SOBREVIVE no CI — lacuna real (§3)** | 0 |
| M10 | o render volta a carimbar o relógio | 🟢 morta | 1 |
| M11 | predicado da varredura estreitado por nome | 🟢 morta | 1 |
| M12 | derivação encolhida ao `@repo/core` | 🟢 morta | 2 |
| M13 | `orderBy` da busca paga `desc` → `asc` | ⚪ **SOBREVIVE — equivalente HOJE** | 0 |

**Mortalidade como o CI roda: 11/13 — 84,6%**, com os dois sobreviventes
nomeados e classificados. Vermelhos da campanha de defeito: **18 de asserção,
0 de explosão** — a malha reprova dizendo o que quebrou, não caindo.

⚪ **M13, a classificação**: os dois pontos de consumo de `qualquer-conteudo` no
produto comparam só com `null` (linhas 1014 e 1189 da action), e no escopo
`estes-bytes` o unique `(tenant, kind, targetId, sourceSha256)` garante no
máximo uma linha — a ordem é inobservável hoje. Mesmo caso do P09: defesa de
projeto; no dia em que alguém LER a identidade do escopo largo, a trava daquele
leitor precisa nascer junto. Não é lacuna.

### Âncoras anti-vácuo — nenhuma superfície nova é vazia

| Âncora (`throw` no corpo) | Resultado |
|---|---|
| A15 — `hashDoTextoNaChaveDoPdf` | 🟢 morta (3 asserção) |
| A16 — `chaveDoProntuarioAssinado` | 🟢 morta (20 asserção) |
| A17 — `reconstruirOAtestado` | 🟢 morta (3 asserção — o `try/catch` da trilha engole o throw e as travas pegam pela AUSÊNCIA do registro, que é o jeito certo) |
| A18 — `assinaturaPagaPendente` (implementação real) | 🟢 morta (10 explosão + 5 asserção) |

### Sondas de refatoração — 6/6 sobrevivem (aqui, morrer é a má notícia)

| Sonda | O que muda (mesma semântica) | Resultado |
|---|---|---|
| R20 | `encodeURIComponent` extraído para const | ✅ sobrevive |
| R21 | o espalhamento condicional da busca, ternário invertido | ✅ sobrevive |
| R22 | o estreitamento em dois `if`s | ✅ sobrevive |
| R23 | ordem das duas estampas de data trocada | ✅ sobrevive |
| R24 | a guarda do inverso vira early-return | ✅ sobrevive |
| R25 | a chave de origem por concatenação | ✅ sobrevive |

---

## 5. Achado de doc — a B424 ganhou uma SEGUNDA tag colidida neste sprint

Medido por ARQUIVO: `@spec:AC-4.2.3` segue publicada por DUAS SPECs (assinatura:
4 arquivos/21 usos · assistente: 3 arquivos/5 usos — os casos novos deste lote
acrescentaram 2). E o caso novo *"o texto que VOLTA…"* usa `@spec:AC-4.2.7`, que
o assistente também publica (`assistant-sentry-scrub` ×6, `assistant-porta-ordem`
×2) — **segunda colisão, mesma doença**. Nenhum número daqui usa tag (tudo por
execução); é dívida da B424 crescendo, para o dono da doc.

---

## 6. Saúde da suíte e veredito de arquitetura

| Faixa | Sinal medido | Leitura |
|---|---|---|
| 🟢 **Confortável** | Suíte inteira do `apps/web`: **2137 casos em 80 s** (r5: 94 s com 2127). Subset de assinatura: 504 em 43–88 s. | Muito abaixo dos 10 min; nada a paralelizar. |
| 🟢 **Confortável** | **Zero flaky em 32 rodadas** (23 de campanha + 2 baselines + 2 isolamento + 2 sonda + 3 inteiras), b1 = b2 exatos. | A suíte é medível; determinismo estabelecido antes de todo número. |
| 🟡 **Atenção** | `testTimeout` 30 s — **quinta rodada em aberto**; zero estouros de novo. | Continua decisão do dono; não bloqueia. |
| 🟡 **Atenção** | Os **6 arquivos** que exigem `DIRECT_URL` de owner para colar — idêntico às r4/r5. | Quem mede fora do CI segue escolhendo entre não medi-los e expor o owner. |
| 🟡 **Atenção** | `prontuario.signature_orphaned` segue **escrito e nunca lido** (zero consumidores fora da action e do teste — re-verificado nesta rodada). | O precedente da D51 (`coupons-orfaos.tsx`) continua valendo: órfão que ninguém lê é log, não declaração. Com o §3.1, a leitura dessa trilha ficou MAIS importante, não menos. |

⛔ Carga e p95 não são deste gate (`testar-sistema:carga`); nenhum número de
latência sai daqui.

---

## 7. Prova de restauração

```
$ git -C .claude/worktrees/g4-disc6 status --porcelain
(vazio)
$ git -C .claude/worktrees/g4-disc6 rev-parse --short HEAD
a4e8b1e
```

Driver restaura após CADA mutação e aborta se `--porcelain` não sai vazio.
Aconteceu de verdade nesta rodada (§2.3, erro 2): a queda de sessão deixou a
`M5` aplicada, a restauração foi feita e conferida ANTES de qualquer rodada
seguinte, e a medição da `M5` recomeçou do zero. A sonda `[S6]` foi removida
com a restauração — não está commitada em lugar nenhum; o texto integral está
no Anexo A, pronto para virar o teste permanente.

**O que este 🔴 não afirma**: nada aqui diz que o produto cobra errado ou perde
assinatura paga — os caminhos medidos estão certos. O 🔴 diz que UMA mutação
distinguível por cenário alcançável não tem teste que a distinga, e que a
justificativa registrada para aceitá-la não descreve o produto real.

---

## Anexo A — a sonda `[S6]`, integral (verde no pristino; implantar em `assinatura-trava-da-corrida.test.ts`)

```ts
/* ======= SONDA DESCARTAVEL r6 — NAO COMMITAR ======= */
describe("SONDA r6 — a razao estrutural do N7-c", () => {
  it("[S6] linha atestada NAO PAGA: a busca exata devolve nulo, nunca o episodio vizinho", async () => {
    const b = await bancada({
      aoBaixar: (n) => {
        if (n === 1) throw new Error("a rede caiu no download");
      },
      aoAssinar: (n) => {
        if (n === 2) throw new Error("a Certillion caiu antes de cobrar");
      },
    });

    /* ex.1 — T1 e PAGO (tx-1) e morre no download. */
    const r1 = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(r1.ok).toBe(false);
    const pagas = [...b.mundo.tentativas.values()].filter((t) => t.transactionId != null);
    expect(pagas.length, "ancora: T1 nao foi pago").toBe(1);
    expect(pagas[0]!.transactionId).toBe("tx-1");

    /* ex.2 — o texto vira T2; o provedor cai DEPOIS do render e ANTES da cobranca. */
    b.mundo.entry.contentHash = "hash-T2";
    b.mundo.entry.content = { queixaPrincipal: "texto T2" };
    const r2 = await b.acoes.signProntuario({ entryId: ENTRY });
    expect(r2.ok).toBe(false);
    const chaveDeT2 = b.mundo.entry.pdfKey;
    expect(chaveDeT2, "ancora: o pdfKey nao andou para T2").toContain("hash-T2");
    const linhaDeT2 = [...b.mundo.tentativas.values()].find((t) => t.transactionId == null);
    expect(linhaDeT2, "ancora: a linha de T2 nao abriu — o cenario nao montou").toBeDefined();
    const shaDeT2 = linhaDeT2!.sourceSha256;

    /* ex.3 — o texto vira T3; o orfao narra os bytes de T2 (que NINGUEM pagou). */
    b.mundo.entry.contentHash = "hash-T3";
    b.mundo.entry.content = { queixaPrincipal: "texto T3" };
    await b.acoes.signProntuario({ entryId: ENTRY });

    const orfas = b.mundo.audits.filter((a) => a.action === "prontuario.signature_orphaned");
    expect(orfas.length, "ancora: o registro de ex.3 nao aconteceu").toBeGreaterThanOrEqual(2);
    const ultima = orfas[orfas.length - 1]!.metadata;
    expect(ultima.pdfKey, "ancora: o registro nao e sobre os bytes de T2").toBe(chaveDeT2);
    expect(ultima.sourceSha256, "ancora: o SHA do registro nao e o de T2").toBe(shaDeT2);
    /* A PROPRIEDADE: sem linha PAGA para estes bytes, identificador NENHUM. */
    expect(ultima.signatureId, "a trilha nomeou a transacao de OUTRO episodio").toBeNull();
    expect(ultima.tentativaId).toBeNull();
  });
});
```

---

## Adendo — M9 remedida contra `a9f0e17` (30/08/2026)

A sonda `[S6]` do §3 foi implantada como trava permanente em
`assinatura-trava-da-corrida.test.ts` (commit `a9f0e17`, decisão de mandato:
caminho (a); o achado de produto do §3.1 virou bug com dono e segue aberto).

**Verificado antes de medir, não acreditado**: `git diff a4e8b1e..a9f0e17`
toca **zero arquivos de produção** (`apps/web/lib` e `packages`: 0) — o range
carrega o teste (+64), docs de outros gates e o progress da SPEC. Os números
das seções acima, medidos em `a4e8b1e`, seguem válidos. A trava implantada é a
`[S6]` na íntegra: mesmas âncoras (custo, pdfKey, SHA), mesma propriedade.

**Remedição com o MEU classificador diferencial** (mesmo driver, mesmas regras
— restauração conferida por `--porcelain` após cada rodada):

| Rodada | Resultado |
|---|---|
| `a9f0e17` pristino, arquivo (`trava-da-corrida`, jsdom + db) | **58 casos, 0 falhas** (14 s) |
| `a9f0e17` + `M9`, arquivo | 🟢 **1 vermelho, ASSERÇÃO** — *"a trilha nomeou a transação de OUTRO episódio"* |
| `a9f0e17` pristino, suíte INTEIRA | **2138 casos** (2137 + a trava nova), as mesmas 6 falhas de coleta do §2.4 (82 s) |
| `a9f0e17` + `M9`, suíte INTEIRA | 🟢 **MORTA NO CI — exatamente 1 vermelho, de asserção, a trava implantada** (82 s) |
| restaurado | `--porcelain` vazio, HEAD `a9f0e17` |

Nenhuma divergência com a medição do implantador: o 51/51 dele é o arquivo
jsdom sozinho; os meus 58 somam os 7 casos `.db` que o filtro alcança.

**Mortalidade final como o CI roda, em `a9f0e17`: 12/13 — 92,3%.** Vermelhos da
campanha de defeito: 19 de asserção, 0 de explosão. Sobrevivente único: `M13`
(`orderBy` invertido), classificado ⚪ **equivalente-hoje** no §4 — não é lacuna.
Âncoras 4/4 mortas, sondas de refatoração 6/6 vivas, isolamento e determinismo
do §2 inalterados.

⚠️ Nota de doc: a trava implantada usa `@spec:AC-4.2.3` — mais um uso da tag
colidida da B424 (§5). Coerente com o arquivo; a dívida de namespace segue com
o dono da doc.

### O que este 🟢 NÃO afirma

- **Não certifica a suíte contra toda mudança possível.** As mutações são
  textuais e do catálogo (13 defeitos + 4 âncoras + 6 sondas, todas as
  planejadas executadas, nenhum teto cortou a campanha). Verde aqui diz que a
  malha pega ESTAS; vermelho é que seria certeza.
- **Não afirma nada sobre carga, p95 ou conexões** — é o gate
  `testar-sistema:carga` quem os mede.
- **Não prova que o `migrate:deploy` do CI produz banco equivalente do zero**
  (§2.4), nem mede os 6 arquivos que exigem `DIRECT_URL` de owner fora do CI.
- **Não fecha o §3.1**: no canto da sonda, o produto pristino ainda narra
  `textoAtestado` de um texto que ninguém pagou — bug com dono, aberto.
- **Não resolve a B424** (duas tags colididas entre SPECs, e crescendo), nem os
  itens 🟡 herdados do §6 (`testTimeout` 30 s, trilha do órfão sem leitor).

## 🟢 VEREDITO FINAL: APROVA
