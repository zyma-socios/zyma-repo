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
