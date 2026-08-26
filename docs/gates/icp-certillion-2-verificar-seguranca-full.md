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
