# Prompt — Sprint 2 da `SPEC-ICP-CERTILLION`

> Gerado pelo Passo 7 da `criar-specs` em 24/08/2026, a partir do JSON.
> Cita arquivo e IDs; não cola o conteúdo da SPEC — quem executa lê a fonte
> canônica. **A fonte é `docs/specs/SPEC-ICP-CERTILLION.json`**; o `.md` ao
> lado é espelho de leitura e perde em caso de divergência.

---

Sprint 2 — **Sessão do certificado: escolha de duração, autorização e callback**
· projeto **Zyma — assinatura ICP-Brasil de verdade**

1. Rode a skill `contexto-projeto` (Passo 0 + briefing) antes de qualquer
   código. Modo: **full** · Tipo: **SaaS/produto próprio** (dado de saúde +
   pagamento) · Workflow: **W2 feature**. Full aqui porque o objeto é
   **credencial de assinatura**, sessão longa e callback com `state` — a
   categoria `auth` sozinha já reforçaria o piso.

2. Leia da SPEC o **sprint 2 completo** (features 2.1, 2.2 e 2.3), mais
   `api_spec.rotas_nossas`, `data_models`, `file_structure` e o
   `contexto_do_fornecedor`. As decisões que amarram: **D57** (a credencial é
   de desenvolvimento), **D58** (o certificado é do médico, e a franquia
   dele também), **D59** (falar de preservação de longo prazo sem jargão).
   ⚠️ E leia o **sprint 1**, porque ele deixou coisas no lugar de propósito —
   ver a seção "O que o sprint 1 deixou para você" abaixo.

3. Implemente como agente **`fullstack-developer`**. Este sprint atravessa
   migration, action, rota e duas telas — é o caso em que não vale fatiar.

4. Todo teste que prova um acceptance criterion carrega a tag dele no título
   do `it(`: `@spec:AC-2.<feature>.<n>`. O sprint tem **16 criteria
   taggeados** (5 na 2.1, 5 na 2.2, 6 na 2.3). ⚠️ **Em `describe(` a tag não é
   cobertura** — o `check-spec-tags` do `pnpm lint` reprova, e essa regra já
   foi violada quatro vezes numa sessão só neste repositório.
   ⚠️ **A tag NÃO tem namespace de SPEC (B424)**: `@spec:AC-2.1.1` daqui e da
   `SPEC-ASSISTENTE-IA` são a mesma string. Ao conferir cobertura, confira
   **por arquivo** — ver `meta.convencao_de_tag`.

5. Válvula de escape: estourou mais de 5 passos além do previsto, ou apareceu
   dependência que a SPEC não menciona → **PARE**, registre (`Q*` na SPEC — é
   `Q`, não `P`), só então siga.

6. Evidência antes de afirmar:

   | Alegação | Evidência exigida |
   |---|---|
   | "teste passa" | saída fresca do runner com "0 failures" |
   | "bug corrigido" | sintoma reproduzido ANTES + mesmo passo passando DEPOIS |
   | "pronto" | comando de verificação rodado AGORA, com exit code |

   ☠️ **E a lição que o sprint 1 pagou duas vezes**: *"eu li o código e está
   certo" NÃO é prova*. Dois criteria foram registrados como provados sem um
   caso sequer, e quem derrubou foram as ferramentas — o sensor de
   discriminação e o `spec_audit`, não a leitura.
   ☠️ **E a outra**: os números do relatório foram escritos **antes** do
   último commit de teste, nas duas rodadas do `evaluator`. **Meça por
   último, ou não escreva número.**

7. **Entregável**: o médico escolhe provedor e duração, autoriza na página do
   PSC, volta ao app com o certificado conectado — e **sabe de quem é o
   certificado e de quem é a franquia antes de precisar descobrir errando**.

8. 🔴 **NÃO IMPROVISE O FECHAMENTO — use `/fechar-sprint`.** É um comando do
   pacote, e ele existe justamente porque esta é a etapa que mais se perde no
   fim de uma sessão longa. Ele faz a ordem inteira, sem pular:

   1. levanta o que o sprint prometeu (da SPEC e do `git diff`, não da memória)
   2. roda os gates do array `gates`, cada um pelo seu dono
   3. roda o **`sincronizar-docs` inteiro** — incondicional, não depende do array
   4. `python .claude/verificar_projeto.py` (vermelho **bloqueia** o fechamento)
   5. registra cada gate em `gates_executados` com evidência
   6. só então o **`evaluator`**
   7. relatório final com as três seções fixas: **Entreguei · Decisões que tomei
      sozinho · Preciso que você faça**

   ☠️ **No sprint 1 eu não usei esse comando.** Rodei os gates um a um e fui
   direto ao `evaluator` — o sprint foi para `done`, mergeado e **empurrado**
   sem o `sincronizar-docs`. Quem percebeu foi o dono, perguntando *"rodou
   sincronizar docs?"*. Não repita: o comando não é burocracia, é a ordem.

   Os gates do array `gates` deste sprint, com relatório em
   `docs/gates/icp-certillion-2-<gate>.md`: `testar-sistema:features` ·
   `verificar-seguranca:full` · `conserta-design-ruim` · `acessibilidade`.

   ⚠️ **O `sincronizar-docs` NÃO está nesse array, e é assim que tem de ser** —
   ele é o **passo 3** do `/fechar-sprint`, fixo e universal, fora da lista por
   categoria. O relatório dele também vai para `docs/gates/`.

   `gates_razao` do JSON: *auth (credencial de assinatura, sessão longa,
   callback com state) reforça o full; sprint com frontend injeta as duas de
   UI.*

9. `boas-praticas-git-codigo` no PR (branch `feat/icp-s2-sessao-do-certificado`,
   base `dev`).

⛔ **Rode `pnpm build` no fechamento, junto de `lint`, `check-types` e `test`.**
São **quatro**, não três. Ele não estava na lista, e por isso um produto que
não buildava atravessou um gate completo (**B423**).

## A rede é UMA, e é o comando

Depois do sprint 1 chegou a existir uma trava paralela
(`scripts/check-gate-universal.mjs`, que reprovava sprint sem o gate declarado
no array). **Ela foi removida no mesmo dia, por decisão do dono**, e o registro
fica aqui para ninguém reinventá-la.

O problema dela não era o que fazia — era **onde agia**. O gate universal já é o
**passo 3 do `/fechar-sprint`**, rodado incondicionalmente, sem consultar array
nenhum. A trava consertava a camada do `evaluator` e, para isso, punha o gate
universal dentro do array `gates` — o que **diverge do modelo do pacote**, onde
ele é passo fixo, fora da lista por categoria.

☠️ **A lição real do sprint 1 não é "faltava uma trava". É que eu improvisei a
sequência de fechamento em vez de usar o comando que existe para ela.** Três
redes não somam garantia; uma ordem seguida, sim.

⚠️ **E não conte com uma rede que o pacote descreve e este projeto não tem**: o
passo 3.9 do `/fechar-sprint` afirma que *"a trava do `.claude/sessao.py` nega a
escrita de `progress: done` enquanto faltar registro"*. **Medido em 24/08: não
existe** — `grep gates_executados .claude/sessao.py` devolve zero.

---

## 🔴 O que o sprint 1 deixou para você — e um deles trava tudo

**Três guardas foram plantadas de propósito, e a 2.1 tem de removê-las.** Elas
existem porque sem a coluna `codeVerifier` o `/token` devolveria
`invalid_grant` **depois** de o médico já ter autenticado no celular —
queimando a autorização dele.

| onde | o que está lá | o que fazer |
|---|---|---|
| `apps/web/lib/actions/signature.ts:177` | `if (SIGNATURE_ADAPTER === "certillion") return {ok:false, …}` — recusa antes de mandar o médico ao PSC | **REMOVER** quando a coluna existir |
| `apps/web/app/api/assinatura/callback/route.ts:58` | `codeVerifier: ""` com o porquê no comentário | **trocar** pelo verifier lido da sessão via `state` |
| `apps/web/lib/actions/signature.ts` | `codeChallenge: generatePKCE().codeChallenge` — o par nasce e o verifier **se perde** | **guardar** o verifier junto do `state`, no mesmo `create` |

⚠️ **Se você esquecer a primeira, o `certillion` continua recusado e nada
funciona — e o sintoma vai parecer bug do fornecedor.**

## O que já está pronto e você NÃO deve reescrever

- **`signatureRedirectUri()`** (`apps/web/lib/signature.ts`) — fonte **única**
  do `redirect_uri` para as duas pontas. A regra do fornecedor é que
  `/authorize` e `/token` recebam a URL **idêntica**, byte a byte. Havia um
  achado de segurança aqui (o callback montava a URL a partir do `Host`, que é
  do cliente) e há **trava de grafia** impedindo a volta.
- **`pscLabel(code, fallback?)`** (`@repo/contracts`) — é FUNÇÃO, não mapa, e
  nunca devolve `undefined`. É ela que a 2.3 consome para nomear o provedor na
  mensagem de erro. Já trata chave de protótipo.
- **`lerCredencialDaSessao()`** — safeParse; devolve `null` em vez de lançar
  quando o formato não bate. Há trava impedindo `.parse(` direto voltar.
- **`SIGNATURE_SESSION_OPTIONS`** = `[3600, 14400, 43200]`, em `@repo/contracts`.
- **O harness** `pnpm --filter @repo/core certillion:smoke -- --ate-upload`
  exercita credencial, `/psc-info` e o multipart **sem gastar assinatura**.
  ✅ **Rode-o antes da 2.2**: é ele que diz se a lista real de PSCs bate com a
  nossa lista de emergência, e a 2.2 depende disso.

## ⛔ O que este sprint NÃO faz

Sem QR de verificação, sem rodapé no PDF, sem rota pública, sem idempotência,
sem teto por plano. O documento verificável é o sprint 3; a assinatura
orquestrada é o 4; o custo é o 5.

⚠️ E **não conserte o `assinarPdf`** de `apps/web/lib/signature.ts`. Ele
encadeia os três passos **sem idempotência** e está declarado como dívida da
feature **4.1/4.2** — há um caso de teste que **documenta** o defeito
(retentar cobra de novo) e que **tem de ficar vermelho** quando a 4.1 entrar.
Consertar aqui, sem a tabela `SignatureAttempt`, é meio conserto.

## 🔴 A copy da 2.3 é a ÚLTIMA coisa a escrever

A **D58** diz que a franquia do PSC é do médico. Isso está apoiado na
documentação técnica do fornecedor — mas **a proposta comercial abre as duas
portas**, e há uma pergunta **por escrito** pendente com o Rodrigo Sodré
(e-Sec) sobre quem paga.

☠️ **Se a resposta for "nós", a D58 é reescrita e a copy da 2.3 muda inteira.**
Escrever a copy antes da resposta é retrabalho garantido. Faça a 2.1 e a 2.2
primeiro; deixe a 2.3 para o fim do sprint, e se a resposta não tiver chegado,
**registre isso no relatório em vez de chutar**.

## Os passos humanos deste sprint

1. 📱 **Testar o fluxo em CELULAR REAL** — é o **gap G4**, e jsdom não escaneia
   QR. O caso que importa: o médico está no celular e o PSC pede para escanear
   um QR **na tela desse mesmo celular**. Se o app do PSC não abrir por deep
   link, a saída é **documentar a orientação ao médico** — não é bug para
   consertar no código.
2. 🔴 **Conectar um certificado real pela UI** e confirmar sessão `ATIVA` com a
   duração **CONCEDIDA** (não a pedida). ⚠️ **A Zyma não tem certificado e não
   tem como ter** (**D60**): quem executa é um médico com e-CPF em nuvem. Este
   passo e o do sprint 1 fecham **na mesma sessão** com o médico — planeje os
   dois juntos, está cobrado na seção **A6** do `CHECKLIST-LANCAMENTO.md`.

## A armadilha específica deste sprint

**`grantedSec` × `lifetimeSec` não são a mesma coisa, e confundi-los é uma
promessa falsa na cara do médico.**

O `lifetimeSec` é o que **pedimos**; o `grantedSec` é o que o PSC **concedeu**,
e quem manda é o segundo (regra **R6** do fornecedor). O OpenAPI é explícito:
*o SerproID entrega 15 minutos por padrão; o RemoteID admite até 24 horas*.

Se a tela mostrar a duração pedida, ela vai anunciar "conectado até as 20h"
enquanto a sessão morre às 9h15 — e o médico descobre no meio de uma lista de
documentos. O `AC-2.1.3` existe para travar exatamente isso, e o item 3 da
2.2 manda mostrar o **horário REAL de expiração**.

⚠️ O sprint 1 já removeu o teto fixo de 8 h que existia por cima do concedido.
Não o traga de volta.
