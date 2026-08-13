import "server-only";
import { redirect } from "next/navigation";
import { prisma } from "@repo/db";
import { RoleSchema, type Role } from "@repo/contracts";
import { getSession } from "./tenant";
import { enforceSubscriptionGate } from "./billing";

export interface AppContext {
  userId: string;
  userName: string;
  userEmail: string;
  tenantId: string;
  clinicName: string;
  /** Papel de EXIBIÇÃO (primeiro segmento válido). Para permissão, use memberRole. */
  role: Role;
  /** `member.role` cru (CSV, ex. "ADMIN,MEDICO") — entrada do `can()`. */
  memberRole: string;
  /**
   * O assento nesta clínica está INATIVO. Só pode ser `true` para quem pediu
   * `allowInactiveSeat` — nas outras chamadas o guard já redirecionou antes.
   *
   * Existe para o layout do grupo `(app)` saber que precisa renderizar o quadro
   * reduzido (sem nav de clínica, sem sino, sem gerar notificação) em vez do
   * `AppShell` completo.
   */
  seatInactive: boolean;
}

export interface RequireAppContextOptions {
  /**
   * Pula o gating de assinatura (arquitetura §10). Só para as superfícies que
   * precisam funcionar com a clínica bloqueada: Ajustes → Cobrança (senão
   * ninguém consegue assinar/regularizar) e o LAYOUT do grupo (app) — o gate
   * roda nas páginas, que re-renderizam a cada navegação; o layout não.
   */
  skipBillingGate?: boolean;
  /**
   * Deixa passar quem tem o ASSENTO INATIVO nesta clínica, em vez de mandar
   * para `/acesso-suspenso` (achado BAIXA-3 do gate de segurança).
   *
   * ⚠️ ESTA OPÇÃO É DO CANAL DE SUPORTE, E DE MAIS NINGUÉM.
   *
   * A D45 nomeia "removeram meu acesso" (bugs B3 e B11) como um dos chamados
   * mais comuns de suporte — e era exatamente essa pessoa que não conseguia
   * abrir um. Fora do suporte, assento inativo continua sendo porta fechada.
   *
   * Quem pode passar — a lista INTEIRA, e `test/app-context-seat.test.ts`
   * reprova se aparecer um sexto call-site:
   *   • `lib/support-service.ts` → `getSupportThread`
   *   • `lib/actions/support.ts` → `listSupportTickets`, `createSupportTicket`,
   *     `replySupportTicket`
   *   • `app/(app)/layout.tsx` — porque o layout roda ANTES da página: sem ele
   *     na lista, as quatro portas acima nunca chegariam a ser chamadas. Não é
   *     afrouxamento: no ramo de assento inativo o layout renderiza um quadro
   *     REDUZIDO (sem nav, sem sino, sem notificação gerada), e cada página do
   *     grupo continua chamando este guard por conta própria — o MESMO desenho
   *     que o `skipBillingGate` já usa ali desde sempre.
   *
   * Ou seja: /agenda, /pacientes, /financeiro e todas as outras seguem
   * barrando o assento inativo, agora a partir da própria página.
   */
  allowInactiveSeat?: boolean;
  /**
   * Deixa passar quando a CLÍNICA INTEIRA está suspensa pelo painel (Sprint 8,
   * D61–D66), em vez de mandar para `/clinica-suspensa`.
   *
   * ⚠️ NÃO CONFUNDA COM `allowInactiveSeat`. São dois bloqueios de naturezas
   * diferentes e o texto que a pessoa lê é outro:
   *   • assento inativo .... "VOCÊ perdeu acesso a esta clínica" (decisão da
   *     própria clínica, por downgrade de plano);
   *   • clínica suspensa ... "A CLÍNICA está suspensa" (decisão da Zyma).
   * Achatar os dois faria a segunda mandar a pessoa falar com a própria gestão,
   * que não pode resolver.
   *
   * ⚠️ ESTA OPÇÃO TEM DUAS FINALIDADES, E AS DUAS SÃO OBRIGATÓRIAS POR DECISÃO.
   *
   * 1. **EXPORTAR O ACERVO (D65).** Reter registro médico por bloqueio comercial
   *    é risco jurídico maior que qualquer problema que a suspensão resolva: o
   *    prontuário é do paciente, e a clínica tem dever de guarda de 20 anos
   *    (CFM 1.821/2007). Suspender é tirar a FERRAMENTA, nunca o ACERVO. É a
   *    mesma razão pela qual o export já pula o gate de assinatura — ver o
   *    comentário em `lib/actions/clinical-export.ts:80`, que esta decisão
   *    apenas estende.
   * 2. **ABRIR CHAMADO.** É como a clínica contesta uma suspensão errada. Sem
   *    isso, quem foi suspenso por engano fica sem nenhum canal — e o e-mail que
   *    a Zyma manda dizendo "abra um chamado" apontaria para uma porta fechada.
   *
   * Quem pode passar — a lista INTEIRA, e `test/app-context-suspensao.test.ts`
   * reprova se aparecer um call-site novo:
   *   • `lib/actions/clinical-export.ts` → `guard`, `getClinicExportStatus`,
   *     `getClinicExportUrl`
   *   • `lib/support-service.ts` → `getSupportThread`
   *   • `lib/actions/support.ts` → `listSupportTickets`, `createSupportTicket`,
   *     `replySupportTicket`
   *   • `app/(app)/layout.tsx` — mesmo motivo do `allowInactiveSeat`: o layout
   *     roda ANTES da página, e sem ele na lista as portas acima nunca seriam
   *     alcançadas. Cada página do grupo continua chamando este guard por conta
   *     própria, então /agenda, /pacientes e as demais seguem barrando.
   *
   * ⚠️ A exceção do export é a que MORRE SOZINHA se ninguém a defender: ela é
   * uma porta que fica aberta enquanto todas as outras fecham, e a próxima
   * pessoa que acrescentar um gate vai fechá-la por simetria. O teste existe
   * para essa pessoa.
   */
  allowSuspendedTenant?: boolean;
}

/** Contexto mínimo para rotas de API (sem clinicName/role de exibição). */
export interface ApiContext {
  userId: string;
  tenantId: string;
  /** `member.role` cru (CSV) — entrada do `can()`. */
  memberRole: string;
}

/**
 * Equivalente do requireAppContext para ROTAS de API (Épico 14): resolve sessão,
 * clínica e papel, mas devolve uma `Response` em vez de redirecionar — redirect()
 * é para páginas. Combine com `can()` para o gate de papel:
 *
 *   const auth = await getApiContext();
 *   if (!auth.ok) return auth.response;
 *   if (!can(auth.ctx.memberRole, "prontuario", "read")) return forbidden();
 */
export async function getApiContext(): Promise<
  { ok: true; ctx: ApiContext } | { ok: false; response: Response }
> {
  const session = await getSession();
  const tenantId = session?.session.activeOrganizationId;
  if (!session || !tenantId) {
    return {
      ok: false,
      response: Response.json({ error: "unauthorized" }, { status: 401 }),
    };
  }
  const [membership, suspensao] = await Promise.all([
    prisma.member.findFirst({
      where: { userId: session.user.id, organizationId: tenantId },
    }),
    prisma.tenantSuspension.findFirst({
      where: { tenantId, reactivatedAt: null },
      select: { id: true },
    }),
  ]);

  /*
   * ⚠️ CLÍNICA SUSPENSA VALE AQUI TAMBÉM, E A LIÇÃO É A MESMA DE DOIS PARÁGRAFOS
   * ABAIXO — que já estava escrita e não impediu a repetição (B79).
   *
   * O sprint 8 pôs o gate da D66 em `requireAppContext` e parou ali. Esta porta
   * ficou aberta, e o efeito é o oposto do que a suspensão quer: como
   * `pause_collection` NÃO muda o `status` da assinatura no Stripe, o webhook
   * copia o status antigo e `assertActiveSubscriptionApi` também deixa passar.
   * Resultado medido pelo gate de segurança: clínica suspensa continuava
   * cunhando token do Deepgram e lendo o stream da consulta — ASR e IA rodando
   * contra o crédito da Zyma, com a cobrança PAUSADA. Produto de graça.
   *
   * Aqui NÃO existe a exceção `allowSuspendedTenant`: as duas portas que a D65
   * mantém abertas (exportar acervo e abrir chamado) são server actions e
   * páginas, não rotas de API. Uma opção de escape nesta função seria porta sem
   * uso e com risco — se um dia alguma rota de API precisar, ela nasce
   * explícita, não herdada.
   *
   * 403 e não redirect: esta é a porta das rotas de API, e redirecionar um
   * `fetch` produz um HTML onde o cliente espera JSON.
   */
  if (suspensao) {
    return {
      ok: false,
      response: Response.json({ error: "tenant_suspended" }, { status: 403 }),
    };
  }

  /*
   * ⚠️ O gate de assento vale AQUI TAMBÉM (Épico 21, 1.3.5).
   *
   * `requireAppContext` é o guard das páginas e das server actions, mas esta
   * é a porta PARALELA das rotas de API — e ela não olhava o assento. Um
   * médico desativado num downgrade continua com `member` e continua MEDICO
   * (por desenho: a autoria dos prontuários depende disso), então passava
   * direto: cunhava token do Deepgram na conta paga da clínica e lia o stream
   * das consultas dele, indefinidamente.
   *
   * A checagem fica na porta, não em cada rota — repetir em cada handler é
   * como o furo nasce de novo na próxima rota que alguém criar.
   */
  if (!membership || membership.seatState === "INACTIVE") {
    return {
      ok: false,
      response: Response.json({ error: "forbidden" }, { status: 403 }),
    };
  }
  return {
    ok: true,
    ctx: { userId: session.user.id, tenantId, memberRole: membership.role },
  };
}

/** 403 padrão das rotas de API quando o papel não tem a permissão. */
export function apiForbidden(): Response {
  return Response.json({ error: "forbidden" }, { status: 403 });
}

/**
 * Guard das telas do app: exige sessão + clínica ativa, resolve o papel RBAC
 * da membership, barra assento inativo (→ /acesso-suspenso) e aplica o gating
 * de assinatura (status ∉ {TRIALING, ACTIVE} → /ajustes/cobranca). Redireciona
 * para /login ou /onboarding quando faltar sessão/clínica.
 *
 * Os dois gates são independentes e cada um tem a sua saída explícita
 * (`skipBillingGate`, `allowInactiveSeat`) — ver `RequireAppContextOptions`.
 *
 * As leituras usam o prisma base (camada auth, sem RLS) — member/organization
 * não são tabelas de domínio.
 */
export async function requireAppContext(
  options?: RequireAppContextOptions,
): Promise<AppContext> {
  const session = await getSession();
  if (!session) redirect("/login");

  const tenantId = session.session.activeOrganizationId;
  if (!tenantId) redirect("/onboarding");

  const [membership, org, suspensao] = await Promise.all([
    prisma.member.findFirst({
      where: { userId: session.user.id, organizationId: tenantId },
    }),
    prisma.organization.findUnique({ where: { id: tenantId } }),
    // Na MESMA rodada das outras duas: o guard atravessa toda página e action do
    // grupo, e uma terceira ida ao banco em série custaria latência em tudo.
    prisma.tenantSuspension.findFirst({
      where: { tenantId, reactivatedAt: null },
      select: { id: true },
    }),
  ]);
  // Sessão aponta para uma clínica da qual o usuário não é mais membro.
  if (!membership || !org) redirect("/onboarding");

  /*
   * CLÍNICA SUSPENSA (Sprint 8, D61–D66) — fail-closed NA PORTA, como o assento.
   *
   * Vem ANTES da checagem de assento de propósito: a suspensão é decisão da
   * ZYMA sobre a clínica inteira, e a mensagem dela ("a clínica está suspensa,
   * fale com a gente") tem que vencer a de assento ("a sua gestão te desativou,
   * fale com ela"). Na ordem inversa, um médico com assento inativo numa clínica
   * suspensa seria mandado cobrar a própria gestão por algo que ela não pode
   * resolver.
   *
   * A saída é `allowSuspendedTenant`, e ela existe para o EXPORT (D65) e para o
   * CHAMADO. Ver a opção — a lista de call-sites é fechada e um teste a
   * fiscaliza.
   */
  if (suspensao && !options?.allowSuspendedTenant) redirect("/clinica-suspensa");

  /*
   * ASSENTO INATIVO (Épico 21, 1.3.5) — fail-closed NA PORTA.
   *
   * O assento é separado do papel: quem foi desativado por um downgrade
   * continua MEDICO (senão a autoria dos prontuários deixaria de fazer
   * sentido), mas perde o acesso ao workspace desta clínica.
   *
   * A checagem é aqui, no guard que TODA página e action do grupo (app)
   * atravessa. Esconder item de menu no cliente não vale nada: server action
   * é endpoint HTTP.
   *
   * O destino é uma tela que EXPLICA (nunca app quebrado nem erro cru), e
   * quem pertence a outra clínica cai nela — ver `session.create.before` em
   * lib/auth.ts, que pula vínculos inativos ao escolher a clínica.
   *
   * A ÚNICA saída é `allowInactiveSeat`, e ela é do canal de suporte: "removeram
   * meu acesso" é dos chamados mais comuns (D45), e quem não consegue abrir um
   * chamado sobre ter perdido o acesso fica sem canal nenhum. Ver a opção, que
   * lista os call-sites permitidos — a lista é fechada e um teste a fiscaliza.
   */
  const seatInactive = membership.seatState === "INACTIVE";
  if (seatInactive && !options?.allowInactiveSeat) redirect("/acesso-suspenso");

  // Better Auth permite papéis múltiplos ("ADMIN,MEDICO"); para EXIBIÇÃO
  // usamos o primeiro válido (desconhecido cai em SECRETARIA — menor
  // privilégio). Permissões consideram todos os segmentos via can().
  const parsed = membership.role
    .split(",")
    .map((r) => RoleSchema.safeParse(r.trim()))
    .find((r) => r.success);
  const role: Role = parsed?.success ? parsed.data : "SECRETARIA";

  if (!options?.skipBillingGate) await enforceSubscriptionGate(tenantId);

  return {
    userId: session.user.id,
    userName: session.user.name,
    userEmail: session.user.email,
    tenantId,
    clinicName: org.name,
    role,
    memberRole: membership.role,
    seatInactive,
  };
}
