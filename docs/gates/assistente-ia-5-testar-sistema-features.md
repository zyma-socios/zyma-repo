# Gate `testar-sistema:features` — Sprint 5 da `SPEC-ASSISTENTE-IA`

> Rodado em 22/08/2026, modo 🟡 moderado, workflow W2.
> Sprint: **5 — Agir pelo usuário** · risco **alto** · 4 features · 18 criteria.
>
> ⛔ **O nome deste arquivo tem o prefixo `assistente-ia-5-` de propósito.** Já
> existem `5-testar-sistema-features.md` e outros quatro `5-*` em `docs/gates/`,
> e eles são da `SPEC-ADMIN-OPERACAO`. Escrever sem o prefixo apaga o trabalho de
> outro sprint.

## Veredito

🟢 **PASSA**, com **2 achados abertos** — nenhum bloqueante, os dois declarados
abaixo com o que se decidiu sobre cada um.

## 1. Os 18 criteria, um por um

Cada linha aponta o `it()` que prova o critério. ⚠️ A contagem considera **só**
tags no título de um caso — que é a régua da **B414**: o `check-spec-tags` valida
tag EXISTENTE, não cobertura, e critério sem nenhum teste taggeado passa verde
naquela trava.

| # | critério | casos | primeiro caso | veredito |
|---|---|---|---|---|
| 5.1.1 | migration aditiva, RLS, índice `(state, expiresAt)`, FK composta | 5 | `packages/db/test/assistant-proposal.db.test.ts:107` | 🟢 |
| 5.1.2 | expiração é do RELÓGIO, na leitura | 9 | `packages/db/test/assistant-proposal.test.ts:39` | 🟢 |
| 5.1.3 | confirmar duas vezes → 409, transição condicional no UPDATE | 4 | `packages/db/test/assistant-proposal.db.test.ts:246` | 🟢 |
| 5.2.1 | as 7 ferramentas chamam as 7 actions; nenhuma escreve sozinha | 8 | `apps/web/lib/assistant/escrita-estatica.test.ts:79` | 🟢 |
| 5.2.2 | 🔴 o laço NÃO alcança executor de escrita | 3 | `apps/web/test/assistant-escrita.db.test.ts:266` | 🟢 |
| 5.2.3 | 🔴 argumentos vêm do BANCO | 2 | `apps/web/test/assistant-escrita.db.test.ts:306` | 🟢 |
| 5.2.4 | `can()` roda de novo na confirmação → 403 | 1 | `apps/web/test/assistant-escrita.db.test.ts:343` | 🟢 |
| 5.2.5 | DOIS `AuditLog` por confirmação | 1 | `apps/web/test/assistant-escrita.db.test.ts:387` | 🟢 |
| 5.2.6 | o aviso de dado de paciente no cartão de suporte | 4 | `apps/web/lib/assistant/propostas.test.ts:96` | 🟢 |
| 5.2.7 | recusa da action vira motivo legível + REJECTED | 1 | `apps/web/test/assistant-escrita.db.test.ts:452` | 🟢 |
| 5.3.1 | foco ao aparecer, anunciado, Esc não confirma | 3 | `apps/web/components/assistant/proposta-card.test.tsx:64` | 🟢 |
| 5.3.2 | contagem regressiva; vencido tira o botão do DOM | 3 | `apps/web/components/assistant/proposta-card.test.tsx:127` | 🟢 |
| 5.3.3 | os seis estados | 7 | `apps/web/components/assistant/proposta-card.test.tsx:58` | 🟢 |
| 5.3.4 | 375px: empilha, botão alcançável sem rolagem | 3 | `apps/web/components/assistant/proposta-card.test.tsx:254` | 🟢 * |
| 5.4.1 | a marca chega à tela nomeando o horário | 2 | `apps/web/test/assistant-marca-horario.db.test.tsx:246` | 🟢 |
| 5.4.2 | resposta certa não é marcada; sem ferramenta, também não | 2 | `apps/web/test/assistant-marca-horario.db.test.tsx:298` | 🟢 |
| 5.4.3 | a marca não corrige e não esconde | 1 | `apps/web/test/assistant-marca-horario.db.test.tsx:283` | 🟢 |
| 5.4.4 | incompleta e horário convivem | 1 | `apps/web/test/assistant-marca-horario.db.test.tsx:332` | 🟢 |

**\* AC-5.3.4** — a parte automatizável (empilhamento, ausência de rolagem
aninhada, alvos de 44px) é lida do FONTE, no método do `AC-4.3.6`; jsdom não faz
layout e medir nele passaria com qualquer CSS. A conferência **visual a 375px**
foi **APROVADA POR DECLARAÇÃO DO DONO em 22/08/2026**, com estas palavras: *"a
geometria pode considerar como aprovado"*.
⚠️ **Isso é uma declaração, não uma medição** — está escrito assim de propósito,
no precedente da D141: a assinatura registra o que a pessoa disse, não o que ela
mediu. Quem quiser a medição precisa do aparelho, porque
`env(safe-area-inset-bottom)` vale **zero** no DevTools.

## 2. O sensor de discriminação — o que ele achou

A régua de valor, executada: quebrar o código de propósito e ver se a suíte
percebe. Rodado nos arquivos que implementam os criteria de **risco** (a 5.2 é
categoria `auth`; a 5.1 escreve a linha que autoriza a escrita).

**Ele achou três buracos reais, e todos os três viraram teste.**

| passe | alvo | sobreviventes | o que era |
|---|---|---|---|
| 1º | `packages/db/src/assistant-proposal.ts` | **6** | a projeção de `lerProposta` não era conferida por caso nenhum do pacote |
| 2º | idem | **4** | `rejeitarPropostaPendente` **não tinha teste nenhum** contra o banco |
| 3º | idem (`--max 30`, sem truncamento) | **2** | só declarações de TIPO |
| 1º | `apps/web/lib/actions/assistant.ts` | **6** | os quatro caminhos de recusa da confirmação — inclusive o **409** que o AC-5.1.3 nomeia |
| 2º | idem | **5** | a `rejectAssistantProposal` inteira, testada só contra dublê |
| 3º | idem (`--max 20`, sem truncamento) | **2** | só declarações de TIPO |

☠️ **O achado mais caro foi o 409.** O `AC-5.1.3` diz *"a segunda devolve 409 e
NÃO executa"*, e o que existia era prova da primitiva (`tomarPropostaPendente`
devolve `ja_decidida`). O **mapeamento para 409** — que é a letra do critério —
nunca tinha sido exercitado: o sensor virou o `ok: false` do bloco de recusa em
`true` e a suíte continuou verde. Uma recusa que respondesse "pronto" faria o
cartão dizer *confirmado* numa segunda tentativa que não executou nada.

☠️ **O segundo é a rejeição.** Ela era testada só contra DUBLÊ, no cartão — e
dublê confirma a forma que eu escrevi. Contra o banco, três guardas sobreviviam:
a de vencida, a de já-decidida e o próprio `count === 1`. A mutação daquele
comparador faz a rejeição que FUNCIONOU responder "não deu" — e a que não
funcionou responder "pronto".

**Os 2 sobreviventes que restam em cada arquivo são declarações de tipo**
(`readonly ok: true` / `readonly ok: false`). Não são ritual e não ficam no
limbo: **quem os pega é o compilador**, e isso foi VERIFICADO, não suposto —
aplicada a mutação, `tsc --noEmit` reprova com `TS2322` apontando a linha. O
`--cmd` do sensor é a suíte; o `check-types` é outro gate do mesmo pipeline.

## 3. Casos alternativos da SPEC exercitados

Os `casos_alternativos` são metade do escopo, não decoração. Todos com caso:

- expira sem job → **EXPIRED na leitura** (`assistant-proposal.test.ts:39`)
- duas confirmações juntas → uma executa, a outra 409 (`…db.test.ts:246`)
- proposta de outro tenant → RLS barra antes da lógica (`…db.test.ts:298`)
- índice ausente → conferido no catálogo, não em TODO (`…db.test.ts:125`)
- laço tentando escrever → agenda VAZIA + PENDING (`assistant-escrita.db:266`)
- papel muda entre propor e confirmar → 403 (`assistant-escrita.db:343`)
- cliente mandando `args` → não há por onde (`assistant-escrita.db:306`)
- action recusa → motivo DELA + REJECTED (`assistant-escrita.db:452`)
- um `AuditLog` só → reprova; são dois (`assistant-escrita.db:387`)
- prazo vence com o cartão aberto → botão SAI do DOM (`proposta-card:133`)
- Esc → fecha, não confirma (`proposta-card:83`); Enter idem (`:94`)
- 375px → empilha (`proposta-card:250`)
- cartão sem foco → recebe o foco (`proposta-card:64`)
- resposta certa → sem marca (`assistant-marca-horario:298`)
- sem ferramenta → sem marca (`assistant-marca-horario:306`)
- mensagem vinda do banco um dia → a marca NÃO estará lá (D142, gatilho escrito)

## 4. Números

Medidos nesta rodada, não copiados do sprint anterior:

| pacote | antes (fim do sprint 4) | agora |
|---|---|---|
| `@repo/core` | 873 | **873** |
| `@repo/contracts` | 529 | **529** |
| `@repo/db` (`RUN_DB_TESTS=1`) | 189 | **212** |
| `apps/web` (sem banco) | 771 + 25 pulados | **800 + 45 pulados** |

Em recorte, por causa da **B407** (a suíte do `web` com banco reprova um caso
diferente por rodada sob contenção — o sinal não é confiável em rodada cheia):

- `assistant-escrita.db.test.ts` — **15/15**
- `assistant-marca-horario.db.test.tsx` — **6/6**

`pnpm lint` da raiz **verde**, lido do COMEÇO: 4 travas + 7/7 do turbo.
`pnpm check-types` **8/8**.

⚠️ **Os 45 pulados do `web`** são os arquivos `.db` sem `RUN_DB_TESTS`. Skip não
prova nada — por isso os dois foram rodados em recorte e estão acima.

## 5. Achados abertos

| # | achado | severidade | decisão |
|---|---|---|---|
| A1 | `revalidatePath` é chamado DENTRO do `try` das actions de produção: fora de uma request ele lança, e a action devolve `{ok:false}` **depois de ter escrito**. Latente em produção (lá sempre há request); em bancada, obriga o dublê de `next/cache`. | 🔵 | **NÃO registrar** — decisão do dono em 22/08/2026. Fica aqui como registro do gate. |
| A2 | O `AC-5.2.4` fala em *"o papel virar SECRETARIA"*, e **SECRETARIA PODE agendar** (a recepção marca consulta — está na matriz de permissões). O par que exercita o gate é `patientStage:manage`. | 🔵 | **Não alterar o critério** — decisão do dono em 22/08/2026. O teste usa o funil e o comentário dele explica por quê. |

## 6. O que este gate NÃO cobre

- **Falhas** (dependência caída, concorrência, dado sujo) — é o
  `testar-sistema:falhas`, gate próprio deste sprint, ainda por rodar.
- **Segurança** — `verificar-seguranca:full`, idem.
- **Carga e arquitetura** (passos 3 e 4 da skill): **não rodados**, e é decisão
  de escopo — este sprint não muda o perfil de carga do produto. A escrita passa
  pelas MESMAS actions que a interface já usa, com o mesmo custo por chamada; o
  que ele acrescenta é uma linha por proposta numa tabela nova, com índice. ⚠️ Se
  alguém quiser o número, o gargalo a medir é o provedor de LLM, que já era o
  gargalo antes deste sprint.
- **Produção**: a migration foi aplicada em **dev**
  (`ep-falling-mouse-ac8j4kxb`). Quem confere produção é o dono, com
  `packages/db/scripts/conferir-sprint5-prod.mts <host>` — somente leitura, com
  fusível de host. Rodado contra dev: **8/8**.
