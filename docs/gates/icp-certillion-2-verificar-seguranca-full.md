# Gate `verificar-seguranca:full` — sprint 2 da `SPEC-ICP-CERTILLION`

- **Data**: 25/08/2026
- **Branch / commit**: `feat/icp-s2-sessao-do-certificado` @ **`32d05f7`** — o veredito
  vale contra ESTE commit, não "contra a árvore".
- **Modo**: full (as 10 áreas), categoria `auth`, classe **A+B**.
- **Auditor**: `security-auditor`, independente do coder.
- **`git status` no INÍCIO**: limpo (`(clean)`, conforme instantâneo da sessão).
- **`git status` no FIM**: **a árvore deixou de ser o commit auditado durante a
  auditoria**, por obra de OUTRA sessão de gate. Além do meu relatório:
  - não rastreados: `apps/web/test/icp-s2-bancada.gate.test.tsx` (14:07:31) e
    `docs/gates/icp-s2-bancada.json` (14:07:41);
  - **modificados** (14:17:56–14:18:25, já depois de eu ter medido tudo):
    `aviso-modo-teste.tsx`, `documents-list.tsx`, `signature-panel.tsx`,
    `review-client.tsx`.

  Conferi o conteúdo dessas quatro modificações: são **só** `className` e
  comentário (`whitespace-nowrap`, `flex-wrap`, `min-w-0`, `size="md"`) — o gate
  `conserta-design-ruim` aplicando medidas de 375px. **Nenhuma linha de lógica
  mudou**, e reconferi um a um os pontos que meus achados citam
  (`pscLabel(p)`, `toast.error(res.error)`, `modoTeste &&`,
  `signatureAdapter === "mock"`): todos intactos, só deslocados de linha. Os
  achados abaixo continuam válidos; onde cito `signature-panel.tsx`, as linhas
  são as **pós-mudança**. Ver "Observação de processo" no fim.

---

## Veredito

> **REPROVADO para fechamento** — não por vulnerabilidade explorável, e sim por
> um gate vermelho reproduzível.

- **Zero 🔴.** Não encontrei caminho explorável agora: sem IDOR, sem XSS, sem
  segredo vazado, sem quebra de anti-CSRF, sem redirect aberto. Os quatro pontos
  que o coder pediu para eu atacar (`codeVerifier` em claro, XSS refletido por
  `?motivo=`, replay do `state`, log do `/psc-info`) **resistiram ao ataque** — a
  leitura dele estava certa nos quatro, e os três primeiros foram provados por
  execução, não por leitura.
- **1 bloqueador (A1)**: `pnpm --filter web test` sai **1** neste commit. O teste
  que prova a amarração do par PKCE — o critério `AC-2.1.2`, que é a trava da
  mutação **M9** — estoura o timeout padrão em **3 execuções de 3**. Pela regra 2
  do `AGENTS.md`, gate vermelho bloqueia o `done`. Não é vulnerabilidade; é a
  defesa deste sprint sem guarda executável.
- **5 🟡** (A2–A6), nenhuma explorável isolada, todas na superfície nova.
- **4 🔵** (A7–A10) de endurecimento.

**Resumo executivo para o dono (5 linhas, em linguagem de negócio):**

1. Ninguém consegue assinar no lugar de outro médico, nem ver o certificado de
   outra clínica. A parte que protege a identidade de quem assina está correta.
2. O teste que garante isso **não roda até o fim** no comando padrão do projeto —
   a proteção existe, o alarme dela não toca. Isso precisa ser consertado antes de
   fechar o sprint, e é conserto de minutos.
3. Se a Certillion ficar **lenta** (não fora do ar — lenta), a tela de revisão da
   consulta trava junto. Hoje não há prazo máximo de espera para o fornecedor.
4. Uma mensagem de erro inesperada mostra ao médico texto interno nosso (nome de
   configuração e endereço do banco). Não dá acesso a nada, mas não deve aparecer.
5. Guardamos o token e o CPF do médico na tabela de sessão **para sempre** — nada
   apaga. É risco de LGPD por retenção, e a decisão de por quanto tempo guardar é
   sua, não minha.

---

## As 10 áreas, uma a uma

### 1. Autorização / IDOR — ✅ sem achado

O que exercitei, na superfície nova:

| Ponto | Guarda | Verificado |
|---|---|---|
| `GET /api/assinatura/callback` | `getSession()` + `activeOrganizationId`; sem os dois → `/login` | `route.ts:16-20` |
| Busca do `state` | dentro de `withTenant(tenantId, …)` → RLS `tenant_isolation` | `route.ts:35-37` |
| Dono do `state` | `session.userId !== auth.user.id` → `usuario_diferente` | `route.ts:39` |
| `getSignatureState` | `where: { userId: ctx.userId, status: "ATIVA" }` sob `withTenant` | `signature.ts:156-164` |
| `signDocument` | `doc.createdBy !== ctx.userId` (invariante clínica 2) | `signature.ts:307` |
| `signProntuario` | `entry.approvedBy !== ctx.userId` (invariante clínica 2) | `signature.ts:434` |

O callback **não** está nas exclusões do `matcher` de `apps/web/proxy.ts`, logo
passa pelo guard grosso de cookie **e** revalida a sessão dentro da rota. Correto:
guard coarse + checagem fina, o padrão da base.

Colunas novas não abrem leitura nova de conteúdo clínico. `ProntuarioEntry.signatureAdapter`
é metadado de assinatura e **não** foi acrescentado à projeção
`CLINICAL_ACCESS_METADATA_ONLY` — a invariante 3 fica intacta.

**Ataque que tentei e falhou** (o account-linking clássico de OAuth): fazer o
certificado do atacante ficar amarrado à conta do médico. Exige adivinhar o
`state` da vítima (`randomBytes(24)` = 192 bits) **e** estar logado como ela.
Fechado nas duas pontas.

### 2. Secrets — ✅ sem achado

- Nenhum literal com cara de segredo no diff do sprint (varredura por
  `client_secret|api_key|secret|token` seguido de literal ≥16 chars: zero linhas).
- Nenhum `NEXT_PUBLIC_` novo no diff.
- Só `.env.example` rastreado no git.
- `CLIENT_ID`/`CLIENT_SECRET` viajam no **corpo** do `POST /oauth/token`
  (`certillion-signature.ts:270-282`), nunca na query string — então um erro que
  carregue a URL da requisição **não** os carrega junto. Isso satisfaz a R11 e
  fecha a porta que eu fui procurar.
- ⛔ **O `codeVerifier` não é tratado como segredo vazado** — ver A6 para o que
  de fato não se sustenta na justificativa.

### 3. Validação de input / injeção — 🟡 A3

Prisma parametrizado em todos os pontos novos; nenhum `$queryRawUnsafe` no diff.
A borda do usuário tem Zod (`StartSignatureAuthSchema`, `PscProviderSchema`).

**O que falta é a OUTRA borda**: a resposta do terceiro. `listarPscs()` faz
`bruto.filter(x => typeof x === "string")` (`certillion-signature.ts:230`) e
entrega — sem `PscProviderSchema`, sem teto de tamanho de lista. Ver A3.

### 4. Auth / sessão — 🟡 A1, A5, A6 · 🔵 A7

O desenho está certo: `state` de uso único ligado ao usuário, PKCE S256, falha
antes da chamada paga (`verifier_ausente`), `expiresAt` vindo do `expires_in`
concedido (R6), verifier e state anulados no **mesmo** `update`.

**O caso `autorizacao_falhou` (o que o coder pediu para eu atacar):** ele deixa
`state` e `codeVerifier` de pé, de propósito, para permitir retentativa.
Analisei e **não abre replay**:

- O `code` do OAuth é de uso único no PSC — a segunda troca falha lá.
- O caminho normal de retentativa é o médico clicar "Conectar" de novo, e
  `startSignatureAuth` faz `deleteMany({ status: "PENDENTE" })` antes de criar
  (`signature.ts:240-242`), então o par velho morre ali.
- A janela é de 15 min (`expiresAt`), e o dono do `state` continua sendo checado.

O que ele **abre** é retenção (A6) e ausência de teto de tentativas (A5).

### 5. XSS — ✅ sem achado, provado por execução

O coder pediu confirmação de que o valor cru de `?motivo=` nunca chega ao DOM.
**Confirmado, e por execução, não por leitura.** `?motivo=` tem exatamente um
consumidor em toda a base (`app/(app)/encontros/page.tsx:100`), e ele passa por
`signatureCallbackErrorMessage`, que devolve constante conhecida ou `null`.

PoC rodado contra `packages/contracts`:

```
"\"><script>alert(1)</script>"            => null
"javascript:alert(1)"                     => null
"__proto__" / "constructor" / "toString"  => null
"state_ausente<img src=x onerror=alert(1)>" => null
""  /  null  /  undefined                 => null
{ toString: () => "state_ausente" }       => null   ← objeto não engana o typeof
["state_ausente"]                         => null   ← array idem
```

Os dois últimos importam: coagem para uma string **válida**, e mesmo assim a
guarda `typeof motivo === "string"` os recusa antes do índice. Não há alcance de
cadeia de protótipo porque o `.includes()` vem antes do `[…]`.

`pscLabel` também foi atacado com as chaves de protótipo — `Object.hasOwn`
segura as cinco (`__proto__`, `constructor`, `toString`, `valueOf`,
`hasOwnProperty` → todas caem em `"seu provedor de certificado"`). O fechamento
que o sprint 1 fez preventivamente **era necessário**, e agora que a lista vem
do `/psc-info` ele passou a ser alcançável — chegou a tempo.

Nenhum `dangerouslySetInnerHTML` / `innerHTML` / `javascript:` nos arquivos do
sprint.

### 6. Dependências — 🔵 A10

`pnpm audit --prod`: **13 high · 6 moderate · 1 low**.
`git diff --stat dev...HEAD -- pnpm-lock.yaml package.json` → **vazio**: este
sprint não mexeu em dependência nenhuma, então os 13 são **pré-existentes**, não
regressão daqui.

⚠️ Quase escrevi que o `undici` (cross-user information disclosure) estava no
caminho do `fetch` para o PSC. **Está errado, e conferi**: os 9 caminhos são
`better-auth > vitest > jsdom > undici` — é o undici empacotado pelo jsdom de
teste. O `fetch` de produção é o do Node, que não vem desse pacote. Fica
registrado porque a conclusão apressada teria sido um 🟡 falso.

### 7. Rate limiting & abuso — 🟡 A5

### 8. Headers & CSP — 🔵 A10

`next.config.ts` já traz `Strict-Transport-Security` (2 anos, preload),
`X-Frame-Options: DENY` e `frame-ancestors 'none'`. A CSP continua em
**`Content-Security-Policy-Report-Only`**, estado pré-existente e deliberado
(documentado no próprio arquivo). Este sprint não acrescentou origem nova de
script nem de estilo, então não piora a CSP. Nada a fazer aqui pelo sprint 2.

### 9. Upload & SSRF — ✅ sem achado

- Upload: fora do escopo deste sprint (é a 4.x). O teto rígido de 100 KB da
  credencial já é checado antes de sair (`certillion-signature.ts:307-312`).
- **SSRF**: a única URL de saída nova é montada de `process.env` e de constantes
  do adapter, nunca de entrada do usuário. `psc` do usuário só escolhe **entre
  dois hosts fixos** (`baseUrlFor`), e o valor passa por `^[A-Z0-9_]+$`.
- **Redirect aberto**: `returnTo` grava por `safeInternalPath`
  (`apps/web/lib/redirect.ts`), que recusa `//host`, `\` e qualquer coisa que não
  comece com `/`. O consumo no callback (`new URL(back, req.url)`) é seguro
  **porque** a validação está na escrita. Testei `//evil.com` e barra invertida:
  recusados.
- `signatureRedirectUri()` sai de `NEXT_PUBLIC_APP_URL` e **não** de
  `req.nextUrl.origin` — ou seja, não é o header `Host` do cliente que decide.
  Essa escolha, documentada no arquivo, é a certa e vale registrar como acerto.

### 10. LGPD / exposição de dados — 🟡 A4, A6 · 🔵 A9

**A pergunta 6 do coder — "nenhum segredo no `metadata` do `auditLog`" —
confirma-se.** As três trilhas novas levam só:

- `signature.auth_started` → `{ provider, lifetimeSec }`
- `signature.connected` → `{ provider, expiresAt, lifetimeSec, grantedSec }`
- `document.signed` / `prontuario.signed` → `{ documentId|entryId, signatureId, provider }`

Sem `codeVerifier`, sem `state`, sem `accessToken`, sem CPF. Há inclusive caso de
teste guardando isso (`o pedido entra na trilha de auditoria — e o verifier NÃO`),
e ele passou.

`getSignatureState` devolve ao cliente `provider/expiresAt/hasCrm/granted/lifetime/
pscs/modoTeste` — **nunca** o objeto `credential`. Projeção correta.

O que sobra é retenção (A6) e mensagem de erro crua (A4).

---

## Achados

### A1 🟡 — o teste que prova a amarração PKCE não termina no comando padrão (bloqueia o fechamento)

**Onde**: `apps/web/test/assinatura-start-auth-pkce.test.ts:109` ·
`apps/web/vitest.config.ts` (sem `testTimeout`).

**Prova, medida por último e em árvore quieta** — 3 execuções consecutivas do
mesmo comando, às 14:14:09 / 14:14:25 / 14:14:41:

```
RUN 1  × 🔴 o desafio enviado é o SHA-256 do verifier gravado … @spec:AC-2.1.2   5013ms
RUN 2  × 🔴 o desafio enviado é o SHA-256 do verifier gravado … @spec:AC-2.1.2   5037ms
RUN 3  × 🔴 o desafio enviado é o SHA-256 do verifier gravado … @spec:AC-2.1.2   5053ms
       × o verifier é PERSISTIDO, não descartado @spec:AC-2.1.2                  5014ms

vitest run <os dois arquivos>                      → EXIT CODE 1
vitest run <os dois arquivos> --testTimeout=30000  → EXIT CODE 0  (9/9, o 1º caso em 9928ms)
```

**Causa medida**: o primeiro `await import("@/lib/actions/signature")` do arquivo
paga o grafo inteiro de módulos (~9,9 s medidos) e o `testTimeout` padrão do
vitest é 5 s. Passa **só** quando o cache de transform está quente de uma execução
anterior — foi exatamente o que me enganou na primeira medição do gate.

**Por que isto é finding de segurança e não só de CI**: este é o único caso
automatizado que discrimina a mutação **M9** — desafio de um par, verifier de
outro. O comentário do próprio arquivo explica que M8 e M9 sobreviveram à suíte do
callback e que este arquivo nasceu para matá-las. Uma trava que estoura o tempo em
3/3 vira "flaky conhecido" e é pulada; aí a M9 volta a passar, o `/token` responde
`invalid_grant` **depois** de o médico ter autenticado no celular, a autorização
dele queima, e o sintoma parece defeito do fornecedor.

⚠️ É a família *"trava que não casa o que foi escrita para casar"* do `AGENTS.md`,
numa forma nova: a trava casa — ela só não chega ao fim.

**Correção proposta** (não aplicada), em `apps/web/vitest.config.ts`:

```ts
test: {
  environment: "jsdom",
  globals: false,
  setupFiles: ["./test/setup.ts"],
  /* O 1º `await import()` de um módulo de `lib/actions/**` paga o grafo
     inteiro — medido em 9,9 s a frio no `signature.ts`. O padrão de 5 s
     reprova código correto, e o verde depende do cache estar quente.
     Medido em 25/08/2026, sprint 2 da SPEC-ICP-CERTILLION. */
  testTimeout: 30_000,
  ...
}
```

**Alternativa mais cirúrgica** (e melhor, se o time preferir não afrouxar o teto
global): aquecer o grafo uma vez por arquivo, deixando o teto em 5 s para o resto.

```ts
beforeAll(async () => {
  await import("@/lib/actions/signature"); // paga o grafo fora do relógio do caso
}, 60_000);
```

**Reteste**: `EXIT CODE 0`, 9/9, com `--testTimeout=30000` — já executado acima.
Depois de aplicar a correção, reconferir **sem** a flag.

---

### A2 🟡 — `/psc-info` sem prazo máximo trava a página de revisão da consulta

**Onde**: `packages/core/src/adapters/certillion-signature.ts` (nenhum `fetch` do
adapter passa `AbortSignal`) → `apps/web/lib/signature.ts:88-103`
(`listarPscsDisponiveis`) → `apps/web/lib/actions/signature.ts:155-168`
(`getSignatureState`, dentro de `Promise.all`) → `app/(app)/encontros/[sessionId]/revisao/page.tsx:130`.

**Prova conceitual, executada** (fornecedor que aceita a conexão e nunca responde):

```
apos 3009ms: AINDA PENDURADA
o adapter passou algum AbortSignal ao fetch? false
```

**Como eu exploraria em uma frase**: eu não preciso derrubar a Certillion — basta
ela ficar **lenta**, e a página de revisão do prontuário de todos os médicos para
junto, até o teto da função na Vercel.

O `try/catch` de `listarPscsDisponiveis` honra a promessa da SPEC ("indisponibilidade
de terceiro não pode travar o formulário") para **erro**, mas não para **demora** —
e demora é o modo de falha mais comum de terceiro. Vale para `/psc-info` e para o
`/oauth/client_token` que ele chama antes.

**Correção proposta** (não aplicada) — deadline no adapter, que é onde a decisão
mora (regra "a trava mora no pacote onde o comportamento mora"):

```ts
// certillion-signature.ts — teto para consulta de catálogo. NÃO se aplica a
// /signature, que espera PIN/push no celular (SIGNATURE_TIMEOUT_MS).
const CATALOGO_TIMEOUT_MS = 4_000;

const res = await this.fetchFn(`${this.baseUrlFor()}/oauth/psc-info`, {
  headers: { Authorization: `Bearer ${token}` },
  signal: AbortSignal.timeout(CATALOGO_TIMEOUT_MS),
});
```

⚠️ **Não** use o mesmo teto no passo 5: lá o médico está digitando PIN, e
`SIGNATURE_TIMEOUT_MS` existe por isso. São dois números diferentes de propósito.

**Melhor ainda, e independente do teto**: o catálogo de PSCs muda em escala de
meses. Cachear a lista (`unstable_cache` / `revalidate: 3600`) tira o terceiro do
caminho de render por completo e resolve A2 e metade de A5 de uma vez.

---

### A3 🟡 — a lista do `/psc-info` não é validada e quebra a porta de entrada

**Onde**: `packages/core/src/adapters/certillion-signature.ts:230` ·
`apps/web/lib/signature.ts:88-103`.

**Prova conceitual, executada** — valores que o próprio OpenAPI do fornecedor
torna plausíveis, atravessando UI → action:

```
"VIDAAS"          UI mostra "VIDaaS (Valid)"                action aceita = true
"vidaas"          UI mostra "seu provedor de certificado"   action aceita = false
"Bird ID"         UI mostra "seu provedor de certificado"   action aceita = false
"SERPRO-ID"       UI mostra "seu provedor de certificado"   action aceita = false
"NOVO_PSC_2027"   UI mostra "seu provedor de certificado"   action aceita = true
"AAAA…" (80 ch)   UI mostra "seu provedor de certificado"   action aceita = false
""                UI mostra "seu provedor de certificado"   action aceita = false

OFERECIDOS PELA UI E RECUSADOS PELA ACTION: vidaas · Bird ID · SERPRO-ID · (80 ch) · ""
```

**Como eu exploraria em uma frase**: o fornecedor troca `SERPRO_ID` por
`SERPRO-ID` num deploy dele, e o médico passa a escolher, num select onde
**várias linhas têm o texto idêntico "seu provedor de certificado"**, uma opção
que a nossa própria action recusa com "Dados inválidos." — sem que ninguém tenha
mexido no nosso código.

Não é XSS (React escapa, e provei que o protótipo está fechado). É dado de
terceiro cruzando fronteira de confiança **sem contrato**, e a consequência é a
porta de entrada da assinatura quebrada por mudança alheia.

**Correção proposta** (não aplicada), em `apps/web/lib/signature.ts`:

```ts
const MAX_PSCS = 30; // catálogo real tem ~8; teto impede lista absurda no DOM

try {
  const brutos = await port.listarPscs();
  /* Contrato na borda do TERCEIRO, igual ao da borda do usuário: o que não
     casa `PscProviderSchema` seria recusado pela action logo adiante — melhor
     não oferecer do que oferecer e recusar. E `pscLabel` devolve o MESMO texto
     para todo desconhecido, então duas entradas sem rótulo são
     indistinguíveis na tela. */
  const providers = brutos
    .filter((p) => PscProviderSchema.safeParse(p).success)
    .slice(0, MAX_PSCS);
  return providers.length > 0 ? { providers, aoVivo: true } : emergencia;
} catch (error) { /* … como está … */ }
```

⚠️ E acrescentar um caso que **reprova**, com as mesmas expressões da guarda
(regra do `AGENTS.md`): `/psc-info` devolvendo `["vidaas","Bird ID"]` tem de cair
na lista de emergência, não virar dois itens ilegíveis.

---

### A4 🟡 — mensagem crua de exceção chega ao navegador do médico

**Onde**: `apps/web/lib/actions/signature.ts:100-127` (`friendlySignatureError`,
ramos `default` e o `return error.message` final), consumido em
`startSignatureAuth:277`, `signDocument:389` e `signProntuario:564`; renderizado
por `toast.error(res.error)` em `signature-panel.tsx:114/126/135`.

**Prova conceitual, executada** (duas exceções que o `try` de `startSignatureAuth`
realmente abarca — `buildSignature()` e as escritas `withTenant` estão dentro dele):

```
devolvido ao navegador => "SIGNATURE_ADAPTER=certillion sem CERTILLION_CLIENT_ID/CERTILLION_CLIENT_SECRET configurados."
devolvido ao navegador => "Can't reach database server at `ep-falling-mouse-ac8j4kxb.sa-east-1.aws.neon.tech:5432`"
```

(a asserção do PoC foi `expect(res.error).toBe(erro.message)` — verbatim, não
"parecido")

**Como eu exploraria em uma frase**: não dá acesso a nada, mas me entrega de graça
os nomes das variáveis de ambiente e o hostname do Neon — o mapa que eu usaria
antes de tentar qualquer outra coisa.

Não é XSS (React escapa o texto do toast). É divulgação de informação, e é a
mesma família da B373: o erro de baixo nível subindo inteiro para uma superfície
que não é dele.

**Correção proposta** (não aplicada):

```ts
function friendlySignatureError(error: unknown, provider?: string | null): string {
  if (error instanceof DomainError) {
    switch (error.code) { /* … os seis casos, como estão … */
      default:
        /* `DomainError` é NOSSO e a mensagem é escrita para o médico —
           essa continua podendo sair. */
        return error.message;
    }
  }
  /* ⛔ Exceção que não é de domínio é defeito NOSSO, e a mensagem dela é
     interna: nome de env, host de banco, caminho de arquivo. O console já
     levou o objeto inteiro para o Sentry — o médico recebe o que pode agir. */
  return "Não foi possível concluir agora. Tente de novo; se repetir, fale com o suporte da Zyma.";
}
```

⚠️ Confira o efeito colateral antes de aplicar: hoje o texto de `buildSignature()`
mal configurado é o que avisa o operador em dev. Ele continua no `console.error`,
que é o lugar dele.

---

### A5 🟡 — nem o início nem o callback do fluxo têm teto de tentativas

**Onde**: `apps/web/lib/actions/signature.ts` (`startSignatureAuth`) e
`apps/web/app/api/assinatura/callback/route.ts` — **zero** ocorrências de
`rateLimit` nos dois arquivos (verificado por grep).

**O contraste é o argumento**: a base tem `apps/web/lib/rate-limit.ts` e o aplica
em oito outras actions — senha (`5/15min`), e-mail (`3/h`), export, upload de
acervo, suporte, share. As duas superfícies **de credencial de assinatura** são as
que ficaram sem.

**Como eu exploraria em uma frase**: com uma sessão válida de médico, eu disparo o
callback em laço com `code` inventado — cada tentativa que passa das guardas gasta
um `POST /oauth/token` real na Certillion, e a **R7 do fornecedor** diz que o PSC
limita chamadas por CPF (~80/min, "pode mudar sem aviso"): eu queimo o rate limit
do CPF do médico e ele não consegue mais assinar.

Some-se `startSignatureAuth` sem teto (cada chamada é um `deleteMany` + `create` +
linha de auditoria) e `getSignatureState` chamando o terceiro a cada render (A2).

⚠️ Isto **não** é o mesmo assunto que o `G7`/`SIGNATURE_MONTHLY_HARD_CAP` do
sprint 5, que trava **volume de assinatura paga**. Aqui é abuso do fluxo de
autorização, que não passa pelo passo que cobra.

**Correção proposta** (não aplicada):

```ts
// startSignatureAuth, logo depois de assertCanSign:
if (!rateLimit(`sig-auth:${ctx.tenantId}:${ctx.userId}`, { max: 10, windowMs: 15 * 60_000 })) {
  return { ok: false, error: "Muitas tentativas de conexão. Aguarde alguns minutos." };
}

// callback/route.ts, logo depois de resolver `auth`:
if (!rateLimit(`sig-callback:${auth.user.id}`, { max: 20, windowMs: 15 * 60_000 })) {
  return fail("autorizacao_falhou");
}
```

⚠️ O teto do callback tem de ser **maior** que o do início: um fluxo legítimo bate
nele uma vez por conexão, e apertar demais transforma retentativa honesta em
bloqueio. E o `Map` em memória é a dívida já conhecida do projeto (a troca prevista
é Upstash) — aqui ele é primeira barreira, não garantia.

---

### A6 🟡 — nada apaga `SignatureSession`: a premissa do "vive minutos" não se sustenta

**Esta é a resposta à pergunta 1 do coder**, e ela é: *a justificativa está
metade certa e metade falsa, e a metade falsa é a que ele escreveu no código.*

**O que se sustenta:**

- A tabela **tem** RLS de verdade — `SignatureSession` está no array de
  `20260721000000_security_rls/migration.sql:45`, com `ENABLE` **e** `FORCE`, e
  policy `USING/WITH CHECK ("tenantId" = current_setting('app.current_tenant', true))`.
  Confirmado no arquivo, não suposto.
- A comparação com a `credential` é honesta: o `accessToken` do PSC ao lado é um
  segredo **mais** valioso que o verifier. Cifrar só o verifier seria cerimônia.
- E o argumento mais forte, que o comentário não usa: o `code_verifier` **tem** de
  ficar do lado do servidor entre o `/authorize` e o `/token` — essa é a
  implementação normal de PKCE, e ele só vale acompanhado de um `code` de uso
  único que vive segundos no PSC. Verifier sozinho não troca nada.

**O que NÃO se sustenta — "o valor vive minutos"** (`signature.ts:250-253`):

Nenhuma rotina apaga `SignatureSession`. Verificado:

- `apps/web/vercel.json` tem **um** cron: `/api/worker/purge-assistant`. Não é este.
- Grep por `signatureSession` fora dos dois arquivos do fluxo: **zero**
  ocorrências em `apps/`, `packages/` e `scripts/`.
- Os únicos apagamentos são: `deleteMany({ status: "PENDENTE" })` — que só roda se
  **aquele mesmo médico** iniciar outro fluxo — e o `codeVerifier: null` das duas
  saídas do callback (sucesso e `state_expirado`).

Logo, o fluxo que morre em `autorizacao_falhou` e é **abandonado** (o médico
desiste, troca de aparelho, vai atender) deixa `codeVerifier` gravado **para
sempre**. E o mesmo buraco guarda coisa pior: a sessão `EXPIRADA` mantém
`credential` intacta — **access token do PSC + CPF do médico** (`SignatureCredentialSchema`
tem `cpf`) — indefinidamente. `signature.ts:379` e `:560` mudam só o `status`.

**Severidade**: 🟡, não 🔴, porque é **retenção**, não exposição — nada vazou, o RLS
está de pé e o token expira do lado do PSC. Vira 🔴 no dia de um dump. Sob LGPD é
minimização/retenção (art. 15-16), e **CPF é dado pessoal em produto de saúde**.

**Correção proposta** (não aplicada), em duas partes:

```ts
// 1. Higiene imediata — o segredo sai da linha assim que deixa de servir.
//    callback/route.ts, no catch de `autorizacao_falhou`:
await withTenant(tenantId, (tx) =>
  tx.signatureSession.update({
    where: { id: session.id },
    /* O `state` FICA (a retentativa depende dele, é o desenho). O verifier
       não: aquele `code` já queimou no PSC e este par não completa mais. */
    data: { codeVerifier: null },
  }),
).catch(() => undefined);

// 2. Quando a sessão morre, a credencial morre junto (signature.ts:379 e :560):
data: { status: "EXPIRADA", credential: Prisma.DbNull, codeVerifier: null }
```

E uma **rotina de purga** de `SignatureSession` com prazo declarado, no mesmo
cron diário que já existe (`purge-assistant`), apagando `PENDENTE` vencida e
`EXPIRADA` mais velha que o prazo.

🙋 **O prazo é decisão do dono, não minha** — a trilha do que aconteceu já mora no
`auditLog` (que é o registro que a CFM/LGPD pedem e não guarda segredo nenhum), e
a `SignatureSession` é operacional. Ver "Preciso que você faça".

---

### A7 🔵 — o uso único do `state` é atômico só em série

**Onde**: `apps/web/app/api/assinatura/callback/route.ts:93-108` — o `update` é
`where: { id: session.id }`, sem condição sobre o `state`.

Entre o `findFirst` (`:35`) e o `update` (`:94`) não há transação nem trava. Dois
callbacks simultâneos com o mesmo `state` passam **os dois** pelas guardas e
chamam `completeAuth` **duas vezes**.

**Impacto real: baixo** — o `code` é de uso único no PSC, então a segunda troca
falha lá e vira `autorizacao_falhou`. Nenhum ganho para atacante: o `state`
continua amarrado ao usuário logado. O custo é uma chamada extra ao fornecedor.

**O que me incomoda é a PROVA, não o código**: o caso `AC-2.1.5` ("segundo
callback com o mesmo state é recusado") usa um dublê com uma `linha` em memória
mutada em sequência (`assinatura-callback-pkce.test.ts:76-94`). Ele prova o caso
**serial** — que é real e vale — mas o critério, lido de fora, promete mais do que
foi medido. É a família *"título que promete o que o corpo não prova"*, numa dose
leve.

**Correção proposta** (não aplicada) — torna o uso único verdadeiro e faz o
critério passar a valer sob concorrência:

```ts
const { count } = await tx.signatureSession.updateMany({
  /* O `state` na cláusula é o que faz o uso único ser ATÔMICO: quem chegar
     em segundo encontra 0 linhas, sem depender de ordem de execução. */
  where: { id: session.id, state },
  data: { status: "ATIVA", state: null, codeVerifier: null, credential, expiresAt, grantedSec },
});
if (count !== 1) return fail("state_invalido");
```

---

### A8 🔵 — `pscLabel` devolve verbatim o rótulo que o terceiro mandar

**Onde**: `packages/contracts/src/signature.ts:82` — `return fallbackFromApi ?? …`.

**Prova, executada**: `pscLabel("EVIL", "<img src=x onerror=alert(1)>")` devolve
`"<img src=x onerror=alert(1)>"`.

**Hoje é inalcançável**: `signature-panel.tsx:328` chama `pscLabel(p)` com um
argumento só, e `listarPscsDisponiveis` não carrega rótulo. Registro porque o
segundo parâmetro existe **exatamente** para carregar rótulo do fornecedor, o
docblock convida a usá-lo, e a hora barata de fechar é agora — foi essa a lição do
`Object.hasOwn` no sprint 1, que o sprint 2 tornou alcançável.

**Correção proposta** (não aplicada): teto de tamanho e charset no
`fallbackFromApi`, ou remover o parâmetro enquanto ninguém o usa.

---

### A9 🔵 — `status.detail` do fornecedor vai ao log por desenho

**Onde**: `packages/core/src/adapters/certillion-signature.ts:470-482`.

**Isto é a resposta à pergunta 4 do coder, e ela tem duas camadas.**

A camada que ele perguntou está **certa e confirmada**: `listarPscsDisponiveis`
loga `error instanceof Error ? error.name : "erro desconhecido"`
(`apps/web/lib/signature.ts:97-100`) — só o nome, nunca o corpo. B373/B374
respeitadas.

A camada de baixo é que `throwFromStatus`, um nível abaixo, já registrou
`status.detail` — **texto livre controlado pelo fornecedor** — via `logger.error`,
que em produção é o Sentry. Isso é **deliberado** (R13 camada 1 do kit) e é o
envelope, não o corpo, então **não** viola a regra do "Não repetir", que fala de
`message` e `cause` da exceção — e a exceção sai limpa
(`` `${fallbackMessage} (HTTP ${status}, código ${code})` ``). Conferi os seis
passos: nenhum embute corpo em `message` nem em `cause`.

⚠️ **A tensão que vale registrar para a próxima sessão**: a R13 do fornecedor manda
"sempre preservar o JSON de erro original" e, na camada 3, **exibir o JSON bruto ao
usuário** com botão de copiar. Isso colide de frente com a regra permanente do
`AGENTS.md`. Pelo mapa da documentação, kit de terceiro perde para `D*` — e o
projeto já decidiu certo (só o envelope). Fica escrito para que ninguém "implemente
a R13 completa" no sprint 4 achando que está corrigindo uma lacuna.

**Endurecimento sugerido**: truncar `status.detail` (ex.: 200 chars) antes do log.

---

### A10 🔵 — CSP em Report-Only e 13 `high` pré-existentes

Nenhum dos dois é deste sprint (CSP: decisão anterior documentada no
`next.config.ts`; audit: lockfile intocado). Registrado para o rollup, sem ação
pedida aqui.

---

## O que NÃO deu para exercitar

Digo o que não foi medido, em vez de deixar a omissão parecer aprovação.

1. **A API real da Certillion** — proibido pelo escopo, e corretamente: não há
   sandbox e toda assinatura é real e cobrada. Tudo que envolve o `/token` e o
   `/psc-info` de verdade foi exercitado com `fetch` injetado. **Consequência**: o
   `expires_in` real, o formato real da lista de PSCs e o comportamento real do PSC
   diante de um `code` repetido continuam **não verificados** — e o A3 nasce
   justamente dessa lacuna.
2. **Concorrência real de dois callbacks** (A7) — analisado por leitura do código;
   não montei a corrida contra Postgres. Marcado como achado **por leitura**.
3. **A suíte inteira do `apps/web`** — medi **dois** arquivos, os do sprint. Não
   afirmo nada sobre o total; o A1 vale para o comando com esses dois arquivos, e
   a suspeita de que a suíte cheia seja igual ou pior é **suspeita**, não medida.
4. **`pnpm build`** — não rodei. É a B423 aberta, e ela não é deste gate.
5. **Fluxo ponta a ponta pela UI com certificado real** — é o `evaluator` com um
   médico, e está adiado pela **D60**. O `modoTeste` das três superfícies foi
   conferido por leitura e pela marcação despejada; **não** o exercitei no
   navegador.
6. **Comportamento do cookie de sessão na volta do PSC** — a navegação vem de site
   externo (top-level GET). Não medi o atributo `SameSite` efetivo do cookie do
   Better Auth. Se for `Strict`, o médico volta do PSC direto para `/login` e a
   autorização queima. **Vale medir antes do go-live** — é barato e o modo de falha
   é feio.

## Observação de processo (não é achado do código)

Outra sessão de gate escreveu na mesma árvore **durante** esta auditoria, em duas
ondas: arquivos novos às 14:07:31/14:07:41 (a bancada) e **edição de quatro
componentes** às 14:17:56–14:18:25 (o `conserta-design-ruim` aplicando medidas de
375px). É exatamente o cenário **B212/B213** do `AGENTS.md`: dois gates escrevendo
na mesma árvore ao mesmo tempo — e desta vez a segunda onda mexeu em **código**,
em três dos arquivos da minha superfície de auditoria.

**Custo medido aqui, duas vezes**:

1. Eu quase atribuí o A1 a contenção de CPU dessa outra sessão. Refiz as três
   medições depois que ela parou de escrever e a falha se manteve em **3/3** — o
   A1 é real. Mas a primeira leitura foi contaminada, e sem o `git status` do fim
   eu não teria sabido de onde vinha.
2. As linhas que os meus achados citam **mudaram de número no meio do relatório**.
   Reconferi os quatro pontos citados e corrigi as referências, mas isso só foi
   possível porque percebi a tempo: um relatório fechado dez minutos antes teria
   apontado para linhas que já não existiam, e a próxima sessão leria isso como
   descuido meu.

⛔ Enquanto não houver mecanismo, vale a obrigação já escrita no `AGENTS.md`: **dois
gates não escrevem na mesma árvore ao mesmo tempo — quem chega depois espera ou
isola** (`git worktree`). Este gate e o `conserta-design-ruim` do mesmo sprint
rodaram em paralelo na mesma árvore, e não deveriam.

⚠️ Dois pontos para o `evaluator`, sobre arquivos que **não são deste commit**:

- `icp-s2-bancada.gate.test.tsx` casa o `include: ["**/*.test.{ts,tsx}"]` do
  `vitest.config.ts` e **escreve em `docs/gates/`** ao rodar. Um teste que grava
  artefato no repositório a cada execução da suíte é a família da ferramenta de
  gate que escreve em caminho fixo — sobrescreve evidência sem avisar.
- Nenhum dos dois está commitado. Se forem para o `done`, precisam entrar; se não,
  precisam sair antes do merge.

---

# RETESTE — 2ª rodada (25/08/2026)

- **Commit auditado**: `7523b91` (a 1ª rodada valeu contra `32d05f7`).
- **`git status` no início e no fim**: limpo. Nenhum outro agente escreveu na
  árvore desta vez — os arquivos temporários que usei como PoC foram removidos e
  a árvore reconferida (`git status --short` vazio).
- **Método**: reteste **por execução**, não por leitura do relato do coder.
  Onde a leitura dele estava certa, digo que estava; onde eu estava errado na 1ª
  rodada, corrijo aqui.
- ⚠️ A 1ª rodada **não é reescrita**. Ela fica como foi entregue.

## Veredito da 2ª rodada

> **REPROVADO** — **2 bloqueadores**: um que não foi tratado (**A1**) e um
> **novo, aberto pelo próprio conserto** (**A6-R1**).

O saldo geral do commit é bom: **A3 e A4 fecharam**, A2 e A5 deixaram de ser
🟡, a retenção que originou o A6 foi de fato endereçada, e as duas superfícies
novas (`share.ts`, `aviso-retorno-do-psc.tsx`) passaram sem achado. O que
bloqueia não é a direção do conserto — é uma borda do predicado novo e um gate
que continua vermelho.

### Estado de cada achado

| # | 1ª rodada | Agora | Uma linha |
|---|---|---|---|
| A1 | 🟡 bloqueador | 🔴 **aberto, agravado** | correção não aplicada; a suíte alterna 6, 13 e 0 falhas no MESMO commit |
| A2 | 🟡 | 🔵 **mitigado** | pendura 4014 ms e cai na emergência; o `fetch` não é abortado e nada testa o prazo |
| A3 | 🟡 | 🟢 **fechado** | filtro por `PscProviderSchema` + caso que reprova |
| A4 | 🟡 | 🟢 **fechado** | provado por execução: nome de env e host do Neon não saem mais |
| A5 | 🟡 | 🔵 **fechado na prática** | e a declaração de dívida **é honesta** — conferida no `AGENTS.md:726` |
| A6 | 🟡 | 🟢 retenção fechada · 🔴 **A6-R1 novo** | saneia sessão **EM VOO**, de OUTRO médico |
| A7 | 🔵 | 🔵 sem mudança | não mudei de ideia |
| A8 | 🔵 | 🔵 sem mudança | `pscOptionLabel` acrescenta uma 2ª porta igual, ainda inalcançável |
| A9 | 🔵 | 🔵 sem mudança | — |
| A10 | 🔵 | 🔵 sem mudança | lockfile intocado (`git diff dev...HEAD` vazio) |
| — | — | 🟡 **A11 novo** | erro de configuração NOSSO virou log de uma palavra: `Error` |
| — | — | 🔵 **A12 novo** | faxina dentro da transação que grava a credencial (ver A6-R2) |

---

## 🔴 A6-R1 (NOVO, bloqueia) — o saneamento apaga o verifier de um fluxo EM VOO, de outro médico

**Onde**: `packages/db/src/sanitizar-sessoes-de-assinatura.ts:62-72` (o
predicado) · `apps/web/app/api/assinatura/callback/route.ts:120` (chamada
tenant-wide) · `apps/web/app/api/worker/purge-assistant/route.ts:141`.

**Esta é a resposta à pergunta (a) do coder, e ela é: sim — o predicado saneia
uma sessão que está viva, e ainda deixa passar uma que deveria sanear.**

O predicado é `status != 'ATIVA'` **OU** `expiresAt < agora`. O primeiro ramo
casa **toda** linha `PENDENTE`, inclusive a que foi criada há 30 segundos e cuja
janela de 15 min está aberta — que é exatamente o médico que clicou em
"Conectar" e está **neste momento** no aplicativo do PSC.

E a chamada do callback roda sob `withTenant`, que é escopo de **clínica**, sem
filtro de `userId` — embora o comentário logo acima diga *"as sessões ANTERIORES
deste médico"*. O código é mais largo do que o comentário afirma.

**PoC executada contra o banco de DEV** (fixture: dois médicos na mesma clínica,
ambos com fluxo em voo, mais uma sessão recém-ativada):

```
>>> SANEADAS: 2
>>> B_EM_VOO   (OUTRO médico, PENDENTE, expira em 14min):
      codeVerifier=null  state="st-1e59a7"  status=PENDENTE
>>> A_EM_VOO   (mesmo médico, PENDENTE, expira em 14min):
      codeVerifier=null  state="st-a6302e"
>>> A_NOVA_ATIVA (recém-gravada pelo callback):
      codeVerifier="vrf-2ad699"  status=ATIVA      ← intacta
```

**A cadeia até o sintoma**, lida na própria rota: o `state` **fica** (o
saneamento não o toca), então `findFirst({ state, status: "PENDENTE" })`
**encontra** a linha; `userId` confere; `expiresAt` está no futuro; `code` veio.
A rota chega até `if (!codeVerifier) return fail("verifier_ausente")`
(`route.ts:66`) e morre ali.

**Como eu exploraria em uma frase**: não preciso explorar — basta uma clínica com
dois médicos conectando o certificado na mesma manhã. O primeiro a concluir
apaga a metade PKCE do segundo, que já autenticou no celular; a autorização
dele **queima**, e a mensagem que ele recebe diz que o problema é nosso (o que,
desta vez, é verdade).

⚠️ O custo é o mesmo que o próprio arquivo de teste da M9 descreve como *"a
falha mais cara possível deste sprint"*: o médico autentica no aparelho e a
autorização se perde. O conserto do A6 reintroduziu, por outro caminho, o
sintoma que a M9 existia para impedir.

**Por que a suíte não pegou**: a fixture de
`packages/db/test/sanitizar-sessoes-de-assinatura.db.test.ts` semeia
`PENDENTE_ABANDONADA` com `expiraEmMin: -30` — **já vencida**. Não existe caso
com `PENDENTE` de janela aberta, nem um segundo `userId`. É a família
*"fixture escrita a partir da crença do código"*: ela concorda com o defeito por
construção, e os 4 casos passam (conferido: `4 passed`).

**Correção proposta** (não aplicada) — o predicado passa a dizer "encerrada **ou
vencida**", que é o que o docblock já promete:

```ts
where: {
  OR: [
    /* Terminal: não volta a servir em hipótese nenhuma. */
    { status: "EXPIRADA" },
    /* Não-terminal (ATIVA ou PENDENTE), mas a janela venceu.
       ⚠️ `PENDENTE` com `expiresAt` no FUTURO é fluxo EM VOO: o médico está
       no app do PSC agora e o verifier é a metade que falta para ele voltar.
       Era este o caso que o predicado antigo comia. */
    { expiresAt: { lt: agora } },
    /* Legado sem janela (ver A6-R3), nunca linha recém-criada. */
    { expiresAt: null, createdAt: { lt: new Date(agora.getTime() - 3_600_000) } },
  ],
  AND: [{ OR: [{ credential: { not: Prisma.DbNull } }, { codeVerifier: { not: null } }] }],
}
```

E, no callback, fazer o código dizer o que o comentário promete — um parâmetro
`userId` opcional, aplicado só na chamada do callback (o cron continua varrendo
a clínica inteira).

⚠️ **Os dois casos que faltam no teste de banco**, com as mesmas expressões da
guarda: (1) `PENDENTE` com `expiresAt` no futuro **continua intacta**; (2) a
sessão em voo de **outro `userId`** não é alcançada pela chamada do callback.

## 🔵 A6-R2 e A6-R3 — os dois restos do mesmo predicado

**A6-R3 — o que ele deixa passar.** Uma linha `ATIVA` com `expiresAt IS NULL`
não casa nenhum dos dois ramos (`NULL < agora` é `NULL`, não `true`). Medido:

```
>>> 1a passada: 1 | 2a passada (idempotência): 0
>>> ATIVA_SEM_JANELA codeVerifier="vrf-x" credential={"cpf": "000.000.000-00", "accessToken": "tok"}
```

Uma sessão de 90 dias guardando **access token + CPF** sobrevive a duas passadas.
🔵 e não 🟡 **porque a forma é pouco alcançável**: `startSignatureAuth` sempre
grava `expiresAt` (`signature.ts:303`, janela de 15 min) e o callback sempre
grava o `expiresAt` da credencial. Sobra risco só para linha legada. O ramo
proposto acima já a cobre.

✅ **A idempotência que o coder afirma se confirma** (2ª passada = 0), inclusive
para a forma `'null'::jsonb`, que a fixture dele não semeia.

**A6-R2 (= A12) — faxina na transação que grava a credencial.** `withTenant` é
`prisma.$transaction` (`packages/db/src/tenant.ts:61`). No callback, o
`updateMany` tenant-wide novo entrou na **mesma transação** do `update` que
grava a credencial, e sem rede de proteção:

```ts
await tx.signatureSession.update({ /* … a credencial … */ });
await sanitizarSessoesDeAssinatura(tx);   // ← sem .catch, dentro da $transaction
await tx.auditLog.create({ /* … */ });
```

Se a faxina falhar (timeout de statement, contenção de lock entre dois callbacks
simultâneos da mesma clínica), **a gravação da credencial volta atrás** e o fluxo
cai em `autorizacao_falhou` — com a autorização do médico já queimada e não
repetível. Uma escrita acessória passou a poder derrubar a essencial, num caminho
de tentativa única.

⚠️ O coder **já aplicou** a rede certa no caminho do `catch`
(`.catch(() => undefined)`, `route.ts:158`). Falta aplicá-la no caminho de
sucesso, que é o que custa caro. O mais simples é tirar a faxina da transação e
deixá-la depois, com `.catch(() => undefined)` — o cron cobre o resto.

**Sobre a pergunta (b) — a ordem no callback.** A ordem escolhida está **certa**,
e a PoC confirma que a linha recém-gravada não é alcançada (`A_NOVA_ATIVA`
intacta). Mas ⚠️ **o perigo que o comentário descreve não existe**: com a ordem
invertida, a faxina limparia a linha ainda `PENDENTE` e o `update` seguinte
gravaria a credencial por cima — resultado idêntico. O comentário justifica uma
decisão correta com um risco que não se sustenta, e o risco real (alcance
cross-user) ele não menciona.

**Sobre a pergunta (c) — `?ensaio=1`.** ✅ Confirmado: o saneamento está dentro de
`if (aplicar)` e há caso executável cobrindo (`assistant-purga-agendada.test.ts:253`).

**Sobre a pergunta (d) — cron `GET`, destrutivo, sem dry-run.** **Aceitável**, e a
razão não é o verbo: a rota é fail-closed sem `CRON_SECRET` em produção
(`purge-assistant/route.ts:88-96`) e a operação é idempotente. O que eu pediria
não é dry-run de escrita, e sim que o **ensaio informe o que SERIA saneado**
(um `count` com o mesmo predicado, sem escrever) — hoje o ensaio devolve `0`, que
é indistinguível de "não há nada a sanear". É 🔵.

---

## 🔴 A1 — aberto, e maior do que eu descrevi na 1ª rodada

**A correção não foi aplicada**: `apps/web/vitest.config.ts` continua **sem**
`testTimeout`, e o arquivo do PKCE continua sem aquecimento — o
`await import("@/lib/actions/signature")` segue dentro do helper `iniciar()`
(`assinatura-start-auth-pkce.test.ts:99`), pago pelo primeiro caso que rodar.

**Qual leitura se sustenta: as duas, em metades diferentes — e nenhuma fecha o
achado.**

*Três execuções consecutivas do arquivo, máquina descarregada:*

```
RUN 1  ✓ AC-2.1.2  2421 ms   (transform 780ms)   → 10 passed
RUN 2  ✓ AC-2.1.2  3821 ms   (transform 1.21s)   → 10 passed
RUN 3  × AC-2.1.2  5024 ms   (transform 2.18s)   → 1 failed | 9 passed
```

*O custo isolado do grafo, medido diretamente:*

```
>>> 1o import de lib/actions/signature : 7735 ms
>>> 2o import (cache do módulo)        : 0 ms
```

**O que isso decide:**

1. ✅ **O usuário está certo sobre a CAUSA.** O tempo é do **grafo de módulos**,
   não do código deste sprint — 7735 ms para o primeiro `import`, 0 ms para o
   segundo. Os 1629 ms que ele mediu e as minhas 3/3 vermelhas da 1ª rodada são
   amostras da **mesma distribuição**, e a diferença é a temperatura do cache de
   transform. Minha frase da 1ª rodada ("3 execuções de 3", como se fosse
   determinístico) estava **errada**: hoje mediu 1 em 3.
2. ⛔ **Mas isso não fecha o achado — agrava.** O teto é 5000 ms e o grafo custa
   7735 ms. As execuções verdes são as **sortudas**.

**E o problema não é de um arquivo.** A suíte inteira, no mesmo commit, mesma
máquina, execuções consecutivas:

```
npx vitest run                      → EXIT 1 ·  6 falhas em 4 arquivos
npx vitest run   (logo em seguida)  → EXIT 1 · 13 falhas em 9 arquivos
npx vitest run --testTimeout=30000  → EXIT 0 · 985 passed | 64 skipped
                                      (56,1 s vs 50,7 s — o teto custa ~6% de relógio)
```

As 13 falhas da 2ª execução são, quase todas, **os critérios deste sprint**:
`AC-2.1.2`, `AC-2.2.1` (×5), `AC-2.2.2`, `AC-2.3.2`, `AC-1.3.4`. Com o teto em
30 s, **todas** passam.

⚠️ E há **contaminação cruzada**, não só falso vermelho isolado: em
`billing-gate-assinatura.test.ts`, um caso estoura os 5 s e o **caso seguinte**
falha com `['/ajustes/cobranca', '/ajustes/cobranca']` — a continuação assíncrona
do caso morto escreve no array compartilhado depois. Um teste que estoura o tempo
derruba um vizinho que está correto.

**Por que continua sendo bloqueador, e agora com mais força**: enquanto a suíte
alterna 6, 13 e 0 falhas no mesmo commit, **nenhum gate pode certificar critério
nenhum deste sprint** — nem eu, nem o `qa-tester`, nem o `evaluator`. É a regra
que já está na casa: *estabeleça determinismo antes de medir mutação*. Hoje o
verde e o vermelho são decididos pela temperatura do cache.

**Correção**: a mesma da 1ª rodada, e o experimento acima já a validou de ponta a
ponta (`EXIT 0`, 985 passed). Uma linha em `apps/web/vitest.config.ts`.

---

## 🟢 A3 e A4 — fechados

**A3** — `listarPscsDisponiveis` filtra por `PscProviderSchema.safeParse`
(`signature.ts:137`) e existe caso que **reprova**
(`assinatura-travas-de-servidor.test.ts:139`: `["SAFEID","__proto__","toString",
"psc com espaço",""]` → `["SAFEID"]`). Fechado.

**A4** — refiz a PoC contra `startSignatureAuth`, três exceções:

```
[A4-env]  => "Não foi possível concluir a assinatura agora. Tente de novo; se repetir, fale com o suporte da Zyma."
[A4-neon] => "Não foi possível concluir a assinatura agora. Tente de novo; se repetir, fale com o suporte da Zyma."
[A4-dom]  => "Falha ao listar os provedores de certificado. (HTTP 500, código 9999)"
```

Os dois vazamentos da 1ª rodada (nomes das envs da Certillion e
`ep-falling-mouse-…neon.tech:5432`) **não saem mais**. O terceiro é `DomainError`
nosso e passa verbatim **por contrato** — conferi que essa porta não carrega
texto de terceiro: `throwFromStatus` monta
`` `${fallbackMessage} (HTTP ${httpStatus}, código ${code})` `` com mensagem nossa
e `code` **numérico** (`typeof status.code === "number"`,
`certillion-signature.ts:469`). Fechado.

## 🔵 A2 — mitigado, com dois restos

PoC refeita (fornecedor que aceita a conexão e nunca responde):

```
[A2]        devolveu em 4014 ms | aoVivo=false | 8 providers
[A2-rapido] 0 ms | aoVivo=true | ["SAFEID"]
```

Na 1ª rodada ficava pendurada indefinidamente (3009 ms e contando). O modo de
falha "terceiro lento derruba a página de revisão de todos os médicos" está
**fechado**. Os restos:

1. **O `fetch` não é abortado.** `Promise.race` solta o *nosso* await, não a
   requisição: sem `AbortSignal`, a conexão com o PSC continua aberta. A página
   está protegida; a instância serverless não. A recomendação da 1ª rodada
   (`AbortSignal.timeout` no adapter, onde o comportamento mora) continua sendo a
   forma completa.
2. ⛔ **Nada testa o prazo.** Não há caso com fornecedor lento em
   `assinatura-travas-de-servidor.test.ts` (grep por `timeout|4000|lenta`: zero).
   Apagar o `Promise.race` hoje deixa a suíte inteira verde — é uma trava de
   segurança sem guarda, na sprint cuja régua declarada é *"a trava vai onde a
   decisão é tomada"*.

## 🔵 A5 — fechado na prática, e a declaração é honesta

**A pergunta do coder era se ele está vendendo garantia inexistente. Não está.**
Conferido: `AGENTS.md:726` traz, com todas as letras, *"Rate limit em memória
(`Map`) é dívida conhecida; a troca prevista é Upstash Redis"*. O comentário do
código diz o mesmo e ainda nomeia o limite ("freio de laço acidental e de script
ingênuo, não de atacante distribuído"). É declaração honesta.

O `rateLimit` entrou só em `startSignatureAuth`, não no callback — mas o laço do
callback que descrevi na 1ª rodada **fechou por outro caminho**: como o `catch`
agora anula o `codeVerifier`, cada `state` rende **exatamente um**
`POST /oauth/token`; a partir do segundo, a rota morre em `verifier_ausente`
**antes** de chamar o PSC. Para obter outro `state` é preciso passar por
`startSignatureAuth`, limitada a 6/5 min. O teto efetivo por médico caiu de
"ilimitado" para 6 por 5 min.

⚠️ Resto 🔵: `requireCrm` (uma consulta ao banco) roda **antes** do limitador
(`signature.ts:220` vs `:246`), então tentativa barrada ainda custa uma query. O
comentário já diz que o freio não protege o nosso servidor — é coerente, mas
inverter as duas linhas é grátis.

## 🟡 A11 (NOVO) — configuração errada NOSSA virou um log de uma palavra

**Onde**: `apps/web/lib/signature.ts:105` (o `buildSignature()` que entrou no
`try`) + `:141-145` (o `catch` que loga só `error.name`).

**Isto responde à pergunta do coder sobre enfraquecer a regra "produção escolhe
explicitamente". O argumento dele PROCEDE**: quem assina chama `buildSignature()`
direto e continua recebendo o erro; consulta de catálogo degradar é o
comportamento certo, e derrubar a página de revisão inteira com 500 por causa do
seletor era pior. Não é aqui que a regra mora.

**O que ele não viu é a combinação com o A4.** `buildSignature` lança
`new Error(...)` (`signature.ts:36`), então `error.name` é `"Error"`. Com a
chamada agora dentro do `try`, uma produção com `SIGNATURE_ADAPTER=certillion` e
credenciais ausentes produz:

- no log: `[signature] /psc-info indisponível; usando a lista de emergência: Error`
- na tela: a lista de emergência de 8 PSCs, **com cara de saudável**
- no clique em "Conectar": a frase genérica nova do A4

Antes deste commit, o operador aprendia o nome das envs faltantes pelo toast.
Agora as duas pontas foram tapadas — e a regra "envelope, nunca o corpo"
(B373/B374) existe para o corpo **do fornecedor**, não para exceção nossa. A
única testemunha que sobrou é o `console.error` do `startSignatureAuth`, que só
aparece se alguém clicar em conectar.

**Correção proposta** (não aplicada), no `catch` de `listarPscsDisponiveis`:

```ts
} catch (error) {
  /* Erro NOSSO (configuração) não é erro DE TERCEIRO: a regra do envelope
     protege o corpo do fornecedor, e uma env faltando não é corpo dele.
     Sem esta distinção, `SIGNATURE_ADAPTER=certillion` sem credencial vira
     o log "Error" e um seletor de emergência com cara de saudável. */
  const nosso = error instanceof Error && error.message.startsWith("SIGNATURE_ADAPTER=");
  console.warn(
    "[signature] /psc-info indisponível; usando a lista de emergência:",
    nosso ? error.message : error instanceof Error ? error.name : "erro desconhecido",
  );
  return emergencia;
}
```

---

## As superfícies novas que eu ainda não tinha auditado

### `apps/web/lib/actions/share.ts` — ✅ sem achado

É a rota **pública e anônima** do paciente, então foi onde olhei com mais
cuidado. O que confirmei:

| Ponto | Verificado |
|---|---|
| `createShareLink` → `temDocumentoSemValidade` | `count` sob `withTenant(ctx.tenantId)`, filtrado por `patientId` já autorizado acima; devolve **booleano**, não linhas |
| Autorização inalterada | `can(ctx.memberRole, "share", "create")` continua antes de tudo (`share.ts:31`) |
| `validateShareAccess` → `semValidade` | derivado de `d.signatureAdapter === "mock"`, dentro do `withTenant(link.tenantId)` que já servia os documentos |
| Rate limit do portal | intacto: `share:${token.slice(0,8)}:${ip}`, 8/15min |
| 2º fator e trilha | intactos; `log(false)` nos dois caminhos de recusa |

O `semValidade` **acrescenta** informação ao anônimo ("este PDF é de teste"), e
isso é deliberado e correto — quem recebe o papel é quem menos tem como saber.
Não expõe identificador interno, adapter real, nem nada além do booleano.

⚠️ 🔵 **Um cheiro, não um achado**: `(d as { signatureAdapter?: string | null })`
(`share.ts:302`) é um cast, e cast **desliga o compilador**. Hoje funciona porque
o `findMany` não tem `select` e a coluna existe (`schema.prisma:423`, migration
`20260825120000`). No dia em que alguém acrescentar um `select` àquele
`findMany`, `semValidade` vira `false` para sempre — e o cast garante que **não
haverá erro de tipo** avisando. O aviso ao paciente sumiria em silêncio. Tirar o
cast (regenerando o client) devolve o alarme.

### `apps/web/components/assinatura/aviso-retorno-do-psc.tsx` — ✅ sem achado

Renderiza `signatureCallbackErrorMessage(motivo)` e devolve `null` quando não há
tradução — que é a trava contra ecoar a query string. A 1ª rodada já havia
provado essa função por execução (incluindo `__proto__`, objeto com `toString` e
array); a extração para componente não muda o valor que chega, só o lugar onde
ele é decidido, e agora **existe caso montando DOM de verdade**
(`assinatura-travas-de-decisao.test.tsx`). Melhora sobre a 1ª rodada.

### A7 e A8 — não mudei de ideia

**A7** continua 🔵. O `update` segue por `where: { id }` sem condição sobre o
`state`, e o impacto continua baixo pela mesma razão (o `code` é de uso único no
PSC). O conserto do A6 não piorou: um segundo callback concorrente perdedor cai
no `catch` e anula um `codeVerifier` que já é `null`.

**A8** continua 🔵 — e registro que a superfície **dobrou**: `pscOptionLabel`
(`packages/contracts/src/signature.ts:101`) devolve
`fallbackFromApi?.trim() || code`, verbatim, pela mesma porta do `pscLabel`. Segue
inalcançável: o único chamador passa **um** argumento
(`signature-panel.tsx:361`) e o código já vem filtrado pelo `^[A-Z0-9_]+$` do A3.
Não vira 🟡; vira mais um motivo para fechar a porta quando for barato.

**A9 e A10** sem mudança. Conferi que o lockfile continua intocado
(`git diff --stat dev...HEAD -- pnpm-lock.yaml package.json` vazio), então os 13
`high` seguem pré-existentes e fora do escopo deste sprint.

---

## O que NÃO deu para exercitar (2ª rodada)

1. **A API real da Certillion** — segue proibida pelo escopo, e segue certo. Tudo
   por `fetch`/adapter injetado.
2. **A corrida real de dois callbacks** (A7 e o deadlock hipotético do A6-R2) —
   analisada por leitura de código e de `withTenant`; **não** montei duas
   transações concorrentes contra o Postgres. O A6-R2 está classificado 🔵 em
   parte por isso: a fragilidade é estrutural e demonstrável, a frequência não foi
   medida.
3. **`pnpm build`** — não rodei. É a B423, e não é deste gate.
4. **A base `dev` limpa** — não refiz a medição do usuário com `git stash`, porque
   há outra sessão ativa e a árvore precisava ficar limpa. Em vez disso medi a
   **causa** diretamente (7735 ms do grafo), o que responde à mesma pergunta sem
   mexer na árvore.
5. **Fluxo ponta a ponta com certificado real** — segue adiado pela **D60**.
6. **`SameSite` efetivo do cookie na volta do PSC** — continua não medido, e
   continua valendo antes do go-live.

## Observação de processo

Desta vez **nenhuma outra sessão escreveu na árvore** durante a auditoria, e a
diferença apareceu no custo: as medições do A1 puderam ser repetidas sem suspeita
de contaminação, e foi isso que permitiu descobrir que a falha **alterna** — que
é uma conclusão diferente, e mais útil, do que "3/3 vermelhas". A regra do
`AGENTS.md` funcionou.

Os arquivos temporários que usei como PoC (dois em `packages/db/test/`, dois em
`apps/web/test/`) foram **removidos**, e a árvore reconferida ao fim.

---

# RETESTE — 3ª rodada (25/08/2026)

- **Commit auditado**: `e54f16d` (a 1ª rodada valeu contra `32d05f7`, a 2ª contra
  `7523b91`).
- **`git status` no início e no fim**: limpo, nas duas pontas. Desta vez a outra
  sessão de gate rodou **isolada em `git worktree`**
  (`.claude/worktrees/gate-feat-s2-r3`, detached em `e54f16d`) — a regra do
  `AGENTS.md` que a 1ª rodada pediu foi aplicada, e o custo que ela cobrava
  desapareceu. Registro como acerto de processo.
- **Método**: reteste por **execução**. Onde eu estava errado nas rodadas
  anteriores, corrijo aqui e digo onde. As rodadas 1 e 2 **não são reescritas**.
- **Escopo**: reteste dos abertos (A1, A2, A6-R1, A6-R3, A11 e os 🔵) + varredura
  do que mudou entre `7523b91` e `e54f16d`. Não é uma passada nova pelas 10
  áreas: elas foram cobertas nas rodadas 1 e 2, e o que mudou aqui toca
  autorização/sessão (4), LGPD (10) e — pela primeira vez — **exportação de dado
  clínico** (10).

## Veredito da 3ª rodada

> **🟢 APROVADO para fechamento.** **Zero 🔴.** Os dois bloqueadores da 2ª
> rodada — **A1** e **A6-R1** — estão fechados, e os dois foram fechados
> *medindo*, não afirmando.

Ficam **2 🟡 que exigem decisão do dono** (A13 e A14, ambos novos e nenhum
explorável) e um backlog 🔵 que cresceu de 5 para 9. Nenhum deles bloqueia:
pela minha própria régua, 🔴 bloqueia e 🟡 não — reprovar uma terceira vez em
🟡 seria mover a trave.

**Resumo executivo para o dono (5 linhas, em linguagem de negócio):**

1. O defeito que derrubava a conexão de um médico quando o colega conectava na
   mesma manhã **acabou**. Reproduzi o cenário exato contra o banco: o médico
   que está no aplicativo do certificado agora não é mais tocado por ninguém.
2. A suíte de testes **parou de mentir**: quatro execuções seguidas, todas
   verdes, 999 casos. O alarme voltou a tocar quando deve.
3. **Ponto para você decidir**: quando o médico reconecta o certificado, a
   conexão anterior **continua guardada com o token e o CPF dele** até a hora
   em que ela venceria sozinha (pode ser até 24 h). Não vazou nada — mas se
   alguém reconecta *porque* desconfiou do certificado, a cópia velha segue lá.
4. **Segundo ponto para você**: o pacote de portabilidade do paciente ganhou um
   campo novo ("esta assinatura é de teste") que é a coisa certa a informar —
   só que o contrato publicado do pacote não foi atualizado junto, e o
   consumidor automático previsto para o Épico 27 não consegue enxergá-lo.
5. O resto são endurecimentos sem pressa, nenhum explorável hoje.

## Estado de cada achado

| # | 2ª rodada | Agora | Uma linha |
|---|---|---|---|
| A1 | 🔴 bloqueador | 🟢 **fechado** | 4 execuções, 4 verdes, 999 passed — mas ver a ressalva medida abaixo |
| A2 | 🔵 mitigado | 🟢 **fechado** | apagar o `Promise.race` **reprova** — trava executável, medida |
| A3 | 🟢 | 🟢 | sem mudança |
| A4 | 🟢 | 🟢 | sem mudança |
| A5 | 🔵 | 🔵 | sem mudança |
| A6-R1 | 🔴 bloqueador | 🟢 **fechado** | provado contra o banco: o colega EM VOO fica intacto |
| A6-R2 (=A12) | 🔵 | 🔵 **aberto, inalterado** | a faxina continua dentro da `$transaction` da credencial, sem `.catch` |
| A6-R3 | 🔵 | 🟢 **fechado** · 🔵 resto | fecha a retenção legada; a guarda de `createdAt` que propus foi retirada |
| A7 | 🔵 | 🔵 | sem mudança |
| A8 | 🔵 | 🔵 **agora alcançável** | `pscOptionLabel(provider)` renderiza o código do banco verbatim |
| A9 | 🔵 | 🔵 | sem mudança |
| A10 | 🔵 | 🔵 | lockfile intocado (`git diff dev...HEAD` vazio) |
| A11 | 🟡 | 🟢 **fechado** | distingue erro nosso de terceiro, e **não** vaza corpo de provedor |
| — | — | 🟡 **A13 novo** | reconectar **não** saneia a sessão anterior cuja janela ainda está aberta |
| — | — | 🟡 **A14 novo** | `registro.json` ganhou campo que o contrato não declara |
| — | — | 🔵 **A15 novo** | `userId` falsy degrada o escopo para a clínica inteira (falha ABERTA) |
| — | — | 🔵 **A16 novo** | o callback saneia a linha que ele mesmo acabou de gravar |
| — | — | 🔵 **A17 novo** | o `router.refresh()` do B4 é decidido por prosa, e erra 2 de 3 |
| — | — | 🔵 **A18 novo** | o `state` sobrevive ao saneamento para sempre no fluxo abandonado |

---

## 🟢 A6-R1 — fechado, e as duas metades foram medidas

**PoC própria, contra o banco de DEV**, escrita do zero e não derivada da
fixture do coder (o ponto do A6-R1 era justamente que a fixture concordava com
o defeito). Dois médicos na mesma clínica, sete formas de linha:

```
[1] callback do Dr. A (escopo userId=DR_A) -> saneadas: 1
    B_EM_VOO           status=PENDENTE  verifier="vrf-B_EM_VOO"   state=...  cred=PRESENTE
    A_EM_VOO           status=PENDENTE  verifier="vrf-A_EM_VOO"   state=...  cred=PRESENTE
    A_NOVA_ATIVA       status=ATIVA     verifier="vrf-A_NOVA..."  state=...  cred=PRESENTE
    A_VELHA_EXPIRADA   status=EXPIRADA  verifier=null             state=...  cred=null
    B_VELHA_EXPIRADA   status=EXPIRADA  verifier="vrf-B_VELHA..."            cred=PRESENTE
```

Uma linha saneada, e é exatamente a que devia: a `EXPIRADA` **do próprio Dr. A**.
A sessão em voo do colega ficou intacta nas três colunas, e a `EXPIRADA` do
colega **também** — o escopo por `userId` segura as duas.

Respondendo às quatro perguntas do coder, na ordem:

**(a) Deixa passar sessão que deveria sanear?** Duas formas, medidas:

```
[2] saneadas nesta passada: 0
    STATUS_DESCONHECIDO      cred=PRESENTE (token+CPF)   (status='REVOGADA', janela aberta)
    ATIVA_SUPERADA_24H       cred=PRESENTE (token+CPF)   (ATIVA, janela de 24 h, superada)
    ATIVA_RECEM_CONECTADA    cred=PRESENTE (token+CPF)   ← correto, é a sessão viva
```

- `ATIVA_SUPERADA_24H` é o **A13**, achado novo e 🟡 — ver abaixo.
- `STATUS_DESCONHECIDO` é latente: `status` é `String` sem enum no banco, e o
  predicado antigo (`!= 'ATIVA'`) cobria qualquer quarto valor. O novo cobre só
  `'EXPIRADA'`. Hoje existem três status e nenhum quarto; no dia em que
  aparecer um (`REVOGADA`, `SUBSTITUIDA`), ele nasce **invisível** para a
  faxina. É estreitamento consciente de cobertura e vale uma linha de
  comentário, não um achado.

**(b) Alcança alguma que não deveria?** Uma, e é o **A16** (🔵): a linha que o
próprio callback acabou de gravar, quando o PSC concede janela já vencida.

**(c) A `PENDENTE` abandonada de 15 min ainda é limpa pelo cron do dia
seguinte?** **Sim**, medido:

```
[4] agora                        -> verifier="vrf-PENDENTE_ABANDONADA"
    cron de amanhã (tenant-wide) -> saneadas: 5; verifier=null
                                    state="st-PENDENTE_ABANDONADA"  status=PENDENTE
```

O relógio cobre o abandono, como o comentário promete. ✅ E aqui aparece o
**A18**: o `state` sobrevive.

**(d) `expiresAt = null` fecha o A6-R3 sem abrir nada?** Fecha o A6-R3 — e abre
uma fresta que eu tinha proposto fechar e que foi retirada:

```
[5] SEM_JANELA_LEGADA        cred=APAGADA   ← o A6-R3, fechado
    SEM_JANELA_CRIADA_AGORA  cred=APAGADA   ← criada NESTE instante, saneada na hora
```

A minha proposta da 2ª rodada trazia `{ expiresAt: null, createdAt: { lt: agora
- 1h } }`; o que entrou foi `{ expiresAt: null }` puro. **Hoje é inalcançável** e
conferi o porquê no código, não por crença: `startSignatureAuth` é o **único**
`signatureSession.create` de toda a base (grep em `apps/`, `packages/`,
`scripts/`) e ele sempre grava `expiresAt` (`signature.ts:305`, janela de 15
min). Fica registrado como 🔵 latente, e a razão de eu insistir é específica: a
forma de falha dessa fresta — linha viva varrida na hora — é **letra por letra o
A6-R1**, que acabou de custar uma rodada inteira.

**Idempotência e a forma `'null'::jsonb`**: reconfirmadas.
`1ª passada: 1 | 2ª passada: 0`.

**A suíte de banco do coder**: `6 passed`, incluindo os dois casos que faltavam.

⚠️ Um resto 🔵 na bancada dele: a asserção de **contagem** (`expect(n).toBe(3)`)
saiu na reescrita, e é ela que sustentava a frase do docblock *"saneei 4
significa que havia 4, não que rodou 4 vezes"*. Hoje o `count` devolvido não é
afirmado por caso nenhum, e o caso "apaga token e verifier" roda **depois** de
outro que já executou o saneamento — passa sobre linhas que o caso anterior
saneou. Não invalida a cobertura do predicado; enfraquece a do número.

## 🟢 A1 — fechado, com uma ressalva medida sobre o número 30

**Quatro execuções da suíte inteira no mesmo commit, máquina descarregada:**

```
RUN 1  EXIT 0 · 97 files passed | 8 skipped · 999 passed | 64 skipped · 68,5 s
RUN 2  EXIT 0 · 97 files passed | 8 skipped · 999 passed | 64 skipped · 63,7 s
RUN 3  EXIT 0 · 97 files passed | 8 skipped · 999 passed | 64 skipped · 67,4 s
RUN 4  EXIT 0  (reporter json, para medir por caso)
```

O alternar de **6, 13 e 0 falhas** da 2ª rodada acabou. O determinismo que
faltava para qualquer gate certificar qualquer critério deste sprint **existe
agora**. A1 fecha.

⚠️ Uma divergência de número, para a próxima sessão não herdar a minha: o dono
mediu **988/988/988** e eu meço **999 passed | 64 skipped (1063)**. Não sei
explicar os 11 de diferença sem repetir a medição dele; registro em vez de
escolher um dos dois em silêncio.

**"30 s é o número certo, ou esconde teste lento de verdade?" — as duas coisas,
e medi cada metade.**

*O que 30 s comprou (por caso, execução com reporter json):*

```
casos: 999 · acima de 1000 ms: 30 · acima de 3000 ms: 10 · acima de 5000 ms: 7

 20509 ms  assinatura-travas-de-servidor.test.ts  :: 🔴 mock ⇒ modoTeste true
 20504 ms  assinatura-start-auth-pkce.test.ts     :: 🔴 o desafio é o SHA-256 do verifier
 18489 ms  assinatura-share-sem-validade.test.ts  :: 🔴 documento de mock no escopo
 18167 ms  assinatura-mensagem-sem-saldo.test.ts  :: 🔴 sem crédito pela action
 11257 ms  assinatura-escolha-do-adapter.test.ts  :: 🔴 NODE_ENV=production sem adapter
  9535 ms  tools-estaticos.test.ts
  5349 ms  scribe-worker-retry.test.ts
```

*E a variância do mesmo par de casos, isolado, duas execuções seguidas:*

```
execução 1 | maior: 4119 ms | acima de 5 s: 0
execução 2 | maior: 9724 ms | acima de 5 s: 2   ← 2,4× de uma execução para a outra
```

**O que isso decide, e é uma ressalva, não uma reprovação:**

1. ✅ O teto **resolve o sintoma**. 4/4 verdes é o dado que importa e ele é
   inequívoco.
2. ⚠️ **O número 30 não vem de um limite, vem de uma amostra.** O pior caso que
   observei é **20,5 s** — margem de **1,46×** — sobre uma grandeza que eu medi
   variando **4,1 → 20,5 s (5×)** conforme a contenção. Isso é um teto maior
   sobre a mesma distribuição sem freio, não um teto derivado dela. Numa
   máquina de CI mais lenta, ou com um segundo gate rodando ao lado, os 20,5 s
   passam de 30 sem nada ter mudado no código.
3. ⛔ **E ele esconde teste lento, sim** — e o próprio arquivo diz que não
   deveria: *"Isto NÃO é licença para teste lento… caso que demora 30 s de
   verdade é caso mal escrito"*. Sete casos hoje passam do teto ANTIGO, dois
   deles por 4×, e **nada reporta isso**. Não há `slowTestThreshold`, não há
   asserção de CI. É a regra escrita sem guarda executável — a família que este
   sprint já visitou no A2, no B4 e no B6.
4. A causa mecânica é conhecida e é **carga repetida**, não execução: esses
   arquivos fazem `vi.resetModules()` + `await import()` **por caso**, então
   cada caso repaga o grafo de 7735 ms. Consequência prática: **quanto mais
   casos o time acrescentar a esses arquivos, mais perto do teto eles chegam** —
   e o próximo estouro vai parecer aleatório de novo.

**Endurecimento sugerido** (🔵, não bloqueia): aquecer o grafo uma vez por
arquivo em `beforeAll` e ligar `slowTestThreshold`, para o teto de 30 s ser rede
de segurança em vez de orçamento de rotina.

ℹ️ O `hookTimeout: 30_000` entrou junto e não foi citado no pedido. É coerente
(os `beforeAll` pagam o mesmo grafo) e não afrouxa nada que o `testTimeout` já
não tenha afrouxado.

## 🟢 A2 — fechado, e a trava é executável (mutação medida)

**Mutação aplicada e revertida** em `apps/web/lib/signature.ts` — troquei o
`Promise.race` por `await port.listarPscs()` direto:

```
× o fornecedor LENTO não pendura a página > 🔴 `/psc-info` que nunca responde
  cai na emergência dentro do prazo @spec:AC-2.2.4        30062 ms
Tests  1 failed | 14 passed (15)
```

**Apagar o deadline agora REPROVA.** O resto que eu apontei na 2ª rodada —
*"nada testa o prazo; apagar o `Promise.race` deixa a suíte inteira verde"* —
está pago. Fecha.

⚠️ Duas observações que não mudam o veredito: a trava reprova por **timeout**
(30062 ms) e não por asserção, então a mensagem de falha diz "o caso estourou o
tempo", não "o deadline sumiu" — quem ler o vermelho daqui a seis meses vai
suspeitar do A1 antes de suspeitar do produto. E ela custa 30 s de CI para
reprovar. Ambos 🔵, ambos resolvidos por um `expect` sobre o relógio em vez de
depender do teto do runner.

⚠️ Continua valendo o resto da 2ª rodada: `Promise.race` solta o **nosso**
await, não a requisição. Sem `AbortSignal`, a conexão com o PSC segue aberta. A
página está protegida; a instância serverless não.

## 🟢 A11 — fechado, e o corpo de provedor NÃO vaza

Conferido nos dois ramos:

- **Erro NOSSO** (`ehConfiguracao`, casado por
  `error.message.includes("CERTILLION_CLIENT_ID")`): loga a mensagem completa.
  É texto do nosso `throw` em `buildSignature` (`signature.ts:36-38`) e não
  carrega segredo — cita os NOMES das envs, nunca os valores.
- **Erro de TERCEIRO**: cai no `else` e sai reduzido a `error.name`. **Nenhum
  caminho leva corpo de provedor ao log.** Percorri os que existem:
  - `throwFromStatus` monta `` `${fallbackMessage} (HTTP ${status}, código
    ${code})` `` — mensagem nossa e `code` numérico (a 1ª rodada já conferiu, e
    continua valendo);
  - `res.clone().json()` em `listarPscs` (`certillion-signature.ts:231`) é
    **desprotegido**: uma resposta não-JSON (página de WAF, 502 de CDN, corpo
    vazio) lança `SyntaxError` cuja mensagem, no Node, **cita um trecho do
    corpo**. Esse erro cai no `else` e sai como `"SyntaxError"`. ✅ O envelope
    segurou justamente o caso que eu fui procurar para quebrá-lo;
  - `fetch failed` sai como `"TypeError"`; o endereço mora no `cause`, que não
    é lido.

Para o discriminador virar porta, o fornecedor teria de emitir a string
`CERTILLION_CLIENT_ID` no corpo dele — e o **nome** da env nunca viaja até lá
(só o valor do `client_id`, e no corpo do POST). Não é caminho.

✅ E existe guarda: o caso novo afirma `/SEM credencial/i` **e**
`/CERTILLION_CLIENT_ID/`, então mexer no texto do `throw` sem ajustar o
discriminador reprova. A regra e a trava estão do mesmo lado desta vez.

🔵 Resto de estilo, sem ação pedida: discriminar por **substring de mensagem** é
mais frágil do que discriminar por **tipo**. Uma `ConfiguracaoAusenteError` no
`buildSignature` tornaria o ramo estrutural em vez de textual.

---

## 🟡 A13 (NOVO) — reconectar NÃO saneia a sessão anterior enquanto a janela dela estiver aberta

**Onde**: `packages/db/src/sanitizar-sessoes-de-assinatura.ts:95-106` (o
predicado) · `apps/web/app/api/assinatura/callback/route.ts:110-114` (o
comentário que promete o contrário) · `apps/web/lib/actions/signature.ts:297`
(o `deleteMany` que só alcança `PENDENTE`).

**Começo pela minha própria correção**: na 2ª rodada eu escrevi *"A6 retenção
fechada"*. **Estava errado**, e a PoC desta rodada mostra onde:

```
[2] saneadas nesta passada: 0
    ATIVA_SUPERADA_24H   cred=PRESENTE (token+CPF)   verifier="vrf-..."
```

Uma sessão `ATIVA` com janela ainda aberta não casa nenhum dos três ramos —
nem antes (`status != 'ATIVA'`) nem agora. Não é regressão deste commit; é um
buraco que **os dois predicados sempre tiveram** e que eu declarei fechado sem
medir.

**A cadeia, lida no código:**

1. `startSignatureAuth` apaga só as `PENDENTE`
   (`deleteMany({ userId, status: "PENDENTE" })`, `signature.ts:297-299`). A
   `ATIVA` anterior **fica**.
2. O callback grava a nova como `ATIVA` e chama a faxina — que, escopada ao
   médico, **não alcança** a velha porque a janela dela está no futuro.
3. `EXPIRADA` só é escrito em dois lugares (`signature.ts:436` e `:617`), e os
   dois só rodam quando o médico **tenta assinar** e a sessão já morreu. Quem
   reconectou e não tentou assinar com a velha nunca dispara isso.
4. Resultado: linhas `ATIVA` **acumulam** por médico, cada uma guardando
   `credential` = **access token do PSC + CPF** (`SignatureCredentialSchema`),
   até a janela própria de cada uma vencer — que o docblock da coluna
   `grantedSec` descreve como podendo chegar a **24 h** no RemoteID.

**O comentário do callback afirma o contrário, com todas as letras**
(`route.ts:113-114`):

> *"Reconectar é exatamente o momento em que a sessão velha deixa de ter
> qualquer uso: o token dela está morto e o CPF já está na nova."*

O token dela **não** está morto: ele é válido no PSC pelo tempo que o PSC
concedeu, e a nossa linha o guarda até lá. É a família *"o comentário promete o
que o código não faz"*, na mesma função onde o A6-R2 já registrou uma
justificativa que não se sustentava.

**Como eu exploraria em uma frase**: eu não exploro — mas o médico que
reconecta **porque desconfiou do certificado** (ou porque trocou de PSC) tem
todo o direito de acreditar que a credencial antiga saiu do nosso banco, e ela
não saiu; ela fica lá, utilizável, pelo resto da janela.

**Severidade 🟡 e não 🔴**, e digo por quê para não inflar: nada vazou, o RLS
está de pé, o token expira sozinho na ponta do PSC, e o CPF já está na linha
nova de qualquer forma. O que existe é uma cópia a mais de uma credencial viva,
com prazo herdado do fornecedor em vez de decidido por nós — e uma promessa
escrita no código que não corresponde.

**Correção proposta** (não aplicada) — quem reconecta encerra o anterior, no
mesmo `withTenant` que grava o novo:

```ts
/* Antes de gravar a nova credencial: reconectar ENCERRA o que veio antes.
   Sem isto, a faxina não alcança a sessão velha enquanto a janela dela
   estiver aberta — e ela guarda access token + CPF. */
await tx.signatureSession.updateMany({
  where: { userId: auth.user.id, status: "ATIVA", id: { not: session.id } },
  data: { status: "EXPIRADA" },
});
```

Com isso a faxina que roda logo abaixo (`route.ts:122`) passa a alcançá-las
pelo ramo `{ status: "EXPIRADA" }`, e o comentário volta a ser verdade.

⚠️ **O caso que falta no teste de banco**, com as mesmas expressões da guarda:
uma `ATIVA` de janela aberta do MESMO médico **é** saneada quando ele reconecta,
e a recém-gravada **não** é. Sem o segundo, "saneia a velha" passaria num código
que saneia tudo.

🙋 **O prazo continua sendo decisão sua** (a mesma da 2ª rodada, A6): se a
resposta for "a cópia velha pode ficar até vencer", isto vira `D*` com data e
dono, e eu tiro o 🟡. Não aceito o risco em seu nome.

---

## 🟡 A14 (NOVO) — o `registro.json` ganhou um campo que o contrato não declara

**Onde**: `apps/web/lib/clinical-export.ts:274` (o campo novo) ·
`packages/contracts/src/clinical-export.ts:93-102` (`ExportedDocumentSchema`,
**sem** o campo) · `:33` (`CLINICAL_EXPORT_SCHEMA_VERSION`, inalterada) ·
`packages/core/src/fhir/bundle.ts:138` (o consumidor que o comentário nomeia).

**Primeiro, o que o gate perguntou, e as duas respostas são boas:**

- **O campo vaza algo?** **Não.** `signatureAdapter` é `"certillion" | "mock" |
  null` — sem PII, sem segredo, sem identificador interno. E incluí-lo é a
  coisa **certa**: um manifesto de portabilidade que escreve
  `signatureStatus: "ASSINADO"` sobre uma assinatura de teste é dado errado, e
  o paciente que recebe o pacote é quem menos tem como descobrir isso. Concordo
  com o B3 e com a aprovação do dono.
- **Quebra consumidor existente?** Nenhum **hoje**, e conferi:
  `ClinicalExportSchema` **nunca é chamado** — grep em todo o repositório
  devolve só a definição (`:161`) e o `z.infer` (`:185`). Nada faz `.parse()`
  no manifesto, então o campo sobrevive até o arquivo.

**O achado é o descasamento, e ele tem três dentes:**

1. **O tipo não enxerga o campo.** `ClinicalExport = z.infer<typeof
   ClinicalExportSchema>`, e `ExportedDocumentSchema` não o declara. Logo
   `toFhirBundle(registro: ClinicalExport)` — **exatamente o consumidor que o
   comentário novo invoca como justificativa** (*"este mesmo caminho vira FHIR
   no Épico 27, onde um consumidor automático tentaria resolver a assinatura de
   verdade"*) — **não consegue ler o campo** sem repetir o cast. O benefício
   declarado da mudança não é entregue por ela.
2. **O contrato publicado passou a discordar do arquivo.** `schemaVersion`
   continua `zyma-clinical-export/1` e o arquivo agora tem uma chave a mais.
   Consumidor leniente: tudo bem. Consumidor estrito
   (`additionalProperties: false`, `z.strict()`): quebra. E qualquer pipeline
   que **passe pelo nosso próprio schema** perde o campo em silêncio — o
   `.strip()` do Zod é o padrão.
3. **O cast é a razão de nada ter avisado.** `(d as { signatureAdapter?: string
   | null })` desliga o compilador no ponto exato onde ele teria dito "esse
   campo não existe no `ClinicalExport`". Hoje o valor **existe em runtime** —
   conferi: `tx.document.findMany({ where: { patientId }, orderBy })`
   (`clinical-export.ts:52-55`) **não tem `select`**, então a linha inteira vem
   e a coluna está lá. É por sorte de forma da query, não por garantia.

⛔ **E esta é a SEGUNDA rodada seguida com o mesmo cast.** Na 2ª eu registrei
`(d as { signatureAdapter?: string | null })` em `share.ts:302` como "um cheiro,
não um achado". Agora ele reapareceu num caminho de **exportação de dado
clínico**. Pela regra de recorrência, para de ser cheiro e vira sistema.

**Correção proposta** (não aplicada), nesta ordem:

```ts
// 1. packages/contracts/src/clinical-export.ts — o contrato primeiro.
export const ExportedDocumentSchema = z.object({
  /* … os campos atuais … */
  /** Adapter que produziu a assinatura. `null` = documento anterior à
      migration do sprint 2, e lê-se "não sabemos" — nunca "certillion". */
  signatureAdapter: z.enum(["certillion", "mock"]).nullable(),
  file: z.string().nullable(),
});
```

```ts
// 2. apps/web/lib/clinical-export.ts — sem cast, com o compilador ligado.
signatureAdapter: d.signatureAdapter ?? null,
```

E **decidir o `schemaVersion`** — é a parte que é sua: campo acrescentado a um
manifesto versionado ou (a) sobe para `zyma-clinical-export/2`, ou (b) fica em
`/1` com a regra "campos podem ser acrescentados, nunca removidos nem
retipados" escrita no contrato. As duas são defensáveis; nenhuma pode ficar
implícita, porque o consumidor do Épico 27 vai ler isso como promessa.

⚠️ **O caso que falta**, com as mesmas expressões da guarda: um documento
assinado pelo mock produz `signatureAdapter: "mock"` no `registro.json`, e um
documento anterior à migration produz `null`. Hoje **nenhum caso** cobre o
campo no manifesto — apagar a linha inteira deixa a suíte verde.

**Recorrência vira guarda** (🔵, para o rollup): um `no-restricted-syntax` do
ESLint contra `as { … }` aplicado a linha de Prisma, ou simplesmente regenerar o
client e proibir o cast em revisão. Dois casos em duas rodadas é padrão, não
coincidência.

---

## Os quatro 🔵 novos

### 🔵 A15 — `sanitizarSessoesDeAssinatura` falha ABERTA num `userId` falsy

**Onde**: `packages/db/src/sanitizar-sessoes-de-assinatura.ts:77` —
`...(opcoes.userId ? { userId: opcoes.userId } : {})`.

**Medido:**

```
[7] saneadas com userId="": 1; a sessão do colega: ALCANÇADA
```

Um `userId` vazio some com o filtro e a chamada vira **tenant-wide** — a
varredura da clínica inteira, que é precisamente o A6-R1. Hoje **inalcançável**
(`auth.user.id` é cuid do Better Auth, nunca `""`), e por isso é 🔵.

O que me incomoda é a **direção da falha**: o escopo mais largo é o *default*
silencioso, e o mais estreito depende de um valor ser verdadeiro. Num helper
cuja última regressão foi exatamente "varreu mais gente do que devia", a falha
devia ser fechada.

**Correção proposta** (não aplicada) — o escopo vira declaração, não inferência:

```ts
opcoes: { escopo: "clinica" } | { escopo: "medico"; userId: string },
```

Assim o cron **declara** que quer a clínica inteira e o callback **não pode**
esquecer o `userId` — o compilador cobra. Enquanto isso não valer a pena, um
`if (opcoes.userId === "") throw` já tira a degradação silenciosa.

### 🔵 A16 — o callback saneia a linha que ele mesmo acabou de gravar

**Onde**: `apps/web/app/api/assinatura/callback/route.ts:89-92` e `:122`.

**Medido:**

```
[3] (PSC que concede janela já vencida)
    saneadas: 2 -> a credencial recém-gravada: APAGADA na mesma transação
```

`route.ts:89` **antecipa** a entrada (*"um PSC que devolva janela já vencida
grava 0, não um negativo"*), mas não a consequência: com `expiresAt` no
passado, a faxina de `:122` casa `{ expiresAt: { lt: agora } }` sobre a própria
linha e apaga a credencial recém-escrita — dentro da mesma transação. O médico
é redirecionado para `?assinatura=conectada` sobre uma sessão sem credencial.

**Por que 🔵 e não mais**: o resultado é *seguro* (a linha seria inútil de
qualquer forma — `getSignatureState` exige `expiresAt > agora`), e a única
vítima é o diagnóstico: a tela diz "conectada" e o médico descobre no primeiro
clique em assinar. Registro porque o `count` devolvido também passa a mentir, e
porque o comentário que trata desse input não menciona o efeito.

### 🔵 A17 — o `router.refresh()` do B4 é decidido por prosa, e erra 2 de 3

**Onde**: `apps/web/components/scribe/signature-panel.tsx:159` —
`/sess[ãa]o do certificado expirou|conecte o certificado/i.test(erro)`.

**Medido, contra as frases reais de `friendlySignatureError`:**

```
REFRESH   <- A sessão do certificado expirou. Conecte o certificado novamente.
sem nada  <- Conecte seu certificado digital antes de assinar.
sem nada  <- Reconecte seu certificado digital para assinar.
sem nada  <- A assinatura foi negada no aplicativo do certificado (PIN/push).
sem nada  <- Não foi possível concluir a assinatura agora. …
```

As duas do meio **também** significam "você não está conectado" e **não**
recarregam — então o painel continua anunciando **"Conectado até HH:mm"**, que é
literalmente o sintoma do B4 que a função foi escrita para matar. E são os dois
caminhos que o **próprio conserto do A6 torna mais prováveis**: sessão saneada
ou credencial de formato antigo caem em `!session?.credential`
(`signature.ts:370-378`) → *"Conecte seu certificado digital antes de assinar."*

⚠️ E a decisão de controle de fluxo depende de **copy**: a frase mora em
`friendlySignatureError` e pode ser reescrita por qualquer ajuste de texto, o
que desliga o `refresh()` sem reprovar nada (o caso existente afirma só a frase
exata do ramo que funciona).

**Correção proposta** (não aplicada): o servidor já **sabe** que a sessão morreu
— `signature.auth_expired` é `DomainError` com `code`. Devolver esse código no
`ActionResult` e ramificar por ele em vez de por prosa. Vizinho direto do B6, e
o mesmo remédio.

### 🔵 A18 — o `state` sobrevive ao saneamento, para sempre

**Onde**: `packages/db/src/sanitizar-sessoes-de-assinatura.ts:112` —
`data: { credential: Prisma.DbNull, codeVerifier: null }`.

**Medido** (cron do dia seguinte sobre a `PENDENTE` abandonada):

```
verifier=null   state="st-PENDENTE_ABANDONADA"   status=PENDENTE
```

O nonce anti-CSRF fica na linha indefinidamente, e o docblock do helper
inventaria o que permanece — *"`provider`, `status`, `expiresAt`, `lifetimeSec`,
`grantedSec`, as datas"* — **sem citar o `state`**. Não é exploração (a linha
está vencida, o dono continua checado, e a coluna tem índice mas não é segredo
que abra nada), mas um inventário que omite um item é o tipo de frase que a
próxima sessão vai citar como se fosse completa. Ou o `state` entra na lista de
apagados, ou entra na lista de "o que fica" — não pode ficar fora das duas.

---

## O mutante `adapterEmUso` — contesto o rótulo, mas NÃO achei caminho em produção

O coder declarou EQUIVALENTE trocar `signatureProviders.certillion` pela env
crua, com o argumento de que `buildSignature()` roda antes (383/569 contra
406/587) e lança sem credencial, tornando inalcançável a combinação que separa
as duas leituras.

**Comecei pela parte em que ele está certo, e ele está**: percorri os dois — e
únicos — chamadores de `adapterEmUso()` (`signature.ts:418` e `:599`). Nos dois,
`buildSignature()` é avaliado como argumento de `assinarPdf` antes da escrita
(`:395`, `:581`) e **lança** com `SIGNATURE_ADAPTER=certillion` e credencial
ausente, indo direto ao `catch`. A combinação "env=certillion + credencial
ausente" **não** chega à coluna. **Não achei caminho alcançável em produção.**

**Mas o rótulo "mutante EQUIVALENTE" está errado, e provei por execução.** As
duas expressões não leem a mesma coisa em momentos diferentes — elas leem em
**relógios diferentes**:

- `signatureProviders` é um **const de módulo** (`lib/signature.ts:26-31`),
  congelado na primeira carga;
- `buildSignature()` lê `process.env` **na hora da chamada**.

PoC executada (`vi.stubEnv` + `await import`, o harness do próprio projeto):

```
=== PoC adapterEmUso ===
  signatureProviders.certillion (congelado na carga): true
  process.env.SIGNATURE_ADAPTER (na chamada)        : mock
  QUEM ASSINOU DE VERDADE (buildSignature na hora)  : mock
  COLUNA gravada pelo código ATUAL                  : certillion
  COLUNA que o MUTANTE (env crua) gravaria          : mock
  >>> os dois leitores DIVERGEM? SIM
  >>> quem MENTE sobre quem assinou?  o código ATUAL
```

O `MockSignatureAdapter` assinou, e a coluna durável recebeu `"certillion"` —
**a mentira L3, produzida pela expressão escolhida para impedi-la**. O mutante
escreveria a verdade.

**Três consequências, e nenhuma delas é "aplique o mutante":**

1. **A palavra certa é "inalcançável em produção hoje", não "equivalente".** A
   diferença não é preciosismo: *equivalente* diz à próxima sessão "não vale
   olhar"; *inalcançável hoje* diz "reconfira quando a premissa se mexer". Um
   teste **distingue** as duas leituras — logo elas não são equivalentes, e um
   `mutation score` que as trate como tal está medindo errado.
2. **A premissa que o docblock nomeia é a errada.** Não é a **ORDEM** que
   protege: sob qualquer ordem a escrita não acontece, porque o `throw` aborta
   antes. O que protege é **que `buildSignature()` lance**. E este mesmo commit
   moveu `buildSignature()` para dentro de um `try` em `listarPscsDisponiveis`
   (`signature.ts:106-107`) exatamente para que ele **pare de derrubar** um
   chamador. A garantia real está a um refactor desse mesmo tipo de distância,
   e o argumento da ordem não avisaria ninguém.
3. **O certo não é nenhuma das duas leituras.** A coluna deve registrar **quem
   assinou**, e essa verdade já está na mão: `assinarPdf({ port:
   buildSignature() })` tem a porta. Derivar dela mata o mutante trivialmente e
   elimina a classe:

```ts
/* O adapter gravado é o do OBJETO que assinou, não o de uma env lida noutro
   momento. Assim a coluna não depende de ordem nem de const de carga. */
const port = buildSignature();
const { signedPdf, signatureId, signedAt } = await assinarPdf({ port, … });
// …
signatureAdapter: port instanceof CertillionSignatureAdapter ? "certillion" : "mock",
```

Enquanto isso não valer a pena, a escolha atual **continua sendo a certa** — só
peço que o comentário troque "mutante EQUIVALENTE" por "divergência
inalcançável em produção hoje, porque `buildSignature()` lança".

## As superfícies que mudaram e passaram sem achado

- **`aviso-modo-teste.tsx`, `documents-list.tsx`, `documents-panel.tsx`** — a
  copy do aviso de modo teste virou constante única em `@repo/contracts`
  (`AVISO_DOWNLOAD_SEM_VALIDADE`). Texto estático, sem interpolação, sem dado
  do usuário. ✅ E é endurecimento real: quatro cópias manuais da mesma frase
  eram quatro chances de uma superfície ficar para trás.
- **`mensagemSemCreditoNoPsc`** — passou de `provider && provider.trim()` para
  `Object.hasOwn(PSC_LABELS, provider)`. Além de consertar a frase quebrada,
  **fecha o alcance de cadeia de protótipo pela porta certa**: `hasOwn` recusa
  `__proto__`, `constructor` e `toString` antes do índice. ✅ Melhora sobre o
  que a 1ª rodada mediu.
- **`pscOptionLabel(provider ?? "")` no painel** (`signature-panel.tsx:228`) —
  substituiu `pscLabel`. É o **A8 ficando alcançável**: onde o `pscLabel`
  mapeava desconhecido para uma constante nossa, o `pscOptionLabel` de um
  argumento devolve o **código verbatim** do banco. **Não é vulnerabilidade**:
  o valor entra por `StartSignatureAuthSchema.pscName` = `PscProviderSchema`
  (`^[A-Z0-9_]+$`, `contracts/signature.ts:357`), a lista do `/psc-info` passa
  pelo mesmo filtro desde o conserto do A3, e o React escapa. Fica 🔵 com a
  observação de que a única camada entre uma string de terceiro e o DOM passou
  a ser **um** regex.
- **`tratarFalhaDeAssinatura`** — ver A17.
- **`getSignatureState` e as travas do share** — os casos novos afirmam o
  `where` que a action **monta** em vez de reimplementá-lo, que é a disciplina
  certa depois do "fixture escrita a partir da crença do código". ✅

## O que NÃO deu para exercitar (3ª rodada)

Digo o que não foi medido, em vez de deixar a omissão parecer aprovação.

1. **A API real da Certillion** — segue proibida pelo escopo e segue certo.
   Tudo por `fetch`/adapter injetado. O `expires_in` real e o comportamento do
   PSC diante de `code` repetido continuam não verificados.
2. **A corrida real de dois callbacks** (A7 e o A12) — analisada por leitura;
   não montei duas transações concorrentes contra o Postgres. O A12 continua
   🔵 em parte por isso: a fragilidade é estrutural e demonstrável, a
   frequência não.
3. **`pnpm build`** — não rodei. É a B423 e não é deste gate.
4. **O teto de 30 s sob CONTENÇÃO real de CI** — medi numa máquina só. A
   ressalva do A1 é extrapolação fundamentada nas amostras (4,1 → 20,5 s), não
   medição em runner de CI.
5. **Fluxo ponta a ponta com certificado real** — segue adiado pela **D60**.
6. **`SameSite` efetivo do cookie na volta do PSC** — continua não medido pela
   terceira rodada seguida, e continua barato. **É o item que eu levaria para o
   go-live antes de qualquer 🔵 desta lista**: se o cookie for `Strict`, o
   médico volta do PSC direto para `/login` e a autorização dele queima — o
   mesmo sintoma caro do A6-R1, por outra causa, e nenhum teste desta suíte o
   alcança.

## Observação de processo

Nenhuma outra sessão escreveu na árvore durante esta auditoria: o gate paralelo
rodou em `git worktree` isolado (`.claude/worktrees/gate-feat-s2-r3`, detached
em `e54f16d`). É a regra que a 1ª rodada pediu, aplicada — e o custo que a 1ª
rodada mediu (achado atribuído à sessão errada, linhas renumeradas no meio do
relatório) não reapareceu.

Mutações e PoCs desta rodada, todas revertidas e conferidas:

- `apps/web/lib/signature.ts` — `Promise.race` removido, medido, `git checkout`;
- `apps/web/test/zz-poc-adapter-r3.test.ts` — criado, medido, removido;
- `packages/db/poc-auditoria-r3.mts` — criado, medido, removido (e as 14 linhas
  que ele semeou no banco de dev foram apagadas: `sobraram 0`).

`git status --short` vazio no fim.

---

# RETESTE — 4ª rodada (25/08/2026)

- **Commit auditado**: `38b49bc`. (1ª rodada: `32d05f7` · 2ª: `7523b91` · 3ª:
  `e54f16d`.)
- ⚠️ **A aprovação 🟢 da 3ª rodada não vale mais para esta árvore** — e o
  usuário fez o certo em dizê-lo. O commit `38b49bc` **reescreveu o predicado
  que eu tinha acabado de aprovar**. Aprovação é sobre um commit, nunca sobre
  um arquivo.
- **Relógio da máquina nas medições**: `2026-08-26T13:17–13:21Z` (a data da
  seção segue a sessão do sprint; a do relógio fica aqui para o registro não
  mentir).
- **`git status` no início e no fim**: limpo nas duas pontas.
- **Método**: ataque **do zero** ao predicado novo, e não conferência do relato
  do coder. As rodadas 1 a 3 **não são reescritas**.

## Veredito da 4ª rodada

> **🟢 APROVADO para fechamento. Zero 🔴.**
>
> O predicado novo **resistiu à matriz inteira** que montei contra o Postgres —
> 14 formas de linha, incluindo as duas que o `qa-tester` achou (C6) e as duas
> que eu tinha achado (A6-R1, A6-R3). Não achei forma viva que ele alcance nem
> forma morta que ele deixe escapar.

Fica **1 🟡 novo (A19)** — segredo que o código **afirma** apagar e não apaga —
e **1 🟡 novo (A20)** de trava ausente. Nenhum dos dois é explorável e nenhum
bloqueia: pela minha régua, 🔴 bloqueia e 🟡 não.

**Resumo executivo para o dono (5 linhas):**

1. A limpeza automática das sessões de certificado foi **reescrita e está
   certa**. Testei 14 situações diferentes contra o banco: o médico que está no
   aplicativo do certificado neste instante não é tocado, e nenhuma sessão
   morta escapa mais guardando token e CPF.
2. A regra de apagar de vez depois de 12 meses **não consegue apagar nada que
   ainda tenha segredo** — provei tentando. A trava funciona.
3. **Um ponto para consertar sem pressa**: quando o provedor recusa uma
   assinatura por sessão vencida, o código *pretende* apagar o token do médico
   na hora, mas por um detalhe de escrita ele **não apaga**. A faxina diária
   pega no dia seguinte, então a exposição é de horas, não permanente.
4. A rotina que apaga linhas antigas **não tem teste nenhum**. Ela apaga
   registro de auditoria e é irreversível — é a única operação destrutiva do
   sprint sem alarme próprio.
5. A dúvida do cookie na volta do provedor, aberta desde a 1ª rodada, **está
   respondida e a resposta é boa**: o médico volta logado.

## Estado de cada achado

| # | 3ª rodada | Agora | Uma linha |
|---|---|---|---|
| A1 | 🟢 fechado | 🟢 **reconferido** | `npx vitest run` no `apps/web`: **exit 0**, 1003 passed · 64 skipped · 0 falhas |
| A2 | 🟢 | 🟢 | sem mudança no commit |
| A3 | 🟢 | 🟢 | e é ela que segura o A8 — ver abaixo |
| A4 | 🟢 | 🟢 | sem mudança |
| A5 | 🔵 | 🔵 | sem mudança |
| A6-R1 | 🟢 | 🟢 **fechado, remedido no predicado NOVO** | `PENDENTE_EM_VOO` e `COLEGA_EM_VOO` intactos nas duas passadas |
| A6-R2 (=A12) | 🔵 | 🔵 **aberto — e MELHOROU, não piorou** | a faxina segue sem `.catch`, mas o escopo por médico encolheu a pegada de lock |
| A6-R3 | 🟢 | 🟢 **fechado, e agora por RAMO PRÓPRIO** | o SQL confirma: `expiresAt IS NULL OR NOT(...)` |
| A7 | 🔵 | 🔵 | sem mudança |
| A8 | 🔵 alcançável | 🔵 **alcançável e INÓCUO — baixei o risco, não a severidade** | o A3 constrange o valor a `^[A-Z0-9_]{1,60}$` antes do DOM |
| A9 | 🔵 | 🔵 | sem mudança |
| A10 | 🔵 | 🔵 | lockfile intocado |
| A11 | 🟢 | 🟢 | sem mudança |
| A13 | 🟡 | 🟡 **aberto por DECISÃO, não por defeito** | o predicado novo é honesto: sessão superada ainda é usável, então não é saneada |
| A14 | 🟡 | 🟢 **fechado** | contrato declara o campo, produtor emite de verdade, regra de evolução escrita |
| A15 | 🔵 | 🟢 **fechado por TIPO** | união discriminada; os 2 call sites declaram, o `tsc` cobra |
| A16 | 🔵 | 🟢 **fechado** | recusa antes de qualquer escrita; linha consistente, sem replay |
| A17 | 🔵 | 🟢 **fechado** | decide por `code`, não por frase |
| A18 | 🔵 | 🔵 **aberto** | o `state` continua sobrevivendo ao saneamento |
| — | — | 🟡 **A19 novo** | `credential: undefined` **não apaga** o token no 401 — e o comentário afirma que apaga |
| — | — | 🟡 **A20 novo** | `apagarSessoesDeAssinaturaVelhas` é destrutivo e **não tem teste nenhum** |
| — | — | 🔵 **A21 novo** | o ramo `expiresAt IS NULL` não tem guarda de idade |
| — | — | 🔵 **A22 novo** | o cron ganhou uma 2ª chamada por clínica sem `try/catch` — uma clínica derruba a passada inteira |
| — | — | 🟢 **SameSite** | medido no pacote instalado: `lax`. A leitura do usuário está certa e **basta** |

---

## 🟢 O PREDICADO NOVO — atacado do zero, e ele aguenta

**Não conferi o raciocínio do coder: reescrevi a matriz.** PoC própria contra o
banco de DEV, 14 formas de linha, dois médicos na mesma clínica, dados
sintéticos, tudo apagado no fim.

**Primeiro, o SQL que o Prisma realmente gera** — porque `NOT: { a, b }` tem
duas traduções plausíveis e a errada (`NOT a AND NOT b`) deixaria toda sessão
`ATIVA` vencida guardando token para sempre. Capturado com `log: ["query"]`:

```sql
UPDATE "SignatureSession" SET "credential"=$1, "codeVerifier"=$2, "updatedAt"=$3
WHERE ("userId" = $4
  AND ("expiresAt" IS NULL OR (NOT ("status" IN ($5,$6) AND "expiresAt" > $7)))
  AND ("credential" IS NOT NULL OR "codeVerifier" IS NOT NULL))
```

✅ É `NOT (a AND b)` — a tradução certa, **medida e não deduzida**. E o ramo
nulo aparece como `OR` de topo, exatamente como o comentário promete.

**A matriz, escopo `medico` (o do callback):**

```
ATIVA_VIVA               cred=PRESENTE  vrf=null          ← INTACTA ✅ (viva)
PENDENTE_EM_VOO          cred=null      vrf=vrf-em-voo    ← INTACTA ✅ (em voo)
COLEGA_EM_VOO            cred=null      vrf=vrf-colega    ← INTACTA ✅ (A6-R1)
COLEGA_VENCIDA           cred=PRESENTE  vrf=null          ← INTACTA ✅ (fora do escopo)
ATIVA_VENCIDA            cred=NULL      vrf=null          ← saneada ✅
PENDENTE_VENCIDA         cred=NULL      vrf=null          ← saneada ✅
EXPIRADA_JANELA_FUTURA   cred=NULL      vrf=null          ← saneada ✅ (C6, furo 2)
EXPIRADA_VENCIDA         cred=NULL      vrf=null          ← saneada ✅
REVOGADA_JANELA_ABERTA   cred=NULL      vrf=null          ← saneada ✅ (C6, furo 1)
STATUS_INVENTADO         cred=NULL      vrf=null          ← saneada ✅ (status que ninguém criou)
ATIVA_SEM_JANELA         cred=NULL      vrf=null          ← saneada ✅ (A6-R3)
PENDENTE_SEM_JANELA      cred=NULL      vrf=null          ← saneada ✅ (ver A21)
ativa_minuscula          cred=NULL      vrf=null          ← saneada ✅ (String, não enum: 'ativa' ≠ 'ATIVA')
CRED_JSON_NULL           cred=NULL      vrf=null          ← saneada ✅ ('null'::jsonb vira SQL NULL)

SANEADAS (escopo medico): 10
2ª passada (idempotência): 0
passada CLINICA-INTEIRA depois: 1   ← só a COLEGA_VENCIDA, exatamente
```

**As três perguntas do usuário, respondidas por medição:**

1. **Alcança tudo que deve?** Sim. As duas formas do C6 (`REVOGADA` com janela
   aberta, `EXPIRADA` com janela futura) caem, e `STATUS_INVENTADO` mostra por
   que a forma por negação era a certa: ela cobre **status que ainda não
   existem**. A observação que eu tinha registrado na 3ª rodada como "latente,
   vale uma linha de comentário" (`STATUS_DESCONHECIDO`) está **fechada por
   construção** — o coder resolveu a classe, não o caso.
2. **Deixa alguma viva/em voo escapar?** Não. As três que deviam sobreviver
   sobreviveram, incluindo a do colega — que era a A6-R1.
3. **O ramo nulo abre algo?** Abre uma fresta teórica e só ela: ver **A21**.
   Não abre nada de exposição.

⚠️ **E a lógica de três valores está certa pela razão certa.** O usuário
descobriu o ramo nulo porque o caso `SEM_JANELA` reprovou — isto é, a trava
achou o defeito antes do gate. Confirmo a explicação: `NOT (TRUE AND NULL)` é
`NULL`, e linha que avalia `NULL` não entra no `WHERE`. Ela está correta e o
comentário do código a descreve corretamente.

---

## 🟡 A19 (NOVO) — o token do 401 **não** sai da linha, e o comentário jura que sai

**Onde**: `apps/web/lib/actions/signature.ts:459-476` (`signDocument`) e
`:665-682` (`signProntuario`) — o ramo `SignatureAuthExpiredError`.

O `data` do `update` é:

```ts
data: {
  status: "EXPIRADA",
  expiresAt: new Date(),
  credential: undefined,   // ← ☠️ AQUI
  codeVerifier: null,
}
```

E o comentário três linhas acima afirma: *"E o segredo sai AQUI, na mesma
escrita: esperar o cron do dia seguinte é retenção sem motivo"*.

**Ele não sai. Em Prisma, `undefined` significa "não mexa neste campo"** — o
campo nem entra no `SET`. PoC executada com o `data` copiado verbatim:

```sql
UPDATE "SignatureSession" SET "status"=$1, "expiresAt"=$2, "codeVerifier"=$3, "updatedAt"=$4 …
                              ↑ o "credential" NÃO está no SET
```

```
>>> status      : EXPIRADA
>>> codeVerifier: null
>>> credential  : {"cpf":"000.000.000-00","expiresAt":"…","accessToken":"tok-sintetico","subjectName":"…"}
>>> ☠️ O ACCESS TOKEN E O CPF CONTINUAM NA LINHA
```

⚠️ **É a terceira variante do mesmo sentinela, e o próprio arquivo do
saneamento avisa sobre as outras duas** (`Prisma.DbNull` na escrita,
`{ equals: Prisma.DbNull }` na leitura). `undefined` é a que ninguém escreveu no
docblock, é a única que o `tsc` aceita em silêncio, e é a que foi usada.

**Severidade 🟡 e não 🔴, e a razão é medida**: a mesma escrita põe
`expiresAt = agora`, e o predicado novo alcança `EXPIRADA` com janela vencida —
provado na matriz acima (`EXPIRADA_VENCIDA` → saneada). Então **a faxina diária
fecha o buraco**. A retenção real é de até ~24 h, não indefinida. Não há
exposição: RLS de pé, e o token já está morto do lado do PSC (foi um 401 que
trouxe o código até aqui).

**O que me faz reportar mesmo assim** é o par: um comentário que afirma um
comportamento que não existe é pior do que a ausência dele, porque a próxima
sessão vai ler "o segredo sai aqui" e não conferir. E é dado pessoal (CPF) em
produto de saúde.

**Correção proposta** (não aplicada), nos dois arquivos:

```ts
data: {
  status: "EXPIRADA",
  expiresAt: new Date(),
  /* ⚠️ `Prisma.DbNull`, NUNCA `undefined`: em Prisma `undefined` significa
     "não mexa neste campo" e o `credential` nem entra no `SET` — medido.
     `null` também não serve: grava `'null'::jsonb`, que é outra coisa. */
  credential: Prisma.DbNull,
  codeVerifier: null,
},
```

⚠️ **E a trava que falta, com as mesmas expressões da guarda**: hoje **nenhum
teste da base exercita o ramo `SignatureAuthExpiredError`** (`grep` por
`SignatureAuthExpiredError` em `apps/web/test` e `packages/*/test`: **zero
ocorrências**). Um caso que assine com sessão que o PSC recusa com 401 e leia a
linha depois — `credential` tem de estar `null`, não "algum valor" — mata esta
classe inteira.

---

## 🟡 A20 (NOVO) — a única operação irreversível do sprint não tem alarme

**Onde**: `packages/db/src/apagarSessoesDeAssinaturaVelhas`
(`sanitizar-sessoes-de-assinatura.ts:81-97`).

**A resposta ao 🔴 do usuário — "dá para ele apagar linha que ainda tenha
segredo?" — é NÃO, e eu tentei.** SQL capturado e matriz executada:

```sql
DELETE FROM "SignatureSession"
WHERE ("updatedAt" < $1 AND "credential" IS NULL AND "codeVerifier" IS NULL)
```

```
VELHA_LIMPA          APAGADA   ← 400 dias, sem segredo          ✅
VELHA_COM_TOKEN      FICOU     ← 400 dias, credential presente  ✅ a guarda segura
VELHA_COM_VERIFIER   FICOU     ← 400 dias, codeVerifier presente ✅
VELHA_JSON_NULL      FICOU     ← 'null'::jsonb ≠ SQL NULL       ✅ (o saneamento converte antes)
NOVA_LIMPA           FICOU     ← 10 dias                        ✅
VIVA_400_DIAS        FICOU     ← ATIVA com credential           ✅
```

O predicado está **certo**, inclusive na borda `'null'::jsonb` que quase
ninguém lembra. O problema é outro: **ele não tem teste nenhum.** `grep` por
`apagarSessoesDeAssinaturaVelhas` em todos os `test/` do repo devolve **uma**
ocorrência, e é um **dublê** (`assistant-purga-agendada.test.ts:90`) que prova
a fiação, não o predicado.

Compare com o vizinho: `sanitizarSessoesDeAssinatura` tem **8 casos contra o
Postgres**, e foram eles que acharam a A6-R1 e o C6. A função que **apaga** —
irreversível, sobre a linha que existe para responder pergunta de auditoria —
tem zero.

⚠️ É a regra 5 do meu papel (*recorrência vira sistema*) na direção contrária:
este sprint já pagou **duas** regressões de predicado (A6-R1 e C6), as duas
achadas por teste de banco, e a terceira função de predicado nasceu sem um.

**Correção proposta** (não aplicada) — três casos no
`packages/db/test/sanitizar-sessoes-de-assinatura.db.test.ts`, com as mesmas
expressões da guarda:

1. linha de 400 dias **com `credential`** → `deleteMany` **não** a alcança;
2. linha de 400 dias **com `codeVerifier`** → idem;
3. linha de 400 dias **saneada** → apagada; a de 10 dias saneada → fica.

---

## 🔵 A21 (NOVO) — o ramo `expiresAt IS NULL` não tem guarda de idade

O ramo nulo é incondicional: **qualquer** linha com `expiresAt IS NULL` e
segredo é saneada, inclusive uma criada há um segundo. Medido:
`PENDENTE_SEM_JANELA` foi saneada na mesma passada em que foi semeada.

**Hoje é inalcançável**, e conferi a razão: `startSignatureAuth` grava
`expiresAt` no **mesmo `create`** que o `codeVerifier`
(`signature.ts` — `expiresAt: new Date(Date.now() + 15 * 60_000)`), e o callback
grava o `expiresAt` da credencial. Não existe janela em que uma linha viva
tenha `expiresAt` nulo.

Registro porque a guarda que eu propus na 2ª rodada
(`createdAt: { lt: agora - 1h }`) foi retirada, e a 3ª rodada já tinha medido a
mesma fresta (`SEM_JANELA_CRIADA_AGORA`). O dia em que alguém criar a linha em
dois passos — um campo novo, um refactor do `create` — a fresta vira a A6-R1 de
novo, e o sintoma é o caro: o médico autentica no celular e a autorização
queima. Uma linha fecha:

```ts
{ expiresAt: null, createdAt: { lt: new Date(agora.getTime() - 3_600_000) } },
```

⚠️ A direção da falha atual é *destruir segredo cedo demais*, que é a direção
segura para LGPD e a insegura para o médico. Por isso 🔵 e não 🟡.

## 🔵 A22 (NOVO) — uma clínica com erro derruba a faxina de todas

`purge-assistant/route.ts:143-158` ganhou uma **segunda** chamada por clínica
(`apagarSessoesDeAssinaturaVelhas`), e nem ela nem o `sanitizarSessoesDeAssinatura`
ao lado estão em `try/catch`. O `for` sobre `clinicas` não protege a iteração:
uma exceção em **uma** clínica aborta o `GET` e as clínicas seguintes não são
purgadas naquele dia — nem as sessões de certificado, nem as conversas do
assistente.

**Não é regressão deste commit** (`executarPurga` já era assim), mas o commit
**dobrou a superfície**. O conserto é um `try/catch` por clínica que loga o
`tenantId` e segue — a purga é idempotente, então perder uma clínica por um dia
não corrompe nada; perder todas, sim.

## 🔵 A18 e a âncora de idade — o que o `updatedAt` faz com o relógio dos 12 meses

**A resposta ao 🔴 do usuário sobre a âncora: ela é confiável para o caso comum
e o docblock a descreve errado para o caso legado.** Medido:

```
>>> updatedAt ANTES do saneamento : 2025-07-22T13:18:17Z   (linha de 400 dias)
>>> updatedAt DEPOIS do saneamento: 2026-08-26T13:18:18Z   ← o relógio ZEROU
>>> createdAt (inalterado)        : 2025-07-22T13:18:17Z
>>> deleteMany logo depois: 0 apagada(s)
>>> a linha de 400 dias, já saneada, CONTINUA NO BANCO
```

- **Caso comum** (sessão morre hoje, cron saneia amanhã): `updatedAt` ≈ data da
  morte, e 12 meses depois dela é exatamente a intenção do dono. ✅
- **Caso legado / backlog** (linha que já estava velha guardando segredo): o
  saneamento **reinicia** o relógio. A linha mais atrasada de todas ganha mais
  365 dias — e o docblock diz o contrário: *"ela é SANEADA primeiro … e só na
  passada seguinte vira candidata"*. A passada seguinte é **amanhã** na prosa e
  **daqui a um ano** no código.

Severidade 🔵: nesse ponto a linha **não tem mais segredo** — sobra metadado
(`provider`, datas, `lifetimeSec`/`grantedSec`, `userId` e, pela **A18**, o
`state` morto). Não é exposição; é retenção de metadado além da janela que o
dono escolheu.

**Duas saídas, a decisão é do dono**: ancorar em `createdAt` (a guarda de
"sem segredo" já impede apagar linha viva, então é seguro), ou manter
`updatedAt` e **corrigir o docblock** para dizer o que ele faz. A segunda é de
graça e honesta.

## 🟢 A16 — a recusa por janela vencida está limpa

Atacada nas duas perguntas do usuário:

- **A linha fica consistente?** Sim, e pela razão mais forte possível: a recusa
  acontece **antes de qualquer escrita** (`return fail("janela_vencida")` vem
  antes do `withTenant`). Não há estado parcial — a linha continua `PENDENTE`
  como estava, e `getSignatureState` (que exige `ATIVA` **e** `expiresAt >
  agora`) reporta "não conectado", que é a verdade. O erro que a 3ª rodada
  mediu — tela dizendo "Conectado até" sobre credencial já apagada — não tem
  como acontecer neste caminho.
- **O `state` permite replay?** Não. Ele sobrevive, mas para reusá-lo é preciso
  (1) o cookie de sessão do próprio médico — `session.userId !== auth.user.id`
  → `usuario_diferente` — e (2) um `code` novo, porque o que veio já foi
  **consumido com sucesso** no `/token`. Um terceiro não tem nem um nem outro.
  O que o `state` sobrevivente permite é o médico **retentar**, que é o
  desenho.
- ✅ E o `console.error` da recusa leva só `provider` e `expiresAt` — nenhum
  segredo, nenhum corpo de terceiro.
- ⚠️ **Uma assimetria 🔵, dentro da A18**: o caminho `autorizacao_falhou` anula
  o `codeVerifier`; o `janela_vencida` não. O verifier fica na linha até a
  janela de 15 min fechar **e** o cron passar. Não é explorável (o `code` já
  queimou), é higiene — e o `data: { codeVerifier: null }` já existe pronto
  três linhas abaixo.

Sobre o limiar: `grantedSec === 0` com `Math.round` recusa janelas de até ~0,5 s.
A faixa que ainda passaria (grant de 1 s, com a transação demorando mais que
isso) é estreita e não a considero um achado — mas registro que a defesa é um
**limiar**, não uma estrutura. A forma estrutural seria excluir o `id` da sessão
recém-gravada da faxina que roda logo abaixo.

## 🟢 A15 — fechado por tipo, conferido nos dois call sites

União discriminada
`{ escopo: "clinica-inteira" } | { escopo: "medico"; userId: string }`, e o
`escopoDoMedico` só monta o filtro no ramo `"medico"`. Os **dois** call sites de
produção declaram (`callback/route.ts:145` → `medico` + `auth.user.id`;
`purge-assistant/route.ts:145` → `clinica-inteira`), nenhum usa `as` para
escapar. Não há mais como um `userId` falsy degradar para a clínica inteira: o
tipo não tem esse estado. ✅ É o conserto certo — a classe, não o caso.

## 🟢 A14 — fechado, e o produtor emite de verdade

Conferi as três pontas, porque contrato que declara e produtor que não emite é
o mesmo problema com outra cara:

- **Contrato**: `ExportedDocumentSchema.signatureAdapter: z.string().nullable().optional()` ✅
- **Produtor**: `apps/web/lib/clinical-export.ts:276` preenche, e a query é
  `tx.document.findMany({ where, orderBy })` **sem `select`** — logo todos os
  escalares vêm, incluindo a coluna `signatureAdapter String?` do
  `schema.prisma:423`. O `as` no acesso é ruído de tipo, não ausência de dado. ✅
- **Trava**: `assinatura-travas-de-servidor.test.ts:522` —
  *"🔴 `signatureAdapter` sai no registro.json @spec:AC-2.2.3"*. ✅

A regra de evolução (*campo novo e opcional não sobe a versão*) está escrita na
constante, é a regra usual de compatibilidade retroativa e é decisão do dono
registrada. Do meu lado — exportação de dado clínico — o campo **não acrescenta
dado pessoal nenhum** ao pacote: é `"mock" | "certillion" | null` sobre o
processo, não sobre o paciente. E fecha um defeito de LGPD que era real: um
manifesto legível por máquina afirmando `ASSINADO` sobre assinatura de teste.
✅ Sem achado.

## 🟢 C1 — o `code: "sessao_morta"` não vaza

Contrato novo saindo para o cliente, atacado como tal. `SignatureFailureCode` é
uma união de **um literal**. Ele é anexado em exatamente três pontos, e todos
descrevem estado que o médico já vê na tela: as duas saídas
`!session?.credential` e o ramo `error instanceof SignatureAuthExpiredError`.
Não carrega `error.message`, não carrega código de provedor, não distingue
"nunca conectou" de "conectou e expirou" com granularidade que sirva a alguém de
fora. ✅ Sem achado. E fecha a **A17**: decidir por `code` em vez de regex sobre
prosa é a lição da D158 aplicada, não uma reescrita cosmética.

## 🟢 SameSite — medido, e a leitura do usuário está certa

Confirmo as duas metades, no pacote instalado:

```
apps/web/lib/auth.ts   → grep advanced|cookie|sameSite|crossSubDomain|useSecureCookies : ZERO linhas
better-auth@1.6.25     → dist/cookies/index.mjs, createCookie():
    attributes: { secure: !!secureCookiePrefix, sameSite: "lax", path: "/",
                  httpOnly: true, … }
```

Nada sobrescreve o default, então o cookie de sessão é `SameSite=Lax` +
`HttpOnly`. **`Lax` envia o cookie em navegação de topo por GET vinda de
terceiro** — que é exatamente a volta do PSC. O médico volta logado. ✅

**Isto basta para a pergunta, e eu tiro o item da lista de "não medido"** — era
o que eu levaria ao go-live antes de qualquer 🔵, e está respondido sem gastar
assinatura real.

⚠️ **Uma condição, para a próxima sessão não ler isto como cheque em branco**:
`Lax` cobre a volta porque o adapter pede `response_type=code` e **não** define
`response_mode` (conferido em `certillion-signature.ts:246`), então o PSC volta
por **GET com query**. Se algum dia o fluxo passar a `response_mode=form_post`,
o retorno vira POST cross-site, o `Lax` **não** manda o cookie, e o médico cai
em `/login` com a autorização queimada — o sintoma caro da A6-R1 por outra
causa. Vale a viagem real só nesse cenário.

## 🔵 A12 — aberto, e **não** piorou: melhorou

A resposta à pergunta do usuário é o contrário do que ele suspeitava. A faxina
continua dentro da `$transaction` que grava a credencial e continua **sem
`.catch`** — a fragilidade estrutural é a mesma da 2ª rodada: uma escrita
acessória pode derrubar a essencial num caminho de tentativa única.

Mas a **pegada** encolheu. Na 2ª rodada o `updateMany` dentro da transação era
**tenant-wide** (todas as linhas da clínica); agora é `escopo: "medico"` — as
linhas de um usuário só, e `startSignatureAuth` garante no máximo uma
`PENDENTE` por médico. Menos linhas travadas, menos chance de contenção entre
dois callbacks simultâneos da mesma clínica — que era o cenário concreto que eu
descrevi. **A frequência caiu; a estrutura não mudou.** Continua 🔵, mesma
correção: tirar a faxina da transação e deixá-la depois com
`.catch(() => undefined)`, como o caminho do `catch` já faz.

## 🔵 A8 — alcançável, e inócuo pela porta que o A3 fechou

Reconferido de ponta a ponta, que era o pedido. `pscOptionLabel` de fato devolve
`code` verbatim para provedor desconhecido, e os dois call sites são reais
(`signature-panel.tsx:234` e `:402`). **Mas o valor que chega lá é constrangido
antes**:

- `:402` recebe `p` de `listarPscsDisponiveis`, que desde o conserto do **A3**
  filtra por `PscProviderSchema` → `^[A-Z0-9_]+$`, `min(1).max(60)`;
- `:234` recebe `provider` da coluna, gravado de `parsed.data.pscName`, validado
  pelo **mesmo** schema.

Um alfabeto de `[A-Z0-9_]` não constrói tag, atributo nem `javascript:`, e o
React escapa por cima. O `fallbackFromApi` (2º parâmetro) segue **sem nenhum
chamador**. **Severidade inalterada (🔵); risco efetivo, baixei.** Vale registrar
o padrão: foi o conserto de **outro** achado que fechou este — é o argumento a
favor de validar na borda do terceiro, e não em cada consumidor.

## 🟡 A13 — aberto, e o predicado novo torna a decisão mais nítida

Remedido: `ATIVA_VIVA` sobrevive à faxina do escopo do próprio médico. Isso
está **certo** e é o predicado sendo honesto — uma sessão `ATIVA` com janela
aberta *ainda dá para usar*, e o predicado responde exatamente essa pergunta.

O que fica é a decisão de produto, inalterada desde a 3ª rodada: quando o médico
reconecta, a sessão anterior segue guardando token + CPF até a janela dela
vencer (até 24 h com RemoteID). Se ele reconecta **porque** desconfiou, a cópia
velha continua lá. Fechar isso não é mexer no predicado — é o callback anular
explicitamente a sessão que ele está substituindo (`status: "EXPIRADA"`,
`expiresAt: agora`, `credential: Prisma.DbNull`) nas linhas `ATIVA` anteriores
**do mesmo médico**. 🙋 Decisão do dono: é trocar 24 h de retenção por perder a
sessão antiga em caso de reconexão acidental.

⚠️ Conferi o efeito colateral que essa correção poderia ter: as três leituras de
sessão (`getSignatureState:209`, `signDocument:379`, `signProntuario:531`) usam
todas `orderBy: { createdAt: "desc" }` + `expiresAt: { gt: agora }`, então
nenhuma delas pegaria a sessão velha por engano. A correção é segura por esse
lado.

## Gate executável — verde, remedido

```
apps/web    npx vitest run   → EXIT 0 · 97 arquivos · 1003 passed · 64 skipped · 0 falhas
packages/db RUN_DB_TESTS=1 npx vitest run test/sanitizar-…db.test.ts
                             → EXIT 0 · 8 passed
```

O **A1** — que bloqueou as rodadas 1 e 2 — segue fechado no commit novo.

## O que NÃO deu para exercitar

1. **A API real da Certillion** — segue proibida pelo escopo e segue certo.
   O `expires_in` real e o `code` repetido continuam não verificados.
2. **A corrida real de dois callbacks** (A7, A12) — segue por leitura.
3. **`pnpm build`** — não rodei. É a B423.
4. **O cron em produção** — a A22 é lida no código; não simulei uma clínica que
   lança no meio do `for`.
5. **Fluxo ponta a ponta com certificado real** — adiado pela **D60**.
6. ✅ **`SameSite`** sai desta lista: medido no pacote instalado.

## Observação de processo

`git status --short` vazio no início e no fim. PoCs desta rodada, todas
removidas e conferidas:

- `packages/db/test/zz-poc-r4.db.test.ts` — a matriz de 14 linhas e a captura do
  SQL; criado, medido, removido;
- `packages/db/test/zz-poc-r4b.db.test.ts` — a retenção, a âncora `updatedAt` e o
  `data` do 401; criado, medido, removido;
- as linhas sintéticas semeadas no banco de dev (dois `tenantId` aleatórios,
  CPF `000.000.000-00`, tokens `tok-sintetico`) foram apagadas nos `afterAll` e
  a árvore reconferida.

⚠️ **Uma nota metodológica que vale mais que os achados**: a A19 e a confirmação
do `NOT (a AND b)` só apareceram porque desta vez eu **capturei o SQL gerado**
(`log: [{ emit: "event", level: "query" }]`) em vez de raciocinar sobre a
intenção do `where`. Duas das três regressões de predicado deste sprint
(A6-R1, C6) nasceram de alguém — eu inclusive — deduzir o que o Prisma faria.
Para a próxima auditoria de predicado neste repo: **leia o `UPDATE`/`DELETE`,
não o objeto TypeScript.**

---

# DELTA `38b49bc..ea45416` (26/08/2026)

- 🔴 **COMMIT APROVADO NESTA SEÇÃO: `ea45416`.** (1ª rodada: `32d05f7` · 2ª:
  `7523b91` · 3ª: `e54f16d` · 4ª: `38b49bc`.)
- ⚠️ **Isto NÃO é reauditoria do sprint.** É o delta
  `git diff 38b49bc..HEAD -- apps packages`: 7 commits, 12 arquivos de código e
  teste. As quatro rodadas anteriores **não são reescritas** e continuam
  valendo para os commits que elas nomeiam.
- **Por que a seção existe**: o `evaluator` devolveu o sprint porque a 🟢 da 4ª
  rodada é sobre `38b49bc` e o HEAD não é mais esse commit. Ele aplicou a regra
  que eu mesmo escrevi ao justificar a 4ª rodada — *"aprovação é sobre um
  COMMIT, nunca sobre um arquivo"* — e ele está certo. A ausência do commit
  aprovado no registro foi a falha de processo que ele cobrou; ela está
  corrigida na primeira linha desta seção.
- **Relógio da máquina nas medições**: `2026-08-26T15:40–15:52Z`.
- **`git status --short`**: vazio no início e no fim.
- **Banco das PoCs**: ramo de **DEV** (`ep-falling-mouse`, `DATABASE_URL` como
  `zyma_app`, que é NOBYPASSRLS — a configuração de produção). Prod segue
  comentado no `.env` e não foi tocado. Dados sintéticos, apagados no fim.

## Veredito do delta

> **🟢 APROVADO. Zero 🔴 no delta.**
>
> Os três consertos que o delta traz — A19 (`Prisma.DbNull`), A13 (encerrar a
> sessão superada) e A20 (travas da purga) — **fazem o que dizem, e eu medi os
> três contra o Postgres em vez de ler o relato**. A superfície nova do
> manifesto clínico não vaza nada.

Ficam **4 🟡** e **2 🔵 novos**. Nenhum é explorável por terceiro, nenhum expõe
dado de paciente, e nenhum bloqueia: pela régua deste gate, 🔴 bloqueia e 🟡
não.

**Resumo executivo para o dono (5 linhas):**

1. Os três consertos desta leva **funcionam de verdade** — não só compilam.
   Provei apagando o token no banco e conferindo que ele sumiu, e conferindo
   que a faxina não encosta na sessão do colega nem na do médico em outra
   clínica.
2. **O conserto de "reconectar encerra a sessão antiga" tem um furo quando as
   coisas acontecem ao mesmo tempo.** Se o médico clicar em conectar duas vezes
   e autorizar as duas, ele fica com duas sessões vivas e uma delas some do
   sistema guardando o token dele por até 24 h. É o mesmo risco que o senhor já
   tinha aceitado antes deste conserto — ele diminuiu, não aumentou.
3. **O aviso de "assinatura de teste" no arquivo que o paciente leva embora
   está correto hoje**, e não vaza nada sobre a clínica. Mas ele depende de uma
   linha de código que desliga três redes de proteção ao mesmo tempo: se
   alguém mexer no lugar errado amanhã, o arquivo passa a omitir o aviso sem
   nenhum alarme.
4. **Metade de um conserto ficou sem teste**: o mesmo defeito do token foi
   corrigido em dois lugares, e só um tem trava. O lugar sem trava é o
   prontuário — o registro mais sensível dos dois.
5. **Um comentário no código promete uma proteção que ele não tem mais.** Não é
   vazamento (a rotina apaga mais cedo, não mais tarde); é a perda do alarme
   que avisaria se a faxina tivesse falhado.

## Estado de cada achado, depois do delta

| # | 4ª rodada | Agora | Uma linha |
|---|---|---|---|
| A5 | 🔵 | 🔵 **não agravado** | o callback ganhou escritas, mas segue atrás de um `state` de uso único |
| A7 | 🔵 | 🔵 **não agravado — e finalmente MEDIDO** | a corrida de dois callbacks existe, mas o defeito é *lost update*, não replay de `state`: ver D1 |
| A9 | 🔵 | 🔵 sem mudança | o delta não toca log de fornecedor |
| A10 | 🔵 | 🔵 sem mudança | `git diff --stat 38b49bc..HEAD` **não lista** `pnpm-lock.yaml` nem `package.json` |
| A12 (=A6-R2) | 🔵 | 🔵 **agravado** | a transação da credencial ganhou uma 3ª escrita destrutiva, ainda sem `.catch` |
| A18 | 🔵 | 🔵 **ampliado em volume, não em natureza** | nem o `updateMany` novo nem o caminho do A19 anulam o `state` |
| A21 | 🔵 | 🔵 sem mudança | o predicado do saneamento é byte a byte o mesmo |
| A22 | 🔵 | 🔵 **agravado por via indireta** | a âncora `createdAt` fez a purga *de fato apagar* pela 1ª vez — a 2ª chamada sem `try/catch` deixou de ser inócua |
| A13 | 🟡 | 🟢 **fechado no caminho do produto** | medido: a anterior morre e é saneada na MESMA transação; o resíduo de concorrência vira **D1** |
| A19 | 🟡 | 🟢 **fechado no `signDocument`, medido no Postgres** | `credential IS NULL = true`; a metade do `signProntuario` fica sem trava → **D3** |
| A20 | 🟡 | 🟢 **fechado** | `RUN_DB_TESTS=1` → **12 passed**, incluindo a trava da âncora |
| — | — | 🟡 **D1 novo** | o conserto do A13 não sobrevive à concorrência: 6/6 corridas devolvem 2 sessões `ATIVA` com token |
| — | — | 🟡 **D2 novo** | a âncora `createdAt` matou a propriedade que o docblock ainda promete |
| — | — | 🟡 **D3 novo** | a trava do A19 cobre 1 dos 2 call sites; `signProntuario` não é chamado por teste nenhum |
| — | — | 🟡 **D4 novo** | o `as` do manifesto apaga as três redes que protegem o aviso de "assinatura de teste" |
| — | — | 🔵 **D5 novo** | `id: { not: undefined }` falha ABERTA — 3ª ocorrência da família num sprint só |
| — | — | 🔵 **D6 novo** | o `searchParams` da revisão declara `string`, o Next entrega `string \| string[]` |

---

## 🟢 O conserto do A19 — apaga de verdade, e as outras três variantes não

**A pergunta era "apaga de verdade, ou só compila?".** Medida, não deduzida:
escrevi cada uma das quatro variantes pelo `withTenant` numa linha semeada com
credencial e li o Postgres cru (`credential IS NULL`, `credential = 'null'::jsonb`).

```
undefined          sqlNull=false  jsonNull=false  raw={"cpf": "000.000.000-00", "expiresAt": …
null (literal JS)  sqlNull=false  jsonNull=true   raw=null
Prisma.JsonNull    sqlNull=false  jsonNull=true   raw=null
Prisma.DbNull      sqlNull=true   jsonNull=null   raw=null      ← a única que apaga
Prisma.AnyNull     sqlNull=false  jsonNull=false  ← LANÇOU PrismaClientValidationError
```

✅ **Uma das quatro apaga**, exatamente como o comentário do código afirma. E as
duas do meio são a parte perigosa: `null` e `Prisma.JsonNull` gravam o jsonb
`'null'`, que **não é SQL NULL** — a linha deixa de casar com
`credential: { equals: Prisma.DbNull }` e a purga de 12 meses nunca a alcança.
Trocar `DbNull` por `JsonNull` num refactor apagaria o token e criaria uma linha
imortal, sem erro nenhum.

**O caminho real, com o `data{}` literal de `signature.ts:470`:**

```
credential IS NULL no Postgres = true      ✅
codeVerifier                   = null      ✅
saneamento posterior casa 0 linhas         ✅ (prova que já estava limpa)
```

⚠️ **O `state` sobrevive** a este caminho também (`state = "st-ce24b3"` na linha
medida). É a **A18**, inalterada e inócua — o `findFirst` do callback exige
`status: "PENDENTE"` —, mas agora ela vale para mais um caminho.

**A trava que o `be21d53` escreveu está certa em espécie.** Ela compara por
IDENTIDADE (`expect(daSessao!.credential).toBe(Prisma.DbNull)`), e o comentário
dela enumera as quatro variantes corretamente — inclusive o efeito do
`JsonNull`, que eu confirmei. `not.toBeUndefined()` teria aprovado três das
quatro. O que a trava **não** alcança é o Postgres: ela prova o que o código
entrega ao Prisma, não o que o Prisma grava. **Esta seção é a metade que
faltava**, e as duas juntas fecham o A19.

---

## 🟢 O `updateMany` novo (A13) — alcance medido, e ele está certo

**Primeiro o SQL, não o objeto TypeScript** (a nota metodológica da 4ª rodada,
aplicada):

```sql
UPDATE "public"."SignatureSession" SET "status" = $1, "expiresAt" = $2, "updatedAt" = $3
 WHERE ("public"."SignatureSession"."userId" = $4
   AND  "public"."SignatureSession"."status" = $5
   AND  "public"."SignatureSession"."id" <> $6)
```

**A matriz de alcance**, sob `withTenant` como `zyma_app` (RLS de pé), com o
`updateMany` e o saneamento na sequência exata do `route.ts:148-168`:

```
a NOVA (a que acabou de conectar)        status=ATIVA      segredoApagado=false  ✅ intacta
a ANTERIOR do mesmo médico               status=EXPIRADA   segredoApagado=true   ✅ morta E saneada
a do COLEGA (mesma clínica)              status=ATIVA      segredoApagado=false  ✅ intacta
a do MESMO médico em OUTRA clínica       status=ATIVA      segredoApagado=false  ✅ intacta (RLS)
a PENDENTE em voo (2ª aba)               status=PENDENTE   segredoApagado=false  ✅ intacta
```

**As três perguntas do usuário, respondidas por medição:**

1. **Alcança sessão de OUTRO médico?** Não, por duas travas independentes: o
   `userId` no `where` e o RLS do `withTenant`. A linha do colega e a do mesmo
   médico em outra clínica sobreviveram.
2. **Alcança a recém-criada?** Não. O `id <> $6` aparece no SQL e segura.
3. **E se o `id` for `undefined`?** **Falha ABERTA** — ver **D5**. Hoje é
   inalcançável (`session.id` é `string`), mas o modo de falha é o mesmo da
   A6-R1 e da A15.

⚠️ **E o par é atômico**: `withTenant` é `prisma.$transaction(async tx => …)`
interativo (`tenant.ts:61`), então "expirar a anterior" e "apagar o segredo
dela" commitam juntos ou não commitam. Não existe janela em que a linha fique
`EXPIRADA` com token dentro esperando o cron.

---

## 🟡 D1 (NOVO) — o conserto do A13 não sobrevive à concorrência

**Isto responde, com medição, o item que as rodadas 2, 3 e 4 carregaram como
"não exercitado": *a corrida real de dois callbacks (A7, A12)*.** E a resposta
não é nenhuma das duas hipóteses que eu tinha registrado: não é replay de
`state` (A7) nem deadlock (A12). É **lost update**.

**O mecanismo.** Sob READ COMMITTED, o `updateMany` de T1 avalia
`status = 'ATIVA'` contra a versão **committed** da linha de T2 — que ainda é
`PENDENTE`, porque T2 não commitou. Nenhuma linha casa, **nenhum lock é
tomado**, ninguém espera, ninguém deadlock-a. As duas transações commitam
felizes e cada uma acha que encerrou tudo que havia.

**Cenário 1 — duas abas concluem ao mesmo tempo (com barreira, para forçar o
entrelaçamento):**

```
callback da aba A -> OK
callback da aba B -> OK
sessão A: status=ATIVA  segredoApagado=false
sessão B: status=ATIVA  segredoApagado=false
>>> sessões ATIVA guardando token depois da corrida: 2
```

**Cenário 2 — corrida natural, sem barreira, 6 rodadas:**

```
6/6 rodadas: callbacks que falharam=0 · ATIVAs com token no fim=2
```

**E a pré-condição É alcançável.** A 4ª rodada anotou que
"`startSignatureAuth` garante no máximo uma `PENDENTE` por médico". Medi essa
garantia e ela tem a **mesma** corrida: o `deleteMany({ status: "PENDENTE" })`
de `signature.ts:317` não vê o `create` não-commitado do outro.

```
Duas chamadas SIMULTÂNEAS de startSignatureAuth:
  5/6 rodadas terminaram com 2 sessões PENDENTE   ← a promessa de "1 por vez" não se sustenta
  1/6 rodadas terminaram com 1 sessão PENDENTE
Em SÉRIE (o caso comum, 2ª aba depois da 1ª):
  PENDENTEs = 1                                    ← em série a promessa VALE
```

**A cadeia completa, então**: dois cliques simultâneos em "conectar" (duas abas,
um duplo-submit, um retry enquanto a 1ª requisição está em voo) → 2 `PENDENTE`
vivas → o médico autoriza as duas no PSC → 2 callbacks simultâneos → **2 sessões
`ATIVA` com `accessToken` + CPF**.

**Por que a órfã é pior do que parece.** Ela é invisível para o produto — as
três leituras (`getSignatureState:209`, `signDocument:379`, `signProntuario:531`)
usam `orderBy: { createdAt: "desc" }` — **e o saneamento diário a poupa de
propósito**: `ATIVA` com janela aberta responde "sim" à pergunta *"esta sessão
ainda dá para usar?"*, e o predicado por negação é honesto ao não tocá-la. Ou
seja: nem o produto a mostra, nem o cron a limpa. Ela vive até a janela do PSC
dela vencer — **até 24 h com RemoteID**, exatamente o número que o A13 nomeia.

**Por que 🟡 e não 🔴.** É *retenção*, não *exposição*: a linha está sob RLS, não
há caminho de leitura por terceiro, não há travessia de tenant nem de usuário, e
o próprio médico é o titular do dado retido. É **o mesmo estado que o dono já
havia aceitado por decisão** enquanto o A13 esteve aberto — o delta o tornou
raro em vez de rotineiro. Reclassificar para 🔴 agora seria mudar a régua no meio
do sprint, e régua que muda vale menos que a severidade que ela atribui.

**A correção não é mexer no predicado.** É tornar "uma sessão `ATIVA` por médico
por clínica" uma garantia do **banco** e não da ordem de execução: índice único
parcial em `("tenantId","userId") WHERE status = 'ATIVA'`, ou o `updateMany`
antes do `update` que ativa. Enquanto for só código, a corrida volta.

---

## 🟡 D2 (NOVO) — a âncora `createdAt` matou a propriedade que o docblock promete

A troca de `updatedAt` por `createdAt` está **certa** e conserta um defeito real
(com `updatedAt`, o saneamento zerava o relógio e a purga nunca apagava nada —
medido pela 4ª rodada). O que ninguém notou é que a propriedade prometida duas
linhas acima **existia por causa da âncora velha**.

`packages/db/src/sanitizar-sessoes-de-assinatura.ts:75-79` continua dizendo:

> *"Uma linha antiga que por algum motivo ainda guarde token não é apagada aqui
> — ela é SANEADA primeiro, pela função acima, e só na passada SEGUINTE (o dia
> seguinte, porque o cron é diário) vira candidata. Apagar direto esconderia o
> fato de que o saneamento não a alcançou."*

**Isso é falso a partir de `ea45416`.** O cron
(`apps/web/app/api/worker/purge-assistant/route.ts:145` e `:156`) roda saneamento
e purga **na mesma passada, por clínica**, e o comentário de lá diz que a ordem
é deliberada: *"DEPOIS do saneamento, na mesma passada … rodar antes deixaria
para o dia seguinte exatamente a linha que acabou de ser limpa"*. Os dois
comentários se contradizem, e quem ganha é o cron.

**Medido**: semeei uma linha de 400 dias **ainda com `accessToken` + CPF**, rodei
saneamento e purga na sequência do cron, e ela foi **saneada e apagada na mesma
execução** — segundos entre uma coisa e outra.

```
purga apagou 4 linha(s)
  velha JÁ saneada                                apagada=true    ✅ esperado
  velha saneada NESTA passada (updatedAt=agora)   apagada=true    ✅ é o conserto da âncora
  velha AINDA COM SEGREDO                         apagada=true    ⚠️ o docblock diz que não
  nova e limpa                                    apagada=false   ✅ contraprova
  velha com credential = jsonb 'null'             apagada=true    ✅ o saneamento converte antes
```

**Não é vazamento e não é retenção indevida** — a direção da falha é *apagar mais
cedo*, que é favorável à LGPD. O que se perde é o **alarme**: uma linha de 400
dias que ainda guardava token é a evidência de que o saneamento nunca a
alcançou, e essa evidência agora é destruída na mesma passada que a produz. O
`count` do cron não a distingue da rotatividade normal.

⚠️ **E a trava que deveria pegar isto é dependente de ORDEM.** O caso
`sanitizar-sessoes-de-assinatura.db.test.ts:327` ("🔴 NÃO apaga linha que ainda
guarda segredo, por mais velha que seja") só passa porque nenhum saneamento roda
antes dele. O caso seguinte (`:343`) reconhece o oposto num comentário — *"o
saneamento acima também alcança a `VELHA_COM_SEGREDO` do caso anterior, então o
total é 2"* — e não assere nada sobre ela depois. A suíte já sabe; a asserção
não.

**Duas saídas honestas**, e a escolha é do dono: (a) corrigir a prosa, aceitando
que sanear-e-apagar na mesma passada é o comportamento desejado; ou (b) manter a
propriedade de verdade, com um `updatedAt: { lt: <horas atrás> }` no `where` da
purga — que é a âncora velha usada para o que ela realmente servia.

---

## 🟡 D3 (NOVO) — a trava do A19 cobre 1 dos 2 call sites

O conserto do A19 foi aplicado em **dois** lugares idênticos:
`apps/web/lib/actions/signature.ts:487` (`signDocument`) e `:707`
(`signProntuario`). A trava do `be21d53` exercita **só o primeiro**.

**Prova por grafo de chamada** (e não por sabotagem — não edito código-fonte em
auditoria de delta): `grep -rn "signProntuario" apps/web/test/` devolve **três
ocorrências, todas `vi.fn()`** — dublês em
`assinatura-painel-conexao.test.tsx:156`, `:287` e `:599`. Nenhum teste do repo
**invoca** `signProntuario`. Uma linha dentro de uma função que teste nenhum
chama não pode estar coberta.

Reverter só a cópia de `:707` para `credential: undefined` deixa
`apps/web` inteiro verde — e o dado que fica na linha é o token do PSC e o CPF
do médico no caminho do **prontuário**, que é o registro médico-legal, o mais
sensível dos dois.

**A correção é a mesma bancada do caso que já existe**, apontada para o outro
call site. Não é achado de código: é achado de cobertura de um conserto que o
próprio delta trouxe.

---

## 🟡 D4 (NOVO) — o `as` do manifesto apaga as três redes ao mesmo tempo

**Primeiro, a pergunta do usuário: o campo novo vaza?** **Não.**
`ExportedNoteSchema.signatureAdapter` recebe o que `adapterEmUso()`
(`signature.ts:109`) gravou, e essa função devolve o tipo literal
`"certillion" | "mock"` — nunca a env crua, nunca texto de terceiro. O valor
revela qual fornecedor assinou e se a assinatura era de teste; é exatamente o
propósito da D63 e é **protetivo** para o paciente. Nada sobre a clínica, nada
sobre o médico, nenhum dado pessoal novo no arquivo que o paciente leva embora.
✅ **Sem achado de vazamento.**

**O achado é outro: a linha que o entrega desliga as três redes que a protegem.**

```
apps/web/lib/clinical-export.ts:223
      signatureAdapter: (e as { signatureAdapter?: string | null }).signatureAdapter ?? null,
```

O `as` é **desnecessário hoje**: o campo existe no schema
(`packages/db/prisma/schema.prisma:423`) e no client gerado
(`.prisma/client/index.d.ts`: `signatureAdapter: string | null`), e a consulta em
`:68` não tem `select`. Ele não conserta nada — só remove segurança.

**O risco está nomeado pelo próprio schema**, nas linhas 24-27 do model:

> *"É METADADO de assinatura, não conteúdo clínico — **pode entrar na projeção
> `CLINICAL_ACCESS_METADATA_ONLY`** sem quebrar a invariante 3. Não entra AINDA:
> nada no sprint 2 o lê por ali. Quem precisar … acrescenta junto."*

No dia em que alguém adicionar um `select` ao `prontuarioEntry.findMany`, o campo
vira `undefined` → `?? null` → o manifesto para de distinguir teste de real. E as
três redes que deveriam acender ficam apagadas **pelo mesmo defeito**:

1. **`tsc` não reclama** — o `as` é justamente o que o silencia;
2. **o teste não quebra** — `assinatura-manifesto-exportacao.test.ts:78` dubla
   `prontuarioEntry.findMany` devolvendo uma linha que **sempre** traz o campo,
   independente do que a consulta real pediria (é a família "fixture escrita a
   partir da crença do código");
3. **o contrato não quebra** — `z.string().nullable().optional()` aceita a
   ausência, e o `schemaVersion` **não** sobe por decisão registrada (D63).

E `null` é indistinguível de "documento anterior à migration", que é o valor que
o teste `:113` ensina o consumidor a ler como *"não sabemos"*. A regressão seria
**silenciosa em três camadas** sobre o controle que existe para o paciente não
sair com um arquivo legível por máquina afirmando uma assinatura que não houve —
e o Épico 27 vai ler esse arquivo como FHIR.

⚠️ **É padrão, não caso isolado**: o mesmo `as` está em `clinical-export.ts:279`,
`documentos/page.tsx:138`, `pacientes/[id]/page.tsx:309` e `share.ts:304` —
**cinco sítios**, todos sobre a mesma coluna, todos desnecessários pelo mesmo
motivo. A correção é remover os cinco `as` e deixar o `tsc` voltar a ser a rede
que ele já seria.

---

## Os dois 🔵 novos

### 🔵 D5 — `id: { not: undefined }` falha ABERTA (3ª ocorrência da família)

Medido: com `id: { not: undefined }` o Prisma **descarta o filtro**, e a sessão
recém-criada é expirada pelo próprio callback que acabou de criá-la.

```
a recém-criada ficou status=EXPIRADA -> FALHA ABERTA: o próprio médico se desconecta
```

**Inalcançável hoje** — `session.id` vem de um `findFirst` já checado contra
`null`, então é `string`. Mas o tipo do Prisma **aceita** `not: undefined`, logo
um refactor para `sessaoNova?.id` passa pelo `tsc` sem um aviso. Consequência:
auto-DoS da assinatura para o próprio médico; sem exposição, sem alcance
alheio — por isso 🔵 e não 🟡.

🔴 **O que muda o peso é a recorrência**: é a **terceira** vez neste sprint que
um filtro opcional falha aberto — **A6-R1** (`userId` ausente), **A15**
(`{ userId?: string }` degradando para a clínica inteira, fechado por união
discriminada) e agora esta. Pela minha própria regra, tipo de achado que
reaparece 2× vira **guarda automática**, não conserto pontual. A proposta é uma
regra de lint que recuse `undefined` dentro de `where` de `updateMany`/
`deleteMany` — a família inteira, não o caso.

### 🔵 D6 — o `searchParams` da revisão declara `string`, o Next entrega `string | string[]`

```
apps/web/app/(app)/encontros/[sessionId]/revisao/page.tsx:47
  searchParams: Promise<{ assinatura?: string; motivo?: string }>;
```

Com `?motivo=a&motivo=b` o valor em runtime é um array, e o tipo mente.
**Inócuo aqui, e conferido**: `assinatura === "conectada"` é falso para array e
cai no `assinatura !== "erro"` → `null`; e `signatureCallbackErrorMessage`
(`packages/contracts/src/signature.ts:243`) testa `typeof motivo === "string"`
**antes** do lookup, então array vira `null`. Os dois consumidores são totais e
nada renderiza.

✅ **E o ponto de segurança da tela está fechado**: o `motivo` **não é ecoado**.
Ele só existe como chave num lookup contra `SIGNATURE_CALLBACK_ERRORS`, e valor
desconhecido devolve `null` — o componente não renderiza nada. Query string de
terceiro chegando numa página de conteúdo clínico, sem XSS e sem injeção de
conteúdo. O `AvisoRetornoDoPsc` é o **mesmo** componente da `/encontros`, já
auditado na 2ª rodada sem achado.

---

## As mudanças que passaram sem achado

- **`assinatura-share-sem-validade.test.ts`** — o dublê do `count` passou a
  registrar o `where` e a suíte assere `patientId`, `signedPdfKey: { not: null }`,
  `signatureAdapter: "mock"` e `entryId`. É a correção certa e da espécie certa:
  **registrar o pedido e assertar a FORMA**, em vez de reimplementar o predicado
  (que seria a crença de novo). O `where` não carrega `tenantId`, e não precisa:
  roda sob `withTenant`/RLS.
- **`assinatura-callback-pkce.test.ts`** — a bancada nova registra o `where` do
  `updateMany` e assere `{ not: "sess_1" }`. Fiação provada; o efeito eu medi
  contra o Postgres nesta seção.
- **`aviso-modo-teste.tsx`** — o ramo `"download"` removido era **morto**
  (`grep 'contexto="download"'` → zero chamadores) e o texto vive em
  `AVISO_DOWNLOAD_SEM_VALIDADE`. Remover ramo morto de um componente que existe
  para impedir divergência **aumenta** a garantia. Sem achado.
- **`revisao/page.tsx`** — o aviso é renderizado no `return` final, depois do
  gate clínico de servidor; o `await searchParams` antes do `requireAppContext`
  não tem efeito colateral e não antecipa nada. Sem achado.

## Gate executável — verde

```
packages/db  RUN_DB_TESTS=1 npx vitest run test/sanitizar-…db.test.ts
                → EXIT 0 · 12 passed
apps/web     npx vitest run  (os 5 arquivos do delta)
                → EXIT 0 · 53 passed
```

## O que NÃO deu para exercitar (delta)

1. **A API real da Certillion** — segue proibida pelo escopo, segue certo.
2. ✅ **A corrida real de dois callbacks** SAI desta lista: medida nesta seção
   (D1), contra o Postgres, 6/6 reproduções.
3. **O cron em produção** — a A22 continua lida no código; não simulei uma
   clínica que lança no meio do `for`. Ficou **mais** relevante agora que a
   purga apaga de verdade.
4. **`pnpm build`** — não rodei. É a B423 e não é deste gate.
5. **Fluxo ponta a ponta com certificado real** — adiado pela **D60**.
6. **A sabotagem do `signProntuario`** (D3) — provada por grafo de chamada, não
   por mutação: não edito código-fonte numa auditoria de delta.

## Observação de processo

`git status --short` vazio no início e no fim. PoCs desta seção, todas fora da
árvore do projeto (no scratchpad da sessão, nunca em `packages/` nem `apps/`):

- `poc-delta.mts` — as 4 variantes do sentinela, o `data{}` do 401, o alcance do
  `updateMany` e a purga com a âncora nova;
- `poc-corrida.mts` — a captura do SQL do `updateMany` e as duas corridas de
  callback;
- `poc-start-race.mts` — a corrida do `deleteMany` de `startSignatureAuth`.

As linhas sintéticas semeadas no banco de **dev** (três `tenantId` aleatórios,
CPF `000.000.000-00`, token `tok-psc-SINTETICO`) foram apagadas nos `finally` e
reconferidas. Produção não foi tocada: o `DATABASE_URL` de prod segue comentado
no `.env` e nenhuma PoC o referenciou.

⚠️ **Nota metodológica desta seção**: a 4ª rodada terminou dizendo *"leia o
`UPDATE`/`DELETE`, não o objeto TypeScript"*. O delta mostra o degrau seguinte —
**ler o SQL não basta quando o defeito é de CONCORRÊNCIA**. O `where` do D1 está
perfeito lido isoladamente; ele só erra quando existem duas transações, e nada
no texto do SQL denuncia isso. Para a próxima auditoria de escrita destrutiva
neste repo: **depois de ler o comando, rode dois deles ao mesmo tempo.**
