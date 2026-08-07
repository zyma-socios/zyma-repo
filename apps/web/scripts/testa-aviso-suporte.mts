/**
 * Teste MANUAL do aviso interno de chamado aberto — o que a caixa vai receber.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE ELE COBRE, E O QUE NÃO
 *
 * COBRE: o template real (`supportTicketOpenedEmail`), a busca do nome da
 * clínica no banco real, e o envio real pelo Resend. É o que mostra o e-mail
 * exatamente como ele chega.
 *
 * NÃO COBRE: a fiação de `lib/support-inbox.ts` (leitura da env, o `after()`,
 * o pulo quando a caixa não está configurada, o Sentry na falha) — esse módulo
 * carrega `server-only`, que não resolve fora do bundler do Next. Essa parte é
 * coberta pelos testes automatizados, que rodam com o stub do vitest:
 *   · apps/web/test/support-abertura-aviso.test.ts  (a unidade)
 *   · apps/web/test/support-actions.test.ts         (pela action, ponta a ponta)
 *
 * Uso:  pnpm --filter web tsx scripts/testa-aviso-suporte.mts
 */
import { resolve } from "node:path";

for (const arquivo of [resolve(process.cwd(), ".env.local"), resolve(process.cwd(), ".env")]) {
  try {
    process.loadEnvFile(arquivo);
  } catch {
    // Ausente é normal.
  }
}

const { prisma } = await import("@repo/db");
const { supportTicketOpenedEmail } = await import("../lib/email-templates.ts");
const { sendEmail } = await import("../lib/email.ts");

const caixa = process.env.SUPPORT_INBOX_EMAIL?.trim();
if (!caixa) {
  console.error("SUPPORT_INBOX_EMAIL não configurada — é exatamente o caso em que");
  console.error("o aviso é PULADO e o chamado abre do mesmo jeito.");
  process.exit(1);
}

const org = await prisma.organization.findFirst({
  where: { slug: { startsWith: "qa-" } },
  select: { id: true, name: true },
});
if (!org) {
  console.error("Nenhuma clínica do seed — rode `pnpm --filter web seed:contas`.");
  process.exit(1);
}

const conteudo = supportTicketOpenedEmail({
  ticketId: "tkt_teste_manual",
  category: "PROBLEMA",
  clinicName: org.name,
});

console.log(`\n  Clínica ..... ${org.name}`);
console.log(`  Caixa ....... ${caixa}`);
console.log(`  Assunto ..... ${conteudo.subject}`);
console.log(`\n  Corpo (texto):\n${conteudo.text.replace(/^/gm, "    ")}\n`);

await sendEmail({
  to: caixa,
  subject: conteudo.subject,
  text: conteudo.text,
  html: conteudo.html,
});

await prisma.$disconnect();
