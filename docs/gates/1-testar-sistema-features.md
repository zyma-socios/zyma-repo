# Gate `testar-sistema:features` — Sprint 1 da **SPEC-PRE-PENTEST** (As duas corridas do suporte)

> ⚠️ **Leia o número com o nome da spec.** Esta pasta é compartilhada e os
> arquivos `4-` a `15-` são sprints da `SPEC-ADMIN-OPERACAO`. Este `1-` é da
> `SPEC-PRE-PENTEST` — a `SPEC-ADMIN-OPERACAO` também tem um sprint 1, e ele
> **não tem artefato por decisão** (ver o README desta pasta, "O que NÃO
> existe"). Os dois não se confundem no disco porque aquele nunca teve arquivo.

- **Data**: 2026-08-17
- **Skill**: `testar-sistema`, passo 1 (features implementadas contra a SPEC)
- **Árvore**: branch `dev`, sobre `550e063`, com as mudanças deste sprint
- **Escopo**: B65 (comparação de `lastMessageAt`) e B64 (foco do diálogo de
  fechar chamado) — os seis acceptance criteria do `sprints[0]`
- **Veredito**: 🟢 **PASSA** — os seis critérios exercitados, cada um com o lado
  vermelho medido por mutação (§3). **Uma ressalva de método fica registrada e
  não é cosmética: o jsdom NÃO reproduz o defeito de foco do B64** (§4).

> **Quem rodou**: o mesmo agente que codou o sprint. Vale o alerta de sempre —
> um par independente veria cenários fora desta lista.

---

## 1. Critério a critério

| # | Critério (resumido) | Onde se roda | Resultado |
|---|---|---|---|
| 1 | Duas respostas CONCORRENTES não fazem `lastMessageAt` retroceder | `apps/web/test/support-corrida-lastmessageat.test.ts` — "a que commita por último, com leitura obsoleta, NÃO puxa o carimbo para trás" | 🟢 |
| 2 | A comparação acontece no BANCO; apagar a condição reprova o 1 | idem — "a escrita do carimbo leva a condição `lastMessageAt < $novo` no `where`" + "com a condição APAGADA a corrida volta" | 🟢 |
| 3 | `nextLastMessageAt` some ou fica restrita, com o motivo escrito | **apagada**; lápide em `packages/contracts/src/support.ts` e nota em `avancarLastMessageAt` | 🟢 |
| 4 | O diálogo recebe o foco na PRIMEIRA abertura | `apps/admin/test/suporte-fechar-dialogo-foco.test.tsx` — "abre pela PRIMEIRA vez e o foco está DENTRO do diálogo" (+ variante por teclado) | 🟢 com ressalva (§4) |
| 5 | O gatilho sai do `Select`; o temporizador de zero milissegundo some junto | idem — "o diálogo abre no MESMO turno do clique" e "o seletor de estado NÃO oferece 'Fechado'" | 🟢 |
| 6 | Trocar para estado que NÃO é fechar continua sem diálogo | idem — três casos ("Em andamento", "Respondido", estado igual) | 🟢 |

### 1.1 O que mudou no código

**B65** — `apps/web/lib/actions/support.ts` passou a chamar
`avancarLastMessageAt` (`@repo/db/support-reply`) nos **três** pontos de escrita
do carimbo: abertura (`:162`), resposta e reabertura (`:404`). A receita **não
foi desenhada aqui** — ela existia no lado do painel desde o sprint 3 da
`SPEC-ADMIN-OPERACAO`, com o docblock que explica a mecânica sob READ COMMITTED.
Este sprint aplicou.

⚠️ **Divergência doc↔código, reportada e não resolvida em silêncio** (AGENTS,
regra 1): a spec descreve os dois call-sites como *"a resposta do usuário e a
reabertura"*. As **linhas** que ela cita (`:156` e `:396`) estão certas, mas a
primeira é a **abertura do chamado** (`createSupportTicket`), não a resposta. A
resposta e a reabertura são o mesmo call-site (`replySupportTicket`), porque
reabrir é responder com `reabrir: true`. Os três foram migrados de qualquer
forma, então a correção é de rótulo e não de escopo.

`carregarChamadoVisivel` **deixou de devolver `lastMessageAt`** — era o valor que
alimentava a comparação em memória, e nenhum dos dois consumidores o usa mais.

**B64** — `ticket-actions.tsx`: "Fechado" saiu da lista do `Select` e fechar
virou um botão com `AlertDialogTrigger` próprio. Sem dois `FocusScope`
disputando, não há nada de que fugir, e o adiamento por um tick foi embora.

---

## 2. As duas decisões que o sprint tomou, e que o critério pedia

### 2.1 `nextLastMessageAt` foi APAGADA, não restringida (critério 3)

O critério permitia as duas saídas. A escolha e o porquê estão escritos na
lápide de `packages/contracts/src/support.ts`, no lugar exato onde a função
morava, e resumem-se a isto: sobrou **um** call-site sem concorrência (a
abertura, onde a linha nasce dentro da própria transação) e ele passou a usar a
mesma chamada dos outros. Manter uma segunda forma viva para um único uso é o
resíduo que faz a próxima pessoa copiá-la para onde ela não vale.

Os três testes dela em `support.test.ts` saíram **inteiros**, e o comentário no
lugar diz por quê: eles provavam a comparação em memória e ficavam verdes com o
defeito de pé. Reapontá-los para a função nova produziria um teste sequencial
que passa nos dois mundos.

### 2.2 O `Select` passou a listar TRÊS estados (consequência do critério 5)

"Fechado" só volta à lista quando o chamado **já está** fechado — sem um item
casando com o `value`, o `Select` do DS fica sem rótulo e o gatilho aparece em
branco. É a mesma armadilha do `RESPONSAVEL_DESCONHECIDO` daquele arquivo, e há
trava para ela ("chamado já FECHADO: o seletor continua rotulado").

---

## 3. As mutações — cada trava com o lado vermelho medido

Todas aplicadas na árvore, rodadas e revertidas em 17/08/2026.

| # | Mutação | Alvo | Resultado |
|---|---|---|---|
| M1 | O carimbo volta a ser calculado em memória **e** a chamada nova permanece (versão "cinto e suspensório") | B65 | ✅ 2 travas mortas — final 11h em vez de 12h |
| M2 | O código **original inteiro**: comparação em memória e a chamada nova removida | B65 | ✅ 4 travas mortas, incluindo as duas que afirmam o `where` |
| M3 | `condicaoSqlApagada` — o dublê ignora o `lt` do `where` | B65 | ✅ a corrida volta; é a mutação que vive DENTRO da suíte |
| M4 | Componente antigo restaurado do `HEAD` | B64 | ✅ 8 de 12 travas mortas |
| M5 | O adiamento por um tick reintroduzido, com o botão mantido | B64 | ✅ 1 trava morta — e é a **única** que o pega (§3.1) |

### 3.1 A mutação que separou trava de decoração

A M5 é a mais informativa do gate. Com o botão no lugar e só o adiamento de
volta, **doze das treze travas continuaram verdes** — inclusive as de foco.
Apenas "o diálogo abre no MESMO turno do clique" reprovou.

Isso diz duas coisas. A primeira: aquela trava é a que fiscaliza o critério 5, e
ela é comportamental (`fireEvent.click` síncrono, sem `await` e sem adiantar
timer), não uma busca por literal — a lição do B343 e do B345. A segunda: as
travas de foco **não** são a prova do critério 5; são a prova do desenho novo.

### 3.2 Uma mutação inválida, registrada porque quase passou por prova

A primeira tentativa da M2 foi `git checkout` dos dois arquivos do `apps/web`.
As **sete** travas ficaram vermelhas — e por um motivo errado: o código
restaurado importa `nextLastMessageAt`, que este sprint apagou, então tudo
morria no import e caía no `catch` genérico da action. Vermelho pelo motivo
errado se parece muito com o vermelho certo. A M2 válida é a que reintroduz a
comparação em memória **inline**, sem depender do que foi removido — e aí o
placar honesto é 5 vermelhas e 2 verdes, com as duas verdes nomeadas no próprio
arquivo de teste (o empate, que não é corrida, e o cruzamento na ordem em que a
receita do painel salva sozinha).

---

## 4. ⚠️ O que este gate NÃO conseguiu provar — e a ressalva do critério 4

**O jsdom não reproduz o defeito de foco do B64.** Medido, não suposto: com o
componente ANTIGO montado, abrindo o diálogo pelo caminho antigo (escolher
"Fechado" no `Select`), o foco em jsdom foi para o botão **"Cancelar", dentro do
diálogo** — ou seja, o ambiente diz que estava tudo bem.

| Ambiente | Onde o foco caía com o código antigo |
|---|---|
| Navegador, com teclado (medição do sprint 12, no comentário do código) | no gatilho, **atrás do overlay** — 0 de 4 aberturas entravam no diálogo |
| jsdom (esta medição, 17/08/2026) | **dentro** do diálogo, no "Cancelar" |

Consequência a dizer em voz alta: a trava "abre pela PRIMEIRA vez e o foco está
DENTRO do diálogo" satisfaz o observável que o critério 4 pede e serve de
regressão **daqui para a frente**, mas ela **não** é a prova de que o defeito
existia — ela teria passado no código quebrado. Quem sustenta o critério 4 é a
**mudança de causa** (um `FocusScope` em vez de dois, provada pelas travas de
estrutura e pela M5) mais a medição de navegador que o próprio código antigo já
carregava registrada.

**Medição em navegador não foi refeita**: o painel exige sessão com 2FA e não há
uma nesta máquina — é a mesma fronteira declarada no `12-acessibilidade.md` e no
`custos-gate-a11y.test.tsx`. Fica como **não medido nesta rodada**, não como
aprovado.

Também **não** rodaram, e não são deste gate: passo 3 (carga) e passo 4 (stress
de arquitetura) — a superfície é uma condição a mais num `where` e um botão.

---

## 5. Suítes, antes e depois

| Pacote | Antes | Depois | Delta |
|---|---|---|---|
| `web` | 451 (+6 skipped) | **458** (+6 skipped) | +7 (o arquivo de corrida) |
| `admin` | 1167 | **1184** | +17 (o arquivo do diálogo) |
| `@repo/contracts` | 478 | **475** | −3 (os testes de `nextLastMessageAt`, apagados com ela) |
| `@repo/core` | 565 | 565 | — |

`check-types` e `lint` verdes em `web`, `admin`, `@repo/contracts` e `@repo/db`.
`scripts/check-admin-access.mjs` verde (nada novo importa `@repo/db` no painel).
