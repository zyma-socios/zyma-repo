# Gate `acessibilidade` — Sprint 7 da `SPEC-ASSISTENTE-IA`

> Rodado em 23/08/2026, WCAG 2.1 AA. Escopo: os componentes NOVOS do sprint — a
> `/financeiro/ia` (cabeçalho, aviso, KPIs, duas quebras, tabela de preços), a
> coluna `IA (mês)` da lista e a faixa de ações do `/financeiro`.
> ⛔ Prefixo `assistente-ia-7-`.

## Veredito

🟢 **PASSA** — **zero reprovação de contraste**, nos dois temas.

☠️ **ESTE RELATÓRIO FOI CORRIGIDO EM 23/08/2026.** A 1ª versão dele reportava um
🟡 no link do breadcrumb (3,40:1 no escuro). **Não procedia** — o defeito era da
MEDIÇÃO, não do produto. A correção inteira está abaixo, e ficou porque errar uma
medição de contraste é mais instrutivo que acertá-la.

## Como foi medido

☠️ **NÃO em jsdom.** O `AGENTS.md` registra, com lastro B401/B63, que *"o jsdom
não decide o que é do navegador"* — foco, visibilidade e `inert` divergem, e a
divergência **concorda com o código bugado**. Na ocasião o axe deu **zero** sobre
um defeito que reproduzia estruturalmente ali.

Então: navegador de verdade, folha **compilada** do dev server, marcação **real**
dos componentes (`test/ia-bancada.gate.test.tsx`), a 375px.

⚠️ **A conversão de cor passa por `canvas`**, e isso não é preciosismo: a memória
desta base registra 🟡 **falsos** por calcular contraste sobre `oklab()` /
`color(srgb)` sem converter. Pintar num canvas de 1×1 resolve **qualquer**
sintaxe para RGBA antes da aritmética de luminância.

## 1.4.3 — contraste de texto

Varredura sobre **todo elemento com texto próprio e visível** dos três cenários
novos, com o piso certo por tamanho (4,5:1, ou 3:1 para texto grande).

| tema | elementos reprovados |
|---|---|
| claro | **0** |
| escuro | **0** ⚠️ a 1ª varredura acusou 1; era falso positivo — ver abaixo |

### ☠️ O 🟡 QUE EU REPORTEI NÃO EXISTIA — e como ele foi desmontado

A 1ª varredura mediu o link do breadcrumb em **3,40:1** e eu abri a **B420**.
Remedindo com cuidado, ele dá **8,43:1** e passa folgado.

| condição | cor do link | fundo | razão |
|---|---|---|---|
| **lendo logo após alternar o tema** | `rgb(91, 107, 99)` | `rgb(12,16,14)` | **3,40** ❌ |
| **com as transições mortas** | `rgb(159, 176, 166)` | `rgb(12,16,14)` | **8,43** ✅ |

**A causa**: o `<a>` é o ÚNICO elemento daquele breadcrumb com
`transition-colors duration-150`. A varredura alternava o tema e lia a cor em
seguida — pegando o valor **interpolado** entre o claro e o escuro.
`a.getAnimations()` devolvia **1 animação viva** no instante da leitura.

⚠️ **E o sintoma tinha cara de defeito de verdade.** O `<ol>` e o separador liam
o token do escuro (`--muted` = `#9fb0a6`) e só o link ficava no valor do claro
(`#5b6b63`): três cores num breadcrumb que só usa dois tokens. Foi essa aparência
de inconsistência que me fez abrir o bug.

☠️ **O que fechou o diagnóstico foi uma IMPOSSIBILIDADE**, não uma suspeita:
`color: inherit` no link devolvia valor DIFERENTE do computado do pai. Nenhuma
cascata produz isso. Sobrando só animação, bastou matar as transições
(`*{transition:none!important}`) para o link pular para exatamente a cor do `<ol>`.

⚠️ **É a mesma família do falso positivo de `oklab`/`color(srgb)`** que esta base
já registrou: contraste medido errado produz um 🟡 que não existe. E 🟡 falso não
é inofensivo — ele custa a confiança nos verdadeiros, e neste caso teria mandado
alguém recalibrar um token que serve os DOIS apps.

✅ **A correção é de MÉTODO**, e virou regra permanente no `AGENTS.md`: antes de
ler cor depois de alternar tema, matar as transições ou drenar
`getAnimations()`. A varredura deste gate passou a fazer isso.

## Estrutura, nome acessível e semântica

| item | resultado |
|---|---|
| `<caption>` nas duas tabelas novas | 🟢 presente, `sr-only`, uma por tabela |
| `scope="col"` nos cabeçalhos | 🟢 4/4 na quebra, 6/6 nos preços |
| nome da região rolável | 🟢 `role="region"` + `aria-label` (o `label` do `Table`) — quem navega por teclado sabe o que está rolando |
| `aria-sort` na coluna ordenável | 🟢 `"descending"` quando `?sort=ia&dir=desc` |
| ordenação por LINK, não botão | 🟢 back do navegador desfaz, Ctrl+clique abre em outra aba |
| hierarquia de títulos | 🟢 `h2` em cada card, sem salto |
| `role` das ressalvas | 🟢 **2× `role="note"`, 0× `role="alert"`** |
| `aria-busy` no esqueleto | 🟢 `"true"` |
| alvo de toque | 🟢 44×44 nos dois eixos a 375px (medido no gate de design) |

### ⚠️ `role="note"` e não `role="alert"` — a razão está no B268

Os avisos desta tela (o do Deepgram, o de "chamadas sem preço") vêm do
**servidor** e estão presentes desde o load. Região viva anuncia **MUDANÇA**;
conteúdo que já estava lá interromperia a leitura da página sem motivo. O
primitivo `Alert` traz `role="alert"` por padrão, e as três instâncias novas o
sobrescrevem.

## 1.4.1 — informação por cor

☠️ Duas coisas novas poderiam ter virado sinal só-por-cor, e as duas têm TEXTO:

- **a origem da cotação** — o selo diz *"Banco Central"* ou *"digitada"*, e
  ⚠️ os dois usam o **mesmo `variant`**, deliberadamente. Um selo amarelo em
  "digitada" transformaria o plano B previsto pelo `AC-7.1.5` em defeito aos
  olhos de quem lê, e no mês seguinte alguém evitaria cadastrar preço num dia de
  indisponibilidade do Banco Central para não "sujar" a tabela;
- **a clínica no teto** — selo com o texto *"No teto"*, além da célula
  `"412 / 500"` que já carrega a informação em números.

E os três estados do custo (`indisponível` / `piso` / o número) são **palavras**,
nunca cor: `"—"` com `title`, `"piso · N sem preço"`, ou o valor.

## O que este gate NÃO cobre

- ⚠️ **LEITOR DE TELA REAL e APARELHO FÍSICO seguem DISPENSADOS pela D152**, com
  o gatilho de reabertura antes do go-live. O que está acima é o que a marcação
  **implica**, medido no navegador — **não é uma gravação**. Ninguém verificou
  em que ORDEM as coisas são lidas nesta tela nova, nem se a mudança de período
  é percebida por quem não vê a tela.
- **a rota inteira com sessão** — a bancada tem os blocos, sem o shell do admin
  e sem a navegação. A rota atrás de login com 2FA continua exigindo sessão.
- **navegação por teclado ponta a ponta no diálogo de preço.** Ele passou a ter
  teste de COMPORTAMENTO no sprint 7 (`ia-preco-dialogo.test.tsx`, 13 casos,
  escritos depois de o `evaluator` apontar que as 626 linhas nunca eram
  renderizadas). O que segue sem prova é o FOCO: o `PrecoDialog` é
  cliente e depende do Radix, cuja gestão de foco não se prova em marcação
  estática. ⛔ **Declarado como NÃO VERIFICADO**, e não como aprovado — é a
  mesma disciplina que o gate do sprint 4 aplicou ao percurso de anúncio.
  ⚠️ O que está no código a favor: o padrão `aria-busy` sem `disabled` (a lição
  do `SortSelect`, em que o `focus()` num elemento desabilitado joga o foco no
  `<body>`), e o alerta de erro com `tabIndex={-1}` para receber foco.
