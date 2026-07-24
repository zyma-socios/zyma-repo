import "server-only";
import { FINANCE_SUGGESTED_EXPENSE_CATEGORIES, can } from "@repo/contracts";
import { prisma, withTenant } from "@repo/db";
import type { AppContext } from "./app-context";
import { entitlements } from "./entitlements";
import { countMedicoSeats } from "./billing";

/**
 * Checklist de primeiros passos (Épico 22).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A DECISÃO QUE DEFINE TUDO: o estado vem do DADO REAL, nunca de "o usuário
 * clicou em concluído".
 *
 * Cada passo é uma consulta ao que já existe. É mais trabalhoso e é o que faz
 * o recurso não mentir: checklist marcado à mão desatualiza no primeiro
 * import, quando outra pessoa da clínica configura, ou quando alguém desfaz
 * algo. Um checklist que mente é pior que nenhum.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * RBAC: a lista é montada AQUI, no servidor, com `can()`. Não se monta tudo
 * para esconder no cliente — foi exatamente esse o padrão dos dois achados
 * críticos do Épico 14.
 *
 * E o progresso não vaza: `done`/`total` contam só os passos que a pessoa
 * enxerga. Dizer "3 de 7" para quem vê 3 entregaria que existem quatro
 * coisas que ela não deveria saber que existem.
 */

export const FIRST_STEPS_DISMISSED_KEY = "first_steps_dismissed";

export interface FirstStep {
  id: string;
  title: string;
  /** Por que este passo importa — o "e daí" que o título não cabe. */
  description: string;
  href: string;
  done: boolean;
  /** Conceito que precisa de explicação: aponta para a /ajuda em vez de repetir. */
  helpHref?: string;
  /** O momento "aha" do produto: a UI destaca em vez de listar. */
  highlight?: boolean;
}

export interface FirstStepsState {
  steps: FirstStep[];
  done: number;
  total: number;
  /** `true` quando não há o que mostrar (tudo pronto, ou dispensado). */
  hidden: boolean;
  dismissed: boolean;
}

/**
 * Monta o checklist para ESTA pessoa nesta clínica.
 *
 * A ordem é por DEPENDÊNCIA, não por importância: sem CRM não se emite
 * documento; sem preço não há receita nem projeção no financeiro; repasse só
 * faz sentido com mais de um profissional.
 */
export async function getFirstSteps(ctx: AppContext): Promise<FirstStepsState> {
  const [dismissedRow, { values }] = await Promise.all([
    prisma.userPreference.findUnique({
      where: {
        userId_key: { userId: ctx.userId, key: FIRST_STEPS_DISMISSED_KEY },
      },
      select: { value: true },
    }),
    entitlements(ctx.tenantId),
  ]);
  const dismissed = dismissedRow?.value === "1";

  const podeAssinar = can(ctx.memberRole, "signature", "create");
  const podeConfigFinanceiro = can(ctx.memberRole, "financeiro", "manage_settings");
  const podeConvidar = can(ctx.memberRole, "team", "create");
  const podeAgenda = can(ctx.memberRole, "appointment", "read");
  const podeAtender = can(ctx.memberRole, "prontuario", "create");

  const db = await tenantDbFor(ctx.tenantId);

  const [
    user,
    precos,
    membros,
    contasProprias,
    categoriasProprias,
    regrasRepasse,
    feed,
    consultas,
    medicos,
  ] = await Promise.all([
    podeAssinar
      ? prisma.user.findUnique({ where: { id: ctx.userId }, select: { crm: true } })
      : Promise.resolve(null),
    podeConfigFinanceiro ? db.clinicPricing.count() : Promise.resolve(0),
    podeConvidar
      ? prisma.member.count({ where: { organizationId: ctx.tenantId } })
      : Promise.resolve(0),
    // ⚠️ `ensureFinanceDefaults` cria a conta "Caixa" e as categorias `system`
    // na primeira visita ao financeiro. Contar QUALQUER conta faria o passo se
    // marcar sozinho só por alguém ter aberto a tela — o checklist mentiria.
    // Por isso o critério é o que a CLÍNICA acrescentou.
    podeConfigFinanceiro
      ? db.financeAccount.count({ where: { archived: false } })
      : Promise.resolve(0),
    // Mesmo cuidado com as SUGESTÕES do Épico 28. Elas são `system: false` de
    // propósito (a clínica precisa poder renomear e apagar), então cairiam
    // nesta contagem e marcariam o passo sozinhas — a mesma mentira que o
    // comentário acima evita para a conta Caixa. O critério continua sendo o
    // que a clínica acrescentou: uma sugestão intocada não conta, uma sugestão
    // RENOMEADA conta, porque aí a pessoa de fato mexeu.
    podeConfigFinanceiro
      ? db.financeCategory.count({
          where: {
            system: false,
            archived: false,
            name: { notIn: [...FINANCE_SUGGESTED_EXPENSE_CATEGORIES] },
          },
        })
      : Promise.resolve(0),
    podeConfigFinanceiro ? db.payoutRule.count() : Promise.resolve(0),
    podeAgenda
      ? db.calendarFeed.count({ where: { userId: ctx.userId } })
      : Promise.resolve(0),
    podeAtender
      ? db.consultationSession.count({ where: { state: "APROVADA" } })
      : Promise.resolve(0),
    podeConfigFinanceiro ? countMedicoSeats(ctx.tenantId) : Promise.resolve(0),
  ]);

  const steps: FirstStep[] = [];

  // 1. CRM — sem ele não se emite documento. Só para quem assina.
  if (podeAssinar) {
    steps.push({
      id: "crm",
      title: "Complete o seu registro no conselho",
      description:
        "Sem o CRM, receita e atestado não saem com a sua identificação.",
      href: "/ajustes/perfil",
      done: !!user?.crm,
    });
  }

  // 2. Preço por tipo de consulta — destrava receita e a projeção.
  if (podeConfigFinanceiro) {
    steps.push({
      id: "precos",
      title: "Defina o preço por tipo de consulta",
      description:
        "É o que faz a consulta agendada virar receita prevista no financeiro.",
      href: "/ajustes/financeiro",
      done: precos > 0,
      helpHref: "/ajuda#financeiro",
    });
  }

  // 3. Convidar a equipe. Só aparece se o plano ainda comporta alguém —
  // sugerir convite num plano lotado é frustração gratuita (Épico 22, §4).
  if (podeConvidar && temVagaParaAlguem(values, medicos)) {
    steps.push({
      id: "equipe",
      title: "Convide a sua equipe",
      description:
        "Cada pessoa entra com um papel e enxerga só o que precisa enxergar.",
      href: "/ajustes/usuarios",
      done: membros > 1,
    });
  }

  // 4. Contas e categorias do financeiro.
  if (podeConfigFinanceiro) {
    steps.push({
      id: "financeiro",
      title: "Revise contas e categorias do financeiro",
      description:
        "A Zyma cria uma conta Caixa e categorias padrão. Ajuste para o seu jeito de trabalhar.",
      href: "/ajustes/financeiro",
      done: contasProprias > 1 || categoriasProprias > 0,
      helpHref: "/ajuda#financeiro",
    });
  }

  // 5. Repasse — SÓ com mais de um profissional (senão não existe repasse).
  if (podeConfigFinanceiro && medicos > 1) {
    steps.push({
      id: "repasse",
      title: "Configure as regras de repasse",
      description:
        "Percentual ou valor fixo por consulta, por profissional. O fechamento mensal usa isso.",
      href: "/ajustes/financeiro",
      done: regrasRepasse > 0,
      helpHref: "/ajuda#financeiro",
    });
  }

  // 6. Calendário.
  if (podeAgenda) {
    steps.push({
      id: "calendario",
      title: "Leve a agenda para o seu calendário",
      description:
        "Assine o feed e veja os horários no app de calendário que você já usa.",
      href: "/agenda",
      done: feed > 0,
    });
  }

  // 7. A primeira consulta — o momento "aha". Em destaque, não como item.
  if (podeAtender) {
    steps.push({
      id: "consulta",
      title: "Faça a sua primeira consulta com a Zyma",
      description:
        "Você atende falando e o rascunho do prontuário aparece pronto para revisar.",
      href: "/encontros/novo",
      done: consultas > 0,
      highlight: true,
    });
  }

  const done = steps.filter((s) => s.done).length;
  return {
    steps,
    done,
    total: steps.length,
    // Some sozinho quando completo, sem exigir ação.
    hidden: dismissed || steps.length === 0 || done === steps.length,
    dismissed,
  };
}

/**
 * Ainda cabe alguém na clínica? Considera profissional E recepção — se
 * nenhuma das duas tem vaga, o passo de convite não aparece.
 */
function temVagaParaAlguem(
  values: Awaited<ReturnType<typeof entitlements>>["values"],
  medicos: number,
): boolean {
  const maxDoctors = values.max_doctors;
  const cabeMedico = maxDoctors === "unlimited" || (maxDoctors ?? 0) > medicos;
  const secretarias = values.free_secretaries;
  const cabeRecepcao = secretarias === "unlimited" || (secretarias ?? 0) > 0;
  return cabeMedico || cabeRecepcao;
}

/** `tenantDb` sem importar o módulo inteiro (evita ciclo com app-context). */
async function tenantDbFor(tenantId: string) {
  const { forTenant } = await import("@repo/db");
  return forTenant(tenantId);
}

/** Marca (ou desmarca) a dispensa. Sempre para o usuário da SESSÃO. */
export async function setFirstStepsDismissed(
  userId: string,
  dismissed: boolean,
): Promise<void> {
  await prisma.userPreference.upsert({
    where: { userId_key: { userId, key: FIRST_STEPS_DISMISSED_KEY } },
    create: { userId, key: FIRST_STEPS_DISMISSED_KEY, value: dismissed ? "1" : "0" },
    update: { value: dismissed ? "1" : "0" },
  });
}

export { withTenant };
