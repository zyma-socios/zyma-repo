# Gate `verificar-seguranca:full` — Sprint 5 da `SPEC-ASSISTENTE-IA`

> Rodado em 22/08/2026. Modo de sessão 🟡 moderado; **o gate é `full` por decisão
> da SPEC** — `gates_razao`: *"escrita em dados de paciente e financeiro a partir
> de entrada de modelo → o piso mais alto, sem discussão"*.
> ⛔ Prefixo `assistente-ia-5-` obrigatório: os `5-*` sem prefixo são da
> `SPEC-ADMIN-OPERACAO`.

## Veredito

🟢 **PASSA** — **1 achado 🟡 encontrado E CORRIGIDO** nesta rodada, **2 🔵
registrados** (um deles é decisão de produto, não minha).

**Nenhum 🔴.** As duas travas que sustentam o sprint — a proposta não executa
sozinha e a escrita passa pelas actions de produção — foram medidas contra o
banco no gate de features e não dependem de leitura de código.

## As 10 áreas, na ordem de probabilidade real

### 1. Autorização / IDOR — 🟢 com 1 🔵

O que foi conferido, com prova:

| trava | onde | prova |
|---|---|---|
| RLS na tabela nova, com `FORCE` e policy | migration `20260822150000` | `assistant-proposal.db.test.ts:107` |
| leitura/tomada/rejeição sempre sob `withTenant` | `packages/db/src/assistant-proposal.ts` | B não enxerga nem toma nem rejeita a de A (`:298`, `:340`) |
| **FK COMPOSTA `(threadId, tenantId)`** | idem | A não grava dentro da thread de B — com **controle positivo** (`:154`) |
| `can()` **duas** vezes (D102) | `definirExecutor` + `actions/assistant.ts:114` | papel rebaixado → 403 (`assistant-escrita.db:343`) |
| argumentos **do banco**, não do cliente | `actions/assistant.ts` | assinatura de 1 parâmetro + o caso do devtools (`:306`) |
| ferramenta fora da lista fechada não executa | `actions/assistant.ts:96` | 422 (`assistant-escrita.db`) |

⚠️ **O `WHERE` da tomada NÃO repete `tenantId` de propósito** — quem isola é a
RLS. Repetir a coluna faria o teste de isolamento passar por causa do código em
vez da policy, que é a classe de teste que concorda com o defeito.

**🔵 A1 — a proposta é da CLÍNICA, não da PESSOA.** Um segundo usuário da mesma
clínica, com papel que permita a ação, que obtenha o id de uma proposta pode
confirmá-la. *Como eu exploraria*: preciso de sessão válida na mesma clínica **e**
do id (um `cuid`, não enumerável, que só aparece na conversa de quem propôs).
*Efeito*: uma ação que essa pessoa já estava autorizada a fazer, registrada no
`AuditLog` com o nome dela. **Não é escalada de privilégio** — mas também não é
uma decisão que alguém tomou.

Correção pronta, uma linha em `tomarPropostaPendente`:
`where: { id, userId, state: "PENDING", expiresAt: { gt: agora } }`.

⛔ **NÃO aplicada**: restringir a confirmação a quem propôs é decisão de produto
(há um cenário legítimo — a secretária pede, a gestão confirma), e a skill é
explícita: *"a decisão é do dono do produto, não sua"*.

### 2. Secrets — 🟢

Varredura por literal de chave/segredo nos sete arquivos novos: nada. Nenhuma
variável de ambiente nova foi introduzida (portanto nada a declarar no
`turbo.json`). O script de conferência de produção **não** guarda credencial: lê
`DIRECT_URL` do `.env` e exige que o operador **digite o host**.

### 3. Validação de input / injeção — 🟢

- Toda entrada do modelo passa pelo **Zod do catálogo**, duas vezes: ao propor
  (`definirExecutor`) e, na execução, pelo Zod da própria action de produção.
- **Zero SQL cru no código novo de produção.** A tomada usa
  `updateManyAndReturn` (typed); a única menção a `$queryRaw` nos arquivos novos
  é um comentário explicando por que ele NÃO é usado. Nos testes o raw é
  deliberado — o que está sob prova ali é a policy, e o predicado dela é SQL.
- A migration é SQL estático, sem interpolação.

### 4. Auth / sessão — 🟢 (inalterado)

A confirmação entra por `requireAppContext()` — sessão, assento, suspensão e
gate de assinatura. O sprint não toca cookie, hash de senha nem reset.
⚠️ Medido de bancada: **sem `Subscription` ativa a porta devolve 403** e o turno
nem começa.

### 5. XSS — 🟢

O cartão renderiza `resumo`, `detalhe` e `erro` como **filhos React** — escapados
por construção, não por lista de limpeza. Nenhum `dangerouslySetInnerHTML` nos
arquivos novos. O `href` do resultado é montado pelo executor a partir de um
literal + id do banco (`/pacientes/<id>`), nunca de texto do modelo — não há
caminho para `javascript:`.

### 6. Dependências — 🟢 (sem mudança)

**Nenhuma dependência nova.** ⚠️ Deliberado: o teste do cartão precisava de
interação e usei `fireEvent` em vez de acrescentar `@testing-library/user-event`
— acrescentar biblioteca no meio de um sprint de risco alto não é decisão minha.
A **B408** (6 `high` no grafo de produção) segue aberta e agendada pelo dono; não
piorou.

### 7. Rate limiting & abuso — 🔵

**🔵 A2 — as server actions de confirmar/rejeitar não têm limite próprio.**
*Como eu exploraria*: com sessão válida, disparar `confirmAssistantProposal` com
ids aleatórios. *Efeito*: uma leitura pequena por chamada e **404**; nenhuma
escrita, porque a tomada é condicional e o `can()` roda antes. O caminho CARO (o
provedor de LLM) fica atrás do `rateLimit` da rota SSE, que não mudou.
Nenhuma action deste repositório tem rate limit próprio hoje, exceto o export
clínico (que tem teto durável no banco por causa da B38) — então isto é
endurecimento de classe, não regressão deste sprint.

### 8. Headers & CSP — 🟢 (fora do diff)

O sprint não acrescenta rota nem origem. Nada mudou aqui.

### 9. Upload & SSRF — não se aplica

Nenhum upload; nenhuma URL de usuário é buscada pelo servidor.

### 10. LGPD / exposição de dados — 🟡 **corrigido**

☠️ **O ACHADO DO GATE, e ele era contra uma decisão escrita.**

A `cadastrar_paciente` devolvia ao modelo o **nome completo** e o **telefone** do
paciente, dentro do resumo da proposta. A **D132** diz, com todas as letras:
*"nenhuma ferramenta do assistente entrega nome completo de paciente ao provedor
de LLM"*.

⚠️ **O argumento fácil torna o defeito PIOR, não menor.** "A pessoa já digitou o
nome inteiro na pergunta, o provedor já viu" — sim, uma vez. O resumo é
**PERSISTIDO** e volta ao provedor em **todo turno seguinte** daquela conversa.
Uma menção vira N.

**Correção aplicada**, e ela separa duas réguas que são opostas e as duas
legítimas:

- o **resumo** vai ao provedor → primeiro nome, sem telefone, sem documento;
- o **detalhe** é do cartão → nome inteiro e contato, saindo dos `args` (que
  nunca viajam ao provedor), pelo caminho `banco → rota → SSE → cartão`.

Atender as duas com um campo só obrigaria a escolher entre **vazar e cegar** — e
cegar não é opção: quem confirma um cadastro precisa conferir o nome inteiro,
porque erro de digitação em nome é o clássico.

Provas: `propostas.test.ts` (o resumo não contém sobrenome, telefone nem
documento; o detalhe contém) e `proposta-card.test.tsx`.

**O que a tabela nova guarda, declarado**: `args` (ids e o que a pessoa ditou,
inclusive nome/telefone/documento num cadastro) e `resumo` (primeiro nome).
Retenção: **cai por cascade junto com a conversa**, na janela de 30 dias da D115
— proposta não sobrevive à conversa que a gerou, e isso está na FK, não numa
rotina que alguém precise lembrar de escrever.

## Reteste

Depois da correção (a correção de A não pode abrir B):

`apps/web` **803 + 50 pulados** · `@repo/contracts` **529** · em recorte pela
B407: escrita **15/15**, marca **6/6**, sabotagem **5/5** (26 no total) ·
`check-types` limpo.

## Achados abertos

| # | achado | severidade | estado |
|---|---|---|---|
| A1 | proposta é da clínica, não da pessoa — outro usuário autorizado pode confirmar | 🔵 | **decisão do dono**, correção de uma linha pronta acima |
| A2 | sem rate limit próprio nas actions de confirmar/rejeitar | 🔵 | endurecimento de classe, não regressão deste sprint |
| — | o `e.message` das actions de produção agora é PERSISTIDO em `motivo` | 🔵 | registrado no gate de falhas; sem `BUGS.md` por decisão do dono |
