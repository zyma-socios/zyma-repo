"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  AnnouncementAudienceSchema,
  ArchiveAnnouncementSchema,
  ListAnnouncementsSchema,
  PublishAnnouncementSchema,
  SaveAnnouncementSchema,
  type ListAnnouncementsResult,
} from "@repo/contracts";
import { requireAdminContext } from "@/lib/admin-context";
import {
  AnnouncementNotFoundError,
  AnnouncementStateError,
  archiveAnnouncement as archiveAnnouncementData,
  countAudienceReach,
  publishAnnouncement as publishAnnouncementData,
  readAnnouncements,
  writeAnnouncement,
  type WrittenAnnouncement,
} from "@/lib/business-data-access";
import type { AdminActionResult } from "./clients";

/**
 * Server Actions dos AVISOS DE PLATAFORMA (Sprint 2, features 2.1/2.2).
 *
 * Camada fina, no mesmo molde de `clients.ts` e `entitlements.ts`:
 * `requireAdminContext()` resolve a identidade (redireciona para /login sem
 * sessão/2FA — 401-equivalente), o Zod valida a FORMA na borda (400) e toda
 * leitura/escrita vai por `business-data-access.ts` (D5), atômica com a
 * auditoria. Este arquivo NUNCA importa `@repo/db` nem toca `prisma.` — o guard
 * `check-admin-access.mjs` falha o lint se tocar.
 *
 * ⚠️ `requireAdminContext()` fica FORA de todo `try/catch`: ele sinaliza a
 * ausência de sessão com `redirect()`, uma exceção de controle do Next —
 * engoli-la num catch transformaria "sem sessão" em "erro interno".
 *
 * ─────────────────────────────────────────────────────────────────────────
 * OS DOIS ERROS QUE A `api_spec` SEPARA E QUE É FÁCIL ACHATAR
 *
 * 400 (`validation`) — a FORMA está errada: título curto, corpo vazio, audiência
 * malformada, link só pela metade, URL que não é `https:`. Recusado pelo Zod,
 * antes de tocar o banco.
 *
 * 422 (`unprocessable`) — a forma está certa e o pedido é que não fecha:
 * `endsAt` ANTES de `startsAt` (duas datas válidas, relação impossível), ou
 * publicar um aviso que já saiu do rascunho. Recusado aqui e na camada de
 * dados. Achatar os dois num 400 faria a UI dizer "campo inválido" para um
 * formulário em que nenhum campo está inválido.
 */

/* ── Leitura ──────────────────────────────────────────────────────────── */

export async function listAnnouncements(
  input: unknown,
): Promise<AdminActionResult<ListAnnouncementsResult>> {
  const ctx = await requireAdminContext();

  const parsed = ListAnnouncementsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Parâmetros de busca inválidos.",
    };
  }

  try {
    const data = await readAnnouncements({ adminUserId: ctx.adminUserId, ...parsed.data });
    return { ok: true, data };
  } catch (error) {
    console.error("[admin] listAnnouncements falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível carregar os avisos agora. Tente de novo.",
    };
  }
}

/**
 * Quantas clínicas o segmento alcança AGORA.
 *
 * Existe como action própria porque o editor precisa do número ENQUANTO a
 * pessoa mexe no seletor de audiência — antes de existir aviso nenhum no banco.
 * É o que transforma "publicar para o segmento errado" num erro que se vê antes
 * de acontecer, e não numa descoberta depois que a base inteira recebeu.
 */
export async function countAnnouncementReach(
  input: unknown,
): Promise<AdminActionResult<{ clinicasAlcancadas: number }>> {
  await requireAdminContext();

  const parsed = AnnouncementAudienceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "validation",
      error: parsed.error.issues[0]?.message ?? "Segmentação inválida.",
    };
  }

  try {
    return { ok: true, data: { clinicasAlcancadas: await countAudienceReach(parsed.data) } };
  } catch (error) {
    console.error("[admin] countAnnouncementReach falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível calcular o alcance agora.",
    };
  }
}

/* ── Escrita ──────────────────────────────────────────────────────────── */

/**
 * Campos do editor que podem receber erro inline. Os nomes casam com o `path`
 * das issues do Zod, que é o que faz o mapeamento não depender de tradução.
 */
export type AnnouncementCampo =
  | "title"
  | "body"
  | "linkLabel"
  | "linkUrl"
  | "audience"
  | "startsAt"
  | "endsAt";

/**
 * Erro de escrita de aviso, com os problemas separados POR CAMPO.
 *
 * O `AdminActionResult` genérico carrega uma frase só, e para este formulário
 * isso não basta — a SPEC é explícita ("E se o corpo estiver vazio: erro por
 * campo, não alert genérico") e o gate `testar-sistema` reprovou a primeira
 * versão por isso. Havia dois sintomas, e o segundo é o pior: como só a
 * PRIMEIRA issue do Zod voltava, quem errasse título E corpo consertava um,
 * reenviava, e só então descobria o outro.
 *
 * `campos` vem vazio quando o erro não é de forma (422, 404, 500) — aí a frase
 * de `error` é a única coisa a mostrar, no alerta do topo.
 */
export type SaveAnnouncementError = {
  ok: false;
  code: "validation" | "unprocessable" | "not_found" | "internal";
  error: string;
  campos: Partial<Record<AnnouncementCampo, string>>;
};

export type SaveAnnouncementResult =
  | { ok: true; data: WrittenAnnouncement }
  | SaveAnnouncementError;

const CAMPOS_DO_EDITOR = new Set<string>([
  "title",
  "body",
  "linkLabel",
  "linkUrl",
  "audience",
  "startsAt",
  "endsAt",
]);

/**
 * Traduz as issues do Zod para o mapa por campo.
 *
 * Só a PRIMEIRA issue de cada campo entra: dois erros no mesmo `<Textarea>` não
 * cabem embaixo dele, e o primeiro é o que a pessoa precisa consertar. Issue
 * cujo `path` não é campo do editor (audience aninhada, por exemplo) sobe para
 * o alerta geral, senão sumiria sem deixar rastro.
 */
function camposDoZod(erro: z.ZodError): {
  campos: Partial<Record<AnnouncementCampo, string>>;
  geral: string | null;
} {
  const campos: Partial<Record<AnnouncementCampo, string>> = {};
  let geral: string | null = null;
  for (const issue of erro.issues) {
    const raiz = issue.path[0];
    if (typeof raiz === "string" && CAMPOS_DO_EDITOR.has(raiz)) {
      const campo = raiz as AnnouncementCampo;
      if (campos[campo] === undefined) campos[campo] = issue.message;
    } else if (geral === null) {
      geral = issue.message;
    }
  }
  return { campos, geral };
}

export async function saveAnnouncement(input: unknown): Promise<SaveAnnouncementResult> {
  const ctx = await requireAdminContext();

  // 400 — forma. Todas as issues voltam, mapeadas por campo.
  const parsed = SaveAnnouncementSchema.safeParse(input);
  if (!parsed.success) {
    const { campos, geral } = camposDoZod(parsed.error);
    return {
      ok: false,
      code: "validation",
      campos,
      error:
        geral ??
        (Object.keys(campos).length > 0
          ? "Confira os campos destacados."
          : "Dados inválidos."),
    };
  }

  // 422 — relação entre as datas. Fora do Zod de propósito (ver o cabeçalho).
  // Comparação estrita: `endsAt` IGUAL a `startsAt` também não vale, porque o
  // fim é exclusivo — um aviso assim nasceria invisível, sem nada explicando.
  //
  // O erro vai para o campo `endsAt` E para a frase geral: é o campo que a
  // pessoa precisa mexer, mas a explicação não cabe embaixo dele.
  const { startsAt, endsAt } = parsed.data;
  if (endsAt !== null && endsAt.getTime() <= startsAt.getTime()) {
    return {
      ok: false,
      code: "unprocessable",
      campos: { endsAt: "O fim precisa ser depois do início." },
      error: "O fim precisa ser depois do início — senão o aviso nunca aparece.",
    };
  }

  try {
    const data = await writeAnnouncement({ adminUserId: ctx.adminUserId, ...parsed.data });
    revalidatePath("/avisos");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof AnnouncementNotFoundError) {
      return {
        ok: false,
        code: "not_found",
        campos: {},
        error: "Este aviso não existe mais.",
      };
    }
    console.error("[admin] saveAnnouncement falhou", error);
    return {
      ok: false,
      code: "internal",
      campos: {},
      error: "Não foi possível salvar o aviso agora. Tente de novo.",
    };
  }
}

/**
 * Publica o aviso. A contagem volta na resposta porque ela é recalculada no
 * momento da escrita: entre a pessoa ver "12 clínicas" no diálogo e clicar em
 * confirmar, uma clínica pode ter entrado ou mudado de plano.
 */
export async function publishAnnouncement(
  input: unknown,
): Promise<AdminActionResult<{ clinicasAlcancadas: number }>> {
  const ctx = await requireAdminContext();

  const parsed = PublishAnnouncementSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "validation", error: "Identificador de aviso inválido." };
  }

  try {
    const data = await publishAnnouncementData({
      adminUserId: ctx.adminUserId,
      id: parsed.data.id,
    });
    revalidatePath("/avisos");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof AnnouncementNotFoundError) {
      return { ok: false, code: "not_found", error: "Este aviso não existe mais." };
    }
    if (error instanceof AnnouncementStateError) {
      return {
        ok: false,
        code: "unprocessable",
        error:
          error.estadoAtual === "PUBLICADO"
            ? "Este aviso já está publicado."
            : "Este aviso foi arquivado — só rascunho pode ser publicado.",
      };
    }
    console.error("[admin] publishAnnouncement falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível publicar o aviso agora. Tente de novo.",
    };
  }
}

export async function archiveAnnouncement(input: unknown): Promise<AdminActionResult<null>> {
  const ctx = await requireAdminContext();

  const parsed = ArchiveAnnouncementSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "validation", error: "Identificador de aviso inválido." };
  }

  try {
    await archiveAnnouncementData({ adminUserId: ctx.adminUserId, id: parsed.data.id });
    revalidatePath("/avisos");
    return { ok: true, data: null };
  } catch (error) {
    if (error instanceof AnnouncementNotFoundError) {
      return { ok: false, code: "not_found", error: "Este aviso não existe mais." };
    }
    if (error instanceof AnnouncementStateError) {
      return { ok: false, code: "unprocessable", error: "Este aviso já está arquivado." };
    }
    console.error("[admin] archiveAnnouncement falhou", error);
    return {
      ok: false,
      code: "internal",
      error: "Não foi possível arquivar o aviso agora. Tente de novo.",
    };
  }
}
