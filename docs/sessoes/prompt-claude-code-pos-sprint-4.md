# Pós-sprint 4 — quatro correções + roteiro de verificação humana

Duas partes. A **Parte A** é para colar na sessão de código. A **Parte B** é sua,
para rodar depois que ela terminar — é o que move o sprint de `review` para `done`.

---

# PARTE A — cole isto na sessão de código

```
Correções pós-sprint 4 · projeto Zyma (admin)

Contexto: o sprint 4 fechou em `review` (sete critérios Manual: dependem de
verificação humana contra o Stripe real). Estas quatro correções saem da
revisão do dono e do próprio relatório do sprint. Nenhuma depende da
verificação humana — faça agora, na mesma branch feat/admin-s4-cupons.

1. Rode `contexto-projeto` (Passo 0). Modo: PERGUNTE. Depois leia:
   - docs/specs/SPEC-ADMIN-OPERACAO.json — D51, D54, D60, DIV5, DIV9 e
     `gaps_conhecidos`.
   - docs/BUGS.md — B42, as DUAS ocorrências.
   - AGENTS.md — regras 6 e 7.

2. CORREÇÃO 1 — maxRedemptions condicionalmente obrigatório (ajuste da D60).

   Hoje `primeiraCompraApenas` é obrigatório sem default (certo, mantenha) e
   `maxRedemptions` é opcional. O `security-auditor` concedeu que o teto não
   fazia parte do 🔴, e isso é verdade isoladamente. Mas a COMBINAÇÃO
   `primeiraCompraApenas: false` + sem teto é o B42 inteiro de volta, agora
   sem limite nenhum: cupom resgatável para sempre, por qualquer cliente,
   quantas vezes quiser.

   Regra: se `primeiraCompraApenas === false`, `maxRedemptions` passa a ser
   OBRIGATÓRIO. Um `.refine()`/`.superRefine()` no Zod do
   `packages/contracts`, com mensagem em pt-BR explicando o porquê — não
   "campo obrigatório", e sim que sem a trava de primeira compra o teto é a
   única barreira contra resgate repetido.

   NÃO torne o teto obrigatório sempre: com `primeiraCompraApenas: true` a
   própria trava já contém o replay, e exigir teto ali só atrapalha o caso
   seguro. A validação é do Zod, sem tocar o Stripe — mesmo padrão dos dois
   critérios centrais do sprint.

   Teste de regressão para os quatro cruzamentos: {true,false} ×
   {com teto, sem teto}. Só um deles reprova.

   A UI precisa refletir: escolher "qualquer cliente" revela o campo de teto
   como obrigatório, com o motivo escrito ao lado. Não esconda a regra num
   erro de submit.

3. CORREÇÃO 2 — guard contra resíduo de teste de mutação.

   Este sprint deixou `if (false && …)` em packages/contracts/src/coupon.ts,
   desligando a regra do percentual XOR valor — um dos dois acceptance
   criteria centrais. Não foi commitado porque alguém olhou. Se tivesse
   passado, a validação estaria morta em produção COM A SUÍTE VERDE, porque
   teste de regra desligada passa.

   Crie apps/../scripts/check-sabotagem.mjs no mesmo molde dos guards que já
   existem (check-admin-access.mjs, check-clinical-access.mjs,
   check-app-write-grants.mts): script próprio, mensagem que explica, exit 1.
   Decida com o padrão do repo se ele mora na raiz (scripts/) e roda nos
   pacotes todos, ou um por app — o critério é onde o `lint` já entra.

   Padrões a barrar em packages/*/src e apps/*/lib e apps/*/app:
     if (false        && false        || true
     .only(           describe.only   it.only   test.only
     .skip(           xit(            xdescribe(
     @ts-nocheck
   Em arquivos de TESTE, `.skip` e `.only` também barram — teste ligado só na
   máquina de quem escreveu é a mesma classe de problema.

   Cuidado com falso positivo: `|| true` aparece legitimamente em
   `current_setting('app.current_tenant', true)` (é SQL, não JS) e o guard de
   acesso já mostra como neutralizar strings e comentários preservando a
   contagem de linhas. Reuse essa técnica; não escreva um terceiro
   neutralizador.

   Pendure no script `lint` dos pacotes/apps, como os outros.

4. CORREÇÃO 3 — relatório de gate vira artefato.

   Está em `gaps_conhecidos`: o evaluator avalia gate sem artefato nenhum, e
   "os cinco gates verdes" é relato, não prova. Antes do sprint 6 (que é
   `release: true`) isso precisa existir.

   Convenção: cada gate escreve docs/gates/<sprint>-<gate>.md com data,
   veredito, o que foi exercido e os achados. Documente a convenção onde o
   projeto guarda regra de processo (AGENTS.md regra 7 ou a
   `convencao_de_avaliacao` da SPEC — escolha UM lugar e aponte do outro).
   Escreva retroativamente só o do sprint 4, a partir do que está registrado
   na SPEC; NÃO invente os dos sprints anteriores.

5. CORREÇÃO 4 — design-dashboards e a regra 6, sem reprovar o passado.

   `gaps_conhecidos` aponta que a regra 6 manda o painel passar por
   `design-dashboards`, que não está nos `gates` de nenhum sprint desta SPEC.
   NÃO aplique retroativamente — reprovaria quatro sprints aceitos, e por um
   motivo formal, não por defeito encontrado.

   A leitura que resolve: `design-dashboards` é skill de desenho de PAINEL,
   feita para rodar uma vez sobre o conjunto, não por sprint. O sprint 5 é
   exatamente o redesenho das 6 telas. Então:
     - acrescente `design-dashboards` aos `gates` do sprint 5;
     - emende a regra 6 do AGENTS.md para "uma vez por redesenho de painel,
       não por sprint", que é como ela vinha sendo usada de fato;
     - registre em `gaps_conhecidos` que a divergência foi resolvida assim, e
       por quê — quem ler depois precisa achar a decisão, não o silêncio.

6. VERIFICAÇÃO ANTES DE FECHAR:
   - Rode o check-sabotagem novo contra a árvore atual e RELATE o que achou.
     Se achar algo além do que já foi revertido, isso é notícia.
   - `pnpm lint` e `pnpm check-types` limpos nos cinco pacotes.
   - Suíte inteira verde.
   - A CORREÇÃO 1 mudou o contrato outra vez → regra 7 do AGENTS.md se
     aplica: concilie a doc (api_spec, D60, o .md espelho do .json).
     ⚠️ O .json usa objetos compactos de uma linha. NÃO use json.dump/
     reserialização — edite por texto. O sprint 4 já produziu um diff de 612
     linhas onde deviam ser ~93 por causa disso.

7. NÃO faça: mergear, empurrar para o origin, ou marcar o sprint como `done`.
   O `done` depende da verificação humana contra o Stripe, que é minha.

8. Feche com `boas-praticas-git-codigo`, commits na feat/admin-s4-cupons.
```

---

# PARTE B — o roteiro que é seu

Rode depois que a Parte A terminar. Preparação: `pnpm dev` de pé, admin em
:3002 logado, web em :3000, e o dashboard do Stripe aberto **em modo test**.

## Antes de começar — uma checagem que pode invalidar tudo

Confirme que o Checkout aceita código promocional. No Stripe Checkout isso é
`allow_promotion_codes: true` na criação da sessão — se estiver desligado, o
campo de cupom nem aparece para o cliente, e o sistema inteiro de cupons não
tem como ser resgatado.

Procure no código do web onde a sessão de checkout é criada. Se a flag não
estiver lá, **pare o roteiro**: não adianta testar cupom que ninguém consegue
aplicar, e isso vira achado (bug, não sprint novo).

## 1 · Badge e estado vazio — 2 min

Abra `/planos`, seção de cupons.

- **Espere:** Badge escrito TEST, visualmente destacado.
- ⚠️ **O estado vazio provavelmente não vai aparecer**, porque o FUNDADOR já
  existe no Stripe test (veio do `stripe-setup.mjs`). Se a lista vier com o
  FUNDADOR, o critério do estado vazio **não é verificável por aqui** — trate
  como o ramo `live` do Badge: provado por teste, não por caminho real. Não
  desative o FUNDADOR só para ver a tela vazia.

## 2 · Criar cupom pela UI — 5 min · é o `entregavel` literal

Crie com nome distinto, ex.: `VERIF-0808`, 10%, duração `once`.

- **Espere:** a confirmação em duas etapas (D51). Se criar de primeira, é bug.
- Escolha `primeiraCompraApenas` — **não deve haver opção pré-selecionada**.
- Teste a CORREÇÃO 1 aqui: escolha "qualquer cliente" e tente salvar **sem**
  teto. Espere recusa explicando o porquê. Depois preencha o teto e salve.

No dashboard do Stripe → **Product catalog → Coupons** → abra o `VERIF-0808`:

- **Espere:** `metadata.origem = admin`.
- **Espere:** as restrições coerentes com o que você escolheu.

## 3 · O desconto acontece — 5 min

Use uma conta de teste sem assinatura: `sem-assinatura-qa@zyma.dev`, senha
`SenhaForte123` (do `seed:contas`). Inicie o checkout e aplique o código.

- **Espere:** o desconto aparece antes do pagamento.
- Complete com o cartão de teste `4242 4242 4242 4242`, validade futura, CVC
  qualquer.

## 4 · Desativar — 3 min

Desative o `VERIF-0808` no painel.

- **Espere:** nova tentativa de aplicar é recusada.
- **Espere:** a assinatura do passo 3 **mantém** o desconto. Confira na
  subscription do Stripe, não só na tela.

## 5 · Órfão de verdade — 5 min

Crie um cupom **direto no dashboard do Stripe**, com `metadata.origem = admin`
— é exatamente a forma de um cupom cuja gravação de auditoria falhou.

- **Espere:** ele aparece na tela de reconciliação do painel.
- **Espere:** o `VERIF-0808`, que nasceu pela UI e tem auditoria, **não**
  aparece lá.

O segundo é mais importante que o primeiro: uma tela que lista tudo como órfão
não está reconciliando nada.

## 6 · Auditoria — 3 min

Não existe tela de leitura do `AdminAuditLog` (é a DIV7). Peça na Parte A, se
quiser, um `pnpm --filter admin admin:audit-tail` reusando o leitor que o
`listOrphanCoupons` já construiu — vale além deste teste.

- **Espere:** uma entrada por ação sua (criação, desativação, listagens), com
  payload completo e `adminUserId` correto.

## 7 · 375px — 2 min

DevTools em 375. A seção de cupons e o formulário.

- **Espere:** sem estouro horizontal, campos alcançáveis, o rádio de
  `primeiraCompraApenas` legível.
- Achou defeito de densidade? **Registre, não conserte** — é sprint 5.

---

## Fechando

Passou tudo: o sprint vira `done` numa edição só, pelo precedente do `1350741`,
com a data e o que você exerceu. O roteiro que você seguiu vale como o registro
do `nao_executado`.

Reprovou alguma coisa: vira entrada em `docs/BUGS.md` e o sprint volta para
`in_progress`, não para `review`.
