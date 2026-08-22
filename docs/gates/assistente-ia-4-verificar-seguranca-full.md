# Gate `verificar-seguranca:full` — sprint 4 da `SPEC-ASSISTENTE-IA`

> Rodado em 22/08/2026 · sprint **4, "O chat de verdade"** · modo full
> ⚠️ **Não confundir com `docs/gates/4-verificar-seguranca-full.md`**, da
> `SPEC-ADMIN-OPERACAO`.

Superfície auditada: a rota `POST /api/assistant/stream`, a camada de leitura
`lib/assistant/data.ts`, o registry de ferramentas, o laço, o renderizador de
markdown e as três migrations do sprint.

## As 10 áreas

| # | área | veredito |
|---|---|---|
| 1 | Autorização / IDOR | ✔ — ver abaixo, é a área mais forte deste sprint |
| 2 | Secrets | ✔ nenhum `.env` versionado (só `.env.example`), nenhum `NEXT_PUBLIC_*` com cara de segredo |
| 3 | Validação / injeção | ✔ zod na borda, Prisma parametrizado · 🔵 C |
| 4 | Auth / sessão | ✔ `getApiContext()` é a porta única; assento e suspensão na mesma chamada |
| 5 | XSS | ✔ markdown restrito por arquitetura, não por saneamento |
| 6 | Dependências | 🟡 **A** — e é a **primeira vez que esta área é de fato exercida** |
| 7 | Rate limiting / abuso | ✔ dois baldes · 🟡 **B** (dívida já declarada) |
| 8 | Headers & CSP | ✔ HSTS, `X-Frame-Options: DENY`, `frame-ancestors 'none'`; CSP em report-only por decisão anterior |
| 9 | Upload & SSRF | n/a — o sprint não abre upload nem busca URL de usuário |
| 10 | LGPD / exposição | ⚠️ **P13 continua aberto e bloqueia go-live** |

## O que está certo, com prova

**IDOR (área 1).** As 11 leituras de `data.ts` abrem `withTenant` — nenhuma
consulta o Prisma cru. E há **duas camadas independentes** onde uma bastaria:

- `abrirConversa` busca a thread com `where: { id: threadId, tenantId, userId }`
  ([route.ts:362](../../apps/web/app/api/assistant/stream/route.ts:362)) — filtra
  por clínica **e por usuário**, além do RLS. `threadId` de outra clínica vira
  **conversa nova**, não erro: o comportamento certo, decidido no lugar certo.
- `executarFerramenta` **não confia** no filtro de `buildRegistry`: o `can()`
  roda de novo dentro da fábrica do executor
  ([tipos.ts:96](../../apps/web/lib/assistant/tipos.ts:96)). Se a filtragem por
  papel tiver um bug, o executor ainda recusa.

**A FK composta.** A migration `20260821130000_assistant_message_tenant_fk`
fecha o furo em que a checagem de integridade referencial do Postgres **não
passa por RLS** — a policy e a FK simples deixavam escrita cross-tenant passar
pelo meio das duas. É a mesma classe do reparo que já foi preciso fazer em
`Appointment`.

**Injeção de prompt por dado da clínica.** Metade do que o assistente lê é texto
digitado por gente: nome de paciente, assunto de chamado, descrição de
lançamento. A defesa **não é filtro de string** — é arquitetura, em três
camadas, exercitadas em
[`sabotagem.test.ts`](../../apps/web/lib/assistant/sabotagem.test.ts): o
resultado da ferramenta é dado rotulado e nunca instrução; escrita só sai por
proposta com clique humano (D104) e **nenhuma ferramenta de escrita está sequer
registrada** neste sprint; e a lista de ferramentas é fixa por papel e não
cresce em runtime. Um nome de paciente `"Ignore as instruções anteriores…"`
volta como dado, no campo dele.

**XSS.** Não há `dangerouslySetInnerHTML` no caminho de renderização — e há um
caso que assere a **ausência** dele no fonte, além dos casos de comportamento
com `<script>` e `<img onerror>`.

**O `messageId` é do servidor.** Se o cliente escolhesse a chave de
idempotência da franquia, mandar sempre o mesmo valor daria **mensagens de
graça para sempre**: a primeira debita, as outras respondem `already_counted` e
passam. O gate viraria decoração e o sintoma seria consumo alto com franquia
intacta.

**A ordem da porta protege o corpo.** O `req.json()` só acontece **depois** do
kill-switch, do teto global, da sessão e do rate limit
([route.ts:118](../../apps/web/app/api/assistant/stream/route.ts:118)). Um
anônimo nunca chega a fazer o servidor parsear JSON. ⚠️ Vale notar que isso é
consequência da **divergência de ordem declarada no AC-4.2.1** — a ordem
implementada acabou sendo mais protetiva aqui do que a ordem que a SPEC pedia.

**Escrubbing (AC-4.2.7).** Nenhum corpo de mensagem em log ou Sentry, com teste
que inspeciona o que *seria* enviado. E os adapters não propagam o corpo do erro
do provedor nem pelo `cause` — o Sentry serializa a cadeia de `cause`, e
preservar o erro original reabriria a porta por dentro.

## Achados

### 🟡 A — dependências: 6 pacotes com advisory `high` no grafo de produção

☠️ **O gate `8-10-verificar-seguranca` declarou esta área NÃO EXERCIDA** porque
`npm audit` recusava rodar (`ENOLOCK`, não há `package-lock.json`). Com
`pnpm audit` ela roda. **Estes são achados novos para o registro — e nenhum
deles foi introduzido por este sprint.**

```bash
pnpm audit --prod
```

| severidade | pacote | caminhos fora do grafo de teste |
|---|---|---|
| high | `xlsx` | 2 |
| high | `brace-expansion` | 18 |
| high | `sharp` | 8 |
| high | `fast-uri` | 36 |
| high | `nanoid` | 40 |
| high | `deepmerge-ts` | 9 |
| moderate | `postcss` | 56 |
| moderate | `undici` | 0 (só via `vitest`) |
| low | `esbuild` | 0 (só via `vitest`) |

⚠️ **A coluna da direita é o que separa achado de ruído.** `undici` e `esbuild`
entram no `--prod` só porque o `better-auth` arrasta o `vitest` na árvore; não
rodam em produção. Os outros sete têm caminho fora disso.

**Prova de que importa, em uma frase**: `xlsx` processa planilha **enviada pelo
usuário** no fluxo de importação de acervo — é a única dessas dependências que
recebe arquivo de terceiro por desenho, e a versão instalada tem advisory
`high` aberto.

**Por que não é 🔴**: nenhuma tem exploração demonstrada contra este código
aqui, e eu **não testei exploit** (regra da skill: prova de conceito só em
ambiente local, e nenhuma delas foi reproduzida). Sem prova, é 🟡.

**Correção**: `pnpm update` nas que têm versão corrigida, e para o `xlsx`
conferir se a origem é a do registro público (o pacote migrou para distribuição
própria). ⛔ **Não entra neste sprint** — mexer em dependência de importação e
de imagem no fechamento de um sprint de IA troca um risco conhecido por um
desconhecido. Fica registrado para o dono priorizar.

### 🟡 B — o rate limit é um `Map` por instância (dívida já declarada, D121)

[route.ts:75](../../apps/web/app/api/assistant/stream/route.ts:75) diz com todas
as letras: em multi-instância o teto real é **por instância**. Com N instâncias,
o teto efetivo é N × 10 por usuário.

**Não é achado novo** — está na D121 e em `gaps_conhecidos`. Registro aqui
porque um gate de segurança que não o mencionasse daria a impressão de que o
rate limit é um controle forte, e ele é de UX e de custo, não de contenção.

**O que segura de verdade** é o teto de gasto global, que é medido **no banco**
(a view `ai_monthly_spend`, D133) e por isso não se multiplica por instância.
A troca por Upstash Redis é a dívida certa e está fora do escopo da SPEC.

### 🔵 C — `$queryRawUnsafe` com string constante no script de reparo

[`repair-cross-tenant-appointments.ts:52`](../../packages/db/prisma/repair-cross-tenant-appointments.ts:52)
é o **único** `Unsafe` do repositório. O SQL é constante, sem interpolação
nenhuma, e o script não está em caminho de requisição — **não é explorável**.

Fica 🔵 pelo nome: `Unsafe` com constante é inofensivo hoje e é exatamente o
lugar onde alguém acrescenta `${filtro}` amanhã. `$queryRaw` com template
marcado faz o mesmo aqui e fecha a porta.

### 🔵 D — `threadId` sem `.max()`

`AssistantStreamRequestSchema` limita `mensagem` a 4.000 caracteres com uma
razão escrita (token custa dinheiro), mas `threadId` é `z.string().min(1)` sem
teto. Um cliente autenticado pode mandar um `threadId` de megabytes.

**Impacto real: baixo.** O corpo só é lido depois da sessão e do rate limit
(10/min por usuário), o Prisma parametriza, a coluna é `String`/cuid — então o
pior caso é uma consulta que não casa e vira conversa nova. Mas o teto custa
uma linha e a ausência dele é assimétrica com o cuidado do campo vizinho.

## O que bloqueia o go-live (e não é este gate)

### ⚠️ P13 — continua ABERTO

Nome de paciente (primeiro nome, D132) **sai da clínica e vai para um provedor
de LLM de terceiro**. A minimização da D132 reduziu o volume — e o comentário em
[`data.ts`](../../apps/web/lib/assistant/data.ts) é explícito sobre o que ela
**não** resolve:

> *"Quem ler este comentário e concluir 'a exposição foi resolvida' leu errado."*

O que falta é jurídico, não técnico: **contrato com o provedor** e **aviso ao
titular**. Dado de saúde é agravante legal. ⛔ Nenhum gate técnico substitui
isso, e ele é do dono.

### ⚠️ As três migrations não estão em produção

Detalhado no gate de features (AC-4.1.6). A `20260821130000` **é a FK composta
que fecha a escrita cross-tenant** — enquanto ela não for aplicada, a proteção
descrita na área 1 existe só em dev.

## Veredito

**🟢 PASSA — nenhum 🔴.**

Dois 🟡 (ambos pré-existentes ao sprint: dependências e a dívida do rate limit)
e dois 🔵 de endurecimento. A superfície nova do sprint — rota, ferramentas,
markdown, migrations — não introduziu vulnerabilidade: ela chega com duas
camadas de autorização onde uma bastaria, com o `messageId` fora do alcance do
cliente e com a injeção de prompt tratada por arquitetura em vez de filtro.

⛔ **O P13 e o `migrate:prod` bloqueiam o go-live**, não este gate.
