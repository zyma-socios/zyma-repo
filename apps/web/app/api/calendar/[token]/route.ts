import { NextResponse, type NextRequest } from "next/server";
import { withFeedToken, withTenant } from "@repo/db";

/**
 * Feed ICS privado (handoff-agenda §6): GET /api/calendar/{token}.ics
 *
 * Sem sessão — o segredo é o token (rotacionável). SEM PHI: todo VEVENT sai
 * como "Consulta — Zyma", apenas horário/duração/status. As consultas são
 * lidas via withTenant DEPOIS de resolver tenant/usuário pelo token.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token: raw } = await params;
  const token = raw.replace(/\.ics$/i, "");

  // CalendarFeed está sob RLS: o lookup anônimo passa pela política
  // public_token_lookup, que exige o guc app.feed_token (ver withFeedToken).
  const feed = await withFeedToken(token, (tx) =>
    tx.calendarFeed.findUnique({ where: { token } }),
  );
  if (!feed) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const since = new Date(Date.now() - 7 * 86_400_000); // últimos 7 dias + futuro
  const appointments = await withTenant(feed.tenantId, (tx) =>
    tx.appointment.findMany({
      where: {
        doctorId: feed.userId,
        startsAt: { gte: since },
        status: { not: "FALTOU" },
      },
      orderBy: { startsAt: "asc" },
      take: 500,
      select: { id: true, startsAt: true, durationMin: true, status: true },
    }),
  );

  const fmt = (d: Date) =>
    d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const now = fmt(new Date());

  const events = appointments.map((a) => {
    const end = new Date(a.startsAt.getTime() + a.durationMin * 60_000);
    return [
      "BEGIN:VEVENT",
      `UID:${a.id}@zyma`,
      `DTSTAMP:${now}`,
      `DTSTART:${fmt(a.startsAt)}`,
      `DTEND:${fmt(end)}`,
      "SUMMARY:Consulta (Zyma)",
      `STATUS:${a.status === "CANCELADO" ? "CANCELLED" : "CONFIRMED"}`,
      "TRANSP:OPAQUE",
      "END:VEVENT",
    ].join("\r\n");
  });

  const body = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Zyma//Agenda//PT-BR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Agenda Zyma",
    "X-WR-TIMEZONE:America/Sao_Paulo",
    ...events,
    "END:VCALENDAR",
    "",
  ].join("\r\n");

  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="zyma-agenda.ics"',
      "Cache-Control": "private, max-age=300",
    },
  });
}
