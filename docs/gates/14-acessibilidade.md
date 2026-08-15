# Gate `acessibilidade` — Sprint 14 (Histórico de cobrança do cliente)

- **Data**: 2026-08-15
- **Skill**: `acessibilidade` (WCAG 2.1/2.2, nível AA)
- **Árvore**: branch `dev`, `adce04c` + os consertos dos gates
- **Superfície**: `_components/cobrancas.tsx` — bloco e aviso do topo
- **Método**: DOM renderizado dos componentes reais, medido no navegador a
  375×812 nos dois temas (a bancada está descrita em
  `14-conserta-design-ruim.md` §0)
- **Veredito**: 🟡 **APROVA COM RESSALVA** — 0 🔴, 0 falha de nível A/AA. Um
  achado de *best practice* registrado (**B332**).

---

## 1. ⚠️ O CRITÉRIO 14, QUE É O QUE ESTE GATE EXISTE PARA RESPONDER

> *"Sem executor automatizado (exige sessão autenticada): 375px, tema escuro e a
> lista AGRUPADA no leitor de tela — o agrupamento é a informação, e agrupamento
> que só existe visualmente não chega a quem usa leitor."*

**O agrupamento NÃO é só visual, e é isso que o critério cobra.** Ele chega por
três canais independentes:

1. **Frase em texto puro** — `resumoDoGrupo` escreve, dentro do grupo, *"Houve
   UMA cobrança e 3 tentativas no cartão: 2 foram recusadas e a última foi
   aprovada. A autorização das recusadas cai sozinha do extrato do cliente."*
   É lida na ordem natural do documento, sem depender de cor, caixa ou posição.
2. **Aninhamento de listas** — cada fatura é um `<li>` de uma `<ul>`, e as
   movimentações dela são uma `<ul>` interna. O leitor de tela anuncia
   "lista, N itens" nos dois níveis: a estrutura do agrupamento é
   programaticamente determinável (WCAG 1.3.1).
3. **Selo textual por linha** — `Paga` / `Recusada` / `Estornada` são TEXTO, não
   cor. Nenhuma informação depende exclusivamente de cor (WCAG 1.4.1).

Contagem medida no DOM dos quatro cenários: 2 listas e 3–4 `<li>` por cenário
com movimentação; 0 no cenário vazio (que tem a frase de estado, não uma lista
falsa).

**A mutação M22** do gate de features apaga a frase de resumo e faz a suíte
reprovar — o canal textual está travado, não é promessa de comentário.

---

## 2. As áreas da skill

| # | Área | Veredito | Evidência |
|---|---|---|---|
| HTML semântico | 🟢 | `<ul>/<li>` aninhados; `<h5>` do alerta (ver §3); `<code>` para o código do Stripe |
| Navegação por teclado | 🟢 | um único controle focável no bloco (o link do aviso), na ordem do documento; nada com `tabindex` positivo |
| ARIA correto | 🟢 | `role="alert"` vem do `Alert` do DS; **nenhum ARIA escrito à mão** no sprint — ARIA que ninguém precisa é ARIA que alguém quebra |
| Formulários | — | o bloco não tem campo |
| Gestão de foco | 🟡 | §3.2 |
| Leitor de tela | 🟢 | §1 |
| Contraste | 🟢 | 11 de 11 pares passam a AA nos dois temas (tabela em `14-conserta-design-ruim.md` §1) |
| Reduced motion | — | o bloco não anima |
| Ícones decorativos | 🟢 | **0** `<svg>` sem `aria-hidden="true"` nos quatro cenários; **0** `<img>` sem `alt` |
| Alvo de toque | 🟡 | 41,8px — passa 2.5.8, abaixo da régua do painel → **B333** |

### 2.1 Cor não é o único canal (WCAG 1.4.1)

Medido, e não presumido: as três leituras se distinguem por TEXTO antes de por
cor.

- "Paga" × "Recusada" × "Estornada" — palavras diferentes no selo;
- duplicata × tentativa recusada — o alerta diz *"Cobrança duplicada"* e o grupo
  diz *"NENHUM valor foi debitado"*; são frases opostas, não tons opostos;
- o código de recusa sem tradução se declara *"(sem tradução — acrescente em
  `@repo/contracts`)"* em vez de sumir.

É o oposto do B104, que era um caso em que a gravidade vivia só no ícone.

### 2.2 O que a duplicata anuncia

`role="alert"` traz `aria-live="assertive"` implícito. Os dois alertas (o do topo
da ficha e o do bloco) já existem no HTML no carregamento, então **não são
interrompidos como notificação** — são lidos na ordem do documento. A repetição
é a mesma que o usuário vidente vê (aviso no topo + detalhe no bloco) e é
deliberada: o escopo manda a duplicata SALTAR em qualquer aba.

---

## 3. Achados

### 3.1 🔵 **B332** — `AlertTitle` é `<h5>` fixo, e a hierarquia pula níveis

Na ficha, o `PageHeader` dá `<h1>` e a `Section` dá `<h2>`. O `AlertTitle` do
design system renderiza `<h5>` sem prop de tag, então o aviso de duplicata no
topo entra como **h1 → h5**, e o alerta dentro do bloco como **h2 → h5**.

**Não é falha A/AA**: 1.3.1 exige que a estrutura seja programaticamente
determinável, e ela é; ordem de títulos é 2.4.10 (**AAA**) e regra de *best
practice* do axe. O custo real é de navegação por títulos.

**Sistêmico**, não do sprint: `StatePage` (`clientes/[tenantId]/page.tsx`) e os
alertas de erro de formulário do painel têm o mesmo formato. **Não corrigido
aqui de propósito** — mexer em `packages/ui/src/alert.tsx` alcança todo alerta
dos três apps, e isso é decisão de design system.

### 3.2 🟡 O link do aviso não move o foco

`AvisoDeDuplicataNoTopo` leva a `?tab=historico`. A troca de aba acontece (o
`ClientTabs` lê `useSearchParams`), mas **o foco fica onde estava**: quem navega
por teclado ou leitor de tela ativa o link e não é levado ao conteúdo que ele
prometeu.

Não é falha de 2.4.3 (Focus Order trata da ordem de tabulação, não do destino de
link) e é o comportamento padrão de link com âncora de estado. Fica como
ressalva porque a tela existe para uma pessoa investigando uma reclamação **com
o cliente na linha** — e ela pode ser a mesma pessoa que usa leitor de tela.

⚠️ **Não corrigido no sprint**: o conserto certo é a aba receber foco ao mudar
por link, e isso mora no `ClientTabs`, que é compartilhado pelas quatro abas.
Mexer nele é mudar navegação de toda a ficha, sem gate de UI que a cubra.

### 3.3 🔵 **B333** — alvo de toque de 41,8px

Registrado no gate de design (`14-conserta-design-ruim.md` §4).

---

## 4. O que este gate NÃO cobriu

- **Leitor de tela DE VERDADE.** Nada aqui foi ouvido no NVDA, no JAWS ou no
  VoiceOver. O que foi medido é a ESTRUTURA que eles leem (listas aninhadas,
  texto, `aria-hidden`, ordem do documento). É prova forte de que o conteúdo está
  lá e fraca sobre como ele SOA. O critério 14 continua pedindo uma passada
  humana.
- **A ficha inteira**: abas, `PageHeader` e a ordem de tabulação entre eles
  exigem sessão autenticada com 2FA TOTP.
- **Zoom a 200%** (WCAG 1.4.4) e **espaçamento de texto** (1.4.12): não medidos.
- **Navegação por teclado real**: o bloco tem um controle só, e ele está na ordem
  do documento — mas a travessia com `Tab` não foi executada.
