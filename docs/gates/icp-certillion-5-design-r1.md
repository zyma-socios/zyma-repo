# 🟢 PASSA — Gate `conserta-design-ruim`, sprint 5 da `SPEC-ICP-CERTILLION` (1ª rodada)

> Rodado em **30/08/2026**, pelo agente `design-review` (um agente para os dois
> gates, pelo desenho do sprint 4).
> **Contra: `5a36caa`** (HEAD congelado da `feat/icp-s5-controle-de-custo`).
> Worktree isolada `agent-ae2bc1f4f7a115e7a` — isolamento provado por sentinela
> (arquivo criado na worktree NÃO aparece no repo principal). ⚠️ A worktree
> nasceu numa base errada (`fe56ff5`, sem o sprint 5) e foi resetada para
> `5a36caa` antes de qualquer medição; o tip antigo era só o "Update README.md"
> do GitHub e segue no reflog.
>
> ✍️ **Consertos de polish APLICADOS nesta worktree**, em commits separados
> (mandato do prompt — diferente do sprint 4, que era somente-leitura):
> `90281e8` (bancada) · `8a040ed` (esqueleto calibrado) · `3643b96` (a medição
> da fileira no comentário-trava). A sessão principal decide o que puxa.
> ⚠️ O prompt pedia este relatório em `docs/gates/` do repo PRINCIPAL; o
> isolamento da worktree bloqueia a escrita lá, então ele está aqui, commitado
> — chega ao principal junto com os consertos.
>
> **Baseline de branding**: `docs/DESIGN-ADMIN.md` + o `theme.css` compartilhado
> (`packages/ui/src/styles/theme.css`). **`git diff 5c4b325..5a36caa --
> packages/ui apps/admin/app/globals.css` → vazio**: o sprint 5 não tocou
> token nem componente compartilhado, então as medições de DS dos gates
> anteriores valem por herança — e o que é NOVO foi medido aqui.

---

## Veredito

🟢 **PASSA.** A tela nova (`/financeiro/assinaturas`) chega inteira: contraste
**100% AA nos dois temas** (19 pares no claro, 14 no escuro, todos medidos no
DOM), **zero scroll horizontal a 375px** nos 9 cenários, todos os alvos de
toque ≥ 44px, hierarquia do AC-5.2.1 confirmada por geometria, estados
vazio/erro/carregando por widget com texto próprio, e **zero hardcode** de
cor/espaçamento/fonte no código novo (grep + leitura dos 5 arquivos). Dois
achados 🟡 foram consertados aqui mesmo; sobram 4 🔵.

**E a tarefa do dono (fileira do `/financeiro`): o atalho NÃO entra.** §2.

| | |
|---|---|
| ⛔ **Fileira com 3 controles: NÃO COUBE** | a 375px cabe (3×44px, folga 8px); a 640px QUEBRA — medição em §2 |
| ✅ **Contraste AA, claro + escuro** | §3 — inclui banner de 80%, os 3 selos, muted/hints, erro |
| ✅ **Mobile 375px** | §4 — 0px de transbordo, tabela vira card de 4 linhas (B56 respeitado), toque ≥44px |
| ✅ **Hierarquia (AC-5.2.1)** | §4 — KPIs 291px acima do detalhe; "quanto consumi e quanto custa" na primeira dobra |
| 🟡→✅ **Esqueleto com alturas não medidas** | consertado em `8a040ed` — §5 |
| 🟡→✅ **Comentário citava trava inexistente** | consertado em `3643b96` — §5 |
| ✅ **Zero hardcode novo** | tudo em token/variante do DS; os literais são texto |
| 🔵 ×4 | §6 |

---

## 1 · Como foi medido

A técnica registrada do projeto (memória `medir-ui-do-painel-sem-sessao`): o
admin exige 2FA, então a bancada renderiza os componentes REAIS com dados
reais (`apps/admin/test/assinaturas-bancada.gate.test.tsx`, novo — molde da
`ia-bancada.gate.test.tsx`), a marcação é casada com a folha **COMPILADA** do
`apps/admin` e aberta no navegador via HTTP (não `file://`), com Inter real.

- **Folha compilada sem dev server**: a worktree não tem `.env`; a folha foi
  compilada com o MESMO pipeline (`@tailwindcss/node` 4.3.2 + oxide scanner)
  sobre a entrada real (`globals.css` + `@repo/ui/theme.css`, 0-diff com o
  repo principal) escaneando os fontes DA WORKTREE — 68.238 bytes, 7.074
  candidatos, com os utilitários do sprint 5 conferidos dentro.
- **Contraste**: medido no DOM com `getComputedStyle`, normalização de
  QUALQUER formato de cor (oklab/`color(srgb)`/color-mix resolvido) via canvas
  1×1 e composição alfa camada a camada até fundo opaco — a lição dos dois 🟡
  falsos do sprint 14. Cross-check: o selo `warning` mediu **4,59:1** no claro,
  exatamente o número que o `badge.tsx` documenta do B159.
- **Geometria**: `getBoundingClientRect()` a 375, 640 e 1280px, tema claro e
  escuro (`?dark` → classe `.dark`).
- **Cenários** (9): fileira sem/pior mês · página densa (banner 80% + 3 selos
  + excedente) · comum · piso · período passado · vazio · erro · esqueleto.
- **Testes rodados por mim**: as 6 suítes de UI do sprint (bancadas incluídas)
  → **34/34 verdes**; `pnpm --filter admin lint` exit 0 (guard de acesso
  incluso) · `check-types` exit 0 — contra `5a36caa` + meus 3 commits.

---

## 2 · ⛔ A fileira do `/financeiro` com TRÊS controles — a medição que proíbe

A nota `ponto_de_entrada_da_5_2` (dono, 30/08): o atalho entra SE a fileira
medir com três controles a 375px e couber. O terceiro controle foi APLICADO ao
`Painel` real (medir cópia seria a forma do AC-6.1.5), medido, e revertido.

**A 375px (ícone-só, `h-11 w-11`): cabe.**

| medida | valor |
|---|---|
| alvos | 3 × **44,0×44,0px**, mesma linha (`rowH` 44) |
| nav de mês (abreviado) | 195,0px |
| folga entre nav e fileira | **8,0px** |
| transbordo horizontal | 0px |

**A 640px (rótulos visíveis a partir de `sm`): QUEBRA.**

| medida | valor |
|---|---|
| atalhos com rótulo | 126,0 + 160,0 + 128,4px (+ 2×4 de gap) = 422,4px |
| nav de mês espremida para | **157,6px** |
| link "mês anterior" | **largura 0,0px** — o controle DESAPARECE |
| mês central ("agosto de 2026") | quebra em **3 linhas** (48,3×63px) |

E não há mitigação de folga: a bancada do sprint 7 mediu **24,7px de folga a
640px com DOIS controles** (comentário B278(a) do componente) — nenhum
terceiro controle com menos de 25px existe; em janeiro a folga é **−0,1px**.
Rótulo só em `xl`, overflow menu ou mover de faixa são REDESENHO, fora do
mandato deste gate.

**Decisão executada**: atalho NÃO adicionado (a página se alcança por URL e
breadcrumb, como o sprint entregou); a medição virou (a) parágrafo no
comentário-trava do componente (`3643b96`) e (b) trava de AUSÊNCIA na bancada
(`90281e8`): o cenário `fileira-sem-terceiro-controle` reprova se alguém
adicionar o atalho sem medir de novo.

---

## 3 · ✅ Contraste — 100% AA nos dois temas, medido no DOM

Texto normal ≥4,5:1 · texto grande (24px/700) ≥3:1. Fundos compostos (badge
`color-mix` sobre `--surface` sobre `--bg`; banner `bg-danger/10` sobre
`--bg`).

| par (tema claro) | razão | mín. | |
|---|---|---|---|
| banner 80%: título / descrição / `<code>` | 5,18 | 4,5 | ✅ |
| selo `danger` "no teto" | 5,28 | 4,5 | ✅ |
| selo `warning` "perto do teto" / "sem teto resolvido" | 4,59 | 4,5 | ✅ (teto do B159 — não escurecer o fundo do selo sem re-medir) |
| "sem teto" / "· exceção" / "—" (muted na tabela) | 5,63 | 4,5 | ✅ |
| KPI: rótulo overline (`text-2`) | 9,35 | 4,5 | ✅ |
| KPI: valor (`text-h2`) | 17,08 | 3 | ✅ |
| KPI: hint "Estimativa (…)" e `semComparacao` (muted) | 5,63 | 4,5 | ✅ |
| KPI vazio: "Sem consumo" (muted, grande) | 5,63 | 3 | ✅ |
| `<th>` da tabela (overline muted sobre `surface-2`) | 5,11 | 4,5 | ✅ |
| descrição do card (`text-2`) | 5,35 | 4,5 | ✅ |
| erro: título/descrição · botão retry | 5,18 · 17,08 | 4,5 | ✅ |

Tema escuro: os mesmos pares entre **5,71 e 15,44** — todos ✅ (o pior é o selo
warning a 5,71, o mesmo número documentado no `badge.tsx`).

---

## 4 · ✅ Mobile 375px e a hierarquia do contrato

- **Transbordo**: `scrollWidth − clientWidth = 0` nos 9 cenários a 375px.
- **Tabela → card** (B56): a linha vira card de **4 linhas visíveis** (nome ·
  Assinaturas · Teto vigente · Situação; "Plano" fica fora do card,
  `mobile="hidden" from="sm"` como o código promete). Nome longo de clínica
  quebra em 2 linhas sem estourar (screenshot conferido). "350 · exceção" cabe
  na linha do teto.
- **Toque**: seletor de período 169,2×44 · retry 189,4×44 · atalhos da fileira
  44×44. Nenhum alvo novo <44px.
- **Hierarquia (AC-5.2.1) por geometria**: header 224,5px → KPIs → detalhe
  291px abaixo do topo dos KPIs; a 375px o primeiro cartão responde "quanto
  consumi/quanto custa" dentro da primeira dobra (224,5+229,8 < 812).
- **Desktop 1280**: grade de 4 colunas, tabela sem transbordo, numéricos à
  direita (`th` e `td` conferidos), th com fundo opaco.
- **640px**: a tabela entra em modo tabela com scroll interno do container
  (`minWidth` 44rem > 592px úteis — padrão do DS, região rolável com
  `tabindex`/rótulo; não é o scroll de página que a skill proíbe).
- **Motion**: a tela nova não anima nada próprio; skeleton usa
  `animate-pulse` com `motion-reduce:animate-none` + o corte global de
  `prefers-reduced-motion` do `theme.css` (presente na folha compilada — 1
  regra, conferida).

---

## 5 · 🟡→✅ Os dois consertos aplicados

1. **Esqueleto com alturas herdadas de outra tela** (`assinaturas/loading.tsx`
   dizia "⚠️ NÃO FORAM MEDIDAS"). Medido: o cabeçalho real tem **224,5px** a
   375px, não 134 (esta tela tem breadcrumb + descrição de 4 linhas + seletor
   empilhado) — um salto de 90px a cada troca de período numa página
   `force-dynamic`. Calibrado para 375px com a tabela 375/640 no docblock:
   cartões 230/202/209/181, tabela 637 (fixture de 3 clínicas, ressalva
   escrita). Commit `8a040ed`.
2. **Comentário citava trava que nunca existiu**
   (`financeiro-faixa-de-acoes.test.tsx` — zero ocorrências no repo e no
   histórico). A régua da casa: comentário mentiroso é defeito. Agora aponta
   as bancadas reais e carrega a medição do §2. Commit `3643b96`.

---

## 6 · 🔵 Recomendações (não aplicadas — nenhuma bloqueia)

1. **"Teto vigente 0" mostra o sentinela cru** (`detalhe-por-tenant.tsx:109`):
   quando o resolvedor falha fechado, a célula mostra "0" e o selo "sem teto
   resolvido" explica. O zero numérico ao lado de um selo âmbar lê como dado,
   não como ausência. Correção de 1 linha: "—" (ou "0" com `text-muted`) na
   célula quando `teto === 0`. Dono: `frontend-developer`.
2. **`title=` como único canal do porquê** ("sem teto", "—" do período
   passado): tooltip de hover não existe no toque. A informação essencial JÁ
   está em texto visível (descrição do card), então é redundância perdida, não
   bloqueio. Se quiser paridade: mover para texto visível ou padrão de tooltip
   acessível do DS.
3. **Formato da chave nova nos editores**: `max_signatures_per_month` formata
   `String(v)` → "1500", enquanto a página nova escreve "1.500" (`Intl`
   pt-BR). É o padrão dos entitlements de contagem irmãos (consistência
   interna vence), mas quando alguém unificar, o separador de milhar é a
   direção — mudança em `packages/contracts`, com gate próprio.
4. **`TableCaption` duplica a descrição visível** (`detalhe-por-tenant.tsx:87`
   × `:77`): leitor de tela ouve o mesmo texto como parágrafo e como caption.
   Padrão herdado das telas irmãs — se mudar, mudar no DS, não aqui.

---

## 7 · O que o VERDE desta rodada NÃO afirma

- **A rota autenticada SERVINDO** (sessão 2FA não existe nesta máquina) — a
  bancada mede os blocos reais, não o roteamento; o `AC-5.2.9:manual` (375px
  em navegador real, humano 🙋) segue com o dono, como o AC-4.3.13.
- **Leitor de tela real, toque de dedo, `:focus-visible` renderizado** — os
  mesmos limites declarados de todos os gates anteriores.
- **Nada abaixo de 375px** — faixa declarada por decisão do dono (29/08).
- **Os números do banco** (INV-2/INV-4) — são do gate de features/db, não
  deste; aqui só se mediu que a TELA diz "estimativa", "piso" e o período.
- **Contraste/geometria dos componentes compartilhados não usados aqui** —
  herança sob 0-diff de `packages/ui`; mudou token, caducou.

---

## Entreguei

- Veredito 🟢 contra `5a36caa`, com folha compilada + navegador (nunca conta de
  token) — 19+14 pares AA, 9 cenários × 3 larguras × 2 temas.
- A medição da fileira com TRÊS controles (tarefa do dono): **não coube** —
  números no §2, decisão executada (atalho fora) e travada em teste.
- Bancada nova `assinaturas-bancada.gate.test.tsx` (`90281e8`) — 34/34 verdes.
- Esqueleto recalibrado com números medidos (`8a040ed`).
- Comentário-trava corrigido e carregando a medição (`3643b96`).
- `lint` 0 · `check-types` 0 · suítes de UI do sprint verdes na worktree.

## Decisões que tomei sozinho

- **Li "couber" da trava como incluindo a faixa ≥640px**, não só os 375px que
  a nota literal cita. Palpite: o ⛔ do componente nasceu justamente do
  estouro em 640–668px, e entregar um controle que desaparece a 640 reprovaria
  no gate seguinte. Se o dono quiser o atalho MESMO assim (ex.: rótulo só em
  `xl`), é redesenho — reverta `3643b96` e o cenário da bancada junto.
- **Resetei a worktree para `5a36caa`** (a base que ela recebeu, `fe56ff5`,
  não continha o sprint 5). Se o tip antigo importava para alguém, está no
  reflog desta worktree.
- **Compilei a folha fora do dev server** (sem `.env` na worktree), com o
  mesmo Tailwind 4.3.2 e as MESMAS entradas. Se existir CSS que só o build do
  Next injeta (não achei nenhum), a folga está declarada aqui.
- **Calibrei o bloco da tabela do esqueleto pela fixture de 3 clínicas** — o
  número de linhas varia em produção e o esqueleto é retrato; a ressalva está
  no docblock.
- **Escrevi os relatórios na worktree**, não no repo principal (a escrita lá é
  bloqueada pelo isolamento) — eles chegam pelo mesmo puxão dos consertos.

## Preciso que você faça

1. **Puxar (ou descartar) os commits da worktree** — os 3 de conserto + os
   2 relatórios. O `3643b96` carrega a DECISÃO da fileira; sem ele, a nota
   `ponto_de_entrada_da_5_2` fica sem resposta escrita no código.
2. **AC-5.2.9 `:manual` (🙋)**: abrir a rota autenticada a 375px num navegador
   real — único critério de UI que esta bancada não substitui.
3. **Decidir o 🔵 nº 1** ("Teto vigente 0"): é 1 linha, mas muda o que a
   célula AFIRMA — decisão de produto, não de polish.
