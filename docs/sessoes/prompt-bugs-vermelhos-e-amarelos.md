# Prompt — fechar os bugs 🔴 e 🟡 abertos

> Escrito em 20/08/2026, no fim do sprint 2 da `SPEC-ASSISTENTE-IA`. Cobre os
> **2 🔴 e 24 🟡** abertos naquela data (`docs/BUGS-ABERTOS.md`, gerado).
> Os 28 🔵 ficam de fora **de propósito** — são higiene, e misturá-los aqui
> dilui a leva.
>
> ⚠️ **Este arquivo é o insumo, não a verdade.** Antes de executar, regenere o
> rollup (`python .claude/bugs_abertos.py docs/BUGS.md -o docs/BUGS-ABERTOS.md`)
> e confira o que ainda está aberto — bug fecha, aparece e muda de severidade.

---

## Cole isto na sessão de código

```
Fechar os bugs 🔴 e 🟡 abertos do projeto Zyma.

## Antes de qualquer coisa

1. Rode a skill `painel` (ela faz handoff para `contexto-projeto`, Passo 0:
   modo, tipo, workflow). Modo sugerido: MODERADO. Workflow: W3 — triagem e
   correção de bugs em lote.
2. Ao fim do Passo 0, rode `python .claude/sessao.py --abrir`. Sem isso, Write
   e Edit ficam BLOQUEADOS por hook — é de propósito.
   ⚠️ O marcador morre a cada `SessionStart` (o processo reiniciando apaga o
   arquivo). Se uma escrita for barrada no meio do trabalho, é isso: rode
   `--abrir` de novo. NÃO é o hook estando quebrado.
3. Leia `docs/BUGS.md` — a entrada COMPLETA de cada bug que for tocar. As
   entradas deste repositório são longas de propósito: carregam a causa raiz
   medida, o que já foi tentado, e o porquê da severidade. Corrigir sem ler a
   entrada é como corrigir sem reproduzir.

## As regras da casa que mais custam se ignoradas

- NUNCA produção. Nada de `migrate:prod`, nada de descomentar o bloco `#Prod`
  em `packages/db/.env`. O banco deste projeto já foi APAGADO uma vez
  (06/08/2026) por `--shadow-database-url`; há hook barrando, não o contorne.
- Migration aplicada NUNCA se edita. Precisa mudar? Migration nova.
- Migration se gera pela forma OFFLINE (`--from-schema-datamodel`).
- Toda tabela é gravável por padrão neste banco, por DUAS portas (o
  `GRANT ... ON ALL TABLES` e o `ALTER DEFAULT PRIVILEGES` de
  `20260721000001`). Tabela de leitura-só exige REVOKE E entrada em
  `packages/db/scripts/tabelas-so-leitura.mts`. Há guard de classe:
  `packages/db/test/append-only-tem-muro.test.ts`.
- Teste de banco exige `RUN_DB_TESTS=1`. Skip NÃO é verde — `packages/db` tem
  104 skipped de base, e um relatório que diz "passou" com skip mente.
- Rode as suítes EM SÉRIE, nunca em paralelo: 4 vitest ao mesmo tempo contra o
  mesmo Neon geram flake de contenção (é a própria B379).
- Prova por MUTAÇÃO, não por asserção. Trava que não mata mutante é decoração.
  Depois de cada teste de regressão: aplique a mutação que reintroduz o
  defeito, confirme que o teste MORRE, reverta, confirme que não sobrou
  resíduo.
- Cuidado com trava invertida: `vi.stubEnv(nome, "")` NÃO apaga a variável
  (string vazia não é nullish, o `??` para nela). Use
  `vi.stubEnv(nome, undefined)`. Três testes já nasceram verdes-com-o-defeito
  nesta base por causa disso.
- A trava mora no PACOTE onde o comportamento mora. Guarda que vive só no
  consumidor deixa a suíte do pacote dono verde sob mutação.

## Baselines (medidas em 20/08/2026 — remeça, não copie)

`@repo/contracts` 519 · `@repo/core` 706 · `apps/web` 570 + 6 skipped
(576/576 com `RUN_DB_TESTS=1`) · `@repo/db` 142, 0 skip.
`check-types` verde nos quatro. ATENÇÃO: `check-types` da RAIZ reprova por
`site#check-types` x `@sentry/nextjs` — é a B371 desta lista, ambiental.

## Os lotes, na ordem que eu executaria

### Lote 1 — o script de conferência de custo (B380, B381, B382, B383)

Os quatro são o mesmo arquivo: `packages/db/scripts/ai-usage-report.mts`.
São o único critério do sprint 2 sem rede automatizada, e todos os quatro
fazem o leitor ler "R$ 0,00" onde a resposta certa seria "não sei".

- B380 — argumento VAZIO (`ai-usage:report ""`) imprime "mês corrente" sem
  consultar o mês corrente: string vazia é falsy mas não nullish, escapa das
  duas guardas. `pnpm ai-usage:report "$MES"` com variável vazia é o modo
  normal de chamar em cron.
- B381 — valida a FORMA do período, não a FAIXA: `2026-13` e `9999-99` passam
  com exit 0.
- B382 — CEGO para linha cujo tenant não é `Organization`. Quantificado: mesmo
  período, `zyma_app` vê R$ 0,0094 e o owner vê R$ 0,4094 — 97,7% do gasto
  invisível. Caminho realista é churn. ✅ DECIDIDO: o relatório CONTINUA como
  está e IMPRIME A DIFERENÇA ("N linhas fora do escopo desta leitura"). Rodar
  como owner trocaria honestidade por privilégio.
- B383 — "falhou ao LER o preço" e "não HAVIA preço" são indistinguíveis, e o
  relatório AFIRMA a causa que não conhece. Conserto barato: parar de afirmar.

Escreva teste para este script. Ele atravessou três gates sem rede nenhuma, e
agora tem uma coluna a mais para errar.

### Lote 2 — os adapters de IA (B389, B394)

- B389 — `gemini-assistant.ts` tem o gêmeo exato da B388 (`thoughtsTokenCount`
  ignorado). Hoje é inofensivo porque o assistente não está ligado ao sink —
  mas a fiação dele é o sprint 3, e o conserto precisa vir ANTES, senão o
  assistente nasce medindo errado. Decisão do dono já tomada: consertar os DOIS
  lados (Gemini e Anthropic) na mesma passada, e tirar junto o default morto do
  `GeminiAssistantAdapter` (`gemini-2.0-flash`, 404 medido).
  (A B391 saiu deste lote: FECHOU inteira em 20/08 — a env existe e o padrão
  virou `claude-haiku-4-5`, com 3 travas em `anthropic-llm-modelo.test.ts`.)
- B394 — o `throw` sem `GEMINI_MODEL` cai depois do débito de franquia e do
  lease, fora do `try`. ✅ DECIDIDO: fazer AS DUAS metades — (a) mover a
  construção para dentro do `try` (ou validar a env antes do débito) E (b)
  corrigir o docblock e o `ENVS-POR-APP.md`, que prometem falha "no arranque"
  e entregam falha por job.

### Lote 3 — as travas que não travam (B390, B371, B379, B343, B213)

- B390 — a lint da B373 casa LINHA A LINHA e não vê `throw` multilinha: mesma
  AST, veredito invertido conforme onde o Prettier quebrou. A CORREÇÃO JÁ ESTÁ
  ESCRITA E RODADA no relatório
  `docs/gates/assistente-ia-2-verificar-seguranca-full.md` §2.5 (varrer por
  bloco balanceado). Três avisos ao aplicar: acende vermelho nos 4 sites da
  B374; o padrão do `cause` é o mais fraco dos três; ESCREVA TESTE DA PRÓPRIA
  LINT — é a ausência dele que deixou o furo passar dois gates.
- B371 — `check-types` da raiz reprova por `apps/site` x `@sentry/nextjs`.
  Ambiental e antiga. É ela que esconde falha nova atrás de falha velha — foi
  por esse buraco que a B377 chegou até um gate manual.
- B379 — flake de contenção. ATENÇÃO: a entrada tem uma CORREÇÃO DATADA porque
  o arquivo apontado na primeira versão estava ERRADO. O caso que reprova é
  `packages/db/test/support-last-message-race.test.ts:103` — teste DE BANCO,
  não o in-memory do admin. `DIV4` é etiqueta usada em cinco arquivos de dois
  domínios. Investigue antes de consertar: a hipótese "contenção no Neon do
  plano free" voltou a estar aberta.
- B343, B213 — processo de testes/gates.

### Lote 4 — o admin (B100, B330, B294, B272, B119, B83, B63, B60, B305, B306, B351)

O maior grupo em contagem e o mais barato por item: estado vazio, cabeçalho,
mensagem de conflito, alvo de toque, altura de documento, `aria-hidden-focus`
no `Select`. B63 é do design system (`packages/ui`) e vale primeiro: um
componente conserta N telas.

B305 e B306 são de PROCESSO, não de tela — caminho de escrita do sprint 13
nunca exercido, e um gap de spec registrado. Leia as entradas.

### Lote 5 — B374: FORA DESTA LEVA, e não por esquecimento

⛔ NÃO TOQUE na B374 aqui. O `bry-signature.ts` vai deixar de existir (decisão
do dono, 18/08, reafirmada em 20/08) — e a `docs/specs/SPEC-ICP-CERTILLION.json`
JÁ ABSORVEU o bug: o fornecedor virou Certillion (D50) e a feature 1.1 daquela
SPEC manda remover o arquivo e os 5 testes.

Consertar o vazamento aqui seria trabalho jogado fora: o arquivo sai inteiro.
⚠️ Mas a B390 (a lint) acende vermelho nos 4 sites dele quando for corrigida —
ou o adapter sai antes, ou entra em `EXCECOES` com o motivo escrito.

## Ao fechar cada bug

- Status no `docs/BUGS.md` vai para `corrigido` (não `verificado` — a régua
  desta casa é evaluator E merge).
- Regenere o rollup com o script; `docs/BUGS-ABERTOS.md` é GERADO, nunca
  editado à mão (já esteve errado em 57 unidades por ser mantido à mão).
- Commits em português, conventional commits: `fix(escopo): ... (Bnnn)`.

## Válvula de escape

Estourou 5 passos além do previsto, ou apareceu dependência que a entrada do
bug não menciona -> PARE e reporte. Prefixo de pergunta em aberto neste
projeto: `P*` (não `Q*`).
```

---

## As decisões — cinco já tomadas, duas em aberto

> ✅ **ATUALIZADO em 20/08/2026, mais tarde no mesmo dia**: cinco das sete já
> foram decididas, e **duas já estão implementadas**. Não refaça.

| # | Bug | Estado | O que fazer |
|---|---|---|---|
| 1 | **B374** 🔴 | ✅ **DECIDIDO E ABSORVIDO** | O `bry-signature.ts` **vai deixar de existir**. E a `SPEC-ICP-CERTILLION.json` (fornecedor trocado de BRy para **Certillion**, D50) **já absorveu a B374**: a feature 1.1 dela manda remover o arquivo e os 5 testes. ⛔ **NÃO mexa neste bug nesta leva** — o conserto mora naquele sprint |
| 2 | **B391** | ✅ **FECHADA — as duas metades** | (a) `ANTHROPIC_MODEL` existe; (b) o padrão foi **TROCADO** de `claude-opus-4-8` para **`claude-haiku-4-5`**, com 3 travas em `anthropic-llm-modelo.test.ts`. ⛔ Não está mais na lista |
| 3 | **B382** | ✅ **DECIDIDO: letra (b)** | O relatório **continua como está e IMPRIME A DIFERENÇA** (*"N linhas fora do escopo desta leitura"*). Rodar como owner para ver tudo trocaria honestidade por privilégio, e privilégio em script de rotina é como este banco foi apagado em agosto |
| 4 | **B394** | ✅ **DECIDIDO: os dois** | Mover a construção para **dentro do `try`** (ou validar a env antes do débito de franquia) **E** corrigir o docblock e o `ENVS-POR-APP.md`, que prometem falha "no arranque" e entregam falha por job |
| 5 | **B363** | ⏳ **em aberto, mas o enquadramento mudou** | ⚠️ O experimento **NÃO precisa de consulta encenada** — mede-se a taxa de transcrição contra a **duração do áudio**, não o conteúdo. **Qualquer áudio de 30-40 min serve**: um podcast, uma reunião gravada, alguém lendo em voz alta. O dono recusou (com razão) fingir uma consulta médica; a recusa não bloqueia a medição |
| 6 | CI | ✅ **JÁ IMPLEMENTADO** | O `.github/workflows/ci.yml` **já roda** `check-types` de core/contracts/db, testes de core/contracts, e os guards `check-spec-tags` + `check-provider-error-body`. `apps/site` fica fora de propósito (B371) e `@repo/db` também (sem `RUN_DB_TESTS=1` rodaria 104 casos SKIPADOS, e skip verde é pior que ausência). ⛔ **Não refaça** |
| 7 | Deepgram | ⏳ **em aberto, com número estimado** | Segue sem medição — mas **estimado em 95-98% do custo** de uma consulta (Nova-3 Multilingual, US$ 0,0052/min, cruzado com a medição real de 24s). ⚠️ **Consequência**: a escolha de modelo do LLM mexe em 2-5% da conta; **o ASR é a conta**. Ver `docs/analise-pipeline-scribe-custo-e-duracao.md`, que deixou de ser discussão e virou decisão |

## O que NÃO está nesta leva, e por quê

Os **28 🔵** (higiene) · **B25** e **B80** (bloqueados esperando terceiro:
templates na Meta e chave restrita do Stripe — relógio externo, não depende de
código) · e as pendências que não são bug: os bloqueadores de lançamento do
`docs/CHECKLIST-LANCAMENTO.md`, que dependem de jurídico, Stripe live e DNS.
