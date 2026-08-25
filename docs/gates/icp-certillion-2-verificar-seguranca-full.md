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
