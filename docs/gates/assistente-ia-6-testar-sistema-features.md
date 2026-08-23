# Gate `testar-sistema:features` — Sprint 6 da `SPEC-ASSISTENTE-IA`

> Rodado em 22/08/2026, modo 🟡 moderado. Escopo `:features` (Passo 1 da skill):
> os 5 acceptance criteria e os 4 `casos_alternativos` da feature 6.1, mais o
> sensor de discriminação sobre os arquivos de risco.
> ⛔ Prefixo `assistente-ia-6-` obrigatório — `6-*` sem prefixo é da
> `SPEC-ADMIN-OPERACAO`.

## Veredito

🟢 **PASSA** — **2 achados encontrados e CORRIGIDOS na mesma rodada**, os dois
pelo sensor de discriminação e nenhum pela leitura do código. Mais **1 achado
🔵 FORA DO ESCOPO**, registrado como **B416** e deixado aberto de propósito.

⚠️ **O `AC-6.1.5` sai daqui como PARCIAL**, não como aprovado: o que este gate
mede dele é a relação estrutural. A medição a 375px é do gate
`conserta-design-ruim` e não foi feita aqui.

## Baselines medidas

| pacote | antes (fim do sprint 5) | agora |
|---|---|---|
| `apps/web` | 805 + 50 pulados | **852 + 50 pulados** |
| `@repo/contracts` | 529 | **537** |
| `@repo/core` | 873 | **873** (intacto) |

`pnpm lint` da raiz **verde**, com as quatro travas pré-turbo lidas no COMEÇO da
saída (`check-disabled-code`, `check-fuso`, `check-provider-error-body`,
`check-spec-tags`). `npx tsc --noEmit` limpo em `apps/web` e em
`packages/contracts`.

## Critério a critério

| critério | veredito | prova |
|---|---|---|
| `AC-6.1.1` | 🟢 PASSA | `superficies-sprint6.test.ts:73-107` — as quatro no registro, e os conjuntos registro↔contrato batem **nos dois sentidos** |
| `AC-6.1.2` | 🟢 PASSA | `ask-about-button.test.tsx:80-146` — o corpo é inspecionado por CHAVES; `superficies-sprint6.test.ts` prova o descarte no servidor |
| `AC-6.1.3` | 🟢 PASSA | as **duas** metades: `ask-about-button.test.tsx:148-190` (botão) e `test/assistant-superficie-403.test.ts` (rota real, 8 casos) |
| `AC-6.1.4` | 🟢 PASSA | `ask-about-button.test.tsx` — `new Set(rotulos).size === 4` |
| `AC-6.1.5` | 🟡 **PARCIAL** | `assistant-exposicao-e-geometria.test.ts` prova a relação (caixa de 32px casada com o `MetricCard`, substituição do ícone, alvo de 44px). ⛔ **A medição a 375px é do gate de design** |

### Os quatro `casos_alternativos`

| caso | veredito | onde |
|---|---|---|
| papel sem permissão: botão não renderiza **E** rota devolve 403 | 🟢 | `ask-about-button.test.tsx` + `assistant-superficie-403.test.ts` |
| número da tela viajando no corpo: o teste inspeciona e reprova | 🟢 | `ask-about-button.test.tsx:100-133` (envelope) + `superficies-sprint6.test.ts` (`.strict()` no servidor) |
| quatro rótulos iguais: reprova | 🟢 | o `Set` de tamanho 4 |
| cartão denso a 375px: ícone no cabeçalho, sem linha nova | 🟡 | relação provada; medição é do gate de design |

## ☠️ Achado 1 — dois dos oito KPIs podiam SUMIR sem nenhum teste ficar vermelho

**Como apareceu**: o sensor de discriminação sobre `apps/web/lib/assistant/surfaces.ts`.
Negar `if (k.documentadasNaSemana !== null)` (linha 227) e
`if (k.prontuariosAssinados !== null)` (linha 230) **sobrevivia**.

**O que estava faltando, e é a forma do buraco**: os casos que eu tinha escrito
afirmavam a **ausência** do que não pode vazar (o caixa para a SECRETARIA, o
prontuário para quem não tem `read_metadata`) e **nenhum** afirmava a **presença**
do que tem de estar lá. Uma suíte inteira sobre exposição, cega para omissão.

**O que a pessoa perderia**: a assistente recebe **seis** números onde a tela
mostra oito e responde assim mesmo. É a regra do "Não repetir" com três IDs de
lastro (**B402**, **B410**, `estado_do_plano` sem o nome do plano): *quando a
ferramenta não devolve aquilo sobre o que a pergunta é, ela IMPROVISA*.

**Correção**: caso novo em `superficies-sprint6.test.ts`, afirmando os oito
números **um a um** (contar partes passaria se alguém trocasse um por outro).

**Mutação**: as duas passaram a morrer. Reconferido rodando o sensor de novo.

## ☠️ Achado 2 — o filtro do caixa confiava no LEITOR, não na própria permissão

**Como apareceu**: uma fixture que se recusou a fazer o trabalho do código. O
dublê de `lerKpisDoPainel` devolve `caixaDeHojeCents` **sempre preenchido**, e o
resolvedor filtrava por `k.caixaDeHojeCents !== null` apenas — quer dizer,
delegava a decisão de exposição ao leitor.

**Por que não vazava em produção**: o leitor honra o flag e devolve `null`. Mas
"não vaza porque a OUTRA camada está certa" é precisamente o que uma trava
deveria tornar desnecessário, e a trava estava a um refactor de distância.

**Correção**: `if (podeVerCaixa && k.caixaDeHojeCents !== null)`, e o mesmo para
o bloco de prontuário. Defesa em profundidade: as duas camadas decidem.

**Mutação**: M1 (`podeVerCaixa &&` removido) e M3 (`if (podeVerProntuario)` →
`if (true)`) morrem.

## 🔵 Achado 3 — FORA DO ESCOPO: o aviso `guardada: false` não tem trava (B416)

Trocar `guardada: z.literal(false)` por `z.literal(true)` em
`packages/contracts/src/assistant.ts:209` **sobrevive à suíte `apps/web`
inteira** (852 casos, medido — não estimado).

☠️ **O estrago é real**: o servidor emite `guardada: false` quando o banco caiu
ao gravar a resposta que a pessoa **já leu**; com o literal invertido o schema
reprova o evento, e `use-conversa.ts` **ignora em silêncio** todo evento que não
valida — que é o desenho certo. A pessoa lê uma resposta não salva e não é
avisada: o defeito que a **B404** consertou, de volta.

⛔ **Não é do sprint 6 e não foi corrigido aqui**: é gap do sprint 4/5, e
consertá-lo neste diff alargaria o que o `evaluator` revisa. **Registrado como
B416**, aberto, com o molde do conserto (o irmão para `incompleta` já existe).

## Sensor de discriminação — o placar completo

Comando: `scripts/discriminacao.py` da skill, `--sujo` (a árvore tem o sprint em
andamento, não commitado) e `--max 14`.

| alvo | mortas | sobreviventes |
|---|---|---|
| `apps/web/lib/assistant/surfaces.ts` | **12** | 2, as duas de TIPO |
| `packages/contracts/src/assistant.ts` | 1 | 3 — duas de TIPO, uma é a **B416** |
| `apps/web/components/assistant/ask-about-button.tsx` | — | *"sem linha sabotável"* |

⚠️ **AS SOBREVIVENTES DE TIPO ESTÃO GUARDADAS, e isso foi PROVADO, não
afirmado.** São literais dentro de `type` (`{ readonly ok: true; ... }`), que o
esbuild do vitest apaga sem olhar. Virei `ok: true` para `ok: false` e rodei o
`tsc`: **reprova**, com `TS2339` em `route.ts:593` e no próprio teste. A guarda
existe — é o `check-types`, não a suíte.

⚠️ **O `ask-about-button.tsx` não foi auditado pelo sensor**: o catálogo dele não
achou linha sabotável (as guardas são `if (!x) return null` dentro de componente
com JSX). Ele foi coberto por **mutação à mão**: apagar a checagem de permissão
deixa `ask-about-button.test.tsx` vermelho.

⚠️ **Teto declarado**: `--max 14` por arquivo. Mutação que não rodou **não foi
auditada** — verde parcial não é verde.

## Mutação à mão — as 10 do coder, todas mortas

Antes do sensor, dez mutações escolhidas à mão sobre as travas que o sprint
introduziu. **10/10 mortas** (a 10ª, o recorte de prontuário, só depois do
Achado 1). Em ordem: guarda do caixa · query do caixa · recorte de prontuário ·
403 da rota · `superficieExiste` antes do `can()` · `superficie: null` fixo no
cliente · permissão do botão · `acao ??` do `MetricCard` · dia 1 do
`mesInteiro` · par de `dashboard.kpis`.

⚠️ **As duas listas se complementam e nenhuma basta**: as minhas mediram o que eu
JÁ ACHAVA que importava, e passaram todas de primeira. Os dois achados deste
relatório vieram do sensor mecânico e da fixture teimosa, não da minha lista.

## O que este gate NÃO fez

- ⛔ **Passo 2 (falha bem)**, **Passo 3 (carga)** e **Passo 4 (arquitetura)**: o
  escopo pedido é `:features`. Este sprint não acrescenta caminho de rede novo
  nem escrita — o 403 novo é uma recusa a MAIS, antes da franquia, e a única
  leitura nova roda sob `withTenant` como as outras cinco superfícies.
- ⛔ **Medição a 375px** — é do `conserta-design-ruim`.
- ⛔ **Os testes `.db`** rodam em RECORTE pela **B407** e não entraram aqui:
  nenhuma das duas superfícies novas tem caso de banco, e a suíte cheia com
  `RUN_DB_TESTS=1` reprova um caso diferente por rodada.
