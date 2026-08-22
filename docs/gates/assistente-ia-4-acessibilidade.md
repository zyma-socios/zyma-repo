# Gate `acessibilidade` — sprint 4 da `SPEC-ASSISTENTE-IA`

> Rodado em 22/08/2026 · sprint **4, "O chat de verdade"** · alvo **WCAG 2.1 AA**
> ⚠️ **Não confundir com `docs/gates/4-acessibilidade.md`**, da
> `SPEC-ADMIN-OPERACAO`.

Superfície: o FAB, o painel do chat, a lista de mensagens e o markdown restrito.

**As medições de foco, ordem de DOM e Escape foram EXECUTADAS**, num arquivo
temporário que rendeu o painel de verdade e leu `document.activeElement` —
depois removido. Os valores abaixo são saída de execução.

## Resumo

**4 🟡 · 2 🔵 · nenhum 🔴.** Nada aqui impede o uso por teclado ou por leitor de
tela, e o desenho do `aria-live` é melhor do que o de quase toda interface de
chat — mas o `role="dialog"` promete um contrato que a implementação não
cumpre em três pontos, e a caixa de recusa provavelmente não é anunciada.

## 🟡 Avisos

### 🟡 1 — `role="dialog"` e o Escape não fecha

```
MEDIDO Escape fecha.........: NAO
```

O painel declara `role="dialog"`
([`assistant-fab.tsx:88`](../../apps/web/components/dashboard/assistant-fab.tsx:88))
e não há nenhum `keydown` no componente. O único caminho de fechamento por
teclado é tabular até "Fechar assistente".

⚠️ **Isto NÃO é uma falha de WCAG 2.1 AA** — não existe SC de nível AA exigindo
Escape, e não há armadilha de teclado (2.1.2 passa: Tab sai). É quebra do
**contrato do papel declarado**: quem anuncia `dialog` a um leitor de tela está
dizendo "isto é um diálogo", e a expectativa da APG para diálogo inclui Escape.
A regra da casa é a mesma: *"se construiu interação custom, você assumiu um
contrato"*.

**Correção:**

```tsx
useEffect(() => {
  if (!aberto) return;
  const aoTeclar = (e: KeyboardEvent) => { if (e.key === "Escape") fechar(); };
  document.addEventListener("keydown", aoTeclar);
  return () => document.removeEventListener("keydown", aoTeclar);
}, [aberto]);
```

⚠️ `fechar()` já devolve o foco ao botão (B36) — a correção herda isso de graça.

### 🟡 2 — o `role="status"` da recusa nasce junto com o texto

```tsx
{recusa && (
  <div role="status" …>
```

([`:139-147`](../../apps/web/components/dashboard/assistant-fab.tsx:139)) A
região viva é **inserida no DOM no mesmo instante** em que o conteúdo dela
aparece. Vários leitores de tela só anunciam mutações de uma região que **já
existia** — é o bug clássico de toast.

**Por que importa**: é a caixa que diz "sua franquia acabou", "o teto da clínica
foi atingido", "o assistente está desligado". Quem usa leitor de tela pode
mandar a pergunta e não receber notícia nenhuma de que ela foi recusada — a
resposta simplesmente nunca chega.

⚠️ **Não medi o anúncio** (jsdom não tem leitor de tela e o axe não pega esta
classe). O que está medido é a **estrutura**: a região é condicional. A
recomendação de validação com NVDA/VoiceOver vale especialmente aqui.

**Correção**: manter o `<div role="status">` **sempre montado** dentro do
painel e alternar só o conteúdo:

```tsx
<div role="status" className={recusa ? "mx-4 mb-3 …" : "sr-only"}>
  {recusa && (<>…</>)}
</div>
```

### 🟡 3 — abrir o painel não leva o foco para dentro dele, e o painel vem ANTES do botão no DOM

```
MEDIDO foco ao abrir........: button[Fechar assistente Zyma IA]
MEDIDO ordem no DOM.........: painel ANTES do botao
```

O foco continua no próprio FAB (que virou "Fechar"), o que é aceitável num
painel **não-modal** — e o componente é honestamente não-modal: não há
`aria-modal`, não há trap, o resto da página continua operável. Até aqui, certo.

☠️ **O problema é a combinação com a ordem do DOM.** O painel é renderizado
**antes** do botão. Então, a partir do FAB:

- **Tab** vai para o que vem *depois* do botão — ou seja, sai do painel;
- para alcançar o campo de digitação, as sugestões ou o "Fechar", é preciso
  **Shift+Tab**, andando para trás.

Visualmente a ordem até fecha (o painel fica acima do botão), mas o gesto de
"abri uma coisa, agora entro nela" é Tab, não Shift+Tab. Quem usa leitor de
tela ouve `aria-expanded="true"` e não encontra o conteúdo adiante.

**Correção (a menor)**: mover o foco para o campo de digitação ao abrir —
resolve os dois de uma vez e é o comportamento que a pessoa espera de um chat:

```tsx
useEffect(() => { if (aberto) campoRef.current?.focus(); }, [aberto]);
```

⚠️ **Contrapartida declarada**: em leitor de tela, focar o campo faz o anúncio
começar pelo rótulo do campo em vez do nome do diálogo. A alternativa é focar o
container com `tabIndex={-1}`. As duas são melhores que o estado atual; a
escolha é de produto.

### 🟡 4 — o campo é `disabled` enquanto a resposta chega, e isso perde o foco no navegador de verdade

```tsx
<Textarea … disabled={estado.enviando} />
```

```
MEDIDO campo desabilitado...: true
MEDIDO foco APOS enviar.....: textarea[Mensagem para a Zyma IA]   ← jsdom
```

☠️ **A medição acima NÃO prova que está tudo bem — ela prova que o jsdom não
serve para decidir isto.** Pelo HTML, elemento `disabled` não é focável, e
Chrome, Firefox e Safari movem o foco para o `<body>` quando o elemento focado
é desabilitado. O jsdom **não** faz isso: manteve o foco num campo desabilitado,
que é um estado que o navegador não produz.

**A consequência no navegador**: a cada mensagem enviada, o foco cai no
`<body>`, e a pessoa precisa tabular desde o topo do documento para escrever a
próxima. Numa interface cujo propósito é a conversa, isso acontece **em todo
turno**.

⚠️ Registro isto como 🟡 **não verificado** de propósito. Afirmar o defeito com
base numa medição que sei estar num ambiente que diverge seria o erro da B63,
onde o jsdom concordou com o código bugado. **Fica para conferência no
navegador**, junto da visual a 375px.

**Correção sugerida** (que dispensa a conferência, porque remove a causa):
trocar `disabled` por `readOnly` + `aria-busy`, e barrar o envio no `onKeyDown`
e no `submeter` — que já checam `estado.enviando`. O campo mantém o foco, o
leitor de tela anuncia "ocupado", e nada é enviado duas vezes.

## 🔵 Refinamentos

### 🔵 5 — o diálogo não tem heading

"Zyma IA" é um `<p className="text-sm font-bold">`. O diálogo tem
`aria-label`, então o nome acessível existe e **nada reprova**; mas quem navega
por headings dentro do painel não encontra nenhum. `<h2 className="text-sm
font-bold">` custa nada e não muda um pixel.

### 🔵 6 — `aria-expanded` sem `aria-controls`

O FAB anuncia `aria-expanded`, o que é o essencial. Acrescentar
`aria-controls={idDoPainel}` deixa explícito o que expandiu. Opcional em AA.

## O que está certo, e vale registrar

**O desenho do `aria-live` é o ponto alto.** Uma lista `aria-live` ingênua
anunciaria cada token de uma resposta em streaming — ruído contínuo que faz a
pessoa desligar o leitor. A solução em
[`message-list.tsx`](../../apps/web/components/assistant/message-list.tsx) tem
duas partes: a lista é a região `polite` com `aria-atomic="false"` (só o que
mudou é lido), e **a resposta em andamento renderiza dentro de um bloco
`aria-hidden="true"`** — ela só entra na região viva quando termina. O anúncio
acontece **uma vez**, com a resposta inteira. Há teste contando as mutações
anunciadas (AC-4.3.4).

**Devolução de foco ao fechar (AC-4.3.3).** `requestAnimationFrame` antes do
`focus()`, porque o painel sai por animação: focar no mesmo tick disputaria com
o nó saindo e o foco cairia no `<body>` — que é exatamente o defeito B36 que o
critério existe para não deixar renascer.

**Ícones.** Todos os decorativos com `aria-hidden`; os dois botões de ícone com
`aria-label` ("Fechar assistente", "Enviar mensagem"). O FAB troca o rótulo
conforme o estado ("Abrir…" / "Fechar…").

**Foco visível.** `focus-visible:ring-[3px] focus-visible:ring-ring` em todos os
alvos — botão, sugestões, fechar, enviar e os links do markdown. Nenhum
`outline: none` sem substituto.

**Links do markdown.** `rel="noopener noreferrer"`, sem `target`, sublinhados
(cor não é o único indicador) e com allowlist de destino que rejeita
`javascript:` e `//host`.

**Contraste.** Todos os pares medidos com `contrast_check.py` passam AA e a
maioria passa AAA, nos dois temas — a tabela completa está no gate
`conserta-design-ruim` deste mesmo sprint.

**Movimento.** `useReducedMotion` colapsa a entrada para opacidade e o
`active:scale-95` tem `motion-reduce:active:scale-100`.

**Enter envia, Shift+Enter quebra linha** — convenção de chat, e o botão de
enviar continua alcançável por teclado.

## Sobre o tamanho de alvo

O gate `conserta-design-ruim` reprovou os botões de 36px e 40px por divergirem
do `icon: size-11` (44px) do design system. ⚠️ **Isso não é falha de WCAG 2.1
AA**: o critério 2.5.5 (44px) é **AAA**, e o mínimo de 24px é do WCAG **2.2**.
Ambos passam os 24px. Registro aqui para os dois relatórios não parecerem
discordar: são réguas diferentes, e a desta skill é 2.1 AA.

## Validação complementar recomendada

Análise estática não pega tudo, e neste caso há três coisas que **só o
navegador decide**:

1. o foco depois de enviar (🟡 4) — jsdom diverge do navegador aqui;
2. o anúncio real da caixa de recusa (🟡 2) — precisa de NVDA ou VoiceOver;
3. percurso de teclado a 375px com o teclado virtual aberto.

## Veredito

**🟢 PASSA em WCAG 2.1 AA** — nenhum critério de nível A ou AA reprovado.

Os quatro 🟡 são de contrato e de qualidade de experiência: o `role="dialog"`
promete Escape e não entrega, a região viva da recusa nasce tarde demais para
ser ouvida, o foco não entra no painel que acabou de abrir, e o campo
desabilitado provavelmente derruba o foco a cada turno no navegador.

⚠️ **Nenhum foi corrigido.** Os quatro mexem no comportamento de foco e de
anúncio do componente central do sprint, e o 🟡 4 depende de uma conferência
que esta máquina não consegue fazer. Estão nomeados, medidos onde deu para
medir, e com correção pronta.
