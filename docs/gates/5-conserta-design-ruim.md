# Sprint 5 · `conserta-design-ruim`

| | |
|---|---|
| **Data** | 2026-08-10 |
| **Dono do gate** | quem rodou o sprint 5 (Claude Code) |
| **Veredito** | 🟢 relatório emitido, **aprovado pelo dono em 10/08/2026**, 🟡 1 aplicado. Zero 🔴 |
| **Escopo** | As 7 telas do `apps/admin` |
| **Ordem** | Mobile (~375px) antes do desktop, como a skill manda |

> ⚠️ **ESTA AUDITORIA ESTÁ PELA METADE, E A SKILL MANDA DIZER ISSO.**
>
> Ela exige auditar no viewport de ~375px. **Não foi possível**: o painel inteiro
> vive atrás de `requireAdminContext()`, com 2FA TOTP obrigatório e sem
> self-signup — não há sessão disponível nesta máquina, e as 7 telas redirecionam
> para `/login`. O que substituiu isso está declarado achado a achado: medição
> **no código** (contagem de células, classes de alvo, escala de espaçamento) e
> `next build` provando que as 7 rotas compilam.
>
> **O que NÃO foi verificado e continua em aberto:** largura intrínseca real da
> tabela, quebra de linha em 320px, altura de card renderizado, scroll horizontal
> acidental, e qualquer coisa que dependa de geometria. Isso é conferência
> humana, com o painel logado.

## Baseline de branding usado

Extraído de `packages/ui/src/styles/theme.css` (fonte única dos três apps):

- **Cores**: paleta Clinical Emerald por token CSS. `--primary` #006948 (claro) /
  #5ee0a4 (escuro). Zero hexadecimal cru é permitido no código.
- **Tipografia**: Inter. Escala em token: `h1` 30px · `h2` 24px · `h3` 20px ·
  `body-lg` 18px · `body` 16px · `small` 14px · `label` 13px · `overline` 12px.
  **12px é o piso.**
- **Espaçamento**: escala do Tailwind (base 4). Raios: `sm` 8px · `md` 12px ·
  `lg` 16px · `xl` 24px.
- **Motion**: tokens próprios — `--dur-fast` 150ms, `--dur-base` 250ms,
  `--dur-slow` 500ms, com `--ease-out`. Corte global de
  `prefers-reduced-motion` já no `theme.css`.

## Resumo

O painel passa nos itens que costumam reprovar interface gerada por IA:
**zero cor crua** (a única ocorrência de hexadecimal no `apps/admin` está dentro
de um comentário), foco visível em tudo que é interativo, os quatro estados por
tela, e `prefers-reduced-motion` resolvido na raiz do design system em vez de
componente a componente.

**Nenhum 🔴.** Os dois 🔴 clássicos que o sprint tinha em aberto foram fechados
antes deste relatório: scroll horizontal como padrão (B49) e alvo de toque
abaixo de 44px. Restam **2 🟡** e **3 🔵**.

## 🔴 Falhas — bloqueiam entrega

**Nenhuma.** Registro do que era 🔴 e deixou de ser:

| Era | Estado |
|---|---|
| **Scroll horizontal como padrão** (B49): 7 colunas, 927px intrínsecos, 243px de rolagem em 1024px | **Fechado por densidade**, não por paliativo: Membros e Cadastro saem abaixo de `xl`. ⚠️ A largura resultante **não foi medida em navegador** — a estimativa de ~660px contra ~686px úteis é aritmética de blueprint, e a medição real é conferência humana |
| **Tabela virando paredão no celular** (B56): 8 células por card em `/avisos` | **Fechado**: 8 → 5 células. `/suporte` 6 → 4, `/clientes` 5 → 4 |
| **Navegação com item fora da tela** (B50/B57): tira horizontal somando 524px contra 343px úteis | **Fechado por padrão**, não por máscara de gradiente: virou drawer, que não tem teto de itens |
| **Contraste de borda de campo** (B66): 2,91:1 | **Fechado** — ver `5-acessibilidade.md`, medido lá e **não remedido aqui** |

## 🟡 Avisos — corrigir antes do cliente ver

### 🟡 1 — Selo de sincronia em 10px, abaixo do piso da escala

- **Onde**: `planos/page.tsx:228`, `:248`, `:252` — os `Badge` "sincronizado",
  "não sincronizado" e "padrão".
- **Medido**: `text-[10px] uppercase`, ou seja **10px em caixa alta**.
- **Esperado**: **12px** (`text-overline`), o menor tamanho da escala do DS.
  Legenda abaixo de 12px é o piso que a própria skill fixa, e caixa alta reduz a
  legibilidade em cima disso.
- **Correção**: trocar `text-[10px]` por `text-overline` nos três. ✅ **Aplicada
  em 10/08/2026**, depois da aprovação do dono — a skill proíbe aplicar antes.
- **Agravante que fecha o caso**: o autor do sprint 4 já tinha reconhecido isto.
  Há um comentário em `coupons-section.tsx:495` dizendo textualmente que ali se
  usou *"`text-overline` (12px) e não um `text-[10px]` avulso"*. A decisão certa
  foi tomada uma vez e não voltou para os selos de `/planos`, que são de um
  sprint anterior. É a mesma classe de defeito do B52: meia correção.

### 🟡 2 — A evidência antes/depois em 375px não existe

- **Onde**: acceptance criterion do sprint 5 ("as 6 telas com evidência
  antes/depois em 375px e desktop").
- **Medido**: nada — não há sessão autenticada disponível.
- **Esperado**: print das 7 telas nos dois viewports e nos dois temas.
- **Correção**: um humano logado no painel, com o dev server rodando, captura as
  14 telas. **Sem isso, este critério não pode ser dado como cumprido** — e o
  `evaluator` deve tratá-lo como pendente, não como aprovado.

## 🔵 Recomendações

### 🔵 1 — O drawer não anima nos apps que não têm `tw-animate-css`

Já registrado em `5-acessibilidade.md` (🔵 3). O `Sheet` deste sprint contornou
com keyframes próprios no `theme.css`, então **ele anima nos três apps** — mas
todo `data-[state=open]:animate-in` dos outros componentes de `packages/ui`
continua inerte no `apps/admin` e no `apps/site`. Corrigir exige `pnpm install`,
que está quebrado nesta máquina.

### 🔵 2 — Ação primária no topo, não na zona do polegar

A skill recomenda a ação primária na metade inferior no mobile (alcance de
polegar). Aqui ela está no `PageHeader`, no topo — e é uma escolha, não um
descuido: as telas do painel são de LEITURA com uma ação eventual ("Novo aviso",
"Editar exceção"), não fluxos de entrada de dados. Um FAB fixo cobriria conteúdo
de tabela numa tela cujo trabalho é varrer. Revisitar se alguma tela ganhar uma
ação de uso frequente no celular.

### 🔵 3 — O teste do logo trocado

Trocando o `ZymaIcon` pelo logo de um concorrente, o painel continuaria
plausível: a marca se expressa quase só no verde do item ativo da nav e nos
gráficos. Os lugares baratos para ela aparecer são os **estados vazios** — que
já têm bom texto ("Está tudo respondido", "Tudo em dia") e nenhuma ilustração. É
polimento de vitrine, não de ferramenta interna: fica registrado, não recomendado
para agora.

## Espaçamento e acabamento — o que foi conferido

| Checagem | Resultado |
|---|---|
| Valores fora da escala | Só `[3px]` (o anel de foco do DS, consistente em 15 arquivos) e os três `[10px]` do 🟡 1. Nenhuma margem ou padding avulso |
| Cor crua | **Zero.** A única ocorrência de `#` em `apps/admin/app/` está dentro de um comentário explicando por que não se usa |
| Alvo de toque | `h-11`/`min-h-11`/`size-11` (44px) no mobile; `sm:h-10` (40px) só a partir de 640px, que é ponteiro. Bate com a resolução escrita no blueprint: 24px é piso de PONTEIRO (SC 2.5.8), 44/48px é piso de TOQUE e não cede à densidade |
| Foco visível | `focus-visible:ring-[3px] focus-visible:ring-ring` em todo interativo novo; nenhum `outline: none` sem substituto |
| `prefers-reduced-motion` | Resolvido globalmente no `theme.css` (corte de duração para 0,01ms, com o porquê de não usar `none` escrito) |
| Skeleton fiel | `clientes/[tenantId]/loading.tsx` foi reescrito para a estrutura nova (hero + faixa de 4 + abas + 2 colunas). O antigo prometia 4 cards de meia largura que a tela não tem mais |

## O que este relatório NÃO tem

- Qualquer número medido em navegador. **Todos** os valores acima vêm de leitura
  de código ou de contagem de elementos.
- Conferência de dark mode tela por tela — exige olho e sessão.
- O contraste: foi medido **uma vez**, na Fase 4
  (`docs/gates/5-acessibilidade.md`). Remedir aqui produziria dois relatórios
  discordando por arredondamento, que é exatamente o que a ordem das skills
  existe para evitar.
