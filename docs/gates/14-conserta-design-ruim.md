# Gate `conserta-design-ruim` — Sprint 14 (Histórico de cobrança do cliente)

- **Data**: 2026-08-15
- **Skill**: `conserta-design-ruim`
- **Árvore**: branch `dev`, `adce04c` + os consertos dos gates
- **Superfície**: `_components/cobrancas.tsx` — o bloco `Histórico de cobrança` e
  o `AvisoDeDuplicataNoTopo`
- **Veredito**: 🟡 **APROVA COM RESSALVA** — 0 🔴, 0 🟡 de WCAG. Um ajuste
  aplicado (§3) e três achados registrados (**B331**, **B332**, **B333**).

---

## 0. ⚠️ COMO ISTO FOI MEDIDO — e por que não é "render em jsdom"

O acceptance criterion 14 declara que 375px, tema escuro e leitor de tela **não
têm executor automatizado**, porque a ficha vive atrás de login com 2FA TOTP. Os
gates anteriores deste projeto contornaram isso com contraste **calculado dos
tokens** e aritmética sobre classes — melhor que nada, e explicitamente declarado
como "não medido no DOM" (ver `12-conserta-design-ruim-rerun.md`).

Aqui a medição foi feita no **navegador de verdade**, com uma bancada:

1. `apps/admin/test/cobrancas-bancada.gate.test.tsx` renderiza os componentes
   **reais** com dados reais em quatro cenários e despeja a marcação;
2. a folha de estilo **compilada** do `apps/admin` é baixada do dev server
   (`/_next/static/chunks/…css`, 68 KB) — as mesmas utilities, os mesmos tokens;
3. a marcação é envolvida na casca do `Card` (a `Section` real é um `Card`, com
   `bg-surface`), servida por HTTP e aberta a **375×812**;
4. contraste, transbordo e alvo de toque saem de `getComputedStyle` no DOM.

**⚠️ O que a bancada NÃO prova**: ela isola o bloco. Não há grade da ficha, não
há abas, não há `PageHeader`. Ela responde *"este bloco está legível"*, não *"a
ficha inteira está"*. A segunda continua exigindo sessão.

> ⚠️ **E um erro meu, corrigido antes de virar achado.** A primeira passada
> reportou o alerta de duplicata a **3,25:1** e o selo "Estornada" a **2,23:1** —
> os dois abaixo da AA. Era falso: o parser tratava `color(srgb 0.88 0.89 0.89)`
> e `oklab(… / 0.1)` como RGB 0–255. Com conversão de verdade (oklab → sRGB
> linear → gama, e composição alfa camada a camada), os mesmos pares dão
> **5,19:1** e **7,33:1**. Eu ia abrir dois 🟡 inexistentes contra o design
> system. É a terceira vez nesta sessão que uma prova se parece com a verdadeira
> e não é.

---

## 1. Contraste de TEXTO (WCAG 1.4.3, AA)

Piso 4,5:1 — nenhum texto do bloco é "grande" (nada chega a 18,66px negrito).

| Elemento | Claro | Escuro | Piso |
|---|---|---|---|
| Alerta de duplicata — título e corpo | **5,45** ✅ | **8,17** ✅ | 4,5 |
| Alerta "já estornada" — título | 15,49 ✅ | 12,13 ✅ | 4,5 |
| Selo **Paga** | 5,70 ✅ | 6,82 ✅ | 4,5 |
| Selo **Recusada** | 5,06 ✅ | 7,21 ✅ | 4,5 |
| Selo **Estornada** | 7,33 ✅ | 7,14 ✅ | 4,5 |
| Frase de resumo do grupo | 17,08 ✅ | 13,78 ✅ | 4,5 |
| Id da fatura (`font-mono`) | 9,35 ✅ | 10,04 ✅ | 4,5 |
| Aviso "sem tradução" | 5,06 ✅ | 7,21 ✅ | 4,5 |
| "Desde quando o registro começou" | 5,63 ✅ | 7,52 ✅ | 4,5 |
| Estado vazio | 9,35 ✅ | 10,04 ✅ | 4,5 |

**Onze de onze passam, nos dois temas.** O menor de todos é 5,06:1 — folga de
0,56 sobre o piso, e não a margem raspada que o B66 e o B122 registram em outros
pontos do painel.

⚠️ **O selo "Recusada" usa `warning`, nunca `danger`** — e isso é acceptance
criterion, não gosto: o vermelho é do alerta de DUPLICATA, e as duas leituras
levam a ações OPOSTAS (explicar × estornar). Uma tentativa recusada pintada de
vermelho ao lado de um alerta vermelho faz o suporte ler as duas como o mesmo
problema. A mutação M23 do gate de features prova que a escolha está travada.

---

## 2. Layout a 375px

| Medida | Resultado |
|---|---|
| Rolagem horizontal do documento | **não** (`scrollWidth` = `clientWidth` = 375) |
| Elementos transbordando a viewport | **0** |
| Id da fatura (26 caracteres, sem espaço) | quebra dentro de 178,1px — `word-break: break-all` |

O id da fatura era o risco real: `in_1PfXyZ2eZvKYlo2C0aBcDeFg` é uma string sem
espaço, e em 375px string assim estoura o container em vez de quebrar. O
`break-all` está aplicado e medido.

---

## 3. O ajuste aplicado

**A caixa do grupo ganhou `bg-surface-2`.**

A borda que agrupa as linhas de uma fatura mede **1,18:1 no claro** e **1,32:1 no
escuro** contra o `--surface` do card. Não é reprovação de WCAG — a caixa não
identifica componente nem estado, e o agrupamento é carregado pelo TEXTO. Mas a
régua do sprint diz que quem viu dois lançamentos no cartão não pode precisar
contar linhas, e uma caixa quase invisível empurra de volta para a contagem.

`bg-surface-2` é o degrau que o próprio design system usa para superfície
aninhada (o `Alert` default faz igual) e **não toca token nenhum** — a lição do
B66 é que mexer em token do DS afeta as seis telas e os dois temas de uma vez.

⚠️ **E o ganho foi medido, não alegado**: grupo × card dá **1,10:1 no claro** e
**1,14:1 no escuro** — *menos* que a borda. O que muda é a ÁREA em que a
diferença se aplica, e isso é percepção que esta bancada não mede. O comentário
no código diz exatamente isso, com os números ao lado, para não repetir o
**B123** (uma alegação de percepção escrita sem medir nada, que sobreviveu num
comentário com cara de autoridade).

A separação de verdade é decisão de design system → **B331**.

---

## 4. Achados registrados

| # | Severidade | O quê | Dono |
|---|---|---|---|
| **B331** | 🔵 | `--border` a 1,18:1 sobre `--surface` — o agrupamento visual é um sussurro em todo card do painel | `design`/`packages/ui` |
| **B333** | 🔵 | o link do aviso mede 41,8px de altura; passa a 2.5.8 mas fica abaixo da régua de 44px do próprio painel | `design-mobile` |

(**B332**, a hierarquia de títulos, é do gate de acessibilidade.)

---

## 5. O que este gate NÃO cobriu

- **Captura de tela**: o painel do navegador não estava sendo exibido, então
  `screenshot` falhou por não haver composição de frames. As medidas vêm de
  `getComputedStyle`, que é mais preciso que olho em print — mas **não há prova
  visual anexada**, e problemas de ritmo/espaçamento que só o olho pega não
  foram avaliados.
- **A ficha inteira**: grade, abas e `PageHeader` continuam sem medição, por
  falta de sessão autenticada.
- **Tablet e desktop**: só 375px foi medido. As classes têm `sm:`/`lg:` no resto
  da ficha, mas o bloco de cobrança é fluido e não muda de layout por breakpoint.
