# Prompt — Sprint 4 da `SPEC-ICP-CERTILLION`

> Gerado em 28/08/2026, ao fim do sprint 3 e da leva de correção que veio depois.
> Cita arquivo e IDs; não cola o conteúdo da SPEC — quem executa lê a fonte
> canônica. **A fonte é `docs/specs/SPEC-ICP-CERTILLION.json`**; o `.md` ao lado é
> espelho de leitura e perde em caso de divergência.

---

## ✅ PRÉ-CONDIÇÃO — RESOLVIDA em 28/08/2026, ANTES da primeira linha de código

**Os 24 criteria em prosa viraram 28 numerados e taggeados** `@spec:AC-4.x.y` —
6 na 4.1, 9 na 4.2, 13 na 4.3 —, pela `criar-specs` em **modo Revisar**. O
`spec_audit` saiu de 53 para **81 criteria com tag**, `0 erros`, e a 4.3 deixou
de constar no aviso de `page_structure`. Entraram junto:

- a **superfície de teste** nomeada por feature (onde cada criterion observa);
- o **baseline de UI da 4.3 traduzido**, não colado — ver a `Q4`;
- o **teto do rate limit** do `AC-4.2.9`, que não existia — ver a `Q5`:
  **20 assinaturas por 5 min, por médico, contando o ato cobrado**;
- `Q4` e `Q5` gravadas em `decisoes_pendentes_do_dono`.

⛔ **Não reabrir, não renumerar.** O que a numeração destrava: teste pode carregar
a tag, o `check-spec-tags` tem o que conferir, e o `evaluator` consegue reprovar
**por criterion** em vez de por tudo-ou-nada.

<details><summary>O texto original da pré-condição, mantido porque explica por que ela existia</summary>

**Os 24 acceptance criteria deste sprint NÃO estão numerados nem taggeados.**
Medido em 28/08: `@spec:` aparece **zero** vezes nos criteria do sprint 4
(4.1 tem 6 linhas, 4.2 tem 9, 4.3 tem 9 — nenhuma com tag).

É a mesma lacuna que mantém o **sprint 6 em `rascunho`** e que o `evaluator`
apontou **quatro avaliações seguidas** no `AC-3.2.6`: *"o evaluator não tem como
cobrar o que não está numerado"*. Sem número:

- nenhum teste pode carregar `@spec:AC-4.x.y` no título;
- o `check-spec-tags` do `pnpm lint` não tem o que conferir;
- o `evaluator` não consegue reprovar por criterion ausente — ele reprova por
  **tudo** ou não reprova.

⛔ **Antes da primeira linha de código**: rode `criar-specs` em **modo Revisar**
sobre o sprint 4 para numerar e taggear os 24, e para reescrever os que não são
executáveis como estão. ⚠️ **Isso é trabalho do `product-manager`, não do coder** —
é a mesma regra que impediu o coder de consertar o `AC-3.2.6` sozinho.

⚠️ **E confira o `AC` do baseline da 4.3** (`— baseline formulario aplicado: …`):
no sprint 3 uma linha equivalente virou o **`AC-3.2.6`, que o evaluator diagnosticou
como MAL POSTO** por pendurar critério de UI numa feature que não é tela. Não
repita a forma.

</details>

⚠️ **O que a revisão achou e este aviso não previa**: o defeito do `AC-3.2.6` era
critério de UI numa feature que **não é tela**. A 4.3 **é** tela, então aquele
defeito exato não se repetia — mas o **irmão** dele, sim: o `tipo_ui: formulario`
importou o baseline de *create/edit* para um painel de seleção+ação, onde **dois
dos seis itens não têm objeto** (não há campo para validar, não há preenchimento
a perder). Colados literalmente, virariam criteria que passam por **vacuidade** —
a classe da **B432/D68**, em que seis gates conferiram se a frase EXISTIA e nenhum
se ela era VERDADEIRA.

---

Sprint 4 — **Assinar de verdade, sem pagar duas vezes** · risco **ALTO** ·
depende do **2 e do 3** (os dois `done`) · projeto **Zyma — assinatura ICP-Brasil**

1. Rode a skill `contexto-projeto` (Passo 0 + briefing) antes de qualquer código.
   Modo: **full** · Tipo: **SaaS/produto próprio** (dado de saúde + pagamento) ·
   Workflow: **W2 feature**. ⚠️ Full não é escolha de sessão aqui: o sprint toca
   **prontuário, documento, upload e dinheiro** ao mesmo tempo — o `gates_razao`
   da própria SPEC chama isso de "piso máximo".

2. Leia da SPEC o **sprint 4 completo** (4.1, 4.2, 4.3), mais `api_spec`,
   `data_models`, `file_structure` e o `contexto_do_fornecedor`. As decisões que
   amarram: **D57** (a credencial e o teto de 200/mês), **D58** (a franquia é do
   médico, e isso se diz na cara dele), **D60** (o certificado é da PESSOA),
   **D76** (⚠️ **rejeição ABORTA o lote da 4.3** — leia o `gatilho_de_reabertura`),
   **D77** (as duas respostas de reunião, ainda sem papel) e **D78** (o certificado
   pedido ao fornecedor, e a partição do bloqueio A6).

3. Implemente como agente **`fullstack-developer`**. O sprint atravessa migration,
   RLS, orquestração de 3 passos e frontend — a 4.3 é que fez o coder subir de
   `backend-developer`.

4. Todo teste que prova um criterion carrega a tag no título do `it(`.
   ⚠️ **Em `describe(` a tag conta ZERO** — o `check-spec-tags` reprova.
   🔴 **A tag não tem namespace (B424)**: `@spec:AC-4.x.y` desta SPEC pode colidir
   com outra. **CONFIRA POR ARQUIVO**, não por grep global.

5. Válvula de escape: estourou mais de 5 passos além do previsto, ou apareceu
   dependência que a SPEC não menciona → **PARE**, registre (`Q*`, não `P*`), siga.

6. Evidência antes de afirmar:

   | Alegação | Evidência exigida |
   |---|---|
   | "teste passa" | saída fresca do runner com "0 failures" |
   | "bug corrigido" | sintoma reproduzido ANTES + mesmo passo passando DEPOIS |
   | "pronto" | comando de verificação rodado AGORA, com exit code |

7. **Entregável**: um prontuário aprovado e uma receita emitida saem assinados com
   certificado real; o médico assina os quatro artefatos da consulta num clique; e
   **nenhuma falha de rede cobra duas vezes**.

8. 🔴 **NÃO IMPROVISE O FECHAMENTO — use `/fechar-sprint`.**
   Gates deste sprint: `testar-sistema:features` · `testar-sistema:falhas` ·
   `verificar-seguranca:full` · `conserta-design-ruim` · `acessibilidade`.
   ⚠️ **Acrescente `testar-sistema:discriminacao`** — o overlay de risco o exige, e
   os sprints 2 e 3 esqueceram de declará-lo (achado do `evaluator` nos dois).

⛔ **São QUATRO comandos no fechamento, não três**: `lint`, `check-types`, `test`
e **`pnpm build`** (B423 — e a B448 registra que o `build` ainda não está na
sequência oficial do `fechar-sprint`).

---

## ☠️ AS LIÇÕES DO SPRINT 3, E POR QUE ELAS SÃO SUAS

O sprint 3 custou **21 rodadas de gate, 14 vermelhas**, e **três reprovações do
`evaluator`**. As 43 regras permanentes do `AGENTS.md` são o resíduo disso — leia
o bloco **Não repetir** inteiro e a seção **`Vocabulário das travas`**. As que vão
morder você aqui, em ordem de probabilidade:

**1. Metade do vermelho não era o produto — era a TRAVA.** Cinco bugs do sprint 3
(B437, B438, B440, B442, S2) são defeitos de teste, não de código. Em todos o
produto estava certo e faltava um teste capaz de perceber se ele deixasse de estar.
⚠️ Quando um gate reprovar, a primeira pergunta é *isto é defeito do código ou da
minha régua?*

**2. A trava prova a PROPRIEDADE, nunca a forma do conserto — e afirma sobre TODO
O DOMÍNIO dela.** São duas regras, e acertar uma não basta. Lastro medido: a trava
da entropia usava uma semente fixa com `s[i+8] === s[i] ^ 0x88`, então a mutação
que cortava o protocolo pela metade era **identidade sobre ela** e passava com
2.088 casos verdes.
🔴 **Neste sprint isso vale para o lote da 4.3**: um caso com 4 artefatos idênticos
prova um ponto; o domínio é `{posição da falha} × {classe do erro} × {quantidade}`.

**3. Requisito literal da SPEC vira crença compartilhada, e gate não valida a
SPEC.** Seis gates aprovaram um PDF que **afirmava estar assinado** antes de existir
assinatura, porque a feature especificava a frase como requisito plano e todos
conferiram se ela EXISTIA, não se era VERDADEIRA (B432/D68).
🔴 **Aqui a pergunta é literal**: a tela de lote vai dizer *"4 de 4 assinados"*.
**Isso é verdade no instante em que é escrito?** O `SignatureAttempt` é a única
fonte que sabe.

**4. Consertar a instância não é consertar a classe.** Lastro: B433/B434/B435 —
três defeitos que eram *um* mecanismo lido como três acidentes. ✅ O teste de que o
conserto foi de classe: **algum call-site que você não tocou passa a funcionar
sozinho**.

**5. Vermelho de asserção ≠ vermelho de explosão.** *Asserção* = o caso chegou à
asserção e leu a propriedade falsa. *Explosão* = morreu com o erro cru antes de
assertar. Os dois contam como reprovar-antes; **só o primeiro prova que a trava mede
a propriedade**. Separe os números ao relatar.

**6. Confira o instrumento antes de acusar o código.** **Dezoito agentes** da leva
anterior registraram erro do próprio instrumento a um passo de virar veredito falso:
um extrator lendo content stream comprimido em Flate devolveu zero glifos · um
`waitFor` fechou no `"Carregando…"` e deu **verde sobre código defeituoso** · um
`instanceof` quebrado por `vi.resetModules()` fez todo caso cair no ramo default ·
um agente leu `aria-busy` de um **nó órfão** e quase relatou "o botão fica preso"
sobre uma árvore que o React já tinha derrubado.
✅ **Âncora anti-vácuo antes de medir**, sempre. E leia a **contagem de casos
COLETADOS**, não só o número de falhas.

**7. Gate vale contra o HEAD.** Foi por isso que o `evaluator` reprovou três vezes.
Conserto que entra depois do gate **não herda o verde dele**.

---

## 🔴 O QUE A LEVA PÓS-SPRINT 3 DEIXOU DE PÉ, E VOCÊ VAI USAR

**O `signature-panel.tsx` já foi migrado** (B446, fatia 1). Os quatro handlers dele
passam por `chamarAction` (`apps/web/lib/chamar-action.ts`), que **nunca rejeita**,
devolve `T | null`, deixa o `NEXT_REDIRECT` atravessar e reporta ao Sentry com erro
sintetizado. ⛔ **Não reintroduza `await action()` cru na 4.3** — a grade
`apps/web/test/assinatura-superficie-responde.test.tsx` reprova, e o quarto META
(`superficie-de-action-tem-dono.test.ts`) cobra que toda superfície tenha grade.

**As frases de erro vêm de `packages/contracts/src/resposta-sem-confirmacao.ts`**,
com **duas uniões de tipo literal**. O `tsc` barra a combinação errada, e há trava
de copy que varre a lista em runtime.
🔴 **A regra**: a classe da frase se decide pela **CONSEQUÊNCIA DE REPETIR**, não
pelo verbo. Frase de escrita não pode afirmar falha e tem de mandar **conferir**;
leitura idempotente pode afirmar e manda **tentar de novo**. ⚠️ Frase nova nasce
**literal única** — concatenação colapsa a união para `string` e a trava evapora.

**A D76 já decidiu o comportamento do lote**: rejeição **aborta** o restante. A
razão está registrada — insistir na mesma rede quebrada gasta crédito sem saber se
a anterior foi cobrada, e **não há sandbox na Certillion**. ⚠️ Leia o
`gatilho_de_reabertura`: se o fornecedor aceitar chave de idempotência, a premissa
cai e a decisão **se revê, não se herda**.

**A trava pode ser PINTURA.** `packages/ui/src/button.tsx:97` neutraliza o `onClick`
quando `loading` **mas não o `type="submit"`** — foram **13 botões** achados assim
nas fatias 5 e 8. Se a 4.3 tiver submit, confira.

---

## ⚠️ QUATRO ARMADILHAS ESPECÍFICAS DESTE SPRINT

**1. O `SIGNATURE_TIMEOUT_MS` é um CHUTE, e este sprint o consome.** Hoje são 120s
como teto de segurança, **não uma medição** — está escrito no `CHECKLIST`, item A6.
A **D78** registra que um certificado de teste foi pedido ao fornecedor; se ele
chegar, a metade técnica do A6 fecha e o número real aparece. ⛔ **Não escreva que
o timeout foi medido** enquanto não for.

**2. Assinatura que falha é cobrada? NINGUÉM SABE.** É a pergunta 6 ao fornecedor,
**em aberto**, e a SPEC diz que ela é *"a premissa da regra de abortar lote da
feature 4.3"*. Você está construindo sobre uma premissa não confirmada — **declare
isso** em vez de assumir.

**3. B425 vai morder você.** Os testes de `packages/db` **não rodam no CI**, e a
4.1 é uma migration com RLS. `pnpm --filter @repo/db test` sai **verde com 170
skipped**. Rode com `RUN_DB_TESTS=1` e, se precisar do host direto do Neon, use o
papel **`zyma_app`** — ⛔ **nunca o `neondb_owner` da `DIRECT_URL`** (B443: um
`deleteMany({})` sob papel com `BYPASSRLS` apagaria a tabela inteira).

**4. `pnpm test` em PARALELO reprova por timeout** — 7 casos do admin, 1 do web.
Isolados passam, e o admin já vinha assim no baseline. **É contenção de CPU, não
regressão** — não persiga esse fantasma.

---

## Os passos humanos deste sprint

- 🙋 **A assinatura em homologação com validador externo** (`AC` da 4.2) é passo
  humano: exige certificado real e olho humano. ⏳ **Depende da D78** — o pedido ao
  fornecedor está em voo.
- 🙋 **375px e passada de acessibilidade** na 4.3.
- ⚠️ **O `podeAssinar(n)`** existe como ponto de extensão e é chamado, mas o
  comportamento real dele **chega na 5.1** — e o sprint 5 está `bloqueado` pela
  **Q2** (tetos de assinatura por plano), que é decisão comercial do dono.

## O que este sprint NÃO faz

- ⛔ Não implementa o **teto de assinaturas** (é a 5.1, bloqueada pela Q2).
- ⛔ Não fecha o **bloqueio A6** — nem a metade técnica, que depende do certificado.
- ⛔ Não mexe nas **16 superfícies restantes da B446** (fatias 6, 7 e 9) — a fila
  está travada e não some.
- ⛔ Não resolve o **B426** (`crmUf` redundante), aberto de propósito.
