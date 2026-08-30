# Evaluator — sprint 4 da `SPEC-ICP-CERTILLION` (1ª rodada, FINAL)

- **Data**: 30/08/2026 · **HEAD avaliado**: `c495602` (`feat/icp-s4-assinar-de-verdade`, árvore limpa, 45 commits locais, nada no origin)
- **Identidade verificada por git**: `a4e8b1e` (HEAD congelado da rodada final dos gates) → `c495602` toca SÓ `AGENTS.md`, `docs/*`, a SPEC e **um** arquivo de teste (`apps/web/test/assinatura-trava-da-corrida.test.ts`, a trava `[S6]` de `a9f0e17`). **Zero produção no delta** — medido: `git diff --name-only a4e8b1e..a9f0e17 -- apps packages` sem test/docs = vazio.

---

## Veredito

🟢 **`done` — DELIMITADO.** Os 29 criteria fecham como: **24 🟢 · 3 🟡 declarados · 2 ⏸️** (1 travado pela D78, 1 dispensado pelo dono sem execução). Nenhum 🔴. Os seis gates declarados têm rodada final 🟢 contra a árvore de produção deste HEAD. As duas reescritas de criteria são **legítimas** (arbitragem no §3).

## Bloqueia o fechamento

**Nada bloqueando.** Percorri os 6 gates declarados × 26 registros (cada um com `contra`), as tabelas Q e as pendências: nenhum gate vermelho ou ausente na rodada final, nenhuma Q aberta afeta esta entrega (Q2 → sprint 5; Q3 → go-live), nenhum 🔴 de segurança em aberto (r3: zero 🔴 no delta de ~3.800 linhas).

## Preciso que você faça (dono — nada disso é executável por agente)

1. **AC-4.2.1 / D78**: cobrar o fornecedor pelo certificado de teste (em voo desde 28/08, sem resposta). É o passo humano que teria pego o N5 — a assinatura ICP real **nunca foi vista funcionando** (A6 do `CHECKLIST-LANCAMENTO.md`). O entregável do sprint ("assinados com certificado real") só se demonstra aí.
2. **AC-4.1.1**: o rollback fecha na **primeira execução real** do job de CI (o `postgres:17` efêmero existe só como código; o origin não tem esta branch). Depende de você autorizar o push — a autorização de 28/08 valeu para o sprint 3, e são 45 commits locais esperando.
3. **Q2 (bloqueante do sprint 5)**: os tetos de assinaturas por plano — sem número o sprint 5 não começa.
4. **Q3 (go-live)**: base legal/contrato de operador com a e-Sec (dado sensível de saúde retido 24–48 h no servidor deles).
5. **Decisões de produto sem dono**: **B462** (copy do `aria-live` — atravessou três rodadas sem dono) · **B477** (a trilha narra `textoAtestado` de texto que ninguém pagou — achado §3.1 do `discriminacao` r6) · os 4 casos do N5 em `pdf-assinado-carrega-o-prontuario.test.ts` seguem **sem tag de propósito** por criterion inexistente (docblock do arquivo — decidir se vira criterion).
6. **`D*` proposto (guarda sem valor demonstrado — régua de valor, não reprovação)**: a cláusula *"expirada a janela, a seguinte passa"* do AC-4.2.9 fica sem guarda porque nenhum teste desliza a janela do rate limit; a mudança realista que ela pegaria (um `windowMs` que nunca expira) **travaria o médico com a suíte verde**. Tem valor — mas o sprint inteiro passou sem ela e o custo é um arquivo de teste novo em `lib/rate-limit.ts`. **Registrar como decisão (aceito como 🟡 permanente) ou pedir a guarda no próximo sprint?** Idem, menor, para o teclado do AC-4.3.5 (zero eventos de teclado no painel — e com o 4.3.13 dispensado, ninguém mediu teclado nesta tela).

---

## 1. O que EU rodei (nada herdado sem remedição)

| Execução | Comando | Resultado |
|---|---|---|
| Suíte completa do web com banco | `RUN_DB_TESTS=1 npx vitest run` em `apps/web`, `DATABASE_URL` do papel **`zyma_app`** (conferido na URL; ⛔ `DIRECT_URL` não exportada) | **141/141 arquivos · 2185 passam · 1 skipped · exit 0**. O +1 sobre a medição do fechamento (2184) é a trava `[S6]` de `a9f0e17`. O 1 skipped é `paciente-e-acervo-responde.test.tsx:1369`, `it.skipIf` de desenho, de outra SPEC |
| Lint (raiz: 4 travas + turbo) | `pnpm lint` | exit 0, 7/7 tasks; guard clínico: *"nenhuma leitura fora de lib/clinical-access.ts"* |
| Lint do web sem cache (AC-4.2.5) | `pnpm --filter web lint` | exit 0 — o guard da projeção `CLINICAL_ACCESS_METADATA_ONLY` não acusa |
| Tipos | `pnpm check-types` | exit 0, 8/8 |
| Build | `pnpm build` | exit 0, 4/4 (`web:build` fresco — a lição da B423) |
| Auditoria mecânica | `python .claude/spec_audit.py docs/specs/SPEC-ICP-CERTILLION.json` | 6 erros, **todos dos sprints 1–3** (dívida declarada da D79 — nenhum fala deste sprint); 82 criteria com tag `@spec:`; sprint 4 sem achado próprio |
| Cobertura de tag **por arquivo** (B424) | `grep -rEo "@spec:AC-4\.[0-9]+\.[0-9]+"` com filtro por arquivo | Todos os 27 criteria testáveis têm tag nos arquivos do ICP (`assinatura-*`, `signature-*`, `pdf-assinado-*`, `signature-attempt.rls`). A colisão com a SPEC-ASSISTENTE-IA existe (27 arquivos no grep global, `AC-4.2.7` publicada pelas duas) e **não contamina**: os casos do ICP estão nos arquivos do ICP. AC-4.2.5 é criterion de comando (lint), sem tag em teste — correto |
| Identidade do HEAD | `git diff a4e8b1e..c495602` | só docs + 1 arquivo de teste; produção **0-diff** |

⚠️ **Observação colateral (alimenta a B407, não reprova)**: a PRIMEIRA execução da suíte falhou o `beforeAll` de 3 arquivos (fixture `organization.create`, ex.: `plan-change-aplicacao.db.test.ts` — **nenhum é do sprint 4**), com os ~38 casos deles contados como skipped; a re-execução imediata, mesma máquina e mesmo comando, fechou **141/141 verde**. É falha transitória de infra do banco dev compartilhado (Neon), da classe que a B407 investiga. Registrada aqui como evidência datada.

## 2. Os 29 criteria — placar consolidado

Evidência primária: relatório `testar-sistema:features` r3 (§3, criterion a criterion contra `a4e8b1e`, com sabotagens próprias), que **conferi contra a minha rodada** — todos os casos tagueados verdes no meu run de 2185.

| Criterion | Veredito | Nota |
|---|---|---|
| AC-4.1.1 | 🟡 parcial | `migrate deploy` exit 0 (62 migrations, idempotente) · RLS `t`/`t` · **rollback: ZERO execuções em qualquer bancada** (sem Postgres local; CI sem runs). Fecha na 1ª execução real do job. Falta também a asserção da coluna de `SignatureAttempt` (B472) |
| AC-4.1.2–4.1.6 | 🟢 | Retomada por `transactionId`/`documentHash` (contagem no port dublê), idempotência por `sourceSha256` nos 4 `targetKind` + o caso N6 (render determinístico, SB4 mata), RLS nas duas portas sob `zyma_app`, `errorDetail` sem PHI sobre TODO o domínio de erros |
| AC-4.2.1 | ⏸️ D78 | Homologação com validador externo — passo humano, certificado em voo. **O `done` NÃO afirma este criterion** |
| AC-4.2.2 | 🟢 | 8 tags em 3 arquivos; recusa com assinatura em voo lida na action; deadline real exercitado (30 ms, módulo de produção); SB7 discrimina |
| AC-4.2.3 | 🟢 | **Reescrito — legítimo, §3.** As duas metades × domínio derivado por `import()` dinâmico (21 classes + 2 crus), posição provada pelo `transactionId`; SB5/SB6/SB7 matam |
| AC-4.2.4 | 🟢 | **Reescrito — legítimo, §3.** As duas direções do teto; 121 s NÃO destrava (a janela do N2, literal de propósito); estouro no AuditLog; 120 s segue **chute declarado** até a D78 |
| AC-4.2.5 | 🟢 | Rodado por mim: `pnpm --filter web lint` exit 0, guard clínico verde |
| AC-4.2.6 | 🟢 | Hash da trilha = SHA-256 dos bytes ENVIADOS (4 tags, com perfil por kind) |
| AC-4.2.7 | 🟢 | 9 tags contra o Postgres: grade `{DOCUMENT,PRONTUARIO}×{2,3}`, F3/F4, retomada que não recobra — a resposta ao defeito central B451 |
| AC-4.2.8 | 🟢 | Literal única de `mensagemSemCreditoNoPsc` importada de `@repo/contracts` (ponteiro do Q8 correto); alerta ao dono; âncora sem-212 |
| AC-4.2.9 | 🟡 | 20 passam/21ª recusada sem cobrar; lote de 4 cabe (12 idas/4 atos); retomada não consome. **A cláusula "expirada a janela, a seguinte passa" segue com zero teste** — `lib/rate-limit.ts` sem arquivo de teste (ver "Preciso que você faça" §6) |
| AC-4.3.1–4.3.4, 4.3.6–4.3.12 | 🟢 | Lote no painel: segundo acionamento inerte inclusive `type="submit"` (B446), seleção sobrevive a erro, resumo lido do SERVIDOR (inclusive abortado), aviso de saída com lote em curso, 4 artefatos num clique, grade abortar/seguir {posição×classe×quantidade} (249/400 abortam · 713 segue), `podeAssinar(n)` ANTES da 1ª assinatura sem teto inventado, retentar não reenvia assinado, botão de lote some com 1 pendente |
| AC-4.3.5 | 🟡 | Estrutura provada (rótulo associado, clique no rótulo, sem tabindex positivo); **zero eventos de teclado disparados** — operação por teclado não provada |
| AC-4.3.13 | ⏸️ dispensado | 🙋 **Dispensa do dono em 29/08, SEM execução — risco aceito, não teste que passou** (`dispensas_do_dono` + A6.2). Fora de qualquer medição: leitor de tela real, dedo em aparelho, `:focus-visible` com foco do sistema, `prefers-reduced-motion` real |
| AC-4.3.14 | 🟢 | `lerResumoDoLote` contra o Postgres REAL: 3 baldes, mais-recente nos 2 sentidos, D58 (a colega não conta), soma fecha. SB1/SB2/SB3 = 9 mortes por asserção — a mutação que na r2 era invisível para 2122 casos |

**Casos alternativos**: exercitados pelo arco do `testar-sistema:falhas` (6 rodadas, 5 reprovações por achado NOVO — F1–F4, N2, N4, N5+resíduo, N6/N7/N8 — todas consertadas e re-medidas com instrumento próprio do gate) e pela grade de concorrência do `verificar-seguranca` (S1/B451: `{2,3,5}` requisições → 1 cobrança nas seis células, com discriminação). O "E se" central da SPEC — rede caindo em cada um dos 3 passos, corrida de duas abas, retentativa após cobrança — está executado contra o Postgres, não descrito.

**Criteria de UI**: validados pelos testes de componente que EU rodei (o painel renderizado com actions dublê) + três rodadas de `acessibilidade` e quatro de `conserta-design-ruim` em **Chrome real** (axe com defeito plantado e visto; contraste re-medido; 4/4 rótulos distintos em 3 viewports). **Limite declarado**: não operei o fluxo ponta a ponta como usuário logado nesta bancada — o fluxo real dispara assinatura ICP **cobrada** (⛔ sem sandbox, B425/B443) e é exatamente o que a D78/A6 reserva ao passo humano com certificado do fornecedor.

## 3. Arbitragem das duas reescritas — LEGÍTIMAS

**AC-4.2.3** (29/08). A redação antiga — *"assinatura que falha destrava a entry em TODA classe de falha"* — **enunciava o defeito N4**: download que falha DEPOIS da cobrança destravava a entry, o médico corrigia, reassinava, e a assinatura paga atestava a versão antiga. Testar a redação antiga como escrita exigiria **aprovar o defeito**. A nova ("quem decide o destrave é o estado da COBRANÇA") é mais forte em 2 das 23 posições do domínio e mais fraca em **zero** — provado por execução (features r3 §4: as duas metades × domínio derivado dos exports, posição provada pelo `transactionId` da linha). O código foi consertado ANTES da reescrita (o conserto do N4), a mudança está documentada inline com data, texto antigo e motivo, e o lastro de produto existe (D80 registrada para o dono; D81 com a unificação decidida pelo dono). Não é afrouxamento pós-implementação — é conserto de criterion que prescrevia o bug, a classe B432/D68 pega no texto da própria SPEC. **Válida.**

**AC-4.2.4** (30/08, proposta pelo gate features r3 §4). Mesma doença (a leitura sequencial descrevia o destrave NO estouro do deadline = o N2), mesma cirurgia. O fato que sela a legitimidade: **os testes que provam o comportamento consertado são ANTERIORES à reescrita** — o caso *"estourado o deadline, a edição continua recusada"* existia e a sabotagem SB7 o mata. A redação correu atrás da verdade, não o contrário. O ⛔ honesto permanece (120 s é chute até a D78). **Válida.**

Regra que apliquei nas duas: reescrita pós-implementação é ilegítima quando **enfraquece** para acomodar o código; aqui as duas **fortalecem** e o código chegou primeiro ao comportamento certo com prova vermelho→verde nos relatórios dos gates.

## 4. Gates — 6 declarados, 26 registros, rodada final toda 🟢

| Gate | Rodada final | `contra` | Veredito |
|---|---|---|---|
| testar-sistema:features | r3 | `a4e8b1e` | 🟢 delimitado (24/0/3/2) |
| testar-sistema:falhas | r6 | `a4e8b1e` | 🟢 (13/13 sondas próprias; N6/N7/N8 fechados) |
| verificar-seguranca:full | r3 | `a4e8b1e` | 🟢 (zero 🔴; nenhum achado explorável por terceiro nem expondo paciente) |
| conserta-design-ruim | r4 | `a4e8b1e` | 🟢 (herança da r3 por identidade git 0-diff, declarada e condicionada) |
| acessibilidade | r4 | `a4e8b1e` | 🟢 (mesma identidade; jsdom nunca para foco) |
| testar-sistema:discriminacao | r6 | `a4e8b1e` (campanha) + `[S6]` morto em `a9f0e17` | 🟢 (92,3%; sobrevivente único ⚪ equivalente) |

**Consolidação de registro feita por mim (evaluator, no fechamento)**: o registro do `discriminacao` r6 trazia `contra: "a4e8b1e + a9f0e17 (adendo)"` — dois commits num campo que o contrato define como um. Consolidei para `a4e8b1e` (o commit da campanha: 13 mutações, âncoras, sondas de refatoração) **com o adendo preservado por extenso no próprio registro**: o sobrevivente M9/N7-c foi morto pela trava `[S6]` implantada em `a9f0e17` (commit só de teste) e remedido pelo gate contra ele. A ponte é a identidade de produção `a4e8b1e == a9f0e17 == c495602`, que EU verifiquei por git e revalidei rodando a suíte inteira do HEAD (a `[S6]` verde no pristino está no meu 2185). Nenhuma medição foi alterada; nenhuma informação saiu do registro.

**D79**: os 6 erros do `spec_audit` são dos sprints 1–3, dívida declarada do dono — não falam deste sprint e não bloqueiam este fechamento.

## 5. Q e pendências cruzadas

- **Q2 aberta** (bloqueante do **sprint 5**, não desta entrega) · **Q3 aberta** (go-live) · Q1/Q4/Q5 resolvidas.
- **Perguntas ao fornecedor sem resposta por escrito** que tocam premissas desta entrega sem invalidá-la: *"assinatura que falha é cobrada?"* (G2 — a 4.3 abortou por padrão exatamente por não saber) e as duas da D77 (aval por escrito p/ produção; franquia do PSC — a frase da 2.3 está na tela do médico com resposta só de reunião).
- **Gaps G1–G7** declarados; nenhum é criterion deste sprint.

## 6. O que este `done` NÃO afirma

1. Que a assinatura ICP real funciona ponta a ponta — **ninguém nunca viu** (AC-4.2.1 ⏸️/D78/A6; o entregável do sprint só se demonstra com o certificado na mão).
2. Que o rollback da migration roda — **zero execuções** (AC-4.1.1 🟡; fecha na 1ª rodada real do CI).
3. Que a janela do rate limit expira (AC-4.2.9 🟡) nem que o painel opera por teclado (AC-4.3.5 🟡 + 4.3.13 dispensado: leitor de tela, toque real, `:focus-visible` e `prefers-reduced-motion` sem NENHUMA medição).
4. Que os 🟡 declarados pelos gates sumiram — B465 (`BAIXADA` gravada antes do PDF guardado), B466 (documento sem deadline/`AbortSignal` — o A1: `signDocument` segue sem `comDeadline`), B468 (entry presa 10 min sem gesto de destrave), B460–B464, B476, B477 seguem abertos no `BUGS.md`.
5. Que produção assina — **as 3 migrations do ICP existem só em dev**; sem elas toda assinatura falha (CHECKLIST A5).
6. Que `SIGNATURE_TIMEOUT_MS = 120 s` foi medido — segue chute declarado até a D78.

— evaluator, 30/08/2026, contra `c495602`.
