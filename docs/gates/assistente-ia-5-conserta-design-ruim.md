# Gate `conserta-design-ruim` — Sprint 5 da `SPEC-ASSISTENTE-IA`

> Rodado em 22/08/2026, modo 🟡 moderado.
> ⛔ Prefixo `assistente-ia-5-` obrigatório: os `5-*` sem prefixo são da
> `SPEC-ADMIN-OPERACAO`.

## Veredito

🟢 **PASSA** — **1 achado 🟡 medido e corrigido**. Superfície nova do sprint: o
**cartão de proposta** (`apps/web/components/assistant/proposta-card.tsx`).

## O achado 🟡 — o cartão se dissolvia na conversa

**MEDIDO, não olhado.** Os tokens saem de `packages/ui/src/styles/theme.css` (hex
puro nos dois temas — ⚠️ nenhuma conversão de `oklab()` foi necessária aqui, que
é a armadilha de medir contra a folha COMPILADA e sair com 🟡 falso).

O cartão nasce dentro do balão da mensagem da assistente (`bg-surface-2`). Com
`border-border`:

| par | claro | escuro |
|---|---|---|
| fundo do cartão × balão | **1.10:1** | **1.14:1** |
| borda × balão | **1.07:1** | **1.16:1** |

Piso da WCAG 1.4.11 para elemento de interface: **3:1**. ☠️ E o problema não é só
a norma: **este é o único bloco do painel em que clicar MUDA O MUNDO**. Um cartão
que parece mais texto de chat é um cartão que se confirma sem ler — exatamente o
que a D104 existe para impedir.

**Correção**: `border-2 border-primary`.

| par | claro | escuro |
|---|---|---|
| borda primária × balão | **6.12:1** | **9.08:1** |
| borda primária × fundo do cartão | **6.74:1** | **10.32:1** |

⚠️ *"Chamativo demais"* é a leitura errada: chamar atenção é a função dele.

## Contraste de texto — todos os pares, nos dois temas

| texto | sobre | claro | escuro |
|---|---|---|---|
| resumo (`text`) | cartão | **17.08:1** | **13.78:1** |
| detalhe / contagem / estados (`text-2`) | cartão | **9.35:1** | **10.04:1** |
| botão confirmar (`on-primary`) | `primary` | **6.74:1** | **7.93:1** |
| erro (`warning-strong`) | cartão | **5.91:1** | **9.97:1** |

Todos acima de 4.5:1 — e o erro é `text-xs`, então 4.5 é o piso certo, não 3.

## Mobile / densidade

- **Empilha por padrão**, lado a lado só de `sm:` — travado por teste que lê o
  fonte (`proposta-card.test.tsx`), no método do `AC-4.3.6`.
- **Sem rolagem própria**: um `overflow` aqui esconderia o botão primário num
  scroll ANINHADO dentro do painel que já rola.
- **Alvos de toque de 44px** (`min-h-11`) nos dois botões.
- ⚠️ **Observação, não achado**: o cartão herda a largura do balão
  (`max-w-[85%]`), então a 375px ele tem ~264px. Os botões empilhados cabem e o
  texto quebra; deixá-lo romper o balão para largura cheia é mudança de
  GEOMETRIA — e a geometria já foi aprovada pelo dono nesta rodada. Fica
  registrado para quem quiser rever.

## Fidelidade ao branding

Nenhuma cor literal foi introduzida: tudo por token do design system
(`surface`, `border`, `primary`, `on-primary`, `text`, `text-2`,
`warning-strong`, `ring`). Uma cor fora do token é o que faz o produto envelhecer
em manchas — e o guard de tema não existe.

## Movimento

O cartão **não anima**. Nada a fazer sobre `prefers-reduced-motion` — e é a
escolha certa: um bloco que aparece para ser lido antes de uma decisão não deve
entrar deslizando.
