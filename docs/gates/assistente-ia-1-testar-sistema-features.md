# Gate `testar-sistema:features` — Sprint 1 da **SPEC-ASSISTENTE-IA** (A porta, os adapters e o interruptor)

> ⚠️ **O nome deste arquivo é prefixado de propósito.** A pasta atende mais de
> uma spec e os `1-*.md` já são do sprint 1 da `SPEC-PRE-PENTEST`. O README
> desta pasta prescreve o desempate: *"prefixar a spec no nome do arquivo — não
> reaproveitar o número"*. O prompt do sprint pedia
> `docs/gates/1-testar-sistema-features.md`; escrever ali teria **destruído** o
> gate da `SPEC-PRE-PENTEST`. Este é o primeiro caso real da regra.

- **Data**: 2026-08-17
- **Skill**: `testar-sistema`, passo 1 (features contra a SPEC)
- **Quem rodou**: sessão principal (o coder foi o `ai-developer`; quem mede não
  é quem escreveu)
- **Árvore**: branch `feat/assistente-ia-s1-porta-e-adapters`, sobre `9c1c875`
- **Método**: suítes rodadas com a árvore parada (`md5` conferido antes e
  depois), e **6 mutações** aplicadas e revertidas byte a byte para provar que
  os testes reprovam mudança realista
- **Veredito**: 🟢 **PASSA** — 17 de 17 acceptance criteria com teste que roda e
  que morre quando o código muda. Duas ressalvas 🟡 declaradas na seção 5.

> **`gates_razao` da SPEC**: *"integração (provedor externo) injeta
> `testar-sistema:falhas`. Sem UI e sem dado pessoal ainda — segurança entra no
> sprint 4."* Este relatório é o passo 1; o passo 2 está no arquivo irmão.

---

## 0. Passos que NÃO se aplicam, e por quê

Os passos 3 (carga) e 4 (stress de arquitetura) da skill **não foram rodados, e
não é omissão**: este sprint não tem endpoint, não tem banco, não tem processo
servindo requisição. O entregável é uma função pura, um port e três adapters que
ainda não são instanciados em lugar nenhum de produção — `buildAssistant()` não
tem chamador fora de teste.

Medir p95 de algo que não atende ninguém produziria número com aparência de
prova. A carga entra no sprint 4, quando existir a rota `/api/assistant/stream`.

## 1. A régua de valor aplicada

Antes de contar critério verde, a pergunta da skill: **que mudança realista cada
teste reprova, e o que o usuário perde se ela passar?**

| Grupo | Mudança que ele reprova | O que se perde |
|---|---|---|
| AC-1.1.1 / 1.1.3 | ferramenta de escrita entra no catálogo sem entrar na lista fechada | ação irreversível do modelo sem proposta humana (D104/D105) |
| AC-1.1.2 / 1.1.4 | `.optional()` em vez de `.nullable()` num schema | 400 do provedor **só em produção** — o strict mode exige tudo em `required` |
| AC-1.2.1 a 1.2.6 | despacho por env antes da checagem de credencial | a regressão do **B7**: adapter sem crédito instanciado, job derrubado |
| AC-1.2.7 🔴 | DeepSeek entra na cadeia | nome, agenda e vínculo paciente↔médico saem para operador sem cláusula do art. 33 (D129) |
| AC-1.2.8 🔴 | teto de gasto checado depois de escolher provedor | cliente criado (e pago) para descobrir que o assistente estava desligado |
| AC-1.3.1 | stub deixa de ser roteirável | os sprints 3–6 perdem a bancada e passam a precisar de rede |
| AC-1.3.2 / 1.3.3 | `thinking`/`effort` no Haiku 4.5; schema escrito duas vezes | erro do provedor (D114) e divergência silenciosa entre catálogo e payload |
| AC-1.3.4 / 1.3.5 | adapter confia no argumento do modelo; erro de provedor sobe cru | exceção derrubando o turno em vez de erro que o modelo lê e corrige |

Nenhum critério ficou sem as duas respostas.

## 2. Os 17 criteria, com o teste que prova cada um

`sprints[0]` tem **17** criteria (4 em 1.1, 8 em 1.2, 5 em 1.3) — o prompt do
sprint dizia 16, e a contagem foi conferida no `.json` canônico.

Todos os testes carregam a tag no título do `it`. **75 testes taggeados**:
66 em `@repo/core`, 9 em `@repo/contracts`.

> ⚠️ **Corrigido em 17/08, achado pelo `evaluator`.** Esta linha dizia **73** —
> o número **de antes do conserto do F2**, que acrescentou dois testes de
> regressão com tag `@spec:AC-1.3.5`. Mesma classe da contradição `648 → 650`
> que o `sincronizar-docs` pegou na tabela de números: **medida publicada sem
> ser remedida depois de o código mudar**. Duas vezes no mesmo sprint, pelo
> mesmo motivo.

| AC | Arquivo do teste | Verde |
|---|---|---|
| 1.1.1 | `contracts/src/assistant-tools.test.ts` — prova é o `check-types`: o `@ts-expect-error` vira diretiva não usada se o par inválido compilar | ✅ |
| 1.1.2 | idem — conversão de todo o catálogo + whitelist de chaves | ✅ |
| 1.1.3 | idem — 3 testes (conjunto, os 7 nomes da D105, coerência risco↔lista) | ✅ |
| 1.1.4 | idem — varredura de `required` + **trava do detector** (planta um `.optional()` e exige que o teste pegue) | ✅ |
| 1.2.1 | `core/src/assistant/adapter-choice.test.ts` + `build.test.ts` (5 testes) | ✅ |
| 1.2.2 | `adapter-choice.test.ts` — kill-switch zera os dois `usable`, + trava do detector | ✅ |
| 1.2.3 · 1.2.4 · 1.2.5 | `adapter-choice.test.ts` — a ordem da D128 | ✅ |
| 1.2.6 | idem — typo `"gemeni"` avisa; valor conhecido não avisa | ✅ |
| 1.2.7 🔴 | idem — varredura de 16 valores × 8 combinações + conjunto fechado | ✅ |
| 1.2.8 🔴 | `build.test.ts` — spy em `resolve` e nas fábricas | ✅ |
| 1.3.1 | `stub-assistant.test.ts` (7) + `build.test.ts` (conversa de 3 turnos, sem rede) | ✅ |
| 1.3.2 | `anthropic-assistant.test.ts` — `tool_choice`, strict, sem `thinking`/`effort`, `cache_control` no último bloco | ✅ |
| 1.3.3 | `gemini-assistant.test.ts` — derivação do mesmo catálogo, não igualdade textual | ✅ |
| 1.3.4 | os dois adapters reais | ✅ |
| 1.3.5 | os dois adapters reais | ✅ |

## 3. Mutação — a parte que vale o gate

Suíte verde não prova nada sozinha. Seis mutações, cada uma revertida e
conferida por `md5`:

| # | Mutação | Testes mortos | Leitura |
|---|---|---|---|
| 1 | teto de gasto movido para **depois** do `resolve` | 1 — só o **AC-1.2.8** | ☠️ **o retorno não mudou** (`{ok:false, reason:'budget_exceeded'}` nos dois casos). Só o spy vê a diferença. É por isso que a AC exige spy e não asserção sobre o valor |
| 2 | `ASSISTANT_ADAPTER` passa a substituir a fila inteira | 1 — **AC-1.2.5** | o outro teste do mesmo AC (provedor não utilizável) seguiu verde: os dois cobrem faces diferentes |
| 3 | `abrir_chamado_de_suporte` sai de `WRITE_TOOLS` (segue `risco: escrita` no catálogo) | 3 — todos **AC-1.1.3** | é exatamente o caso alternativo da SPEC ("acrescentar escrita sem pôr na lista") |
| 4 | `AbortSignal.timeout` some do `fetch` do Gemini | 1 — **AC-1.3.5** | trava o **mecanismo**, não o valor — a lição do `ASR_TIMEOUT_SECONDS`, que foi a 150 e voltou a 90 sem um teste tocado |
| 5 | `deepseek` empurrado para dentro da ordem | 12, com **AC-1.2.7** nomeando o valor de env | a trava 🔴 da D129 morde |
| 6 | revalidação Zod desligada (o adapter confia no modelo) | 2 — **AC-1.3.4**, um em cada adapter real | o guardrail é compartilhado (`assistant/tool-call.ts`) e os dois adapters o exercem |

**Zero mutações sobreviveram.**

## 4. Números, com o escopo colado em cada um

Árvore parada, `md5` idêntico antes e depois das seis mutações.

| Medida | Valor | Escopo |
|---|---|---|
| `vitest run` | **497 passed / 23 arquivos**, exit 0 | `@repo/contracts` |
| `vitest run` | **648 passed / 50 arquivos**, exit 0 | `@repo/core` |
| só o sprint | **75 passed / 6 arquivos** | os testes taggeados `@spec:AC-1.*` (66 core + 9 contracts) |
| `check-types` | exit **0** | `contracts` **e** `core` |
| `lint` | exit **0** | `contracts` **e** `core` (eslint direto pelo filtro do pnpm — **não passa pelo cache do turbo**, logo `--force` não se aplica aqui) |

⚠️ **`pnpm check-types` da RAIZ não foi medido e continua reprovando** por
`site#check-types` × `@sentry/nextjs` com symlink pendurado — **B371**,
ambiental e anterior a este sprint. `apps/web` não foi tocado por este sprint
(nenhum arquivo em `apps/` no diff), então a suíte de `web` não é evidência
deste gate e não é citada como tal.

## 5. Ressalvas 🟡 (o gate passa **com** elas, não apesar delas)

1. **AC-1.1.1 não é provado pela suíte, e sim pelo `check-types`.** O teste usa
   `@ts-expect-error` sobre um par `{resource, action}` inválido: se o
   compilador aceitasse o par, a diretiva viraria "unused" e o `tsc` reprovaria.
   Isso funciona — mas significa que **rodar só o vitest não exerce este
   critério**. Quem for cortar o `check-types` do CI precisa saber disso.
2. **`argumento válido chega PARSEADO pelo Zod` (AC-1.3.4) sobreviveu à
   mutação 6.** O motivo é honesto: para os argumentos do catálogo, o Zod não
   coage nada, então `raw.args` e `parsed.data` são profundamente iguais e o
   teste não distingue os dois. O critério continua coberto — o teste irmão
   morreu na mesma mutação — mas **este teste específico guarda menos do que o
   título promete**. Não é defeito de produção; é um teste que vale 🟡 pela
   régua da própria skill.

## 6. Achado que não vira bug, mas precisa estar escrito

O `anyOf` da ferramenta `resumo_financeiro` (`periodo` é `'YYYY-MM'` **ou**
`{de, ate}`) **não foi verificado contra o Gemini real** — nenhum teste deste
sprint toca rede, por decisão do sprint ("sem gastar um centavo"). A
documentação do provedor aceita `anyOf`; se na prática ele recusar, o sintoma é
**400 na primeira pergunta financeira**, e o conserto é uma linha de schema.

Fica registrado para o **sprint 4**, que roda contra o provedor de verdade.
Não abri bug: não há defeito observado, há suposição não exercida.
