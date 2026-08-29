# Pendências de go-live — painel administrativo

> Escrito em 16/08/2026, ao fim dos sprints 12 a 15 e dos quatro lotes de
> correção. Cobre o que o **painel** precisa antes do primeiro cliente pagante.
>
> ⚠️ **Conciliado em 28/08/2026** (só as divergências, não reescrito): a metade
> **(b) do B278** entrou na seção 3 — o `BUGS.md` já a declarava pendência de
> go-live e esta lista não a tinha —, a linha do **B97** ganhou a parte que já
> fechou, e a contagem de bugs virou **ponteiro** para `docs/BUGS-ABERTOS.md`.
> ⛔ **O resto não foi revisto contra o código**: os itens das seções 1, 2 e 4
> continuam datados de 16/08 e podem ter envelhecido.
>
> ⚠️ **Não substitui o `CHECKLIST-LANCAMENTO.md`**, que é o mapa do produto
> inteiro (jurídico, e-mail, infra, Stripe ao vivo). Este aqui é o recorte do
> backoffice, e onde os dois se tocam há ponteiro em vez de cópia — duas listas
> com o mesmo item divergem na primeira vez que alguém marca só uma.
>
> Régua de leitura: **bloqueia ou não bloqueia.** Bloqueador é o que não pode ter
> cliente real sem ele.

---

## 1. Bloqueia — nada abre sem isto

### 1.1 Credencial do Stripe sem a permissão que a suspensão exige (B80)

A restricted key de produção não tem `Subscriptions: write`. Sem ela a suspensão
falha no ponto em que já gravou a intenção local.

O painel **nomeia a permissão que falta** quando isso acontece (foi o que o B172
consertou), então o sintoma é legível — mas legível não é funcionando. Junto:
`SEGURANCA-ADMIN.md:159-160` e o docblock de `stripe-admin.ts` passam a mentir no
instante em que a permissão entrar, e precisam ser atualizados no mesmo passo.

### 1.2 O endpoint de produção precisa estar inscrito em `charge.refunded`

Implementado e testado desde o sprint 14 — é ele que faz um estorno feito no
Stripe virar linha no histórico do cliente.

⚠️ **A falha é silenciosa e assimétrica.** Sem a inscrição, o dinheiro volta do
mesmo jeito (o Stripe é a fonte da verdade); o que se perde é a nossa escuta, e o
painel continua dizendo "duplicada" para uma fatura já devolvida. A reação
natural de quem não sabe disso é **estornar de novo**, que é o erro mais caro dos
dois. O playbook do suporte manda conferir exatamente isso.

Confira a lista inteira do `HANDLED_EVENTS` (`packages/core/src/adapters/stripe-payment.ts`)
contra o dashboard na mesma sessão.

### 1.3 O `zyma_admin` e o `grant-admin-write.sql`

O painel roda como `zyma_admin` (BYPASSRLS), papel que **só existe em produção** —
em dev o painel usa `neondb_owner`. A permissão de escrita dele vem de
`packages/db/prisma/sql/grant-admin-write.sql`, que é **artefato manual, não
migration**: ninguém o aplica automaticamente.

⚠️ **Ele é allowlist explícita e não tem `ALTER DEFAULT PRIVILEGES`** — de
propósito. Isso significa que **toda tabela nova nasce invisível para o painel**
até alguém acrescentá-la ali. Rode-o depois da última migration, não antes.

### 1.4 As migrations pendentes

O repositório tem **43 migrations**; a última é `20260815000000_tenant_charge`.
As dos sprints 12 a 14 (custos, capital de giro, cobrança) **nunca foram
aplicadas em produção** — o ambiente de dev é outro banco desde 07/08.

⚠️ **`--shadow-database-url` apontado para o banco real APAGOU o banco em
06/08.** Existe hook bloqueando isso desde 07/08, e a regra continua: nunca editar
migration já aplicada, nunca apontar shadow para o real.

---

## 2. Decisões do dono — não são código. **Uma segue em aberto** (2.2)

### 2.1 ~~O fuso do custo medido (B227)~~ ✅ **DECIDIDO E FEITO em 17/08/2026**

O dono decidiu (**D77**) padronizar o fuso do dinheiro em **São Paulo**, e o
sprint 2 da `SPEC-PRE-PENTEST` executou. Os dois lados da fração agora
respondem à mesma pergunta; não há mais régua que "manda".

⚠️ **A janela era o argumento**: fazer isso custaria um backfill sobre dado de
dinheiro depois do primeiro lançamento em produção. Produção estava vazia, e foi
por isso que a decisão saiu agora.

⚠️ **E o diagnóstico original estava errado num ponto**: o denominador não era
São Paulo. Era o **B352** — `usagePeriod` derivava o mês em hora local do
processo (UTC na Vercel), então consulta feita entre 21h e meia-noite do último
dia do mês era debitada da franquia do mês seguinte. O descasamento não era
numerador × denominador: era o denominador brigando consigo mesmo.

### 2.2 Retenção do áudio da consulta — a sua proposta de 16/08

Hoje o áudio é **efêmero sempre**: apagado em `finally`, no sucesso e na falha, e
apagado também quando a franquia recusa (antes de qualquer processamento). É a
decisão registrada na arquitetura como *"áudio nunca persiste"*, e agora ela tem
trava (`scribe-worker-audio.test.ts`, seis testes).

Sua proposta — guardar por ~3 minutos para tentar reprocessar — **resolve um dos
dois ramos e não o outro**, e vale separar:

| Ramo | A janela ajuda? |
|---|---|
| **Falha de processamento** (Deepgram/Anthropic fora do ar) | **Sim.** É transitória por natureza, e hoje se o ASR falhar não sobra nem transcript: a consulta se perde inteira. |
| **Recusa por franquia** | **Não.** A recusa é definitiva até virar o mês ou trocar de plano — três minutos não mudam nada, e ninguém concede exceção nesse prazo. |

⚠️ **E há uma dependência jurídica antes do código.** O `CHECKLIST-LANCAMENTO`
registra que a cláusula de gravação de áudio e uso de IA está **ausente** do
documento legal. Criar janela de retenção — mesmo curta, mesmo local — é mudar a
postura de privacidade sobre dado pessoal sensível antes de o texto que a
sustenta existir.

**Recomendo nesta ordem:** (1) a cláusula entra no jurídico; (2) a janela vale só
para o ramo de falha de processamento, com prazo escrito no código e apagamento
garantido por job, não por esperança; (3) a recusa por franquia continua
descartando na hora, e a tela diz por quê. Enquanto (1) não acontece, o
comportamento atual é o defensável.

### 2.3 RBAC no painel — ⚠️ NÃO BLOQUEIA (decisão do dono, 16/08/2026)

O gatilho da DIV1 é *"a primeira pessoa de suporte que não seja sócia"*, e o
sprint 15 nasceu disso — a frase foi *"pode não ser eu como respondente"*. Eu
tinha listado como bloqueador; **o dono decidiu que é feature futura**, e a
decisão fica aqui em vez de eu insistir na lista.

O que continua verdade, para quando alguém retomar: o painel **não tem papéis**,
quem entra vê tudo, e o playbook do suporte escreve a divisão "você resolve /
precisa do dono" como **convenção declarada** — não como trava de software. Isso
é aceitável enquanto só sócios entrarem; no dia em que a primeira pessoa de fora
receber acesso, a convenção passa a ser a única coisa entre ela e o botão de
suspender clínica.

---

## 3. Não bloqueia, mas morde cedo

| # | O que é | Por que dói cedo |
|---|---|---|
| **B60** | E-mail de resposta do suporte em produção | O suporte responde e o cliente não recebe — a falha aparece na primeira semana |
| **B305** | O caminho de escrita do capital de giro nunca foi exercido | Feature do sprint 13 que ninguém rodou uma vez com dado real |
| ~~**B119**~~ | ~~O documento estica além do conteúdo no shell~~ | ✅ **não reproduz (17/08)** — medido no navegador, com sessão autenticada: linha do tempo inflada a 3872px, teto de 420px encolheu o documento de 5669 para 2218, **sobra zero**. ⚠️ A causa do desaparecimento NÃO foi encontrada — sete commits passaram pelo shell entre o registro e a medição. Pode voltar sem aviso |
| ~~**B54**~~ | ~~Fuso do editor de avisos~~ | ✅ **corrigido (17/08)** — sprint 2 da `SPEC-PRE-PENTEST`. Editor e tabela passaram a usar a mesma régua (São Paulo), com trava que renderiza as DUAS telas sob `TZ=UTC` e compara. Reverter o B54 hoje reprova com `expected '06:00' to be '03:00'` |
| ~~**B64 · B65**~~ | ~~Foco do diálogo de fechar chamado · corrida do `lastMessageAt`~~ | ✅ **fechados em 17/08/2026** — sprint 1 da `SPEC-PRE-PENTEST`. Fechar virou botão com `AlertDialogTrigger` próprio; a comparação do carimbo passou para o `where` do `updateMany` nos três pontos do `apps/web`, e `nextLastMessageAt` foi apagada. ⚠️ Uma ressalva sobrevive ao fechamento: a medição de FOCO em navegador não foi refeita (o painel exige 2FA) e o jsdom não reproduz o defeito antigo — ver `docs/gates/1-acessibilidade.md` §3.1 |
| **B63** | `Select` aberto quebra `aria-hidden-focus` | É do Radix (2.3.3, com 2.3.7 publicado). ⚠️ **Não foi consertado de propósito**: bumpar a dependência sem poder rodar axe contra o painel autenticado é trocar um defeito medido por uma esperança |
| **B97** | CSP ausente no painel | O `apps/web` tem `Report-Only` + coletor; o painel não tem nem isso. O caminho é portar o par, coletar uma semana, só então decidir enforcing. ⚠️ **Parte já fechada**: o comentário do `next.config.ts` parou de prometer um prazo vencido — a CSP em si continua ausente, e a data dela mora AQUI. Estado exato no `BUGS.md` |
| **B278 (b)** | Campo de mês sem fallback fora do Chrome | O `<input type="month">` do diálogo de custos não existe em **Safari iOS nem Firefox**: degrada para texto livre, e a ajuda pressupõe um seletor que ali não há. O `SalvarCustoSchema` protege o DADO — o que falha é a tela. ⚠️ Entrou aqui em 28/08 porque o `BUGS.md` já declarava a metade (b) como "pendência de go-live" e **esta lista não a tinha** — a metade (a) está corrigida. É a CAUSA de fundo do B302 e do B311, os dois já fechados por cima dela |

---

## 4. Cobertura que ainda não existe — e o que ela deixa passar

Achados do `evaluator` no sprint 15, e o motivo de estarem aqui e não só no
`BUGS.md`: **são comportamentos que o produto declara e ninguém guarda.**

- **B351 (a)** — matar o gate de assinatura mantendo o `redirect` no lugar deixa
  **web 445/445 verde**. É o gate que bloqueia clínica inadimplente.
- **B351 (c)** — inverter a decisão do feed ICS para clínica suspensa: idem.
- **B351 (b)** — ✅ **fechado nesta passada.** O descarte do áudio ganhou seis
  travas, incluindo os dois ramos e o zeramento do `audioKey` no rascunho.
- **B127** — nada na suíte mede **layout**. `jsdom` devolve zero em
  `getBoundingClientRect`, então altura de documento, `sticky` sem efeito e caixa
  que não recorta são invisíveis por construção. É por isso que o B119 e o B120
  precisaram do seu olho.

---

## 5. O que NÃO está aqui, e por quê

- **Jurídico, e-mail, infra e Stripe ao vivo** — moram no
  `CHECKLIST-LANCAMENTO.md`, seções A1 a A3. Copiar para cá criaria duas listas
  que divergem.
- **Os 🔵 de processo** (B212, B213, B326, B328) — são sobre como os gates rodam
  entre si, e não afetam o cliente.
- **O pentest** — é o **sprint 6** da SPEC, ainda `pending`. Ele não é uma
  pendência de go-live: é trabalho a fazer, e a próxima coisa da fila.

---

## Estado dos bugs — a contagem NÃO mora aqui

⛔ **Este documento não republica número de bug.** A contagem viva é gerada de
`docs/BUGS.md` e mora em **`docs/BUGS-ABERTOS.md`**; regenere com
`python .claude/bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md`.

Por que virou ponteiro (28/08/2026): a contagem congelada aqui dizia *"277
registrados · 19 abertos"*, de 16/08 — e o log já estava em **374 linhas · 43
abertas · 2 bloqueadas · 329 fechadas**. Duas listas com o mesmo número divergem
na primeira vez que alguém atualiza só uma, e esta divergiu por 12 dias. O que
esta lista guarda é **quais itens bloqueiam o go-live do painel**, não quantos
existem.

⚠️ A contagem publicada já esteve **errada por 41 entradas** — trinta e dois
achados estavam consertados no código e ainda constavam abertos, porque conciliar
o `BUGS.md` não era passo do fluxo (**B336**). A régua agora é: conciliar no fim
de cada leva, conferindo `git log --format=%b` contra o `grep aberto`.
