# Gate `verificar-seguranca:full` — Sprint 2 da **SPEC-ASSISTENTE-IA** (Medir o que já se gasta)

> ⚠️ **O nome deste arquivo é prefixado de propósito.** Os `docs/gates/2-*.md`
> pertencem ao sprint 2 da `SPEC-PRE-PENTEST`, e `2-verificar-seguranca*.md` é
> dela. Escrever ali teria destruído gate alheio. Terceiro caso da regra nesta
> SPEC, depois dos dois gates de `testar-sistema`.

- **Data**: 2026-08-20 (**três rodadas** no mesmo dia)
- **Skill**: `verificar-seguranca`, modo auditar, as 10 áreas na ordem de
  probabilidade real de exploração
- **Quem rodou**: `security-auditor` (o coder foi o `backend-developer`)
- **Árvore**: branch `feat/assistente-ia-s2-medir-custo`. Rodadas 1 e 2 sobre
  `9f541cb`; **3ª rodada sobre `108a869`** — parte do trabalho do sprint foi
  commitada entre a 2ª e a 3ª rodada, e o resto segue na árvore de trabalho
- **Banco**: Neon de **dev** (`ep-falling-mouse-ac8j4kxb`), medido no arranque de
  cada rodada. Produção (`ep-solitary-paper`) **não foi tocada** em nenhuma das
  três — o bloco `#Prod` do `packages/db/.env` permaneceu comentado do começo ao
  fim, conferido por leitura do host ativo antes de qualquer sonda.
- **Veredito final (3ª rodada)**: 🟢 **PASSA** — nenhum 🔴. Com **uma ressalva
  nova e pesada**: o achado **S10**, um defeito de **detecção** na lint da B373,
  que passou verde com o corpo do provedor vazando em três formas diferentes.
  Não há exposição hoje; há um guarda que não vê o que foi feito para ver.

> **`gates_razao` da SPEC**: *"database + migration + RLS + GRANT.
> `verificar-seguranca:full` porque toca fronteira de dado por tenant e grants de
> papel — o histórico deste repositório com tabela nova nascendo gravável
> exige."*

---

## 0. As três rodadas — o quadro

Relatório de gate é o instantâneo de quem o rodou, e não se reescreve como se as
rodadas anteriores não tivessem existido.

| | 1ª rodada | 2ª rodada | 3ª rodada |
|---|---|---|---|
| **Veredito** | 🟢 com ressalva | 🟢 | 🟢 com ressalva |
| **🔴** | 0 | 0 | 0 |
| **🟡** | 4 (S1–S4) | 2 abertos (S3, S4), 1 encaminhado (S2) | 3 abertos (S3, S4, **S10**) |
| **🔵** | 2 (S5, S6) | 5 (S5, S6 + S7, S8, S9) | 7 (os 5 + **S11**, **S12**) |
| **Baseline da árvore** | `fe26d9dc…88248f` / 32 | `072ee616…baf767` / 40 | `99fe457e…6198d9d` / 23 |

⚠️ **O porcelain caiu de 40 para 23 entre a 2ª e a 3ª rodada.** Não é resíduo
sumindo: parte do sprint foi **commitada** (`108a869`), e o que era `??` virou
histórico. O que importa para este gate é que os **dois indicadores no fim batem
com os do começo desta rodada, à parte deste próprio relatório** — que agora é
arquivo rastreado e por isso move a contagem. Medido e isolado na §11.

**O que mudou na árvore entre a 2ª e a 3ª rodada** (o que esta rodada tinha de
medir):

1. `20260820140000_ai_call_usage_thinking_tokens` — coluna `thinkingTokens` em
   `AiCallUsage` (fecha a B388).
2. `packages/core/src/adapters/provider-http-hint.ts` — novo, "prováveis causas"
   por status HTTP.
3. Default do modelo Gemini **removido** — o construtor lança sem `GEMINI_MODEL`.
4. Muros append-only de `AiCallUsage` e `terms_acceptance` + o guard de classe
   `packages/db/test/append-only-tem-muro.test.ts` (já auditados na 2ª rodada).

---

## 1. O que a 3ª rodada mediu DO ZERO, e o que reafirmou sem remedir

Ser explícito nisto importa mais que parecer completo, e o pedido do
coordenador cobrava a distinção com todas as letras.

**Medido do zero nesta rodada** — cada um com prova de execução abaixo:

- a lint `check-provider-error-body.mjs` contra cinco formas de vazamento (§2);
- o inventário de `throw` multilinha nos 20 adapters (§2.3);
- **quem realmente segura** a contenção da B373 hoje (§2.4);
- a correção proposta, escrita e **rodada** contra a árvore real (§2.5);
- privilégio **por coluna** em `AiCallUsage`, as 15 colunas (§3);
- `attacl` — grants de coluna — em **todo** o schema `public` (§3);
- RLS de `AiCallUsage` contra a coluna nova, nos dois sentidos (§3);
- PoC append-only reaplicada **sobre a coluna nova** (§3);
- `provider-http-hint.ts` sob 4004 chamadas + entradas adversariais (§4);
- a mensagem do construtor do Gemini e o destino dela (§5);
- as quatro suítes e os cinco guards (§9).

**Reafirmado SEM remedir** — digo porque não medir e dizer que mediu é o defeito
que este relatório existe para não cometer:

- **S3** — só o mesmo `grep` da 2ª rodada (o `ai-usage-report.mts` continua sem
  fusível de host; os únicos `process.exit` são de `DATABASE_URL` ausente). Não
  reexecutei o script nem reencenei o procedimento `#Prod`.
- **S5** e **S6** — código não tocado; o aviso do `check-grants-vs-code.mjs`
  continua saindo igual (§9), e é a única evidência nova, indireta.
- **S7** e **S8** — análise da 2ª rodada, não refeita. Nenhum `REVOKE` novo
  entrou, nenhum model do `schema.prisma` mudou de classe.
- **S9 item 1** — conferi apenas que `PISO_DE_TABELAS_APPEND_ONLY` continua `4` e
  continua `toBeGreaterThanOrEqual`. Não refiz a sabotagem do guard de classe (a
  2ª rodada fez, §7).
- Toda a §1.1 da 1ª rodada (raspador de log, ausência de campo de texto livre,
  injeção, XSS, dependências, autenticação do worker) — **não remedida**.

---

## 2. 🟡 **S10 — NOVO, e é o achado desta rodada.** A lint da B373 varre LINHA; o defeito mora em BLOCO

**Onde**: `scripts/check-provider-error-body.mjs:75-85` ·
`packages/core/src/adapters/gemini-llm.ts:337-339`.

O gate `testar-sistema:features` (3ª rodada) relatou isto e me passou a bola,
por ser de segurança. **Provei por execução, não por leitura**, e o achado
**procede** — com um alcance maior do que o relatado.

### 2.1 O mecanismo, em duas linhas

O script lê o arquivo, faz `split("\n")`, e roda `re.test(linha)` — **uma linha
de cada vez**. As duas regexes começam ancoradas em `throw new \w*Error\(` e
precisam alcançar o corpo interpolado **na mesma string**. Um `throw` quebrado
em linhas põe a âncora numa linha e o corpo na seguinte, e **nenhuma das duas
metades casa sozinha**.

### 2.2 A prova — cinco variantes, sabotagem real, restauração conferida por hash

Sabotei `gemini-llm.ts` no site do `!res.ok`, uma variante por vez, rodando a
lint de verdade a cada uma. Todas as cinco fazem **a mesma coisa**: põem o corpo
da resposta do Google na mensagem da exceção.

```
HASH ANTES:  28d56d4df839abe566c9bdb7105347cfceb7872af7cd0583b06dcd2c7c38d246

A · CONTROLE — throw de UMA LINHA com o corpo (a forma da B373)
   -> ✅ reprovou (exit 1)
      🔴 gemini-llm.ts:337 — corpo lido e lançado na mesma expressão

B · MESMO defeito, quebrado em linhas (formato do Prettier)
   -> 🔴 PASSOU LISO (exit 0) — a lint NÃO VIU

C · variável `detail` de uma linha (alternância da regex)
   -> ✅ reprovou (exit 1)
      🔴 gemini-llm.ts:338 — corpo interpolado na mensagem do erro

D · variável `detail`, throw multilinha
   -> 🔴 PASSOU LISO (exit 0) — a lint NÃO VIU

E · corpo POR DENTRO da dica (assinatura alargada)
   -> 🔴 PASSOU LISO (exit 0) — a lint NÃO VIU

HASH DEPOIS: 28d56d4df839abe566c9bdb7105347cfceb7872af7cd0583b06dcd2c7c38d246
```

**E o experimento que fecha a questão sobre a CAUSA.** A variante E, escrita numa
linha só, **reprova**:

```
E1 · dica alargada, MESMA linha -> ✅ reprovou
     🔴 gemini-llm.ts:337 — corpo lido e lançado na mesma expressão
```

Mesmo código, mesma AST, mesmo comportamento em runtime; **a única diferença é
onde caem as quebras de linha**, e o veredito da lint inverte. Não é aninhamento,
não é indireção: é formatação. E é formatação que um **formatador insere
sozinho** quando a linha passa da largura — ninguém precisa querer.

### 2.3 O alcance real

```
20 adapters varridos
throw new *Error( MULTILINHA (fora do alcance da lint): 16
throw new *Error( de uma linha (dentro do alcance):     56

ADAPTERS COM throw MULTILINHA — os pontos cegos:
  anthropic-assistant.ts     1   linha 59
  anthropic-llm.ts           1   linha 47
  bry-signature.ts           4   linhas 74,107,129,201   [lê corpo]
  gemini-assistant.ts        1   linha 87                [lê corpo]
  gemini-llm.ts              2   linhas 249,337          [faz fetch] [lê corpo]
  meta-whatsapp.ts           1   linha 68                [faz fetch] [lê corpo]
  placeholder.ts             1   linha 84
  stripe-payment.ts          4   linhas 183,196,290,459
  stub-assistant.ts          1   linha 67
```

16 em 9 adapters — **confere com o número do outro gate**, medido por sonda
independente.

☠️ **E o pior deles é o site que a lint existe para proteger.**
`gemini-llm.ts:337` — o `if (!res.ok)` do scribe, o coração clínico, o site
nomeado no docblock da própria lint — **já é multilinha nesta entrega**. Ou seja:
a lint hoje **não cobre o site que ela nomeia**. Basta acrescentar `${await
res.text()}` dentro do template que já está lá, sem mover uma vírgula de lugar, e
ela segue verde.

### 2.4 Por que isto é 🟡 e não 🔴 — quem segura a contenção hoje

**Não há vazamento hoje, e eu medi de onde vem a contenção.** Com a variante B
aplicada (a que a lint não vê), rodei o teste do adapter:

```
lint check-provider-error-body : 🔴 exit 0 — NÃO VIU
teste gemini-llm.test.ts       : ✅ REPROVOU (exit 1) — É ELE QUE SEGURA
   × GeminiLLMAdapter > o corpo do erro do provedor NÃO entra na mensagem
     @spec:AC-4.1 @spec:AC-4.2
   Tests  1 failed | 15 passed (16)
```

**A parede é o teste por adapter, não a lint.** E isso decide a severidade nos
dois sentidos:

- **Para baixo (por que não é 🔴)**: os adapters que hoje leem corpo de provedor
  e podem vazar estão cobertos por teste. Mapeei os 20:

  | adapter | lê corpo do provedor | tem teste da B373 |
  |---|---|---|
  | `gemini-llm` · `gemini-assistant` · `meta-whatsapp` · `deepseek-intent` · `qstash-queue` | sim | **sim** |
  | `bry-signature` | **sim** (10 leituras, 4 `fetch`) | **não tem teste algum** |
  | `anthropic-llm` · `anthropic-assistant` · `deepgram-asr` · `stripe-payment` · `s3-storage` | não (0 leituras, 0 `fetch` cru) | n/a |

  O único adapter que lê corpo sem teste é o `bry-signature` — e ele é a **B374**,
  🔴 **já aberta**, com caminho decidido pelo dono (remover o adapter). **Não é
  descoberta minha e não conto como achado novo.**

- **Para cima (por que não é 🔵)**: a lint declara no próprio corpo que existe
  *"para o adapter que ainda não foi escrito"* — exatamente o lugar onde **não
  existe teste por adapter**. O buraco cai em cima da única razão de ela existir.
  E o adapter novo nasce formatado pelo Prettier, isto é, **nasce multilinha**.

**Esta é a família da B375** (guard de fronteira clínica contornável por alias e
colchete) **e da B37** antes dela: guard que existe, roda verde, e não vê o que
foi feito para ver. A recorrência é a terceira — pela regra 5 do meu papel, isto
deixa de ser conserto pontual e vira **exigência de método**: varredura de texto
nesta base tem de operar sobre **bloco sintático**, nunca sobre linha física.

**O que viraria 🔴**: qualquer adapter que leia corpo de provedor entrar em
produção sem teste da B373 — aí a lint passa a ser a única parede, e ela não
está lá.

### 2.5 A correção, escrita e RODADA

Trocar a unidade de varredura: em vez de linha física, extrair cada
`throw new *Error(...)` como **bloco balanceado** (respeitando aspas, template
literals e escapes), achatar os espaços em branco e só então aplicar as regexes.
Escrevi e rodei contra a árvore real, fora dela (nada foi acrescentado ao repo):

```
variante                                       lint ATUAL      lint por BLOCO
--------------------------------------------------------------------------
A · uma linha, corpo direto (forma da B373)    ✅ reprova      ✅ reprova
B · MESMO código, quebrado em 3 linhas         🔴 passa liso   ✅ reprova
C · `detail`, uma linha                        ✅ reprova      ✅ reprova
D · `detail`, throw multilinha                 🔴 passa liso   ✅ reprova
E · por dentro da dica, multilinha             🔴 passa liso   ✅ reprova
Z · o código COMO ESTÁ hoje                    (não acusa)     (não acusa)
```

Fecha os três pontos cegos **e não produz falso positivo no código atual** — a
linha `Z` é o controle que prova isso.

O extrator, que é a peça toda:

```js
/** Extrai cada `throw new *Error(...)` como BLOCO, respeitando aspas/template/escape. */
function blocosDeThrow(src) {
  const out = [];
  const re = /throw new (\w*Error)\(/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const inicio = m.index;
    let i = re.lastIndex, depth = 1, modo = null, cru = 0;
    while (i < src.length && depth > 0) {
      const c = src[i];
      if (c === "\\") { i += 2; continue; }
      if (modo) {
        if (c === modo && !(modo === "`" && cru > 0)) modo = null;
        else if (modo === "`" && c === "$" && src[i + 1] === "{") { cru += 1; i += 2; continue; }
        else if (modo === "`" && cru > 0 && c === "}") cru -= 1;
        i += 1; continue;
      }
      if (c === "'" || c === '"' || c === "`") { modo = c; i += 1; continue; }
      if (c === "(") depth += 1; else if (c === ")") depth -= 1;
      i += 1;
    }
    out.push({
      linha: src.slice(0, inicio).split("\n").length,
      // UMA LINHA LÓGICA: é isto que a regex passa a ver
      texto: src.slice(inicio, i).replace(/\s+/g, " "),
    });
  }
  return out;
}
```

As regexes perdem a âncora `throw new \w*Error\(` (o bloco **já é** o throw):

```js
const PADROES = [
  { nome: "corpo interpolado na mensagem do erro",
    re: /`[^`]*\$\{[^}]*\b(detail|body|corpo|texto|raw|payload|await res\.(text|json)\(\))\b[^}]*\}/ },
  { nome: "corpo lido e lançado na mesma expressão",
    re: /await res\.(text|json)\(\)/ },
];
```

⚠️ **Três avisos para quem for aplicar, e eles não são opcionais:**

1. **A correção acende vermelho no `bry-signature.ts`.** Acrescentei um terceiro
   padrão, para o `cause` — a segunda porta, que o Sentry serializa — e a lint
   corrigida achou de imediato os quatro sites da **B374**:

   ```
   🔴 bry-signature.ts:74  — corpo do provedor pendurado no `cause`
   🔴 bry-signature.ts:107 — corpo do provedor pendurado no `cause`
   🔴 bry-signature.ts:129 — corpo do provedor pendurado no `cause`
   🔴 bry-signature.ts:201 — corpo do provedor pendurado no `cause`
   ```

   Isso é a lint funcionando, não quebrando. Mas significa que **ela não entra
   verde** enquanto o `bry` existir: ou o adapter sai antes (o caminho decidido
   pelo dono), ou ele entra em `EXCECOES` com a B374 escrita como motivo — que é
   exatamente para isso que o mapa `EXCECOES` existe.
2. **O padrão do `cause` é meu acréscimo e é o mais fraco dos três**: ele casa
   por NOME (`safeText`, `body`, `payload`…). Um auxiliar chamado `ler` escapa.
   Vale porque cobre a forma que a base realmente usa, não porque é completo.
3. **O furo nº 1 declarado no topo do script continua vivo, só que menor.**
   `const d = await lerCorpo(res); throw new X(\`${d}\`)` — nome de variável fora
   da alternância — segue passando. Varredura de texto cobre **grafia**, não
   comportamento, e essa frase precisa continuar no cabeçalho do arquivo depois
   da correção. Recomendo acrescentar aos furos declarados um **furo nº 5**: *"a
   unidade é o bloco do `throw`; corpo que atravessa por chamada de função em
   outra linha continua invisível."*

**Dono**: `backend-developer`, em PR próprio, mínimo, com reteste — as cinco
variantes acima viram teste da própria lint, que é o que faltava: **a lint da
B373 não tem teste dela mesma**, e é por isso que este furo sobreviveu a duas
rodadas deste gate.

---

## 3. ✅ A coluna nova — sob RLS e sob o muro, medido POR COLUNA

O pedido era não aceitar "herdou o muro" por leitura da migration. Medi o
catálogo, e não o comentário.

**Privilégio por coluna** (`has_column_privilege` do `zyma_app`, as 15 colunas):

```
  id                SELECT=true  INSERT=true  UPDATE=false REFERENCES=false
  tenantId          SELECT=true  INSERT=true  UPDATE=false REFERENCES=false
  kind / provider / model / refId .......... idem
  inputTokens / outputTokens ............... idem
  cacheWriteTokens / cacheReadTokens ....... idem
  costMicros / priceRuleId / period / createdAt  idem
  thinkingTokens    SELECT=true  INSERT=true  UPDATE=false REFERENCES=false  <<< A COLUNA NOVA

  colunas com UPDATE aberto: NENHUMA
```

**A porta que um `REVOKE` de tabela NÃO fecha** — e que era a pergunta de
verdade, porque no Postgres um `GRANT UPDATE (coluna)` sobrevive a um `REVOKE
UPDATE ON tabela`. Varri `pg_attribute.attacl` no schema `public` inteiro, não só
nesta tabela:

```
  NENHUM grant de coluna em NENHUMA tabela do schema public
  — o muro de tabela é soberano.
```

**RLS**:

```
  AiCallUsage       RLS=true  FORCE=true
  AiModelPrice      RLS=false FORCE=false
  terms_acceptance  RLS=false FORCE=false

  policy tenant_isolation cmd=ALL
     USING      ("tenantId" = current_setting('app.current_tenant', true))
     WITH CHECK ("tenantId" = current_setting('app.current_tenant', true))
```

`FORCE=true` merece registro: a RLS vale **também para o dono da tabela**, não só
para papéis comuns. A migration é aditiva e não tocou policy nenhuma — confirmado
pelo catálogo, não pelo comentário dela.

**PoC como `zyma_app`, cada instrução em transação PRÓPRIA** (a armadilha da 2ª
rodada — `INSERT` e `UPDATE` na mesma transação fazem o rollback parecer DELETE
bem-sucedido — não se repetiu):

```
═══ AiCallUsage, agora com a coluna nova ═══
  INSERT com thinkingTokens=111 (é a medição — TEM de passar):  PASSOU
     confirmado pelo owner: thinkingTokens=111 costMicros=987654
  SELECT da coluna nova (o painel precisa):                     PASSOU
  🟢 UPDATE SÓ da coluna NOVA (apagar o rastro do raciocínio):
        BARRADO [42501] permission denied for table AiCallUsage
  🟢 UPDATE do costMicros (o S1 original, reverificado):
        BARRADO [42501] permission denied for table AiCallUsage
  🟢 DELETE da linha:
        BARRADO [42501] permission denied for table AiCallUsage

═══ Fronteira de tenant sobre a coluna nova ═══
  tenant B enxerga a linha do tenant A?          não (0 linhas)
  tenant B insere carimbando o tenant A?
        BARRADO [42501] new row violates row-level security policy

═══ VERIFICAÇÃO INDEPENDENTE (owner, fora da RLS) ═══
  linha ÍNTEGRA: thinkingTokens=111 (semeado 111) costMicros=987654 (semeado 987654)
  resíduo removido: 1 linha; restam 0
```

O `UPDATE` isolado da coluna nova é o teste que importava: é o gesto de quem quer
**apagar o rastro do raciocínio sem mexer no custo** — o registro que a B388
existe para criar. Ele bate no muro de tabela.

**Nada a fazer.** A afirmação do cabeçalho da migration (*"GRANTS: nada a fazer,
e isto foi CONFERIDO, não presumido"*) **procede** — e agora está conferida por
uma segunda parte, por coluna e por `attacl`, que é onde ela poderia ter falhado.

---

## 4. ✅ `provider-http-hint.ts` — tentei fazer vazar; nem o número atravessa

A pergunta era se o status HTTP é mesmo a única coisa que vem de fora. **A
resposta é mais forte do que o esperado: nem ele aparece na saída.**

**Varredura exaustiva** — statuses `0..1000` × 4 provedores = 4004 chamadas:

```
saídas DISTINTAS produzidas: 7
```

Sete. Se o número do status fosse interpolado no texto, sairiam ~1001 strings
diferentes. Sete prova, por contagem, que a função é uma **escolha entre
constantes**, não uma composição: `status` é usado só como chave de lookup e em
comparação de faixa; `provider` só num `===`. **Nenhum dos dois argumentos chega
ao texto devolvido.** O número que o operador lê vem do template do próprio
`throw` (`Gemini HTTP ${res.status}.`), que é desenho declarado.

**Provedor adversarial** — a única string livre da assinatura:

```
  "\"><script>x</script>"              -> idêntico ao genérico (NADA do input atravessou)
  "gemini "                            -> idêntico ao genérico
  "__proto__" / "constructor" / "toString" -> idêntico ao genérico
  "Paciente Maria CPF 123.456.789-00"  -> idêntico ao genérico
```

**Por dentro da dica**, que era o outro vetor apontado: fazer o corpo atravessar
exige **alargar a assinatura** da função para recebê-lo. Isso não acontece por
acidente e não é reversão silenciosa da B373 — mas é exatamente o cenário que o
docblock do arquivo prevê por escrito (*"se alguém um dia interpolar `await
res.text()` numa delas… reabriu a B373 por dentro, passando pela lint"*). A
previsão está certa quanto ao efeito e **incompleta quanto à razão**: a lint
atual não pega nem o `throw` (§2), então "só olha o `throw`" descreve uma
cobertura que ela também não tem. Com a correção da §2.5 aplicada, a variante E
passa a ser pega no `throw` — a dica alargada deixa de ser rota livre.

**Verdadeiro e vale ficar escrito**: o texto do módulo é 100% nosso, e o destino
dele **não é o banco**. Confirmado por execução na §5.

### 🔵 S12 — o lookup herda `Object.prototype`, e status não-numérico derruba o caminho de erro

`GEMINI[status]` e `GENERICO[status]` são objetos literais. Chave que exista em
`Object.prototype` devolve algo truthy que não é uma `DicaDeStatus`:

```
  __proto__      -> LANÇOU: TypeError -- Cannot read properties of undefined (reading 'join')
  constructor    -> LANÇOU: TypeError -- idem
  toString       -> LANÇOU: TypeError -- idem
  404; DROP      -> "" (string vazia)
  NaN / -1 / 1e9 / Infinity -> "" (string vazia)
```

**Não vaza nada** — o TypeError é nosso e não carrega dado do provedor. E **não é
alcançável hoje**: o único chamador passa `res.status`, que a spec do `fetch`
garante numérico. Fica 🔵 por duas razões: a função é `export` e o docblock a
oferece como genérica *"para qualquer provedor HTTP"*, e um chamador futuro com
SDK (onde `error.status` às vezes vem string) a alcança; e o modo de falha é
ruim — o TypeError nasce **dentro do caminho de erro**, é engolido pelo `catch`
do `structure()` e vira `"Falha ao estruturar a transcrição."`, **apagando o
diagnóstico que a dica existia para dar**. Os números fora de tabela já se
comportam certo (string vazia), então o conserto é só de robustez.

**Correção** (uma linha, sem mudar comportamento): `Object.create(null)` nos dois
mapas, ou uma guarda `if (!Number.isInteger(status)) return "";` na entrada. A
segunda é a que também documenta o contrato.

---

## 5. ✅ A mensagem do construtor do Gemini — não vaza chave; e o texto NÃO chega ao banco

Medido por execução, construindo o adapter com uma chave falsa reconhecível e
sem `GEMINI_MODEL`:

```
  lançou: LLMError
  a chave aparece na mensagem?        não
  algum fragmento de 12+ chars dela?  não
```

**E o destino**, que é a pergunta de segurança de verdade — a mensagem tem 597
caracteres e cita URL de API. Passei-a pelo caminho real do worker:

```
  mensagem do construtor tem 597 chars
  o que seria GRAVADO em ProntuarioDraft.errorMessage:
    "O áudio foi transcrito, mas não foi possível organizar a nota.
     Tente novamente pela tela do rascunho."
  contém 'generativelanguage'? não
  contém 'GEMINI_MODEL'?       não
```

`draftFailureMessage` devolve **constante escolhida pela classe do erro**, e o
`ImportedRecord.extractionError` usa a constante `IMPORT_EXTRACTION_FAILURE` pelo
mesmo desenho. **A contenção da B373 vale para o texto novo sem precisar saber
dele** — que é a marca de uma fronteira bem colocada: ela não depende de quem
escreve a mensagem lembrar da regra.

### 🔵 S11 — o texto instrui a pôr a chave de API numa query string, contra o que o próprio adapter faz 90 linhas acima

A mensagem manda:

```
  GET https://generativelanguage.googleapis.com/v1beta/models?key=SUA_CHAVE
```

`SUA_CHAVE` é placeholder — nada vaza automaticamente, e por isso **não é 🟡**.
O problema é o que ela manda o humano fazer. Chave em query string vai para
histórico de shell, histórico de navegador (se colada lá, que é o gesto natural
diante de um `GET`), e para log de qualquer proxy no caminho. E o **mesmo
arquivo** diz o contrário, em `gemini-llm.ts:289`:

> *"Chave no header (não em query string) — não vaza em logs/URLs."*

O código sabe a regra; a mensagem de erro dele ensina a violá-la. Instrução
emitida pelo nosso próprio produto é procedimento operacional de fato — quem
depura às 2h faz o que a mensagem diz.

**Correção** — a API aceita o header, os dois textos passam a dizer o mesmo:

```
  curl -H "x-goog-api-key: $GEMINI_API_KEY" \
       https://generativelanguage.googleapis.com/v1beta/models
```

⚠️ **E há duas cópias para corrigir juntas**: `gemini-llm.ts:253` (a mensagem do
construtor) e `provider-http-hint.ts:62-66` (a constante
`LISTAR_MODELOS_GEMINI`). Consertar uma e deixar a outra é a forma de o defeito
voltar — vale extrair a instrução para uma constante única, que é o que a
duplicação está pedindo de qualquer jeito.

> **Fora do meu escopo, e registro só para não parecer omissão**: a promessa de
> *"falha no arranque"* no docblock do `gemini-llm.ts` é exagerada (na prática
> falha no primeiro job, antes de qualquer chamada paga, porque `buildScribeService`
> constrói ASR e LLM juntos). **Já é conhecida e está na fila** — não é achado
> meu e não conta aqui.

---

## 6. Estado dos achados das rodadas 1 e 2

### ✅ S1 — **FECHADO**, e reverificado uma terceira vez

Fechado por `20260820130200`. A 1ª rodada mediu `UPDATE PASSOU` e `DELETE
PASSOU` como `zyma_app`; a 2ª mediu os dois `BARRADO [42501]`; a 3ª remediu **com
a coluna nova no meio** e os dois seguem barrados, com `INSERT` e `SELECT` de pé
(§3). Um `REVOKE` largo demais aqui não quebraria barulhento — **pararia de medir
em silêncio**, que é a falha que a D110 existe para eliminar. Continua cirúrgico.

### 🟡 S2 — **encaminhado**. `grant-admin-write.sql` tem as duas tabelas; não
aplicável em dev (`zyma_admin` não existe lá). Pendente da janela de corte para
produção. **Reafirmado sem remedir.**

### 🟡 S3 — **aberto**. `ai-usage-report.mts` continua sem fusível de host: os
únicos `process.exit` são de `DATABASE_URL` ausente, e o cabeçalho segue
instruindo *"descomente o bloco `#Prod` do `.env`"* para conferir produção. O
sprint aumentou o número de vezes que alguém vai querer rodar isso. **Reafirmado
por grep, não remedido.** Correção continua sendo a mesma: recusar host de
produção salvo flag explícita.

### 🟡 S4 — **aberto, sem novidade nesta rodada**. Retenção e erasure de
`AiCallUsage`. ⚠️ **A coluna nova mexe no tamanho do problema, não na natureza**:
`thinkingTokens` é mais um metadado de tratamento retido indefinidamente ao lado
de `tenantId` + `refId` + `createdAt`. A decisão do dono de que a erasure roda
como painel (`apps/admin`) está registrada e não reabro. **O que continua não
existindo é a política por tabela** — `ProntuarioEntry` não pode ser apagado (20
anos, CFM 1.821/2007), `AiCallUsage` provavelmente pode ser anonimizada
(desligar `refId`), `terms_acceptance` é evidência que protege o próprio titular.
Isso precisa ser decidido **antes** de a rotina ser escrita, não durante.

### 🔵 S5, S6 — **reafirmados sem remedir.** O aviso do `check-grants-vs-code.mjs`
continua saindo com `AiCallUsage SELECT · AiModelPrice SELECT · AiModelPrice
INSERT` como folga deliberada (§9). S6: o relatório imprime `provider`/`model` sem
neutralizar controle de terminal — os dois seguem vindo de configuração, não da
resposta do provedor, inclusive depois de `GEMINI_MODEL` virar a única fonte do
modelo.

### 🔵 S7 — **reafirmado, e a §2 reforça o argumento dele.** O guard de classe casa
a PALAVRA `append-only`, não o conceito; `ProntuarioEntry` promete imutabilidade
com outras palavras e não é vista. A conclusão **não** é "falta um muro": os três
`update` legítimos (janela de 30 min + dois de metadado de assinatura ICP) fazem
de um `REVOKE UPDATE` uma quebra de produção. Decisão do dono já registrada:
`ProntuarioEntry` **não** perde `DELETE`. Fica a correção documental — dizer no
schema que a imutabilidade dela é **lógica**, e no guard distinguir *append-only*
(muro de banco) de *imutável por regra* (muro de código + trilha).

☠️ **A ligação com o S10, que é nova**: S7 e S10 são o **mesmo defeito de
método** em dois guards diferentes — um casa a palavra em vez do conceito, o
outro casa a linha em vez do bloco. Os dois rodam verdes. Os dois foram escritos
depois de um incidente real. Isso não é coincidência de implementação; é o
padrão de como guard nasce nesta base: fecha-se a forma exata do incidente
anterior, e a forma seguinte passa. **A recomendação que vale para os dois: todo
guard novo nasce com um teste que o SABOTA** — se ninguém provou que ele reprova,
ele é decoração verde.

### 🔵 S8 — **reafirmado sem remedir.** O `GRANT … ON ALL TABLES` de 21/07 tornou
graváveis as 33 tabelas do `0_init`; só uma (`terms_acceptance`) tem muro. Segue
valendo como achado de **método**, não como "faltam 32 muros" — mutação legítima
existe em boa parte delas. Passada dedicada, fora deste sprint.

### 🔵 S9 — **reafirmado, conferido de leve.** `PISO_DE_TABELAS_APPEND_ONLY`
continua `4` e continua `toBeGreaterThanOrEqual` — não sobe sozinho quando a 5ª
tabela entrar. O sprint não acrescentou tabela append-only, então o item não foi
exercitado. `reabrir-grants-do-app.mts` continua com lista própria.

---

## 7. As 10 áreas — quadro final das três rodadas

| # | Área | Resultado final |
|---|---|---|
| 1 | Autorização / IDOR | 🟢 RLS íntegra (`FORCE=true`) · **coluna nova coberta nos dois sentidos** · S1 fechado · worker autenticado |
| 2 | Secrets | 🟢 nenhum literal no diff · construtor não vaza chave · 🟡 S3 aberto · 🔵 **S11** (instrução manda chave para URL) |
| 3 | Validação / injeção | 🟢 limpo · dica não compõe texto com entrada · 🔵 S6 · 🔵 **S12** |
| 4 | Auth / sessão | 🟢 sem mudança nesta rodada |
| 5 | XSS | 🟢 sem superfície nova |
| 6 | Dependências | 🟢 nenhuma nova; a superfície nova é código próprio sem import externo |
| 7 | Rate limiting | 🟢 sem mudança (teto é D113, sprint 5) |
| 8 | Headers / CSP | 🟢 sem superfície nova |
| 9 | Upload / SSRF | 🟢 sem superfície nova |
| 10 | LGPD / exposição | 🟢 mensagem do provedor contida (medido) · 🟡 S4 aberto · 🟡 **S10** — a trava que protege esta área tem ponto cego |

**Estado de cada achado**: S1 **fechado** · S2 **encaminhado** · S3 **aberto** ·
S4 **aberto** · S5, S6, S7, S8, S9 **reafirmados** · **S10 novo (🟡)** · **S11
novo (🔵)** · **S12 novo (🔵)**.

---

## 8. Fila de correção recomendada

| | Achado | Onde | Custo | Quando |
|---|---|---|---|---|
| 1 | 🟡 **S10** | `scripts/check-provider-error-body.mjs` | patch pronto na §2.5 + `EXCECOES` do `bry` | **neste sprint ou no próximo** — cada adapter novo aumenta a dívida |
| 2 | 🔵 **S11** | `gemini-llm.ts:253` + `provider-http-hint.ts:62` | duas linhas, extrair constante | junto com o S10 (mesmo arquivo, mesmo PR de higiene) |
| 3 | 🔵 **S12** | `provider-http-hint.ts:157-158` | uma linha | oportunístico |
| 4 | 🟡 S3 | `packages/db/scripts/ai-usage-report.mts` | fusível de host | antes de alguém precisar do relatório de produção |
| 5 | 🟡 S4 | política de retenção por tabela | decisão, não código | **antes** do sprint que escrever a erasure |

⚠️ Nada disto é 🔴 e nada disto bloqueia o `done` do sprint 2. **Não apliquei
correção nenhuma** — não conserto e não commito nesta rodada, por pedido, e
auditor que conserta o próprio achado deixa de ser auditor.

---

## 9. Suítes e guards — em SÉRIE, nunca em paralelo (a B379 nasceu disso)

Rodados um de cada vez, com `RUN_DB_TESTS=1` onde se aplica. **Skip não é verde**
— e não houve skip.

```
@repo/contracts   24 arquivos · 519 testes · 519 passed          (baseline 519 ✓)
@repo/core        56 arquivos · 701 testes · 701 passed          (baseline 701 ✓)
@repo/db          18 arquivos · 142 testes · 142 passed · 0 skip (baseline 142 ✓)
apps/web          59 arquivos · 576 testes · 576 passed · 0 skip (baseline 570+6 ✓)

check-types  @repo/core  exit 0
check-types  @repo/db    exit 0

check-provider-error-body.mjs   20 adapter(s) ✓ exit 0   ⚠️ ver S10 — verde não é cobertura
check-app-write-grants.mts      17 muros ✓, exit 0
check-grants-vs-code.mjs        26 alvos ✓ (3 avisos, não reprova) — a folga do S2/S5
check-clinical-access.mjs       ✓ nenhuma leitura fora do helper
append-only-tem-muro.test.ts    2 testes ✓ (piso 4, achou 4)
gemini-llm.test.ts (sabotado)   REPROVOU como devia, e voltou ✓ (§2.4)
```

⚠️ O `check-provider-error-body` sai verde **e essa é a linha mais importante
deste bloco**: verde dele, hoje, não é evidência de ausência do padrão da B373 —
é evidência de ausência do padrão da B373 **escrito numa linha só**. Quem ler
esta tabela sem ler a §2 tira a conclusão errada, que é precisamente o dano de um
guard cego.

---

## 10. Ressalva do 🟢

O 🟢 diz: **nenhum achado é explorável hoje por caminho de código; a coluna nova
está sob RLS e sob o muro append-only, medido por coluna e por `attacl`; o texto
novo do `provider-http-hint` não carrega nada do provedor, medido por exaustão; e
a mensagem do construtor não vaza chave nem chega ao banco.**

Ele **não** diz que não há o que decidir:

- **S10** é um guard que não vê o que foi feito para ver, no site que ele nomeia.
  A contenção de hoje é o teste por adapter — e a lint existe justamente para o
  adapter que ainda não tem teste. É a terceira ocorrência da família (B37,
  B375, agora esta), e recorrência vira sistema.
- **S3** é risco operacional que este sprint aumentou.
- **S4** exige política de retenção **por tabela** antes de a erasure existir.
- **S2** é pré-condição da janela de corte.
- **S7/S8/S9** são dívida declarada, fora deste sprint.

---

## 11. Estado da árvore e do banco ao fim

| | Baseline da 3ª rodada | Fim (sem este relatório) | Fim (com este relatório) |
|---|---|---|---|
| `git diff \| git hash-object --stdin` | `99fe457e55f7d64f80a5757850cd36aec6198d9d` | `99fe457e55f7d64f80a5757850cd36aec6198d9d` | `9a247c4c…01ba37` |
| `git status --porcelain \| wc -l` | `23` | `23` | `24` |

⚠️ **Os dois indicadores MEXEM nesta rodada, e a razão é só uma — este arquivo.**
Nas rodadas 1 e 2 o relatório era `??` (não rastreado) e já entrava na contagem
do baseline, então sobrescrevê-lo não mudava nada. Ele foi **commitado desde
então** (`108a869`, *"docs(assistente-ia): concilia o fechamento do sprint 2"*),
e agora é arquivo **rastreado e limpo** no baseline: reescrevê-lo o torna ` M` e
move necessariamente os dois números. Isso é a entrega do gate, não resíduo.

**A prova de que é só isso**, medida excluindo este único caminho:

```
git status --porcelain | grep -v assistente-ia-2-verificar-seguranca-full.md | wc -l
  -> 23                                   (idêntico ao baseline)

git diff -- . ':(exclude)docs/gates/assistente-ia-2-verificar-seguranca-full.md' \
  | git hash-object --stdin
  -> 99fe457e55f7d64f80a5757850cd36aec6198d9d   (idêntico ao baseline, byte a byte)
```

Fora do relatório, **nada mudou**. `gemini-llm.ts` foi sabotado **sete vezes** ao longo da §2 e
restaurado a partir de um buffer em memória a cada vez; conferido por SHA-256
byte a byte no fim de cada bloco de PoC:

```
HASH ANTES:  28d56d4df839abe566c9bdb7105347cfceb7872af7cd0583b06dcd2c7c38d246
HASH DEPOIS: 28d56d4df839abe566c9bdb7105347cfceb7872af7cd0583b06dcd2c7c38d246
```

A sonda temporária
(`packages/db/scripts/ZZSEC3-sonda.mts`) foi apagada; `find` por `ZZSEC*` fora de
`node_modules` **não retorna nada**. Todo o resto do ferramental desta rodada
(extrator de blocos, lint corrigida, comparativo, sondas do `hint` e do
construtor) foi escrito e rodado **fora do repositório**, no scratchpad da
sessão — nenhum arquivo novo entrou na árvore, nem rastreado nem `??`.

**Banco de dev**: nenhum DDL, nenhum GRANT/REVOKE, nenhuma migration aplicada por
mim. A PoC semeou **uma** linha sintética de consumo (`ZZSEC3-*`, tenants
fictícios `ZZSEC3-tenant-A/B`), removida pelo owner ao fim —
`restam 0`. Nenhum dado real de clínica foi lido, escrito ou alterado. A suíte
completa do `@repo/db` rodada **depois** de tudo devolve 142/142, 0 skipped.

**Produção**: intocada nas três rodadas. Host ativo conferido no arranque da
sonda (`ep-falling-mouse-ac8j4kxb`, `zyma_app` / `neondb_owner`), com abortagem
programada caso não fosse dev.

**Não subi dev server e não rodei `db:generate`** em nenhum momento.

---

## 12. Observação de processo (não é achado de segurança)

Reafirmo o registro das duas rodadas anteriores, **ainda válido**:
`python .claude/sessao.py --status` continua reportando como `in_progress` o
**sprint 12 · SPEC-ADMIN-OPERACAO**, com os gates `testar-sistema:features ·
verificar-seguranca:piso · conserta-design-ruim · acessibilidade` — não o sprint
2 da `SPEC-ASSISTENTE-IA`, cujo gate é este arquivo. Não afeta nenhuma medição,
mas o `evaluator` cobra os gates do sprint que o script declara aberto: do jeito
que está, ele cobrará um `verificar-seguranca:piso` do sprint 12 em vez deste
`:full`. **Terceira vez que registro.** Vale acertar o marcador antes de fechar o
sprint.

**Atribuição**: o achado **S10** nasceu de um relato do gate
`testar-sistema:features` (3ª rodada), que o identificou e o encaminhou por ser
de segurança. A medição, o alcance, a classificação e a correção acima são meus;
**a observação original é de lá**, e atribuição errada num relatório de gate vira
história errada. O achado **F10** (resíduos não rastreados, e os dois indicadores
de árvore) é do gate `testar-sistema:falhas`, e uso a lição dele desde a 1ª
rodada.
