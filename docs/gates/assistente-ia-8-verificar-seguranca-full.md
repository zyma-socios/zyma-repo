# Gate `verificar-seguranca:full` — sprint 8 da `SPEC-ASSISTENTE-IA`

> Rodado em 24/08/2026 · branch `feat/assistente-s8-modelo-pago`.
> Razão do `full` na SPEC: *"release com gasto real e exposição a usuário"*.

## Veredito

🟢 **Passa**, com **um achado 🟡 corrigido** e **dois 🔵 registrados**.

⚠️ **O alvo nomeado deste gate é a D157** — a decisão que TIRA uma trava
(`strict`) de sete ferramentas de escrita. Um gate de segurança que aprovasse
isso lendo o docblock que diz *"mas o Zod revalida"* estaria fazendo exatamente
o que esta base já pagou quatro vezes para aprender a não fazer.

---

## O alvo: a D157 tira uma parede. O que ficou no lugar?

A D157 remove `strict: true` das sete ferramentas de **escrita** porque a
Anthropic recusa o catálogo inteiro em modo estrito (B421). A justificativa
escrita é que sobram duas paredes. **As duas foram exercitadas**, não lidas:

| parede | o que ela impede | prova |
|---|---|---|
| `safeParse` do catálogo | argumento fora do schema vira `invalid_args`, não chamada válida | 🟢 as **7** ferramentas de escrita, cada uma com lixo, todas recusadas |
| lista OFERECIDA (D102) | o modelo não escolhe a própria permissão | 🟢 `cancelar_consulta` chamada num payload só de leitura → `unknown_tool` |
| proposta + clique humano (D104) | escrita NÃO executa quando o modelo chama | 🟢 já travado desde o sprint 5 (`escrita-estatica.test.ts`) |

☠️ **E há a guarda anti-vácuo**: um argumento **válido** atravessa, com os campos
intactos. Sem esse caso, um `validateToolCall` que recusasse tudo faria os sete
primeiros passarem sem provar nada.

⚠️ **O que se perde, e está declarado**: sem `strict`, o provedor pode gerar
argumento fora do schema, e a recusa passa a acontecer do nosso lado — vira
`erro de ferramenta` para o modelo em vez de nunca ter sido gerado. Custa uma
iteração do laço quando acontece. **Não é perda de segurança; é perda de
eficiência.**

---

## Achado S1 🟡 — o log do fail-open do teto não dizia nada (B422, CORRIGIDO)

Descrito por inteiro no gate `testar-sistema:falhas`. Entra **também** aqui
porque é um defeito de **observabilidade de um controle**: a única linha que
anuncia *"o teto global NÃO foi aplicado"* chegava sem nome de erro, sem
mensagem e sem período.

⚠️ Controle sem trilha auditável é meio controle. Corrigido e travado por
mutação.

---

## O que mais foi conferido — e passou

| item | como | resultado |
|---|---|---|
| chave da Anthropic em log/erro | caso próprio com 401 | 🟢 a mensagem não cita `api-key` |
| corpo do provedor vazando (invariante 5) | caso com nome de paciente + CPF plantados no 400 | 🟢 nem mensagem nem `cause`; a asserção olha a **cadeia serializada**, que é o que o Sentry manda |
| `check-provider-error-body` | trava do lint | 🟢 19 adapters sem o padrão da B373 (1 exceção declarada, alheia) |
| segredo no diff do sprint | varredura por `sk-ant-`, `sk_live`, `sk_test_`, URL de banco com senha, `AIza` | 🟢 zero |
| dado clínico | `check-clinical-access` | 🟢 nenhuma leitura fora de `clinical-access.ts` |
| GRANT × código do painel | `check-grants-vs-code` | 🟢 os 28 alvos concedidos |
| tabela nova / migration | — | 🟢 **nenhuma**: o sprint não criou tabela nem coluna, então não há muro novo a erguer |
| autorização em rota nova | — | 🟢 **nenhuma rota nova**; a `stream/route.ts` manteve a ordem dos 6 gates, com trava |
| `ASSISTANT_FAB` como fronteira | teste de precedência | 🟢 **não é**, e agora está escrito: a rota não a consulta |
| lint / tipos | `pnpm lint` · `pnpm check-types` | 🟢 7/7 e 8/8 |

⚠️ **O `pnpm lint` da raiz PEGOU um erro meu**, e vale registrar porque é a
armadilha que o prompt do sprint nomeia: quatro travas rodam **antes** do
`turbo`, encadeadas por `&&`. Sete tags `@spec:` estavam em `describe(` em vez de
`it(` — onde a régua do `AGENTS.md` diz que elas **não contam**. Corrigido: 20
casos re-etiquetados.

---

## 🔵 Registrado, não corrigido

### 1. Os scripts de leitura usam credencial de OWNER e enxergam todas as clínicas

`ler-consumo.mts` e `analisar-canario.mts` conectam pelo `DIRECT_URL` e exigem
`BYPASSRLS` — **de propósito**, porque sem isso a RLS devolveria zero sem erro e
a conclusão sairia errada (foi o que aconteceu, ver o gate de falhas).

⚠️ **A contrapartida é real**: são dois scripts no repositório que leem o consumo
de IA de **toda a base**. Mitigações que existem: (a) só LEEM — nenhum `INSERT`,
`UPDATE` ou `DELETE`; (b) o `DIRECT_URL` de produção está **comentado** no
`.env`, e descomentá-lo é ato manual e deliberado; (c) o **host vai impresso** em
toda execução, para ninguém concluir sobre a base errada.

⛔ **Não ganharam fusível de `--aplicar-em`** como o `canarias-de-voz.mts`, e a
razão é a assimetria: aquele SEMEIA, APAGA e GASTA; estes só leem. O fusível ali
impede um estrago; aqui impediria uma leitura — e o que a leitura precisa evitar
é conclusão sobre a base errada, que o host na tela resolve.

⚠️ **Se um dia algum deles passar a escrever, o fusível vira obrigatório.**

### 2. ~~A `P6` continua aberta~~ — CORRIGIDO no mesmo dia

⚠️ **Este item estava errado em DUAS pontas, e ele foi a QUINTA ocorrência do
mesmo engano meu — as outras quatro eu já tinha corrigido, esta passou.**

- A `P6` **não está aberta**: foi decidida pelo dono em 20/08/2026 e implementada
  no sprint 4.
- E o defeito que este item descrevia **foi consertado no mesmo dia** pela
  **D158**: o `400` passou a ser permanente até prova em contrário, com classe
  própria (`pedido_invalido`), nos dois adapters, com código no SSE e texto de
  produto.

☠️ **Fica registrado em vez de apagado**, porque o padrão importa: eu repeti a
mesma afirmação errada em cinco lugares, corrigi quatro numa passada e não
encontrei o quinto. Quem varrer por texto errado varre por TODOS os arquivos, não
pelos que lembra de ter escrito.

---

## O que este gate NÃO cobre

- ⛔ **Produção.** Nada foi conferido na base real: sem migration nova, não houve
  janela de corte, e o `db:check-grants` contra produção do sprint 7 continua
  valendo porque **nenhuma tabela mudou**.
- ⛔ **Pentest do endpoint pago.** O gate exercitou classes de erro e vazamento de
  corpo; não houve tentativa de injeção via argumento de ferramenta contra o
  provedor real.
- ⛔ **Rotação da chave.** A `ANTHROPIC_API_KEY` é a mesma do scribe (documentado
  no `ENVS-POR-APP.md`); revogar afeta os dois. Não foi exercitado.
- ⚠️ **Dependências**: nenhuma dependência nova entrou no sprint, então não houve
  varredura de CVE — o `@anthropic-ai/sdk` já estava no `packages/core`.
