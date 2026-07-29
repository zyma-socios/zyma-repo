/**
 * Cria/atualiza (idempotente) o QStash Schedule que dispara o sweeper de
 * lembretes de WhatsApp (B25). Versiona o agendamento que antes vivia só num
 * comentário do worker.
 *
 * Rode ao LIGAR a feature (não antes — com a flag desligada o cron não faz nada
 * útil). Da raiz do repo:
 *
 *   QSTASH_TOKEN=... NEXT_PUBLIC_APP_URL=https://app.zymaclinic.com.br \
 *     pnpm --filter web whatsapp:schedule
 *
 * Cadência padrão: 30 min (< a janela de 60 do reminder.ts, com folga). Passe um
 * cron como argumento para restringir o horário e poupar compute do Neon:
 *
 *   ... pnpm --filter web whatsapp:schedule "0,30 6-22 * * *"
 *
 * Custo: enquanto NEXT_PUBLIC_FEATURE_WHATSAPP_REMINDERS != "1", cada passada
 * retorna antes de tocar o banco — zero custo até ligar de fato.
 */

interface QStashSchedule {
  scheduleId?: string;
  id?: string;
  destination: string;
  cron: string;
}

async function main(): Promise<void> {
  const token = process.env.QSTASH_TOKEN;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  const cron = process.argv[2] ?? "0,30 * * * *";

  if (!token || !appUrl) {
    console.error("Defina QSTASH_TOKEN e NEXT_PUBLIC_APP_URL no ambiente.");
    process.exit(1);
  }

  const destination = `${appUrl.replace(/\/+$/, "")}/api/worker/whatsapp-sweep`;
  const api = "https://qstash.upstash.io/v2/schedules";
  const auth = { Authorization: `Bearer ${token}` };

  const list = (await fetch(api, { headers: auth }).then((r) => r.json())) as QStashSchedule[];
  const existentes = (Array.isArray(list) ? list : []).filter(
    (s) => s.destination === destination,
  );

  // Já existe um schedule idêntico? Nada a fazer (idempotência).
  if (existentes.some((s) => s.cron === cron)) {
    console.log(`OK: schedule já existe (${cron} -> ${destination}).`);
    return;
  }

  // Remove schedules antigos para este destino (evita duplicar disparos).
  for (const s of existentes) {
    const id = s.scheduleId ?? s.id;
    await fetch(`${api}/${id}`, { method: "DELETE", headers: auth });
    console.log(`Removido schedule antigo ${id} (${s.cron}).`);
  }

  const res = await fetch(`${api}/${encodeURIComponent(destination)}`, {
    method: "POST",
    headers: { ...auth, "Upstash-Cron": cron },
  });
  if (!res.ok) {
    console.error(`Falha ao criar schedule: ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  console.log(`Schedule criado: ${cron} -> ${destination}`);
}

void main();
