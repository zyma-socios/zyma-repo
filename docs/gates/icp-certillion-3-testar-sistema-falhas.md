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

---
---

# 3ª rodada — reteste

> Rodado em 26/08/2026 · branch `dev` · **ancorado no commit `6ce1d11`**, árvore
> **limpa no início e no fim** (`git status --porcelain` vazio nas duas pontas).
>
> Objeto do reteste: o que mudou desde o `5a82e51` — a quebra dentro da palavra
> em `write()`, o saneamento de entrada (`prepararTextoParaPdf`), a redação nova
> do `error.tsx` e as travas reescritas (faixa `[55,90]` removida, retângulo do
> QR lido do content stream).

## Bracket de integridade (fechado)

Dez arquivos conferidos por `git hash-object` contra o `6ce1d11` **depois** de
todas as medições:

```
PRISTINO  apps/web/lib/pdf.ts
PRISTINO  apps/web/lib/pdf-medical.ts
PRISTINO  apps/web/lib/actions/documents.ts
PRISTINO  apps/web/app/(public)/error.tsx
PRISTINO  apps/web/app/(public)/verificar/[protocolo]/page.tsx
PRISTINO  packages/contracts/src/signature.ts
PRISTINO  apps/web/test/verificacao-protocolo-e-pdf.test.ts
PRISTINO  apps/web/components/scribe/documents-panel.tsx
PRISTINO  packages/contracts/src/auth.ts
PRISTINO  packages/contracts/src/patient.ts
```

🟢 **F9 NÃO se repetiu nesta rodada**: nenhum arquivo estranho apareceu, nenhum
outro gate escreveu na árvore. Minhas seis sondas
(`apps/web/test/zzz-gate3-r3-sonda-*.test.ts`) foram apagadas por um controle que
**exige o conteúdo** (`grep` do cabeçalho de sonda antes do `rm`); as seis
confirmaram "conteúdo conferido" e `ls | grep zzz` devolve **0**.

🙋 **Dev server**: NÃO subi nenhum. A porta 3000 já servia
(`preview_list` → `serverId d778822a…`, `sessionId local_5b2a3f3d…`, de pé desde
23:58 UTC). Só **GET**. ⛔ **Não semeei o banco** — nenhum achado desta rodada
precisou de linha nova; nada meu ficou lá.

## Resumo da 3ª rodada

| # | cenário | veredito |
|---|---|---|
| **G1** | corpo corre para fora do papel no eixo x | 🟢 **FECHADO** — 18 gatilhos, 0 estouro vindo do `body` |
| **G2** | caractere fora do CP1252 derruba a emissão | 🟡 **METADE** — 12.295 code points varridos, 0 buraco no `body`… |
| **G4** | a tela de erro afirma o que não sabe | 🟡 **METADE** — certa para `/verificar`, errada para `/p/[token]` |
| **G3** | a faixa `[55,90]` morta | 🟢 **removida** — mas a regra que a substituiu tem 5 buracos (H3) |
| **H1** | **4 campos NÃO passam pelo saneador; a mensagem CRUA da lib em inglês continua chegando ao médico** | 🔴 |
| **H2** | **dois `drawText` sem quebra passam da borda do papel** (cabeçalho de continuação · assinatura) | 🟡 |
| **H3** | **a trava nova é geral na REGRA e específica no INSUMO** — e mede negrito com métrica regular | 🟡 |
| **H4** | a tela de erro manda o leitor de `/p/` conferir um papel que ele não tem | 🟡 |
| **F3** | a suíte não distingue 128 bits de 40 | 🟡 **ABERTO** — 7/7 verdes, reconfirmado |
| G5 | linha CFM 2.381/2024 na emissão | ⚪ **FECHADO por decisão do dono (26/08)** |
| G6 | URL do rodapé × "Página N de M" | 🔵 remedido: 40pt de folga em produção |
| — | retângulo do QR lido do content stream, 1 a 7 páginas | 🟢 `[475,28..539,28 · 28..92]`, lado 64,00 em todas |
| — | suíte do sprint (4 arquivos) · suíte de banco ×6 | 🟢 55/55 e 252/252 |
| — | 404 genérico · `no-cache` · `/p/` vivo | 🟢 reconferido servindo |

---

## 🟢 G1 — FECHADO. Os quatro gatilhos meus, mais catorze

Tudo abaixo é **lido do content stream do PDF gerado** (`Tf` para o corpo, `Tm`
para a posição, hex decodificado em WinAnsi), nunca recalculado do fonte.

⚠️ **Viés declarado da minha medição**: para cada linha eu tomei
`max(widthOfTextAtSize regular, negrito)`. Isso **superestima** a largura das
linhas regulares — erra para o lado de acusar estouro que não existe, nunca para
o lado de esconder um que existe. Nenhum dos 16 casos abaixo estourou mesmo com
essa margem contra eles.

```
coluna do corpo = 483,28pt
palavra EXATAMENTE da coluna = 52×"M" = 476,476pt  ·  53×"M" = 485,639pt (não cabe)
```

| gatilho | pgs | maior x final | papel |
|---|---|---|---|
| **R2-1** NBSP na posologia (o meu) | 1 | 517,3 | 595,28 |
| **R2-2** `"A".repeat(4000)` (o meu) | 2 | 532,9 | 595,28 |
| **R2-3** URL longa colada (o meu) | 1 | 537,7 | 595,28 |
| **R2-4** palavra única larga (o meu) | 1 | 537,6 | 595,28 |
| **novo** palavra EXATA da coluna (52 M) | 1 | 532,5 | 595,28 |
| **novo** palavra coluna+1 (53 M) | 1 | 532,5 | 595,28 |
| **novo** 30 × palavra exata | 1 | 532,5 | 595,28 |
| **novo** token de 900 chars caindo no fim da página | 2 | 535,2 | 595,28 |
| **novo** 4.000 chars sem espaço em blocos de 66 | 2 | 533,2 | 595,28 |
| **novo** 4.000 chars com NBSP no meio | 2 | 532,9 | 595,28 |
| **novo** só quebras de linha (300 `\n`) | 1 | 455,8 | 595,28 |
| **novo** tabulações coladas do Word | 1 | 455,8 | 595,28 |
| **novo** `\r` isolado (Mac clássico) | 1 | 455,8 | 595,28 |
| **novo** clínica de 200 chars sem espaço | 1 | 532,5 | 595,28 |
| **novo** paciente de 200 chars, 1 página | 1 | 534,1 | 595,28 |
| **novo** base padrão | 1 | 455,8 | 595,28 |

**Zero** glifo abaixo de `y=0`, **zero** acima de `y=841,89`, **zero** à esquerda
de `x=0`, em todos. A palavra exata da coluna e a de coluna+1 dão o **mesmo**
`532,5` — o laço de corte para no caractere certo e não desperdiça linha.

⚠️ **O piso de 180 continua caro e agora dá para pôr número**: `"A".repeat(4000)`
vira **2 páginas** e 76 desenhos. É a troca declarada, e ela está honesta.

---

## 🔴 H1 — quatro campos NÃO passam pelo saneador, e a mensagem crua da biblioteca continua chegando ao médico

**Primeiro a boa notícia, e ela é grande.** Varri **12.295 code points**
(`U+0000`–`U+2FFF` mais sete de fora da faixa) por `prepararTextoParaPdf`, e para
cada um que passou eu **desenhei de verdade** num PDF para ver se a fonte aceita:

```
varridos = 12.295
aceitos  =    256   → TODOS desenháveis pela Helvetica real
recusados= 12.039   → TODOS com TextoNaoImprimivelError (erro NOSSO, em português)
BURACOS  =      0
```

⚠️ **A cobertura de caractere do `body` está completa** — inclusive a faixa
`0xA0–0xFF` inteira, que o código assume imprimível e eu conferi glifo a glifo, e
os 27 code points do `IMPRIMIVEL_ALTO`. Não sobrou classe nenhuma no corpo.

**Agora o problema, e é a classe que a 2ª rodada mediu e o conserto não cobriu.**
`renderDocumentPdf` chama `prepararTextoParaPdf` em exatamente três lugares — o
`body` (linha 191), `Paciente: …` (180) e o cabeçalho de continuação (95). Os
outros campos vão **crus** para o `drawText`:

| campo | onde | saneado? |
|---|---|---|
| `body` | `pdf.ts:191` | ✅ |
| `patientName` | `pdf.ts:180` e `:95` | ✅ |
| **`clinicName`** | `pdf.ts:170` (`write` direto) | 🔴 **não** |
| **`doctorName`** | `pdf.ts:206` (`drawText` direto) | 🔴 **não** |
| **`doctorCrm`** | `pdf.ts:203-206` | 🔴 **não** |
| **`doctorCrmUf`** | `pdf.ts:203-206` | 🔴 **não** |

Medido, emitindo de verdade:

```
🟡 body cirílico          → erro NOSSO   : O texto contém um caractere que não pode ser impresso… "Д" (U+0414)
🟡 patientName cirílico   → erro NOSSO
🟡 patientName ideograma  → erro NOSSO   : … "李" (U+674E)
🔴 clinicName com ≥       → erro CRU DA LIB: WinAnsi cannot encode "≥" (0x2265)
🔴 clinicName cirílico    → erro CRU DA LIB: WinAnsi cannot encode "К" (0x041a)
🔴 clinicName emoji       → erro CRU DA LIB: WinAnsi cannot encode "💊" (0x1f48a)
🔴 doctorName cirílico    → erro CRU DA LIB: WinAnsi cannot encode "Д" (0x0414)
🔴 doctorName ideograma   → erro CRU DA LIB: WinAnsi cannot encode "李" (0x674e)
🔴 doctorName com ≥       → erro CRU DA LIB: WinAnsi cannot encode "≥" (0x2265)
🔴 doctorName emoji       → erro CRU DA LIB: WinAnsi cannot encode "😀" (0x1f600)
🔴 doctorCrm com ideograma→ erro CRU DA LIB
🔴 doctorCrmUf cirílico   → erro CRU DA LIB
```

E o caminho até a tela é o **mesmo** que a 2ª rodada descreveu, intacto:
`documents.ts` fecha com `catch (e) { … error: e.message }` e
`documents-panel.tsx:93` faz `toast.error(res.error)`. ⛔ **A segunda metade da
recomendação da 2ª rodada — "parar de vazar `e.message` para o toast" — não foi
feita.** Qualquer exceção de qualquer camada (Prisma, storage, rede) continua
virando texto de interface.

### Por que é 🔴 e não 🟡

- **É o defeito que o G2 nomeou**, na mesma função, com os mesmos campos que eu
  medi e listei na 2ª rodada (*"clinicName com ≥ → LANÇOU"*, *"doctorName com
  cirílico → LANÇOU"*). O conserto cobriu dois campos dos seis.
- **A falha é total e permanente para quem cai nela.** Um médico cujo `user.name`
  registrado tem um caractere fora do CP1252 **nunca emite documento nenhum** —
  não é uma receita, é a feature inteira, para sempre, até alguém trocar o nome
  dele no banco.
- **A mensagem é um beco.** Ele lê `WinAnsi cannot encode "Д" (0x0414)`, em
  inglês, sobre um caractere que **não está em nada que ele digitou**. Não há
  como agir.
- **A declaração da pendência é mais estreita do que a realidade.** O docblock de
  `prepararTextoParaPdf` diz: *"⛔ NÃO resolve nome de paciente em alfabeto
  não-latino"*. Verdade — mas também não resolve nome de **médico**, nome de
  **clínica**, `crm` e `crmUf`, e nesses quatro a degradação é **pior** (mensagem
  da biblioteca em vez da nossa). Quem ler a pendência acredita que só o nome do
  paciente ficou de fora.

⚠️ **Onde eu concedo**: a alcançabilidade é menor que a do CRLF, que era
universal. Nome de médico ou clínica com emoji é plausível; com alfabeto
não-latino é raro no Brasil. Se o dono quiser rebaixar para 🟡 por probabilidade,
o argumento é legítimo — **o que não é legítimo é a pendência declarada continuar
dizendo que só o nome do paciente está fora.**

### 🟡 H1b — a nossa mensagem é legível, e a instrução dela é inexequível no caso declarado

O prompt pediu para eu conferir se a mensagem chega legível ao médico. **Chega**:
português, nomeia o caractere e dá o code point. Mas ela **não diz de qual campo
o caractere veio**, e a instrução é *"Remova-o ou substitua por um equivalente e
emita novamente"*.

Para o caso que o sprint declarou **aceito e não resolvido** — nome de paciente
em alfabeto não-latino — o médico lê "O texto contém…" , olha o texto que
escreveu, não acha `李` nenhum, e a única saída real (renomear o paciente no
cadastro) não é sugerida em lugar nenhum. **A frase é legível; o conserto que ela
manda fazer é impossível.**

E dois detalhes menores, medidos:

```
U+200B (espaço de largura zero, vem colado de página web) → BLOQUEIA a emissão
   mensagem: … não pode ser impresso no documento: "​" (U+200B)     ← aspas vazias
U+0000, U+0007, U+001B, U+2060, U+061C → idem, caractere invisível entre as aspas
U+00AD (hífen opcional) → PASSA e é desenhado como hífen VISÍVEL no papel
```

O `U+200B` é achado de verdade: invisível na tela do médico, colado por qualquer
`copiar` de página web, e a mensagem mostra aspas vazias. 🔵 sozinho, mas some se
o campo for nomeado.

---

## 🟡 H2 — dois textos são desenhados SEM quebra nenhuma e passam da borda do papel

**É o G1 por um terceiro caminho.** A quebra dentro da palavra entrou em
`write()`. Mas `renderDocumentPdf` tem **três** `drawText` que não passam por
`write()`, e dois deles recebem texto de tamanho livre:

### (a) o cabeçalho de continuação — `pdf.ts:93-98`

```ts
page.drawText(
  prepararTextoParaPdf(`${DOCUMENT_KIND_LABEL[input.kind].toUpperCase()} — continuação · ${input.patientName}`),
  { x: margin, y, size: 9, font, color: muted },
);
```

Saneado, sim; **quebrado, não**. Medido com nome brasileiro real, crescendo parte
a parte, num documento de 4 páginas:

```
 12 partes · nome de 101 chars · fim = 593,1   (papel 595,28)
🔴 13 partes · nome de 109 chars · fim = 624,1  → 28,8pt fora, corta em "…valcanti Wanderley"
🔴 14 partes · nome de 118 chars · fim = 662,7  → 67,4pt fora
🔴     nome de 190 chars        · fim = 976,9  → em CADA página de continuação (3 no doc medido)
```

Zod permite **200** (`packages/contracts/src/patient.ts:46`).

☠️ **A ironia é exata**: o comentário logo acima do `drawText` diz *"Página solta
precisa se identificar: tipo, paciente e que é continuação."* — e é justamente a
identificação do paciente que some do papel, no único lugar onde ela existe para
uma folha avulsa.

### (b) a linha da assinatura — `pdf.ts:206-212`

```ts
page.drawText(`${input.doctorName}${registro}`, { x: margin + width / 4, y: sigY - 14, size: 10, font: bold, … });
```

Nem saneado nem quebrado. `x = 176,82`, HelveticaBold 10pt:

```
  8 partes · nome de 66 chars · fim real = 591,6   (cabe, por 3,7pt)
🔴 9 partes · nome de 74 chars · fim real = 629,6  → 34,3pt fora
```

E o limite do produto para esse campo é **120** caracteres
(`UpdateMyNameSchema`, `packages/contracts/src/user.ts:36`) — **46 caracteres
depois do ponto em que o papel quebra**. No cadastro (`SignupSchema`,
`auth.ts:22`) não há máximo nenhum.

**Por que 🟡 e não 🔴**: nada de conteúdo **clínico** se perde — o corpo, a
posologia e os itens estão todos no papel, e o protocolo aparece em toda folha.
O que se perde é identificação, e os limiares (109 e 74 caracteres) são altos.
Mas é **permanente** (D56 + invariante 6) e é o mesmo tipo de tinta fora da folha
que o sprint acabou de fechar no `write()`.

⛔ **Não consertei** — é reporte. **Dono**: `fullstack-developer`. ⚠️ A correção
não é encurtar a fonte: é fazer os dois textos passarem pelo mesmo caminho de
quebra que o `body` já tem (ou truncar com reticências, que para identificação é
aceitável e para receita não seria).

---

## 🟡 H3 — a trava nova é geral na REGRA e específica no INSUMO

O prompt perguntou se a regra *"nenhum glifo passa da borda do papel, em altura
nenhuma"* é geral de verdade. **A regra é boa. A prova dela é que ela pega
coisa que eu não esperava** — conferi que uma base longa em `NEXT_PUBLIC_APP_URL`
(60 chars de domínio) põe a URL do rodapé a `x=514,1`, dentro da coluna do QR, e
o predicado `invadeQr` acusaria. Isso é mérito.

O buraco não está na regra: está em **onde ela roda e com o que**.

**(a) 2 casos de 29 aplicam a regra, e os dois usam a MESMA fixture.**

```
ocorrências de 595.28 no arquivo de teste : 3
casos it() que aplicam a regra de borda   : 2 de 29
```

`entradaValida()` **fixa** `clinicName`, `doctorName` e `patientName` em valores
curtos, e os dois casos só variam o `body`. Ou seja: a regra guarda **um eixo de
entrada**. Provei rodando a regra do projeto, verbatim, contra o **mesmo corpo**
da fixture, mudando só o nome:

```
🟢 passa      · fixture do projeto (nomes curtos)         · glifos=140 · falhas=0
🔴 REPROVARIA · MESMO corpo + paciente de 190 chars       · glifos=142 · falhas=3
```

☠️ **E a suíte está VERDE no `6ce1d11` com o H2 vivo** — 55/55. A trava não é
falsa; ela simplesmente nunca é apresentada à entrada que quebra.

**(b) o aferidor mede tudo com Helvetica REGULAR, inclusive a linha em NEGRITO.**

`const helvetica = await aferidor.embedFont(StandardFonts.Helvetica)` é a única
fonte embutida, e a linha da assinatura é HelveticaBold 10pt. Subestimação
medida: **5,2%**. Faixa cega, medida por render:

```
nome de médico de 58 chars:
  fim REAL (bold)          = 602,6   → 🔴 passa do papel (595,28)
  fim que a trava lê (reg.) = 572,7   → 🟢 a trava NÃO acusa
```

É a mesma família do erro que a própria suíte já documenta duas vezes ("errado
sobre o texto que media"), aplicada agora à **fonte** em vez do tamanho.

**(c) o caso do G1 (linha 670) não tem guarda de laço vazio nem borda esquerda.**

```
guarda "posicoes.length > 0" ? NÃO — laço sobre array vazio passa verde
confere x >= 0 (borda esquerda)? NÃO   (o caso do F1 confere; este não)
```

O caso do F1 tem `expect(posicoes.length).toBeGreaterThan(50)`. O do G1 não tem
nada — se o extrator um dia parar de casar (uma versão do `pdf-lib` que mude o
formato do operador, por exemplo), os quatro gatilhos passam **sem executar
asserção nenhuma**. É a armadilha do `AGENTS.md` sobre asserção que não roda, a
mesma que matou a faixa `[55,90]`, plantada ao lado do conserto dela.

**(d) "em altura nenhuma" é meia verdade: só a borda de BAIXO é asseverada.**

```
borda superior (y + size <= 841.89) asseverada? NÃO
```

⚠️ **Declaro honestamente que isto NÃO é defeito vivo**: `y` começa em 785,89 e
só decresce, então nada alcança o topo hoje. É a **afirmação** que é mais larga
que a asserção, e é a afirmação que a próxima sessão vai ler.

**(e) 🔵 `retanguloDoQr` pega a PRIMEIRA imagem do arquivo.**
`ops.indexOf(" Do")`. Medi de 1 a 7 páginas e há sempre exatamente **uma**
ocorrência, com as 4 matrizes compostas certas:

```
1 pg · 2 pgs · 4 pgs · 7 pgs → " Do"=1 · matrizes=4 · QR=[475,28..539,28 · 28,00..92,00] · lado 64,00
```

A composição da cadeia `cm` está **correta e robusta à paginação** — é a melhor
peça de instrumentação deste sprint. O 🔵 é latente: no dia em que entrar um
logotipo em PNG na primeira página, `indexOf` devolve o retângulo dele e o QR
deixa de ser guardado, em silêncio.

---

## 🟡 H4 — a tela de erro cobre DUAS rotas e afirma, para a segunda, um papel que o leitor não tem

**A redação nova passa na régua do G4 para a rota que a motivou.** Contra
`/verificar/[protocolo]`, ela não afirma que o documento existe como válido, não
promete que a falha é temporária e não diz nada sobre assinatura. O `digest`
substitui o `error.message`. Isso está certo, e a lição virou docblock.

Só que o arquivo cobre o **grupo inteiro**, e o docblock diz isso na primeira
linha: *"Estado de ERRO das rotas públicas — `(public)/p/[token]` e
`(public)/verificar/[protocolo]`"*. Confirmei o inventário: não há `error.tsx`
mais fundo em nenhuma das duas.

E `/p/[token]` é outra coisa. O `page.tsx` dela declara:

> *"Página do paciente: NUNCA indexar (link privado com PHI atrás de 2º fator)."*

Quem cai ali é o **paciente**, que abriu um link recebido por mensagem. Ele não
tem papel na mão, não tem código de verificação e o que ele ia ver pode não ser
um documento (o escopo do compartilhamento vai até prontuário). A tela diz a ele:

> *"Não conseguimos consultar **este documento** agora."*
> *"…a conferência pode ser feita diretamente com a clínica que emitiu o
> documento — o nome dela e **o código de verificação estão impressos no
> papel**."*

**É a mesma classe do B432 e do G4**: afirmar um fato que a tela não pode saber —
só que a afirmação migrou da *validade do documento* para a *situação do leitor*.
Para metade dos leitores desta tela, ela manda procurar um papel que não existe.

🔵 **E não há trava nenhuma**: conferi que **nenhum teste do repositório importa
`app/(public)/error.tsx`**. O arquivo que nasceu de um achado 🔴 e foi reescrito
por outro achado 🔴 não tem um caso sequer. A próxima edição de copy é livre.

⛔ **Não consertei.** **Dono**: `fullstack-developer`. A saída barata é a tela
falar do que ela sabe (*"não foi possível carregar esta página"*) e deixar a
instrução específica de papel para a rota que tem papel — ou um `error.tsx`
próprio em `verificar/`.

---

## 🟡 F3 — CONTINUA ABERTO, e desta vez com resposta à pergunta "existe trava possível?"

Reconfirmado. `randomBytes(5)` + `sha256`, 1.000 amostras, contra os **sete**
casos do `AC-3.1.4`:

```
1. distintos                     ✅
2. comprimento fixo 26           ✅
3. nenhum é sucessor/prefixo     ✅
4. distribuição por posição      ✅  (mínimo 32 de 32 nas 25 posições · 26ª = 8)
5. trava ESTRUTURAL              ✅  ← com os comentários tirados, como o projeto faz (test:339)
6. aridade zero                  ✅
7. alfabeto sem I/L/O/U          ✅
⇒ 7 de 7 VERDES · entropia real 40 bits (1,1e12) · declarada 128 (3,4e38)
```

☠️ A distribuição fica **perfeita** — 32 de 32 em todas as 25 posições — sobre um
gerador de 1,1×10¹² de espaço, porque hash é exatamente a máquina de fazer 40
bits parecerem uniformes. E o caso 5 passa porque a substituição **usa mesmo**
`randomBytes` de `node:crypto`, só que cinco bytes.

E medi mais uma coisa que fecha o assunto da localização da trava:

```
BYTES_DE_ENTROPIA é exportado de pdf-medical.ts? NÃO
```

Ou seja: **hoje não dá nem para assertar a constante de fora do módulo.**

### A resposta: existe trava possível, e não é revisão de código

O prompt perguntou. Minha resposta é **sim**, e o próprio projeto já tem o molde:
o caso 5 lê `lib/pdf-medical.ts`, tira os comentários e afere o **fonte**. A
entropia não é observável na saída — isso é verdade e nenhuma prova estatística
vai resolver — mas a **origem** é, e é exatamente onde a decisão mora. Três
asserções no mesmo estilo do caso 5 matam a substituição que eu construí:

1. o fonte contém `BYTES_DE_ENTROPIA = 16` (ou o valor é lido e `× 8 >= 128`);
2. o argumento de `randomBytes(` é `BYTES_DE_ENTROPIA`, não um literal — senão
   trocar `randomBytes(BYTES_DE_ENTROPIA)` por `randomBytes(5)` passa com a
   constante intacta;
3. **não existe `createHash` no caminho entre o CSPRNG e o codificador.** Esta é
   a que mata a minha substituição: esticar 5 bytes em 16 exige hash, e este
   módulo não tem razão legítima nenhuma para hashear.

Nenhuma delas prova "128 bits" no sentido matemático, e eu não vou dizer que
provam. O que elas fazem é o que a pergunta do `AGENTS.md` cobra: **hoje, apagar
a decisão (`16` → `5`) não reprova nenhum caso; com essas três, reprova.**
Revisão de código continua sendo a segunda linha — mas *"nada mede bits"* não
precisa continuar verdade.

**Dono**: `fullstack-developer`.

---

## ⚪ G5 — fechado por decisão do dono, e o vizinho dele segue aberto

A linha *"Documento emitido eletronicamente pela Zyma, conforme Resolução CFM nº
2.381/2024."* (`pdf.ts:214`) **fica**, pela decisão de 26/08: ela afirma
**emissão**, não assinatura, e emissão é fato consumado no instante em que é
escrita. Concordo com a leitura e retiro o achado.

⚠️ **O do prontuário é outro caso e continua aberto**, como o prompt registra.
Nota de localização: ele **não está mais na linha 441** — está em
`apps/web/lib/pdf.ts:486`, dentro de `renderProntuarioPdf`:

```
"Registro eletrônico Zyma · Resolução CFM nº 1.821/2007 · página N de M"
```

Inalterado neste commit. ⛔ Continuo sem opinar sobre a norma — isso é leitura
jurídica. O que meço é a forma, e ela é a mesma: incondicional, na geração,
permanente. **Dono**: dono do produto.

---

## O que reconferi, e continua de pé

```
suíte do sprint (4 arquivos)   : 55/55 verdes
  verificacao-protocolo-e-pdf  : 29
  verificacao-rota-publica     : 16
  verificacao-pdf-imutavel     :  5
  verificacao-emissao          :  5
suíte de banco RUN_DB_TESTS=1  : 27 arquivos, 252/252 · SEIS rodadas seguidas
```

⚠️ **A leitura de 244+8 pulados NÃO se reproduziu.** Rodei **seis** vezes
seguidas contra o `6ce1d11` e as seis deram `27 passed (27)` / `252 passed
(252)`. Somando com as três rodadas anteriores do dono, são **nove** execuções
sem reprodução. ⛔ Isso **não** encerra o assunto — o `AGENTS.md` já registra que
suíte que alterna de contagem não é flake até prova, e a direção do dano aqui é a
pior possível: 8 casos pulados em silêncio é um gate verde sobre o que ninguém
executou (é a forma do B424). Registro como **não reproduzido em 9**, não como
resolvido.

Servindo, sem cookie, só GET:

```
/verificar/GATE3R3AAAAAAAAAAAAAAAAAAA  → 404   Cache-Control: no-cache, must-revalidate
/verificar/<minúsculo>                 → 404   (F4 segue aberto: case-sensitive)
/verificar/%20%20%20                   → 404   no-cache
/verificar/AAAA%00BBBB1111222233334D   → 404   no-cache
/p/inexistente123                      → 200   (a outra rota pública segue viva)
```

**G6 remedido**, com a URL agora lida do rodapé real:

```
http://localhost:3000               → URL termina em x=283,5   (rótulo "Página N de M" em 376)
https://dashboard.zymaclinic.com.br → x=336,0   → folga 40,0pt
preview da Vercel (67 chars)        → x=437,2   → 🔴 sobrepõe o rótulo
domínio de 60 chars                 → x=514,1   → entra na coluna do QR (475,28)
```

Segue 🔵: em produção há folga e PDF de preview não circula. O que mudou é que
**a trava nova pegaria** o caso do domínio de 60 chars, pelo predicado `invadeQr`.

**Continuam abertos e inalterados**: F4 (protocolo case-sensitive), F5 (`NUL` no
helper), F6 (transação antes de validar a forma — **B431**), F7 (escrita anônima
em silêncio), F8 (3 rotas internas no payload RSC).

## ⚠️ Duas retratações, porque gate que esconde o próprio erro não é gate

**1. Reportei dois "buracos" do saneador que eram sonda minha.** A varredura
acusou `U+000A` e `U+000D` como "passam pelo saneador e a fonte recusa". Falso: a
minha sonda mandava a string direto ao `drawText`, e o produto **não faz isso** —
`write()` faz `str.split("\n")` antes de desenhar, então `\n` nunca chega à
fonte. Era asserção sobre o objeto errado, de novo, e teria virado um 🔴 contra
código correto. Corrigido antes de entrar no relatório: **BURACOS = 0**.

**2. Meus primeiros limiares de nome estavam inflados.** Medi o estouro do
cabeçalho de continuação repetindo o caractere `"n"` e cheguei a **87
caracteres**. Está errado como medida de produto: nome real tem espaços (0,278em)
e minúsculas estreitas, e a média por caractere despenca. Refeito com nome
brasileiro real crescendo parte a parte, o limiar verdadeiro é **109**. Os
números que estão na seção H2 são os segundos. ⚠️ A lição é a mesma do
`widthOfTextAtSize` que a suíte já documenta: **caractere sintético não mede
texto humano.**

---

## Veredito da 3ª rodada

# 🔴 REPROVA

**Contra o commit `6ce1d11`, árvore limpa nas duas pontas, com os dez alvos
conferidos `PRISTINO` depois de todas as medições.**

Os dois consertos maiores estão **certos e bem medidos**. O **G1 fechou de
verdade**: pus contra ele os meus quatro gatilhos e mais catorze, incluindo a
palavra exatamente da largura da coluna, a que quebra no limite da página e o
token de 900 caracteres caindo na virada da folha — nada do `body` sai do papel,
em nenhum dos 16 casos, em 1 ou 2 páginas. O **saneamento do texto é completo no
eixo que ele cobre**: 12.295 code points varridos, 256 aceitos e todos
desenháveis, 12.039 recusados com erro nosso — zero buracos de caractere. E a
instrumentação nova (retângulo do QR composto da cadeia `cm`) é sólida de 1 a 7
páginas e é a melhor peça deste sprint.

O bloqueio é que **o conserto do G2 parou na metade da superfície**, e que o
padrão que produziu o G1 se repete em dois lugares que o `write()` não alcança:

1. **H1 🔴** — `clinicName`, `doctorName`, `doctorCrm` e `doctorCrmUf` continuam
   crus. Um médico cujo nome registrado tenha um caractere fora do CP1252 não
   emite documento nenhum, para sempre, e lê `WinAnsi cannot encode "Д"
   (0x0414)` sobre um caractere que não está em nada que ele digitou. A pendência
   declarada no docblock cita só o nome do paciente e é mais estreita que o
   defeito. E `e.message` continua indo cru para o `toast`.
2. **H2 🟡** — o cabeçalho de continuação e a linha da assinatura são desenhados
   sem quebra nenhuma e passam da borda do papel a partir de 109 e 74 caracteres
   de nome, com os limites do produto em 200 e 120.
3. **H3 🟡** — e a trava nova fica **verde** sobre o H2, porque a regra dela é
   geral mas roda em 2 de 29 casos, os dois com a mesma fixture de nomes curtos.
   Somando: mede negrito com métrica regular (5,2% de faixa cega), não guarda o
   laço vazio, não confere a borda esquerda no caso do G1 e não confere a borda
   de cima em nenhum.
4. **H4 🟡** — a tela de erro pública, correta para `/verificar`, manda o
   paciente que abriu `/p/[token]` conferir um código impresso num papel que ele
   não tem. É o G4 outra vez, migrado da validade do documento para a situação do
   leitor — e o arquivo não tem um único teste.
5. **F3 🟡** — continua aberto e reconfirmado: 7 de 7 casos verdes sobre 40 bits.

**Para reabrir o gate**, na ordem:

1. **H1**: sanear os quatro campos que faltam (ou sanear no ponto único de
   entrada do gerador) e nomear o CAMPO na mensagem; corrigir a pendência
   declarada, que hoje cita só o nome do paciente; e parar de devolver
   `e.message` ao `toast`.
2. **H2**: fazer o cabeçalho de continuação e a linha da assinatura passarem pelo
   mesmo caminho de quebra do corpo.
3. **H3**: a regra de borda precisa de **entrada variável**, não de mais casos —
   um caso parametrizado que varra nome de paciente, nome de médico e nome de
   clínica nos limites do Zod (200 / 120 / 200) fecha o H2 e o que vier depois.
   Junto: embutir `HelveticaBold` no aferidor, guardar o laço vazio, e ou
   asseverar a borda de cima ou parar de escrever "em altura nenhuma".
4. **H4**: a tela falar do que sabe, ou um `error.tsx` próprio para `verificar/`.
   E um teste — qualquer um.
5. **F3**: as três asserções estruturais em `pdf-medical.ts` descritas acima.

⚠️ **O que esta rodada NÃO cobriu**, e ninguém deve ler como coberto:

- **O QR continua sem ser rasterizado nem escaneado.** Provei geometria: nada de
  tinta entra no retângulo dele em nenhum dos 18 gatilhos. Que um leitor real
  funcione segue sendo o `AC-3.2.3:manual`, e mantenho o alerta das duas rodadas
  anteriores — **escaneie um documento de várias páginas**, não o curto.
- **Não encenei queda de banco.** O H4 é achado de texto e de inventário de
  rotas, provado por leitura do JSX e do `page.tsx` de `/p/`. Fechar por execução
  exige apontar a env do banco para uma porta morta.
- **Não semeei o banco e não escrevi nada nele.** Nenhum achado precisou.
- **Não medi o `/p/[token]` servindo além do status 200.** Confirmei que a rota
  vive; não exercitei o 2º fator nem o conteúdo dela.
- **A alcançabilidade do H1 é argumento, não medição.** Medi que os quatro campos
  quebram e com qual mensagem; quantos médicos têm nome fora do CP1252 é dado que
  o gate não tem.

---

# 4ª rodada — reteste

> ⚠️ **Bloco colado pelo orquestrador da sessão.** O agente produziu o relatório
> integralmente; o harness dele proíbe gravar `.md`.
>
> Rodada em 27/08/2026 · branch `fix/icp-s3-n03-e-residuo` · **ancorada no commit
> `5f9fc1e`**, árvore **limpa no início e no fim**.
>
> Objeto: confirmar contra o HEAD os achados das três rodadas, e atacar o
> **caminho de erro**, reescrito duas vezes desde o `6ce1d11`.

## Bracket de integridade (fechado)

Onze arquivos conferidos por `git hash-object` contra o `5f9fc1e` **depois** de todas as
medições — todos `PRISTINO`. Três mutações aplicadas e revertidas; duas sondas efêmeras
apagadas por controle que **exige o conteúdo** antes do `rm`. ⛔ Não subi servidor, não
toquei no banco.

**Contagem coletada** (parte da leitura, não rodapé): `apps/web` = 117 arquivos e 1212 casos
com as sondas dentro; sem elas, as 9 suítes do sprint dão **125/125**, idêntico à linha de
base.

## Resumo

| # | o que era | veredito contra o `5f9fc1e` |
|---|---|---|
| **H1** 🔴 | 4 campos crus + `e.message` no toast | 🟢 **FECHADO** |
| **H1b** 🟡 | a mensagem não dizia de qual campo | 🟢 **FECHADO** |
| **H2** 🟡 | cabeçalho de continuação e assinatura sem quebra | 🟢 **FECHADO** — 8 casos nos tetos do Zod, **0 tinta fora** |
| **H3** 🟡 | trava geral na regra, específica no insumo | 🟡 **PARCIAL** — (c) aberto → **R3** |
| **H4** 🟡 | a tela mandava o paciente conferir papel | 🟢 **FECHADO** — 7 casos, onde não havia nenhum |
| **F3** 🟡 | 7/7 verdes sobre 40 bits | 🟢 **FECHADO** — a mesma substituição agora **mata 4 casos** |
| **Ataque 1** S3 fora do ar | era o V3 | 🟢 frase acionável **e** alarme aceso |
| **Ataque 2** Prisma recusa a escrita | era o V2 | 🟢 nome do paciente não atravessa |
| **Ataque 3** o transporte perde diagnóstico? | — | 🟢 não perde o que importa; 2 resíduos 🔵 |
| **Ataque 4** a emissão é atômica? | — | 🔴 **NÃO É** → **R1**, **R2** |
| **R4** 🟡 | — | **novo**: a segunda porta para o Sentry não passa pelo `safeErrorForTransport` |
| **F4 · F5 · F6/B431 · F7 · F8** | abertos | ⚠️ inalterados |

## 🟢 Os quatro ataques ao caminho de erro reescrito

### 1. S3 fora do ar — frase acionável **e** alarme?

**Sim, nas duas metades.** O V3 está fechado.

```
StorageError(storage.failed) < CredentialsProviderError
  toast   : "Não foi possível gerar o documento agora. Tente de novo; se repetir,
             fale com o suporte da Zyma."          <- genérica, sem vocabulário de infra
  alarme  : 1 captura no Sentry
  log     : erro ORIGINAL, com a `cause` inteira   <- o diagnóstico ficou

StorageConfigError(storage.unconfigured)
  toast   : "A emissão de documentos está indisponível nesta clínica. Não adianta
             tentar de novo agora — fale com o suporte da Zyma."
  env na tela? false            <- a frase dedicada SAI, e não cita variável nenhuma

TextoNaoImprimivelError(pdf.texto_nao_imprimivel)
  alarme  : 0                   <- recusa não é alarme, e o log tem linha PRÓPRIA
```

⚠️ **Correção de rumo registrada, e quase virou 🔴 falso.** Na 1ª execução medi
`FALHA_GENERICA` para o `StorageConfigError` e ia reportar que a frase dedicada nunca sai.
Era defeito do instrumento: construí o erro com um `await import("@repo/core")` **fora** do
registro de módulos que o `vi.resetModules()` cria, então `instanceof DomainError` era falso
dentro da action. **Terceira vez nesta sessão** que a classe dominante do repositório aparece.

### 2. Prisma recusando a escrita

**O V2 está fechado no canal que ele mediu.** Fixture gerada do `data` REAL que a action
mandou ao `create`, nunca de literal:

```
título montado          : "Receita de Maria Aparecida da Conceicao Goncalves"
nome no Sentry?         : false
mensagem que atravessou : "falha ao emitir documento [PrismaClientValidationError]"
stack que atravessou    : só os quadros `at ...`
nome no LOG do servidor : true   <- de propósito: é a nossa infraestrutura
```

### 3. O transporte perde diagnóstico? **Não perde o que importa.**

Onze famílias medidas. Rede `ECONNREFUSED`, S3 sem credencial, `AccessDenied` (403),
`NoSuchBucket` (404), QStash 500, Prisma `P2002` — todos chegam identificáveis. A classe do
erro do driver AWS **é** o código, então 403 e 404 continuam distinguíveis. Dois 🔵 em R5.

### 4. A emissão é atômica? — **não é**. Ver R1 e R2.

## 🔴 R1 — o documento FICA, e o médico lê "tente de novo"

**Onde**: `apps/web/lib/actions/documents.ts:153-155`.

A transação de `document.create` + `auditLog.create` **comita na linha 151**. Depois dela,
ainda dentro do mesmo `try`, vêm `storage.getDownloadUrl(key, 900)` (153) e
`revalidatePath(...)` (154). Qualquer exceção ali cai no `catch`, que não sabe que a escrita
já aconteceu.

Medido, com `getDownloadUrl` recusando:

```
linha Document criada     : 1        <- COMITADA
auditLog "document.issued": 1        <- COMITADO
protocolo gravado         : CNT6P1VVDKMPDK717VFQQ2XVWM   <- já verificável na rota pública
toast ao médico           : "Não foi possível gerar o documento agora. Tente de novo..."
alarme                    : 1, com a frase "falha ao emitir documento"
log do servidor           : "falha ao emitir documento"
```

**Três afirmações falsas no mesmo caminho**: o toast diz que não foi possível, o log diz que
falhou e o alarme diz que falhou — e o documento foi emitido, auditado e já responde na rota
pública anônima.

**E a instrução do toast é a parte cara.** O painel faz `toast.error(res.error)` e **retorna
sem `router.refresh()`** — o médico nem vê o documento aparecer na lista. Ele clica de novo:

```
linhas gravadas   : 2
protocolos        : ['BTNCRXDFNV8PWXAK6PRQEGPWMW', '7S5NHP3VG3Q3JE23G4PE9N21N0']
protocolos iguais?: false      <- duas receitas VÁLIDAS e verificáveis
```

**Por que 🔴 neste projeto:**

- **É a classe do B432** — só que a afirmação falsa não está no papel, está no toast, no log
  e no alerta, os três de uma vez.
- **O estrago é permanente.** Não existe caminho de exclusão de `Document` no produto. Pela
  D56 não há backfill e pela invariante 6 o PDF assinado não se reescreve.
- **O artefato sai do prédio**: duas prescrições com protocolos diferentes, ambas conferíveis
  por qualquer farmacêutico, sobre o mesmo ato clínico.
- **Não há teste nenhum**: o dublê **sempre** devolve `{ url: "https://x/y.pdf" }`. A janela
  pós-commit nunca foi exercitada.
- **A SPEC não tem caso alternativo para ela.**

⚠️ **Onde eu concedo**: a **alcançabilidade é baixa**. `getDownloadUrl` é presign do S3 —
assinatura local — e só toca a rede se o provedor de credencial precisar renovar. **Se o dono
quiser rebaixar para 🟡 por probabilidade, o argumento é legítimo.** O que não é legítimo é
fechar o sprint sem o teste.

**Correção pronta**, em ordem de custo: (1) tirar `getDownloadUrl` e `revalidatePath` de dentro
do `try` da escrita — falha de URL vira `{ ok: true }` sem `url`, e o painel abre a lista;
(2) `try/catch` próprio no bloco pós-commit, com frase que **não** diga "falha ao emitir";
(3) a trava, escrita sobre a **propriedade** — *não existe entrada em que a linha seja gravada
e o médico leia uma frase de falha*.

## 🟡 R2 — o PDF sobe antes da linha, e quando a linha falha ele fica

**Onde**: `documents.ts:126` (`putObject`) versus `:128-151` (a transação).

```
putObject    : 1  documents/org_1/pac_1/receita-....pdf
deleteObject : 0
linha criada : 0  (o create lançou)
```

O PDF — com nome completo do paciente, posologia e CRM — **fica no bucket, e nenhuma linha o
referencia**. `deleteObject` existe no adapter e é usado por `clinical-export`, `financeiro`,
`imported-records` e os dois workers; **não** por `documents.ts`.

**Por que 🟡**: o objeto é PHI que nenhum inventário alcança. Num produto de saúde a rotina de
exclusão vai existir, e vai varrer a tabela `Document`.

## 🟡 R3 — a régua de borda continua verde sobre medição vazia

Item (c) do H3, consertado **num arquivo e não no irmão**. Mutando o extrator de cada um para
uma regex que não casa nada:

```
pdf-geometria-do-papel.test.ts      (tem TRÊS âncoras anti-vácuo)
   extrator cego ->  7 de 9 REPROVAM        controle positivo
verificacao-protocolo-e-pdf.test.ts (conferirDentroDoPapel NÃO tem âncora)
   extrator cego -> 38 de 39 PASSAM
```

`conferirDentroDoPapel` itera sobre `posicoesDeTexto(bytes)` sem conferir que ela devolveu
algo — e é ela que guarda os casos que fecharam T2, T3/T4 e o prontuário. **Correção**: as
mesmas três âncoras do arquivo irmão. Três linhas.

## 🟡 R4 — existe uma SEGUNDA porta para o Sentry

**Onde**: `apps/web/instrumentation.ts` — `export const onRequestError = Sentry.captureRequestError;`

O conserto do V2 cobriu os 18 `captureIssue`. Mas **toda exceção não capturada de Server Action
ou Server Component** vai ao Sentry pelo gancho do framework, com o erro **cru**, passando só
por `beforeSend`.

```
protocolo sobrevive? false        <- o padrão Crockford redige
NOME sobrevive?      true
value pós-scrub: Invalid `prisma.document.create()` invocation: { data: {
   title: "Receita de Maria Aparecida da Conceicao Goncalves",
   verificationProtocol: "[protocolo]" } }
```

⚠️ **Alcance**: é propriedade **pré-existente e do app inteiro**. O que este sprint mudou foi o
contexto: agora existe uma decisão escrita ("o erro vai reduzido para o terceiro") que vale
numa porta e não na outra, e o próximo a ler o docblock vai acreditar que vale nas duas.

**Correção**: (1) envolver o `onRequestError`; **ou** (2) fazer `scrubSentryEvent` recusar
`exception.values[].value` que case a forma do eco do Prisma (`Invalid \`...\` invocation`).
**Dono**: `security-auditor`. ⚠️ **Não entra neste veredito** — reportado como convergente.

## 🔵 R5 · R6

- **R5a** — `PrismaClientInitializationError` guarda o código em `errorCode`, não em `code`,
  então o `P1001` não atravessa. A classe ainda diz "Initialization".
- **R5b** — para `throw` que não é `Error`, o stack aponta para `scrub.ts:376`; o Sentry agrupa
  por stack, então todo não-`Error` dos 18 call-sites colapsa numa issue só.
- **R6** — a asserção de borda superior usa a linha de base, não o topo da tinta. ⚠️ **Declaro
  que NÃO é defeito vivo**: `maiorTopo = 805,9` em oito casos.

## O que fechou

### 🟢 H1/H1b — o conserto foi de CLASSE

`renderDocumentPdf` abre com `prepararCamposDeTexto(entrada, ROTULOS_DO_DOCUMENTO)`: a decisão
acontece **uma vez, sobre a entrada inteira**, antes de qualquer `drawText` existir. O tipo
`RotulosDeCampo<T>` **obriga pelo compilador** um rótulo para cada campo de texto — inclusive
um acrescentado amanhã.

### 🟢 H2 — oito casos, `0` tinta fora

Paciente 200 (teto do Zod), médico 120, clínica 200, 1 e 2 páginas: `menorX = 56,0`,
`menorY = 28,0`, `maiorTopo = 805,9`. A ironia do H2a está desfeita: num documento de 2
páginas com paciente de 198 caracteres, a última parte do nome **está no papel**.

### 🟢 F3 — a prova é a substituição do próprio gate morrendo

Refeita a substituição de 40 bits que passava 7 de 7:

```
🔴 4 casos REPROVAM
diagnóstico: "o byte 5 do CSPRNG não chega ao protocolo: os valores 0x0 e 0x1
              produziram o MESMO 'X4GG31A5ADK7Z3QP77EMT8XT9R'"
```

☠️ E note **o que a trava nova NÃO faz**: não exige `randomBytes(CONSTANTE)`, não proíbe
`createHash`, não olha o fonte. Afirma a **propriedade**.

## Veredito da 4ª rodada

# 🔴 REPROVA

⚠️ **De natureza diferente dos três anteriores.** **Tudo que as rodadas 1 a 3 bloquearam está
fechado**, e bem fechado. **Os quatro ataques priorizados voltaram todos limpos.**

O bloqueio é **uma janela que ninguém tinha olhado**, e é a única do fluxo em que o produto
**mente para o médico**: R1 🔴 (a emissão não é atômica) · R2 🟡 (PDF órfão no bucket) ·
R3 🟡 (régua verde sobre medição vazia) · R4 🟡 (segunda porta ao Sentry, de outro chapéu).

⚠️ **O que esta rodada NÃO cobriu**: não subi servidor · não toquei no banco (os dublês provam
a ORDEM das chamadas e o que o `catch` faz, não o comportamento transacional do Postgres) · o
QR continua sem ser rasterizado nem escaneado · **a alcançabilidade do R1 é argumento, não
medição**.

## ⚠️ Uma retratação

**O extrator de content stream devolveu ZERO glifos na primeira execução**, e as âncoras
anti-vácuo o pegaram (`expected 0 to be greater than 20`). Sem elas, teria reportado "H2
fechado, 0 tinta fora" sobre uma medição que não mediu nada — **o veredito certo pela razão
errada**, que é a forma mais difícil de perceber. Causa: o pdf-lib grava o content stream
comprimido em Flate. Segunda vez nesta rodada que "confira o instrumento" mudou uma medida.

---

# `testar-sistema:falhas` — 5ª rodada

> ⚠️ **Bloco colado pelo orquestrador.** Mesmo motivo.

**Ancorada no HEAD `5885e51`.** Escopo fechado nas três camadas do `747014e`.

## Bracket de integridade (fechado)

Sete arquivos conferidos por `git hash-object` **depois** de todas as medições —
todos `PRISTINO`. ⛔ Não subi servidor, não toquei no banco, não usei a porta 3009.
Cinco sondas efêmeras criadas e apagadas.

⚠️ **F9 pela terceira rodada seguida**: a árvore já vinha com
` M docs/specs/SPEC-ICP-CERTILLION.json` (a escrita do `evaluator`, não commitada)
quando o gate começou. Não é dele e não foi tocada.

## Resumo

| # | pergunta | veredito |
|---|---|---|
| **Ataque 1** | a trava do R1 tem ponto de falha que não indexa? | 🟡 **TEM — o COMMIT** → **R5** |
| **Ataque 2** | a limpeza do R2 pode piorar a falha? | 🟢 não mascara (medido) · 🔵 duas rejeições soltas |
| **Ataque 3** | atômica em CONCORRÊNCIA? | 🟢 sem colisão em 40 pares · 🔵 chave sem entropia |
| **Ataque 4** | o estado "gravado sem URL" é honesto? | 🟡 **a frase é honesta; o REMÉDIO morre calado** → **R6** |
| **R1** | a emissão mentia | 🟢 **FECHADO** — 5 bordas varridas, painel recarrega |
| **R2** | PDF órfão | 🟢 **FECHADO** — não-mascaramento medido |
| **R3** | régua sobre medição vazia | 🟢 **FECHADO** — extrator cego reprova **5 de 39** |
| **R4** | 2ª porta ao Sentry | 🟢 **FECHADO** nas 5 formas reais do eco |
| **H1·H1b·H2·H4·F3** | fechados na 4ª | 🟢 inalterados — arquivos byte a byte idênticos |
| **F4·F5·F6/B431·F7·F8** | abertos por decisão do dono | ⚠️ inalterados |

## 🟡 R5 — a trava varre 5 bordas, e o COMMIT não é nenhuma delas

```
bordas indexadas: 5
  #0 db.patient.findUnique   #1 storage.putObject   #2 db.document.create
  #3 db.auditLog.create      #4 storage.getDownloadUrl
```

☠️ **O furo não é o que o docblock declara.** Ele avisa que "um passo novo que chame
módulo ainda não dublado não ganha índice" — e `@repo/db` **está** dublado. O que
falta é um **modo de falha** de uma borda dublada: o `withTenant` da bancada empurra
as linhas depois de `await fn(tx)` e **nunca lança dali em diante**. O estado "o
COMMIT foi emitido e a resposta não voltou" é **irrepresentável na bancada**.

E o `withTenant` real é transação **interativa** (`packages/db/src/tenant.ts:57-63`).
O COMMIT sai **depois** de o callback resolver:

```
linhas COMITADAS : 1
protocolo gravado: N7FH6JTPE6PW1B4FQ9FDP3NS20   <- já responde na rota pública
objetos no bucket: []                           <- ☠️ o PDF foi APAGADO
res.ok           : false
o médico lê      : "Não foi possível gerar o documento agora. Tente de novo..."
```

**É o R1 inteiro de volta — mais o PDF destruído.** O painel, no ramo `!res.ok`, faz
`toast.error` e retorna sem `router.refresh()`.

☠️ **É a premissa da D74 que está errada, não a implementação dela.** A decisão diz
*"a linha não chegou a nascer"*. O código **deduz** isso de "a transação lançou" — e
para transação interativa a dedução não vale. O `deleteObject` transformou um órfão
**recuperável** num documento **irrecuperável**.

**Controle positivo**: quando o rollback é honesto, o comportamento é o certo
(`linhas 0 · bucket [] · ok false`).

**Correção**: verificar em vez de deduzir — `verificationProtocol` já é `UNIQUE`,
então a checagem é um índice. Se a linha existe, **não apagar** e tratar como
`{ ok: true }` sem `url`.
⚠️ **A decisão que sobra é do dono**: se a própria consulta de verificação falhar,
qual é o default? Órfão é recuperável; PDF apagado de documento vivo não é. **A D74
escolheu o default oposto.**

⚠️ **Onde o gate concede**: a **consequência** está medida, o **gatilho** é argumento
— não encenou queda de conexão contra Postgres real.

## 🟡 R6 — o aviso é honesto e prescreve um botão morto

A frase **passa** no teste do B432: *"Documento gerado"* é verdade no instante em que
é escrita (a action só devolve `ok` depois do commit), a lista recarrega, o diálogo
fecha. Essa metade está bem fechada.

☠️ **O problema é a segunda oração.** O remédio prescrito — *"baixe pela lista"* —
chama `getDocumentUrl` (`documents.ts:414-440`), que usa **a mesma borda** e **não tem
`try/catch`**:

```
servidor: getDocumentUrl REJEITA · alarme aceso: 0
tela:     toasts lidos: 0 · window.open: [] · botão não muda de estado
```

**Zero toasts. Nada acontece.** E é exatamente o estado em que a instrução é dada.
⚠️ `getDocumentUrl` sem `try/catch` é **pré-existente**; o que o `747014e` acrescenta
é uma frase que encaminha o médico para esse caminho morto no momento em que ele está
morto.

## 🟢 O que resistiu

**Ataque 2** — com o canal de alarme falhando junto, o erro original ainda vence.
🔵 duas rejeições não tratadas medidas (`void captureIssue` sem `.catch`).

**Ataque 3** — 40 pares concorrentes: **0 colisões de chave**; delta mediano 2 ms (o
`renderDocumentPdf` é CPU-bound e serializa). Com relógio congelado, a consequência é a
do R5. ⚠️ A chave vem do `3c553a8` e o padrão é do repositório inteiro — **não é
regressão deste commit**; o que ele muda é que a colisão agora **destrói**.

**R4** — com controle positivo, as **cinco** formas reais do eco são cortadas; 400 KB
em 0,2 ms, sem ReDoS. ⛔ Dois "bypasses" montados **não são achado**, e o gate diz por
quê: o Prisma emite `prisma.<modelo>.<operação>()`, curto e sem quebra de linha.
Reportá-los seria 🔴 falso.

## ⚠️ Retratação — o instrumento errou primeiro

A primeira bancada rodou **sem `// @vitest-environment node`**. Sob jsdom o `qrcode`
resolve pela condição *browser*, `QRCode.toBuffer` devolve algo que o `pdf-lib` recusa,
e `renderDocumentPdf` lançava — **o caminho nunca chegava ao `create`**. Quatro
resultados "0 linhas, bucket vazio, erro preservado" que eram **vácuo puro**, e teriam
virado quatro 🟢 falsos. Pegou pela âncora `expect(res.ok).toBe(true)` no caminho feliz.
**Quinto agente da sessão a registrar erro do próprio instrumento.**

# Veredito: 🟢 APROVA — as ~309 linhas não quebram nada

As duas suítes fecham nos números declarados (1152 e 958), `tsc --noEmit` exit 0 nos
dois pacotes, os arquivos dos achados fechados estão byte a byte idênticos à base da 4ª
rodada, e **cada uma das quatro afirmações do commit se sustenta por execução**.

**O precedente que trouxe este gate — *um em cinco commits de conserto abriu um 🔴* —
não se repetiu: nenhum 🔴 novo.**

Ficam **R5** e **R6**, os dois 🟡.

⚠️ **O que NÃO foi coberto**: não subiu servidor · não tocou o banco (os dublês provam a
ORDEM das chamadas, não o comportamento transacional do Postgres) · **o gatilho do R5 é
argumento, não medição** · a colisão de chave entre instâncias é argumento · o QR segue
sem ser rasterizado nem escaneado.
