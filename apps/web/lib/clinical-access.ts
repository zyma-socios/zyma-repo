import "server-only";
import {
  safeDraftFailureMessage,
  safeImportExtractionError,
  type StructuredProntuario,
} from "@repo/contracts";
import { clinicalAccessFromRole, splitClinical, type ClinicalAccess } from "@repo/core";
import type { Prisma, TenantPrismaClient } from "@repo/db";
import type { AppContext } from "./app-context";

/**
 * PONTO ÚNICO DE ACESSO A CONTEÚDO CLÍNICO.
 *
 * Implementa `docs/REGRA-ACESSO-DADO-CLINICO.md`. Leia aquele arquivo antes de
 * mexer aqui.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O PROBLEMA QUE ISTO RESOLVE
 *
 * A mesma classe de bug apareceu em quatro épicos seguidos (14, 29, 30, 31), e
 * sempre do mesmo jeito: alguém escreve uma consulta NOVA que carrega um campo
 * clínico e esquece o gate — porque o gate não estava no caminho, estava na
 * memória de quem escrevia. O `/security-review` pegou todos, mas é rede: pega
 * depois de cair.
 *
 * O RLS não ajuda aqui, e é isso que dá a falsa sensação de segurança: ele
 * garante que você só vê dado do SEU tenant, e não sabe nada sobre PAPÉIS.
 * Dentro da mesma clínica, o RLS deixa a SECRETARIA ler o prontuário inteiro.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * COMO ISTO TRAVA
 *
 * O conteúdo não vem solto no objeto: vem dentro de `content`, que é `null`
 * quando o papel não pode ler. Não é convenção — é o TIPO. Quem quiser
 * `structured` é obrigado pelo TypeScript a tratar o caso `null`, e o caminho
 * "esqueci o gate" deixa de compilar em silêncio.
 *
 * E `scripts/check-clinical-access.mjs` falha o build se uma leitura de
 * `ProntuarioDraft`/`ProntuarioEntry` aparecer fora deste arquivo.
 * ─────────────────────────────────────────────────────────────────────────
 */

/*
 * A REGRA (quem pode, e como conteúdo se separa de metadado) vive em
 * `@repo/core/clinical/access` — pura, e por isso testável por papel sem tocar
 * banco. Aqui ficam só as CONSULTAS. Duas listas de campos clínicos em dois
 * pacotes divergiriam no primeiro campo novo.
 */
export {
  CLINICAL_ACCESS_METADATA_ONLY,
  CLINICAL_CONTENT_FIELDS,
  clinicalAccessGrantedBy,
  clinicalFieldsPresent,
  type ClinicalAccess,
  type ClinicalContentField,
} from "@repo/core";

/**
 * Caminho NORMAL do app: quem decide é o papel na clínica.
 *
 * É o construtor que 95% do código usa. Fail-closed por construção — sem a
 * concessão, `canReadContent` é falso e os leitores devolvem `content: null`.
 */
export function clinicalAccessFor(ctx: AppContext): ClinicalAccess {
  return clinicalAccessFromRole(ctx.memberRole);
}

/* ── Selects ──────────────────────────────────────────────────────────── */

/**
 * Metadado do rascunho: existência, estado, datas. É o que `read_metadata`
 * autoriza — nada aqui revela saúde do paciente.
 *
 * ☠️ ESSA ÚLTIMA FRASE JÁ FOI FALSA, e o que a torna verdadeira é código, não
 * ela mesma (B373, sprint 4 da SPEC-PRE-PENTEST).
 *
 * `errorMessage` recebia `error.message` do worker, e o adapter do Gemini punha
 * ali o corpo do 400 — que ECOA o ditado enviado. Ou seja: este select, que é
 * servido justamente a quem NÃO pode ler conteúdo clínico, carregava conteúdo
 * clínico. E o campo é publicado no SSE por `api/consulta/[id]/stream`.
 *
 * As DUAS pontas foram fechadas, e as duas são necessárias:
 *   • escrita — o worker só grava constante de `@repo/contracts`, escolhida
 *     pela CLASSE do erro (`draftFailureMessage`), nunca texto de provedor;
 *   • leitura — `splitDraft` passa o campo por `safeDraftFailureMessage`, que é
 *     ALLOWLIST: valor fora do catálogo vira a mensagem genérica. É o que cobre
 *     linha gravada ANTES do conserto, cuja limpeza (P7) é ato manual do dono.
 *
 * ⚠️ Comentário não é trava. Quem mexer aqui responde a DOIS arquivos, e eles
 * cobrem coisas diferentes:
 *   • `clinical-access-metadata.test.ts` — a função de saneamento faz o certo;
 *   • `clinical-access-fiacao.test.ts` — ela continua LIGADA nos leitores
 *     públicos (`readDraft`/`readImportedRecord`). Sem este, arrancar a
 *     chamada daqui deixava a suíte inteira verde: foi o achado da 1ª rodada
 *     do evaluator no sprint 4.
 */
const DRAFT_METADATA = {
  id: true,
  tenantId: true,
  appointmentId: true,
  state: true,
  templateId: true,
  errorMessage: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ProntuarioDraftSelect;

const DRAFT_CONTENT = {
  transcript: true,
  structured: true,
  editedFields: true,
} satisfies Prisma.ProntuarioDraftSelect;

const ENTRY_METADATA = {
  id: true,
  tenantId: true,
  draftId: true,
  approvedBy: true,
  signedAt: true,
  // `contentHash` é METADADO: é prova de integridade, não revela conteúdo.
  contentHash: true,
  pdfKey: true,
  signedPdfKey: true,
  signatureId: true,
  icpSignedAt: true,
  /*
   * 🔴 A TRAVA DA CORRIDA (lacuna L1, feature 4.2) — e ela SÓ FUNCIONA se o
   * campo estiver AQUI.
   *
   * `editEntryWithinWindow` lê a entry por esta projeção, e por nenhuma outra.
   * Sem `signingStartedAt` no `select`, a trava não recebe o campo, o
   * `travaDaAssinatura` vê `undefined` e responde "não travada" — a edição
   * passa **no meio da assinatura**, e o PDF em voo passa a atestar um texto
   * que não é mais o registro. O defeito não daria erro nenhum: daria uma
   * assinatura válida sobre a versão errada, que é irreversível (invariantes 4
   * e 6, D56).
   *
   * ⚠️ É METADADO, não conteúdo clínico: um carimbo de tempo de PROCESSO, que
   * não revela nada sobre a saúde do paciente. Por isso pode viver na projeção
   * que é servida justamente a quem NÃO pode ler conteúdo — a mesma régua que
   * já vale para `signedAt`, `icpSignedAt` e `contentHash`.
   *
   * ⛔ Arquivo fiscalizado pelo build (invariante 3): `pnpm --filter web lint`
   * roda `check-clinical-access.mjs` antes do ESLint.
   */
  signingStartedAt: true,
} satisfies Prisma.ProntuarioEntrySelect;

const ENTRY_CONTENT = { content: true } satisfies Prisma.ProntuarioEntrySelect;

/* ── Formas devolvidas ────────────────────────────────────────────────── */

type DraftMetadata = Prisma.ProntuarioDraftGetPayload<{ select: typeof DRAFT_METADATA }>;
type DraftContent = Prisma.ProntuarioDraftGetPayload<{ select: typeof DRAFT_CONTENT }>;
type EntryMetadata = Prisma.ProntuarioEntryGetPayload<{ select: typeof ENTRY_METADATA }>;
type EntryContent = Prisma.ProntuarioEntryGetPayload<{ select: typeof ENTRY_CONTENT }>;

/**
 * Rascunho com o conteúdo SEPARADO do metadado.
 *
 * `content: null` significa "este papel não pode ler". Como é o tipo que diz
 * isso, quem quiser `structured` tem que tratar o null — não dá para esquecer.
 */
export type ClinicalDraft = DraftMetadata & { content: DraftContent | null };

/**
 * 🔴 `entry.content` É O PRONTUÁRIO — nunca um saco com o prontuário dentro.
 *
 * ☠️ Ele já foi `{ content: { content: <o prontuário> } }`, e essa foi a forma
 * mais cara desta casa (achado N5, 4ª rodada do gate do sprint 4 da
 * `SPEC-ICP-CERTILLION`): `renderProntuarioPdf` lê `input.content[campo]`, achava
 * `undefined` em TODA seção, e o PDF que ia à assinatura ICP-Brasil real, paga e
 * irreversível era **byte a byte o prontuário vazio**. Um consumidor
 * (`revisao/page.tsx`) compensava lendo `.content.content`; o outro
 * (`signature.ts`) acreditou no nome e foi calado por um `as`.
 *
 * O saco existe para os modelos cujo conteúdo são VÁRIAS colunas — no rascunho
 * são `transcript`/`structured`/`editedFields`, e lá `draft.content.structured`
 * é o nome de uma coluna, não um embrulho. Na entry a coluna clínica é UMA e se
 * chama `content`: o saco e o campo colidiam, e a colisão não tinha como ser
 * vista por quem lia `entry.content` esperando o óbvio. Aqui o óbvio passa a ser
 * verdade, e é o TIPO que o garante nos dois sentidos — quem escrever
 * `entry.content.content` deixa de compilar, e quem passar `entry.content` a um
 * renderizador não precisa mais de `as` para o `tsc` aceitar.
 *
 * ⚠️ Por isso a assimetria com `splitDraft`/`splitImported` é DELIBERADA: eles
 * nomeiam colunas, este entrega o conteúdo. Não uniformize.
 *
 * ⚠️ `null` significa UMA coisa só: este papel não pode ler. Conteúdo ausente ou
 * vazio vira `{}`, nunca `null` — senão "não pode ler" e "não tem texto" ficam
 * indistinguíveis no mesmo valor, que é como um PDF vazio vira assinatura.
 */
export type ClinicalEntry = EntryMetadata & { content: StructuredProntuario | null };

/*
 * A separação em si é `splitClinical`, do core — a mesma função que os testes
 * por papel exercitam. Aqui só se diz QUAIS campos de cada modelo são conteúdo.
 */
const splitDraft = (
  row: DraftMetadata & Partial<DraftContent>,
  access: ClinicalAccess,
): ClinicalDraft => {
  const { transcript, structured, editedFields, ...meta } = row;
  return splitClinical(
    // ☠️ `errorMessage` SANEADO NA LEITURA (B373, sprint 4 da SPEC-PRE-PENTEST).
    // Consertar quem escreve resolve o futuro; linha gravada ANTES do conserto
    // pode ter o corpo do provedor dentro, e a limpeza do histórico (P7) é ato
    // manual do dono. Enquanto isso, o leitor não confia no que está lá.
    { ...meta, errorMessage: safeDraftFailureMessage(meta.errorMessage) },
    {
      transcript: transcript ?? null,
      structured: structured ?? null,
      editedFields: editedFields ?? null,
    },
    access,
  );
};

const splitEntry = (
  row: EntryMetadata & Partial<EntryContent>,
  access: ClinicalAccess,
): ClinicalEntry => {
  const { content, ...meta } = row;
  /*
   * ☠️ O ÚNICO `as` do conteúdo da entry no repositório inteiro, e ele fica AQUI
   * de propósito.
   *
   * A coluna é `Json` e o Prisma a tipa como `JsonValue` — a afirmação "isto é um
   * `StructuredProntuario`" tem de acontecer em algum lugar. Ela acontecia em
   * TODO call-site (`signature.ts`, `revisao/page.tsx`, `share.ts`), e um `as`
   * por consumidor é um `tsc` desligado por consumidor: foi assim que o N5
   * atravessou `check-types` com exit 0. Concentrado num ponto, o resto do
   * código volta a ser conferido.
   *
   * ⚠️ NÃO é `parse` do Zod de propósito: `StructuredProntuarioSchema` descarta
   * chave desconhecida, e descartar em silêncio um campo de prontuário na
   * LEITURA seria a mesma doença por outro caminho — o registro assinado sairia
   * menor que o registro gravado. Quem valida forma é a ESCRITA (`approveDraft`
   * e `editEntryWithinWindow`, os dois com `ApproveDraftSchema`/
   * `StructuredProntuarioSchema`).
   *
   * `?? {}` e nunca `?? null`: ver a nota do tipo — `null` é reservado para
   * "não pode ler".
   */
  return splitClinical(meta, (content ?? {}) as StructuredProntuario, access);
};

/** O select montado conforme a autorização. Sem permissão, o campo nem é lido. */
const draftSelect = (access: ClinicalAccess) =>
  access.canReadContent ? { ...DRAFT_METADATA, ...DRAFT_CONTENT } : DRAFT_METADATA;

const entrySelect = (access: ClinicalAccess) =>
  access.canReadContent ? { ...ENTRY_METADATA, ...ENTRY_CONTENT } : ENTRY_METADATA;

/* ── Leitores ─────────────────────────────────────────────────────────── */

/**
 * ⚠️ Estes são os ÚNICOS lugares do app que leem `ProntuarioDraft` e
 * `ProntuarioEntry`. `scripts/check-clinical-access.mjs` falha o build se
 * aparecer outro.
 *
 * `db` é o client já escopado por tenant (`tenantDb()`/`withTenant`): o RLS
 * continua sendo a camada de baixo, e este helper é a de cima, a que sabe de
 * papel.
 */
/**
 * Aceita os dois clients escopados por tenant que o repo usa: o de
 * `tenantDb()`/`forTenant` (estendido) e o `tx` de `withTenant`. Um `any` aqui
 * jogaria fora justamente a tipagem que faz esta trava valer.
 */
type DbClient = TenantPrismaClient | Prisma.TransactionClient;

export async function readDraft(
  db: DbClient,
  access: ClinicalAccess,
  id: string,
): Promise<ClinicalDraft | null> {
  const row = await db.prontuarioDraft.findUnique({
    where: { id },
    select: draftSelect(access),
  });
  return row ? splitDraft(row, access) : null;
}

/** Como `readDraft`, mas por qualquer critério (ex.: `appointmentId`). */
export async function readDraftBy(
  db: DbClient,
  access: ClinicalAccess,
  where: Prisma.ProntuarioDraftWhereInput,
): Promise<ClinicalDraft | null> {
  const row = await db.prontuarioDraft.findFirst({
    where,
    select: draftSelect(access),
  });
  return row ? splitDraft(row, access) : null;
}

export async function readDrafts(
  db: DbClient,
  access: ClinicalAccess,
  where: Prisma.ProntuarioDraftWhereInput,
  options: { take?: number; orderBy?: Prisma.ProntuarioDraftOrderByWithRelationInput } = {},
): Promise<ClinicalDraft[]> {
  const rows = await db.prontuarioDraft.findMany({
    where,
    select: draftSelect(access),
    ...options,
  });
  return rows.map((r) => splitDraft(r, access));
}

/**
 * Rascunhos com o agendamento junto (nome do paciente, horário).
 *
 * Existe como leitor próprio porque a lista "aguardando revisão" precisa do
 * paciente para ser útil, e `select` e `include` não se misturam no Prisma —
 * sem isto, a página seria obrigada a montar a consulta por fora e a trava
 * teria um buraco justamente na tela mais usada.
 *
 * O agendamento é dado CADASTRAL (recurso `patient`), não clínico: quem lista
 * "quem vem às 14h" não está lendo prontuário. Por isso ele vem sempre, e o
 * que o `access` decide continua sendo só o `content`.
 */
export type ClinicalDraftWithAppointment = ClinicalDraft & {
  appointment: {
    startsAt: Date;
    patient: { id: string; name: string } | null;
  } | null;
};

export async function readDraftsWithAppointment(
  db: DbClient,
  access: ClinicalAccess,
  where: Prisma.ProntuarioDraftWhereInput,
  options: { take?: number; orderBy?: Prisma.ProntuarioDraftOrderByWithRelationInput } = {},
): Promise<ClinicalDraftWithAppointment[]> {
  const rows = await db.prontuarioDraft.findMany({
    where,
    select: {
      ...draftSelect(access),
      appointment: {
        select: { startsAt: true, patient: { select: { id: true, name: true } } },
      },
    },
    ...options,
  });
  return rows.map(({ appointment, ...rest }) => ({
    ...splitDraft(rest, access),
    appointment: appointment ?? null,
  }));
}

export async function readEntry(
  db: DbClient,
  access: ClinicalAccess,
  where: Prisma.ProntuarioEntryWhereInput,
): Promise<ClinicalEntry | null> {
  const row = await db.prontuarioEntry.findFirst({
    where,
    select: entrySelect(access),
  });
  return row ? splitEntry(row, access) : null;
}

export async function readEntries(
  db: DbClient,
  access: ClinicalAccess,
  where: Prisma.ProntuarioEntryWhereInput,
  options: { orderBy?: Prisma.ProntuarioEntryOrderByWithRelationInput } = {},
): Promise<ClinicalEntry[]> {
  const rows = await db.prontuarioEntry.findMany({
    where,
    select: entrySelect(access),
    ...options,
  });
  return rows.map((r) => splitEntry(r, access));
}

/**
 * Contagem de rascunhos/notas — METADADO.
 *
 * `count` não tem como devolver conteúdo, então basta `read_metadata`. Vive
 * aqui mesmo assim, para o guard poder proibir o modelo inteiro fora deste
 * arquivo em vez de tentar distinguir chamada segura de insegura por regex.
 */
export async function countEntries(
  db: DbClient,
  where: Prisma.ProntuarioEntryWhereInput = {},
): Promise<number> {
  return db.prontuarioEntry.count({ where });
}

export async function countDrafts(
  db: DbClient,
  where: Prisma.ProntuarioDraftWhereInput = {},
): Promise<number> {
  return db.prontuarioDraft.count({ where });
}

/* ── Registro importado (Sprint 2, F4) ─────────────────────────────────────
 *
 * `ImportedRecord.extraction` carrega os MESMOS 13 campos canônicos do
 * prontuário (queixa, história, conduta…) — é CONTEÚDO CLÍNICO por qualquer
 * definição (invariante 3). Por isso a extração só sai DAQUI, gateada por
 * `read_content`, e `scripts/check-clinical-access.mjs` passou a cobrir o campo
 * (F4: `extraction` num select, ou `importedRecord.find*` sem select explícito,
 * falham o build fora deste helper).
 *
 * `fileKey`/`mimeType`/`pageCount` são METADADO (ponteiro de storage + forma),
 * como `pdfKey` da Entry — o CONTEÚDO do arquivo é gateado à parte, na signed
 * URL de `getImportedRecordUrl`. Por isso o worker (sem papel, via HMAC) e a
 * ficha leem metadado com `select` explícito sem passar por aqui; só a extração
 * é conteúdo.
 */
const IMPORTED_METADATA = {
  id: true,
  tenantId: true,
  patientId: true,
  title: true,
  fileKey: true,
  mimeType: true,
  pageCount: true,
  sourceDate: true,
  uploadedBy: true,
  extractionState: true,
  extractionError: true,
  extractedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ImportedRecordSelect;

const IMPORTED_CONTENT = { extraction: true } satisfies Prisma.ImportedRecordSelect;

type ImportedMetadata = Prisma.ImportedRecordGetPayload<{ select: typeof IMPORTED_METADATA }>;
type ImportedContent = Prisma.ImportedRecordGetPayload<{ select: typeof IMPORTED_CONTENT }>;

/**
 * Registro importado com a extração SEPARADA do metadado. `content: null`
 * significa "este papel não pode ler a extração" — é o tipo cobrando o gate.
 */
export type ClinicalImportedRecord = ImportedMetadata & { content: ImportedContent | null };

const splitImported = (
  row: ImportedMetadata & Partial<ImportedContent>,
  access: ClinicalAccess,
): ClinicalImportedRecord => {
  const { extraction, ...meta } = row;
  // ☠️ `extractionError` saneado na leitura, mesmo motivo do `splitDraft`
  // (B373). O worker de importação usa `buildLLM`, logo o mesmo `gemini-llm`
  // cujo 400 ecoava o conteúdo — e o conteúdo aqui é prontuário importado.
  return splitClinical(
    { ...meta, extractionError: safeImportExtractionError(meta.extractionError) },
    { extraction: extraction ?? null },
    access,
  );
};

const importedSelect = (access: ClinicalAccess) =>
  access.canReadContent ? { ...IMPORTED_METADATA, ...IMPORTED_CONTENT } : IMPORTED_METADATA;

export async function readImportedRecord(
  db: DbClient,
  access: ClinicalAccess,
  where: Prisma.ImportedRecordWhereInput,
): Promise<ClinicalImportedRecord | null> {
  const row = await db.importedRecord.findFirst({ where, select: importedSelect(access) });
  return row ? splitImported(row, access) : null;
}

export async function readImportedRecords(
  db: DbClient,
  access: ClinicalAccess,
  where: Prisma.ImportedRecordWhereInput,
  options: { orderBy?: Prisma.ImportedRecordOrderByWithRelationInput } = {},
): Promise<ClinicalImportedRecord[]> {
  const rows = await db.importedRecord.findMany({
    where,
    select: importedSelect(access),
    ...options,
  });
  return rows.map((r) => splitImported(r, access));
}
