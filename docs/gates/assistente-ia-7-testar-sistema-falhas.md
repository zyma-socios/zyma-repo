# Gate `testar-sistema:falhas` — Sprint 7 da `SPEC-ASSISTENTE-IA`

> Rodado em 23/08/2026. Escopo `:falhas`: sabotagem controlada das dependências
> que o sprint passou a usar. ⛔ Prefixo `assistente-ia-7-`.
>
> ☠️ **Este gate entrou no sprint pela D130, junto com a feature 7.4**: alerta por
> e-mail é `integracao` com serviço externo, e o `AC-7.4.7` é literalmente uma
> sabotagem do Resend.

## Veredito

🟢 **PASSA** — as **três** dependências externas novas ou tocadas foram
sabotadas, e nenhuma derruba o que não deve derrubar.

## As três dependências, e o que cada uma pode derrubar

| dependência | quem depende | política | fail-open ou closed? |
|---|---|---|---|
| **Banco Central (PTAX)** | o formulário de preço | conveniência | 🟢 **fail-OPEN**: cai para manual, cadastro nunca bloqueia |
| **Resend** | o alerta de teto | observabilidade | 🟢 **fail-OPEN** no aviso, **fail-CLOSED** no registro |
| **Postgres** | o painel, a lista, o alerta | dado | 🟢 erro brando na tela; o teto do runtime segue a D113 |

## 1. Banco Central fora do ar — `AC-7.1.5`

`ptax-sabotagem.test.ts`, 13 casos. **A função nunca lança**: devolve resultado
discriminado, e o chamador é OBRIGADO a olhar o `ok`.

| sabotagem | resultado | prova |
|---|---|---|
| `TimeoutError` (o `AbortSignal` de 3s) | `{ ok: false, motivo: "timeout" }` | ✅ |
| `TypeError` (rede fora) | `motivo: "indisponivel"` | ✅ |
| HTTP 500 | `motivo: "indisponivel"` | ✅ |
| HTTP 403 com segredo no corpo | `indisponivel`, e **só o `403` no log** | ✅ |
| 200 com corpo que não parseia | `indisponivel`, sem exceção | ✅ |
| janela vazia (feriado longo) | `motivo: "sem_publicacao"` — **distinto** | ✅ |
| `cotacaoVenda` 0 / −1 / `NaN` / `null` / string | recusado nos cinco | ✅ |
| linha sem `dataHoraCotacao` | recusado | ✅ |

⚠️ **"Indisponível" e "sem publicação" são motivos SEPARADOS de propósito.** Com
a janela curta demais, um feriado longo devolveria lista vazia e o operador
veria "o Banco Central está fora do ar" num dia em que ele está perfeitamente no
ar. **Diagnóstico errado é pior que diagnóstico nenhum** — por isso a janela é de
10 dias, e não de 3.

🔴 **Nenhuma retentativa automática**, provado por contagem de chamadas: uma
falha = **1** chamada. Duas tentativas de 3s são 6 segundos de diálogo parado
para preencher um campo que a pessoa digita em cinco.

⚠️ **A forma da resposta veio da API DE VERDADE**, não da minha crença — chamada
ao Banco Central em 23/08/2026. Dois achados que só a chamada real dá:
`dataHoraCotacao` **não é ISO-8601** (espaço no lugar do `T`, sem fuso, fração de
segundo com 5–6 dígitos), e **23/08 é domingo**: a cotação mais recente é de
sexta. O "dia sem publicação" não é borda rara — acontece em 2 dias de cada 7.

## 2. Resend fora do ar — `AC-7.4.5` e `AC-7.4.7`

`ai-spend-alert.db.test.ts`, contra o Postgres.

| sabotagem | o que acontece | medido |
|---|---|---|
| `throw` no envio | 0 e-mails, **cruzamento REGISTRADO**, falha CAPTURADA | ✅ |
| envio **pendurado 30s** | a função volta em **5,234 s** | ✅ |
| sem `RESEND_API_KEY` | cai no stub que loga (comportamento do `sendEmail`) | ✅ |

🔴 **A assimetria é a feature.** O alerta é observabilidade e falha aberto; o
REGISTRO do cruzamento não pode falhar em silêncio — sem ele, o mês seguinte não
sabe que já avisou, e a caixa de entrada de três sócios recebe um e-mail por
chamada de IA.

⚠️ **O `Promise.race` NÃO cancela o envio — ele para de ESPERAR.** O `fetch` do
Resend continua rodando e pode até entregar depois. O que o teto de 5s garante é
que quem está na tela não fica preso. **E o estouro se anuncia no log**, senão a
única diferença entre "o e-mail saiu" e "desisti de esperar" seria invisível — a
mutação que fazia TODO envio anunciar estouro foi morta por caso próprio.

## 3. Banco fora do ar

| onde | sabotagem | resultado |
|---|---|---|
| `getPainelDeIa` | leitura lança | `{ ok: false, code: "internal" }` + `capturarFalha`. A tela mostra erro brando com "tentar de novo", nunca quebra |
| `getPainelDeIa` | **auditoria** lança | `ok: false` e a leitura **NEM ACONTECE** — provado pela ORDEM (`["portao","auditoria"]`), não por leitura de código |
| alerta de teto | `createMany` lança | capturado por limiar; **uma falha em 75% não impede o de 95%** — e o de 95% é o mais urgente dos dois |
| `tetoGlobalCruzado` | leitura do gasto lança | segue a D113: fail-OPEN declarado, com a franquia por clínica como segunda rede. **Não alterado por este sprint** |

## 4. Dados sujos e concorrência

| caso | resultado |
|---|---|
| `?periodo=2026-13`, `2026-99`, `0050-03`, `"agosto"`, `""`, `null`, `42` | cai no mês corrente, **nunca vira outro mês** — a classe da B381, com lastro de reincidência |
| vigência `2026-02-31`, `2026-13-01`, `2026-00-01` | recusadas pelo `DiaSchema` — a regex fecha a FAIXA e o `refine` consulta o calendário |
| dois preços com a MESMA vigência | 🔴 **recusado pelo BANCO** (`ia-leitura.db.test.ts`), virando erro de negócio `conflict` — não 500. E não sobra linha meio-gravada |
| duas travessias simultâneas do mesmo limiar | o `@@unique(period, threshold)` decide, uma vez. Quem perde não manda nada |
| cotação digitada com vírgula, ponto, ou espaço | aceita as três — é redigitando que o erro de dígito nasce |

## O que este gate NÃO cobre

- **carga**: nenhuma medição de throughput. O volume foi DIMENSIONADO na D153
  (50–150 mil linhas/mês com 50 clínicas), não medido sob carga.
- **o Neon caindo de verdade** — as sabotagens são por dublê no ponto de
  chamada, não por derrubar o banco.
- **a caixa de entrada**: por decisão da SPEC, a superfície de teste é o
  `EmailPort` com stub. Que o e-mail CHEGUE não é provado aqui, e ⛔ nenhum
  relatório deste sprint deve afirmar que é.
- **o `zyma_admin` de produção**: em dev o painel roda como owner. Sabotagem de
  permissão só valeria contra o papel de produção.
