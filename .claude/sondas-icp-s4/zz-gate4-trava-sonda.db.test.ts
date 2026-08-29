// @vitest-environment node
/**
 * SONDA DO GATE `testar-sistema:falhas` — a TRAVA DA CORRIDA (feature 4.2).
 *
 * ⛔ Arquivo de MEDIÇÃO, não trava permanente. Removido ao fim do gate.
 *
 * Executa contra o Postgres de DEV, sob `zyma_app` (B443), os DOIS comandos
 * exatos que `lib/actions/signature.ts` executa — `tomarTravaDaAssinatura` e
 * `liberarTravaDaAssinatura` —, sobre uma `ProntuarioEntry` de verdade.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withTenant } from "@repo/db";
import { travaDaAssinatura } from "@repo/core";
import { SIGNATURE_TIMEOUT_MS } from "@repo/core/adapters";

const TENANT = randomUUID();
const IDS = { patient: "", appointment: "", draft: "", entry: "" };

/** VERBATIM de `tomarTravaDaAssinatura` (signature.ts:801-810). */
async function tomar(entryId: string, agora: Date) {
  const limite = new Date(agora.getTime() - SIGNATURE_TIMEOUT_MS);
  return withTenant(TENANT, (tx) =>
    tx.prontuarioEntry.updateMany({
      where: {
        id: entryId,
        OR: [{ signingStartedAt: null }, { signingStartedAt: { lte: limite } }],
      },
      data: { signingStartedAt: agora },
    }),
  );
}

/** VERBATIM de `liberarTravaDaAssinatura` (signature.ts:832-837). */
async function liberar(entryId: string) {
  return withTenant(TENANT, (tx) =>
    tx.prontuarioEntry.updateMany({
      where: { id: entryId },
      data: { signingStartedAt: null },
    }),
  );
}

/** A forma CONDICIONAL — a que libera só o PRÓPRIO carimbo. */
async function liberarSoOMeu(entryId: string, meuCarimbo: Date) {
  return withTenant(TENANT, (tx) =>
    tx.prontuarioEntry.updateMany({
      where: { id: entryId, signingStartedAt: meuCarimbo },
      data: { signingStartedAt: null },
    }),
  );
}

async function carimbo(): Promise<Date | null> {
  const e = await withTenant(TENANT, (tx) =>
    tx.prontuarioEntry.findUnique({
      where: { id: IDS.entry },
      select: { signingStartedAt: true },
    }),
  );
  return e?.signingStartedAt ?? null;
}

async function zerar() {
  await withTenant(TENANT, (tx) =>
    tx.prontuarioEntry.updateMany({
      where: { id: IDS.entry },
      data: { signingStartedAt: null },
    }),
  );
}

describe.skipIf(!process.env.RUN_DB_TESTS)("sonda da trava da corrida", () => {
  beforeAll(async () => {
    await prisma.organization.create({
      data: { id: TENANT, name: "Gate4T", slug: `gate4t-${TENANT.slice(0, 8)}` },
    });
    const p = await withTenant(TENANT, (tx) =>
      tx.patient.create({ data: { tenantId: TENANT, name: "Paciente Sonda" } }),
    );
    IDS.patient = p.id;
    const a = await withTenant(TENANT, (tx) =>
      tx.appointment.create({
        data: {
          tenantId: TENANT,
          patientId: p.id,
          doctorId: "medico-gate4",
          startsAt: new Date(),
        },
      }),
    );
    IDS.appointment = a.id;
    const d = await withTenant(TENANT, (tx) =>
      tx.prontuarioDraft.create({
        data: { tenantId: TENANT, appointmentId: a.id, state: "APROVADO" },
      }),
    );
    IDS.draft = d.id;
    const e = await withTenant(TENANT, (tx) =>
      tx.prontuarioEntry.create({
        data: {
          tenantId: TENANT,
          draftId: d.id,
          content: { queixaPrincipal: "dor" },
          contentHash: "h",
          approvedBy: "medico-gate4",
        },
      }),
    );
    IDS.entry = e.id;
  });

  afterAll(async () => {
    /* ⛔ SEMPRE com `where` (B443). */
    await withTenant(TENANT, (tx) =>
      tx.prontuarioEntry.deleteMany({ where: { id: IDS.entry } }),
    );
    await withTenant(TENANT, (tx) =>
      tx.prontuarioDraft.deleteMany({ where: { id: IDS.draft } }),
    );
    await withTenant(TENANT, (tx) =>
      tx.appointment.deleteMany({ where: { id: IDS.appointment } }),
    );
    await withTenant(TENANT, (tx) =>
      tx.patient.deleteMany({ where: { id: IDS.patient } }),
    );
    await prisma.organization.deleteMany({ where: { id: TENANT } });
  });

  /* ═════════ T1 — a trava serializa (o que ela DEVE fazer) ═════════ */

  it("ÂNCORA: entry livre — a 1ª toma (count 1) e a 2ª é recusada (count 0)", async () => {
    await zerar();
    const a = await tomar(IDS.entry, new Date());
    const b = await tomar(IDS.entry, new Date());
    expect(a.count, "a primeira não tomou: a sonda não mediu nada").toBe(1);
    expect(b.count, "a segunda tomou junto — a trava não serializa").toBe(0);
  });

  it("EM PARALELO de verdade: duas tomadas simultâneas — só UMA passa", async () => {
    await zerar();
    const [a, b] = await Promise.all([
      tomar(IDS.entry, new Date()),
      tomar(IDS.entry, new Date()),
    ]);
    console.log(`[T1-PARALELO] counts = ${a.count} e ${b.count}`);
    expect(a.count + b.count, "🔴 as duas tomaram a trava do MESMO prontuário").toBe(1);
  });

  it("carimbo VELHO (processo morto) expira e destrava — a entry não fica presa", async () => {
    await zerar();
    const velho = new Date(Date.now() - SIGNATURE_TIMEOUT_MS - 5_000);
    await withTenant(TENANT, (tx) =>
      tx.prontuarioEntry.updateMany({
        where: { id: IDS.entry },
        data: { signingStartedAt: velho },
      }),
    );
    const r = await tomar(IDS.entry, new Date());
    expect(r.count, "🔴 a entry ficaria PRESA para sempre").toBe(1);
    /* E o predicado puro concorda com o SQL — as duas metades da regra. */
    expect(
      travaDaAssinatura({
        signingStartedAt: velho,
        now: new Date(),
        timeoutMs: SIGNATURE_TIMEOUT_MS,
      }),
    ).toMatchObject({ travada: false, expirada: true });
  });

  it("carimbo NOVO não expira — a edição segue recusada", async () => {
    await zerar();
    const agora = new Date();
    await tomar(IDS.entry, agora);
    const r = await tomar(IDS.entry, new Date());
    expect(r.count, "carimbo fresco foi roubado").toBe(0);
  });

  /* ═════════ T2 — o DESTRAVE devolve a trava de OUTRO processo ═════════ */

  describe("T2 · o processo lento destrava a assinatura de QUEM O SUBSTITUIU", () => {
    it("🔴 A trava · A expira · B rouba · A libera → a entry fica LIVRE com B em voo", async () => {
      await zerar();

      /* 1. A toma a trava — e trava de verdade (o carimbo é dele). */
      const carimboDeA = new Date(Date.now() - SIGNATURE_TIMEOUT_MS - 5_000);
      const tA = await tomar(IDS.entry, carimboDeA);
      expect(tA.count, "A não tomou: a sonda não mediu nada").toBe(1);

      /* 2. A pendura. O carimbo dele envelhece além do teto. B chega e ROUBA
         a trava — comportamento CORRETO e desejado (entry abandonada). */
      const carimboDeB = new Date();
      const tB = await tomar(IDS.entry, carimboDeB);
      expect(tB.count, "B não conseguiu roubar a trava vencida").toBe(1);
      expect((await carimbo())?.getTime()).toBe(carimboDeB.getTime());

      /* 3. A finalmente desiste (o `comDeadline` dele rejeita) e o `finally`
         roda `liberarTravaDaAssinatura` — INCONDICIONAL. */
      const l = await liberar(IDS.entry);
      expect(l.count, "o `liberar` de A não tocou a linha").toBe(1);

      /* 4. B AINDA ESTÁ EM VOO, e a entry está destravada. */
      const depois = await carimbo();
      const estado = travaDaAssinatura({
        signingStartedAt: depois,
        now: new Date(),
        timeoutMs: SIGNATURE_TIMEOUT_MS,
      });
      console.log(
        `[T2] carimbo_apos_liberar_de_A=${depois} · travada=${estado.travada}`,
      );

      /* 5. E um TERCEIRO processo toma a trava e assinaria de novo. */
      const tC = await tomar(IDS.entry, new Date());
      console.log(`[T2] um TERCEIRO tomou a trava com B em voo? count=${tC.count}`);

      expect(
        estado.travada,
        "🔴 a entry ficou EDITÁVEL com a assinatura de B em voo",
      ).toBe(true);
      expect(tC.count, "🔴 um TERCEIRO tomou a trava com B em voo").toBe(0);
    });

    it("ÂNCORA DO CONSERTO: com o destrave CONDICIONAL, A não mexe na trava de B", async () => {
      await zerar();
      const carimboDeA = new Date(Date.now() - SIGNATURE_TIMEOUT_MS - 5_000);
      await tomar(IDS.entry, carimboDeA);
      const carimboDeB = new Date();
      await tomar(IDS.entry, carimboDeB);

      /* A libera SÓ O PRÓPRIO carimbo — e não encontra nada. */
      const l = await liberarSoOMeu(IDS.entry, carimboDeA);
      expect(l.count, "o destrave condicional apagou carimbo alheio").toBe(0);

      const depois = await carimbo();
      expect(depois?.getTime(), "a trava de B sobreviveu").toBe(carimboDeB.getTime());
      const tC = await tomar(IDS.entry, new Date());
      expect(tC.count, "um terceiro passou mesmo com o conserto").toBe(0);

      /* E o destrave do PRÓPRIO dono continua funcionando (não é um no-op). */
      const lB = await liberarSoOMeu(IDS.entry, carimboDeB);
      expect(lB.count, "o dono não conseguiu destravar o próprio carimbo").toBe(1);
      expect(await carimbo()).toBeNull();
    });
  });
});
