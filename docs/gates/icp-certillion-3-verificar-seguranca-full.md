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
