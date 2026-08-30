# 🟢 PASSA — Gate `acessibilidade`, sprint 4 da `SPEC-ICP-CERTILLION` (4ª rodada, FINAL)

> Rodado em **30/08/2026**, pelo agente `design-review` (um agente para os dois
> gates, por ordem do prompt — na 1ª rodada eles rodaram separados e um
> sobrescreveu o conserto do outro).
> Branch `feat/icp-s4-assinar-de-verdade` · **HEAD `a4e8b1e`** no início e no
> fim · `git status` limpo antes e depois.
>
> ⛔ **SOMENTE LEITURA.** Nenhum arquivo fora de `docs/gates/` foi tocado.
> Consertos DESCRITOS, nenhum aplicado.
>
> **Norma**: ISO-A11Y v1.0 · WCAG 2.1 AA · superfície `dash` (NR-03) ·
> `docs/design-system-app.md` §4.1.

---

## Veredito

🟢 **PASSA — o 🟢 da r3 se mantém contra `a4e8b1e`.**

Rodada de **delta**. Desde `866e54e` (o alvo da r3) entraram ~2.000 linhas —
quase tudo servidor, teste e doc. Para acessibilidade, o delta relevante cabe em
duas frases: **nenhuma marcação interativa mudou** (provado por `git diff`, não
suposto), e **quatro strings de erro novas/recondicionadas** passaram a chegar à
tela por um canal pré-existente (toast). O que mudou foi medido; o que não
mudou foi herdado da r3 **sob identidade git declarada** — nenhum zero novo de
`axe` é publicado nesta rodada, porque nenhum DOM novo existe para medi-lo.

| | |
|---|---|
| ✅ **Zero marcação interativa nova no delta** | único `.tsx` de produto tocado: `revisao/page.tsx`, mapeamento de dados — **0** `aria-*`, `role=`, `tabindex`, handler ou elemento novo no diff |
| ✅ **B461 · B462 · B463 não pioraram** | arquivos-fonte **0-diff** (`button.tsx`, `signature-panel.tsx`, `checkbox.tsx`); §2 |
| ✅ **A copy nova não quebra os anúncios existentes** | ela entra por `toast.error`, nunca pelos `[aria-live]` por item nem pelo `role="status"` do resumo — a contagem da r3 (0 antes do clique) segue descrevendo o mesmo DOM |
| ✅ **Nomes, `for`/`id`, 2.5.3, foco** | herdados sob 0-diff — os nós que a r3 mediu são byte a byte os mesmos |
| 🟡 **1 observação NOVA, compartilhada com o gate irmão** | a instrução essencial do caminho do órfão vive só num canal de 8 s (§3) — a metade a11y do 🟡 §4 do `conserta-design-ruim-r4` |
| ⛔ **`axe` NÃO re-rodado** | e por isso nenhum `[]` novo é afirmado; o da r3 (Chrome real, 6 estados, `button-name` plantado ×4/×1) vale para o DOM que continua idêntico |

---

## 1 · Como foi medido — e o que foi deliberadamente herdado

**Medido nesta rodada:**

1. `git diff 866e54e..a4e8b1e -- packages/ui apps/web/components` → **vazio**.
   `git diff` do delta inteiro lido; o único `.tsx` de produto é
   `revisao/page.tsx` (6 linhas, dados). Zero atributos ARIA, roles, tabindex
   ou elementos novos.
2. O caminho da copy nova até a tela, conferido no fonte:
   `ActionResult.error` → `tratarFalhaDeAssinatura` → `toast.error(res.error)`
   (`signature-panel.tsx:433-449`; fluxos `:490`, `:610`, `:651`). Os
   `<span aria-live>` por item seguem mostrando só `ROTULO_DO_ESTADO`
   (`:887-892`) e o resumo segue `<p role="status">` condicional (`:955-975`).
3. O canal: `apps/web/components/app-toaster.tsx` — sonner com
   `DURACAO_MS = 8000`, `closeButton` (`"Fechar notificação"`), região
   `"Notificações"`, decisões de a11y do Épico 25 (WCAG 2.2.1/1.4.1), todas
   **anteriores e intocadas** nesta janela.
4. Comprimento das frases novas (régua de 2.2.1): órfã **170 caracteres ·
   28 palavras ≈ 8,4 s a 200 wpm**; integridade 135/23; papel 54/9. A
   recordista anterior do canal (`ASSINATURA_SEM_CONFIRMACAO`) tem ~152.
5. Testes rodados por mim: `nucleo-clinico-do-encontro-responde.test.tsx`
   (57/57 — a `ReviewClient` real montada com o formato novo da fronteira N5,
   incluindo os casos de foco/diálogo da superfície) ·
   `rotulo-de-artefato.test.tsx` (11/11) ·
   `pdf-assinado-carrega-o-prontuario.test.ts` (5/5). Árvore inteira medida
   pelo chamador: `lint` 0 · `check-types` 0 · `test` 0 (web **2184**) ·
   `build` 0.

**Herdado da r3, sob identidade git (0-diff) — declarado, não escondido:**

- o `axe` `[]` em Chrome real, 6 estados, **com defeito plantado**
  (`button-name ×4` e `×1`) — a regra "zero só com defeito plantado" desta
  rodada é atendida por **não publicar zero novo**: o DOM dos 6 estados é
  git-idêntico ao medido, e re-rodar mediria o mesmo documento;
- nomes acessíveis distintos, WCAG 2.5.3 nos 6 botões, `for`/`id` com âncora de
  um nó, ordem de tabulação (10 paradas), resgate de foco em 4 cenários, alvo
  de toque efetivo 44px.

⚠️ **Condição da herança**: ela morre no primeiro commit que tocar
`packages/ui/` ou `apps/web/components/`. Quem mudar lá, re-mede — inclusive o
`axe` com defeito plantado, como a r3 fez.

⚠️ O que o jsdom dos testes rodados NÃO prova (regra do `AGENTS.md`): nada de
foco/visibilidade afirmado a partir deles nesta rodada — os 57/57 entram aqui
como prova de que a tela de revisão **monta e responde** com a fronteira nova,
não como prova de comportamento de foco em navegador.

---

## 2 · Os 🟡 abertos com ID — re-conferidos, nenhum piorou

| ID | achado (r3) | estado em `a4e8b1e` |
|---|---|---|
| **B461** | botão de lote **sem nome acessível** durante o `loading` (`packages/ui/src/button.tsx`) | **inalterado** — arquivo 0-diff; o `aria-label` dos botões de item (que os imuniza) também intocado. Segue defeito de componente base, anterior ao sprint, com dono |
| **B462** | região viva **nasce junto com o texto** (`[aria-live]` = 0 antes do clique) | **inalterado** — `signature-panel.tsx` 0-diff; a condição `estado && estado !== "pendente"` (`:869`) e o `{resumo && …}` (`:955`) são os mesmos nós da r3. ⚠️ **A copy nova das actions NÃO é a copy que falta aqui**: o que a B462 espera é texto de ANÚNCIO de progresso ("Assinando Receita, 2 de 4"), que continua sem dono de produto — 4ª rodada atravessada |
| **B463** | `Checkbox` base `size-5` (20px), classe aberta | **inalterado** — `checkbox.tsx:16` 0-diff; recontado: **15 call-sites em código de produto**, o único com `toque-44` segue `signature-panel.tsx:835` |

Nenhum call-site novo de `<Label>`/`<Checkbox>` entrou no delta (recontagem:
157/15, idênticas à r3) — as classes não cresceram.

---

## 3 · 🟡 NOVO (compartilhado) — a instrução essencial do órfão só existe por 8 segundos

É o **mesmo achado** do §4 do `conserta-design-ruim-r4`, pela lente de
acessibilidade — **um achado, um futuro ID, duas lentes**; quem triar deve
tratá-los como um item só.

**Onde**: `apps/web/lib/actions/signature.ts:1540-1543` × o toast de 8 s.

A frase do caminho do órfão (*"O prontuário foi corrigido… ela não foi
aplicada… Confira o texto e assine novamente."*) é a única explicação que o
médico recebe de uma assinatura **paga e não aplicada**, e a única instrução do
que fazer. Medido: **28 palavras ≈ 8,4 s de leitura a 200 wpm, contra 8 s de
exibição** — é a mensagem mais longa do fluxo agora, e a primeira cuja perda
custa dinheiro para reconstituir (depois do toast, nenhum elemento persistente
da tela registra o episódio; a trilha grava no servidor, mas médico não lê
trilha).

**Pela régua de 2.2.1 (tempo ajustável)**: o canal tem as mitigações do Épico
25 — `closeButton`, pausa em hover do sonner — mas quem lê devagar (baixa
visão, 200% de zoom, leitor de tela em fala longa) depende de ALCANÇAR o toast
antes de ele sumir. ⚠️ **Não medi** o comportamento de pausa com foco de
teclado no toast nem o anúncio efetivo da frase em NVDA/VoiceOver — registro
como não-medido, não como violação afirmada. Por isso 🟡 e não 🔴.

**Correção proposta (não apliquei)**: dar pouso persistente ao desfecho no
fluxo individual — o lote já tem o `<p role="status">` do resumo; o individual
não tem equivalente. É o MESMO conserto que a B462 pede (região viva
pré-existente e consolidada), e a copy é de produto.
**Dono**: `product-manager` (copy e transparência de cobrança) +
`frontend-developer` (o pouso persistente).

**O resto da copy nova, pela lente a11y**: as quatro frases são texto pleno —
nenhuma depende de cor, ícone ou posição para significar (1.4.1 ok por
construção); nenhuma entra em região viva nova (nenhuma região foi criada);
literal única e decisão por `code` conferidas no gate irmão. O
**recondicionamento** da frase *"já está sendo assinado agora"* (só aparece
quando NÃO há assinatura paga pendente, `signature.ts:1010-1015`) reduz o tempo
em que um leitor de tela anuncia estado falso — ganho herdável pela **B468**,
cujo status fica com o dono dela.

---

## 4 · O que PASSA, com a origem de cada prova

| O que o gate afere | Veredito | Origem da prova |
|---|---|---|
| Nenhum controle novo sem nome/rótulo | ✅ | diff completo: zero marcação interativa nova |
| Rótulo associado, nomes distintos, 2.5.3 | ✅ | herdado sob 0-diff (r3, com âncoras) |
| Ordem de tabulação (AC-4.3.5) | ✅ | herdado sob 0-diff (r3: 10 paradas) |
| Foco durante/fim do lote | ✅ | herdado sob 0-diff (r3: 4 cenários, componente vivo) |
| Alvo de toque efetivo | ✅ | herdado sob 0-diff (r3: 44×44/44×40, âncora 20×20) |
| `axe` WCAG 2.1 AA | ✅ (r3) | herdado sob 0-diff — **nenhum zero novo publicado nesta rodada** |
| Reduced motion | ✅ estrutural | herdado sob 0-diff (r3; media query segue não emulada) |
| A tela de revisão monta com a fronteira N5 | ✅ | **rodado nesta rodada**: 57/57 com `approved.content` no formato novo |
| Copy nova não cria região viva nem estado ARIA novo | ✅ | **medido nesta rodada**: caminho action→toast conferido no fonte |

### AC-4.3.13 (`:manual`) — segue exatamente como a r3 o deixou

Nada desta janela automatiza o que faltava: **leitor de tela real** (fecha a
B462, a pronúncia de `14:42`/`·` — e agora também o anúncio e a pausabilidade do
toast do órfão, §3) · **toque de dedo em aparelho real** · **`:focus-visible`
com a aba em foco do sistema** · **`prefers-reduced-motion` acionado**.

---

## 5 · O que o VERDE desta rodada NÃO afirma

- **Nenhuma medição nova de `axe`, foco ou árvore de acessibilidade** — tudo
  isso é herança da r3 sob 0-diff, e caduca no primeiro commit de UI.
- **Nada sobre o anúncio efetivo das frases novas em leitor de tela** (canal
  sonner: região, `aria-live` interno, pausa por foco) — não medido; vai para o
  `:manual`.
- **Nada sobre a VERACIDADE do que o resumo anuncia** no cenário do deadline
  (F5/**B465**, que o `falhas` r5 mediu como PIORADO) — um `role="status"` que
  anuncia número falso é problema de VERDADE do dado, território do `falhas`;
  a estrutura do anúncio é que é daqui, e ela não mudou.
- **Nada sobre N6/N7/N8** e seus consertos (`ab547a1`/`754f4c5`/`fd60234`) —
  servidor, sem superfície de acessibilidade.
- **Nada abaixo de 375px** (faixa declarada pelo dono na trava do rótulo).

---

## Entreguei

- Veredito 🟢 contra `a4e8b1e` com o método de delta declarado: diff completo
  lido, **zero marcação interativa nova**, herança da r3 sob identidade git
  explícita e condicionada.
- B461/B462/B463 re-conferidos por 0-diff + recontagem de call-sites (157/15) —
  **nenhum piorou**, e a B462 segue sem a copy de produto que a destrava.
- O caminho da copy nova até a tela mapeado (action → toast; nenhuma região
  viva nova) e as quatro frases medidas em comprimento contra a janela de 8 s.
- 1 observação 🟡 nova (§3), compartilhada com o gate irmão como UM achado,
  com correção proposta e dono — **nada aplicado**.
- 3 arquivos de teste rodados por mim (73/73), usados apenas para o que jsdom
  pode provar.

## Decisões que tomei sozinho

- **Não re-rodei o `axe` e não publiquei zero novo.** Palpite: sob 0-diff dos
  componentes, re-rodar mede o mesmo DOM — e um zero novo sem defeito plantado
  violaria a regra do prompt. Se existir alguma via de mudança de DOM que o
  `git diff` não veja (não conheço nenhuma neste repo), a herança está furada.
- **Classifiquei o toast do órfão como 🟡 e não 🔴.** Palpite: as mitigações do
  Épico 25 existem (8 s, closeButton, pausa em hover) e eu não medi a falha de
  2.2.1 em navegador — afirmar violação sem medir seria a asserção sobre o
  objeto errado. Se o teste manual mostrar que o toast não é alcançável por
  teclado antes de sumir, sobe.
- **Tratei o achado §3 como UM item com o gate irmão**, para a triagem não
  criar dois IDs para a mesma frase. Se o dono preferir separar copy (produto)
  de pouso (frontend), são dois consertos do mesmo item, não dois itens.
- **Usei os 57/57 do jsdom só como prova de montagem/resposta**, nunca de foco
  ou visibilidade — é a regra permanente do `AGENTS.md`, e vale mesmo quando o
  verde ajudaria.

## Preciso que você faça

1. **Decidir o pouso persistente do desfecho do órfão (§3)** junto com a copy —
   é o mesmo pacote de decisão do §4 do gate irmão e da **B462** (a região viva
   consolidada com copy de anúncio). Três itens, um dono de copy:
   `product-manager`.
2. **B461 e B463 continuam esperando decisão de componente base**
   (`button.tsx` / `checkbox.tsx` — mudanças de `packages/ui` com gate
   próprio).
3. **AC-4.3.13 `:manual` segue com você** — e ganhou um sub-item novo: conferir
   se o toast do órfão é alcançável/pausável por teclado e como o leitor de
   tela o anuncia.
4. **Ler os dois relatórios r4 juntos**: o único achado novo do sprint na
   camada visual/a11y é a mesma frase, vista por duas lentes.
