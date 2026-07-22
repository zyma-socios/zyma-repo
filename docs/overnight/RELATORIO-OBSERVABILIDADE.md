# Relatório — Épico 24: observabilidade

Branch `feat/observabilidade`, base `dev` em `fc9fa6a`.

O ponto de partida era: se o webhook do Stripe falhar em produção, você
descobre pelo cliente reclamando. Agora falha deixa rastro em dois lugares —
log estruturado e evento no Sentry — sem que nenhum deles possa carregar PHI.

---

## Bloco 0 — a regra que não pode ser violada

A postura é **nega por padrão**, e essa foi a decisão de projeto do épico.

O contexto estruturado passa por uma **allowlist** (`SAFE_CONTEXT_KEYS`): só
identificador opaco e metadado operacional saem com valor. Qualquer chave
desconhecida vira `[removido]` — mas a chave permanece, porque saber que
existia `queixaPrincipal` no contexto ajuda a depurar e não expõe ninguém.

Um logger que passa adiante tudo que não reconhece está errado do lado
perigoso. Um campo novo chamado `queixa` seria registrado inteiro até alguém
notar, e "até alguém notar" pode ser meses de transcrição acumulada num painel
de terceiro. O preço da allowlist é conhecido: às vezes falta um campo e é
preciso adicioná-lo à lista. Esse é o erro barato.

**Segunda camada, para texto livre.** Mensagem e stack não têm chave para
filtrar, e é justamente onde o dado vaza sem ninguém planejar: o Prisma põe a
URL de conexão inteira num `ECONNREFUSED`, o Stripe põe a chave usada na
mensagem de erro. Aí a defesa é por padrão — CPF, e-mail, telefone, chave de
API, JWT, Bearer, URL com credencial.

> **Uma honestidade sobre dígitos.** `11988887777` é um celular e
> `12345678901` é um CPF: onze dígitos, indistinguíveis. Em vez de chutar,
> mascaro os dois com o rótulo `[digitos-pessoais]`, que diz a verdade sobre a
> ambiguidade. O que importa é que nenhum dos dois sai.

O scrubbing roda **no processo**, antes de sair — não na configuração do
painel do provedor. A config do provedor é dele, pode mudar, e um dia alguém
aponta o DSN para outro lugar.

---

## Bloco 1 — Sentry nos dois apps

`@sentry/nextjs` em `apps/web` e `apps/site`, com a política compartilhada em
`@repo/core/observability` — **subpath próprio**, porque o índice raiz do core
arrasta Stripe, AWS SDK e Deepgram, e uma landing page não tem por que carregar
isso.

- `environment` separa dev/preview/produção. Sem isso, todo deploy de teste
  enche o painel de produção — e alerta ruidoso é alerta desligado.
- `release` é o commit, então a primeira pergunta diante de um erro novo
  ("isso é regressão?") tem resposta.
- `tracesSampleRate` 0,05 na base; `tracesSampler` sobe worker e webhook para
  100% e scribe/deepgram para 50%.
- **Sem DSN, os apps sobem e nada é enviado** — mesmo espírito dos outros
  adapters.

**Session Replay NÃO foi ligado, e é decisão.** Ele grava a tela, e a tela
deste app tem prontuário. Mesmo com máscara, é a ferramenta com maior chance de
vazar PHI do catálogo inteiro do Sentry.

**O postinstall do `@sentry/cli` fica desligado** (`allowBuilds: false` no
`pnpm-workspace.yaml`): ele baixa um binário da rede e só serve para subir
source map, o que exige `SENTRY_AUTH_TOKEN`. Não se roda script que busca
binário sem precisar.

---

## Bloco 2 — logger estruturado

JSON de uma linha em produção, legível em dev, com `tenantId`/`requestId`
sempre que existirem (via `child()`, para não depender de alguém lembrar em
cada chamada). O scrubbing é aplicado **dentro** dele, não só em quem chama —
confiar em quem chama é como o vazamento acontece, não por má-fé, por pressa.

---

## Bloco 3 — o que passou a deixar rastro

| Ponto | O que mudou |
|---|---|
| Webhook do Stripe | Os quatro `console.error` viraram evento. O pior deles: "falha ao persistir" significa Stripe mudou e banco não acompanhou — o gate de acesso passa a decidir pelo dado errado. |
| `syncSeatQuantity` | O `AuditLog` do Épico 21b continua sendo o rastro **dentro** do produto; agora há o rastro **fora**. Cobrança a menos não gera reclamação de cliente, então ninguém procura. |
| Entitlement | Fechamento por **falha** (não por regra) vira evento: uma clínica que PAGA sendo tratada como capacidade zero precisa gritar. Valor corrompido vira `warn`. |
| `plan-change` | `deactivateUserIds` ilegível vira `warn` estruturado. |

---

## Bloco 4 — saúde e alertas

**Health check em `/api/health`** — verifica só o banco. Stripe, Deepgram e S3
são degradação, não morte; um health check que falha por causa de API de
terceiro treina todo mundo a ignorar o alerta.

> **Bug encontrado rodando, não lendo.** O `matcher` do `proxy.ts` capturava
> `/api/health` e o guard de sessão respondia **307 para /login**. Um monitor
> lê 307 como "no ar" — o pior resultado possível para um health check. Só
> apareceu porque subi o servidor e chamei a rota. Corrigido no matcher.

**Alertas** ficam para você configurar no painel do Sentry (o SDK não os cria).
O que vale alerta, na ordem: qualquer evento com escopo `entitlements`
(cliente pagante bloqueado), `webhook:stripe` (assinatura fora de sincronia),
`billing` (cobrança a menos), e taxa de erro do `scribe` acima do normal.
Sugestão de destino: e-mail para você; quando houver equipe, canal separado
para `entitlements` e `webhook`, que são os que exigem ação no mesmo dia.

---

## `/security-review` — três achados altos, os três corrigidos

Rodei sobre os arquivos do épico. O maior risco era o previsto no prompt, e a
revisão achou três caminhos onde ele ainda existia. **Nenhum deles era
hipótese.**

**1. `contexts` e `tags` não eram varridos.** O `beforeSend` tocava seis campos
e `contexts` não era um deles — mas é exatamente onde o `captureIssue` escreve
os campos de diagnóstico. O mesmo objeto era varrido no caminho do logger e
**cru** no caminho do Sentry, na mesma chamada. Nenhum dado vazava ainda
porque os quatro call sites de hoje só passam identificador opaco; o furo era a
garantia não existir. Corrigido nos dois lados: `beforeSend` agora varre
`contexts` (menos `trace`, que é estrutura opaca do SDK) e `tags`, e o
`captureIssue` já manda varrido.

**2. `beforeSend` não roda em transaction — e isso vazava HOJE.** O SDK aplica
`beforeSend` só em evento de **erro**; transaction vai por
`beforeSendTransaction` e span por `beforeSendSpan`, e nenhum dos dois estava
configurado. Todo evento de tracing saía sem varredura nenhuma.

E tracing é onde a URL completa viaja. A busca de pacientes do app navega para
`/pacientes?q=<termo digitado>` — e o termo digitado é **nome de paciente**.
Com o worker e o webhook em 100% e o resto em 5%, era só questão de volume.
Corrigido com `beforeSendTransaction` e `beforeSendSpan`.

**3. `query_string`, `cookies` e `referer` sobreviviam.** `query_string` é
campo **irmão** de `url`: limpar um deixava o outro passando. `referer` é a URL
da página anterior, que também pode ser `/pacientes?q=Maria`.

> **A correção mudou a política, e vale explicar.** Antes eu *varria* a query
> string por padrão. Não serve: **não existe regex para nome de paciente**.
> Nenhum padrão reconhece "Maria Silva Santos". Então a query sai inteira e só
> a rota fica — que é o que se precisa para depurar de qualquer forma.

Cada um dos três ganhou teste de regressão em
`sentry-options.test.ts`, na seção "os buracos que a revisão encontrou".

**Um achado baixo, aceito conscientemente:** o `/api/health` público devolve o
commit no ar. É o que responde "o deploy realmente trocou?", o repositório é
privado, e o SHA sozinho não abre nada. Se preferir esconder, é uma linha.

---

## Verificação

- **156 testes em `@repo/core`** (25 novos), incluindo o teste do DoD: um erro
  carregando PHI sai com o campo mascarado.
- **Prova no caminho real, não só na função.** Subi o servidor, criei uma rota
  dev-only que registra PHI e segredo, e li o **stdout de verdade**:

  ```
  ERROR [billing] conferência de scrubbing para [email] tenantId=org_demo
  paciente=[removido] transcricao=[removido] telefone=[removido]
  err={"message":"Invalid API Key [chave] ao cobrar cpf [cpf]", ...}
  ```

  Teste unitário prova a função; isto prova o caminho — logger real, `console`
  real, dentro do Next. O andaime foi removido depois.
- Health check chamado de verdade: `{"status":"ok","banco":"ok",...}` HTTP 200.
- `lint`, `check-types`, `test`, `build` verdes pelo turbo.

---

## O que NÃO foi feito

**Nenhum evento foi enviado ao Sentry de verdade** — não há DSN configurado, e
criar projeto na sua conta é decisão sua. O que está provado é o scrubbing e a
inicialização condicional; o envio ponta a ponta é o primeiro teste a fazer
quando você criar o projeto.

**Os alertas não foram criados** — o SDK não os cria, é configuração de painel.
Deixei acima a lista do que vale alertar, na ordem.

**A migração do `console` foi parcial**, como o prompt permitia: os pontos do
Bloco 3 e mais nada. Sobram ~30 `console.*` em caminhos não críticos.

**O scribe não foi instrumentado com métrica por etapa** (latência e taxa de
erro por ASR/LLM). O prompt pedia, e é o que ficou de fora — o worker tem
`captureIssue` disponível, mas medir cada etapa exige mexer no
`ProntuarioService`, e preferi não abrir isso no mesmo épico. Fica anotado.

**Não há source map em produção** até você preencher `SENTRY_AUTH_TOKEN` —
até lá o stack trace vem minificado.

**Nada foi enviado ao `origin`.**
