# Gate `sincronizar-docs` — Sprint 15 (Playbook técnico do suporte)

- **Data**: 2026-08-16
- **Skill**: `sincronizar-docs`
- **Árvore**: branch `dev`, `000f6da` + a reconstrução pedida pelo dono
- **Veredito**: 🟢 **PASSA** — SPEC (`.json` e `.md`), `BUGS.md`,
  `CHECKLIST-LANCAMENTO.md` e o `.md` do playbook conciliados com o código.

> ⚠️ **ESTE GATE FALTAVA, E A FALTA ERA O BLOQUEIO FORMAL DO SPRINT.** O
> `evaluator` reprovou o fechamento em 16/08 apontando que `docs/gates/` tinha 46
> relatórios e nenhum começando por `15-` — e a régua do `AGENTS.md` é que gate
> sem relatório conta como não rodado. Era o único gate deste sprint.
>
> Ele teria pego duas coisas sozinho, e é por isso que a régua existe: o espelho
> `.md` da SPEC ainda dizia `**todo**` com o nome antigo do sprint, e os cinco
> bugs abertos pelo evaluator não estavam refletidos em lugar nenhum além da
> tabela.

---

## 1. O que foi conciliado

| Doc | O que mudou | Estado |
|---|---|---|
| `SPEC-…json` → `sprints[15].nome` | "Playbook de resposta a denúncia de cobrança" → **"Playbook técnico do suporte"** | ✅ |
| `SPEC-…json` → `sprints[15].descricao` | de "cobrado duas vezes" para "chamado técnico" | ✅ |
| `SPEC-…json` → `sprints[15].origem` | acrescentada a redefinição do dono, com as duas frases dele | ✅ |
| `SPEC-…json` → `sprints[15].progress` | segue **`review`** — quem fecha é o evaluator | ✅ |
| `SPEC-…json` → `sprints[15].entregue` | reescrito: o roteiro, onde vive, o markdown, o desvio, as travas, a mutação, os achados e os bugs fechados | ✅ |
| `SPEC-…md` | espelho do sprint 15: nome, status, o que foi entregue, o desvio do `gates_razao` e as duas fraquezas achadas | ✅ |
| `docs/BUGS.md` | **B337, B338, B339, B340, B341** fechados com o motivo; **B342** é este relatório | ✅ |
| `docs/CHECKLIST-LANCAMENTO.md` | A2 já tinha ganhado a inscrição em `charge.refunded` na volta anterior — reconferido, segue de pé | ✅ |
| `docs/PLAYBOOK-cobranca-duplicada.md` | conteúdo removido; virou ponteiro de três parágrafos para `apps/admin/lib/playbook.ts` | ✅ |

## 2. O que NÃO mudou, e por quê

- **`api_spec`** — o sprint não cria nem muda server action. A gaveta lê uma
  constante do próprio bundle; não há leitura nova, não há auditoria nova.
- **`data_models`** — nenhuma tabela, nenhum enum, nenhuma migration.
- **`decisoes`** — a redefinição do dono mudou o ESCOPO do sprint, não uma regra
  do produto. Ela está registrada na `origem` do sprint, que é onde o histórico
  de "por que este sprint é o que é" mora. Abrir uma `D*` para isto inflaria a
  lista de decisões com uma mudança de pedido.
- **`AGENTS.md`** — nada de invariante nova. ⚠️ Vale registrar o que foi
  CONSIDERADO e recusado: pôr o playbook no mapa de arquivos do `AGENTS.md`. Ele
  é o mapa para quem escreve código, e o playbook é para quem responde chamado —
  as duas audiências não se cruzam, e o `.md` ponteiro já cobre quem chega pelo
  repositório.

## 3. A divergência doc↔código que este gate encontrou

**Uma, e ela é do próprio sprint.** O campo `gates_razao` diz *"Não há código; o
gate que importa é o de documentação viva."* Há código: 340 linhas de dado, uma
gaveta e duas travas.

Não foi corrigido escondendo — está declarado em `sprints[15].entregue.
desvio_do_gates_razao` e repetido no espelho `.md`, com o argumento: sem código o
item 3 do escopo ("onde o roteiro vive para ser achado na hora") ficaria
aspiracional, que é exatamente o que o evaluator reprovou na primeira volta.

⚠️ **O `gates_razao` NÃO foi reescrito.** Ele registra o que se acreditava
quando o sprint foi planejado, e apagá-lo apagaria a informação de que a
previsão estava errada — que é a parte útil para o próximo sprint de
documentação.

## 4. O que este gate não mede

- **Se o conteúdo do playbook está certo.** Ele confere que os documentos
  concordam entre si e com o código; se a resposta ao cliente é a resposta boa é
  julgamento de operação, e o dono é quem tem a régua.
- **Se os sete sintomas são os sete mais comuns.** Não há dado de chamado real —
  a base não tem volume. A lista veio das superfícies de falha que o código
  expõe, não de frequência medida. É o melhor disponível hoje e é uma
  aproximação declarada.
- **Se a gaveta é usável na mesa.** Isso é `conserta-design-ruim`/
  `acessibilidade`, e nenhum dos dois está na lista deste sprint.

## 5. Evidência

```
docs/gates/               46 relatórios → 47 (este)
apps/admin  test          1157 passam, 66 arquivos
apps/admin  check-types   0 erros
apps/admin  lint          0 avisos
provas do playbook        14 de 14 morrem quando o trecho some do código
```
