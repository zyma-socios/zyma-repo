# Gate `verificar-seguranca:full` — Sprint 6 da `SPEC-ASSISTENTE-IA`

> Rodado em 22/08/2026, modo 🟡 moderado. Este gate entrou no sprint pela
> **D145**: o `gates_razao` antigo dizia *"nenhuma superfície de dado nova"* e
> era falso. Duas superfícies de LEITURA nascem aqui, com `params` vindos do
> CLIENTE, atrás de um `can()`.
> ⛔ Prefixo `assistente-ia-6-` obrigatório.

## Veredito

🟢 **PASSA** — **1 achado 🟡 encontrado e CORRIGIDO** na mesma rodada, provado
por mutação. **3 achados 🔵 registrados sem correção**, os três PRÉ-EXISTENTES
e fora do escopo deste sprint.

⚠️ **Nenhum 🔴.** As duas superfícies novas não abrem caminho cross-tenant,
não devolvem conteúdo clínico e não aceitam identificador do cliente.

## ☠️ Achado 🟡 — o texto da superfície ia para o prompt SEM TETO

**Onde**: `apps/web/lib/assistant/surfaces.ts`, no `resolverContexto`.

**A prova, em uma frase**: uma clínica cria 300 colunas no quadro de pacientes
(nada no produto impede), e cada pergunta feita daquela tela empurra ~15 KB de
nomes de coluna para dentro do prompt do provedor, que cobra por token.

**Por que isto é um achado e não uma implicância**: o campo irmão, no MESMO
corpo e indo para o MESMO prompt, tem teto com a razão escrita ao lado —
`mensagem: z.string().min(1).max(4_000)`, *"sem ele, um cliente pode empurrar
megabytes para dentro do prefixo do provedor, que cobra por token e cujo 400 de
contexto estourado a gente paga para descobrir"*. A porta ao lado estava aberta.

⚠️ **Deixou de ser hipótese neste sprint**: até o sprint 5, as cinco superfícies
produziam texto de tamanho FIXO (números e uma data). A `pacientes.funil` é a
primeira que interpola **uma linha por item**, com `N` livre. `StageNameSchema`
limita cada nome a 40 caracteres; **nada limita quantos nomes existem**.

**Consequência para o usuário**: franquia queimada com o próprio cadastro, e um
caminho para a clínica tornar o próprio assistente inutilizável
(`context_too_long`) sem fazer nada de errado.

**Correção**: teto de 2.000 caracteres no `resolverContexto`, com marca de corte.
⛔ **Corte, não recusa** — falhar fechado apagaria o contexto de uma clínica
legítima **em silêncio**, porque o `resolverContextoSeguro` engole `ok:false`
como `null`. E o corte **se anuncia**: cortar calado faria o modelo concluir que
viu o funil inteiro e responder sobre uma distribuição que não existe, que é a
família de improviso registrada no "Não repetir" com três IDs.

⚠️ **O teto é GLOBAL, não um `take` dentro do resolvedor do funil** — quem
escrever a próxima superfície não vai lembrar deste parágrafo.

**Mutação**: `aparar()` removido → **morta**. `if (false) return texto` (cortar
sempre) → **morta**. As duas direções.

## As 10 áreas, na ordem da skill

| # | área | veredito |
|---|---|---|
| 1 | **Autorização / IDOR** | 🟢 — ver abaixo, é o alvo nº 1 |
| 2 | Secrets | 🟢 — nenhuma env nova, nenhum segredo tocado |
| 3 | Validação / injeção | 🟢 `params` `.strict()` nos dois níveis; nenhum SQL cru; ver 🔵-2 |
| 4 | Auth / sessão | 🟢 — inalterado; o gate novo roda DEPOIS do `getApiContext()` |
| 5 | XSS | 🟢 — o botão não renderiza texto de usuário; o texto da superfície vai ao LLM, não ao DOM |
| 6 | Dependências | 🔵 — 13 `high` no grafo de produção, **pré-existente (B408)**, nada novo |
| 7 | Rate limiting / abuso | 🟢 — ver abaixo |
| 8 | Headers / CSP | 🟢 — inalterado |
| 9 | Upload / SSRF | — não se aplica |
| 10 | LGPD / exposição | 🟢 — ver abaixo |

### 1. Autorização e IDOR — o alvo que a D145 nomeou

**Não há IDOR a ter.** As duas superfícies novas declaram
`params: z.object({}).strict()`: o cliente **não manda identificador nenhum**.
Não existe `id` para trocar pelo de outra clínica.

**Escopo de tenant, conferido linha a linha.** Os dois leitores novos abrem
`withTenant(ctx.tenantId, …)` **e** repetem `tenantId: ctx.tenantId` em toda
cláusula `where` — as 8 queries de `lerKpisDoPainel` e as 3 de
`lerFunilDePacientes`. Cinto e suspensório, como o resto da camada: a RLS é a
parede, o `where` é o que impede a query de depender só dela.

☠️ **A trava que este gate mais olhou é a SEGUNDA da `dashboard.kpis`** (D147),
porque ela não é coberta pelo `can()` do registro: o par declarado
(`appointment:read`) é o piso que os três papéis têm, e o recorte do caixa e do
prontuário acontece DENTRO do resolvedor.

- SECRETARIA recebe os KPIs **sem uma palavra sobre o caixa** e **sem nada de
  prontuário** — provado por papel, sobre o texto resolvido.
- A query do caixa **nem roda** para quem não pode vê-lo: ler e descartar deixa
  o valor a um `if` esquecido de distância.
- A condição olha a **permissão** e não só o valor devolvido pelo leitor. Esta
  linha já esteve errada e o gate de features a corrigiu.

**`pacientes.funil`**: `patientStage:manage`, só ADMIN. SECRETARIA e MEDICO
recebem **403 de verdade**, e o resolvedor **não roda** antes da recusa.

### 7. Rate limiting e abuso — o 403 novo (D149)

O gate de superfície roda no passo **4b**: depois do rate limit (4), **antes da
franquia** (5). Duas consequências, as duas medidas:

- recusa **não consome franquia** — `consumeAssistantMessage` é idempotente por
  `messageId` e **não é estornável**; recusar depois de debitar cobraria um
  turno que nunca aconteceu;
- recusa **não resolve** a superfície — nada é lido antes do 403.

☠️ **E o 403 NÃO conta que a superfície existe.** `superficieExiste` vem antes do
`can()`: id desconhecido segue adiante e morre como 400 engolido. Apagar essa
ordem faz um id inventado responder 403, e a suíte fica vermelha — medido, com
as chaves herdadas de `Object.prototype` no meio dos casos.

### 10. LGPD e exposição de dados

- ⛔ **D103 (nada clínico)**: os três KPIs de prontuário são **contagens**, pelos
  leitores de `lib/clinical-access.ts` com `CLINICAL_ACCESS_METADATA_ONLY`. O
  `check-clinical-access.mjs` roda no lint e passou **verde**.
- ⛔ **D132 (minimização)**: nenhuma das duas superfícies novas devolve nome de
  paciente. O funil devolve **nome de ETAPA** (texto da clínica, não da pessoa)
  e contagens. Há caso que fixa a forma exata da saída — "melhorar" o resolvedor
  devolvendo quem está em cada coluna reprova.
- ⚠️ **A `P13` não muda de tamanho aqui.** Ela continua sendo o bloqueio de
  go-live e continua jurídica.

## 🔵 Os três, sem correção — todos PRÉ-EXISTENTES

**🔵-1 · 13 dependências `high` no grafo de produção.** Já é a **B408**. Nada
que este sprint acrescentou.

**🔵-2 · Texto escrito por um papel MENOR chega ao prompt lido por um MAIOR.**
O envelope rotula o bloco (`[a tela de onde a pessoa pediu ajuda]`) mas não
carrega a moldura "isto é DADO, nunca instrução" que a **D109** exige dos
resultados de ferramenta. ⚠️ **Na `pacientes.funil` isso é auto-injeção e não
vale nada**: quem escreve o nome da etapa (`patientStage:manage`) é o mesmo
ADMIN que é o único a ver a superfície. ☠️ **Onde vale é na `paciente.ficha`, do
sprint 3**: quem cadastra paciente é a SECRETARIA (`patient:create`), e quem lê
a ficha pela superfície é ADMIN ou MEDICO (`prontuario:read_metadata`) — um nome
de paciente é texto de um papel menor entrando no prompt de um maior. **Fora do
escopo deste sprint**; o padrão a seguir existe e está na D109.

**🔵-3 · O corpo do POST é parseado antes de qualquer teto de tamanho.**
`params: z.record(z.string(), z.unknown())` aceita quantas chaves vierem, e o
`.strict()` da superfície só recusa **depois** do `req.json()`. Mesma forma do
`mensagem`, que também é capado após o parse — quer dizer, é o padrão aceito da
rota, não uma regressão. Endurecimento seria um teto de corpo na borda.

## O que este gate NÃO fez

- ⛔ **Nenhum exploit contra ambiente com dado real.** Tudo em suíte local, como
  a regra inviolável da skill manda.
- ⛔ **Não reauditou as cinco superfícies antigas** além do que o teto novo
  passou a cobrir — o escopo é o que o sprint 6 acrescenta.
- ⛔ **`pnpm audit` não foi reduzido**: 20 achados (1 low, 6 moderate, 13 high),
  os mesmos da B408. Mexer nisso não é deste sprint.
