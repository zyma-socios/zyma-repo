import "server-only";
import { withTenant } from "@repo/db";
import {
  ANNOUNCEMENT_BELL_LIMIT,
  avisoNoAr,
  clinicaNoSegmento,
  parseAudience,
  parseHttpsUrl,
  type AnnouncementForBell,
  type ClinicaSegmento,
  type PlanId,
} from "@repo/contracts";
import { getSubscription } from "./billing";
import type { AppContext } from "./app-context";

/**
 * AVISOS DE PLATAFORMA no lado do usuário (SPEC-ADMIN-OPERACAO 2.3, D50).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * FAN-OUT NA LEITURA, NÃO NA ESCRITA
 *
 * `Announcement` é uma tabela GLOBAL, sem `tenantId` (D50): publicar um aviso
 * grava UMA linha, e é aqui que se decide, a cada render do sino, quais avisos
 * valem para esta clínica. A alternativa — escrever uma linha por usuário de
 * cada clínica no momento de publicar — é o que a D50 recusou ao não reusar
 * `Notification`: ela transforma um ato administrativo numa escrita em massa que
 * precisa ser desfeita se o aviso for corrigido.
 *
 * O custo disso é uma consulta a mais por render do layout. Ela é barata por
 * construção: o índice `(state, startsAt)` cobre o filtro, a tabela é pequena
 * por natureza (avisos são eventos, não registros de uso) e o plano/status da
 * clínica vem de `getSubscription`, que já está em cache de request porque o
 * gate de cobrança do layout o resolveu antes.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A SEGMENTAÇÃO É A MESMA FUNÇÃO QUE O PAINEL USA PARA CONTAR
 *
 * `clinicaNoSegmento` e `avisoNoAr` vêm de `@repo/contracts`. Não há uma
 * segunda implementação aqui, e não pode haver: o painel mostra "alcança 12
 * clínicas" ANTES de confirmar a publicação, e esse número só é uma promessa se
 * a entrega usar exatamente o mesmo predicado. Duas implementações fariam a
 * contagem prometer uma coisa e a entrega fazer outra — e ninguém confere
 * segmentação depois que o aviso saiu.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ESCAPE (D56)
 *
 * `title` e `body` saem daqui como TEXTO PURO e são renderizados como filhos de
 * JSX, que escapa. `linkUrl` é o único valor do banco que vira atributo, e ele
 * passa por `parseHttpsUrl` AQUI — a revalidação na leitura não é redundância
 * com o Zod da escrita: uma linha gravada antes desta regra existir, ou por um
 * caminho que não passou pela action, não pode virar `href` só porque está no
 * banco. O que sai desta função ou é uma URL `https:` válida ou é `null`.
 */

/** O aviso já dispensado some do sino, mas continua contando como lido. */
export interface BellAnnouncements {
  items: AnnouncementForBell[];
  /** Quantos avisos ATIVOS ainda não foram dispensados por este usuário. */
  naoLidos: number;
}

const VAZIO: BellAnnouncements = { items: [], naoLidos: 0 };

/**
 * Avisos que valem para esta clínica e este usuário, prontos para o sino.
 *
 * NÃO É FATAL, e isso é contrato: roda no layout do grupo `(app)`, então uma
 * falha aqui não pode derrubar todas as páginas autenticadas. Aviso de
 * plataforma é acessório — falhou, loga e o sino mostra só as notificações da
 * clínica. Mesma decisão de `ensureDailyNotifications`.
 */
export async function getAnnouncementsForBell(ctx: AppContext): Promise<BellAnnouncements> {
  try {
    const subscription = await getSubscription(ctx.tenantId);
    const segmento: ClinicaSegmento = {
      plan: (subscription?.plan ?? null) as PlanId | null,
      status: subscription?.status ?? null,
    };
    const agora = new Date();

    return await withTenant(ctx.tenantId, async (tx) => {
      /*
       * O `where` já corta pelo que o ÍNDICE cobre — estado e início da janela.
       * O resto (fim da janela e segmentação) é decidido em memória, e não por
       * preguiça: `endsAt` nulo significa "sem fim" e um `OR` com `null` no
       * banco perderia o índice, e `audience` é `Json`, que não dá para
       * consultar sem virar um predicado que só o Postgres entende e nenhum
       * teste cobre. O corte do índice já reduz a lista a "o que está no ar
       * hoje", que é uma dúzia de linhas.
       */
      const brutos = await tx.announcement.findMany({
        where: { state: "PUBLICADO", startsAt: { lte: agora } },
        orderBy: { startsAt: "desc" },
        select: {
          id: true,
          title: true,
          body: true,
          linkLabel: true,
          linkUrl: true,
          kind: true,
          audience: true,
          state: true,
          startsAt: true,
          endsAt: true,
          createdAt: true,
        },
      });

      const doSegmento = brutos.filter((a) => {
        if (!avisoNoAr(a, agora)) return false;
        const audience = parseAudience(a.audience);
        // Segmentação ilegível → NÃO mostra. É o desfecho seguro: um aviso cuja
        // audiência não casa com o contrato não é um aviso para todo mundo.
        return audience !== null && clinicaNoSegmento(audience, segmento);
      });
      if (doSegmento.length === 0) return VAZIO;

      // Quem este usuário já dispensou, NESTA clínica. A RLS de
      // `AnnouncementRead` já escopa por tenant; o `userId` é o recorte de
      // pessoa dentro dela.
      const lidos = await tx.announcementRead.findMany({
        where: { userId: ctx.userId, announcementId: { in: doSegmento.map((a) => a.id) } },
        select: { announcementId: true },
      });
      const dispensados = new Set(lidos.map((l) => l.announcementId));

      const ativos = doSegmento.filter((a) => !dispensados.has(a.id));

      return {
        /*
         * Só os N mais recentes ENTRE OS NÃO DISPENSADOS.
         *
         * O teto é baixo de propósito e a razão está no caso alternativo da
         * SPEC: dez avisos ativos não podem empurrar as notificações da clínica
         * para fora da vista. "Você tem 4 consultas hoje" é mais urgente que a
         * novidade do produto, e o menu tem altura finita.
         */
        items: ativos.slice(0, ANNOUNCEMENT_BELL_LIMIT).map((a) => {
          const url = a.linkUrl ? parseHttpsUrl(a.linkUrl) : null;
          return {
            id: a.id,
            title: a.title,
            body: a.body,
            // O par anda junto: sem rótulo, o link não é renderizado (senão
            // apareceria o endereço cru dentro do item).
            linkLabel: url && a.linkLabel ? a.linkLabel : null,
            linkUrl: url && a.linkLabel ? url.toString() : null,
            kind: a.kind,
            // `startsAt`, não `createdAt`: para quem recebe, o aviso nasce
            // quando a janela abre. Ver o comentário em `AnnouncementForBell`.
            entregueEmISO: a.startsAt.toISOString(),
            dispensado: false,
          };
        }),
        naoLidos: ativos.length,
      };
    });
  } catch (e) {
    console.error("[announcements] resolução do sino falhou (não fatal):", e);
    return VAZIO;
  }
}

/**
 * Dispensa um aviso para este usuário nesta clínica (P21).
 *
 * Grava em `AnnouncementRead`, não em `localStorage`: o dispensar precisa
 * acompanhar a pessoa entre dispositivos, e é daqui que sai a métrica de leitura
 * que o painel mostra.
 *
 * `createMany` com `skipDuplicates` em vez de `create`: dois cliques, duas abas
 * ou um retry do túnel da server action batem no unique
 * `(tenantId, announcementId, userId)`, e um erro nesse caso seria um erro em
 * cima de uma ação que DEU CERTO — o aviso está dispensado nas duas vezes.
 *
 * Devolve `false` quando o aviso não existe (ou já foi apagado): a FK seria
 * violada, e isso é erro de NEGÓCIO — a action responde "este aviso não existe
 * mais", nunca 500.
 */
export async function dismissAnnouncement(
  ctx: AppContext,
  announcementId: string,
): Promise<boolean> {
  return withTenant(ctx.tenantId, async (tx) => {
    // A checagem de existência é o que transforma FK violada em resposta de
    // negócio. `Announcement` é global (sem RLS), então esta leitura enxerga a
    // linha independentemente do tenant da transação — que é o desenho da D50.
    const existe = await tx.announcement.findUnique({
      where: { id: announcementId },
      select: { id: true },
    });
    if (!existe) return false;

    await tx.announcementRead.createMany({
      data: [{ tenantId: ctx.tenantId, announcementId, userId: ctx.userId }],
      skipDuplicates: true,
    });
    return true;
  });
}
