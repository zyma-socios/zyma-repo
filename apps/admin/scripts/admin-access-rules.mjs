/**
 * REGRAS DO GUARD DE ACESSO A DADO DO ADMIN — o coração do
 * `check-admin-access.mjs`, extraído para um módulo importável (G1, D5).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO EXISTE SEPARADO DO ENTRYPOINT
 *
 * Espelha `scripts/clinical-access-rules.mjs` (o guard equivalente do
 * `apps/web`, endurecido pela B37): o `.mjs` original fazia tudo no escopo de
 * módulo — varria o disco e dava `process.exit` na hora do import, então não
 * tinha como ser exercido por teste. O pentest do Sprint 6 (B375) mostrou o
 * MESMO defeito que a B37 já tinha achado no guard do web: duas formas de ler
 * `Patient` (colchete, alias) passavam pelo guard em silêncio, DENTRO do
 * único arquivo autorizado a tocar `@repo/db`
 * (`lib/business-data-access.ts`). O guard nasceu depois da B37 mas nunca
 * herdou o mesmo hardening.
 *
 * Aqui mora a DETECÇÃO, em duas funções puras e testáveis:
 *   - `analisar(bruto)`  → dado o texto de UM arquivo, devolve os achados;
 *   - `varrer(raiz)`     → aplica `analisar` em todo o ESCOPO, com as EXCECOES.
 *
 * O entrypoint (`check-admin-access.mjs`) só chama `varrer`, imprime e sai.
 * O teste (`apps/admin/test/admin-access-guard.test.ts`) chama as duas.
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
 *      B375: a mesma checagem agora reconhece o modelo por NOTAÇÃO DE
 *      COLCHETE (`prisma["patient"]`) e por ALIAS — qualquer variável
 *      atribuída diretamente ao identificador `prisma` importado
 *      (`const db = prisma; db.patient.findFirst(...)`). Rastreia o CONJUNTO
 *      de identificadores que apontam para o client (`prisma` + aliases
 *      achados no próprio arquivo), não só o literal `prisma`.
 *
 *   2. SQL CRU. `$queryRaw`/`$executeRaw`(+`Unsafe`) escapam da análise estática
 *      (o SQL vive numa template string, e a neutralização apaga o conteúdo).
 *      Barrados por padrão em todo o Admin; ÚNICA exceção: o `SELECT 1` do
 *      health check. Receiver-agnóstico por desenho — não depende de saber se
 *      é `prisma.$queryRaw` ou `tx.$queryRaw`, então alias não abre furo aqui.
 *
 *   3. IMPORT DE `@repo/db` FORA DO HELPER. `from "@repo/db"`, `require("@repo/db")`
 *      e `import("@repo/db")` (dinâmico). `import type … from "@repo/db"` é
 *      ISENTO (tipo é apagado em compile, não acessa banco). Só
 *      `lib/business-data-access.ts` e as EXCECOES (com motivo) podem.
 *
 *   4. USO do client `prisma` (ou de um alias seu) fora do helper/EXCECOES
 *      (belt-and-suspenders).
 *
 *   5. Campo/relação CLÍNICA dentro de um `select`/`include` (a armadilha do §4
 *      da REGRA: `include` traz conteúdo inteiro sem citar campo). Já era
 *      receiver-agnóstico (varre o bloco `select`/`include` por texto, não por
 *      quem o chama) — alias não abria furo aqui.
 *
 * Por que um script e não ESLint: a restrição é de ARQUITETURA, não de sintaxe.
 * ─────────────────────────────────────────────────────────────────────────
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

/** Pastas varridas recursivamente. */
export const ESCOPO = ["app", "lib", "scripts"];

/** O ponto único autorizado a importar `@repo/db`. */
export const HELPER = join("lib", "business-data-access.ts");

/** Health check: única exceção à regra de SQL cru (o `SELECT 1`). */
export const HEALTH = join("app", "api", "health", "route.ts");

/** O próprio entrypoint: contém os padrões que procura (em regex/mensagens). */
export const SELF = join("scripts", "check-admin-access.mjs");

/**
 * Este módulo: contém os padrões (regex/mensagens/exemplos em comentário) que
 * o guard procura, inclusive `prisma.<model>` e `db.patient` como EXEMPLO em
 * docblock — auto-varrer causaria falso positivo no próprio guard.
 */
export const SELF_RULES = join("scripts", "admin-access-rules.mjs");

/**
 * Exceções ao uso/import de `@repo/db`, cada uma com o motivo. Exceção sem
 * motivo é exceção que ninguém revisa depois. (Continuam sujeitas às regras de
 * model-allowlist, SQL cru e select clínico — a exceção é só para tocar o banco.)
 */
export const EXCECOES = new Map([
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
export const MODELS_PERMITIDOS = new Set([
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
  // Consumo MEDIDO de IA (SPEC-ASSISTENTE-IA Sprint 2, D110/D111). O painel lê
  // o custo por kind/modelo/cliente e lê+ESCREVE a tabela de preços.
  //
  // ⚠️ `aiCallUsage` NÃO é PHI, e a afirmação é estrutural, não uma promessa:
  // todos os campos são identificador, contagem e dinheiro — provider, model,
  // kind, tokens, `costMicros`, `period`, mais `refId` (o id do rascunho ou da
  // mensagem). NÃO EXISTE campo onde caiba texto do usuário, prompt ou resposta
  // do modelo, e é assim que a tabela tem de continuar: quem for acrescentar
  // coluna aqui e quiser guardar conteúdo está criando outra tabela, não
  // ampliando esta.
  //
  // ⚠️ A ESCRITA DO CONSUMO É DO `apps/web`, não do painel: quem grava a linha é
  // o runtime que fez a chamada de IA, no instante em que ela aconteceu (é o que
  // permite carimbar `costMicros` com o preço vigente). O painel só SOMA.
  //
  // ⚠️ A vizinhança engana, como em `tenantCharge`: as duas linhas abaixo estão
  // lado a lado e são de domínios opostos. `aiCallUsage` tem `tenantId` e está
  // sob RLS (é consumo DA CLÍNICA — e a linha de tenant NULO, que é consumo da
  // própria Zyma, só o papel com BYPASSRLS enxerga); `aiModelPrice` não tem
  // `tenantId` nem RLS de propósito, é preço que a EMPRESA paga ao provedor,
  // mesma família de `companyCostRule`. O `zyma_app` LÊ o preço para carimbar o
  // custo e não pode escrevê-lo (migration `20260820130100`, guard em
  // `packages/db/scripts/check-app-write-grants.mts`).
  "aiCallUsage",
  "aiModelPrice",
  // Consumo de assinaturas ICP-Brasil (SPEC-ICP-CERTILLION sprint 5, 5.2 —
  // AC-5.2.8). Só LEITURA: quem escreve é a orquestração de assinatura do
  // `apps/web` (4.1), no instante do ato — o painel SOMA (contagem por linhas
  // com `transactionId`, INV-4) e agrupa por tenant.
  //
  // ⚠️ NÃO é PHI, e a afirmação é estrutural como em `aiCallUsage`: os campos
  // são identificadores opacos (tenant, médico, alvo), hash do PDF, ids do
  // fornecedor, status, código de erro, envelope de erro SEM corpo (regra
  // B373) e bytes transferidos. NÃO EXISTE campo onde caiba texto de paciente
  // ou conteúdo do documento — e é assim que a tabela tem de continuar.
  //
  // ⚠️ A tabela tem RLS por tenant; o painel a enxerga inteira porque o
  // `zyma_admin` é BYPASSRLS. O GRANT SELECT correspondente está em
  // `grant-admin-write.sql` — sem ele, produção leria erro de permissão (não
  // zero: RLS sem SELECT nega, não filtra).
  "signatureAttempt",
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
export const RELACOES_CLINICAS = [
  "patient",
  "prontuarioDraft",
  "prontuarioEntry",
  "document",
  "consultationSession",
  "draft",
  "entry",
  "consent",
];

/* ── Neutralizações (mesma técnica de `scripts/clinical-access-rules.mjs`) ── */

const mesmasLinhas = (trecho) => "\n".repeat((trecho.match(/\n/g) ?? []).length);

/** Remove só COMENTÁRIOS (strings preservadas) — para casar padrões que vivem
 * dentro de uma string (colchete, SQL cru). */
export function semComentarios(src) {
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
export function neutralizar(src) {
  return semComentarios(src)
    .replace(/"(?:[^"\\]|\\.)*"/g, '""')
    .replace(/'(?:[^'\\]|\\.)*'/g, "''")
    .replace(/`(?:[^`\\]|\\.)*`/g, (t) => `\`${mesmasLinhas(t)}\``);
}

/**
 * B375 — identificadores que apontam para o client Prisma NESTE arquivo: o
 * literal `prisma` mais qualquer variável atribuída diretamente a ele
 * (`const db = prisma;`, `let x = prisma as any;`). O regex casa a atribuição
 * só quando o lado direito é o identificador `prisma` PURO — se vier seguido
 * de `.` ou `[` (`const x = prisma.patient` / `prisma["patient"]`) não é um
 * alias do client inteiro, é já uma leitura de model, coberta pelas regras de
 * ponto/colchete abaixo, e fica de fora daqui para não duplicar achado nem
 * "aliasar" um valor que não é o client.
 *
 * LIMITE CONHECIDO (declarado, como o resto deste guard): só pega atribuição
 * direta (`X = prisma`), não desestruturação (`const { prisma: db } = mod`)
 * nem alias indireto de dois pulos (`const a = prisma; const b = a;`). Isto
 * cobre o PoC real da B375 e o padrão que se escreve no dia a dia; um alias de
 * dois pulos é o mesmo tipo de furo que a revisão humana pega.
 */
function aliasesDePrisma(fonteSemStrings) {
  const idents = new Set(["prisma"]);
  const re = /(?<![=!<>])\b[A-Za-z_$][\w$]*\s*=(?!=)\s*prisma\b(?!\s*[.[])/g;
  let m;
  while ((m = re.exec(fonteSemStrings)) !== null) {
    const nome = m[0].match(/^([A-Za-z_$][\w$]*)/)[1];
    idents.add(nome);
  }
  return idents;
}

const escapaIdent = (nome) => nome.replace(/\$/g, "\\$");

/* ── Detecções por varredura (não regex solta) ────────────────────────────── */

/**
 * Campo/relação clínica DENTRO de um bloco `select:`/`include:`. Receiver-
 * agnóstico por desenho — varre o texto do bloco, não quem o chamou.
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
 * Model do Prisma tocado por PONTO (`prisma.<model>` ou `<alias>.<model>`) —
 * regra 1 (allowlist), forma original. `idents` é o conjunto de
 * identificadores que apontam para o client neste arquivo (B375: inclui
 * aliases).
 */
function modelPorPonto(fonteSemStrings, idents) {
  const achados = [];
  const alternativas = [...idents].map(escapaIdent).join("|");
  const re = new RegExp(`\\b(?:${alternativas})\\.([A-Za-z][A-Za-z0-9_]*)`, "g");
  let m;
  while ((m = re.exec(fonteSemStrings)) !== null) {
    achados.push({ indice: m.index, model: m[1], trecho: `${m[0]}` });
  }
  return achados;
}

/**
 * B375 (furo 1 — colchete): model do Prisma tocado por NOTAÇÃO DE COLCHETE
 * (`prisma["patient"]` ou `<alias>["patient"]`). O nome do model vive DENTRO
 * de uma string, então roda sobre a fonte COM strings preservadas (só
 * comentário removido) — rodar sobre a fonte neutralizada apagaria
 * exatamente o que se quer achar.
 *
 * Aceita um CAST de tipo entre o identificador e o colchete
 * (`(prisma as any)["patient"]`, o PoC 1 real do B375) — o `as any`/`as Foo`
 * fica entre o identificador e o `[`, e sem esta permissão o regex não casaria
 * a forma exata que o pentest usou.
 */
function modelPorColchete(fonteComStrings, idents) {
  const achados = [];
  const alternativas = [...idents].map(escapaIdent).join("|");
  const re = new RegExp(
    `\\(?\\s*\\b(?:${alternativas})\\b(?:\\s+as\\s+[\\w.]+)?\\s*\\)?\\s*\\[\\s*["'\`]([A-Za-z_][A-Za-z0-9_]*)["'\`]\\s*\\]`,
    "g",
  );
  let m;
  while ((m = re.exec(fonteComStrings)) !== null) {
    achados.push({ indice: m.index, model: m[1], trecho: m[0].trim() });
  }
  return achados;
}

/**
 * Uso do client (regra 4, belt-and-suspenders) — por ponto OU colchete,
 * incluindo aliases (B375). Só roda fora do helper/EXCECOES (quem chama já
 * pula essas duas categorias).
 */
function usoDoClient(fonteSemStrings, idents) {
  const achados = [];
  const alternativas = [...idents].map(escapaIdent).join("|");
  const re = new RegExp(`\\b(?:${alternativas})\\s*[.[]`, "g");
  let m;
  while ((m = re.exec(fonteSemStrings)) !== null) {
    achados.push({ indice: m.index, trecho: m[0].trim() });
  }
  return achados;
}

/* ── analisar: a unidade testável ─────────────────────────────────────────── */

/**
 * Roda TODAS as detecções sobre o texto de UM arquivo e devolve os achados com
 * número de linha. Pura: não toca disco, não sai do processo.
 *
 * `ehHelperOuExcecao` decide se as regras 3/4 (import fora do helper, uso do
 * client fora do helper) se aplicam — regras 1/2/5 (model-allowlist, SQL cru,
 * select clínico) valem para TODO arquivo, inclusive o helper: é precisamente
 * ele que precisa ser vigiado pela allowlist de model (B375 aconteceu DENTRO
 * do helper).
 */
export function analisar(bruto, { ehHelperOuExcecao = false, ehHealth = false } = {}) {
  const semStrings = neutralizar(bruto); // regras de ponto/uso odeiam string
  const comStrings = semComentarios(bruto); // colchete e SQL cru vivem na string
  const linhaEm = (fonte, indice) => fonte.slice(0, indice).split("\n").length;
  const achados = [];

  const idents = aliasesDePrisma(semStrings);

  // 1a. Model fora do allowlist — por ponto (inclui aliases).
  for (const a of modelPorPonto(semStrings, idents)) {
    if (MODELS_PERMITIDOS.has(a.model)) continue;
    achados.push({
      linha: linhaEm(semStrings, a.indice),
      regra: "model-fora-allowlist",
      msg: `\`prisma.${a.model}\` está fora do allowlist de negócio do Admin (clínico ou desconhecido). PHI/tabela nova nasce barrada; se legítimo, some a MODELS_PERMITIDOS com revisão.`,
      trecho: a.trecho,
    });
  }

  // 1b. Model fora do allowlist — por COLCHETE (B375, inclui aliases).
  for (const a of modelPorColchete(comStrings, idents)) {
    if (MODELS_PERMITIDOS.has(a.model)) continue;
    achados.push({
      linha: linhaEm(comStrings, a.indice),
      regra: "model-fora-allowlist-colchete",
      msg: `acesso por notação de colchete a \`${a.model}\` — fora do allowlist de negócio do Admin (clínico ou desconhecido). O furo é o mesmo da B37 no guard do web: colchete escapa das regras de ponto. PHI/tabela nova nasce barrada; se legítimo, some a MODELS_PERMITIDOS com revisão.`,
      trecho: a.trecho,
    });
  }

  // 2. SQL cru — barrado em todo lugar, menos o SELECT 1 do health.
  if (!ehHealth) {
    const gatilho = /\.\$(?:query|execute)Raw(?:Unsafe)?\b/g;
    let m;
    while ((m = gatilho.exec(semStrings)) !== null) {
      achados.push({
        linha: linhaEm(semStrings, m.index),
        regra: "sql-cru",
        msg: "executa SQL CRU — indecidível estaticamente (o `Patient` pode estar na string). Barrado no Admin; a única exceção é o SELECT 1 do health check.",
        trecho: m[0].trim(),
      });
    }
  }

  // 5. Campo/relação clínica em select/include.
  for (const a of clinicasEmSelect(semStrings)) {
    achados.push({
      linha: linhaEm(semStrings, a.indice),
      regra: "relacao-clinica-em-select",
      msg: "pede uma relação/campo CLÍNICO num select/include. O Admin nunca toca dado clínico.",
      trecho: a.trecho,
    });
  }

  if (ehHelperOuExcecao) return achados;

  // 3. Import de @repo/db (estático/dinâmico/CJS; isenta `import type`).
  for (const imp of importsDeRepoDb(comStrings)) {
    achados.push({
      linha: imp.linha,
      regra: "import-repo-db",
      msg: "importa @repo/db. Só lib/business-data-access.ts pode — mova a leitura para lá.",
      trecho: imp.trecho,
    });
  }

  // 4. Uso do client prisma (ou alias) fora do helper.
  for (const a of usoDoClient(semStrings, idents)) {
    achados.push({
      linha: linhaEm(semStrings, a.indice),
      regra: "uso-prisma",
      msg: "usa o client `prisma`. Só lib/business-data-access.ts pode — mova a leitura para lá.",
      trecho: a.trecho,
    });
  }

  return achados;
}

/* ── varrer: aplica analisar em todo o ESCOPO ─────────────────────────────── */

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

/** `*.ts`/`*.mjs`/… soltos na RAIZ do app (não recursivo) — configs e instrumentation. */
function arquivosRaiz(raiz) {
  const out = [];
  for (const nome of readdirSync(raiz)) {
    const caminho = join(raiz, nome);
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

/**
 * Varre `raiz` (raiz de `apps/admin`) e devolve os achados (cada um com
 * `rel`, `linha`, `regra`, `msg`, `trecho`). Zero achados = verde.
 */
export function varrer(raiz) {
  const listaCompleta = [...arquivosRaiz(raiz)];
  for (const base of ESCOPO) {
    try {
      listaCompleta.push(...arquivos(join(raiz, base)));
    } catch {
      // pasta ausente: nada a checar
    }
  }

  const achados = [];
  const vistos = new Set();

  for (const caminho of listaCompleta) {
    const rel = relative(raiz, caminho);
    if (vistos.has(rel)) continue;
    vistos.add(rel);
    if (rel === SELF || rel === SELF_RULES) continue;
    // Testes descrevem comportamento; não são caminho de request.
    if (/\.(test|spec)\.(tsx?|mjs|js|jsx)$/.test(rel)) continue;

    const bruto = readFileSync(caminho, "utf8");
    const ehHelper = rel === HELPER;
    const ehExcecao = EXCECOES.has(rel);
    const ehHealth = rel === HEALTH;

    for (const a of analisar(bruto, { ehHelperOuExcecao: ehHelper || ehExcecao, ehHealth })) {
      achados.push({ rel: rel.split(sep).join("/"), ...a });
    }
  }
  return achados;
}
