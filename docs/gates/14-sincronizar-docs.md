# Gate `sincronizar-docs` — Sprint 14 (Histórico de cobrança do cliente)

- **Data**: 2026-08-15
- **Skill**: `sincronizar-docs`
- **Árvore**: branch `dev`, `adce04c` + os consertos dos gates
- **Veredito**: 🟢 **PASSA** — SPEC (`.json` e `.md`), `api_spec`, `data_models`,
  `BUGS.md`, `AGENTS.md` e handoff conciliados com o que ficou no código.

> ⚠️ **Este é o sprint em que o gate estreia.** A régua entrou em 14/08/2026:
> sprint que **cria ou muda** contrato leva `sincronizar-docs` na lista; sprint
> que só **consome**, não. Foi a ausência dele que deixou **onze** divergências
> de `api_spec` chegarem juntas ao fechamento do sprint 4. O sprint 14 cria uma
> tabela, dois enums, uma server action e uma superfície de tela.

---

## 1. O que foi conciliado

| Doc | O que mudou | Estado |
|---|---|---|
| `SPEC-…json` → `sprints[14].progress` | `todo` → **`review`** | ✅ |
| `SPEC-…json` → `sprints[14].entrega_do_coder` | o que foi construído, o que foi rodado, os limites | ✅ |
| `SPEC-…json` → `sprints[14].gates_resultado` | **novo** — os seis vereditos, os três achados que mudaram código, e o que os gates NÃO mediram | ✅ |
| `SPEC-…json` → `api_spec` | **novo** — `getTenantCharges(tenantId)`, com response, erros e a nota de que ele NÃO devolve "valor a estornar" | ✅ |
| `SPEC-…json` → `data_models.alteracoes_em_modelos_existentes` | `TenantCharge` + os dois enums, com o porquê de `stripeInvoiceId` ser índice e não único | ✅ |
| `SPEC-…json` → `data_models.rls` | a policy da `TenantCharge`, o `REVOKE` na mesma migration e o ponteiro para a sonda | ✅ |
| `SPEC-…json` → `decisoes` | **D76** — a cobrança fica separada da linha do tempo | ✅ |
| `SPEC-…json` → `decisoes_pendentes_do_dono` | P31, P32 e P33 marcadas **resolvidas** (estavam "ABERTA" com as D* já escritas) | ✅ |
| `SPEC-…json` → `gaps_conhecidos` | "TRÊS perguntas abertas" → **nenhuma** | ✅ |
| `SPEC-…md` | espelho: status do sprint, D76 na tabela de decisões, P32/P33 riscadas, o veredito dos gates | ✅ |
| `docs/BUGS.md` | **B331**, **B332**, **B333** | ✅ |
| `docs/gates/` | seis relatórios novos | ✅ |
| `docs/overnight/HANDOFF-2026-08-15.md` | estado, o que falta, armadilhas | ✅ |

---

## 2. ⚠️ As divergências que este gate ENCONTROU

Divergência se **reporta**, nunca se resolve em silêncio (regra 1 do AGENTS.md).
As quatro achadas, e o que foi feito com cada uma:

### 2.1 O `.md` descrevia uma regra que a D73 já tinha corrigido

O espelho ainda explicava a duplicata pela recomendação ANTERIOR do
`product-manager` — classificar por FATURA. A D73 corrigiu isso em 14/08 no
`.json` (a régua é de DINHEIRO: conta cobranças bem-sucedidas), e o `.md` ficou
para trás. **Corrigido**, com a fresta explicada: o cenário 2 do dono
(retentativa na MESMA fatura com as duas passando) não casava com nenhuma das
duas leituras antigas.

⚠️ É a classe de defeito mais cara desta documentação: um agente lendo só o
espelho implementaria a regra errada, e a regra errada aqui manda o suporte
explicar um dinheiro que saiu duas vezes.

### 2.2 P31, P32 e P33 diziam "ABERTA" com as decisões já tomadas

As três tinham `estado: "ABERTA — 14/08/2026"` no `.json`, enquanto o campo
`decisoes_pendentes_do_dono` do próprio sprint 14 dizia *"Nenhuma. P32 → D73,
P33 → D74"*. Duas afirmações opostas no MESMO arquivo. **Corrigido nos dois
lugares**, e o `gaps_conhecidos` passou de "TRÊS perguntas abertas" para
"nenhuma".

### 2.3 A P32 merece um registro que não é sobre a P32

Ela foi respondida com o dono **corrigindo** a recomendação, não confirmando. O
`estado` agora diz isso com todas as letras, porque é o argumento a favor de
escrever pergunta COM recomendação em vez de em folha em branco: foi a
recomendação explícita que deu ao dono o que corrigir.

### 2.4 O escopo do sprint diz "na linha do tempo" e a entrega não fez isso

Não era divergência de doc — era decisão de desenho pendente, levantada pelo
coder na entrega. **Arbitrada pelo dono em 15/08 → D76**: fica separado, por
sensibilidade. O texto do escopo e dos quatro critérios **não foi reescrito**:
a D76 diz como lê-lo ("na aba Histórico, em seção própria"). Reescrever o
critério depois da implementação é o que a regra 3 do AGENTS.md chama de prova
mais fraca.

---

## 3. O que NÃO foi tocado, e por quê

- **`AGENTS.md`**: nenhuma regra nova nasceu deste sprint. As lições dos gates
  viraram comentário no código, bug com dono, ou linha de relatório — que é onde
  elas ficam cobráveis. Regra nova sem transição de estado bloqueada é prosa.
- **`PRD-ADMIN.md`**: continua sem cobrir avisos, suporte, cupons — e agora
  cobrança. É o `gap_conhecido` já registrado ("retroalimentar o PRD quando a
  fase fechar"); este sprint não muda a régua.
- **`docs/specs/SEGURANCA-ADMIN.md`**: as linhas 159-160 falam da chave restrita
  do Stripe. O sprint 14 **não muda a permissão da chave** (webhook é entrega
  autenticada por assinatura, não leitura por API), então não há o que
  atualizar ali. ⚠️ O que muda na ATIVAÇÃO em produção é a lista de eventos do
  endpoint — `charge.refunded` precisa estar marcado, senão a D74 entra pela
  metade. Registrado no handoff e no gate de segurança.
- **`CHECKLIST-LANCAMENTO.md`**: os bloqueios de go-live são ICP, termos e
  consentimento. Nenhum deles é tocado por este sprint.

---

## 4. O que fica aberto para a próxima sessão

1. **O `evaluator`** ainda não avaliou o sprint. `progress` está em `review`, e
   os seis gates agora têm artefato — que era o que faltava.
2. **Oito migrations** pendentes pelo caminho manual, mais o
   `grant-admin-write.sql` (que ganhou **duas** linhas neste sprint:
   `TenantCharge` e `_prisma_migrations`).
3. **B331, B332 e B333** abertos, os três com dono em `design`/`packages/ui`.
4. **B329 e B330** continuam abertos e intocados por esta sessão.
