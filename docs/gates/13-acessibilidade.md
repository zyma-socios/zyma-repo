# Gate `acessibilidade` — Sprint 13 (Capital de giro)

- **Data**: 2026-08-14
- **Skill**: `acessibilidade` (WCAG 2.1 AA)
- **Árvore**: branch `dev`, `230ad2f` + a correção deste gate
- **Escopo**: `CapitalDeGiroCard` e `SaldoDialog` — as duas superfícies novas
- **Veredito**: 🟡 **APROVA com uma correção aplicada no próprio gate** — um
  🟡 encontrado, medido e fechado; um 🔵 registrado sem conserto

---

## 0. O que foi medido, e o que não dá para medir aqui

Medido por **sonda no DOM renderizado**, não por leitura: estrutura de
cabeçalho, semântica de lista de definição, nome acessível de ícone, associação
rótulo↔campo, associação erro↔campo, destino do foco após envio inválido, e
`role` do alerta.

⚠️ **NÃO medido, e a ausência é honesta:** contraste real e alvo de toque em
pixels. Os dois exigem CSS compilado e viewport, e nenhum agente autentica no
painel (2FA) para chegar à tela. O que dá para afirmar daqui é que **nenhuma cor
ou espaçamento foi escrito à mão** — a varredura por `#hex`, `rgb(` e `[Npx]`
nos dois arquivos deu **zero**, e as classes usadas são tokens do design system
(`text-text`, `text-text-2`, `text-muted`, `text-danger`, `border-border`,
`bg-surface`). Contraste herdado de token conferido é diferente de contraste
medido; o segundo fica com a conferência do dono.

---

## 1. 🟡 A ajuda dos campos era visível e MUDA (fechado)

### 1.1 O que a sonda mediu

```
campos: [
  { tipo: "text", rotulo: "Quanto há em caixa",       descrito: false },
  { tipo: "date", rotulo: "Data do extrato",          descrito: false },
  { tipo: "text", rotulo: "Meta de folga, em meses",  descrito: false },
  { tipo: "text", rotulo: "Observação",               descrito: true  }
]
```

Três dos quatro campos tinham a ajuda num `<p>` solto. O `aria-describedby` só
era definido **quando havia erro** — então o texto de apoio existia para quem
enxerga e não existia para quem usa leitor de tela.

### 1.2 Por que é 🟡 e não 🔵

O texto que se perdia não é decoração. É este:

> *"O dia a que o saldo se refere — não o dia em que você está digitando."*

Essa frase é a distinção sobre a qual **a tela inteira** é construída: é a razão
de `observedAt` existir separado de `createdAt`, e é o que impede alguém de
registrar um saldo de sexta como se fosse de segunda. Um campo de data sem ela
parece pedir "hoje".

### 1.3 O conserto, e a armadilha que ele tinha

`aria-describedby` passou a apontar para a ajuda quando não há erro, e para o
erro quando há — o mesmo ponto de descrição, trocando de conteúdo.

⚠️ **E o campo de valor ganhou uma ajuda que não tinha**, por necessidade e não
por simetria: sem ela, o `aria-describedby` apontaria para um id inexistente. **A
referência pendente é pior que a ausência** — o leitor de tela anuncia o campo
como descrito e não lê nada. A trava confere que o alvo EXISTE no DOM, e não só
que o atributo está presente.

**Validado por mutação**: devolver o `aria-describedby` ao comportamento
anterior reprova a suíte (Q1).

---

## 2. ✅ O que já estava certo

| Área | Medido |
|---|---|
| **Estrutura de cabeçalho** | `H2: Capital de giro` — um só, no nível certo para um card dentro de página com `H1` |
| **Semântica das três leituras** | `<dl>` com **3 `<dt>` e 3 `<dd>`** — par rótulo/valor, e não `<div>` com texto solto. Leitor de tela anuncia "Em caixa: R$ 40.000,00" em vez de duas frases sem relação |
| **Ícones** | **0** `<svg>` sem `aria-hidden` nem `aria-label`. Nenhum ícone vira ruído, e nenhum carrega informação que só ele tem |
| **Alerta de saldo velho** | `role="alert"` — a mudança de estado é anunciada sem a pessoa precisar procurar |
| **Rótulos** | os 4 campos com `<label for>` real, não `placeholder` fazendo de rótulo |
| **Erro** | `aria-invalid="true"` **e** `aria-describedby` apontando para a mensagem — um sem o outro não serve |
| **Foco após envio inválido** | vai para o **primeiro campo com problema**, na ordem visual. Sem isso, quem apertou "Informar" no rodapé de um diálogo rolável vê o botão não fazer nada |
| **Botão em voo** | `loading`, e não `disabled` — desabilitar o submit tira o foco do controle que a pessoa acabou de acionar (B161) |
| **Alvo de toque** | `h-11` no celular e `h-10` do `sm` para cima, o padrão do projeto (44px é o piso; `size="md"` sozinho dá 40) |
| **Validação** | no ENVIO, não nascendo desabilitado — botão inerte é o antipadrão nº 2 da `padroes-ui`: quem usa leitor de tela encontra um controle que não responde e nenhuma explicação do que falta |

---

## 3. 🔵 Registrado sem conserto: o campo de data em Firefox e Safari iOS

`<input type="date">` tem widget nativo em Chrome e degrada para **texto livre**
em Firefox e Safari iOS. O `max={hoje}` que o campo declara não vale ali, e o
formulário é `noValidate`.

**Não é achado deste sprint** — é o **B278(b)**, aberto no sprint 12 para o
`type="month"`, e a causa é a mesma. Registro aqui porque a superfície nova
herda o problema, e porque o sprint 13 acrescentou a camada que faltava: a
checagem no envio (Q2) e a do servidor (N8) valem em qualquer navegador. **O que
degrada é a ajuda de entrada, não a garantia.**

Consertar o B278(b) — campo de data/mês com fallback — resolve os dois de uma
vez, e é a ordem certa.

---

## 4. Definition of done

- [x] Estrutura, semântica, rótulos, erro, foco e `role` medidos no DOM renderizado
- [x] Um 🟡 encontrado, corrigido e travado por mutação
- [x] Tokens do design system conferidos — zero cor ou espaçamento à mão
- [x] Travas permanentes escritas (`caixa-dialogo.test.tsx`, 7 testes)
- [x] O que não dá para medir sem navegador declarado, em vez de presumido
- [ ] **Contraste e 375px reais** — conferência do dono

---

## 5. Resumo executivo (para o dono)

1. **Achei e consertei um problema para quem usa leitor de tela.** Os textos de
   ajuda dos campos apareciam na tela e não eram lidos em voz alta. O pior deles
   era o do campo de data — justamente a frase que explica que o saldo é do dia
   do extrato, e não do dia em que você digita. Sem ela, o campo parece pedir
   "hoje".
2. **O resto estava certo**, e conferi item por item: os três números do card
   são anunciados com o nome junto ("Em caixa: R$ 40.000,00"), o aviso de saldo
   velho é falado assim que aparece, e quando o formulário recusa algo o cursor
   vai até o campo com problema em vez de deixar a pessoa procurando.
3. **Duas coisas eu não consigo medir daqui**: as cores no contraste real e o
   tamanho dos botões em pixels no celular. Elas exigem a tela aberta no
   navegador, e nenhum agente entra no painel. O que dá para garantir é que
   nenhuma cor foi escrita à mão — todas vêm do design system.
