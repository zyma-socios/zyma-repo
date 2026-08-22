# Gate `testar-sistema:falhas` — Sprint 5 da `SPEC-ASSISTENTE-IA`

> Rodado em 22/08/2026, modo 🟡 moderado, workflow W2.
> ⛔ Prefixo `assistente-ia-5-` obrigatório: os `5-*` sem prefixo são da
> `SPEC-ADMIN-OPERACAO`.

## Veredito

🟢 **PASSA** — com **1 achado 🟡 encontrado E CORRIGIDO nesta rodada**, e a
correção provada por mutação.

Num sprint em que a IA passa a escrever, *"falha bem"* tem um significado
estreito: **nada acontece pela metade sem alguém saber**. As três formas de
falhar mal aqui são (1) escrever no mundo e dizer que não escreveu — ou o
contrário; (2) vazar entranha de banco no texto que a pessoa lê, e pior, GRAVAR
essa entranha na linha da proposta; (3) executar duas vezes o que ela pediu uma.

Arquivo de sabotagem: `apps/web/test/assistant-escrita-sabotagem.db.test.ts`
(5 cenários, **5/5**, cada um olhando o BANCO depois — "deve funcionar" não conta).

## Cenários executados

| # | sabotagem executada | observado | esperado (SPEC) | veredito |
|---|---|---|---|---|
| 1 | Propor agendamento com um `profissionalId` que **existe no produto e não é membro desta clínica** → `assertTenantMember` lança dentro da action | recusa legível: *"Profissional não pertence a esta clínica."*; proposta **REJECTED** com esse mesmo texto; agenda vazia | AC-5.2.7 — motivo DA ACTION, nunca genérico | ✅ |
| 2 | **Derrubar `marcarExecutada` DEPOIS de a consulta nascer** (a janela entre "o mundo mudou" e "a linha sabe disso") | 🟡 **ANTES**: a exceção subia pela server action → o cartão ficava em *"Confirmando…"* **para sempre**, e o segundo clique levava 409 (a tomada já tinha acontecido). A pessoa concluiria que não funcionou, **com a consulta na agenda**. **DEPOIS**: responde `ok: true`, a linha fica `CONFIRMED` com `executedAt` **nulo** (estado detectável), e a falha vai para o Sentry | invariante da D104 + a razão de `executedAt` existir | 🟡 → ✅ **corrigido** |
| 3 | Proposta gravada com `args` **vazios** (o estado de uma linha se o catálogo mudasse de forma entre propor e confirmar) | 422 com mensagem legível; agenda vazia | AC-5.2.7 | ✅ |
| 4 | **Duas confirmações PARALELAS pela action** (`Promise.all`, atravessando sessão, `can()` e leitura) | exatamente **uma** passa, a outra 409 — e a agenda tem **UMA** consulta | AC-5.1.3 | ✅ |
| 5 | **Confirmar e rejeitar ao mesmo tempo** | um dos dois passa, nunca os dois; o estado gravado CONCORDA com quem passou (nunca fica no meio) | AC-5.1.3 / AC-5.3.3 | ✅ |

⚠️ **O cenário 4 conta CONSULTAS, não respostas.** Contar respostas provaria só
que a action devolveu dois objetos diferentes — o que se quer saber é quantas
vezes o mundo mudou.

## O achado 🟡, por extenso

**"Escreveu e não disse"** — a pior das três formas de falhar mal deste sprint.

O conserto tem duas metades, e as duas foram fechadas:

1. **Servidor** (`apps/web/lib/actions/assistant.ts`): o carimbo e a auditoria
   viraram **melhor-esforço** dentro de um `try/catch`. Falharam, a operação fica
   sabendo pelo `captureIssue` e a **pessoa continua sabendo que deu certo** —
   porque deu. ⚠️ *"Não sei o que aconteceu"* é pior que *"deu erro"*.
2. **Interface** (`proposta-card.tsx`): a chamada ganhou `catch`. Sem ele, uma
   queda de rede deixava o cartão em *"Confirmando…"* eternamente — estado que
   não termina é pior que erro, porque erro a pessoa consegue conferir na agenda.

**Provado por mutação**: religar a propagação da exceção (o `throw` de volta no
`catch`) deixa o cenário 2 **vermelho**. A correção é medida, não declarada.

⚠️ **A linha `CONFIRMED` com `executedAt` nulo é a assinatura desta falha** — e é
para isso que a coluna existe. Sem ela, o estado seria indistinguível de sucesso,
que é a classe de defeito da **B415** (um `deleteMany` apagando zero linhas e
devolvendo 200).

## O que foi olhado e NÃO virou caso

Declarado, para ninguém achar que foi esquecido:

- **Vazamento de entranha no texto** (roteiro §2): o cenário 1 prova o caminho de
  `assertTenantMember`. ⚠️ **O risco residual fica NOMEADO**: as actions de
  produção devolvem `e.message` no `catch` genérico, e uma exceção de Prisma
  carrega nome de coluna — às vezes o VALOR que falhou. Hoje nenhum caminho
  medido chega lá com dado de paciente, mas a porta existe **e agora o texto é
  PERSISTIDO** em `AssistantProposal.motivo`. Não virou correção neste sprint
  porque mexeria nas sete actions de produção, que são usadas pelas telas.
- **`<script>` no resumo** (roteiro §5): o cartão renderiza `{resumo}` como filho
  React — escapado por construção, não por lista de limpeza. É o mesmo argumento
  do `markdown.test.tsx`, e teste de XSS sobre renderizador que não produz HTML
  prova só que aquele payload não passou.
- **Provedor caindo no meio com proposta já criada**: o cartão aparece mesmo no
  turno `incompleta` — de propósito. Esconder o cartão deixaria uma linha PENDING
  invisível, viva por dez minutos.
- **Carga, pool e rede lenta** (roteiro §§1, 3, 4): fora de escopo declarado — a
  escrita passa pelas MESMAS actions da interface, com o mesmo custo por chamada.
  O gargalo do produto continua sendo o provedor de LLM, que já era o gargalo.

## Números

`apps/web` **800 + 50 pulados** (sem banco) · em recorte pela **B407**:
`assistant-escrita-sabotagem.db` **5/5**, `assistant-escrita.db` **15/15**.
`check-types` limpo.

## Achados abertos

Nenhum bloqueante. O risco residual do `e.message` das actions de produção fica
**registrado aqui** e não vira `BUGS.md` por decisão do dono em 22/08/2026 (mesma
decisão do `revalidatePath`, no relatório de features).
