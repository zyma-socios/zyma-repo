import Link from "next/link";
import { redirect } from "next/navigation";
import { BadgeCheck, Mic, Stethoscope, TriangleAlert } from "lucide-react";
import {
  ENCOUNTER_TYPE_LABEL,
  can,
  signatureCallbackErrorMessage,
  type SessionState,
} from "@repo/contracts";
import { Avatar, AvatarFallback } from "@repo/ui/avatar";
import { initials } from "@repo/ui/initials";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";
import { Pagination, resolvePage } from "@repo/ui/pagination";
import { requireAppContext } from "@/lib/app-context";
import { tenantDb } from "@/lib/tenant";
import { formatClinicDayMonthTime } from "@/lib/date-format";
import { EmptyState } from "@/components/dashboard/empty-state";
import { PageBackdrop } from "@/components/dashboard/page-backdrop";
import { PageHeader } from "@/components/dashboard/page-header";
import { Reveal } from "@/components/dashboard/reveal";
import { NewEncounterButton } from "@/components/scribe/new-encounter-button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Encontros" };

const STATE_LABEL: Record<SessionState, string> = {
  NOVA: "Nova",
  CONSENTIDA: "Aguardando gravação",
  CAPTURANDO: "Gravando",
  PROCESSANDO: "Processando",
  PRONTA: "Rascunho pronto",
  APROVADA: "Aprovada",
  FALHOU: "Falhou",
  DESCARTADA: "Descartada",
};

const STATE_BADGE: Record<
  SessionState,
  "neutral" | "primary" | "success" | "warning" | "info" | "danger"
> = {
  NOVA: "neutral",
  CONSENTIDA: "neutral",
  CAPTURANDO: "info",
  PROCESSANDO: "info",
  PRONTA: "success",
  APROVADA: "primary",
  FALHOU: "danger",
  DESCARTADA: "neutral",
};

/** CTA por estado: para onde o encontro leva. */
function hrefFor(sessionId: string, state: SessionState): { href: string; label: string } {
  if (state === "PRONTA") return { href: `/encontros/${sessionId}/revisao`, label: "Revisar" };
  if (state === "APROVADA")
    return { href: `/encontros/${sessionId}/revisao`, label: "Ver prontuário" };
  if (state === "FALHOU") return { href: `/encontros/${sessionId}`, label: "Resolver" };
  return { href: `/encontros/${sessionId}`, label: "Continuar" };
}

type Filter = "todas" | "revisar" | "aprovadas";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "todas", label: "Todas" },
  { key: "revisar", label: "Para revisar" },
  { key: "aprovadas", label: "Aprovadas" },
];

/** Quantos encontros por página. */
const PER_PAGE = 20;

/** Lista de encontros (item "Encontros" da sidebar). */
export default async function EncontrosPage({
  searchParams,
}: {
  /*
   * `assinatura` e `motivo` chegam do callback do certificado — a rota
   * redireciona para cá com `?assinatura=erro&motivo=<...>` ou
   * `?assinatura=conectada`.
   *
   * ☠️ Eles eram DESCARTADOS: a declaração era `{ f?, p? }` e os dois params
   * caíam no vazio. O médico voltava do PSC depois de uma falha para uma
   * lista de encontros que não dizia nada — e os seis motivos que a rota já
   * sabia distinguir morriam na barra de endereço.
   */
  searchParams: Promise<{ f?: string; p?: string; assinatura?: string; motivo?: string }>;
}) {
  const ctx = await requireAppContext();
  // Gate no SERVIDOR. Esta lista é METADADO (que consultas existem, quando, em
  // que estado), então a gestão entra; o conteúdo fica nas telas de sessão e
  // revisão, gateadas por `read_content`. SECRETARIA não tem nenhuma concessão
  // em `prontuario` — sem isto, bastava navegar pela URL (Épico 14, 1.2).
  if (!can(ctx.memberRole, "prontuario", "read_metadata")) redirect("/");
  const { f, p, assinatura, motivo } = await searchParams;
  const filter: Filter = f === "revisar" || f === "aprovadas" ? f : "todas";
  /* `null` quando o motivo não é reconhecido — texto inventado a partir da
     query string seria XSS refletido em forma de produto. */
  const erroDeAssinatura =
    assinatura === "erro" ? signatureCallbackErrorMessage(motivo) : null;
  const assinaturaConectada = assinatura === "conectada";

  const db = await tenantDb();
  const where = {
    ...(filter === "revisar" ? { state: "PRONTA" as const } : {}),
    ...(filter === "aprovadas" ? { state: "APROVADA" as const } : {}),
    ...(filter === "todas" ? { state: { not: "DESCARTADA" as const } } : {}),
  };

  /*
   * Paginação por OFFSET, não por cursor (Épico 20, Bloco 3).
   * Justificativa: a ordenação é `updatedAt desc`, e `updatedAt` MUDA a cada
   * edição da sessão. Cursor sobre campo mutável é pior do que offset: o
   * ponto de corte deixa de existir e a navegação pula ou repete item de
   * forma imprevisível. Offset ainda "pula" se algo for editado durante a
   * navegação, mas nunca quebra, e ainda dá "ir para a página 7".
   *
   * Os dois contadores são query PRÓPRIA, sobre o filtro inteiro. Antes eram
   * `sessions.length` e `sessions.filter(...)` sobre o array carregado —
   * com paginação isso passaria a contar a página, não o filtro.
   */
  const [total, pendingCount] = await Promise.all([
    db.consultationSession.count({ where }),
    db.consultationSession.count({ where: { state: "PRONTA" } }),
  ]);

  const { page, skip, take, totalPages } = resolvePage(p, total, PER_PAGE);

  const sessions = await db.consultationSession.findMany({
    where,
    // `id` como último critério: sem desempate, duas sessões com o mesmo
    // `updatedAt` podem trocar de lugar entre uma página e outra e sumir.
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    skip,
    take,
  });
  const patients = await db.patient.findMany({
    where: { id: { in: [...new Set(sessions.map((s) => s.patientId))] } },
    select: { id: true, name: true },
  });
  const patientName = new Map(patients.map((p) => [p.id, p.name]));

  const canRecord = can(ctx.memberRole, "prontuario", "create");

  /** Href de uma página preservando o filtro atual. */
  const pageHref = (target: number) => {
    const params = new URLSearchParams();
    if (filter !== "todas") params.set("f", filter);
    if (target > 1) params.set("p", String(target));
    const qs = params.toString();
    return qs ? `/encontros?${qs}` : "/encontros";
  };

  return (
    <div className="relative flex flex-col gap-6">
      <PageBackdrop />

      <Reveal>
        <PageHeader
          title="Encontros"
          description={
            total === 0
              ? "Consultas, procedimentos e exames do consultório vivem aqui."
              : `${total} encontro${total !== 1 ? "s" : ""}${
                  pendingCount > 0
                    ? ` · ${pendingCount} aguardando sua revisão`
                    : ""
                }`
          }
          actions={
            <NewEncounterButton
              canRecord={canRecord}
              href="/encontros/novo"
              variant="tonal"
              size="lg"
            />
          }
        />
      </Reveal>

      {/*
        O retorno do PSC. Fica ANTES dos filtros porque é a consequência da
        última ação do médico — ele acabou de voltar de outro site e a
        primeira coisa que precisa saber é se deu certo.

        ⚠️ `role="alert"` no erro (é consequência de uma ação, e ele precisa
        interromper) e `role="status"` no sucesso (é confirmação).
      */}
      {erroDeAssinatura && (
        <Reveal>
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-danger/40 bg-surface-2 p-3 text-sm text-text"
          >
            <TriangleAlert
              aria-hidden
              className="mt-0.5 size-4 shrink-0 text-danger"
              strokeWidth={2}
            />
            <span>
              <strong className="font-semibold">
                Não foi possível conectar o certificado.
              </strong>{" "}
              {erroDeAssinatura}
            </span>
          </div>
        </Reveal>
      )}
      {assinaturaConectada && (
        <Reveal>
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-primary/40 bg-surface-2 p-3 text-sm text-text"
          >
            <BadgeCheck
              aria-hidden
              className="mt-0.5 size-4 shrink-0 text-primary"
              strokeWidth={2}
            />
            <span>Certificado conectado. Você já pode assinar os documentos.</span>
          </div>
        </Reveal>
      )}

      <Reveal index={1}>
        <div role="group" aria-label="Filtros" className="flex flex-wrap gap-2">
          {FILTERS.map((opt) => (
            <Link
              key={opt.key}
              href={opt.key === "todas" ? "/encontros" : `/encontros?f=${opt.key}`}
              aria-current={filter === opt.key ? "true" : undefined}
              className={cn(
                "inline-flex h-9 items-center rounded-full px-4 text-sm font-medium transition-[background-color,color,border-color,transform] duration-150 active:scale-95 motion-reduce:active:scale-100",
                "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                filter === opt.key
                  ? "bg-primary text-on-primary"
                  : "border border-border bg-surface text-text-2 hover:-translate-y-0.5 hover:border-primary/40 hover:text-text motion-reduce:hover:translate-y-0",
              )}
            >
              {opt.label}
            </Link>
          ))}
        </div>
      </Reveal>

      <Reveal index={2}>
        {sessions.length === 0 ? (
          <EmptyState
            icon={<Stethoscope strokeWidth={1.5} />}
            title={
              filter === "todas"
                ? "Nenhum encontro registrado ainda"
                : "Nada por aqui com este filtro"
            }
            description={
              filter === "todas"
                ? "Registre uma consulta gravada, um procedimento, um exame ou uma anotação livre. Tudo vai para o prontuário do paciente."
                : "Troque o filtro ou registre um novo encontro."
            }
            action={
              canRecord ? (
                <Button asChild size="md">
                  <Link href="/encontros/novo">
                    <Mic aria-hidden className="size-4" strokeWidth={1.5} />
                    Novo encontro
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ol className="flex flex-col gap-2">
            {sessions.map((s) => {
              const cta = hrefFor(s.id, s.state);
              const name = patientName.get(s.patientId) ?? "Paciente";
              return (
                <li key={s.id}>
                  <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-4 transition-[transform,box-shadow,border-color] duration-150 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-sm motion-reduce:hover:translate-y-0">
                    <Avatar className="size-9">
                      <AvatarFallback className="text-xs">{initials(name)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-text">{name}</p>
                      <p className="text-xs tabular-nums text-text-2">
                        {/* Tipo junto da data: numa lista mista, saber que
                            aquilo é um exame e não uma consulta é a primeira
                            coisa que o olho procura. */}
                        {ENCOUNTER_TYPE_LABEL[s.type]} ·{" "}
                        {formatClinicDayMonthTime(s.updatedAt)}
                      </p>
                    </div>
                    <Badge variant={STATE_BADGE[s.state]}>{STATE_LABEL[s.state]}</Badge>
                    <Button
                      asChild
                      variant={s.state === "PRONTA" ? "primary" : "secondary"}
                      size="md"
                    >
                      <Link href={cta.href}>{cta.label}</Link>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Reveal>

      {totalPages > 1 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          hrefFor={pageHref}
          label="encontros"
          total={total}
        />
      )}
    </div>
  );
}
