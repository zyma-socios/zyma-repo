#!/usr/bin/env node
/**
 * GUARD DE ACESSO A DADO DO ADMIN (G1, D5) — espelha
 * `scripts/check-clinical-access.mjs`.
 *
 * ⚠️ Em dev o Admin conecta como owner (BYPASSRLS): NÃO há RLS embaixo. Este
 * guard é a barreira principal. Endurecido após a auditoria do Sprint 3
 * (6 pontos cegos) — cada regra abaixo fecha um.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ELE COBRA
 *
 *   1. ACESSO A MODEL POR ALLOWLIST. Qualquer `prisma.<model>` cujo model NÃO
 *      esteja em MODELS_PERMITIDOS (negócio + infra/auth do Admin) falha —
 *      seja clínico (Patient, Consent, Appointment, WhatsAppThread…) ou apenas
 *      desconhecido. É allowlist, não blacklist: uma tabela PHI NOVA nasce
 *      barrada, sem ninguém precisar lembrar de acrescentá-la a uma lista de
 *      proibidos (docs/REGRA-ACESSO-DADO-CLINICO.md, "O caso do Admin").
 *
 *   2. SQL CRU. `$queryRaw`/`$executeRaw`(+`Unsafe`) escapam da análise estática
 *      (o SQL vive numa template string, e a neutralização apaga o conteúdo).
 *      Barrados por padrão em todo o Admin; ÚNICA exceção: o `SELECT 1` do
 *      health check.
 *
 *   3. IMPORT DE `@repo/db` FORA DO HELPER. `from "@repo/db"`, `require("@repo/db")`
 *      e `import("@repo/db")` (dinâmico). `import type … from "@repo/db"` é
 *      ISENTO (tipo é apagado em compile, não acessa banco). Só
 *      `lib/business-data-access.ts` e as EXCECOES (com motivo) podem.
 *
 *   4. USO do client `prisma` fora do helper/EXCECOES (belt-and-suspenders).
 *
 *   5. Campo/relação CLÍNICA dentro de um `select`/`include` (a armadilha do §4
 *      da REGRA: `include` traz conteúdo inteiro sem citar campo).
 *
 * Por que um script e não ESLint: a restrição é de ARQUITETURA, não de sintaxe.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ESCOPO E RAIZ
 *
 * Raiz derivada de `import.meta.url` (robusto a cwd). Varre `app/`, `lib/`,
 * `scripts/` (recursivo) MAIS os `*.ts` soltos na raiz de `apps/admin`
 * (`instrumentation.ts`, `next.config.ts`, futuro `middleware.ts`) — não
 * recursivo, para não reescanear as pastas acima.
 *
 * ⚠️ CI: este guard roda no `lint`, não no `build`. O pipeline de produção
 * PRECISA rodar `pnpm --filter admin lint` (ver docs/specs/SEGURANCA-ADMIN.md).
 */
import process from "node:process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url)); // apps/admin/scripts
const RAIZ = join(AQUI, ".."); // apps/admin

/** Pastas varridas recursivamente. */
const ESCOPO = ["app", "lib", "scripts"];

/** O ponto único autorizado a importar `@repo/db`. */
const HELPER = join("lib", "business-data-access.ts");

/** Health check: única exceção à regra de SQL cru (o `SELECT 1`). */
const HEALTH = join("app", "api", "health", "route.ts");

/** O próprio guard: contém os padrões que procura (em regex/mensagens). */
const SELF = join("scripts", "check-admin-access.mjs");

/**
 * Exceções ao uso/import de `@repo/db`, cada uma com o motivo. Exceção sem
 * motivo é exceção que ninguém revisa depois. (Continuam sujeitas às regras de
 * model-allowlist, SQL cru e select clínico — a exceção é só para tocar o banco.)
 */
const EXCECOES = new Map([
  [
    join("lib", "admin-audit.ts"),
    "Grava AdminAuditLog (prisma.adminAuditLog.create) — contrapartida obrigatória de cada leitura. Não lê dado de negócio.",
  ],
  [
    join("lib", "admin-auth.ts"),
    "Instância Better Auth do Admin: o prismaAdapter usa o cliente base para as tabelas Admin* de auth.",
  ],
  [
    HEALTH,
    "Health check faz `SELECT 1` no banco (sem sessão, corpo público).",
  ],
  [
    join("scripts", "create-admin-user.mjs"),
    "Provisionamento manual do AdminUser (fora do runtime da app).",
  ],
  [
    join("scripts", "audit-tail.mjs"),
    "Lê SÓ A PRÓPRIA TRILHA (prisma.adminAuditLog.findMany) — somente leitura, fora do runtime da app. Existe porque não há tela para a AdminAuditLog (DIV7), então conferir se uma ação virou linha é hoje inverificável. Não lê dado de negócio, e não pode passar a ler: esta entrada libera só TOCAR o banco; as regras de model-allowlist, SQL cru e select clínico continuam valendo para ele. Se um dia precisar de dado de negócio, o caminho é a tela da DIV7, não este script.",
  ],
]);

/**
 * ALLOWLIST de models do Prisma que o Admin pode tocar — negócio + infra/auth.
 * Nomes na forma de PROPRIEDADE do client (camelCase). QUALQUER `prisma.<outro>`
 * (clínico ou desconhecido) falha. Acrescentar aqui exige revisão consciente.
 */
const MODELS_PERMITIDOS = new Set([
  // Negócio (leitura via business-data-access.ts)
  "organization",
  "member",
  "subscription",
  "planChangeIntent",
  // Sprint 10 — a linha do tempo do cliente. Só LEITURA: quem escreve é o
  // webhook do `apps/web`. O painel não tem GRANT de escrita nesta tabela, e o
  // motivo está no `grant-admin-write.sql` — o valor do registro vem de ele NÃO
  // poder ter sido escrito por quem está sendo auditado.
  "subscriptionEvent",
  // Sprint 14 — o histórico de cobrança do cliente. Mesma forma da de cima: só
  // LEITURA, quem escreve é o webhook do `apps/web`, e o painel não tem GRANT de
  // escrita. NÃO é PHI: é dinheiro — valor, fatura, período de serviço e o
  // código de recusa do Stripe. Não há campo onde caiba texto do usuário.
  //
  // ⚠️ A vizinhança aqui engana. `tenantCharge` fica ao lado de
  // `companyLedgerEntry` na lista e as duas falam de dinheiro, mas são domínios
  // opostos: esta é do CLIENTE, com `tenantId` e sob RLS; aquela é da EMPRESA,
  // sem `tenantId` de propósito. Quem for acrescentar leitura nova aqui confere
  // de qual dos dois lados está — misturar os dois é exatamente o que o gate de
  // segurança do sprint 9 elogiou não ter acontecido.
  "tenantCharge",
  // Financeiro DA ZYMA (Sprint 9). Dado da EMPRESA, não de clínica e não
  // clínico: quanto gastamos, quanto entrou, quanto sobrou. Sem `tenantId` e
  // sem RLS de propósito — não há tenant a isolar. ⚠️ Não confundir com
  // `financeTransaction` e irmãos, que são o financeiro DA CLÍNICA, por tenant,
  // sob RLS, e continuam FORA desta lista.
  "companyLedgerEntry",
  "partnerPayout",
  // Custos variáveis da Zyma (Sprint 12). Mesma família das duas acima: quanto
  // a EMPRESA paga por consulta e por assinatura digital. Sem `tenantId`, sem
  // RLS, e o `zyma_app` sem acesso nenhum — nem leitura. O guard barrou as duas
  // por default, que é o comportamento certo: tabela nova nasce fechada e entra
  // aqui por revisão, não por conveniência.
  // Saldo em caixa da Zyma (Sprint 13) — mesma família das de cima.
  "companyCashBalance",
  "companyCostRule",
  "companyCostTier",
  "usageCounter",
  "tenantEntitlementOverride",
  "planEntitlement",
  "planPricing",
  "aiUsageEvent",
  // Suporte (SPEC-WEB-SITE Sprint 4 / SPEC-ADMIN-OPERACAO Sprint 3).
  //
  // ⚠️ TRATE O CORPO COMO DADO PESSOAL SENSÍVEL. O assunto e as mensagens são
  // texto LIVRE da clínica e PODEM conter dado de paciente. A ausência de anexo
  // (D44), o aviso na tela e o teto de 5.000 caracteres são MITIGAÇÃO de uma
  // porta, não classificação do dado — foi por isso que o gate de segurança do
  // sprint 3 escalou para `full`.
  //
  // Uma versão anterior deste comentário dizia "NÃO é PHI", e o mesmo texto
  // estava ao lado do GRANT. Comentário assim é convite a conceder mais na
  // próxima tabela — corrigido no fechamento do sprint 3.
  //
  // ⚠️ LEIA ISTO ANTES DE AUDITAR A LISTA: RESPONDER UM CHAMADO ESCREVE DUAS
  // TABELAS DO TENANT QUE **NÃO** ESTÃO AQUI — `Notification` e `AuditLog`.
  //
  // Elas ficam de fora de propósito, e o painel continua sem poder tocá-las por
  // conta própria: a escrita acontece dentro de `packages/db/src/support-reply.ts`
  // (`recordAdminSupportReply`), um módulo ESTREITO que só sabe fazer a resposta
  // de suporte — assinatura fixa `{ tenantId, ticketId, adminUserId, body }`, sem
  // nenhum parâmetro que escolha tabela, tipo de aviso ou ação de auditoria.
  //
  // Por que o código mora lá e não aqui (decisão do dono, 07/08/2026): a resposta
  // é UMA transação de cinco escritas que o `apps/web` também executa. Duplicá-la
  // no painel poria a mesma regra em dois lugares, e o dia em que o web mudasse
  // `nextStatusAfterAdminReply` o desencontro cairia justamente na trilha de
  // auditoria. A alternativa de chamar o web por HTTP trocaria atomicidade por
  // rede — resposta perdida no caminho, e o admin sem saber se chegou.
  //
  // O custo consciente: este guard só varre `apps/admin`, então a capacidade
  // SUMIU do allowlist que alguém audita. Este comentário é a mitigação exigida
  // pela decisão — quem revisar a lista acha o fato sem ler o código todo.
  "supportTicket",
  "supportMessage",
  // Avisos de plataforma (SPEC-ADMIN-OPERACAO Sprint 2). NÃO é PHI e nem chega
  // perto: `Announcement` é conteúdo da Zyma para as clínicas (título, corpo em
  // texto puro, janela e segmentação), global por desenho (D50). O painel lê e
  // escreve os avisos; de `AnnouncementRead` ele lê só a CONTAGEM agregada de
  // quem dispensou — nunca a lista de quem, que é dado de tenant sob RLS.
  "announcement",
  "announcementRead",
  // Suspensão de clínica (Sprint 8, D61-D66). O painel cria a suspensão e
  // escreve a reativação; NÃO é PHI — é estado comercial de acesso, com o motivo
  // em enum fechado justamente para não haver campo onde caiba dado de paciente
  // (D62). O `zyma_app` só LÊ esta tabela: com escrita, a clínica suspensa
  // apagaria a própria suspensão (ver a migration `20260810000000`).
  "tenantSuspension",
  // Infra/auditoria + auth do Admin
  "adminAuditLog",
  "adminUser",
  "adminSession",
  "adminAccount",
  "adminVerification",
  "adminTwoFactor",
]);

/**
 * Relações/campos CLÍNICOS que não podem aparecer num `select`/`include` — a
 * armadilha do §4 da REGRA (o include traz conteúdo sem citar campo clínico).
 * Defesa secundária: a principal contra PHI é a allowlist de models acima.
 */
const RELACOES_CLINICAS = [
  "patient",
  "prontuarioDraft",
  "prontuarioEntry",
  "document",
  "consultationSession",
  "draft",
  "entry",
  "consent",
];

/* ── Regras baseadas em regex sobre a fonte só-código ─────────────────────── */

/** `prisma.<model>` — capturado para conferir contra a allowlist. */
const RE_MODEL = /\bprisma\.([A-Za-z][A-Za-z0-9_]*)/g;

/** SQL cru: `.$queryRaw` / `.$executeRaw` (+ `Unsafe`). */
const REGRA_RAW = {
  id: "sql-cru",
  re: /\.\$(?:query|execute)Raw(?:Unsafe)?\b/g,
  msg: "executa SQL CRU — indecidível estaticamente (o `Patient` pode estar na string). Barrado no Admin; a única exceção é o SELECT 1 do health check.",
};

/** Uso do client `prisma` fora do helper/EXCECOES. */
const REGRA_PRISMA = {
  id: "uso-prisma",
  re: /\bprisma\./g,
  msg: "usa o client `prisma`. Só lib/business-data-access.ts pode — mova a leitura para lá.",
};

/**
 * Import de `@repo/db` — cobre estático (`from`), dinâmico (`import(...)`) e CJS
 * (`require(...)`); ISENTA `import type … from "@repo/db"`. Line-based: casa o
 * especificador (uma string) na fonte com comentários removidos e strings
 * preservadas, e devolve a linha exata.
 */
function importsDeRepoDb(fonte) {
  const out = [];
  const especificador = /["']@repo\/db["']/;
  const linhas = fonte.split("\n");
  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i];
    if (!especificador.test(linha)) continue;
    // Dinâmico / CJS: nunca type-only.
    if (/\b(?:require|import)\s*\(\s*["']@repo\/db["']/.test(linha)) {
      out.push({ linha: i + 1, trecho: 'import/require("@repo/db")' });
      continue;
    }
    // Estático `… from "@repo/db"`.
    if (/from\s*["']@repo\/db["']/.test(linha)) {
      // `import type { X } from "@repo/db"` é apagado em compile — não acessa banco.
      if (/^\s*import\s+type\b/.test(linha)) continue;
      out.push({ linha: i + 1, trecho: 'from "@repo/db"' });
    }
  }
  return out;
}

/**
 * Campo/relação clínica dentro de um bloco `select`/`include`. Varredura com
 * balanceamento de chaves, não regex solta — mesma técnica do guard do web.
 */
function clinicasEmSelect(src) {
  const achados = [];
  const abre = /\b(select|include)\s*:\s*\{/g;
  let m;
  while ((m = abre.exec(src)) !== null) {
    let profundidade = 1;
    let i = m.index + m[0].length;
    while (i < src.length && profundidade > 0) {
      if (src[i] === "{") profundidade++;
      else if (src[i] === "}") profundidade--;
      i++;
    }
    const bloco = src.slice(m.index, i);
    for (const rel of RELACOES_CLINICAS) {
      const pedido = new RegExp(`\\b${rel}\\s*:\\s*(true|\\{)`);
      if (pedido.test(bloco)) {
        achados.push({ indice: m.index, trecho: `${m[1]}: { … ${rel} … }` });
      }
    }
  }
  return achados;
}

/* ── Varredura ────────────────────────────────────────────────────────── */

/** Arquivos de código sob `dir`, recursivo. */
function arquivos(dir) {
  const out = [];
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) {
      if (nome === "node_modules" || nome === ".next" || nome === ".turbo") continue;
      out.push(...arquivos(caminho));
    } else if (/\.(tsx?|mjs|js|jsx)$/.test(nome)) {
      out.push(caminho);
    }
  }
  return out;
}

/** `*.ts`/`*.mjs`/… soltos na RAIZ (não recursivo) — configs e instrumentation. */
function arquivosRaiz() {
  const out = [];
  for (const nome of readdirSync(RAIZ)) {
    const caminho = join(RAIZ, nome);
    let st;
    try {
      st = statSync(caminho);
    } catch {
      continue;
    }
    if (st.isDirectory()) continue;
    if (/\.(tsx?|mjs|js|jsx)$/.test(nome)) out.push(caminho);
  }
  return out;
}

const mesmasLinhas = (trecho) => "\n".repeat((trecho.match(/\n/g) ?? []).length);

/** Remove só COMENTÁRIOS (strings preservadas) — para casar o import de módulo. */
function semComentarios(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, mesmasLinhas)
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/**
 * Remove comentários E strings — para casar padrões de CÓDIGO (`prisma.<model>`,
 * `$queryRaw`, uso de `prisma.`). PRESERVA A CONTAGEM DE LINHAS (cada trecho
 * vira o mesmo número de `\n`), senão o guard aponta a linha errada — pior que
 * não avisar, porque queima a confiança na ferramenta.
 */
function neutralizar(src) {
  return semComentarios(src)
    .replace(/"(?:[^"\\]|\\.)*"/g, '""')
    .replace(/'(?:[^'\\]|\\.)*'/g, "''")
    .replace(/`(?:[^`\\]|\\.)*`/g, (t) => `\`${mesmasLinhas(t)}\``);
}

// Lista completa: raiz (não recursivo) + pastas do escopo (recursivo), dedup.
const listaCompleta = [...arquivosRaiz()];
for (const base of ESCOPO) {
  try {
    listaCompleta.push(...arquivos(join(RAIZ, base)));
  } catch {
    // pasta ausente: nada a checar
  }
}

const achados = [];
const vistos = new Set();

for (const caminho of listaCompleta) {
  const rel = relative(RAIZ, caminho);
  if (vistos.has(rel)) continue;
  vistos.add(rel);
  if (rel === SELF) continue;
  // Testes descrevem comportamento; não são caminho de request.
  if (/\.(test|spec)\.(tsx?|mjs|js|jsx)$/.test(rel)) continue;

  const bruto = readFileSync(caminho, "utf8");
  const src = neutralizar(bruto); // só código
  const srcCmt = semComentarios(bruto); // strings preservadas

  const linhaDe = (fonte, index) => fonte.slice(0, index).split("\n").length;

  const registra = (fonte, regra) => {
    regra.re.lastIndex = 0;
    let m;
    while ((m = regra.re.exec(fonte)) !== null) {
      achados.push({
        rel,
        linha: linhaDe(fonte, m.index),
        regra: regra.id,
        msg: regra.msg,
        trecho: m[0].trim(),
      });
    }
  };

  /* ── Regras que valem para TODO arquivo (inclusive helper e EXCECOES) ── */

  // 1. Model fora do allowlist (clínico ou desconhecido).
  RE_MODEL.lastIndex = 0;
  let mm;
  while ((mm = RE_MODEL.exec(src)) !== null) {
    const model = mm[1];
    if (MODELS_PERMITIDOS.has(model)) continue;
    achados.push({
      rel,
      linha: linhaDe(src, mm.index),
      regra: "model-fora-allowlist",
      msg: `\`prisma.${model}\` está fora do allowlist de negócio do Admin (clínico ou desconhecido). PHI/tabela nova nasce barrada; se legítimo, some a MODELS_PERMITIDOS com revisão.`,
      trecho: `prisma.${model}`,
    });
  }

  // 2. SQL cru — barrado em todo lugar, menos o SELECT 1 do health.
  if (rel !== HEALTH) registra(src, REGRA_RAW);

  // 5. Campo/relação clínica em select/include.
  for (const a of clinicasEmSelect(src)) {
    achados.push({
      rel,
      linha: linhaDe(src, a.indice),
      regra: "relacao-clinica-em-select",
      msg: "pede uma relação/campo CLÍNICO num select/include. O Admin nunca toca dado clínico.",
      trecho: a.trecho,
    });
  }

  /* ── Regras que pulam o helper e as EXCECOES registradas ── */
  if (rel === HELPER) continue;
  if (EXCECOES.has(rel)) continue;

  // 3. Import de @repo/db (estático/dinâmico/CJS; isenta `import type`).
  for (const imp of importsDeRepoDb(srcCmt)) {
    achados.push({
      rel,
      linha: imp.linha,
      regra: "import-repo-db",
      msg: "importa @repo/db. Só lib/business-data-access.ts pode — mova a leitura para lá.",
      trecho: imp.trecho,
    });
  }

  // 4. Uso do client prisma.
  registra(src, REGRA_PRISMA);
}

/* ── Saída ────────────────────────────────────────────────────────────── */

if (achados.length === 0) {
  console.log(
    "✓ acesso a dado do Admin: @repo/db só no helper, models dentro do allowlist, sem SQL cru nem dado clínico",
  );
  process.exit(0);
}

console.error("");
console.error("  ⛔ ACESSO A DADO FORA DA REGRA DO ADMIN");
console.error("");
console.error("  D5: só lib/business-data-access.ts toca @repo/db.");
console.error("  REGRA-ACESSO-DADO-CLINICO.md: o Admin só toca models de NEGÓCIO,");
console.error("  nunca clínicos, e nunca por SQL cru.");
console.error("");
for (const a of achados) {
  console.error(`  ${a.rel.split(sep).join("/")}:${a.linha}  [${a.regra}]`);
  console.error(`    ${a.msg}`);
  console.error(`    trecho: ${a.trecho}`);
  console.error("");
}
console.error(`  ${achados.length} ocorrência(s).`);
console.error("");
console.error("  Uso legítimo de @repo/db com motivo próprio? Acrescente o");
console.error("  arquivo a EXCECOES neste script COM o motivo. Model clínico e");
console.error("  SQL cru NÃO têm exceção (fora o SELECT 1 do health).");
console.error("");
process.exit(1);
