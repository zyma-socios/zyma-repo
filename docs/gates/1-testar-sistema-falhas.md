# Gate `testar-sistema:falhas` — Sprint 1 da **SPEC-PRE-PENTEST** (As duas corridas do suporte)

> ⚠️ Pasta compartilhada: os arquivos `4-` a `15-` são da `SPEC-ADMIN-OPERACAO`.
> Este `1-` é da `SPEC-PRE-PENTEST`.

- **Data**: 2026-08-17
- **Skill**: `testar-sistema`, passo 2 (cenários de falha)
- **Árvore**: branch `dev`, sobre `550e063`, com as mudanças deste sprint
- **Método**: sabotagem **entrelaçada** — duas transações sobre a mesma linha,
  com a segunda rodando inteira entre a leitura e a escrita da primeira. Mais a
  mutação de cada trava, aplicada e revertida.
- **Veredito**: 🟢 **PASSA** — 9 cenários exercitados, todos falhando bem.
  Nenhum achado novo. O relatório existe pelo que ele **descarta**: duas provas
  que pareciam prova e não eram (§3).

> **Por que este gate é obrigatório aqui**: o `gates_razao` do sprint diz que o
> critério 1 é uma corrida e **só sabotagem entrelaçada prova**. Um teste
> sequencial passa com o código quebrado — e passou, por dez dias (§3.1).

---

## 0. O que "falhar bem" significa AQUI

O estrago do B65 não é a tela quebrar. É a **fila reordenar em silêncio**:

| # | Estrago | Por que dessa gravidade |
|---|---|---|
| 1 | **O chamado anda para trás no tempo** | a fila do painel ordena por `lastMessageAt`; o chamado recém-respondido volta a parecer o mais parado |
| 2 | **Destaque de SLA disparado sem espera** | 48h contadas a partir de um carimbo que retrocedeu — o operador corre atrás do chamado errado |
| 3 | **Mensagem perdida** | a guarda no `where` decide o CARIMBO; se ela custasse a gravação da resposta, o remédio seria pior que a doença |
| 4 | **Foco preso atrás do overlay** | modal que abre sem levar o teclado junto é chamado que não se fecha por teclado (WCAG 2.4.3) |

---

## 1. Os cenários exercitados

### 1.1 A corrida — `apps/web/test/support-corrida-lastmessageat.test.ts` (7)

| Sabotagem | Esperado | Observado |
|---|---|---|
| a resposta **mais velha** lê, a **mais nova** atravessa inteira e commita, a velha só então escreve | carimbo fica em 12h; as **duas** mensagens na thread | ✅ |
| o mesmo na **REABERTURA** (chamado `FECHADO`, `reabrir: true`) | carimbo em 12h **e** o status deixa de ser `FECHADO` | ✅ |
| empate no relógio | nada é escrito (a guarda é `lt`, estrita) e o valor final é o mesmo | ✅ |
| o `where` que chega ao Prisma | `{ id, lastMessageAt: { lt: <carimbo> } }` — o `where` real, não um comentário | ✅ |
| **a condição do `where` apagada** no dublê | a corrida VOLTA (final 11h) — a prova de que a suíte distingue os dois mundos | ✅ |
| **a clínica lê, o PAINEL responde inteiro no meio** | carimbo com o painel; nenhuma resposta perdida | ✅ |
| o mesmo na ordem inversa | carimbo com a clínica | ✅ (não discrimina — §3.2) |

**O cruzamento clínica × painel é o cenário do registro do bug**, palavra por
palavra: *"a clínica respondendo enquanto o admin responde, que é o cruzamento
mais provável agora que a fila do painel existe"*. Ele exige as duas escritas
sobre a **mesma linha e o mesmo `tx`** — por isso o dublê é registrado em três
especificadores (`@repo/db`, `@repo/db/client`, `@repo/db/tenant`), como em
`support-admin-reply.test.ts`.

### 1.2 O que o dublê precisa modelar para a medição valer

Três coisas, e o gate não vale sem elas:

- **`findUnique` devolve uma CÓPIA.** É o que torna a leitura obsoleta quando
  alguém commita no meio. Devolvendo o objeto vivo, o valor lido se atualizaria
  sozinho e o defeito sumiria do teste sem sumir do produto — a pior forma de
  dublê que existe;
- **`update` escreve cego**, como o Postgres faz com um `data` já calculado;
- **`updateMany` re-avalia o `where` contra a linha VIVA.** É a mecânica do READ
  COMMITTED que `avancarLastMessageAt` explora.

⚠️ **Os dublês das duas suítes vizinhas ganharam `updateMany` com a guarda**
(`support-actions.test.ts` e `support-falhas-dados.test.ts`). Sem isso elas
quebravam — e a tentação era escrever um `updateMany` que ignora o `where`, o
que faria a suíte "consertar" a corrida por conta própria e parar de medir o que
existe.

### 1.3 O caminho de erro do B64 — `suporte-fechar-dialogo-foco.test.tsx`

| Sabotagem | Esperado | Observado |
|---|---|---|
| a action recusa a mudança | alerta na tela **e** o botão de fechar continua ao alcance | ✅ |
| cancelar o diálogo | nada aplicado, foco de volta no gatilho | ✅ |
| `Esc` | idem | ✅ |
| o chamado fecha e o gatilho **some da tela** | o foco vai para o seletor de estado, nunca para o `<body>` | ✅ |

O último é o único caminho em que o gatilho é removido pela própria ação. Sem
sucessor nomeado, o navegador joga o foco no `<body>` — o mesmo defeito do B36
por outra porta.

---

## 2. As mutações

As cinco estão tabeladas no gate irmão (`1-testar-sistema-features.md`, §3), com
o resultado de cada uma. O que este gate acrescenta é a leitura delas:

- a M3 (`condicaoSqlApagada`) **fica na suíte**, ligada por um teste só. É
  mutação executada em vez de prometida, e o teste que a liga afirma sobre o
  DUBLÊ, não sobre o comportamento desejado — está rotulado assim no arquivo,
  para ninguém o ler como especificação;
- a M3 traz junto `expect(h.guardas).toHaveLength(2)`, e é isso que a impede de
  virar uma **trava que afirma o defeito**: com a comparação de volta para a
  memória, nenhum `updateMany` acontece, a lista fica vazia e ela reprova junto
  com as outras. Confirmado na M2.

---

## 3. ⚠️ O que este gate DESCARTOU — duas provas falsas

### 3.1 O teste "em paralelo" que era sequencial

`support-falhas-dados.test.ts` já tinha um caso chamado *"duas respostas
disparadas em paralelo deixam o campo no máximo das duas"*, com `Promise.all`.
**Ele passava com o defeito de pé.** Dublês que resolvem no microtask seguinte
não entrelaçam nada: a primeira resposta atravessa inteira antes de a segunda
começar. É escrita sequencial com outro nome.

O caso **fica** — ele prova que duas chamadas disparadas juntas não se atropelam
no dublê — mas foi **renomeado** ("disparadas juntas") e ganhou um docblock que
confessa o que ele não mede e aponta para onde a corrida de verdade está. Um
teste que promete concorrência no nome é como se perde uma sessão inteira
procurando cobertura que não existe.

### 3.2 O cruzamento que não discrimina, e está rotulado

Dos dois cruzamentos clínica × painel, **só um** fica vermelho com o defeito de
volta. Quando quem commita por último é o **painel**, a guarda dele segura a
leitura obsoleta sozinha — o painel já comparava no banco desde o sprint 3, e é
exatamente essa assimetria que o B65 era.

Ele fica na suíte porque a simetria é a garantia (se alguém "otimizar" o painel
de volta para memória, é ele que reprova), mas fica **nomeado no próprio
arquivo**. Teste que parece guarda e não é vale menos que zero: dá a alguém a
impressão de cobertura que não existe.

---

## 4. O que este gate NÃO cobriu

- **Corrida REAL no Postgres pelo caminho da CLÍNICA** (duas conexões, dois
  processos). O que existe contra banco é
  `packages/db/test/support-last-message-race.test.ts`, atrás de
  `RUN_DB_TESTS=1`, e ele exercita `avancarLastMessageAt` diretamente — que é
  agora a função que os dois lados chamam. **Não foi executado nesta rodada**:
  operação de banco é tratada como arriscada em qualquer dos dois bancos
  (AGENTS), e nada no sprint mudou aquela função.
- **Carga e stress de arquitetura** (passos 3 e 4). A superfície é uma condição
  a mais num `where`. Registrado como não medido.
- **Foco medido em navegador**. Ver a ressalva do gate irmão (§4): o jsdom não
  reproduz o defeito antigo do B64, e o painel exige sessão com 2FA.

---

## 5. Suítes, depois do gate

| Pacote | Antes | Depois |
|---|---|---|
| `web` | 451 (+6 skipped) | **458** (+6 skipped) |
| `admin` | 1167 | **1184** |
| `@repo/contracts` | 478 | **475** |
| `@repo/core` | 565 | 565 |
