# Gate `testar-sistema:falhas` — sprint 3 da `SPEC-ICP-CERTILLION`

> Rodado em 26/08/2026 · branch `dev` · trabalho **não commitado**, na árvore de
> trabalho sobre o HEAD `45a538a` · modo **full**.
>
> Este gate entrou no sprint por um motivo escrito na própria SPEC
> (`gates_razao`): *"Rota PÚBLICA e anônima sobre tabela com RLS, expondo
> metadado de documento médico. É o maior risco de vazamento desta SPEC."*
>
> A pergunta deste gate não é "funciona?" — é **"como quebra, e quem paga?"**.
> Aqui quem paga é o **farmacêutico no balcão**: ele não tem conta, não vai criar
> uma, e o que ele tem na mão é um papel que, pela **D56**, não pode ser
> reemitido e, pela **invariante 6**, não pode ser reescrito depois de assinado.
> Todo defeito nesta superfície é **permanente por construção**.

## ⚠️ Antes do resumo: a árvore estava COMPARTILHADA durante este gate

O `AGENTS.md` obriga (B212/B213) a registrar o `git status` do início e do fim e
a nomear o commit — porque árvore compartilhada **troca o objeto da medição no
meio da medição**. Aqui isso não foi hipótese: **aconteceu.**

Enquanto eu media, outro gate rodava uma **campanha de mutação** sobre os
**mesmos 8 arquivos** (`scratchpad/mutar.py` + `alvos.txt`). Evidência medida,
não impressão:

| instante | arquivo | estado |
|---|---|---|
| 16:22 | `packages/contracts/src/signature.ts` | pristino (snapshot do outro gate) |
| 16:31 | idem | **MUTADO** — a linha `if (input.signatureStatus !== "ASSINADO") return "sem-assinatura";` tinha sido apagada |
| 16:34 | `apps/web/lib/actions/documents.ts` | **MUTADO** |
| 16:38 | `packages/db/src/tenant.ts` | **MUTADO** |

**O que eu fiz em vez de ignorar**: removi minhas sondas da árvore compartilhada
e **refiz todas as medições com bracket de integridade** — cada resultado abaixo
carrega o `sha1` do arquivo que ele mede, lido **antes e depois** da medição,
conferido contra o `manifest-inicio.txt` (snapshot pristino, que eu validei por
SHA-1 nos 8 alvos). A sonda de banco foi reescrita para **não usar
`withVerificationProtocol` do repo**: ela monta o contexto inline e mede a
**policy lida do `pg_policy`**, de modo que o resultado não depende de um arquivo
que podia estar mutado naquele segundo.

⛔ **Nenhum resultado deste relatório foi medido contra arquivo mutado.** Todos
os brackets fecharam `PRISTINO`. Mas isto é sorte administrada, não processo — e
entra como achado de processo (**F9**).

**`git status` no início e no fim: idêntico**, exceto arquivos de sonda (os meus,
já removidos; `apps/web/test/zz-gate3-bancada.test.ts` e
`packages/db/scripts/tmp-seg-*.mts` são do outro gate). **Veredito vale contra o
HEAD `45a538a` + a árvore de trabalho com os hashes do `manifest-inicio.txt`.**

🙋 **Dev server**: NÃO subi nenhum. A porta 3000 já estava servindo, iniciada por
outra sessão (`preview_list` → `serverId 6b6a40d6…`, `sessionId local_5b2a3f3d…`,
de pé desde 19:24 UTC). Fiz só **GET**, e não parei nem reiniciei nada.

## Resumo

| # | cenário | veredito |
|---|---|---|
| **F1** | **corpo longo escreve POR CIMA do QR e do rodapé ICP** | 🔴 **a 38 linhas o QR morre; a 45 o conteúdo clínico sai da página** |
| **F2** | **banco cai no meio: o baseline não tem estado de ERRO** | 🟡 **`error.tsx` não existe para `(public)`; a D67 afirma que existe** |
| **F3** | **a entropia é a única defesa — e não tem trava** | 🟡 **a suíte não distingue 128 bits de 40** |
| F4 | protocolo em minúsculo | 🔵 404 nas duas camadas; o comentário promete "ditável por telefone" |
| F5 | byte `NUL` no protocolo | 🔵 o helper lança; a rota **não** é alcançável com ele |
| F6 | rota gasta transação antes de validar a forma | 🔵 sem amplificação medida |
| F7 | escrita sob o contexto anônimo | 🔵 0 linhas, **sem erro** — falha em silêncio |
| F8 | payload RSC carrega 3 rotas internas | 🔵 **pré-existente**, `/p/[token]` tem as mesmas |
| **F9** | dois gates escrevendo na MESMA árvore | 🟡 **regra do `AGENTS.md` violada ao vivo** |
| — | entropia real do gerador | 🟢 **128,0 bits, `randomBytes`** — a afirmação confere |
| — | a policy destranca UMA linha | 🟢 medido no `pg_policy`, não no arquivo |
| — | `set_config(…, true)` sob o pooler | 🟢 24 concorrentes, 0 cruzados |
| — | injeção, wildcard, homóglifo, traversal, 8 KB | 🟢 0 linhas, sem erro |
| — | 404 genérico e idêntico para todo malformado | 🟢 medido servindo |
| — | payload sem `title`/`pdfKey`/`patientId` | 🟢 medido no RSC |

---

## 🔴 F1 — o corpo do documento escreve por cima do QR, e o papel vira um beco

**Este é o achado do gate.** O sprint inteiro existe para produzir **um artefato**
— uma receita que o farmacêutico consegue conferir. Existem exatamente **duas**
maneiras de chegar da folha até a página de verificação: **escanear o QR** ou
**digitar a URL/protocolo impressos**. Medindo o PDF emitido, as duas morrem
**juntas**, no mesmo documento, sem nada acender.

### O que foi medido (content stream do PDF, não a conta do fonte)

O retângulo do QR foi **lido dos operadores do arquivo gerado** (`1 0 0 1 475.28
28 cm` + `64 0 0 64 0 0 cm`), nunca recalculado a partir do código — a regra
permanente do `AGENTS.md` sobre *"trava de geometria lida do fonte aprova a
geometria errada"* vale para o gate também.

```
QR MEDIDO: x 475.28..539.28   y 28..92
rodapé ICP medido: y=84 (texto legal) · y=72.5 (URL) · y=61 (protocolo)
```

O corpo é escrito por `write()` em `apps/web/lib/pdf.ts`, que **decrementa `y` sem
piso e sem paginar**. Varredura, com bracket `PRISTINO` nas duas pontas:

| linhas de corpo | bytes | linhas dentro do RETÂNGULO do QR | linhas do rodapé ICP encobertas | corpo fora da página |
|---|---|---|---|---|
| 37 | 3.116 | 0 | 0/3 | 0 |
| **38** | 3.154 | **1** | **1/3** | 0 |
| **40** | 3.181 | **3** | **3/3** | 0 |
| 44 | 3.290 | 5 | 3/3 | 0 |
| **45** | 3.316 | 5 | 3/3 | **1** |
| 50 | 3.439 | 5 | 3/3 | **6** |

E a sobreposição é **horizontal também**, não só de faixa. Largura real das três
linhas colidentes, medida com a métrica da própria `StandardFonts.Helvetica`:

```
LINHA y=91.9  x=56..534.2 (478.2pt) | cruza o QR? SIM | 59.0pt dos 64pt do QR
LINHA y=76.9  x=56..534.2 (478.2pt) | cruza o QR? SIM | 59.0pt dos 64pt do QR
LINHA y=61.9  x=56..534.2 (478.2pt) | cruza o QR? SIM | 59.0pt dos 64pt do QR
```

**Três riscos de texto de 11pt atravessando 59 dos 64 pontos do QR, em três
alturas diferentes dentro dele** — contra um QR gerado com
`errorCorrectionLevel: "L"`, que é o **menor** nível de correção (≈7%), escolhido
de propósito para caber no orçamento. É a combinação exata que destrói a leitura.

### Por que ninguém viu

☠️ **O pior caso que o implementador mediu já está quebrado.** As
`medicoes_da_implementacao` da SPEC dizem: *"MEDIDO: receita simples 2,3 KB ·
**pior caso com 40 itens 3,8 KB**. Teto de 85 KB (D57) com 22× de folga."* — o
PDF de 40 itens **foi gerado e foi olhado**, e o que se olhou foi o **peso**.
A 40 linhas as três linhas do rodapé ICP estão **todas** encobertas.

As três travas que existem passam verdes por cima disto, e cada uma por um
motivo diferente:

1. **AC-3.2.2 (tamanho)**: mede bytes. Texto sobreposto **não pesa** — 3.181 B
   contra um teto de 85 KB. O critério tem 22× de folga e é justamente essa folga
   que fez o número parecer tranquilizador.
2. **AC-3.2.1 ("os 3 tipos saem com rodapé, protocolo e QR")**: os elementos
   **estão** no arquivo. O título promete presença e é presença que o corpo prova
   — é a armadilha **(a)** já registrada no `AGENTS.md` (*"TÍTULO DE TESTE que
   promete o que o corpo não prova"*), aplicada a geometria em vez de texto.
3. **`verificacao-pdf-imutavel`**: guarda que ninguém escreve no PDF **depois** de
   assinado. Aqui a destruição acontece **antes**, na emissão — dentro da janela
   que a invariante 6 considera legítima.

⚠️ **O comentário no código descreve o defeito e para um passo antes dele.**
`apps/web/lib/pdf.ts`, no piso da assinatura:

> *"corpo muito longo passa por cima da assinatura — comportamento que já existia
> contra o rodapé antigo, **só que a zona protegida cresceu**."*

A zona cresceu **para incluir o QR**, e o comentário afirma o efeito sobre a
**assinatura** sem medir o efeito sobre o **QR**. É a família *"comentário que
afirma uma medição"* — só que aqui ele nem afirma: ele nomeia o risco e não o
mede. `Math.max(Math.min(y, 160), 132)` protege a **linha da assinatura**; nada
protege o rodapé ICP nem o QR, porque o piso está no `sigY`, não no `y` do corpo.

### Por que é 🔴 e não 🟡

- **É permanente.** D56: sem backfill. Invariante 6: PDF assinado é imutável.
  Um QR encoberto fica encoberto para sempre naquele documento.
- **É silencioso nas duas pontas.** A suíte fica verde; e o médico que emite não
  vê nada — o PDF abre, tem QR, tem rodapé, tem protocolo. Quem descobre é o
  farmacêutico, com o paciente na frente.
- **O gatilho é comum.** **38 linhas de corpo** não é caso exótico: é uma receita
  com posologia detalhada, um atestado com justificativa longa, ou um pedido de
  exame com muitos itens. A SPEC previu o cenário — *"E se o documento tiver
  muitas páginas: o teto vale por arquivo; medir o pior caso e registrar"* — e a
  resposta registrada mediu **peso**, que é a única grandeza que este defeito não
  move.
- **A partir de 45 linhas some conteúdo CLÍNICO.** O corpo passa de `y=0` e as
  linhas simplesmente não aparecem: a 50 linhas são **6 linhas invisíveis**; a 120
  itens medi **97 de 151 linhas fora da página**. Um item de receita que não é
  impresso é um remédio que não é dispensado.

⚠️ **A parte de "sai da página" NÃO é regressão deste sprint** — `renderDocumentPdf`
nunca paginou. O que o sprint 3 acrescenta é (a) fazer o texto perdido cair **em
cima do QR e do rodapé de conformidade**, e (b) tornar a perda **permanente**,
porque agora o artefato é assinado e verificável.

### Como reproduzir (exato)

```bash
cd apps/web
# um corpo de 38 linhas basta; 40 encobre as TRÊS linhas do rodapé
node --input-type=module -e '
  const { renderDocumentPdf } = await import("./lib/pdf.ts");
'  # ou, mais simples, via vitest com o alias @/ já configurado:
```

Em um teste sob `apps/web/test/` (o alias `@/` é necessário):

```ts
const body = Array.from({length: 40}, (_, i) => `${i+1}. Dipirona sodica 500mg comprimido revestido - tomar 1 comprimido de 6 em 6 horas`).join("\n");
const bytes = await renderDocumentPdf({ kind:"RECEITA", clinicName:"C", doctorName:"D",
  doctorCrm:"1", doctorCrmUf:"SP", patientName:"Maria Aparecida da Silva", body,
  issuedAt:new Date("2026-08-26T14:00:00Z"), verificationProtocol: generateVerificationProtocol() });
```

Depois inflar os `stream`/`endstream` com `zlib.inflateSync`, casar
`/1 0 0 1 (x) (y) Tm/` e conferir quantas baselines caem em `28 <= y <= 92`.
São **3**, com largura de 478,2pt saindo de `x=56`.

**Não consertei** — é reporte. **Dono**: `fullstack-developer`.
⛔ **A correção NÃO é elevar o teto nem encolher o QR**: o teto é da credencial
(D57) e o QR já está no mínimo. A decisão é de produto — paginar, truncar com
aviso, ou recusar a emissão acima de N linhas — e por isso não é minha.

---

## 🟡 F2 — o banco cai no meio e o farmacêutico cai no beco que o time já tinha evitado

**Medido, em duas metades.**

**Metade 1 (execução):** o erro **propaga**. Sonda `P6`, contra o Postgres real:
um callback que lança dentro de `withVerificationProtocol` derruba a transação e
o erro **sobe** — não é engolido, não vira `null`, não vira 404.

```
### erro subiu: banco caiu no meio
### erro engolido? nao
```

Isso é o comportamento **certo** do helper. A consequência é que a página lança.

**Metade 2 (inventário de arquivos):** quem atende uma página que lança é o
`error.tsx` mais próximo. Inventário completo do `apps/web/app`:

```
apps/web/app/(app)/error.tsx
apps/web/app/(app)/suporte/error.tsx
apps/web/app/(public)/verificar/not-found.tsx
apps/web/app/not-found.tsx
```

**Não existe `error.tsx` cobrindo `(public)`, nem na raiz, nem `global-error.tsx`.**
Os dois `error.tsx` que existem estão dentro de `(app)` — a área **logada**.

☠️ **E a D67 afirma o contrário, por escrito**:

> *"Os outros três estados do baseline continuam: **vazio/erro** em
> `(public)/verificar/not-found.tsx` e sucesso na própria página."*

`not-found.tsx` **não é um error boundary**. Ele renderiza para `notFound()` e só
para isso; exceção lançada não passa por ele. Então dos quatro estados que o
baseline `detalhe` da feature 3.3 exige, **carregando** foi removido com razão
medida (D67, e a medição é boa), **vazio** e **sucesso** existem, e **erro está
declarado como coberto sem estar**.

⚠️ **Por que isto importa mais aqui do que em qualquer outra tela do produto**, e
é o próprio time que já escreveu o argumento — no docblock do `not-found.tsx`:

> *"**Quem lê não tem conta.** O 404 da raiz oferece 'Ir para o início' e atalhos
> do dashboard — botões que, para o farmacêutico, terminam em /login. Um beco
> depois do outro."*

Escreveram um 404 dedicado exatamente por isso, e deixaram o caminho de **erro**
cair no default do framework — onde o raciocínio vale **mais**, não menos: banco
fora é justamente a hora em que alguém está no balcão com o remédio na mão.

**O que NÃO foi medido, e declaro como tal**: não forcei uma queda de banco
contra a rota servindo. Não forcei porque a árvore está compartilhada e derrubar
a conexão atingiria o outro gate — e porque, medindo pelo lado de fora, **nenhuma
entrada alcançável dispara o caminho de erro** (ver F5: o único input que faz o
Postgres lançar é o byte `NUL`, e o Next o normaliza antes de chegar à página).
Este achado está provado **estruturalmente** — erro propaga (executado) + nenhum
boundary no caminho (inventário) — e **não** por uma queda encenada. Quem quiser
fechá-lo por execução, o caminho é apontar a env do banco para uma porta morta e
pedir a rota.

**Dono**: `fullstack-developer`. A D67 precisa de correção de texto junto, senão
a próxima sessão lê "vazio/erro" e acredita.

---

## 🟡 F3 — a única defesa da rota é a entropia, e ela não tem trava

Primeiro, **a boa notícia, e ela é medida, não aceita**. O prompt mandou não
acreditar no número. Medi o gerador de verdade, 200.000 amostras, com bracket
`PRISTINO` em `lib/pdf-medical.ts`:

```
N=200000  unicos=200000
simbolos por posicao: 32,32,32,32,32,32,32,32,32,32,32,32,32,32,32,32,32,32,32,32,32,32,32,32,32,8
ENTROPIA REAL = 128.0 bits   (SPEC exige >= 128)
fonte: randomBytes (CSPRNG)
```

Ponto a ponto contra o que a SPEC afirma:

- **`randomBytes` mesmo?** Sim — `node:crypto`, e nenhum `Math.random` no caminho.
- **O alfabeto tem o tamanho que a conta assume?** Sim: `"0123456789ABCDEFGHJKMNPQRSTVWXYZ"`,
  **32 caracteres, 32 únicos**, sem `I`/`L`/`O`/`U`. A conta de 5 bits/caractere é honesta.
- **É imprevisível?** As 25 primeiras posições usam os 32 símbolos com
  `pmax ≈ 0.0318` (uniforme). A **26ª usa só 8** (`048CGMRW`) — e isso **não é
  perda**: 128 = 25×5 + 3, então o último caractere carrega os 3 bits que sobram.
  **128,0 bits exatos.** A afirmação da SPEC **confere**.

**Agora o problema.** A SPEC declara, no caso alternativo da 3.3, que a defesa
contra enumeração **é** a entropia — *"se não [houver Upstash], registrar a
decisão de depender da entropia, com o número de bits declarado"* — e o
`AGENTS.md` confirma que rate limit em memória não vale em serverless. **Não há
segunda linha.** Um único número carrega a rota inteira.

E **nenhum dos cinco casos do `AC-3.1.4` mede esse número.** Provei por mutação:
troquei o gerador por um de **40 bits** (8 caracteres aleatórios + 18 de
enchimento fixo, mesmo comprimento, mesmo alfabeto) e rodei os cinco predicados:

```
gerador de 40 bits vs os 5 casos do AC-3.1.4:
  distintos=true  mesmoTamanho=true  semSucessor=true  aridade0=true  alfabeto=true
=> os 5 casos PASSAM (a suite NAO discrimina 40 de 128 bits)
```

Os cinco casos estão **bem escritos para o que dizem medir** — unicidade,
comprimento fixo, ausência de sucessor, aridade zero, alfabeto. O furo é que
esses cinco predicados juntos **não implicam** "≥128 bits": qualquer gerador com
espaço suficiente para não colidir em 1.000 amostras passa. `randomUUID()` sem
hífens (122 bits) passaria. `nanoid()` no default (~126 bits) passaria.
`randomBytes(8)` (64 bits) passaria. Uma "simplificação" bem-intencionada
derruba a defesa da rota e **a suíte inteira fica verde**.

⚠️ É a mesma família do achado do sprint 1 registrado no `AGENTS.md`: a pergunta
que separa é **"se eu APAGAR esta decisão, algum caso reprova?"**. Apagar
`BYTES_DE_ENTROPIA = 16` e pôr `5`: **nenhum reprova**.

**A trava que falta é barata e mora onde a decisão mora** (`pdf-medical.ts`):
assertar `BYTES_DE_ENTROPIA * 8 >= 128` **e** que o comprimento de saída comporta
esses bits — as duas juntas, porque só a primeira passaria por um gerador que
descarta entropia na codificação. **Não escrevi a trava** — é reporte.
**Dono**: `fullstack-developer`.

---

## 🔵 F4 — o protocolo promete ser ditável por telefone e é case-sensitive

O comentário do alfabeto em `pdf-medical.ts` declara a razão da escolha:

> *"Escolhido para o protocolo ser **DITÁVEL por telefone e digitável à mão**
> quando a câmera do farmacêutico não colaborar — sem que '0/O' e '1/I/L' virem
> chamado de suporte."*

Metade foi entregue: o alfabeto realmente não tem `I`, `L`, `O`, `U`, então o
código **impresso** não gera ambiguidade. A outra metade não: a busca é **exata**
e não há normalização em lugar nenhum do caminho. Medido nas **duas** camadas:

```
banco: minusculo do valido -> 0 linha(s)
HTTP:  /verificar/gate3mock1111222233334444h -> 404
       /verificar/GATE3MOCK1111222233334444H -> 200
```

Quem digitar em minúsculo — o comportamento padrão de teclado de celular —
recebe o 404 genérico, que por desenho (correto) diz a **mesma** coisa que
"protocolo não existe". O farmacêutico não tem como saber que a diferença era a
caixa. Crockford base32, que é o alfabeto escolhido, é **canonicamente
case-insensitive** justamente por isso.

⚠️ Custo de corrigir: um `.toUpperCase()` na leitura do segmento. ⛔ **Não** é
para gravar diferente — o protocolo gravado já é maiúsculo; é a **entrada** que
precisa ser normalizada, e normalizar não gasta entropia nenhuma (o alfabeto não
tem par maiúsculo/minúsculo distinto). É 🔵 e não 🟡 porque o QR — o caminho
principal — não passa por digitação.

---

## 🔵 F5 — o byte `NUL` derruba o helper, mas a rota não é alcançável com ele

Contra o Postgres, `withVerificationProtocol` com um ` ` no protocolo
**lança**, em vez de devolver vazio:

```
byte NUL -> LANCOU PrismaClientKnownRequestError
   Raw query failed. Code: `22021`.
   Message: ERROR: invalid byte sequence for encoding "UTF8": 0x00
```

Eu esperava que isso virasse **500 numa rota anônima**, o que seria 🟡. **Não
vira** — e essa é exatamente a razão de medir em vez de deduzir. Servindo:

```
/verificar/AAAA%00BBBB1111222233334D  -> 404
/verificar/<protocolo valido>%00      -> 404
```

E o corpo dos dois é o `not-found.tsx` **da rota** ("Documento não encontrado" ·
"código de verificação"), idêntico ao de um protocolo inventado — o Next
normaliza o `%00` antes de o segmento chegar à página. Fica 🔵: **aresta viva no
helper**, exportado de `@repo/db` e disponível para qualquer chamador futuro que
não tenha o Next na frente.

---

## 🔵 F6 — a rota gasta uma transação antes de olhar a forma do protocolo

`page.tsx` entrega o segmento cru ao `withVerificationProtocol`, que abre uma
transação e faz `set_config` com o valor do atacante, sem validar nada. O
protocolo tem forma **conhecida e fixa** (26 caracteres de um alfabeto de 32) —
rejeitar o que não casa custaria zero.

Medido, e o resultado **não** sustenta um achado maior:

```
banco:  8 KB de protocolo -> 0 linhas em 202ms   (26 chars: ~200ms)
HTTP:   segmento    26 chars -> 404  media 0.745s
        segmento  2048 chars -> 404  media 0.371s
        segmento  8000 chars -> 404  media 0.368s
```

**Sem amplificação.** O comprimento não move o custo, e o limite de URL do Node
fecha a porta antes de qualquer tamanho interessante. Registro como 🔵 porque a
validação de forma fecharia **F4 e F5 juntas** de graça e removeria a transação
gasta com lixo — não porque haja DoS demonstrado. ⛔ **Não estou propondo rate
limit**: a SPEC já decidiu que não há, com razão declarada.

Sobre concorrência, que o prompt pediu explicitamente: **`set_config(…, true)` é
mesmo transaction-local sob o pooler do Neon.** Medido contra o Postgres
17.11, papel `zyma_app`, endpoint `-pooler` de dev:

```
C3 — 10 idas e voltas alternando contexto/base | vazamentos = 0
C4 — 24 CONCORRENTES com protocolos diferentes | 863ms | ok=24 erros=0 CRUZADOS=0
```

Nenhum pedido enxergou a linha do outro. Nenhum GUC sobreviveu ao commit.

---

## 🔵 F7 — escrita sob o contexto anônimo falha em SILÊNCIO

A policy é `FOR SELECT`, então `INSERT`/`UPDATE`/`DELETE` seguem só sob
`tenant_isolation` — que não casa, porque a rota anônima não tem tenant:

```
C7 — UPDATE: 0 linha(s) afetada(s)      DELETE: 0 linha(s) afetada(s)
     title intacto? true
```

**Zero linhas, sem erro.** É o comportamento correto e a rota não escreve nada —
mas é a família já registrada no `AGENTS.md` (*"PAPEL ERRADO NUMA TABELA COM RLS
NÃO DÁ 403 — DÁ ZERO, SEM ERRO"*). Se algum dia um caminho de escrita for
enfiado neste contexto por engano, ele **não vai reclamar**: vai gravar nada e
seguir. Fica registrado para quem for encostar aqui depois.

---

## 🔵 F8 — o payload da rota anônima carrega 3 rotas internas (pré-existente)

O flight RSC de `/verificar/<protocolo>` contém:

```
2 "href":"/"        2 "href":"/agenda"      2 "href":"/pacientes"
```

Antes de chamar de regressão, medi a **outra** rota pública, a que a SPEC mandou
espelhar:

```
/p/<token>  ->  2 "href":"/"   2 "href":"/agenda"   2 "href":"/pacientes"
```

**Idêntico.** Não é do sprint 3 — vem do layout raiz, e são nomes de rota, não
dado. Nenhum `nav`, nenhum "Sair", nenhuma rota sensível (`/financeiro`,
`/prontuario`, `/ajustes`, `/estoque` dão **zero** no HTML). Registro só para que
a próxima leitura não o descubra como novidade.

---

## 🟡 F9 — dois gates escreveram na mesma árvore, e isto é a regra, não o acaso

Descrito no topo. O que o torna achado e não nota de rodapé: o `AGENTS.md`
registra a regra com lastro (B212/B213, custo medido de uma campanha de mutação
refeita inteira) e **declara que não há mecanismo** — *"nada impede duas sessões
de escreverem na mesma árvore, e `.claude/worktrees/` existe mas não é
obrigatório"*. Hoje, com o sprint 3 tendo **seis** gates no array, a chance de
colisão deixou de ser teórica: **eu peguei `signature.ts` com uma linha apagada**,
e se tivesse medido o `situacaoDaVerificacao` naquele minuto teria reportado um
🔴 inexistente contra código correto — ou, pior, um 🟢 sobre código mutado.

⚠️ **Note a direção do dano**: a mutação do outro gate faria a rota anunciar
"sem-assinatura" para tudo. Um gate que medisse ali e visse o aviso aparecendo
concluiria que o produto avisa **melhor** do que avisa. **O 🟢 falso é o risco,
não o 🔴 falso.**

**Dono**: processo (`A*`/dono do produto). Registro para o `sincronizar-docs`.

---

## O que passou, e vale nomear porque foi sabotado de propósito

Estes não são "não achei nada" — são cenários que ataquei e que resistiram.

**A policy destranca UMA linha, e a expressão foi lida do banco**, não do arquivo
de migration (que podia estar mutado):

```
public_verification_lookup | cmd=r (SELECT) | permissiva
USING ("verificationProtocol" = NULLIF(current_setting('app.verification_protocol', true), ''))
```

```
C1 — linhas visiveis = 1 | e a do protocolo? true
     linha do acervo SEM protocolo apareceu? false      (D56)
     linha do OUTRO tenant apareceu? false
C2 — guc AUSENTE -> 0 | guc VAZIO '' -> 0 | guc de outra clinica -> 1 linha, o tenant DELA
```

O `nullif(…, '')` — o desvio deliberado do molde — **funciona**: protocolo vazio
não casa linha nenhuma. E `Document` está com `relrowsecurity=true` **e**
`relforcerowsecurity=true`; o índice `Document_verificationProtocol_key` existe e
é **UNIQUE** de verdade, então não há como um GUC casar duas linhas.

**Entrada suja não vaza e não quebra** (0 linhas, sem erro, em todos):
minúsculo · válido com espaços em volta · só espaços · `' OR '1'='1` ·
`x'; DROP TABLE "Document"; --` · wildcard `%` · wildcard `_`×26 · homóglifo
cirílico · emoji · `%41%41%41%41` cru · `../../../etc/passwd` · 1 KB · 64 KB ·
1 MB. A tabela seguiu intacta depois de todos.

**Servindo, sem cookie** (o dev server de outra sessão, só GET):

| pedido | status |
|---|---|
| protocolo válido | **200** — a allowlist do proxy e a policy estão de pé |
| protocolo inexistente | **404** — a D67 se sustenta, sem `loading.tsx` |
| minúsculo · `%00` · `%20%20%20` · traversal · SQL · emoji · 4 KB · 8 KB | **404**, todos com o **mesmo** corpo genérico |

Nenhum deles distingue "nunca existiu" de "existiu": o corpo é sempre o
`not-found.tsx` da rota. **Não há oráculo de enumeração**, nem por corpo, nem por
tempo — medi 15 repetições de cada lado no banco e o delta de mediana foi
**−0,5 ms sobre 191 ms**, ou seja, ruído.

**Cabeçalhos e payload:**

```
Cache-Control: no-cache, must-revalidate      (200 e 404) — nenhuma CDN guarda o segredo
<meta name="robots" content="noindex, nofollow, noarchive, nocache">
RSC (24.410 B): pdfKey=0  documents/=0  .pdf=0  signedPdfKey=0  patientId=0  tenantId=0  "Receita de "=0
```

☠️ E o `select` campo a campo **não é zelo decorativo** — medi o que a linha
destrancada carrega de verdade:

```
C6 -> {"title":"Receita de Maria Aparecida da Silva","pdfKey":"documents/<tenant>/x.pdf",
       "patientId":"pac-…","tenantId":"…"}
```

O nome completo do paciente e a chave do PDF estão **na mesma linha que o
protocolo destranca**. A D66 estava certa, e o `select` explícito é a única coisa
entre eles e o payload público.

**Estados da assinatura**, servindo: mock → *"Sem validade jurídica"* +
*"MODO DE TESTE"*; não assinado → *"Sem assinatura digital"*. E
`situacaoDaVerificacao` compara **positivamente** com `"certillion"`, então
`null` cai no aviso — a leitura que a D63 fixou, aplicada certo.

**Paciente arquivado**: a rota **não pode** ser afetada, e isso é consequência
medida do `select`, não confiança. As únicas duas consultas da página são
`Document` (6 campos, nenhum de `Patient`) e `user`; as iniciais estão congeladas
em `Document.patientInitials` (D66). Arquivar, renomear ou apagar o paciente não
alcança esta página. **`user` do médico apagado**: `medico?.name ?? "—"` e a
página renderiza — medido que `user` não está sob RLS (`relrowsecurity=false`),
então a busca funciona mesmo sem sessão, que é o que a rota precisa.

---

## Veredito

# 🔴 REPROVA

**Contra o HEAD `45a538a` + a árvore de trabalho não commitada**, com os hashes
do `manifest-inicio.txt` conferidos em cada medição.

O bloqueio é **F1, sozinho**. O sprint entrega uma rota pública que está **bem
construída** — a policy é justa, o `select` é mínimo, o 404 é genérico e mudo, a
entropia é real e o `set_config` é mesmo transaction-local sob o pooler. Todos os
ataques que montei contra a **rota** foram absorvidos.

Mas o sprint não entrega uma rota: entrega **um papel que leva até ela**. E o
papel se destrói sozinho a partir de 38 linhas de corpo, encobrindo o QR **e** as
três linhas do rodapé que são o caminho alternativo — de forma **permanente**
(D56 + invariante 6), **silenciosa** (as três travas existentes ficam verdes) e
**dentro do pior caso que o próprio implementador mediu** (40 itens). O
`entregavel` declarado do sprint é *"uma receita emitida traz QR que um
farmacêutico, sem conta, consegue escanear e conferir"* — e para uma receita
longa ele hoje não traz.

**Para reabrir o gate**, na ordem:

1. **F1**: decisão de produto sobre corpo longo (paginar · truncar com aviso ·
   recusar acima de N linhas) + uma trava que **falhe** quando qualquer glifo
   cair dentro do retângulo do QR ou nas três linhas do rodapé. ⚠️ A trava tem de
   medir o **content stream do PDF emitido**, nunca refazer a conta a partir do
   fonte — a regra permanente do `AGENTS.md` sobre geometria já custou três
   ocorrências.
2. **F2**: `error.tsx` para `(public)` (ou raiz), sem atalho para `/login`, e
   **corrigir o texto da D67**, que hoje afirma uma cobertura que não existe.
3. **F3**: trava de bits em `pdf-medical.ts`, onde a decisão mora.

⚠️ **O que este gate NÃO cobriu**, e ninguém deve ler como coberto: **o QR não
foi rasterizado nem escaneado.** Provei sobreposição **geométrica** — três riscos
de texto cruzando 59 dos 64 pontos do QR, contra correção de erro `"L"`. Que o
leitor de um celular real falhe é inferência forte, não medição, e o
`AC-3.2.3:manual` continua sendo o único lugar onde isso se fecha. ⛔ **Mas o
`AC-3.2.3` como está escrito não fecharia**: ele manda escanear **um** QR, e o QR
da receita **curta** escaneia bem. Quem for executá-lo precisa escanear um
documento de **40+ linhas**, senão o passo humano vai carimbar verde sobre o
defeito. A cobertura do rodapé impresso, essa, está medida e não depende de
celular nenhum.

---
---

# 2ª rodada — reteste

> Rodado em 26/08/2026 · branch `dev` · **ancorado no commit `5a82e51`**, árvore
> de trabalho **limpa** (`git status --porcelain` vazio no início).
>
> O objeto deste reteste é o que MUDOU: a **paginação** (código novo), o
> **caminho de emissão** (`lib/actions/documents.ts`, agora coberto) e o
> **rodapé condicional** (B432/D68). O que passou na 1ª rodada foi reconferido
> por amostragem, não remedido inteiro.

## Bracket de integridade (fechado)

A 1ª rodada mediu contra árvore em movimento (F9). Desta vez os oito arquivos
que este gate mediu foram conferidos por `git hash-object` contra o `5a82e51`
**depois** de todas as medições:

```
PRISTINO  apps/web/lib/pdf.ts
PRISTINO  apps/web/lib/pdf-medical.ts
PRISTINO  apps/web/lib/actions/documents.ts
PRISTINO  apps/web/app/(public)/error.tsx
PRISTINO  apps/web/app/(public)/verificar/[protocolo]/page.tsx
PRISTINO  packages/contracts/src/signature.ts
PRISTINO  apps/web/test/verificacao-protocolo-e-pdf.test.ts
PRISTINO  apps/web/components/scribe/documents-panel.tsx
```

`git diff HEAD` vazio no fim. Minhas seis sondas (`apps/web/test/zzz-gate-falhas-r2-sonda*.test.ts`)
foram **apagadas**; conferido que não sobrou nenhuma.

⚠️ **F9 aconteceu de novo, em escala menor.** No fim do gate apareceram três
arquivos NÃO rastreados que **não são meus** — `packages/db/scripts/tmp-seg-r2-{semear,contar,limpar}.mts`,
do gate de segurança desta mesma onda, criados 21:02. **Deixei-os intactos.**
Desta vez não contaminaram nada: são arquivos novos, em `packages/db/scripts/`,
e nenhum dos oito alvos acima foi tocado. Mas a regra do `AGENTS.md` sobre
árvore compartilhada segue sem mecanismo — F9 continua aberto como achado de
processo.

🙋 **Dev server**: NÃO subi nenhum. A porta 3000 já servia
(`preview_list` → `serverId d778822a…`, `sessionId local_5b2a3f3d…`, de pé desde
23:58 UTC). Só **GET**. Não parei nem reiniciei nada. ⛔ Não semeei o banco: os
achados desta rodada não precisaram de linha nova, então o roteiro
semeia-1 → conta-1 → apaga → conta-0 não foi exercido e **nenhum dado meu ficou
no banco**.

## Resumo da 2ª rodada

| # | cenário | veredito |
|---|---|---|
| **F1** | corpo longo invade o QR / rodapé ICP | 🟢 **FECHADO** — 0 glifos no QR de 1 a 200 linhas, 1 a 6 páginas |
| **F2** | falta `error.tsx` para `(public)`; D67 mentia | 🟢 **FECHADO** nas duas metades — ⚠️ mas o arquivo novo traz o **G4** |
| **F3** | a suíte não distingue 128 bits de 40 | 🟡 **CONTINUA ABERTO** — refiz a substituição e os **7** casos passam |
| **G1** | **corpo sem espaço U+0020 sai inteiro da página** | 🔴 **1 linha de 26.884pt numa página de 595pt; 2.344 B, dentro do orçamento** |
| **G2** | **caractere fora do CP1252 derruba a emissão** | 🔴 **CRLF, `≥`, `→`, `β`, `SpO₂`, emoji — erro cru da lib na tela do médico** |
| **G3** | a whitelist da faixa ICP na trava geométrica está obsoleta | 🟡 **7,43pt de folga até virar vermelho falso** |
| **G4** | **a tela de erro pública AFIRMA validade que não pode saber** | 🔴 **a classe do B432, dentro do arquivo criado para fechar o F2** |
| G5 | o papel afirma conformidade CFM 2.381/2024 na emissão | 🔵 pré-existente, mesma classe do B432 |
| G6 | a URL do rodapé colide com "Página N de M" | 🔵 38,8pt (~9 chars) de folga em produção |
| F9 | dois gates na mesma árvore | 🟡 repetiu, sem contaminar |
| — | paginação preserva TODO o conteúdo (com espaços) | 🟢 500 palavras → 2 páginas, nada perdido |
| — | retângulo do QR lido dos OPERADORES | 🟢 `[475,28..539,28 · 28..92]`, confere com o fonte |
| — | suíte do sprint · suíte de banco | 🟢 50/50 e 252/252, 26s |
| — | 404 genérico · `no-cache` · `/p/` vivo | 🟢 reconferido servindo |

---

## 🟢 F1 — FECHADO. E medido do jeito que a 1ª rodada exigiu

O retângulo do QR foi lido **dos operadores do arquivo gerado**, multiplicando as
matrizes `cm` entre o `q` e o `Do` — não recalculado do fonte:

```
QR lido dos operadores: x 475.28..539.28   y 28..92     (confere com o código)
```

Varredura com o corpo de 1 a 200 linhas (1 a 6 páginas), contando glifos cujo
retângulo cruza o do QR, com largura por `widthOfTextAtSize`:

```
corpo   1 linha  · pgs=1 · texto DENTRO do QR = 0 · folga horizontal mínima 19.4pt
corpo  20 linhas · pgs=1 · texto DENTRO do QR = 0 · folga 19.4pt
corpo  36 linhas · pgs=2 · texto DENTRO do QR = 0 · folga 19.4pt
corpo  37 linhas · pgs=2 · texto DENTRO do QR = 0 · folga 19.4pt
corpo  45 linhas · pgs=2 · texto DENTRO do QR = 0 · folga 19.4pt
corpo  90 linhas · pgs=3 · texto DENTRO do QR = 0 · folga 19.4pt
corpo 200 linhas · pgs=6 · texto DENTRO do QR = 0 · folga 19.4pt
```

E nada sai da página nem desce a `y` negativo em nenhum dos 12 tamanhos que
varri (30, 37, 38, 40, 44, 45, 46, 50, 60, 90, 120, 200 linhas). A metade "some
conteúdo clínico" também fechou: 500 palavras viram 2 páginas e a última palavra
está no arquivo.

⚠️ **O piso de 180 é caro e vale registrar o preço**: a 37 linhas o documento já
tem 2 páginas (antes cabia em 1). São ~8 linhas perdidas por página. É a troca
que o comentário do código declara e ela está honesta.

⚠️ **O que ainda NÃO fecha o F1 inteiro**: a folga mínima de 19,4pt é do próprio
rodapé ICP, e quem impede a linha legal de alcançar o QR é a quebra em
`larguraTexto = qrX - margin - 12`. Ou seja, a defesa é a quebra, não o piso — e
é ela que o **G3** mostra estar mal guardada.

---

## 🟢 F2 — FECHADO nas duas metades

`apps/web/app/(public)/error.tsx` existe e cobre o grupo inteiro (`p/[token]` e
`verificar/[protocolo]`). O inventário agora dá:

```
apps/web/app/(app)/error.tsx
apps/web/app/(app)/suporte/error.tsx
apps/web/app/(public)/error.tsx        ← novo
apps/web/app/(public)/verificar/not-found.tsx
apps/web/app/not-found.tsx
```

E a D67 foi corrigida por escrito — o texto agora carrega a retratação
("a redação anterior desta decisão AFIRMAVA que os estados 'vazio/erro' do
baseline moravam no `not-found.tsx`. Estava ERRADO"). Bom: a decisão virou
memória do erro, não só conserto.

⛔ **Não encenei a queda de banco** (a árvore é compartilhada e derrubar conexão
atingiria o outro gate). O achado da 1ª rodada era estrutural e a correção é
estrutural — mas leia o **G4**: o arquivo que fechou o F2 abriu outra coisa.

---

## 🟡 F3 — CONTINUA ABERTO. Refiz a substituição e as travas novas não pegam

As travas acrescentadas são duas e **cada uma mata o que se propôs a matar**:

- distribuição por posição (≥24 símbolos distintos em cada uma das 25 posições
  cheias) → **mata um contador**, que era o furo que o gate `discriminacao` achou;
- asserção estrutural sobre o fonte (`node:crypto`, `randomBytes(`, sem
  `Math.random`) → **mata a troca por `Math.random`**.

Nenhuma das duas mede **bits**. Refiz a substituição de 40 bits, agora
respeitando as travas novas — e ela é a "simplificação" mais plausível que
existe, porque parece mais sofisticada, não menos:

```ts
function generateVerificationProtocol(): string {
  const semente = randomBytes(5);                    // 40 bits, e SÓ 40
  const esticado = createHash("sha256")              // o hash "dá uma embaralhada"
    .update(semente).digest().subarray(0, 16);
  return codificar(esticado);                        // mesmo base32, mesmos 26 chars
}
```

Rodado contra **os sete casos** do `AC-3.1.4`, 1.000 amostras:

```
PASSA ✅  1. 1.000 distintos
PASSA ✅  2. comprimento fixo 26
PASSA ✅  3. nenhum é sucessor do outro
PASSA ✅  4. distribuição por posição (>=24) e 26ª com 8
PASSA ✅  5. trava ESTRUTURAL (randomBytes / node:crypto / sem Math.random)
PASSA ✅  6. aridade zero
PASSA ✅  7. alfabeto sem I/L/O/U

símbolos distintos por posição: 32,32,32,32,32,32,32,32,32,32,32,32,32,32,32,
                                32,32,32,32,32,32,32,32,32,32 | 26ª = 8

=> a suíte inteira do AC-3.1.4 fica VERDE
   entropia real da substituição: 40 bits  (espaço 1,1e12)
   entropia declarada pela SPEC : 128 bits (espaço 3,4e38)
```

☠️ **A distribuição por posição fica PERFEITA — 32 de 32 em todas as 25
posições — sobre um gerador com 1,1×10¹² de espaço.** É por isso que a trava
não serve: hash é justamente a máquina de fazer 40 bits parecerem uniformes em
26 posições. E a trava estrutural passa porque a substituição **usa mesmo**
`randomBytes` de `node:crypto` — só que cinco bytes.

⚠️ Repito a recomendação da 1ª rodada, sem mudança: a trava tem de assertar
`BYTES_DE_ENTROPIA * 8 >= 128` **onde a decisão mora** (`pdf-medical.ts`), junto
com a checagem de que o comprimento de saída comporta esses bits. A pergunta que
separa continua a mesma: *"se eu APAGAR esta decisão, algum caso reprova?"* —
trocar `16` por `5` hoje **não reprova nenhum**.

**Dono**: `fullstack-developer`.

---

## 🔴 G1 — corpo sem espaço sai inteiro da página, e a paginação nova não olha para isso

**Este é o achado da 2ª rodada, e é o F1 pela outra coordenada.** A paginação
quebra em `y` e **nunca** em `x`. O laço de quebra de `write()` (`lib/pdf.ts`)
só conhece **um** separador:

```ts
const words = paragraph.split(" ");           // U+0020, e nada mais
for (const w of words) {
  const candidate = line ? `${line} ${w}` : w;
  if (f.widthOfTextAtSize(candidate, size) > width) flush();
  line = line ? `${line} ${w}` : w;           // palavra sozinha > largura: entra assim mesmo
}
```

Quando uma "palavra" é mais larga que a linha, ela é desenhada inteira e o que
passa de `x = 539,28` simplesmente não existe no papel. Medido no content
stream:

```
corpo = 4000 chars sem espaço (o MÁXIMO que o Zod aceita)
  1 linha desenhada em y=646.9, x = 56.0 .. 26884.0   numa página de 595.28pt
  → ~97,8% do conteúdo clínico fora do papel
  → PDF = 2.344 B   (teto do AC-3.2.2 = 87.040 B)  ✅ PASSA

corpo = uma palavra de 191 chars no meio de 3 linhas
  y=631.9, x = 56.0 .. 1237.0                        → passa do papel
```

☠️ **E o pior caso é a mesma armadilha que fez o F1 escapar de três gates: o
orçamento mede BYTES, e o corpo perdido é 98% mais BARATO em bytes, não mais
caro.** A trava geométrica nova também não vê, porque ela só olha o retângulo do
QR e a faixa do rodapé — e este texto se perde a `y=646,9`, no meio da página,
longe dos dois.

### Como isso acontece com um médico de verdade (medido, não imaginado)

O A/B abaixo é o **mesmo texto**, com **270 caracteres**, mudando **um único
caractere de separação**:

```
40 palavras unidas por ESPAÇO (U+0020):
  y=646.9  x=56.0..538.9   "item1 item2 … item15"
  y=631.9  x=56.0..521.8   "item16 … item28"
  y=616.9  x=56.0..485.8   "item29 … item40"        → 3 linhas, tudo no papel

40 palavras unidas por NBSP (U+00A0):
  y=646.9  x=56.0..1440.7  🔴 uma linha só — 65,1% dela fora da página
  bytes = 2.396  (teto 87.040) ✅ PASSA
```

`U+00A0` é o que Word, Google Docs, PDFs e páginas web colam quando o médico
copia uma posologia de um protocolo. `split(" ")` não o reconhece como
separador, e nada no caminho normaliza: conferi `lib/pdf.ts`, `lib/pdf-medical.ts`
e `lib/actions/documents.ts` — o único `replace` existente tira barra final de
URL. O Zod é `z.string().trim().min(3).max(4000)`; `.trim()` só corta as pontas.

### Por que é 🔴

- **Some conteúdo CLÍNICO**, que é exatamente o que o próprio sprint declarou ter
  consertado: o caso `"corpo longo pagina em vez de perder conteúdo clínico"`
  existe e passa — porque testa com espaços.
- **É permanente** (D56 sem backfill, invariante 6 sobre o PDF assinado).
- **É silencioso nas duas pontas**: a suíte fica verde, o PDF abre, tem QR, tem
  rodapé, tem protocolo — e a página `/verificar` confirma emissão e autoria
  **corretamente**, porque a linha do banco está certa. O papel é que está
  cortado. O farmacêutico confere o QR, recebe "documento emitido por este
  profissional nesta data" e dispensa uma receita à qual faltam itens.
- **A rota pública AGRAVA em vez de proteger**: ela atesta o documento, não o
  conteúdo — e diz isso ("a conferência do conteúdo se faz no documento em
  mãos"). O documento em mãos é justamente o que está truncado.

### Reproduzir (exato)

Num teste sob `apps/web/test/` (o alias `@/` é necessário):

```ts
const bytes = await renderDocumentPdf({
  kind: "RECEITA", clinicName: "C", doctorName: "D", doctorCrm: "1", doctorCrmUf: "SP",
  patientName: "Maria Silva",
  body: Array.from({ length: 40 }, (_, i) => `item${i + 1}`).join(" "),
  issuedAt: new Date("2026-08-26T14:00:00Z"),
  verificationProtocol: generateVerificationProtocol(),
});
```

Inflar os `stream`/`endstream`, casar `/1 0 0 1 (x) (y) Tm\s*<hex>\s*Tj/`,
decodificar o hex em **WinAnsi** e medir a largura com
`helvetica.widthOfTextAtSize`. A linha do corpo termina em **x = 1440,7** numa
página de **595,28**.

⛔ **Não consertei** — é reporte. **Dono**: `fullstack-developer`.
⚠️ A correção não é só trocar `split(" ")` por `split(/\s+/)`: isso resolve o
NBSP e não resolve a palavra genuinamente mais larga que a linha (URL, código de
barras, string colada sem separador). Precisa das duas coisas — normalizar o
espaço em branco **e** partir a palavra que não cabe. E a trava tem de medir
`x + largura <= largura da página` no content stream, para **todo** glifo, não
só na vizinhança do QR.

---

## 🔴 G2 — um caractere fora do CP1252 derruba a emissão, e o médico lê o erro da biblioteca

`renderDocumentPdf` usa `StandardFonts.Helvetica`, que só codifica **WinAnsi
(CP1252)**. Qualquer caractere fora disso faz o `pdf-lib` **lançar**. Medido, 18
classes de entrada:

```
🔴 CRLF (\r\n)          → Error: WinAnsi cannot encode "" (0x000d)
🔴 CR sozinho (\r)      → Error: WinAnsi cannot encode "" (0x000d)
🔴 TAB (colado do Word) → Error: WinAnsi cannot encode "<TAB>" (0x0009)
🔴 ≥ (maior ou igual)   → Error: WinAnsi cannot encode "≥" (0x2265)
🔴 ≤                    → Error: WinAnsi cannot encode "≤" (0x2264)
🔴 ≠                    → Error: WinAnsi cannot encode "≠" (0x2260)
🔴 → (seta de titulação)→ Error: WinAnsi cannot encode "→" (0x2192)
🔴 β (β-bloqueador)     → Error: WinAnsi cannot encode "β" (0x03b2)
🔴 μ GREGO (U+03BC)     → Error: WinAnsi cannot encode "μ" (0x03bc)
🔴 ₂ (SpO₂)             → Error: WinAnsi cannot encode "₂" (0x2082)
🔴 emoji                → Error: WinAnsi cannot encode "💊" (0x1f48a)
🔴 cirílico             → Error: WinAnsi cannot encode "А" (0x0410)
🔴 ideograma            → Error: WinAnsi cannot encode "用" (0x7528)
🔴 U+2028 (line sep.)   → Error: WinAnsi cannot encode " " (0x2028)
✅ µ MICRO (U+00B5) · ± · º · travessão — · aspas curvas “ ” · \n
```

⚠️ **`µ` (U+00B5, sinal de micro) passa e `μ` (U+03BC, mi grego) não.** São
visualmente idênticos e o teclado/colagem decide qual sai. "Levotiroxina 50 μg"
derruba a emissão; "50 µg" não.

**E não é só o corpo** — os outros campos também:

```
🔴 patientName com ideograma  → LANÇOU: WinAnsi cannot encode "李" (0x674e)
🔴 patientName com emoji      → LANÇOU
🔴 clinicName com ≥           → LANÇOU
🔴 doctorName com cirílico    → LANÇOU
```

Ou seja: **um paciente cujo nome se escreve em alfabeto não-latino nunca
consegue receber um documento**, e a mensagem não diz isso.

### O que o médico vê

`issueDocument` embrulha tudo num `try/catch` que devolve a mensagem crua:

```ts
} catch (e) {
  return { ok: false, error: e instanceof Error ? e.message : "Falha ao gerar o documento." };
}
```

e `components/scribe/documents-panel.tsx:93` faz `toast.error(res.error)`. O
médico lê, literalmente:

> `WinAnsi cannot encode "≥" (0x2265)`

Sem dizer qual caractere, onde, nem o que fazer. Ele vai tentar de novo com o
mesmo texto.

### Reachability, e é alta

1. **CRLF.** Colar texto de várias linhas de qualquer fonte Windows (Bloco de
   Notas, Word, e-mail, outro prontuário) traz `\r\n`. `split("\n")` deixa o
   `\r` no fim de cada linha e **cada linha lança**. É a forma mais banal de
   escrever uma receita com mais de um item.
2. **O próprio produto pré-preenche o corpo.** `suggestBody()` no
   `documents-panel.tsx:47` monta a receita a partir de
   `structured.prescricoes` — texto livre gerado pelo escriba de IA, sem
   normalização em nenhum ponto do caminho até o `drawText`.
3. Não há sanitização alguma: conferido por grep em `lib/pdf.ts`,
   `lib/pdf-medical.ts` e `lib/actions/documents.ts`.

### O que NÃO acontece (medido, e é a boa notícia)

O `throw` ocorre em `renderDocumentPdf` (linha 111), **antes** de
`storage.putObject` (125) e de `tx.document.create` (127). Não sobra objeto órfão
no storage, não sobra linha sem PDF, e o protocolo gerado é descartado. **A falha
é limpa** — é só total.

⚠️ **Declaro o escopo com honestidade**: a limitação do WinAnsi é
**PRÉ-EXISTENTE** ao sprint 3 — `renderDocumentPdf` nasceu com `StandardFonts` em
09/07/2026 (`3c553a8`). O que o sprint 3 muda é que (a) o caminho de emissão
ganhou cobertura pela primeira vez e este caso não entrou, e (b) o documento
agora é um artefato que circula fora da clínica com promessa de verificação.
**Sozinho ele não é regressão deste sprint** — mas é 🔴 por severidade e o gate
não vai escondê-lo por ser antigo.

⛔ **Não consertei.** **Dono**: `fullstack-developer`. ⚠️ A correção tem duas
metades e a segunda é a que importa: normalizar/rejeitar na **entrada** (Zod,
onde a mensagem pode ser em português e apontar o caractere) e **não** deixar a
mensagem da biblioteca chegar ao `toast` — hoje qualquer exceção de qualquer
camada vira texto de interface por esse mesmo `catch`.

---

## 🔴 G4 — a tela criada para fechar o F2 AFIRMA validade que ela não pode saber

**É a classe do B432, uma camada acima, e nasceu no conserto do meu próprio
achado.** `apps/web/app/(public)/error.tsx:62-65`:

> *"Houve uma falha temporária. Tente novamente em alguns instantes — **o
> documento e o código de verificação continuam válidos.**"*

Esta tela renderiza **exatamente quando a página lançou** — isto é, quando a
consulta ao banco **não aconteceu**. Neste instante o produto não sabe:

- se existe algum documento com aquele protocolo (o papel na mão do farmacêutico
  pode ser inventado — a rota devolve 404 genérico justamente para não dizer);
- se o documento, existindo, está assinado, em modo de teste ou revogado;
- se a falha é "temporária".

E mesmo assim a tela **afirma as três coisas**: que o documento existe, que ele é
válido, e que a falha passa. É a mesma estrutura que a D68 acabou de remover do
papel — *afirmar um estado que não se pode garantir no instante em que se
escreve* — só que agora na superfície que a própria D68 elegeu como a autoridade
viva sobre o estado real.

⚠️ **A ironia mede o tamanho do problema**: o rodapé do PDF agora diz *"Confira a
situação em: <url>"*. Quem seguir essa instrução durante uma indisponibilidade
recebe *"o documento e o código de verificação continuam válidos"* — uma
afirmação mais forte do que a que o papel deixou de fazer.

**Reproduzir**: `apps/web/app/(public)/error.tsx`, linhas 62-65. Não precisa de
execução — a afirmação é incondicional no JSX, sem nenhum dado do documento em
escopo (o componente só recebe `error` e `reset`).

**Severidade**: 🔴 pela classe e pelo leitor (é o farmacêutico decidindo sobre um
medicamento), com a ressalva honesta de que **exige uma indisponibilidade para
aparecer** — não é o caminho comum. Se o dono quiser rebaixar para 🟡 por
probabilidade, o argumento é legítimo; o que não é legítimo é manter o texto.

⛔ **Não consertei.** **Dono**: `fullstack-developer`. A correção é de copy e
custa uma frase: dizer que **não foi possível conferir agora** e que a tentativa
deve ser repetida, sem asserção sobre o documento. ⚠️ E vale a lição do B432:
a pergunta não é "o texto existe?", é "**o texto é verdadeiro no instante em que
é escrito?**".

---

## 🟡 G3 — a trava geométrica tem uma whitelist obsoleta e 7,43pt até virar vermelho falso

Em `verificacao-protocolo-e-pdf.test.ts`, o caso do F1 protege a faixa
`RODAPE_ICP = { y0: 55, y1: 90 }` com uma lista de prefixos permitidos:

```ts
texto.startsWith("Documento assinado") ||
  texto.startsWith("Original disponível") ||
  texto.startsWith("Protocolo:")
```

Os dois primeiros são o **texto ANTIGO**, de antes do B432. Medido contra o
`TEXTO_ICP` de hoje:

```
"Documento assinado"   → o TEXTO_ICP atual começa assim? false
"Original disponível"  → false
"Protocolo:"           → false
TEXTO_ICP começa com   : "A validade jurídica deste docu"
```

**Por que a suíte está verde mesmo assim**: hoje o rodapé desenha suas linhas em
`y = 50, 39, 28` — **nenhuma cai dentro de [55, 90]**, então o ramo nunca executa.
A whitelist está morta, e morta ela não acusa nada.

**Quando ela acorda**, e a margem é minúscula:

```
larguraTexto disponível : 407.28 pt
largura do TEXTO_ICP    : 399.85 pt   (118 chars)
folga                   :   7.43 pt   → cabem ~1 caractere a mais
→ hoje o rodapé desenha 1 linha de texto legal
```

Um caractere. Qualquer edição de copy — trocar `MP 2.200-2/2001` por
`Medida Provisória 2.200-2/2001`, acrescentar uma palavra — faz o `quebrar()`
devolver **2** linhas, o bloco sobe para `y = 61`, cai **dentro** da faixa
[55, 90], e a whitelist reprova o rodapé **correto** com a mensagem
`"invadiu a faixa do rodapé ICP"`.

☠️ **O dano é o diagnóstico errado, não o vermelho.** Quem editar a copy vai ler
que invadiu o rodapé, procurar um problema de geometria que não existe, e a
saída "óbvia" é encolher a fonte — que é exatamente o instinto que o docblock do
`drawVerificationFooter` documenta como **errado** ("7,5pt já é o piso do que se
lê em papel").

⚠️ E note o que a medição revela sobre a D68 e sobre a mensagem do commit
`5a82e51`, que dizem que o rodapé **passou a quebrar linha**: hoje ele **não
quebra** — desenha uma linha só, com 7,43pt de folga. O mecanismo de quebra
existe e está correto; é a descrição que está adiantada. Vale corrigir o texto da
D68 junto, pela mesma razão que a D67 precisou ser corrigida na 1ª rodada.

**Dono**: `fullstack-developer` (whitelist) + `docs-writer` (texto da D68).

---

## 🔵 G5 — o papel ainda afirma conformidade CFM na emissão (pré-existente, mesma classe do B432)

Uma linha acima do rodapé que a D68 acabou de consertar, em `y = 104`, todo PDF
imprime — incondicionalmente, na emissão:

```
"Documento emitido eletronicamente pela Zyma, conforme Resolução CFM nº 2.381/2024."
```

É a **mesma forma** que o B432: afirmação categórica de conformidade, escrita no
instante em que o documento nasce `NAO_ASSINADO`, num artefato que a invariante 6
torna imutável. E as duas linhas convivem no mesmo rodapé dizendo coisas em
tensão — a de cima afirma conformidade como fato consumado, a de baixo diz que a
validade jurídica **depende** de uma assinatura que ainda não existe.

⚠️ **Fico em 🔵 de propósito e digo por quê**: não me cabe afirmar o que a
Resolução CFM 2.381/2024 exige — isso é leitura jurídica, não medição, e um gate
que opina sobre norma vira exatamente o tipo de afirmação sem lastro que este
achado critica. O que eu **meço** é a forma: unconditional, na emissão,
permanente, sobre um estado que o produto não confere. Introduzida em
`3c553a8` (09/07/2026), muito antes deste sprint.

**Dono**: dono do produto — é a mesma pergunta que gerou o B432, aplicada à linha
vizinha. ⚠️ Se a resposta for "a frase precisa condicionar-se", ela **não pode
esperar**: pela D56 não há backfill.

---

## 🔵 G6 — a URL do rodapé passa por cima de "Página N de M" quando a base é longa

As duas ficam a **1pt** uma da outra na vertical (URL em `y=39`, rótulo em
`y=40`), separadas só na horizontal. Medido por base:

```
http://localhost:3000              → URL termina em x=284.7 · rótulo em 376 · folga 91.3pt (~21 chars)
https://dashboard.zymaclinic.com.br→ URL termina em x=337.2 · rótulo em 376 · folga 38.8pt (~9 chars)
https://verificar.zymaclinic.com.br→ URL termina em x=327.6 · rótulo em 376 · folga 48.4pt (~11 chars)
https://zyma-web-git-…vercel.app   → URL termina em x=441.3 · rótulo em 376 · 🔴 SOBREPÕE 65.3pt
```

Em produção há **38,8pt (~9 caracteres) de folga** — passa, mas sem margem para
uma mudança de domínio. Em preview da Vercel **sobrepõe**, e o que fica ilegível
é a URL de verificação, que é o caminho alternativo quando o QR não lê.

🔵 porque PDF de preview não circula. Registro porque o comentário do código já
avisa que a vizinhança do QR é traiçoeira — e a vizinhança do **rótulo de página**
tem o mesmo problema, com menos folga do que parece: o `margin + 320` foi
escolhido contra o QR (em 475,28), não contra a URL.

---

## O que reconferi por amostragem (e continua de pé)

```
suíte do sprint (4 arquivos)   : 50/50 verdes, 6,3s
suíte de banco RUN_DB_TESTS=1  : 27 arquivos, 252/252 verdes, 26,2s
```

Servindo, sem cookie, só GET:

```
/verificar/GATE3R2AAAAAAAAAAAAAAAAAAA  → 404   Cache-Control: no-cache, must-revalidate
/verificar/<minúsculo>                 → 404   (F4 segue: case-sensitive)
/verificar/AAAA%00BBBB1111222233334D   → 404
/verificar/%20%20%20                   → 404
/verificar/AAAA%25AAAA                 → 404
/p/inexistente123                      → 200   (a outra rota pública segue viva)
```

Corpo genérico e idêntico em todos — **nenhum oráculo de enumeração**, como na 1ª
rodada. `Cache-Control: no-cache` de pé. A saúde da suíte está boa: 26s de banco
e 6s de sprint, muito abaixo do teto de 10min de CI.

**Continuam abertos e inalterados da 1ª rodada** (nenhum foi corrigido, e nenhum
é bloqueante): F4 (protocolo case-sensitive), F5 (`NUL` no helper), F6 (transação
antes de validar a forma — já registrado como **B431**), F7 (escrita anônima em
silêncio), F8 (3 rotas internas no payload RSC, pré-existente).

## ⚠️ Uma retratação, porque gate que esconde o próprio erro não é gate

Persegui por um bom tempo a hipótese de que o extrator de posições da suíte
(`posicoesDeTexto`, ancorado em `Tf`) fosse **cego** para parte do texto
desenhado — o que tornaria a trava geométrica incapaz de ver uma linha invasora.
Medi:

```
documento de 60 linhas : desenhados (Tm+Tj) = 74 · vistos pelo extrator = 74 · cego para 0
documento do caso H    : desenhados         = 13 · vistos               = 13 · cego para 0
```

**Não há cegueira.** O que eu tinha visto era artefato da **minha** sonda, não do
teste do projeto. É a minha classe de erro dominante registrada no `AGENTS.md`
(*"asserção sobre o objeto errado"*), e ela quase virou um 🔴 falso contra código
correto. Fica escrito. Pela mesma razão refiz a leitura do retângulo do QR
depois de ela ter voltado `NaN` na primeira tentativa — inventar o formato do
operador `cm` teria produzido "0 glifos dentro do QR" por comparação com `NaN`,
que é um 🟢 falso, e 🟢 falso é o risco pior.

---

## Veredito da 2ª rodada

# 🔴 REPROVA

**Contra o commit `5a82e51`, árvore limpa, com os oito alvos conferidos
`PRISTINO` depois de todas as medições.**

O que o sprint consertou, consertou **bem** e com a medição certa: o **F1 está
fechado** e a prova foi feita do jeito que a 1ª rodada exigiu — retângulo do QR
lido dos operadores, varredura de 1 a 200 linhas e de 1 a 6 páginas, zero glifos
dentro do QR, nada perdido. O **F2 fechou nas duas metades**, com a D67 corrigida
por escrito. A paginação é código novo bem-feito: o piso, o cabeçalho de
continuação e o protocolo em toda folha resolvem a folha solta.

O bloqueio é que **a mesma falha do F1 continua aberta pela outra coordenada**, e
que o conserto do F2 replicou o defeito que o próprio sprint acabou de descobrir:

1. **G1** — o corpo se perde no eixo **x** exatamente como se perdia no eixo
   **y**: silenciosamente, permanentemente, e passando pelo orçamento de bytes
   que já tinha falhado uma vez pela mesma razão. Uma receita colada com NBSP
   perde 65% de uma linha; 4.000 caracteres sem espaço perdem 97,8% do
   documento. **O sprint declara ter fechado "corpo longo pagina em vez de perder
   conteúdo clínico" e essa afirmação é falsa num caso banal.**
2. **G2** — colar texto de várias linhas do Windows (`\r\n`) **impede a emissão**
   e devolve ao médico a mensagem interna da biblioteca.
3. **G4** — a tela criada para fechar o meu F2 afirma ao farmacêutico que o
   documento e o código "continuam válidos" no exato instante em que o sistema
   não conseguiu ler nada. É o B432 outra vez, na superfície que a D68 elegeu
   como autoridade.
4. **F3 continua aberto**: as travas novas matam um contador e matam
   `Math.random`, e **não medem bits** — refiz a substituição de 40 bits e os
   sete casos passam com distribuição perfeita.

**Para reabrir o gate**, na ordem:

1. **G1**: normalizar espaço em branco (`\s+`, incluindo U+00A0) **e** partir a
   palavra mais larga que a linha. ⚠️ A trava tem de medir, no content stream,
   `x + largura <= largura da página` para **todo** glifo — não só na vizinhança
   do QR, que é onde a atenção está desde o F1.
2. **G2**: normalizar/rejeitar caractere fora do CP1252 na **entrada**, com
   mensagem em português que aponte o caractere; e parar de vazar
   `e.message` para o `toast`.
3. **G4**: reescrever a frase de `(public)/error.tsx` para não afirmar nada sobre
   o documento.
4. **F3**: trava de bits em `pdf-medical.ts`, onde a decisão mora.
5. **G3**: atualizar a whitelist da faixa ICP (hoje aponta o texto pré-B432) e
   corrigir o texto da D68, que descreve uma quebra de linha que não acontece.

⚠️ **O que esta rodada NÃO cobriu**, e ninguém deve ler como coberto:

- **O QR continua sem ser rasterizado nem escaneado.** Provei que nada de tinta
  entra no retângulo dele; que um leitor real funcione segue sendo o
  `AC-3.2.3:manual`. ⛔ E mantenho o alerta da 1ª rodada: quem executar esse
  criterion precisa escanear um documento **de várias páginas**, não o curto.
- **Não encenei queda de banco.** O G4 é achado de **texto**, provado por leitura
  do JSX, e o F2 fechou por estrutura. Fechar por execução exige apontar a env do
  banco para uma porta morta — não fiz porque a árvore está compartilhada.
- **Não semeei o banco.** Nenhum achado desta rodada precisou, então o roteiro de
  semeadura com verificação não foi exercido e nada meu ficou lá.
- **G5 não é veredito jurídico.** Medi a forma da afirmação, não a norma.
