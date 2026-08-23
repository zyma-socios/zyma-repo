# Gate `acessibilidade` — Sprint 6 da `SPEC-ASSISTENTE-IA`

> Rodado em 22/08/2026, modo 🟡 moderado. Alvo WCAG 2.1 AA sobre o que o sprint
> acrescenta: o `<AskAboutButton>` (4 instâncias) e a **mudança do contrato de
> foco do painel** (D146), que é a parte perigosa — mexer na devolução de foco
> de um painel que já tinha o B36 consertado.
> ⛔ Prefixo `assistente-ia-6-` obrigatório.

## Veredito

🟢 **PASSA** — **1 achado 🔴 encontrado e CORRIGIDO**: o B36 voltando por uma
porta nova, aberta pelo próprio sprint. Mais **1 achado 🟡 corrigido** (a recusa
nova sem texto na tela). Os dois provados por mutação.

## ☠️ Achado 🔴 — o B36 de volta, pela porta que a D146 abriu

**Onde**: `apps/web/components/assistant/assistant-provider.tsx`, no `fechar`.

**O que o sprint mudou**: até aqui só o FAB abria o painel, e fechar devolvia o
foco a ele — sempre montado, sempre um alvo válido (`AC-4.3.3`). Agora **botões
de cartão** abrem o painel, e o provider guarda o elemento de origem para
devolver o foco a ELE, que é o certo: mandar o foco para o canto inferior da
tela depois de perguntar sobre um cartão no topo é justamente o que a WCAG 2.4.3
proíbe.

**O buraco**: ☠️ **o painel é NÃO-MODAL de propósito** — o docblock do `Escape`
diz isso com todas as letras, *"o resto continua operável"*. Então a pessoa pode
abrir pelo cartão, **navegar para outra tela** e só então fechar. O cartão saiu
do DOM; `origemRef` guarda um nó **desanexado**; `focus()` fora do documento
**não faz nada**.

**O que a pessoa perde**: o foco cai no `<body>` e quem navega por teclado volta
ao topo do documento depois de cada conversa. É a descrição literal do B36 — o
defeito sistêmico que custou 26 telas a esta base.

⚠️ **Nenhum teste teria pego**: os casos de foco do sprint 4 exercitam o FAB, que
nunca desmonta. O caminho novo é o único em que a origem pode sumir.

**Correção**: o alvo só é usado se `origem.isConnected`; senão cai no FAB, que
está sempre montado.

**Mutação**: tirar o `isConnected` → **vermelha**. Ignorar a origem e voltar
sempre ao FAB → **vermelha**. As duas direções, quer dizer que o caso mede a
regra e não um dos lados dela.

⚠️ **E os casos põem o foco À MÃO antes de afirmar**, com asserção de que ele
está lá. Terceira ocorrência da regra do jsdom no "Não repetir": `fireEvent.click`
**não move o foco para o botão** (o navegador move, no `mousedown`), e um caso
que abrisse pelo clique e depois afirmasse "voltou" passaria pelo foco de
MONTAGEM — exatamente a prova cega que reprovou a 1ª rodada do sprint 5.

## ☠️ Achado 🟡 — a recusa nova existia no servidor e não na tela

O `surface_forbidden` (D149) tinha código, status e texto no mapa, e **nenhum
caso provando que ele chega à tarja**. Código sem texto visível é uma conversa
que simplesmente para — e para quem usa leitor de tela isso é o pior desfecho:
nada acontece e nada é anunciado.

**Correção**: dois casos. Um leva o 403 pelo caminho real até a tarja dentro do
`role="status"`; o outro assere que a região viva **já está montada** quando o
painel abre (o contrato da B406 — região que nasce junto com o conteúdo é o bug
clássico de toast, e vários leitores só anunciam mutação de região preexistente).

⚠️ **O primeiro caso também guarda a VOZ** (D125): assere que a tarja **não**
contém "403", "permissão", "recurso" nem "acesso negado", e que ela diz o que a
pessoa PODE fazer. **Mutação**: trocar o texto por *"Erro 403: sem permissão
para o recurso solicitado"* → **vermelha**.

⚠️ **Uma correção minha estava afirmando no estado errado**: a primeira versão
do segundo caso renderizava o FAB **fechado** e procurava a região viva. Ela só
existe com o painel **aberto** — "sempre montada" quer dizer *enquanto o painel
existe*. Afirmação certa, estado errado; consertado e registrado no próprio
caso.

## Os 8 pilares

| # | pilar | veredito |
|---|---|---|
| 1 | Estrutura e semântica | 🟢 — ver abaixo |
| 2 | Teclado e foco | 🟢 após o achado 🔴 |
| 3 | Formulários | — não se aplica (o sprint não acrescenta campo) |
| 4 | Imagens e mídia | 🟢 — ícone `aria-hidden`, nome pelo `aria-label` |
| 5 | Cor e contraste | 🟢 — calculado no gate de design, 3,93:1 e 4,00:1 no anel |
| 6 | Motion e conteúdo dinâmico | 🟢 — só `transition-colors`; região viva preexistente |
| 7 | Componentes custom | 🟢 — `<button>` nativo, sem ARIA inventado |
| 8 | Foco em SPA | 🔴→🟢 — é onde o achado estava |

### 1. Estrutura e semântica

- ✅ **`<button type="button">` nativo**, não `div` com `onClick`. Enter e
  Espaço vêm de graça; nada de reimplementar o contrato de teclado.
- ✅ **Hierarquia de headings preservada** no painel: a página tem `<h1>` (a
  saudação) e já tinha um `<h2>` ("Rascunhos para revisar"). O `<h2>` novo
  ("Números da clínica") entra no mesmo nível — **nenhum nível pulado**.
- ✅ **A `section` da faixa trocou `aria-label` por `aria-labelledby`** apontando
  para o `<h2>` real. Ganho lateral do sprint: seção com nome acessível e sem
  heading é mais fraca para quem navega por cabeçalhos.

### 2 e 4. Nome acessível, teclado, foco

- ✅ **`AC-6.1.4` é critério de acessibilidade antes de ser de produto**: quatro
  botões com o mesmo nome é um leitor lendo a mesma coisa quatro vezes, sem como
  distinguir. Os quatro rótulos são específicos do cartão, o `Set` tem tamanho 4
  e o genérico "Pedir ajuda" é reprovado por asserção.
- ✅ **`rotulo` é prop OBRIGATÓRIA, sem default** — um default seria aceito em
  silêncio nas quatro chamadas e o defeito nasceria pronto. O `check-types`
  cobra em cada uma.
- ✅ **Ícone `aria-hidden`**, `textContent` vazio: quem anuncia é só o rótulo.
- ✅ **`focus-visible:outline-none` COM substituto** (`ring-[3px] ring-ring`).
  Remover o outline sem repor é a violação mais comum da web; aqui o anel foi
  medido em 3,93:1 (claro) e 4,00:1 (escuro), acima do mínimo de 3:1.
- ✅ **Alvo de toque 44×44** pelo `::after` de `-6px`, sem alargar o cabeçalho.
  Acima do piso de 24×24 da SC 2.5.8.
- ✅ **Ordem de tab = ordem visual** nos quatro lugares: o botão é o último item
  do cabeçalho/fileira em que entra.

### O que um leitor de tela anuncia (o percurso, descrito)

1. Tab até o cartão do financeiro: *"Pedir ajuda com a receita de agosto, botão"*.
2. Enter: o painel abre, o foco vai para o campo, e o leitor lê
   *"Mensagem para a Zyma IA, caixa de texto"*. A pergunta já foi enviada.
3. A resposta entra na lista `aria-live="polite"` e é anunciada uma vez (o
   desenho da B406: uma inserção, um anúncio).
4. Escape ou "Fechar assistente": o foco **volta para o botão do cartão**, e o
   leitor relê *"Pedir ajuda com a receita de agosto, botão"* — a pessoa sabe
   onde está.
5. Se o papel não puder ver a superfície, o botão **não existe** no percurso; e
   se a rota for chamada assim mesmo, a tarja é anunciada pela região viva.

## O que este gate NÃO fez

- ⛔ **Nenhum `axe` foi rodado, e a razão está registrada**: o "Não repetir" tem
  lastro (B401/B63) de que **o axe dá zero sobre o defeito montado em jsdom**,
  porque as regras que importam aqui dependem de foco, e foco passa por
  visibilidade — que o jsdom não decide. Rodá-lo daria um verde sem valor.
- ⛔ **Nenhum leitor de tela real** (NVDA/VoiceOver). O percurso acima é o
  anúncio ESPERADO, derivado da marcação — não uma gravação. Fica como
  conferência recomendada ao dono, no mesmo formato do gate de acessibilidade do
  sprint 4.
- ⛔ **Não reauditou o painel inteiro** — o sprint 4 e o 5 já o cobriram; aqui só
  o que muda.

## Estado ao fim dos quatro gates

`apps/web` **860 + 50 pulados** · `pnpm lint` da raiz **verde**, com as quatro
travas pré-turbo lidas no começo · `tsc --noEmit` limpo.
