# Gate `verificar-seguranca:full` — sprint 3 da `SPEC-ICP-CERTILLION`

> **"Documento médico verificável"** — a rota **pública e anônima**
> `/verificar/{protocolo}` sobre `Document`, que é tabela com RLS.
> Composição do projeto: **classe A+B** (dado de saúde + dinheiro),
> superfície `api` (**NR-06**), `ISO-SEG` + `ISO-LGPD`.

| | |
|---|---|
| **Data** | 26/08/2026, 16:20–16:40 (local, -03) |
| **Contra o quê medi** | **a ÁRVORE DE TRABALHO** sobre o HEAD `45a538a`. Nada commitado. |
| **`git diff --stat` no INÍCIO** | 9 arquivos, 285 inserções, 18 remoções |
| **`git diff --stat` no FIM** | 9 arquivos, 285 inserções, 18 remoções — **byte a byte idêntico** |
| **Banco** | Neon **dev** (`ep-falling-mouse-ac8j4kxb`). ⛔ Produção **não foi tocada**. |
| **Papéis medidos** | `zyma_app` (`rolbypassrls=false`) e `neondb_owner` (`rolbypassrls=true`, só leitura de catálogo) |
| **Servidor** | ⚠️ **usei a porta 3000 que já estava de pé** (PID 25892) — ver "Observação de processo" |
| **Migration** | `20260826150000_document_verification_protocol` — **aplicada em dev** em 26/08 18:51:47Z |

## Veredito

# 🟢 — nenhum 🔴. As cinco defesas que o sprint declara resistiram ao ataque.

Os **seis vetores** que o prompt mandou arrombar foram exercitados e **nenhum
abriu**. O que encontrei foram **3 🟡 e 3 🔵**, e nenhum deles põe dado de
paciente ao alcance de estranho hoje.

| # | Sev | Uma linha |
|---|---|---|
| **S1** | 🟡 | **o protocolo — que É o segredo — atravessa o scrubbing do Sentry inteiro** e sai da nossa fronteira no `request.url` e no `referer` |
| **S2** | 🟡 | rota anônima **sem teto e sem filtro de forma**: qualquer string, inclusive 5000 caracteres, custa uma ida ao Neon |
| **S3** | 🟡 | a **única prova automatizada da policy nova** está atrás de `RUN_DB_TESTS` e o CI **não roda `@repo/db`** |
| **S4** | 🔵 | a leitura de `user` na rota anônima não tem **nenhuma** das duas camadas que a leitura de `Document` tem |
| **S5** | 🔵 | `X-Powered-By: Next.js` na única superfície que estranho enxerga |
| **S6** | 🔵 | LGPD: o conjunto da **D55** é mínimo e defensável, mas a classificação "metadado" veio de **outro modelo de ameaça** |

⚠️ **A régua para o `evaluator`**: 🟡 não bloqueia `done`. Mas o **S1** deveria
fechar **antes de a rota existir em produção** — ele exporta, em silêncio e para
um terceiro, a única coisa que protege a rota. E se o dono quiser a leitura
estrita de LGPD sobre dado de saúde (exposição = 🔴 mesmo sem exploit), o S1
**vira 🔴** — essa é decisão dele, não minha, e precisa de `D*` com data e dono.

---

## Os 6 vetores do prompt — o que aconteceu quando tentei

| # | O que o prompt mandou tentar | Resultado | Como provei |
|---|---|---|---|
| 1 | fazer `title` / `pdfKey` / campo clínico chegar ao **payload RSC** | **❌ não consegui** | HTML **e** flight payload (`RSC: 1`), 8 sentinelas, 0 ocorrências |
| 2 | policy larga demais / escrita pelo contexto anônimo | **❌ não consegui** | `pg_policy` lido do catálogo; UPDATE/DELETE = **0 linhas**, INSERT = **42501** |
| 3 | entropia real menor que os 128 bits declarados | **❌ não consegui** | **127,998 bits** medidos em 300.000 amostras do gerador real |
| 4 | allowlist do proxy isentando demais | **❌ não consegui** | 17 variantes de caminho/encoding/case — nenhuma alcançou rota guardada |
| 5 | escalada de tenant | **❌ não consegui** | outras 5 tabelas = 0 linhas; documento de outra clínica = 0 |
| 6 | cache de CDN / vazamento em cabeçalho, erro ou 404 | **❌ não consegui** | cabeçalho fraco do dev é **ramo dev-only** do Next; prod é `no-store` |
| 7 | LGPD: as iniciais identificam? o 404 distingue? | **⚠️ parcial** | 404 **não** distingue (garantia estrutural); iniciais → ver **S6** |

---

## As 10 áreas, uma a uma

### 1. Autorização / IDOR — ✅ sem achado

A rota é anônima **de propósito**; a autorização dela é a posse do protocolo.
O que precisa valer é que a posse de UM protocolo destranque UMA linha e nada
mais. Medido como `zyma_app` (`rolbypassrls=false`), contra o banco real:

| Pergunta | Resposta medida |
|---|---|
| Com o protocolo A setado, quantas linhas de `Document`? | **1** |
| A linha do outro tenant (B) aparece? | **0** |
| GUC vazio `''` (o `nullif` da policy) | **0** — fail-closed |
| GUC ausente (nenhum contexto) | **0** — fail-closed |
| `Patient`, `ProntuarioEntry`, `ProntuarioDraft`, `PatientShareLink`, `CalendarFeed` sob o contexto do protocolo | **0** em todas |
| O GUC sobrevive à transação? | **não** — `current_setting` volta `''`, `Document` volta a 0 |

`withVerificationProtocol` usa `set_config(..., true)` (transaction-local, o
mesmo cuidado do `withShareToken`), então o pooler do Neon não carrega o
contexto para a próxima request. **Provado, não lido.**

### 2. Secrets — ✅ sem achado no sprint · ⚠️ higiene local fora de escopo

Nenhum secret novo. `.env` e `.env.local` **não estão rastreados** pelo git
(`git ls-files | grep env` devolve só os dois `.env.example`) e **nunca
estiveram em commit nenhum** (`git log --all -- apps/web/.env.local` vazio).
Varri 200 commits do histórico atrás dos valores em claro: **nada**.

⚠️ **Fora do escopo do sprint, mas você deve saber**: `apps/web/.env.local`
carrega, **em comentário e em claro**, uma senha de banco de produção e o que
parece ser uma chave da Resend. O arquivo é gitignored e nunca vazou — por isso
não é incidente e não parei a auditoria. É higiene: comentário em `.env` viaja
junto quando alguém copia o arquivo para outra máquina ou o cola num chat.

### 3. Validação de input / injeção — 🟡 S2

O protocolo entra na consulta como **parâmetro vinculado** (tagged template do
Prisma), tanto no `set_config` quanto no `findFirst`. Testei quatro payloads
contra a policy — `' OR '1'='1`, um que tenta fechar o `set_config` e abrir
`app.current_tenant` no tenant B, `%` e `_` (curinga de `LIKE`, que não se
aplica porque a policy usa `=`): **todos devolveram 0 linhas, nenhum erro**.

**O que falta** é validação de **forma** antes da ida ao banco — é o S2.

### 4. Auth / sessão — ✅ sem achado

A rota não cria, lê nem altera sessão. `verificar/` entrou no negative lookahead
do `apps/web/proxy.ts`, e o arquivo **não mexe em resposta** — ele só redireciona.
Ou seja: a isenção **não tira cabeçalho de segurança nenhum** (eles vêm do
`headers()` do `next.config.ts`, com `source: "/(.*)"`, e eu os medi presentes na
resposta da rota nova). O único acréscimo de `apps/web/lib/auth.ts` é o campo
`crmUf` em `additionalFields`.

**A allowlist do proxy — 17 variantes, nenhuma abriu porta.** O prompt avisou
que este arquivo já isentou coisa demais quatro vezes. Desta vez não:

| Caminho | Código | Para onde |
|---|---|---|
| `/dashboard`, `/pacientes` (linha de base) | 307 | `/login` |
| `/verificar/<protocolo válido>` | **200** | — |
| `/verificar/<inválido>` | **404** | — |
| `/verificar` (sem barra) | 307 | `/login` |
| `/verificarqualquercoisa` | 307 | `/login` |
| `/verificar-teste` | 307 | `/login` |
| `/verificarx/pacientes` | 307 | `/login` |
| `/verificar/../pacientes` | 307 | `/login` |
| `/verificar/../dashboard` | 307 | `/login` |
| `/verificar/%2e%2e/dashboard` | 307 | `/login` |
| `/verificar/x/../../dashboard` | 307 | `/login` |
| `/verificar/<válido>/../../dashboard` | 307 | `/login` |
| `/verificar/./../dashboard` | 307 | `/login` |
| `//verificar/../dashboard` | 308 → 307 | termina em `/login` (segui a cadeia) |
| `/verificar/..%2Fdashboard` | 404 | caiu na **página pública** com protocolo bobo — não no dashboard |
| `/VERIFICAR/<válido>`, `/Verificar/<válido>` | 307 | `/login` |

Duas coisas que só aparecem servindo: a normalização de caminho do Next acontece
**antes** do matcher (por isso `../` fecha em vez de abrir), e o matcher é
**case-sensitive** (por isso a isenção não se espalha para `/VERIFICAR/`). A
barra final em `verificar/` é o que impede `/verificarqualquercoisa` de herdar a
isenção — se ela cair, a isenção vira prefixo aberto.

### 5. XSS — ✅ sem achado, provado por execução

Plantei payloads no nome do médico, no CRM e nas iniciais do paciente e servi a
página:

| Payload plantado | No HTML servido |
|---|---|
| `<script>alert(1)</script>` (nome do médico) | `&lt;script&gt;alert(1)&lt;/script&gt;` — **0** ocorrências da tag crua |
| `"><img src=x onerror=alert(2)>` (CRM) | escapado; no flight payload sai como `<img` |
| `<img src=x onerror=alert(3)>` (iniciais) | `&lt;img src=x onerror=alert(3)&gt;` |

Nenhum `dangerouslySetInnerHTML` na superfície nova. O `onerror=alert` aparece
**uma** vez no arquivo, dentro do payload RSC com o `<` já escapado como
`<` — que é justamente a serialização que impede a fuga do `<script>`.

### 6. Dependências — 🔵 pré-existente, sem delta do sprint

O sprint **não acrescenta dependência**: `qrcode@^1.5.4` e `pdf-lib@^1.17.1` já
estavam declarados em `apps/web/package.json` (o QR do encontro já usava o
primeiro), e o lockfile não aparece no diff. `pnpm audit --prod` acusa **20
vulnerabilidades (13 high)**, e as que inspecionei estão em caminhos de
desenvolvimento (`better-auth > vitest > jsdom > undici`, `vitest > vite >
esbuild`). É o mesmo estoque que o gate do sprint 2 registrou como **A10** —
não reabri, e não é achado deste sprint.

### 7. Rate limiting & abuso — 🟡 S2

Nenhum teto. 30 requisições em série com protocolos inválidos: **30 × 404,
nenhum 429**, ~285 ms cada. Cada uma delas é uma ida ao Neon. Ver **S2**.

⚠️ **Isso NÃO é caminho de enumeração** — ver a área 10 e o S2: a entropia
sustenta a rota. É custo e disponibilidade, não vazamento.

### 8. Headers & CSP — 🔵 S5

Todos os cabeçalhos de segurança **chegam** na rota nova (medidos na resposta):
`Strict-Transport-Security`, `X-Content-Type-Options: nosniff`,
`X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`,
`Permissions-Policy` e a CSP em Report-Only. `frame-ancestors 'none'` protege
contra enquadramento. O `Referrer-Policy` importa mais aqui do que no resto do
app — a URL **contém o segredo** —, e `strict-origin-when-cross-origin` manda só
a origem para fora. A página também não tem link externo nenhum.

**O cache — e por que a medição do dev NÃO transfere.** A rota devolveu
`Cache-Control: no-cache, must-revalidate`, que **não** tem `private` nem
`no-store` e permitiria a um cache compartilhado guardar o corpo. Fui ver de
onde sai, no Next **16.2.12 instalado**:

```
apps/web/node_modules/next/dist/server/base-server.js:1053-1057
    // In dev, we should not cache pages for any reason.
    if (this.dev) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      cacheControl = undefined;
    }
```

É o ramo **dev-only**. Em produção, `export const dynamic = "force-dynamic"` vira
`revalidate: 0`, e `dist/server/lib/cache-control.js` devolve
`private, no-cache, no-store, max-age=0, must-revalidate` — que é o correto para
esta página. ⚠️ **Isto foi LIDO do pacote instalado, não medido num build de
produção** (ver "O que NÃO deu para exercitar").

**S5**: `X-Powered-By: Next.js` está presente. Um `poweredByHeader: false` no
`next.config.ts` resolve. Pré-existente no app inteiro; anoto porque esta virou a
única superfície que gente de fora enxerga.

**O 404 não vaza.** `%00`, 5000 caracteres, unicode, `..%2F..%2Fetc%2Fpasswd` e
`%25` — **todos 404, nenhum 500**. O que o HTML do 404 carrega de caminho
absoluto e stack é o **overlay do dev** (`data-next-error-stack`, chunks de
`node_modules`), que não existe no bundle de produção.

### 9. Upload & SSRF — ✅ não se aplica

A rota não recebe arquivo, não busca URL e não serve o PDF (é a decisão da D55 —
a página confirma existência e autoria, o conteúdo se confere no papel). O QR é
gerado **no servidor**, na emissão, a partir de `NEXT_PUBLIC_APP_URL` — env
nossa, nunca entrada de usuário.

### 10. LGPD / exposição de dados — 🔵 S4, S6

**O que a página entrega a quem tem o protocolo** (medido no HTML servido):

> Tipo de documento: **Receita** · Paciente: **P. S.** · Profissional:
> **&lt;nome do médico&gt; · CRM 999999/ZZ** · Emitido em: **26/08/2026** ·
> selo da situação da assinatura

**O que NÃO chega** — nem à tela, nem ao payload RSC. Cacei 8 sentinelas no HTML
(37.061 bytes) e no flight payload (24.370 bytes), **0 ocorrências de cada**:
`title` (o nome completo), `pdfKey`, `signedPdfKey`, `signatureId`, `patientId`,
`id` do documento, `tenantId`, `createdBy`.

⚠️ E isso **não é sorte do `select`**: com o protocolo setado, a linha destrancada
**carrega tudo isso no banco** — medi, e o `SELECT *` devolve `title`, `pdfKey`,
`signedPdfKey`, `signatureId`, `patientId` e `tenantId` em claro. A única coisa
entre esses campos e a internet é o `select` campo a campo da página. **A trava
existe e está no lugar certo**: `verificacao-rota-publica.test.tsx:113` compara o
**conjunto exato de chaves** do `select` (`toEqual`), então acrescentar QUALQUER
campo reprova — e há mais quatro casos que varrem o HTML renderizado. É a forma
que o AGENTS.md cobra (a trava onde a decisão é tomada, e apagar a linha reprova).

**O 404 não distingue "nunca existiu" de "existiu"** — e a garantia é
**estrutural**, não de copy. A página tem um único ramo (`if (!documento)
notFound()`), e `documento` é `null` nos dois casos pela mesma razão: nenhuma
linha casou. Documento anterior à D56 tem `verificationProtocol` **nulo**, e
`NULL = <qualquer coisa>` nunca é verdadeiro — nem no `where` nem na policy. Não
existe URL que enderece um documento sem protocolo, então o caso "existiu" nem
chega a ser endereçável.

Existe um **oráculo de tempo** (mediana 330 ms para válido, 284 ms para inválido
— a segunda ida ao banco, a de `user`). Ele é real e **não serve para nada**:
para usá-lo é preciso já ter acertado 128 bits.

**A entropia foi MEDIDA, não aceita.** Extraí `generateVerificationProtocol` do
próprio `apps/web/lib/pdf-medical.ts` (os bytes do arquivo, não uma reescrita) e
rodei 300.000 amostras:

| O que a SPEC supõe | O que eu medi |
|---|---|
| CSPRNG | `randomBytes` do `node:crypto` ✅ |
| alfabeto de 32 | `"0123456789ABCDEFGHJKMNPQRSTVWXYZ"` = **32 símbolos distintos** (Crockford, sem I/L/O/U) ✅ |
| 26 caracteres | **26** em 300.000/300.000 ✅ |
| 128 bits | **127,998 bits** ✅ |
| sem viés na conversão byte→base32 | posições 1–25: **32 símbolos cada**, χ² entre 17,4 e 41,8 (normal para 31 g.l.) ✅ |
| — | **colisões em 300.000 amostras: 0** |

⚠️ **A única coisa que parece anomalia e não é**: a 26ª posição tem **8**
símbolos e **3,0000 bits**, não 5. É aritmética de base32, não defeito —
128 = 25×5 + 3, e os 3 bits que sobram do 16º byte preenchem o último caractere
com os 2 bits baixos zerados. O total continua exatamente 128. Quem olhasse só o
`TAMANHO_DO_PROTOCOLO = 26` e multiplicasse por 5 esperaria 130 bits e acharia
que faltam 2 — **não faltam**; os 128 declarados estão todos lá.

---

## Achados

### S1 🟡 — o protocolo, que É o segredo, atravessa o scrubbing do Sentry e sai da nossa fronteira

**Onde**: `packages/core/src/observability/sentry-options.ts:136-140`
(`stripQuery`), aplicado em `event.request.url` (linha 86) e nos cabeçalhos
seguros (linha 92-100, `referer` está no `SAFE_HEADERS`).

**Por que importa mais aqui do que em qualquer outra rota.** O
`withVerificationProtocol` diz, com todas as letras, que *"a defesa contra
enumeração é a ENTROPIA (…), não rate limit"*. Traduzindo: **o protocolo é um
bearer token e não há segunda linha.** Quem o tem, entra. Ele viaja no **caminho**
da URL — não na query.

**A prova.** Rodei o scrubber do projeto contra um evento representativo:

```
request.url  DEPOIS do scrub: https://app.zyma.com.br/verificar/JQC9Y9646VYAKRQ7086DHV2PXC
referer      DEPOIS do scrub: https://app.zyma.com.br/verificar/JQC9Y9646VYAKRQ7086DHV2PXC

O PROTOCOLO SOBREVIVEU?  url: true | referer: true
```

O comentário do próprio arquivo é honesto sobre o que ele faz — *"Mantém origem e
**caminho**, descarta a query"* —, e o desenho foi feito para o caso
`/pacientes?q=Maria`, onde o segredo está na **query**. Aqui o segredo está no
**caminho**, e é exatamente a metade que `stripQuery` preserva.

**Como se explora, em uma frase.** Qualquer erro de cliente ou de servidor numa
sessão de `/verificar/<protocolo>` manda o protocolo íntegro para o Sentry; quem
tiver acesso ao projeto no Sentry (ou o próprio Sentry) abre a URL e vê o tipo do
documento, as iniciais do paciente, o médico com CRM/UF e a data — sem ter o
papel na mão, que é a única coisa que o desenho supõe que o portador tenha.

⚠️ **A mesma porta já existe no `/p/{token}`** (o portal do paciente, cujo token
guarda PHI atrás de 2º fator). Não é achado deste sprint — mas é a mesma causa, e
o conserto é um só.

**Correção proposta** (não apliquei — o prompt pediu para não consertar): uma
regra de redação de **caminho** ao lado do `stripQuery`, com a lista de prefixos
que carregam segredo no path:

```ts
/**
 * Prefixos cujo PRÓXIMO segmento é SEGREDO (bearer), não identificador de tela.
 * ⚠️ Cresce junto com toda rota anônima nova que carregue token no caminho.
 */
const SEGMENTO_SECRETO = [/^\/verificar\/[^/]+/, /^\/p\/[^/]+/];

/** Mantém origem e caminho, descarta a query — e REDIGE segredo de caminho. */
function stripQuery(url: string): string {
  const corte = url.search(/[?#]/);
  const semQuery = corte === -1 ? url : `${url.slice(0, corte)}?[removido]`;
  return scrubText(redigirCaminho(semQuery));
}

function redigirCaminho(url: string): string {
  // `URL` normaliza e separa origem de caminho sem regex frágil sobre a origem.
  let u: URL;
  try { u = new URL(url); } catch { return url; }
  for (const re of SEGMENTO_SECRETO) {
    if (re.test(u.pathname)) {
      u.pathname = u.pathname.replace(re, (m) => m.replace(/\/[^/]+$/, "/[removido]"));
      break;
    }
  }
  return u.toString();
}
```

⚠️ Duas armadilhas neste conserto, e as duas já morderam este projeto antes:
o `beforeSend` cobre **só evento de erro** — `beforeSendTransaction` e
`beforeSendSpan` são portas separadas (o próprio arquivo documenta isso, e é por
onde a URL completa viaja em tracing), então `SPAN_URL_ATTRS` precisa da mesma
redação; e `referer` está em `SAFE_HEADERS`, que é um caminho **diferente** de
`request.url` — consertar um e não o outro deixa o segredo saindo pela metade
que ninguém olhou.

⛔ **E a trava tem de nascer junto, com as MESMAS expressões da regra** (a lição
do `\bbry\b`): um caso que planta `/verificar/<26 chars>` e exige `[removido]`, e
um caso meta que **reprova** se a lista de prefixos ficar vazia. Ela vai em
`packages/core` — é lá que a decisão mora, não no `apps/web` que consome.

**Reteste**: rodar o mesmo script de prova e exigir `url: false | referer: false`.

---

### S2 🟡 — a rota anônima aceita qualquer string e paga uma ida ao Neon por ela

**Onde**: `apps/web/app/(public)/verificar/[protocolo]/page.tsx:79-91` — o
`protocolo` vai do `params` direto para `withVerificationProtocol` e para o
`where`, sem passar por validação de forma.

**A prova.** 30 requisições em série com protocolos inválidos:

```
codigos: 404 ×30   (nenhum 429)
total: 9772 ms para 30 requisicoes  (~326 ms cada)
distintos: 404
```

E as entradas patológicas: `/verificar/AAAA…(5000 caracteres)` → **404**, com
transação e consulta ao banco pagas. Idem `%00`, unicode e o resto.

**Por que é 🟡 e não 🔴.** Não é caminho de enumeração — os 128 bits que medi
sustentam isso sozinhos, e o `rate limit em memória não vale entre instâncias`
está corretamente declarado como dívida. É **custo e disponibilidade** sobre um
projeto de **classe B**: um endpoint anônimo, sem teto, que abre uma transação no
Neon por requisição, e cuja fatura é de compute cobrado.

**A assimetria que denuncia o buraco**: a OUTRA rota anônima deste app,
`api/csp-report`, tem as duas defesas — `rateLimit(…, { max: 60, windowMs:
60_000 })` **e** teto de corpo antes de parsear, com o comentário explicando que
*"não se gasta CPU parseando JSON gigante de um endpoint anônimo"*. A rota nova
tem zero das duas.

**Correção proposta**, e a ordem importa — **a primeira é a que resolve de
verdade**, porque não depende de estado entre instâncias:

1. **Filtro de FORMA antes da ida ao banco.** O protocolo tem gramática fechada e
   conhecida: 26 caracteres do alfabeto Crockford. Isso rejeita ~toda a sujeira a
   custo zero, sem tocar no Neon:

   ```ts
   // O alfabeto é o de `generateVerificationProtocol` — importe a constante,
   // não copie a classe: cópia envelhece separado do gerador.
   const FORMA = new RegExp(`^[${ALFABETO}]{${TAMANHO_DO_PROTOCOLO}}$`);
   if (!FORMA.test(protocolo)) notFound();   // MESMO 404, sem consultar o banco
   ```

   ⚠️ O `notFound()` tem de ser o **mesmo** — se a forma inválida respondesse
   diferente, ela viraria oráculo de gramática, que é justamente o que a D56
   evita ao dar uma resposta só.
2. **Rate limit por IP** com o helper que já existe, reconhecendo no comentário
   que em serverless ele vale por instância — o que **eleva o custo** de uma
   enxurrada ingênua sem prometer o que não entrega.

**Reteste**: repetir as 30 requisições e exigir que os inválidos **não** produzam
consulta (contador de query do Prisma, ou `pg_stat_statements`), mantendo 404.

---

### S3 🟡 — a única prova automatizada da policy nova não roda em pipeline nenhum

**Onde**: `packages/db/test/verificacao-publica.rls.test.ts:66` —
`describe.skipIf(!process.env.RUN_DB_TESTS)`; e `.github/workflows/ci.yml`, job
**"Testes (admin, web, core, contracts)"**, cujos passos são
`pnpm --filter admin test`, `--filter web test`, `--filter @repo/core test`,
`--filter @repo/contracts test`. **`@repo/db` não está lá.**

**O que isso significa em concreto.** O teste é bom — são 10 casos e eles cobrem
exatamente o que importa (uma linha, tenant cruzado, protocolo vazio, documento
sem protocolo, contexto que não escreve). Só que **ninguém o executa**, a não ser
quem digitar `RUN_DB_TESTS=1` à mão. A policy `public_verification_lookup` é a
peça mais carregada do sprint: sem ela a rota dá 404 em protocolo válido; larga
demais, ela abre a tabela. E **ela não está no código** — está no catálogo do
Postgres, onde nem `tsc` nem lint alcançam.

**Não é hipótese.** O cabeçalho do `sonda-rls-tenant-charge.mts` registra que uma
policy deste banco **já caiu** por um `db:grants` rodado por engano em 14/08/2026,
e *"nada acusou"*.

**Por que 🟡 e não 🔴**: o controle está **correto hoje** — eu mesmo o medi contra
o banco, na área 1, e ele passou em todas as perguntas. O que falta é a rede que
pega a regressão de amanhã. E a dívida **está registrada** (**B425**, dono
`infra-developer`), o que o gate do sprint 2 já tratou como atenuante.

**Correção proposta**: acrescentar ao job `testes` do CI um passo
`RUN_DB_TESTS=1 pnpm --filter @repo/db test` contra um Postgres de serviço (ou,
no mínimo, contra o dev, em `schedule` noturno). ⚠️ Enquanto isso não existe, a
alternativa barata é uma **sonda** no estilo das que o repo já tem
(`packages/db/scripts/sonda-*.mts`) rodada no fechamento de sprint — e o
relatório do gate diz que ela rodou.

---

### S4 🔵 — a leitura de `user` não tem nenhuma das duas camadas que a de `Document` tem

**Onde**: `apps/web/app/(public)/verificar/[protocolo]/page.tsx:100-103` —
`prisma.user.findUnique({ where: { id: documento.createdBy }, select: { name,
crm, crmUf } })`, com o **client base**, fora de qualquer contexto.

**Os dois fatos, medidos:**

1. `user` **não tem RLS** — `relrowsecurity = false`, `relforcerowsecurity =
   false` (as outras cinco tabelas que conferi estão todas com as duas em
   `true`). E `zyma_app` tem `SELECT/INSERT/UPDATE/DELETE` nela. Sem contexto
   nenhum, o client base lê as **8 linhas** da tabela em dev.
2. **Nada trava esse `select`**. O teste dubla o cliente assim —
   `verificacao-rota-publica.test.tsx:74`:
   ```ts
   prisma: { user: { findUnique: async () => medico } },
   ```
   O dublê **não captura os argumentos**. Compare com o cuidado dado ao
   `Document`, cinco linhas acima (`selectUsado = args?.select`, depois
   `toEqual` sobre o conjunto exato de chaves).

**Por que é 🔵 e não 🟡 — e a honestidade importa aqui.** Alargar esse `select`
sozinho **não vaza nada hoje**: o payload RSC carrega só o que é **renderizado**,
e a página renderiza `name`, `crm` e `crmUf`. Confirmei isso na área 10 — nem
`createdBy`, que É selecionado do `Document`, aparece no payload. Então isto é
defesa em profundidade, não vazamento ativo. **Mas a tabela guarda `email`**, e a
assimetria é o problema: um campo a mais no `select` do `Document` reprova a
suíte; um campo a mais no `select` do `user` — na tabela **sem muro nenhum** —
passa calado.

**Correção proposta**: espelhar a trava do `Document`. Capturar `args.select` no
dublê do `user` e assertar o conjunto exato de chaves:

```ts
let selectDoMedico: Record<string, unknown> | undefined;
// ...
prisma: { user: { findUnique: async (args: { select?: Record<string, unknown> }) => {
  selectDoMedico = args?.select; return medico; } } },

it("🔴 o select do médico é mínimo — `user` não tem RLS, a trava é esta", async () => {
  await montar(docPadrao);
  expect(Object.keys(selectDoMedico ?? {}).sort()).toEqual(["crm", "crmUf", "name"]);
});
```

---

### S5 🔵 — `X-Powered-By: Next.js` na única superfície que gente de fora enxerga

Medido na resposta de `/verificar/<protocolo>` e também no 404. Entrega a stack e
facilita casar o alvo com CVE de versão. Pré-existente no app inteiro, mas esta
rota mudou quem lê. **Correção**: `poweredByHeader: false` no `next.config.ts`
(uma linha, sem efeito colateral). O gate do sprint 2 já registrou o vizinho
disto no **A10**.

---

### S6 🔵 — LGPD: a D55 escolheu bem, mas a classificação "metadado" veio de outro modelo de ameaça

**A pergunta que o prompt fez**: *"iniciais + tipo + médico + data identificam
alguém na prática?"*

**A resposta honesta é: para o destinatário pretendido, não muda nada; para quem
recebe o protocolo sem o papel, às vezes sim.**

No fluxo desenhado, quem tem o protocolo tem a **receita na mão** — com o nome
completo, o medicamento e a posologia. A página não lhe conta nada que ele já não
saiba. Esse raciocínio é sólido e é o que sustenta a D55.

Fora dele, o conjunto **é** identificante por composição: `RECEITA` + médico
nomeado com **CRM/UF** (e a especialidade dele é consultável no cadastro público
do CFM) + **data** + **iniciais**. Um médico atende ~20 pacientes por dia; as
iniciais cortam esse conjunto para tipicamente **um**. Para quem já sabe que
fulano consultou aquele profissional naquele dia — familiar, ex-cônjuge,
empregador —, a página **confirma**. E confirmar que alguém consultou um
psiquiatra ou um oncologista em determinada data é **dado de saúde** (LGPD art.
5º, II), sobre pessoa **identificável** (art. 5º, I) — que é o padrão da lei, não
"identificada".

⚠️ **O ponto que quero deixar registrado, e que não é sobre o campo escolhido e
sim sobre de onde veio a régua**: `docs/REGRA-ACESSO-DADO-CLINICO.md` classifica
como metadado *"que um documento foi emitido, quando, de que tipo — sem o corpo"*.
A rota respeita essa lista à risca. Só que aquela lista foi escrita para separar
**papéis dentro da clínica** (a secretária vê metadado, o médico vê conteúdo) —
um mundo onde todo leitor já tem vínculo com o paciente. Aqui o mesmo conjunto vai
para a **internet anônima**. A linha conteúdo×metadado não se transporta sozinha
entre os dois modelos de ameaça, e o próprio doc antecipa isso ao dizer que a
pergunta final é *"isto revela algo sobre a saúde do paciente?"*.

**O que proponho (nenhuma mudança de produto — é registro):**

1. **Escrever a base legal** da rota junto da D55 na SPEC. Para dado sensível de
   saúde, a hipótese aplicável é a **tutela da saúde por profissional** (art. 11,
   II, "f") — a conferência de autenticidade de receita pelo farmacêutico —, e
   ela precisa estar escrita antes do go-live, não depois de um pedido de titular.
2. **Registrar o raciocínio de minimização** que o desenho já faz: `patientInitials`
   em vez de nome (D66) e ausência do PDF (D55) são exatamente as duas escolhas
   que a ANPD esperaria ver justificadas. Hoje elas estão em comentário de código
   e merecem estar na decisão.
3. ⚠️ **A consequência prática que liga o S6 ao S1**: como o risco só se
   materializa quando o protocolo **viaja sem o papel**, a mitigação de LGPD desta
   rota **é** impedir que ele vaze. O S1 é hoje a maior porta conhecida por onde
   ele vaza sozinho.

⛔ **Não estou pedindo para tirar o nome do médico da tela** — sem ele a página
não cumpre a função (o farmacêutico precisa saber de quem é a receita), e o dado
do profissional é público por natureza. O que precisa existir é a **decisão
escrita**, com data e dono.

---

## O que NÃO deu para exercitar (e por quê)

| # | O que ficou de fora | Por quê | Consequência |
|---|---|---|---|
| 1 | **Cabeçalhos de um build de PRODUÇÃO** | não rodei `pnpm build`: a árvore está compartilhada com outro gate e o `AGENTS.md` proíbe dois gates escrevendo na mesma árvore. Li o ramo de produção do **Next 16.2.12 instalado** | a conclusão da área 8 sobre cache é **lida do pacote, não medida servindo**. Registro como **não verificado por execução** |
| 2 | **Server Action com id VÁLIDO disparada de `/verificar/*`** | para colher um id de ação de tela autenticada eu precisaria de sessão, que este ambiente não me dá | provei só o caso negativo: `POST` com `Next-Action` inválido → **404**. O argumento residual é que o `proxy.ts` se declara *"guard coarse"* e a checagem fina é server-side — **eu não conferi isso em todas as actions** |
| 3 | **QR em papel, com leitor real** | não há papel nem câmera aqui | é o mesmo gap **G4** já registrado no sprint 2 |
| 4 | **Banco de PRODUÇÃO** | proibido, e corretamente | tudo o que afirmo sobre policy e grants vale para **dev**. ⚠️ A migration **não** foi aplicada em produção (passo manual) — quem for medir lá refaz a sonda |
| 5 | **`pnpm audit` interpretado item a item** | 20 achados, todos pré-existentes e já registrados como **A10** no sprint 2 | não reabri; o sprint não move o lockfile |

---

## Observação de processo (não é achado do código)

⚠️ **Rodei em árvore compartilhada, e outro gate estava nela.** O `AGENTS.md`
manda registrar as três coisas, então:

1. **`git status` do início e do fim**: o `git diff --stat` é **byte a byte
   idêntico** nos dois momentos (9 arquivos, 285 inserções, 18 remoções). O único
   delta de árvore é um arquivo **não rastreado** que já existia quando entrei e
   não constava do instantâneo do prompt: `apps/web/test/zz-gate3-bancada.test.ts`
   (mtime 16:32), que se autodeclara *"BANCADA TEMPORÁRIA DO GATE
   `testar-sistema:features` do sprint 3 — APAGADO ao fim do gate"*.
2. **O veredito nomeia o commit**: 🟢 vale para a **árvore de trabalho sobre
   `45a538a`**, com o `diff --stat` acima. Não vale para nenhum commit, porque não
   há um.
3. **Duas coisas se moveram debaixo de mim, e nenhuma contaminou a medição**:
   - **A porta 3000 já estava ocupada** (PID 25892) por um dev server do
     `apps/web` servindo esta mesma árvore. **Eu a usei em vez de subir outra** —
     todas as medições HTTP saíram dela. Ela responde `environment:
     "development"`, o que é o esperado e o que justifica a ressalva do item 1 de
     "o que não deu para exercitar".
   - **O banco de dev cresceu durante o gate**: `Document` foi de **335** para
     **338** linhas, e **3** delas ficaram com `verificationProtocol` preenchido —
     não são minhas (as minhas saíram, conferido: `docs=0, users=0`). São da
     bancada do outro gate.

**Limpeza — o que eu criei e o que sobrou.** Semeei dois `Document` e um `user`
**sintéticos**, todos com o prefixo `sonda-seg-icp3`, em dois tenants sentinela
que não são id de organização nenhuma, e usando **o papel da aplicação**
(`zyma_app`) sob `withTenant` — nunca o owner para escrever. Apaguei tudo por
prefixo ao final e **conferi a sobra**: `docs=0, users=0`. Os quatro scripts
temporários (`packages/db/scripts/tmp-seg-*.mts` e o de catálogo) foram
**removidos** — o `git status` final confirma. ⛔ **Não alterei policy, não rodei
`migrate reset`, `db push` nem `--shadow-database-url`, e o `DIRECT_URL` só leu
catálogo** (`pg_policy`, `pg_class`, `information_schema`, `_prisma_migrations`)
— com uma exceção declarada: a conferência final da limpeza, que também foi
`SELECT`.

---

## Reteste — o que precisa passar quando os 🟡 forem consertados

| # | Comando/prova | Critério de aprovação |
|---|---|---|
| S1 | rodar `scrubSentryEvent` contra evento com `/verificar/<26 chars>` em `request.url` e em `headers.referer` | protocolo **ausente** nos dois; e o caso meta reprova com a lista de prefixos vazia |
| S2 | 30 requisições com protocolo malformado | 404 em todas **e zero consultas** ao banco; forma válida inexistente continua 404 |
| S3 | `RUN_DB_TESTS=1 pnpm --filter @repo/db test` **dentro do CI** | os 10 casos executam (não `skipped`); derrubar a policy à mão deixa o job **vermelho** |
| S4 | suíte de `apps/web` com `email: true` acrescentado ao `select` do médico | a suíte **reprova** |
| S5 | `curl -sD- /verificar/<x> \| grep -i x-powered-by` | **sem saída** |
| S6 | — | não é reteste: é `D*` escrita, com data e dono |

---
---

# 2ª rodada — RETESTE sobre `5a82e51`

> A 1ª rodada mediu a **árvore de trabalho** sobre `45a538a`, **antes** dos
> consertos dos outros gates. Depois dela entraram o `c47214a` (o sprint),
> o `52205f5` (polish de UI) e o `5a82e51` (**B432/D68**). Esta rodada mede
> **o commit**, não a árvore.

| | |
|---|---|
| **Data** | 26/08/2026, 20:50–21:40 (local, -03) |
| **Contra o quê medi** | o **commit `5a82e51`** de `dev`, árvore **limpa** (`git status --porcelain` **vazio** no início e no fim) |
| **Banco** | Neon **dev**. ⛔ Produção **não foi tocada**. Papel: `zyma_app` (`rolbypassrls=false`), medido no ato |
| **Servidor** | subi a 3000 pela ferramenta `preview_start` (name `web`) — a porta estava livre desta vez. ⛔ Nunca `pnpm dev` |
| **Semeadura** | prefixo `sonda-seg-icp3r2b` · **semeei 1 → contei 1 → apaguei → contei 0** (`LIMPEZA-OK`) |
| **Escrita em arquivo** | só **este** relatório. Os 5 scripts temporários foram apagados; `git status` final vazio |

## Veredito da 2ª rodada

# 🔴 — o código novo reintroduziu o F1 no eixo que ninguém travou.

O gate **muda de 🟢 para 🔴**. O motivo não é nada do que eu havia medido na 1ª
rodada — é **código escrito depois dela**. A paginação nova pôs um piso no eixo
**Y** e deixou o eixo **X** sem nenhum. Conteúdo clínico volta a sair da página,
num artefato que a invariante 6 torna imutável e que a D56 proíbe regerar.

| # | Sev | Uma linha | Novo? |
|---|---|---|---|
| **R1** | 🔴 | **token contíguo mais largo que a linha é desenhado PARA FORA do papel** — a metade horizontal do F1, que a trava do F1 não olha | **novo** |
| **R2** | 🟡 | o PDF **continua invocando duas normas do CFM** como cumpridas, na emissão, sem assinatura — os irmãos do B432 que o conserto passou ao lado | **novo** |
| **R3** | 🟡 | a metade "rodapé ICP" da trava do F1 ficou **inspecionando faixa vazia** depois que a D68 moveu o bloco | **novo** |
| **B430** | 🟡 | o protocolo atravessa o `stripQuery` — **segue como descrito, e por 4 canais, não 2** | reconfirmado |
| **B431** | 🟡 | sem filtro de forma e sem teto — **segue como descrito** | reconfirmado |
| **B425** | 🟡 | `@repo/db` fora do CI — **segue como descrito** | reconfirmado |

⚠️ **A pergunta da 1ª rodada continua no ar e é do dono**: o **B430** bloqueia o
go-live ou não? Ela não foi respondida, e o **R2** agora depende da mesma mesa.

---

## O que eu ATAQUEI e NÃO abriu (o que gastei tempo tentando)

| Alvo | Resultado | Prova |
|---|---|---|
| estourar o orçamento de **85 KB** (D57) pelo corpo | **❌ não consegui** | máximo alcançável **53,2 KB** em 52 páginas; tentei nome de paciente de 200 chars e clínica de 200 — não move |
| **DoS de CPU** pela paginação | **❌ não consegui** | pior caso de 52 páginas custa **64 ms**; 20 emissões em 1272 ms |
| **laço infinito / quadrático** na quebra de linha | **❌ não existe** | `flush()` sai cedo com linha vazia; 4000 `\n` não desenham nada e não paginam |
| vazar `title`/`pdfKey`/campo clínico no **payload RSC** — **contra a marcação NOVA** | **❌ não consegui** | 10 sentinelas, **0 ocorrências** no HTML (40.558 B) **e** no flight (26.561 B), com controle positivo |
| `error.digest` vazar diagnóstico | **❌ não vaza** | ver R4 |
| **500** na rota anônima (para chegar ao `error.tsx`) | **❌ não consegui** | 8 entradas hostis: 404 ou 400 do parser do Next, nenhum 500 |

---

## R1 🔴 — a palavra mais larga que a linha é desenhada PARA FORA do papel

**Onde**: `apps/web/lib/pdf.ts:100-124` (o `write` de `renderDocumentPdf`).

**O mecanismo, em três linhas do fonte.** A quebra só decide **quando descer**,
nunca **quando cortar**:

```ts
const flush = () => {
  if (!line) return;                        // ← linha 111: palavra sozinha NÃO é desenhada aqui…
  if (y < LIMITE_DO_CORPO) quebrarPagina(); // ← o único limite é o eixo Y
  page.drawText(line, { x: margin, y, size, font: f, ... });
```
```ts
if (f.widthOfTextAtSize(candidate, size) > width) flush();
line = line ? `${line} ${w}` : w;           // ← …e vira `line` mesmo estourando a largura
```

Quando um token contíguo é mais largo que a coluna, o `flush()` do teste de
largura encontra `line` vazia e **retorna sem desenhar**; o token vira a linha
inteira e é desenhado no `flush()` seguinte, **em `x = margin`, com a largura que
tiver**. O `pdf-lib` não recorta no MediaBox: a tinta simplesmente continua
depois da borda do papel, e **todo visualizador e toda impressora cortam ali**.

**A prova — medida no content stream do PDF gerado, não no fonte:**

```
--- GATILHO REALISTA 1 — URL de protocolo clínico colada na posologia
  linha em (x=56, y=631.89) tem 114 chars e 557pt de largura
     VISÍVEL no papel : "https://www.gov.br/anvisa/pt-br/assuntos/medicamentos/bulario/protocolo-clinico-e-diretrizes-terapeuticas-2026"
     INVISÍVEL (fora) : ".pdf"

--- GATILHO REALISTA 2 — posologia colada com os espaços perdidos
  linha em (x=56, y=646.89) tem 116 chars e 625pt de largura
     VISÍVEL no papel : "Tomar1comprimidode500mgdeamoxicilinaacadaoitohorasdurantesetediasapósasrefeiçõesprincipaisenãointerr"
     INVISÍVEL (fora) : "omperotratamento"

--- LIMITE — corpo inteiro num token só (4000 chars, ACEITO pelo Zod `max(4000)`)
  linha em (x=56, y=646.89) tem 4000 chars e 29348pt de largura   (o papel tem 595,28)
     → 3927 de 4000 caracteres desta linha NÃO aparecem
  páginas geradas: 1   (se paginasse, seriam ~52)
```

**Reprodução** (`apps/web`, com o alias das canárias):

```
renderDocumentPdf({ …, body: "A".repeat(4000) })
→ 1 página, 1 fragmento de texto em x=56, 29348pt de largura, 2,3 KB
```

**Por que é 🔴, e não uma cosmética de layout.**

1. **É literalmente o F1, no outro eixo.** O F1 foi tratado como bloqueio com a
   frase *"receita à qual faltam itens parece completa para quem a recebe"*. O
   piso de 180 resolveu o Y. O X ficou sem nada, e o mesmo desfecho voltou.
2. **É permanente.** O corpo entra no PDF de **origem**; assinado ele é imutável
   (invariante 6) e a **D56** proíbe backfill. Todo documento emitido entre hoje
   e o conserto fica assim para sempre.
3. **O gatilho não é adversarial.** Bastam ~**88 caracteres** sem espaço para
   cruzar a margem e ~**98** para sair do papel (Helvetica 11pt, coluna de
   483,28pt). Uma URL de protocolo clínico colada na posologia já basta — foi o
   gatilho 1, e ele **não é hipótese**: eu o gerei.
4. **A trava criada para esta exata classe não o vê.** Contraprova rodada contra
   o PDF do gatilho 1, com as duas regras de
   `verificacao-protocolo-e-pdf.test.ts:508-540`:
   ```
   regra "invade o QR"          → acusou 0 linha(s)   (a linha transbordada está em y=646, longe do QR)
   regra "invade o rodapé ICP"  → inspecionou 0 linha(s)
   ⇒ NENHUMA das duas olha o eixo X contra a borda do papel.
   ```

**O que atenua, e digo porque é verdade**: diferente do F1, o defeito **é
visível** — a linha encosta e atravessa a borda do papel, e o médico que baixa o
PDF pode notar. Não considero isso suficiente para baixar de 🔴: no caso de 4000
chars o papel mostra **uma linha aparentemente normal** e nada denuncia que 3927
caracteres ficaram fora.

**Correção proposta** (⛔ **não apliquei** — o prompt pediu para reportar).
A quebra precisa de um caso a mais: token que não cabe **sozinho** se parte por
caractere. No mesmo `write`, dentro do `flush`:

```ts
/**
 * ☠️ O EIXO X TAMBÉM PRECISA DE PISO. O `LIMITE_DO_CORPO` resolveu o Y (F1);
 * um token contíguo mais largo que a coluna continuava sendo DESENHADO fora do
 * papel, e o `pdf-lib` não recorta no MediaBox — quem recorta é a impressora.
 * ⛔ Não troque por `slice(0, n)`: cortar é PERDER conteúdo clínico. Quebra-se.
 */
const partirLargo = (t: string): string[] => {
  if (f.widthOfTextAtSize(t, size) <= width) return [t];
  const partes: string[] = [];
  let atual = "";
  for (const ch of t) {
    if (atual && f.widthOfTextAtSize(atual + ch, size) > width) { partes.push(atual); atual = ""; }
    atual += ch;
  }
  if (atual) partes.push(atual);
  return partes;
};
```
…e `flush()` passa a desenhar `partirLargo(line)` linha a linha, cada uma
respeitando o `LIMITE_DO_CORPO` (ou seja, cada parte pode paginar).

⛔ **E a trava nasce junto, medindo o que faltou medir**: para cada posição de
texto do content stream, `x + widthOfTextAtSize(texto, size) <= 595.28`. É uma
asserção só, e ela reprova hoje — confirme que reprova **antes** de aplicar o
conserto, senão você mediu o objeto errado de novo.

**Reteste**: `body: "A".repeat(4000)` produz **≥ 51 páginas**, nenhuma tinta
além de x=539,28, e o texto extraído contém os 4000 caracteres.

---

## R2 🟡 — o papel parou de afirmar UMA coisa; continua afirmando outras DUAS

O B432 corrigiu o rodapé ICP. Ataquei a **classe**, como o prompt mandou, e
extraí **toda** a tinta dos dois PDFs que saem do prédio. Sobraram duas
invocações de norma, impressas **incondicionalmente, na emissão**.

**Prova — o PDF de receita emitido agora (`signatureStatus` = `NAO_ASSINADO`, o default):**

```
  y=    146 | Dra. Ana Souza, CRM 123456/SP
  y=    104 | Documento emitido eletronicamente pela Zyma, conforme Resolução CFM nº 2.381/2024.  ◀── AFIRMAÇÃO
  y=     50 | A validade jurídica deste documento depende de assinatura digital ICP-Brasil (MP 2.200-2/2001). Confira a situação em:
```

⚠️ **As duas linhas estão na MESMA FOLHA, a 54 pontos uma da outra, e discordam.**
A de baixo (D68) diz que a validade **depende** de uma assinatura que o documento
não tem. A de cima (`apps/web/lib/pdf.ts:169`) invoca a **CFM 2.381/2024** como
cumprida. O gate `conserta-design-ruim` deste mesmo sprint já havia escrito a
premissa que fecha o raciocínio — *"sob a qual receita eletrônica sem assinatura
não é dispensável"* — mas a usou para argumentar sobre a **cópia da tela**;
ninguém olhou para a linha do **papel**.

**Prova — o PDF de PRONTUÁRIO, que é o insumo da assinatura e é gerado ANTES dela
(`apps/web/lib/actions/signature.ts:615`):**

```
  y=     70 | Aprovado por Dra. Ana Souza, CRM 123456 em 26/08/2026
  y=     46 | Registro eletrônico Zyma · Resolução CFM nº 1.821/2007 · página 1 de 1   ◀── AFIRMAÇÃO
```

Impresso em **todas** as páginas (`apps/web/lib/pdf.ts:441`), sem condição. E a
regra de negócio do próprio projeto (`docs/overnight/02-regras-de-negocio.md:48`)
diz: *"Prontuário sem papel: CFM 1.821/2007 + SBIS NGS2 ⇒ **exige ICP-Brasil**."*

**Um terceiro, menor, no mesmo lote** (`pdf.ts:434`): a linha
`Integridade (sha-256): <hash>` não diz **de que** é o hash. Ele é o
`contentHash` do **conteúdo estruturado**, não do arquivo PDF — quem tentar
conferi-lo contra o PDF nunca vai bater. E quando `contentHash` é nulo a linha
**some**, sem deixar traço de que a integridade não foi calculada.

**Por que 🟡 e não 🔴, e a distinção importa.** O B432 afirmava um **fato**
verificável e falso (*"Documento assinado digitalmente"* sobre `NAO_ASSINADO`).
Estas afirmam **conformidade com uma norma**, que é juízo jurídico — e **não é
meu**. Eu não aceito nem descarto risco em nome do dono. O que eu provo é
objetivo e suficiente para a mesa: **as duas linhas coexistem na mesma folha e se
contradizem**, e a segunda invoca uma norma que a doc do projeto diz exigir
ICP-Brasil. ⛔ E não provei que o PDF **não assinado** do prontuário chegue a
alguém de fora — a exportação diz servir *"a versão assinada, quando"* houver;
registro como não verificado.

**O que precisa acontecer** (é decisão, não conserto): uma **`D69`** com data e
dono, respondendo a mesma pergunta que a D68 respondeu para a linha vizinha —
o papel **afirma** conformidade, **aponta** para a rota viva, ou **cala**?
⚠️ Enquanto isso não existe, o sprint entrega um documento que se contradiz.

---

## R3 🟡 — a trava do F1 ficou inspecionando uma faixa vazia

**Onde**: `apps/web/test/verificacao-protocolo-e-pdf.test.ts:510` e `:534-541`.

A trava tem duas regras. A do QR funciona. A do rodapé ICP olha a faixa
`y ∈ [55, 90]` — e a **D68 mudou o rodapé de lugar**: ele passou a quebrar em 2
linhas, e o bloco, ancorado no piso e crescendo para cima, agora ocupa
**y = 50, 39 e 28**.

**Prova**, medida no PDF gerado:

```
  y=   50 | A validade jurídica deste documento depende de assinatura digi…
  y=   39 | https://app.zyma.com.br/verificar/JJJJ…
  y=   28 | Protocolo: JJJJ…
  faixa inspecionada pela trava: y ∈ [55, 90]
  → textos DENTRO da faixa: 0    *** A TRAVA NAO INSPECIONA NADA ***
```

O `if (naFaixaIcp)` **nunca entra**. E as três strings que ele compararia se
entrasse já são fósseis: `"Documento assinado"` foi removida do produto pelo
próprio B432, e `"Original disponível"` **não existe em lugar nenhum do
repositório** — só ali dentro.

A suíte passa (24/24, medido) porque uma asserção que não executa não reprova.
Hoje nada do corpo alcança aquela região (o `LIMITE_DO_CORPO` impede), então
**não há vazamento hoje** — é a rede de amanhã que caiu, exatamente 4 horas
depois de ser instalada. Existe inclusive uma zona cega real: texto em
`y ∈ [28, 55)` com `x < 475` sobrepõe o rodapé ICP e **não é visto por nenhuma
das duas regras**.

**Correção proposta**: a faixa deixa de ser número mágico e passa a ser derivada
de onde o rodapé é **realmente** desenhado, e a lista de textos permitidos passa
a vir das constantes (`TEXTO_ICP`, `buildVerificationUrl`) em vez de literais
copiados. ⚠️ Repare que a lição é a mesma do `\bbry\b`: literal copiado envelhece
separado da fonte.

**Reteste**: desenhar de propósito uma linha de corpo em `y = 45` e exigir que a
trava **reprove**.

---

## R4 🔵 — o `error.tsx` público: o `digest` não vaza, mas a tela nova é gatilho novo do B430

**`error.digest` — não vaza, e o mecanismo é este.** Li no Next **16.2.12
instalado** (`dist/server/app-render/create-error-handler.js:99-101`):

```js
err.digest = createDigestWithErrorCode(err, stringHash(err.message + (err.stack || '')).toString());
```

É um **hash de 32 bits** da mensagem + stack, com um sufixo `@E<código>`. Não é
reversível, e a `(public)/error.tsx` renderiza **só** o `digest` — `error.message`
não aparece na tela nem no `console.error` (`:37`). O componente está **certo**
neste ponto, e o sufixo `@E…` é fingerprint de classe de erro do Next, nada mais.

⚠️ **O que ele muda é outra coisa**: `apps/web/instrumentation.ts:27` exporta
`onRequestError = Sentry.captureRequestError`. Ou seja, **todo erro de servidor
na rota anônima vira evento no Sentry** — e o B430 já estabeleceu que o protocolo
sobrevive ao scrubber. A tela nova não cria o vazamento; ela cria uma **superfície
anônima que o dispara e que ninguém precisa estar logado para alcançar**.

⛔ Não consegui **executar** o boundary: 8 entradas hostis (`%00`, surrogate
solto, UTF-8 inválido, 5000 chars, travessias) devolveram 404 ou um 400 do parser
do Next, nenhum 500. O que afirmo sobre o `digest` é **lido do pacote instalado**,
não medido servindo — mesma ressalva da área 8 da 1ª rodada.

---

## Os três 🟡 já registrados — seguem como descritos?

### B430 (S1) — **segue, e é PIOR do que eu descrevi**

Rodei o scrubber do projeto de novo, contra `5a82e51`:

```
url       : https://app.zyma.com.br/verificar/Q11YTJTKMKJ39B8XJYYTQQKJSC
referer   : https://app.zyma.com.br/verificar/Q11YTJTKMKJ39B8XJYYTQQKJSC
exception : falha ao ler /verificar/Q11YTJTKMKJ39B8XJYYTQQKJSC
breadcrumb: GET /verificar/Q11YTJTKMKJ39B8XJYYTQQKJSC
O PROTOCOLO SOBREVIVEU? url: true | referer: true
```

⚠️ **Correção do meu próprio relatório**: eu havia reportado **dois** canais
(`request.url` e `referer`). São **quatro** — a **mensagem da exceção** e a
**mensagem do breadcrumb** também carregam o protocolo íntegro, porque `scrubText`
não tem padrão que reconheça 26 caracteres de base32. O conserto que propus (uma
regra de redação de caminho) **não cobre esses dois**: eles precisam da mesma
redação aplicada em `scrubText`, ou o segredo continua saindo por onde ninguém
olhou. `packages/core/src/observability/sentry-options.ts` está **byte a byte
idêntico** ao que medi na 1ª rodada.

### B431 (S2) — **segue exatamente como descrito**

`page.tsx:88-100`: `params` → `withVerificationProtocol` → `where`, sem filtro de
forma. Medido agora: 30 requisições em série com protocolo inválido →
**404 × 30, zero 429**, 13.111 ms (~437 ms cada, uma ida ao Neon por requisição).
Protocolo de **5000 caracteres** → 404 em 0,34 s, com transação paga.

### B425 (S3) — **segue exatamente como descrito**

`.github/workflows/ci.yml`, job de testes: `admin`, `web`, `@repo/core`,
`@repo/contracts`. **`@repo/db` não está lá** e `RUN_DB_TESTS` não é setado em
lugar nenhum do workflow — o próprio arquivo admite isso em comentário (`:154`).
`verificacao-publica.rls.test.ts:66` continua atrás do `describe.skipIf`.

---

## Reconferência por amostragem do que a 1ª rodada fechou

**Primeiro, o que sequer precisa ser re-medido.** `git diff c47214a 5a82e51`
mostra que **não mudaram**: `apps/web/proxy.ts`, `packages/db/src/tenant.ts`,
`packages/core/src/observability/sentry-options.ts`, `apps/web/next.config.ts`. E
dentro do `pdf-medical.ts` (que mudou), o diff **não toca uma linha** de
`generateVerificationProtocol` — nem `randomBytes`, nem `ALFABETO`, nem
`BYTES_DE_ENTROPIA`, nem o laço. **A medição de 127,998 bits da 1ª rodada
transfere; a allowlist do proxy e o GUC transaction-local também.**

**Segundo, o que re-medi contra o banco** (papel `zyma_app`, `bypass=false`):

| Pergunta | Medido agora |
|---|---|
| a policy existe e é **só leitura**? | `public_verification_lookup` **[r]**, `"verificationProtocol" = NULLIF(current_setting('app.verification_protocol', true), '')` |
| FORCE RLS em `Document`? | `relrowsecurity=true`, `relforcerowsecurity=true` |
| com o protocolo, quantas linhas? | `Document` = **1** |
| escalada de tenant | `Patient`=0 · `ProntuarioEntry`=0 · `PatientShareLink`=0 · `Appointment`=0 |
| GUC vazio `''` | **0** — fail-closed |
| sem contexto nenhum | **0** |
| `' OR '1'='1` como protocolo | **0**, sem erro |
| `%` (curinga) | **0** — a policy usa `=`, não `LIKE` |
| o GUC sobrevive à transação? | **não** (`current_setting` volta `''`) |

**Terceiro, a marcação nova (o vetor 1, refeito).** Semeei de novo o documento
com `title = "Receita de Perpetua Wanderleia Nogueira"` e mais 9 sentinelas, e
servi a rota:

```
HTTP 200 · 40.558 bytes (HTML)   |   RSC HTTP 200 · 26.561 bytes (flight)
Perpetua / Wanderleia / Nogueira        html=0 rsc=0
PDFKEYSENTINELAZZZ / SIGNEDKEY… / SIGID…  html=0 rsc=0
patientId / tenantId / id do doc / e-mail  html=0 rsc=0
```

⚠️ **Com controle positivo**, senão isto não prova nada: `P. N.`, `Sentinela
Medicozzz`, `CRM 999999/ZZ` e `Receita` aparecem **1×** cada, e
`role="presentation"` está no HTML. A página **renderizou** — e nenhuma sentinela
passou. **O `Alert`, o `role="presentation"` e o `h1` menor não abriram porta.**

**Quarto, cabeçalhos**: inalterados. Os seis de segurança chegam;
`X-Powered-By: Next.js` continua presente (**S5**); `Cache-Control: no-cache,
must-revalidate` continua sendo o ramo **dev-only** do Next — a ressalva da 1ª
rodada segue de pé, não medi build de produção.

---

## Observação de processo

1. **Árvore limpa no início e no fim.** `git status --porcelain` vazio nos dois
   momentos. Os 4 arquivos `zzz-gate-falhas-r2-*` do gate paralelo existiam
   durante a rodada e **sumiram** antes do fim — não são meus e não contaminaram
   nada meu.
2. **O veredito nomeia o commit**: 🔴 vale para **`5a82e51`**, árvore limpa.
3. **Semeadura e limpeza.** Prefixo `sonda-seg-icp3r2b`, 1 `Document` + 1 `user`
   sintéticos, em tenant sentinela, escritos pelo papel da aplicação sob
   `withTenant`. Limpeza com controle que exige conteúdo:
   `ANTES {docs:1, users:1} → APAGADOS {1,1} → DEPOIS {docs:0, users:0} → LIMPEZA-OK`.
   ☠️ **A 1ª versão do meu script de limpeza contava e apagava pelo client BASE** —
   `Document` está sob RLS e o papel da app não tem bypass, então a contagem dava
   **0** e o `DELETE` teria apagado **0 linhas em silêncio**, me devolvendo um
   "limpo" falso. Peguei porque a semeadura devolveu `docs: 0` logo depois de
   criar a linha. Tudo passou a ir por `withTenant`.
4. **Cinco scripts temporários** (`tmp-seg-r2-*`, em `apps/web/scripts` e
   `packages/db/scripts`) — **todos apagados**, `git status` final confirma.
5. ⛔ Não alterei policy, não rodei `migrate reset`, `db push` nem
   `--shadow-database-url`. Produção não foi tocada.
6. ⚠️ **Deixei o dev server da porta 3000 de pé** — os outros dois gates rodam em
   paralelo e podem estar usando. Foi subido por `preview_start` (name `web`).

---

## Reteste da 2ª rodada

| # | Prova | Critério de aprovação |
|---|---|---|
| **R1** | `renderDocumentPdf({ body: "A".repeat(4000) })` | **≥ 51 páginas**; nenhuma posição de texto com `x + widthOfTextAtSize > 539,28`; os 4000 chars presentes no texto extraído. ⛔ a asserção nova precisa **reprovar antes** do conserto |
| **R2** | — | não é reteste: é a **`D69`** escrita, com data e dono, sobre as duas invocações de norma |
| **R3** | desenhar uma linha de corpo em `y = 45` | a trava do F1 **reprova**. Hoje ela passa |
| **B430** | `scrubSentryEvent` com o protocolo nos **4** canais | ausente em `request.url`, `headers.referer`, `exception.values[].value` **e** `breadcrumbs[].message` |
| **B431** | 30 requisições com protocolo malformado | 404 em todas **e zero consultas** ao banco |
| **B425** | `RUN_DB_TESTS=1 pnpm --filter @repo/db test` **no CI** | os 10 casos executam (não `skipped`) |

---

# 3ª rodada — RETESTE sobre `6ce1d11`

> ⚠️ **Bloco colado pelo orquestrador da sessão, não escrito pelo gate.** O agente
> `security-auditor` produziu este relatório integralmente mas o harness dele
> proíbe gravar arquivos `.md` de relatório — ele entregou o texto e pediu que
> fosse anexado verbatim. Nenhuma medição abaixo é minha.

| | |
|---|---|
| **Contra o quê medi** | o commit **`6ce1d11`** de `dev`, árvore limpa no início |
| **Escrita minha em arquivo** | **nenhuma** — nem código, nem doc, nem banco |
| **Banco** | **não toquei** nesta rodada (⛔ produção idem). Nada semeado, nada a limpar |
| **Bancada** | scripts fora do repositório (scratchpad da sessão), apagados ao fim |
| **Árvore no fim** | 1 arquivo modificado: `docs/gates/icp-certillion-3-testar-sistema-falhas.md` (+616), **do gate paralelo**. `git status --porcelain -- apps packages scripts .github` = **0** |

## Veredito

# 🔴 — o R1 foi consertado onde eu o medi, e continua vivo nos dois lugares que o conserto não alcançou.

O **R1 e o R3 estão fechados** — ataquei os dois e não abriram. Mas o conserto foi aplicado ao `body` de `renderDocumentPdf`, e o mesmo defeito, com a mesma prova, segue em `renderProntuarioPdf` (o PDF **que é o insumo da assinatura ICP**) e na linha do médico — que **este sprint deixou 3 caracteres mais longa** e nunca ganhou quebra.

| # | Sev | Uma linha | Novo? |
|---|---|---|---|
| **R1** | ✅ | quebra dentro da palavra: linear o bastante, **não perde caractere**, 3 gatilhos + 200 corpos aleatórios limpos | fechado |
| **R3** | ✅ | trava nova é regra geral, lê o retângulo do QR compondo as `cm`, e resistiu ao envenenamento | fechado |
| **T1** | 🔴 | **`renderProntuarioPdf` não recebeu nem a quebra nem o saneamento** — R1 e G2 vivos no artefato que a ICP assina e a CFM guarda 20 anos, com campos **sem `.max()`** | **novo** |
| **T2** | 🔴 | a linha `nome, CRM 123456/SP` é `drawText` **cru**: acima de ~60–66 chars o **CRM sai do papel**; o Zod aceita **120**, e o `/UF` deste sprint encurtou a folga | **novo** |
| **T3** | 🟡 | cabeçalho de continuação (`patientName`) também é `drawText` cru — teto do Zod é 200, o papel comporta 57–86 | **novo** |
| **T4** | 🟡 | `clinicName` ficou **fora do saneamento**: CRLF ou `μ` no nome da clínica derruba **toda** emissão da clínica, com a mensagem crua da biblioteca | **novo** |
| **T5** | 🟡 | o saneamento **recusa** U+200B/200C/200D/2060/2011/2044 nomeando um caractere **invisível** — o médico não tem como achá-lo | **novo** |
| **T6** | 🔵 | a trava nova tem a regra certa e **nenhum caso que alimente** doctorName/patientName/clinicName; e mede texto **bold** com Helvetica regular | **novo** |
| **T7** | 🔵 | a quebra é ~**O(L^1,7)**; o que a segura é só o `max(4000)`, em outro arquivo, sem vínculo | **novo** |
| **G4** | 🔵 | redação nova não afirma mais validade ✅ — sobram "**este** documento" e "impressos no papel" numa tela que também serve `/p/[token]` | reconferido |
| **B430** | 🟡/🔴 (dono) | **12 canais**, não 4. Eu subcontei duas vezes | reconfirmado |
| **B431 / B425 / R4** | 🟡/🔵 | arquivos **byte a byte idênticos** ao que medi — seguem como descritos | reconfirmado |

---

## 1. R1 — o conserto: refiz os três gatilhos e ataquei a quebra nova

**Os três gatilhos que eu havia medido, agora contra `6ce1d11`:**

```
G1 URL colada na posologia    x maximo = 538.06  (papel 595.28)  ESTOURA? false   1 pag
G2 posologia 116 chars s/esp  x maximo = 535.86                  ESTOURA? false   1 pag
G3 "A".repeat(4000)           x maximo = 532.90                  ESTOURA? false   2 pag, 76 fragmentos
                              chars do body no papel: 4000 de 4000   PERDEU? false
```

Os 3.927 caracteres que saíam do papel voltaram. **Todos os 4.000.**

**É linear?** Não — é **~O(L^1,7)**, e eu meço o porquê no fonte: o `while` externo recalcula `widthOfTextAtSize(line)` sobre o **resto inteiro** a cada linha, e `line.slice(corte)` realoca o resto inteiro junto.

```
  L=  4000     28.5 ms      L= 16000    206.1 ms
  L=  8000     87.4 ms      L= 32000    715.1 ms
                            L= 64000   2446.1 ms   (x3,4 por dobra)
```

No teto do Zod (4.000) isso é **28 ms** — não é DoS, e a rota é autenticada com permissão `document:create`. **Mas o teto é a única coisa que segura, e ele mora em `apps/web/lib/actions/documents.ts:30`, sem nenhum vínculo com `pdf.ts`.** É o **T7** 🔵.

**Caso patológico de custo?** Procurei e **não achei**: `4000 espaços` = 3,4 ms, `4000 quebras de linha` = 5,4 ms, 40 tokens de 99 = 9,8 ms, `"i"×4000` (o k máximo) = 25,5 ms. E o laço **sempre progride** — `corte ≥ 1` garante que cada volta consome ao menos um caractere; `4000 "W"` + `clinicName` de 200 "W" terminou em 28 ms.

**Perde caractere ao partir?** **Não.** 200 corpos aleatórios de 20 a 920 caracteres, com espaços e quebras, alfabeto latino acentuado:

```
   corpos que PERDERAM caractere : 0   (pior delta 0)
   corpos que ESTOURARAM o papel : 0
```

E o **orçamento de 85 KB (D57) sobrevive**: pior caso continua sendo `"a\n"×2000` → **52 páginas, 53,9 KB** (era 53,2 KB antes do conserto).

---

## 2. T1 🔴 — o mesmo defeito, no PDF que a ICP assina

**Onde**: `apps/web/lib/pdf.ts:383-414` — o `write` de `renderProntuarioPdf`. Ele é **cópia da versão anterior** do outro `write`: `split(" ")`, `flush()` que sai cedo com `line` vazia, **nenhum laço de corte** e **nenhuma chamada a `prepararTextoParaPdf`**.

**Prova, medida no content stream:**

```
prontuário, evolucao = URL de bula de 122 chars
   (x=56, y=607.89) size=10.5 vai ate x=624.5   → 7 chars fora do papel
prontuário, conduta = "A".repeat(4000)
   (x=56, y=622.39) size=10.5 vai ate x=28070   → 3.923 de 4.000 chars fora do papel, 1 página

prontuário, conduta com CRLF        -> ERRO cru: WinAnsi cannot encode "" (0x000d)
prontuário, prescricoes com CRLF    -> ERRO cru: WinAnsi cannot encode "" (0x000d)
prontuário, conduta com μ (U+03BC)  -> ERRO cru: WinAnsi cannot encode "μ" (0x03bc)
```

**Por que é 🔴, com os mesmos quatro critérios que usei para o R1:**

1. **É o mesmo defeito**, não um parente.
2. **É mais permanente que o R1.** `signature.ts:615` gera este PDF, grava em `documents/{tenant}/prontuario/{id}.pdf` **e comita `prontuarioEntry.pdfKey`** — tudo **antes** de `assinarPdf`. Depois assina **por cima**. O que sai truncado é o que a ICP-Brasil atesta, e é o registro que a CFM 1.821/2007 manda guardar **20 anos**. E o bloco é idempotente (`if (!pdfKey)`): falhou a assinatura, o artefato truncado **fica** e é reaproveitado na retentativa.
3. **Não há teto.** `StructuredProntuarioSchema` (`packages/contracts/src/prontuario.ts:13-81`) **não tem um único `.max()`** em campo nenhum. O `max(4000)` que salva a receita não existe aqui.
4. **Nenhuma trava olha.** A suíte nova (`verificacao-protocolo-e-pdf.test.ts`) só exercita `renderDocumentPdf`.

⚠️ **O que eu NÃO executei**: o caminho ponta a ponta que faz `\r` chegar ao `content`. O mais provável não é o textarea (o navegador normaliza) — é `imported-record.ts:102` (`extraction: StructuredProntuarioSchema`, texto extraído de documento importado/OCR) e a saída do `LLMPort.structure()`. Registro como **raciocinado, não medido**; o que **medi** é que o renderer estoura o erro cru.

---

## 3. T2 🔴 — o CRM sai do papel, e foi este sprint que encurtou a folga

**Onde**: `apps/web/lib/pdf.ts:206` — `page.drawText(\`${input.doctorName}${registro}\`, {…font: bold})`. **`drawText` cru**: não passa pelo `write`, então não tem quebra; não passa pelo `prepararTextoParaPdf`, então não tem saneamento.

**Este sprint mexeu exatamente nesta linha** (`git diff 45a538a 6ce1d11 -- apps/web/lib/pdf.ts`):

```diff
-    `${input.doctorName}${input.doctorCrm ? `, CRM ${input.doctorCrm}` : ""}`
+  const registro = input.doctorCrm
+    ? `, CRM ${input.doctorCrm}${input.doctorCrmUf ? `/${input.doctorCrmUf}` : ""}`
```

O `/UF` acrescentou **3 caracteres** ao lado direito de uma linha que já não quebrava — ou seja, o sprint **empurrou nomes que antes cabiam para fora do papel**.

**Prova, medida:**

```
nome de 55 chars -> real(bold) x=540.5   ok
nome de 64 chars -> real(bold) x=584.7   ok
nome de 66 chars -> real(bold) x=598.5   ESTOURA — perde "P"     (de "/SP")
nome de 70 chars -> real(bold) x=619.5   ESTOURA — perde "56/SP"
nome de 80 chars -> real(bold) x=671.5   ESTOURA — perde " CRM 123456/SP" INTEIRO
```

Limiar: **60 caracteres** com letras estreitas, **66** com o nome que medi. O produto aceita **120** (`UpdateMyNameSchema`, `packages/contracts/src/user.ts:36`) e o cadastro (`SignupSchema`, `auth.ts:22`) **não tem `.max()` nenhum**.

**Por que 🔴**: o campo que some é a **identificação legal do prescritor** — exatamente o que o farmacêutico confere, e a razão de a rota `/verificar` existir. Some **em silêncio** (o nome truncado parece um nome), no PDF de **origem**, imutável depois de assinado, sem backfill pela D56. `Dra. Maria Aparecida da Conceição Gonçalves de Albuquerque Vasconcelos` = 70 caracteres. Não é entrada adversarial.

E `doctorName` com `μ` também derruba a emissão (`WinAnsi cannot encode "μ"`), porque o saneamento não chega aqui.

---

## 4. T3 🟡 · T4 🟡 · T5 🟡 — o resto do que o conserto não alcançou

**T3 — cabeçalho de continuação.** `pdf.ts:93` é `drawText` cru (o `prepararTextoParaPdf` foi aplicado, a **quebra** não). Medido: `patientName` de 200 chars (**o teto do Zod**, `patient.ts:46`) → a linha vai a **x=1663**, com **143 de 224 chars fora do papel**, em **toda** folha de continuação.

⚠️ **Corrijo meu próprio instinto**: o limiar é **57 chars** (letras largas) a **86** (estreitas), e um nome brasileiro realista de 65 chars **NÃO estoura** (termina em x=450,2). É 🟡, não 🔴 — e porque a identificação **íntegra** existe na 1ª página (`Paciente: …`, essa sim pelo `write`). O que se perde é a redundância da folha solta, que é justamente a razão declarada do bloco no comentário do código.

**T4 — `clinicName` fora do saneamento.** `pdf.ts:170` chama `write(input.clinicName)` **sem** `prepararTextoParaPdf`. Medido:

```
clinicName = "Clinica\r\nSao Paulo"  ->  ERRO: WinAnsi cannot encode "" (0x000d)
clinicName = "Clinica μ"            ->  ERRO: WinAnsi cannot encode "μ" (0x03bc)
```

O mecanismo é o que o próprio conserto documenta: `write()` faz `split("\n")` e deixa o `\r` **órfão** dentro do parágrafo, que o `drawText` não codifica. O raio é maior que o do `body`: um nome de clínica ruim **impede toda emissão de documento daquela clínica**, para todos os médicos, para sempre, com a mensagem em inglês da biblioteca no toast. *(A **largura** do `clinicName` está OK — o laço novo o quebra: 200 chars não estouram.)*

**T5 — o que o saneamento derruba.** Varri 22 caracteres. Ele **normaliza** NBSP, TAB, U+2007, U+3000, U+FEFF (todos são `\s` em JS) e **bloqueia** NUL, DEL, U+202E (RLO — bom, era vetor de spoofing) e emoji. Mas **`[^\S\n]` não alcança os zero-width que não são `\s`**:

```
BLOQUEIA  U+200B ZERO WIDTH SPACE (colar de HTML/Word)
BLOQUEIA  U+200C ZWNJ · U+200D ZWJ · U+2060 WORD JOINER
BLOQUEIA  U+2011 NON-BREAKING HYPHEN · U+2044 FRACTION SLASH
PASSA     U+00AD SOFT HYPHEN   <<< invisível, sobrevive até o papel
```

O que o médico lê no toast ao colar um U+200B:

> `O texto contém um caractere que não pode ser impresso no documento: "" (U+200B). Remova-o ou substitua por um equivalente e emita novamente.`

**Entre as aspas não há nada.** A assimetria é o defeito: NBSP e U+200B chegam pelo **mesmo gesto** (colar do Word/HTML); um é normalizado, o outro trava a receita e manda o médico caçar o invisível. Os dois pertencem ao `EQUIVALENTES` (`"​": ""`), não ao `throw`.

---

## 5. R3 — ataquei a trava nova; ela segurou (com uma folga)

✅ **A regra geral é a certa** e eu a rodei contra PDFs que **sei** que estouram: acusou o `doctorName` de 70 chars (até x=604) e o `patientName` de 200 (até x=1663). A regra funciona.

✅ **`retanguloDoQr` resiste ao envenenamento.** Tentei fazer o corpo do usuário plantar um `" Do"` antes do operador da imagem — o que faria a função ler a matriz errada ou devolver `null`:

```
corpo "Tomar 1 Dose ao dia Do inicio ao fim"
   1o " Do" do stream  -> contexto "1 0 0 cm\n/Image-7888911063 Do\nQ\n"   (a IMAGEM, não o texto)
   retangulo lido = x[475.3..539.3] y[28.0..92.0] lado=64.00pt
```

Não abre, e a razão é estrutural: o pdf-lib grava texto como **string HEX** (`<…> Tj`), então texto de usuário **nunca** aparece como literal no stream. ✅ O `posicoesDeTexto` também não é cego: `Tj` no stream = fragmentos vistos, em 12/76/54, sempre igual.

🔵 **T6 — onde a trava ainda tem folga**, e são duas:

1. **Nenhum caso alimenta `doctorName`, `patientName` ou `clinicName`.** Os 4 gatilhos do caso novo variam só o `body`. A regra é geral; o **espaço de entrada** não é. É por isso que T2, T3 e T4 passam por ela. Uma linha em `entradaValida({ doctorName: … })` já reprovaria — confirmei rodando a regra do teste contra o PDF.
2. **A trava mede tudo com Helvetica regular**, e a linha do médico é **HelveticaBold**. Para o nome que medi, real(bold) = 598,5 enquanto a trava mede 584,9 → **janela cega de 66–67 chars**. Para letras estreitas a janela fecha (0 chars). É estreito e depende das letras — 🔵, não 🟡 — mas o `posicoesDeTexto` já lê o nome da fonte no `Tf`, então usar a fonte certa é gratuito.

---

## 6. G4 e R4 — a redação nova, reconferida

✅ **A afirmação falsa saiu.** A tela não diz mais que *"o documento e o código de verificação continuam válidos"* quando a consulta ao banco não aconteceu. Está certo, e o comentário registra o porquê.

🔵 **Sobraram duas imprecisões, da mesma família:**

1. *"Não conseguimos consultar **este documento** agora"* — o artigo definido **pressupõe que o documento existe**, e é justamente o que esta tela não sabe (ela dispara igual para protocolo válido e para protocolo inventado). ⚠️ **Não é oráculo**: por disparar igual nos dois casos, não distingue nada — por isso 🔵 e não 🟡. "Não conseguimos fazer esta consulta agora" diria o mesmo sem pressupor.
2. *"o nome dela e o código de verificação estão **impressos no papel**"* — verdadeiro para `/verificar/…`, e **falso** para `/p/[token]`, que este mesmo boundary cobre (`apps/web/app/(public)/` tem exatamente `p/` e `verificar/`, e o docblock do arquivo declara os dois). O paciente que abre um link compartilhado não tem papel nenhum.

**R4 — reconfirmado, e continua ligado ao B430**: `apps/web/instrumentation.ts` é **byte a byte idêntico** e ainda exporta `onRequestError = Sentry.captureRequestError`. A tela pública segue sendo superfície anônima que dispara o B430.

---

## 7. B430 — a sua pergunta, com o número certo: **12 canais, não 4**

`packages/core/src/observability/sentry-options.ts` está **byte a byte idêntico** ao do sprint (`c47214a`). Rodei o scrubber do projeto contra um evento representativo e contra um span:

```
=== EVENTO DE ERRO (beforeSend / beforeSendTransaction)
  VAZA   request.url                https://app.zyma.com.br/verificar/Q11YTJTK…
  VAZA   request.headers.referer    https://app.zyma.com.br/verificar/Q11YTJTK…
  VAZA   transaction                /verificar/Q11YTJTK…
  VAZA   exception.values[0].value  falha ao ler https://app.zyma.com.br/verificar/Q11YTJTK…
  VAZA   breadcrumbs[0].message     GET /verificar/Q11YTJTK…
  VAZA   breadcrumbs[1].message     db query for Q11YTJTK…
  VAZA   tags.rota                  /verificar/Q11YTJTK…
  VAZA   message                    documento Q11YTJTK… nao encontrado
  ok     contexts.zyma.rota         [removido]
  ok     extra.protocolo            (removido)

=== SPAN (beforeSendSpan)
  VAZA   description                GET /verificar/Q11YTJTK…
  VAZA   data['url.full']           https://app.zyma.com.br/verificar/Q11YTJTK…
  VAZA   data['http.target']        /verificar/Q11YTJTK…
  VAZA   data['next.route']         /verificar/Q11YTJTK…

  CANAIS QUE DEIXAM O PROTOCOLO INTEIRO SAIR: 12
```

⚠️ **Segunda correção do meu próprio relatório.** Reportei 2 na 1ª rodada, corrigi para 4 na 2ª, e são **12**. `contexts` e `extra` são os únicos que a allowlist segura.

**Honestidade sobre o que cada canal significa.** O que provei é que **o scrubber não redige o protocolo em 12 campos**. Desses, os que o SDK preenche **sozinho, com o caminho concreto**, sem código nosso, são **quatro**: `request.url`, `referer`, `span.data['url.full']` e `span.data['http.target']`. Os outros oito exigem que alguma linha (nossa ou de biblioteca) interpole o protocolo — coisa que `exception.value` e `breadcrumb` de query fazem com frequência.

**A recomendação, reafirmada com o número certo — e ela mudou de forma.** O conserto que propus na 1ª rodada (redação de caminho dentro de `stripQuery`) cobre **4 dos 12**: `request.url`, `referer`, `url.full` e `http.target` — porque `SPAN_URL_ATTRS` os manda para o `stripQuery`. **Não cobre** `transaction`, `span.description`, `next.route`, `exception`, `breadcrumbs`, `message` e `tags`: esses passam por `scrubText`, que **não tem padrão que reconheça 26 caracteres de base32 Crockford**. Ou seja: a regra tem de nascer **no `scrubText`**, não só no `stripQuery`, ou o segredo continua saindo por oito portas.

**Minha recomendação ao dono, sem mudar de lado:** pela minha régua de exploração é **🟡** — o protocolo não é PHI por si, e explorá-lo exige acesso ao projeto no Sentry. Pela leitura estrita de LGPD sobre dado de saúde é **🔴** — quem abre a URL vazada vê tipo de documento, iniciais, médico com CRM/UF e data, sobre pessoa **identificável** (art. 5º, I), e vazamento a operador terceiro sem base legal escrita já é o dano. **Eu recomendo tratar como 🔴 e fechar antes do go-live da rota** — não porque a régua mudou, mas porque o número mudou: 12 canais numa rota cuja única defesa declarada é a posse do protocolo é grande demais para lançar com "resolvemos depois". ⛔ **Quem aceita o risco é você, não eu** — se a decisão for lançar assim, ela precisa de `D*` com data e dono.

---

## 8. R2 — a distinção do dono se sustenta em **um** dos dois casos, não nos dois

✅ **`pdf.ts:169` (CFM 2.381/2024) — a distinção se sustenta.** A linha diz *"Documento **emitido** eletronicamente pela Zyma, conforme Resolução CFM nº 2.381/2024"*. A doc do próprio projeto define essa norma como a que *"normatiza a **emissão** de documentos médicos"* (`docs/analise-compartilhamento-paciente.md:11`). A norma governa o ato de **emitir**, o ato **aconteceu**, e a frase afirma conformidade com ele. Nada nela depende de assinatura. **O dono está certo aqui.**

🔴 **`pdf.ts:441` (CFM 1.821/2007) — a distinção NÃO se sustenta, e o motivo é a regra de negócio do próprio projeto.** `docs/overnight/02-regras-de-negocio.md:48`:

> *"Prontuário sem papel: CFM 1.821/2007 + SBIS NGS2 ⇒ **exige ICP-Brasil**."*

A 1.821/2007 não é norma sobre um ato que aconteceu — ela é a norma cuja **condição de conformidade é exatamente a assinatura ICP**. Invocá-la num PDF gerado **antes** de `assinarPdf` é afirmar conformidade com a única coisa que ainda não existe. Isso é a estrutura do **B432**, não a do 2.381.

**E há um agravante que eu medi, não deduzi.** Extraí **toda** a tinta do PDF de prontuário:

```
   y= 70 | Aprovado por Dra. Ana Souza, CRM 123456 em 26/08/2026
   y= 58 | Integridade (sha-256): e3b0c44298fc1c14…
   y= 46 | Registro eletrônico Zyma · Resolução CFM nº 1.821/2007 · página 1 de 1

   contem "ICP"?  false      contem "MP 2.200"?  false
   contem "depende"?  false  contem "validade jurídica"?  false
```

**O prontuário não tem a ressalva da D68.** A receita ganhou a linha *"a validade jurídica deste documento depende de assinatura digital ICP-Brasil"* como contrapeso; o prontuário tem a invocação de norma **sem contrapeso nenhum**, mais um *"Aprovado por Dra. Ana Souza, CRM 123456"* que também afirma. E `drawVerificationFooter` não é chamado por `renderProntuarioPdf` — o próprio docblock declara o escopo.

⚠️ **E ele é persistido antes de assinar** (`signature.ts:615-630`): o PDF vai para o S3 e o `pdfKey` é comitado **antes** de `assinarPdf`. Falhou a assinatura (PSC fora do ar, certificado vencido, o timeout de 4 s de `signature.ts:127`), o artefato não assinado **fica** no storage, afirmando CFM 1.821/2007, e o bloco idempotente o reaproveita na retentativa.

**O que precisa acontecer**: a `D69` que eu pedi na 2ª rodada continua necessária, mas agora com escopo **menor e mais nítido** — ela não precisa mais decidir sobre a 2.381/2024 (o dono já decidiu, e a decisão se sustenta). Ela precisa decidir **só a linha do prontuário**: o papel **afirma** a 1.821/2007, **aponta** para a rota viva, ou **cala** até a assinatura existir? ⛔ Continua sendo juízo jurídico e continua não sendo meu.

---

## 9. Reconferência por amostragem — vetor 1, B431, B425

⚠️ **Corrijo a premissa do prompt**: a marcação da rota **não mudou de novo**. Medi por hash de objeto:

```
IDENTICO-r2 | apps/web/app/(public)/verificar/[protocolo]/page.tsx
IDENTICO-r2 | packages/core/src/observability/sentry-options.ts
IDENTICO-r2 | apps/web/instrumentation.ts        IDENTICO-r2 | apps/web/proxy.ts
IDENTICO-r2 | apps/web/next.config.ts            IDENTICO-r2 | .github/workflows/ci.yml
IDENTICO-r2 | packages/db/test/verificacao-publica.rls.test.ts
```

`git diff 5a82e51 6ce1d11` toca **7 arquivos**: `error.tsx`, `pdf-medical.ts`, `pdf.ts`, a suíte e 3 docs de gate. `page.tsx` é **byte a byte idêntico** ao que servi e varri na 2ª rodada; `packages/ui`, `packages/contracts` e o `pnpm-lock.yaml` **não aparecem no diff**; e o delta de `pdf-medical.ts` é **puramente aditivo** (89 `+`, zero `-`) — `derivePatientInitials`, `TEXTO_ICP` e `buildVerificationUrl` intactos.

**Conclusão, e o rótulo é honesto**: a saída renderizada da rota **não pode** ter mudado, então a medição ao vivo da 2ª rodada (10 sentinelas, `html=0 rsc=0`, com controle positivo) **transfere por identidade de bytes**. ⚠️ **Eu NÃO tornei a servir a rota nesta rodada** — não semeei banco e não subi servidor. Quem quiser prova de execução em `6ce1d11` refaz a varredura da 2ª rodada; ela vale, mas é derivada, não nova.

**B431** e **B425**: os arquivos onde eles vivem estão na tabela acima, **idênticos**. Seguem exatamente como descritos.

---

## Observação de processo

1. **Eu não escrevi um único arquivo no repositório** — nem código, nem doc, nem banco. Toda a bancada rodou fora da árvore, e foi apagada.
2. **Não toquei o banco.** Nada semeado nesta rodada, logo nada a limpar. ⛔ Produção não foi tocada; não alterei policy; não rodei `migrate reset`, `db push` nem `--shadow-database-url`.
3. **Não subi servidor**, então não deixei porta ocupada para o gate paralelo.
4. **A árvore terminou com 1 arquivo modificado, e não é meu**: o relatório do gate paralelo. `git status --porcelain -- apps packages scripts .github` = **0**.
5. **O veredito nomeia o commit**: 🔴 vale para **`6ce1d11`**, árvore sem alteração de código.

---

## Reteste — o que precisa passar

| # | Prova | Critério |
|---|---|---|
| **T1** | `renderProntuarioPdf({ content: { conduta: "A".repeat(4000) } })` | nenhuma posição com `x + width > 595,28`; os 4.000 chars no texto extraído; CRLF e `μ` na `conduta` **emitem** |
| **T2** | `renderDocumentPdf({ doctorName: "a".repeat(120), doctorCrm, doctorCrmUf })` | `, CRM …/UF` **inteiro** no papel; ⛔ a asserção precisa **reprovar antes** do conserto |
| **T3** | `patientName` de 200 chars + corpo multipágina | cabeçalho de continuação dentro do papel em **toda** folha |
| **T4** | `clinicName: "Clinica\r\nX"` e `"Clinica μ"` | emitem, sem `WinAnsi cannot encode` |
| **T5** | body com U+200B / U+200C / U+200D / U+2060 | **emite** (viram equivalente), não lança |
| **T6** | um caso com `doctorName`/`patientName`/`clinicName` longos na regra geral; e a regra usando a fonte lida do `Tf` | reprova hoje; passa depois de T2/T3 |
| **T7** | comentário em `pdf.ts` amarrando o custo ao `max(4000)` de `documents.ts:30` | — (é vínculo, não asserção) |
| **G4** | copy sem "este documento" e sem "impressos no papel" para `/p/[token]` | — |
| **B430** | `scrubSentryEvent` + `scrubSentrySpan` nos **12** campos | protocolo ausente nos 12; caso meta reprova se a lista de prefixos esvaziar |
| **R2** | — | é a **`D69`**, só sobre `pdf.ts:441` |

---

## Resumo executivo (5 linhas, para o dono)

1. **O conserto que pedi funcionou** — nenhuma receita perde mais texto pela lateral do papel, e provei com 200 documentos.
2. **Mas o mesmo defeito continua no prontuário**, que é o documento que a assinatura digital carimba e a lei manda guardar 20 anos — e lá não existe nem limite de tamanho.
3. **E o CRM do médico sai do papel** quando o nome dele passa de ~60 caracteres, coisa que o próprio cadastro permite até 120 — foi este sprint que encurtou a folga ao acrescentar a UF.
4. **O código de verificação vaza para o Sentry por 12 caminhos, não 4** como eu havia dito: numa rota cuja única tranca é esse código, recomendo tratar como bloqueio antes de ligar em produção — mas quem aceita esse risco é você, com decisão datada.
5. **O papel do prontuário ainda cita uma norma cuja exigência é justamente a assinatura que ele não tem** — a sua distinção vale para a receita, não para o prontuário; falta uma decisão sua só sobre essa linha.

---

# 4ª rodada — RETESTE sobre `2625e7c` (branch `fix/icp-s3-n03-e-residuo`)

> ⚠️ **Bloco colado pelo orquestrador da sessão, não escrito pelo gate.** O agente
> `security-auditor` produziu este relatório integralmente mas o harness dele
> proíbe gravar arquivos `.md` de relatório — mesmo caso da 3ª rodada.

| | |
|---|---|
| **Contra o quê medi** | commit **`2625e7c`**, árvore limpa no início **e no fim** (`git status --porcelain` = 0 nas duas pontas) |
| **Escrita minha em código** | **nenhuma permanente**. Três mutações aplicadas e revertidas + um arquivo de teste efêmero, apagado |
| **Banco** | Neon **dev**, papel `zyma_app`. Semeei **3 linhas** em `Document` e **apaguei as 3** (`RESTAM: 0`). ⛔ Produção não foi tocada |
| **Servidor** | `next dev --port 3009` (porta própria) + coletor de envelopes do Sentry em `127.0.0.1:9911`. **Os dois foram encerrados** |
| **Suítes no fim** | core **949 passed** · web **1116 passed / 64 skipped** · db **83 passed / 169 skipped** |

## Veredito

# 🔴 — o conserto do B430/D70 **resiste** (provado servindo). Mas o commit `0a36ca3` abriu um canal NOVO de dado pessoal para o Sentry, e a trava do próprio D70 aprova a reabertura dele.

| # | Sev | Uma linha | Novo? |
|---|---|---|---|
| **B430/D70** | ✅ | protocolo **redigido no envelope real**, servindo, com controle positivo e negativo | fechado no código |
| **V1** | 🟡 | a trava do D70 guarda a **função**, não a **fiação**: `beforeSendTransaction`/`beforeSendSpan` viram identidade e **949+1116+1313 casos seguem verdes** | **novo** |
| **V2** | 🔴 | o `captureIssue` novo de `documents.ts` manda o erro **cru** ao Sentry, e um erro do Prisma **ecoa `title = "Receita de <NOME COMPLETO DO PACIENTE>"`** — medido no envelope | **novo** |
| **V3** | 🟡 | o ramo `DomainError` **engole o alerta**: S3 fora do ar → toast + **zero evento no Sentry**, `cause` descartada, e a linha de log **afirma o que é falso** | **novo** |
| **V4** | 🟡 | `/p/{token}`: token vaza no envelope **real**, e a trava que "documenta a fronteira" usa uma string que **não tem a forma** do token do produto | **novo** |
| **V5** | 🔵 | o vínculo gerador↔scrubber é por **literal duplicado** em 4 arquivos, não por import | **novo** |
| **V6** | 🔵 | campos do evento que `scrubSentryEvent` não toca (`logentry`, `fingerprint`, `stacktrace`, `event.spans`) | **novo** |
| **V7** | 🔵 | a fronteira `\b … (?![0-9A-Z])` do padrão — 5 molduras medidas em que ele não redige | **novo** |
| **V8** | 🔵 | `pdf-geometria-do-papel.test.ts:416` passa VERDE com o título **"🔴 ACHADO ABERTO"** | **novo** |
| **T1 / T2** | ✅ | **fechados, medidos pelo gate**, não aceitos do relatório do evaluator | fechados |
| **B431 / B425 / S5** | 🔵/⚠️ | remedidos, **seguem exatamente como descritos** | reconfirmados |

## 1. B430/D70 — o motivo de eu ter voltado. **Resiste.**

O conserto nasceu em **`f8e07bb`**, depois do `6ce1d11` medido na 3ª rodada. Confirmado:
nenhum chapéu de segurança tinha olhado.

### 1.1 A prova que vale — **servindo**, envelope real do Sentry

```
=== envelope #14 transaction="GET /verificar/[protocolo]"
   request.url             = "/verificar/[protocolo]"
   trace.data[http.target] = "/verificar/[protocolo]"
   trace.data[http.route]  = "/verificar/[protocolo]"
   trace.data[next.route]  = "/verificar/[protocolo]"
   >>> PROTOCOLO INTEIRO no item?   false
   >>> rotulo [protocolo] presente? true
   >>> spans que ainda contem o protocolo: 0
```

**Controle negativo, vindo de um erro do próprio gate.** Um protocolo inventado
(`GATE4RODADAZZZZZZZZZZZZZZZ`) tem um **`O`**, letra que o alfabeto Crockford exclui —
e saiu inteiro:

```
=== envelope #13
   request.url = "/verificar/GATE4RODADAZZZZZZZZZZZZZZZ"
```

⚠️ Registrado como **erro do gate, não do código** — é a "asserção sobre o objeto errado"
dentro do instrumento de medida, e por pouco não virou um 🔴 falso. Mas o par vale: o #14
prova **redação** (o rótulo está lá), e o #13 prova que o mecanismo é **dependente da
FORMA** — que é a razão do V5.

### 1.2 O padrão contra o gerador de verdade

```
20000 protocolos REAIS em "GET /verificar/<p>" -> nao redigidos: 0
```

### 1.3 Redige até dentro de um erro do Prisma

No envelope real do `captureIssue`, o mesmo objeto que carrega o nome do paciente saiu com
`verificationProtocol: "[protocolo]"`.

### 1.4 O que foi ATACADO e NÃO abriu

`event.transaction` (o que "nunca tinha sido varrido") · `request.url` e `referer` ·
`exception.values[].value` · `breadcrumbs[].message` · `message` · `tags.*` ·
`breadcrumbs[].data` (apagado inteiro) · `span.description` + 9 atributos de `data` ·
`span.data['http.request.header.*']` (apagado) · `extra` · `user.username` ·
`contexts.*` fora da allowlist · `event.culprit` (não existe no SDK 10.67) ·
`beforeSendSpan` no modo span streaming · `localVariablesIntegration` (inerte: exige
`includeLocalVariables`, que o projeto não seta).

## 2. V1 🟡 — a trava do D70 guarda a FUNÇÃO, e a decisão está na FIAÇÃO

**Onde**: `packages/core/src/observability/sentry-options.ts:237-241` e
`sentry-options.test.ts:135-136`.

```ts
expect(opts.beforeSendTransaction).toBeTypeOf("function");
expect(opts.beforeSendSpan).toBeTypeOf("function");
```

`toBeTypeOf("function")` é satisfeito pela **identidade**. Mutação medida — as duas linhas
trocadas por uma função identidade:

```
@repo/core   949 passed  (0 failed)
web         1116 passed  (0 failed)
admin       1313 passed  (0 failed)
```

Contraste, no MESMO arquivo: trocar `beforeSend` por identidade **reprova 1 caso**.

🔴 **Por que importa**: o envelope que carregava o protocolo (§1.1) é **transação**, não
erro. Passa por `beforeSendTransaction` e `beforeSendSpan` — as duas fiações que a mutação
desliga. A mutação que a suíte inteira aprova **reabre o B430 no canal fotografado**.

## 3. V2 🔴 — o `captureIssue` novo manda o NOME COMPLETO DO PACIENTE para o Sentry

**Onde**: `apps/web/lib/actions/documents.ts:191-196` (commit `0a36ca3`).

O comentário do próprio commit afirma: *"O que NÃO vai é dado clínico nem o protocolo"*.
**A metade do protocolo é VERDADE. A metade do dado clínico é FALSA** — a frase fala dos
`fields`, mas o que também viaja é o **objeto de erro**, entregue inteiro a
`Sentry.captureException`.

```
──── envelope #5   type=event  event=error
--- exception.values[0].value ---
Invalid `tx.document.create()` invocation:
{
  data: {
    tenantId: "t_1", patientId: "p_1", kind: "RECEITA",
    title: "Receita de Maria Aparecida da Conceicao Goncalves",   <<<< 🔴
    pdfKey: "documents/t_1/p_1/receita-1.pdf",
    verificationProtocol: "[protocolo]",                          <<<< ✅ redigido
    patientInitials: "M.A.C.G."
  }
}
--- contem protocolo? --- false      --- contem [protocolo]? --- true
```

Reproduzido contra o banco de dev (validação lançada **antes de qualquer SQL**):

```
classe: PrismaClientValidationError
DEPOIS do scrubText — NOME sobrevive?      true
DEPOIS do scrubText — PROTOCOLO sobrevive? false
```

Cadeia medida: o `title` é montado como `<rótulo do tipo> de <patient.name>`
(`documents.ts:135`) → o Prisma ecoa o bloco `data` → o `catch` novo chama `captureIssue`
→ `scrubText` varre `exception.values[].value` → **não há padrão para nome de pessoa**, e
isso é declarado em `scrub.ts:92`. A defesa do projeto contra nome é a allowlist do
`scrubContext`, que não alcança texto livre.

🔴 **Por que 🔴 e não 🟡 neste projeto**: (a) o sprint **criou** o canal — antes de
`0a36ca3` este `catch` devolvia `e.message` ao toast, que é local; (b) dado de saúde — o
título associa pessoa identificável a ato clínico; (c) **o comentário desliga a próxima
checagem**, que é a estrutura exata do B432.

⚠️ **Alcance honesto**: o eco medido é o de `PrismaClientValidationError`, que dispara em
descompasso client↔schema — a janela de deploy. E este sprint **tem uma migration
(`20260826150000`) aplicada em dev e NÃO em produção**. As outras famílias foram
raciocinadas, não medidas.

## 4. V3 🟡 — o ramo `DomainError` engole o alerta

**Onde**: `apps/web/lib/actions/documents.ts:181-190`. Medido com o adapter S3 apontado
para endpoint morto:

```
  putObject / getDownloadUrl
     classe: StorageError   instanceof DomainError = true
     ramo  : TOAST=e.message  SENTRY=NAO
     cause (perdida?): "Could not load credentials from any providers"
```

1. **S3 fora do ar ⇒ zero evento no Sentry.** O `warn` do logger não tem parâmetro de erro
   (`logger.ts:101`): `cause`, `stack` e `name` somem. O commit afirma o contrário.
2. **A linha de log mente**: diz *"o documento tem conteúdo que não se imprime"* sobre um
   `StorageError`. Mesma classe do B432, agora no log.
3. **`StorageConfigError` fala infraestrutura ao médico**: a mensagem cita nomes de
   variável de ambiente e vai verbatim ao toast, por ser `DomainError` — o que o commit se
   propôs a eliminar, sobrevivendo pela porta da regra de classe.

⚠️ Cega o pior cenário: **produção mal configurada ⇒ toda emissão falha ⇒ nenhum alerta.**

## 5. V4 🟡 — o irmão `/p/{token}`

```
🔴 VAZA em request.headers.referer = http://localhost:3009/p/DOAhM7x0o_RIru5NTzx8IQ
```

A trava documenta fronteira que não existe: usa uma string de 32 hex enquanto a forma real
é `randomBytes(16).toString("base64url")` (22 chars). `20000 tokens REAIS: redigidos = 0`.
O caso passa, mas mira em objeto que o produto não produz. ⚠️ Atenuante: `/p/{token}`
**tem** rate limit e 2º fator — por isso 🟡.

## 6–9. V5 a V8 (🔵)

- **V5** — vínculo gerador↔scrubber por literal duplicado em 4 arquivos. Mutação do
  alfabeto reprova 3 casos (não é silencioso, daí 🔵), mas os três são cópias em
  `apps/web`; quem mudar o formato deixa `scrub.ts` para trás e ~95% dos protocolos
  deixam de ser redigidos.
- **V6** — `logentry`, `fingerprint`, `stacktrace` e `event.spans` não são varridos por
  `scrubSentryEvent`. Inofensivos hoje. ⚠️ **Regra permanente candidata**:
  `includeLocalVariables` **nunca** pode ser ligado neste projeto.
- **V7** — 5 molduras em que o padrão não redige (colado a minúscula/dígito/underscore
  antes, seguido de maiúscula/dígito). Nenhum call-site vivo produz.
- **V8** — `pdf-geometria-do-papel.test.ts:416` passa verde com título "🔴 ACHADO ABERTO".
  O B439 foi consertado no mesmo commit que escreveu o caso.

## 10. T1 e T2 — fechados, medidos pelo gate

T2: nomes de 55/66/70/120/160 chars, fonte lida do `Tf`, decodificação WinAnsi correta —
nenhuma tinta passando da borda e o CRM presente. ⚠️ Correção de rumo registrada: os cinco
reprovaram na 1ª execução com erro de codificação — **defeito do instrumento**, 0x97 é o
travessão em WinAnsi. Teria sido cinco 🔴 falsos.

T1: conduta de 4.000 chars sem perda · CRLF · U+03BC · U+200B · NBSP emitem · cirílico dá
erro NOSSO em português. T5 e T6 fechados junto.

## 11. A trava do `select` da rota anônima — atacada, segurou

Apagado o bloco `select` inteiro de `page.tsx:98-105`: **2 failed**. ✅ Reprova por
apagamento, não só por inversão.

## 12. Reconferência

**B431** 🔵 aberto: 30 requisições inválidas → 404×30, nenhum 429, cada uma custando ida ao
Neon. **B425** ⚠️ aberto: a suíte da policy sai `10 skipped`, excluída do CI por decisão
escrita em `ci.yml:166-170`. ✅ `@repo/core` **está** no CI, logo `protocolo-nao-vaza.test.ts`
roda em PR. **S5** 🔵: `X-Powered-By` segue presente.

**Zero delta de dependência**: `pnpm-lock.yaml` idêntico ao da 3ª rodada. Sem delta em
IDOR, secrets, auth/sessão e upload/SSRF — medido por identidade de objeto.

## Reteste — o que precisa passar para virar 🟢

| # | Prova | Critério |
|---|---|---|
| **V2** | `issueDocument` falhando com erro do Prisma | o nome do paciente **não** aparece em nenhum campo; ⛔ a asserção precisa **reprovar antes** do conserto |
| **V1** | as três saídas de `baseSentryOptions` | os três **redigem**; trocar qualquer um por identidade reprova |
| **V3** | `StorageError` dentro de `issueDocument` | toast **genérico** E `captureIssue` chamado; o log não afirma "conteúdo não imprimível" |
| **V4** | fixture do `/p/{token}` | gerada pela FORMA real, nunca literal |
| **V5** | 500 saídas do gerador de protocolo por `scrubText` | nenhuma sobrevive |
| **V8** | título e comentário de `pdf-geometria-do-papel.test.ts:416` | descrevem o estado de hoje |
| **B431** | 30 requisições inválidas | ao menos um 429 — **ou** `D*` do dono |
| **B425** | a suíte de `packages/db` | a suíte da policy executando — **ou** `D*` do dono |

## Observação de processo

Árvore byte a byte igual ao `2625e7c` no fim (3 mutações + 1 arquivo efêmero, todos
revertidos). Banco de dev limpo (`RESTAM: 0`). Portas 3009 e 9911 devolvidas. Nada em
produção. **Dois erros do próprio gate registrados de propósito** (o protocolo com `O`
fora do alfabeto e o travessão WinAnsi) — cada um teria virado 🔴 falso, e os dois são a
classe que o `AGENTS.md` marca como dominante aqui.

---

# 5ª rodada — escopo fechado nas ~309 linhas do `747014e`

> ⚠️ **Bloco colado pelo orquestrador da sessão.** O gate produziu o relatório
> integralmente; o harness dele proíbe gravar `.md` — e o enunciado exigia
> árvore byte a byte limpa, o que exclui as duas coisas ao mesmo tempo.

**Alvo**: HEAD `5885e51` · o delta de `747014e` em três camadas + o delta de
`5f9fc1e` em `verificacao-publica.rls.test.ts`.

## Veredito: 🟢 — as ~309 linhas não abrem porta 🔴

Zero 🔴. Um 🟡 novo (W1), três 🔵. **Primeira rodada desta reabertura sem vermelho.**

## Os quatro ataques

**Ataque 1 — o `ECO_DE_CONSULTA` é filtro por FORMA. Segura.**
Bancada com Prisma **real**, controle positivo e contagem de casos vazios:

```
casos COLETADOS : 7   VALIDOS : 5   VAZIOS : 2
🔴 VAZOU   CONTROLE POSITIVO (o detector funciona)
✅ contido  PrismaClientValidationError        <- a forma do V2/R4
⬜ vazio    PrismaClientKnownRequestError      (não ecoou o data)
✅ contido  erro do driver Postgres 22P02      <- carregava o nome, foi cortado
⬜ vazio    PrismaClientInitializationError
🔴 VAZOU   erro do S3 com corpo XML           <- forma CONSTRUÍDA pelo gate
🔴 VAZOU   prosa ANTES do eco                 <- forma CONSTRUÍDA pelo gate
```

As duas que vazaram foram fabricadas: nenhuma existe neste código. Varredura de
`apps/web/lib`, `apps/web/app` e `packages/core/src` por erro de texto livre
interpolando nome/título de paciente — um acerto, sem relação.

**Ataque 2 — o `deleteObject`. Fechado como cross-tenant, ABERTO como colisão.**
Toda chave apagada ∈ chaves gravadas; prefixo `documents/<tenant>/<patient>/`;
zero `..`. Emissão do tenant B falhando não toca objeto do tenant A. Path
traversal fechado **por construção**: `patientId` tem de casar um `Patient.id`
sob RLS, e os dois caminhos de criação montam `data` campo a campo.

**Ataque 3 — o caminho pós-commit. Não vaza.**
Sem protocolo, sem `pdfKey`, sem nome, sem `X-Amz-Signature` — nem no reportado,
nem no retorno. A frase registrada não afirma falha de emissão.

**Ataque 4 — o painel. Não imprime.**
DOM de 7690 chars, varrendo `innerHTML` **e todo atributo de todo elemento**:
zero `pdfKey`, zero protocolo, zero assinatura presignada. `window.open` recebe
`noopener`. A fronteira servidor→cliente é o guarda real: `revisao/page.tsx:249`
mapeia 5 campos explícitos.

## Reteste da 4ª rodada

| | Estado | Prova |
|---|---|---|
| **V1** 🟡 | ✅ fechado, **por mutação** | identidade em `beforeSendTransaction` → 2 failed / 17 passed. As travas guardam a FIAÇÃO agora |
| **V2** 🔴 | ✅ fechado | Prisma real, nome na mensagem crua (âncora) → envelope final sem o nome |
| **V3** 🟡 | ✅ fechado | os dois ramos discriminam |
| **V5** 🔵 | ✅ fechado | 500 saídas reais do gerador: 0/500 sobrevivem |
| **V8** 🔵 | ✅ fechado | `grep "ACHADO ABERTO"` devolve zero |
| **V6/V7** 🔵 | inalterados | o delta não os toca |
| **B431 / B425** | inalterados, **por decisão do dono** | não reabertos |

**B443**: conserto da CLASSE certa. Varredura do repositório: nenhum outro
`deleteMany({})` sem `where` em teste.

## 🟡 W1 — a chave do PDF é `Date.now()`, e agora existe um `deleteObject` atrás dela

`apps/web/lib/actions/documents.ts:156`. Duas emissões concorrentes do mesmo
`(tenant, paciente, kind)` no mesmo milissegundo produzem a **mesma chave**:

```
chave da 1ª (COMITADA) : documents/org_.../pac_.../receita-1772000000000.pdf
chave que a 2ª apagou  : documents/org_.../pac_.../receita-1772000000000.pdf
PDF da linha comitada ainda no bucket? false
```

**Novo do `747014e`.** A colisão é pré-existente; antes ela **sobrescrevia** o
objeto. O `deleteObject` converteu "PDF errado" em "PDF nenhum" — permanente pelas
próprias invariantes.

**Correção**: sufixo `randomUUID()` na chave. ⛔ **NÃO usar o
`verificationProtocol`** (o atalho óbvio): a chave entra na URL presignada, no
histórico do navegador e no `Referer` do S3 — seria reabrir a B430/D70 pela porta
da correção.

## 🔵 W2 · W3 · W4

- **W2** `sentry-options.ts:95` — o `.replace` corta do match em diante; prosa antes
  do eco sobrevive. Sem call-site vivo.
- **W3** `:128-130` — só `values[].value` é varrido; `type` e `stacktrace` passam.
  Irrelevante pelo `captureIssue`. `includeLocalVariables` não está ligado.
- **W4** `revisao/page.tsx:132` — `findMany` sem `select` carrega `pdfKey` e
  `verificationProtocol` no servidor; o guarda é o mapa explícito 117 linhas abaixo.

☠️ **Erro do instrumento, registrado**: a 1ª versão do reteste do V3 construía
`DomainError` fora da árvore de módulos que a action enxerga; o `vi.resetModules()`
quebrou o `instanceof` e **todo caso caía no ramo default**. O V3 "passou" por
vacuidade e só a âncora denunciou. **5º erro de instrumento desta sessão.**

---
