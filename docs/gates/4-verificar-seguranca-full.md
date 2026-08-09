# Sprint 4 · `verificar-seguranca:full`

| | |
|---|---|
| **Data** | 2026-08-09 (duas passadas no mesmo dia) |
| **Dono do gate** | `security-auditor` |
| **Veredito** | **🔴 reprovou na 1ª passada · 🟢 passou na 2ª**, sobre `5819ce4` |
| **Escopo** | Sprint 4 — Controle de cupons |
| **Nível** | `full` — não por modo de sessão, mas porque a feature toca **pagamento** |

> **Proveniência.** Reconstrução retroativa escrita pelo `docs-writer` em
> 09/08/2026 a partir de `sprints[3].gates_resultado` e
> `sprints[3].avaliacao_do_evaluator` da `docs/specs/SPEC-ADMIN-OPERACAO.json`.
> **Não é o relatório do `security-auditor`.** Este é, porém, o gate do sprint
> com o lastro mais forte: o 🔴 e o seu fechamento são um **commit**, não um
> relato — e um commit sobrevive à perda do relatório.

## Por que as duas passadas ficam registradas

Um relatório que dissesse apenas "🟢 passou" seria factualmente verdadeiro e
perderia a única informação que este gate produziu: **o sprint 4 reintroduziu
um bug de segurança já corrigido antes (B42), e foi o gate que pegou.** A
segunda ocorrência de um bug diz coisas sobre o processo que a primeira não
diz. Apagar a 1ª passada transformaria o gate mais útil do sprint no mais
vazio.

## 1ª passada — 🔴 reprovado

**Achado:** a criação de cupom pelo painel reintroduzia o **replay do B42**.

O B42, na sua forma original, era **silêncio virando "aberto"**: o campo
ausente assumia o valor permissivo. Um cupom criado sem a trava
`primeiraCompraApenas` nascia valendo para qualquer cliente, inclusive quem já
tinha assinado — que é exatamente o caminho de resgate repetido que o B42
fechou da primeira vez.

Veredito: **bloqueia o `done`**. Gate vermelho não passa em nenhum modo de
sessão (regra 2 do `AGENTS.md`).

## Correção

Commit **`5819ce4`** — *"fix(admin): cupom do painel nasce com a trava do B42 —
o gate reprovou sem ela"*. A mensagem do commit nomeia o gate como causa, que é
o que torna esta história recuperável sem este arquivo.

## 2ª passada — 🟢 aprovado, sobre `5819ce4`

Fechamento verificado, e **não por convenção** — por ausência de default:

| Prova | Onde |
|---|---|
| `primeiraCompraApenas` é `z.boolean()` **sem `.default()`** | `packages/contracts/src/coupon.ts:309-311` |
| O rádio nasce **sem preseleção** (estado `null`, nenhuma opção `checked`) | `apps/admin/.../coupon-editor.tsx:219` |
| A validação **recusa a ausência** — 400 com mensagem própria | `coupon-editor.tsx:436-439` |

O campo vai também para a **trilha de auditoria** e para o material da **chave
de idempotência**. As três camadas juntas são o que impede o silêncio de voltar
a significar "aberto": não há caminho em que o valor seja assumido.

## Achado 🟡 registrado, que **não** bloqueia

A combinação arriscada `primeiraCompraApenas:false` + `maxRedemptions:null`
recebe na etapa 2 do diálogo o **mesmo tratamento neutro** da combinação
segura. O resumo em português sempre diz "para qualquer cliente", mas não há
ramo em `coupon-editor.tsx` que alerte especificamente quando a escolha é
`false`.

Julgamento registrado: tornar `maxRedemptions` obrigatório seria **pior** —
forçaria um número inventado no caso legítimo de cupom perpétuo (o próprio
FUNDADOR), e teto arbitrário que estoura em silêncio é incidente por conta
própria. O que barrava o B42 nunca foi o teto: era `first_time_transaction`, e
esse agora é obrigatório e imutável. Encaminhado como sugestão para o sprint 5,
não como devolução ao coder.

> ✅ **DESFECHO — 09/08/2026, depois deste gate.** O 🟡 foi reavaliado e
> **fechado por regra de borda**: `maxRedemptions` passou a ser OBRIGATÓRIO
> quando `primeiraCompraApenas === false` (regra 3 do `superRefine`,
> `packages/contracts/src/coupon.ts:416-422`, `path: ["maxRedemptions"]`,
> mensagem na constante exportada `COUPON_TETO_SEM_TRAVA_MSG`, `:160-161`).
> Com a trava ligada continua opcional. Dos quatro cruzamentos, só
> `false`+sem teto reprova. Registrado como ajuste **dentro da D60**, não como
> decisão nova. **O julgamento acima fica como está**: é o que o gate viu em
> 09/08, e a decisão de aceitar o risco naquele momento foi tomada com a
> informação daquele momento. Um relatório de gate reescrito para parecer que
> já sabia o desfecho deixa de ser registro e vira ficção.

## Controle de segurança adjacente confirmado (finding Y1)

`lib/env.ts:52-62` recusa o boot com `sk_live_`/`rk_live_`
**incondicionalmente** — não depende de `NODE_ENV` nem de flag. O ramo `live`
não tem caminho de execução, e por isso a cobertura dele é por teste unitário
de `stripeKeyMode`. Nota de mérito: `stripeKeyMode` devolve `live` para
**qualquer** chave que não comece com `sk_test_`/`rk_test_`, inclusive formato
futuro desconhecido — o default é alarmar, não tranquilizar.

**Não relaxar a env para satisfazer critério de tela.** Isso trocaria uma
proteção real por uma captura de tela. Decisão fica com D8.

## Guards de lint que passaram junto

- `check-admin-access.mjs` — `@repo/db` só no helper, models dentro da
  allowlist, sem SQL cru nem dado clínico.
- `check-grants-vs-code.mjs` — os 17 alvos que o painel toca estão concedidos
  ao `zyma_admin`.

## O que este relatório não tem

- A lista das categorias OWASP varridas na passada `full` e o resultado de cada
  uma. O registro que sobrou detalha o achado 🔴 e o 🟡, não a varredura inteira.
- Se houve achados 🔵 descartados.
- O horário das duas passadas — só a data.

## Fonte

`docs/specs/SPEC-ADMIN-OPERACAO.json` → `sprints[3].gates_resultado["verificar-seguranca:full"]`,
`sprints[3].avaliacao_do_evaluator.julgamentos[0]` e `[3]`, `.provado_pelo_evaluator`.
Commits `1693894` (feature) e `5819ce4` (fechamento do 🔴).
