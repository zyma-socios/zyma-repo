# Gate `acessibilidade` — Sprint 5 da `SPEC-ASSISTENTE-IA`

> Rodado em 22/08/2026, modo 🟡 moderado. Alvo: WCAG 2.1 AA sobre a superfície
> nova — o **cartão de proposta**, que é o único bloco do painel em que clicar
> muda o mundo.
> ⛔ Prefixo `assistente-ia-5-` obrigatório.

## Veredito

🟢 **PASSA** — **2 achados 🟡 encontrados e CORRIGIDOS**, os dois com teste que
morre por mutação.

## ☠️ Achado 1 — a contagem regressiva gritava a cada segundo

O cartão vive **dentro** da região `aria-live="polite"` da conversa, com
`aria-atomic="false"` (o desenho da B406: uma inserção, um anúncio). A contagem
regressiva muda **a cada segundo** — e mutação dentro de região viva é anúncio.

**O que a pessoa ouviria**: *"você tem nove e cinquenta e nove… você tem nove e
cinquenta e oito…"*, por até dez minutos, **por cima de tudo o que ela estivesse
tentando ouvir**. Um relógio que grita não informa: ele impede de usar.

**Correção**: a contagem virou `aria-hidden="true"` (visual), e a informação
ficou numa linha `sr-only` que **não muda** — lida uma vez, junto com o cartão:
*"Você tem cerca de 10 minutos para confirmar ou rejeitar."*
⚠️ O valor anunciado é **congelado na montagem**; se ele acompanhasse o relógio,
voltaria a ser uma mutação por segundo e o conserto seria cosmético.

**Mutação**: tirar o `aria-hidden` deixa o caso vermelho.

## ☠️ Achado 2 — o foco caía no `<body>` ao decidir

O foco está **no botão** quando a pessoa clica, e o botão **sai do DOM** no mesmo
commit — é o desenho do `AC-5.3.2` (`disabled` mentiria). Sem devolver o foco,
quem navega por teclado volta ao topo do documento (WCAG 2.4.3) e quem usa leitor
de tela perde o lugar **no instante em que precisa ouvir o que aconteceu**.

É a **B36** de novo, num componente novo — e o B36 é sistêmico nesta base: 26+
telas tinham o mesmo defeito, o conserto mora no primitivo de diálogo, e este
cartão não é um `Dialog` do Radix, então o primitivo não o cobre.

**Correção**: ao sair de `pendente`, o foco volta para o container do cartão
(`tabIndex={-1}`).

☠️ **A PROVA DESTE ACHADO ESTAVA CEGA, e quem viu foi o `evaluator` (1ª rodada).**
Este relatório dizia *"mutação: sem a linha, o caso fica vermelho"* — e **não
ficava**. Sob jsdom, `fireEvent.click` **não move o foco para o botão** (o
navegador move, no mousedown; o jsdom não), então quem satisfazia a asserção era
o foco de **montagem**, e o efeito de restauração nunca era exercitado. Apagá-lo
deixava os 18 casos verdes.

⚠️ **O código de produção sempre esteve certo — o que faltava era a PROVA.** O
caso agora põe o foco no botão antes do clique, reproduzindo o que o navegador
faz, e **a mutação mata exatamente ele**. É a terceira vez que o jsdom decide
diferente do navegador nesta base (ver "Não repetir": foco, visibilidade,
`disabled`), sempre com o mesmo desfecho: o verde concordando com o defeito.

## O resto do checklist

| item | estado | evidência |
|---|---|---|
| HTML semântico | ✅ | `<button type="button">`, `<a href>`, `<p>`; nada de `<div onClick>` |
| papel honesto | ✅ | `role="group"` + `aria-label` — ⛔ **NÃO** `role="dialog"`: a lição da B405 é que quem anuncia um papel assume o contrato dele, e este cartão não é modal, não prende foco e não fecha com Escape |
| anúncio na inserção | ✅ | mesma inserção da mensagem, um anúncio (`assistant-marca-horario.db:263`) |
| teclado: nada confirma por acidente | ✅ | Esc não confirma (`proposta-card:83`), Enter não confirma (`:94`) |
| foco visível | ✅ | `focus-visible:ring-[3px] ring-ring` no cartão e nos dois botões |
| ordem de foco | ✅ | container com `tabIndex={-1}` (focável por código, fora da ordem de tab); os botões entram na ordem natural |
| erro anunciado | ✅ | `role="alert"` na mensagem de erro — ela chega DEPOIS do clique, e sem isso a pessoa teria de procurar |
| contraste | ✅ | medido no gate `conserta-design-ruim`: 5.91:1 no pior par, nos dois temas |
| alvo de toque | ✅ | `min-h-11` (44px) nos dois botões |
| `prefers-reduced-motion` | ✅ | o cartão não anima |
| estado só por cor | ✅ | todo estado tem TEXTO ("Confirmando…", "Você rejeitou.", "O prazo acabou…") |

## O que este gate NÃO cobre

- **Leitor de tela de verdade** (NVDA/VoiceOver): não rodado. O que existe é
  asserção estrutural sobre o que o leitor consumiria. ⚠️ E há precedente
  registrado nesta base: **o `axe` sob jsdom deu ZERO sobre um defeito montado**
  — por isso os dois achados acima vieram de leitura do mecanismo (região viva +
  ciclo de vida do foco), não de varredura automática.
- A **conferência visual a 375px**, que é do dono e foi **aprovada por declaração
  dele** em 22/08/2026.
