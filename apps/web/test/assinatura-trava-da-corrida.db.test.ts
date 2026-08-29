// @vitest-environment node
/**
 * A TRAVA DA CORRIDA DA `ProntuarioEntry`, CONTRA O POSTGRES DE VERDADE.
 *
 * Sprint 4 da `SPEC-ICP-CERTILLION`, feature 4.2 (lacuna L1). Promovida da
 * sonda do gate `testar-sistema:falhas` de 29/08/2026 — achado **F3**.
 *
 * 🔴 **B424 — CONFIRA POR ARQUIVO**: a tag `@spec:` não tem namespace. As deste
 * arquivo são todas da `SPEC-ICP-CERTILLION`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A SONDA MEDIA UMA CÓPIA, E FOI ISSO QUE QUASE ESCONDEU O CONSERTO
 *
 * Enquanto `tomarTravaDaAssinatura` e `liberarTravaDaAssinatura` eram privadas
 * de um módulo `"use server"`, teste nenhum conseguia alcançá-las — a sonda do
 * gate copiou o SQL VERBATIM. Cópia de regra continua verde sobre um código que
 * já mudou: depois do conserto, a sonda seguia reprovando, porque a cópia dela
 * ainda era a versão antiga. **Ponteiro, nunca cópia** (regra permanente).
 *
 * Este arquivo importa as funções de PRODUÇÃO
 * (`apps/web/lib/trava-da-assinatura.ts`) e as executa contra uma
 * `ProntuarioEntry` real, sob o papel `zyma_app`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE ELE NÃO AFIRMA
 *
 * Nada sobre `editEntryWithinWindow` — quem prova que a EDIÇÃO é recusada é a
 * suíte da action (AC-4.2.2). Aqui a pergunta é só sobre a trava: quem a toma,
 * quem a perde e quem pode apagá-la.
 *
 * ⛔ RUN_DB_TESTS=1 e papel `zyma_app` (B425 · B443):
 *
 *   RUN_DB_TESTS=1 pnpm --filter web test -- assinatura-trava-da-corrida.db
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withTenant } from "@repo/db";
import { travaDaAssinatura } from "@repo/core";
import { TRAVA_DA_EDICAO_MS } from "@/lib/trava-da-assinatura";
import {
  liberarTravaDaAssinatura,
  tomarTravaDaAssinatura,
} from "@/lib/trava-da-assinatura";

const TENANT = randomUUID();
const MEDICO = "medico-s4-trava";
const IDS = { patient: "", appointment: "", draft: "", entry: "" };

async function carimbo(): Promise<Date | null> {
  const e = await withTenant(TENANT, (tx) =>
    tx.prontuarioEntry.findUnique({
      where: { id: IDS.entry },
      select: { signingStartedAt: true },
    }),
  );
  return e?.signingStartedAt ?? null;
}

/** Põe o carimbo à mão — para montar o cenário, nunca para medir. */
async function carimbarComo(quando: Date | null) {
  await withTenant(TENANT, (tx) =>
    tx.prontuarioEntry.updateMany({
      where: { id: IDS.entry },
      data: { signingStartedAt: quando },
    }),
  );
}

/**
 * ⚠️ RELATIVO ao relógio, nunca instante de parede absoluto.
 *
 * Fixture com data fixa comparada contra `Date.now()` é bomba-relógio: este
 * sprint já perdeu 5 casos (e a âncora de um arquivo) meia hora depois de a
 * fixture ser escrita. `vencido()` continua vencido em qualquer dia e hora.
 *
 * ☠️ E a idade é LITERAL, não derivada do teto. A forma antiga era
 * `Date.now() - TETO - 5_000`: ela envelhece EM FUNÇÃO da constante sob teste,
 * acompanha qualquer mutação dela e por isso **nunca discorda** — é a doença
 * do sobrevivente M07 do gate de discriminação e a semente da B442. Com 24 h
 * literais, um teto inflado deixa estes casos VERMELHOS, que é o ponto.
 *
 * ⚠️ 24 h só é seguro porque o teto tem trava de teto própria (≤ 30 min, em
 * `test/assinatura-tetos-das-travas.test.ts`). As duas se sustentam: sem
 * aquela, este literal seria um palpite.
 */
function vencido(): Date {
  return new Date(Date.now() - 24 * 60 * 60_000);
}

describe.skipIf(!process.env.RUN_DB_TESTS)(
  "a trava da corrida do prontuário, contra o Postgres",
  () => {
    beforeAll(async () => {
      await prisma.organization.create({
        data: { id: TENANT, name: "S4Trava", slug: `s4trava-${TENANT.slice(0, 8)}` },
      });
      const p = await withTenant(TENANT, (tx) =>
        tx.patient.create({ data: { tenantId: TENANT, name: "Paciente da trava" } }),
      );
      IDS.patient = p.id;
      const a = await withTenant(TENANT, (tx) =>
        tx.appointment.create({
          data: {
            tenantId: TENANT,
            patientId: p.id,
            doctorId: MEDICO,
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
            approvedBy: MEDICO,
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

    /* ═════════ A trava SERIALIZA e não prende para sempre ═════════ */

    it("ÂNCORA: entry livre — a 1ª toma e a 2ª é recusada", async () => {
      await carimbarComo(null);
      const a = await tomarTravaDaAssinatura(TENANT, IDS.entry, null, new Date());
      const b = await tomarTravaDaAssinatura(TENANT, IDS.entry, null, new Date());
      expect(a.tomada, "a primeira não tomou: o caso não mediu nada").toBe(true);
      expect(b.tomada, "a segunda tomou junto — a trava não serializa").toBe(false);
    });

    it("@spec:AC-4.2.2 EM PARALELO de verdade: duas tomadas simultâneas — só UMA passa", async () => {
      await carimbarComo(null);
      const [a, b] = await Promise.all([
        tomarTravaDaAssinatura(TENANT, IDS.entry, null, new Date()),
        tomarTravaDaAssinatura(TENANT, IDS.entry, null, new Date()),
      ]);
      expect(
        [a.tomada, b.tomada].filter(Boolean).length,
        "🔴 as duas tomaram a trava do MESMO prontuário",
      ).toBe(1);
    });

    it("@spec:AC-4.2.4 carimbo VELHO (processo morto) expira — a entry não fica presa", async () => {
      await carimbarComo(null);
      const velho = vencido();
      await carimbarComo(velho);
      const r = await tomarTravaDaAssinatura(TENANT, IDS.entry, velho, new Date());
      expect(r.tomada, "🔴 a entry ficaria PRESA para sempre").toBe(true);
      /* `roubada` é o que manda o AuditLog registrar o estouro (AC-4.2.4). */
      expect(r.roubada, "a trava vencida foi tomada sem registrar o estouro").toBe(true);
      /* E o predicado puro concorda com o SQL — as duas metades da regra. */
      expect(
        travaDaAssinatura({
          signingStartedAt: velho,
          now: new Date(),
          timeoutMs: TRAVA_DA_EDICAO_MS,
        }),
      ).toMatchObject({ travada: false, expirada: true });
    });

    it("carimbo NOVO não expira — a edição segue recusada", async () => {
      await carimbarComo(null);
      await tomarTravaDaAssinatura(TENANT, IDS.entry, null, new Date());
      const r = await tomarTravaDaAssinatura(TENANT, IDS.entry, null, new Date());
      expect(r.tomada, "carimbo fresco foi roubado").toBe(false);
    });

    /* ═════════ F3 — o destrave é do DONO, não de quem chegar ═════════ */

    describe("o destrave de quem foi substituído (F3)", () => {
      it("@spec:AC-4.2.3 o processo LENTO não apaga a trava de quem o substituiu", async () => {
        await carimbarComo(null);

        /* 1. A toma a trava com um carimbo que JÁ nasce vencido — é o processo
              que demorou entre carimbar e chegar aqui. */
        const carimboDeA = vencido();
        const tA = await tomarTravaDaAssinatura(TENANT, IDS.entry, null, carimboDeA);
        expect(tA.tomada, "A não tomou: o caso não mediu nada").toBe(true);

        /* 2. B chega, vê o carimbo vencido e ROUBA a trava — comportamento
              CORRETO e desejado (entry abandonada). */
        const carimboDeB = new Date();
        const tB = await tomarTravaDaAssinatura(
          TENANT,
          IDS.entry,
          carimboDeA,
          carimboDeB,
        );
        expect(tB.tomada, "B não conseguiu roubar a trava vencida").toBe(true);
        expect((await carimbo())?.getTime()).toBe(carimboDeB.getTime());

        /* 3. A finalmente desiste e o `finally` dele destrava. */
        await liberarTravaDaAssinatura(TENANT, IDS.entry, carimboDeA);

        /* 4. B AINDA ESTÁ EM VOO: a entry tem de continuar travada. */
        const depois = await carimbo();
        expect(
          depois?.getTime(),
          "🔴 o destrave de A apagou o carimbo de B",
        ).toBe(carimboDeB.getTime());
        expect(
          travaDaAssinatura({
            signingStartedAt: depois,
            now: new Date(),
            timeoutMs: TRAVA_DA_EDICAO_MS,
          }).travada,
          "🔴 a entry ficou EDITÁVEL com a assinatura de B em voo",
        ).toBe(true);

        /* 5. E um TERCEIRO processo não consegue assinar por cima de B. */
        const tC = await tomarTravaDaAssinatura(
          TENANT,
          IDS.entry,
          carimboDeB,
          new Date(),
        );
        expect(tC.tomada, "🔴 um TERCEIRO tomou a trava com B em voo").toBe(false);
      });

      it("@spec:AC-4.2.3 o DONO continua destravando o próprio carimbo (não virou no-op)", async () => {
        /*
         * ⚠️ A metade que impede o conserto de trocar um defeito por outro: um
         * destrave condicional escrito errado nunca destrava nada, e a entry
         * fica presa até o carimbo vencer — que é o sintoma "não consigo mais
         * corrigir a nota", sem log e sem erro.
         */
        await carimbarComo(null);
        const meu = new Date();
        await tomarTravaDaAssinatura(TENANT, IDS.entry, null, meu);
        await liberarTravaDaAssinatura(TENANT, IDS.entry, meu);
        expect(await carimbo(), "o dono não conseguiu destravar o próprio carimbo").toBeNull();
        /* E a entry volta a ser assinável imediatamente, sem esperar o teto. */
        const depois = await tomarTravaDaAssinatura(TENANT, IDS.entry, null, new Date());
        expect(depois.tomada).toBe(true);
      });

      it("@spec:AC-4.2.3 destravar uma entry LIVRE não explode nem inventa efeito", async () => {
        /* O `finally` roda em toda saída, inclusive na que nunca tomou a trava.
           `updateMany` sobre zero linhas é o desfecho esperado, não um erro. */
        await carimbarComo(null);
        await expect(
          liberarTravaDaAssinatura(TENANT, IDS.entry, new Date()),
        ).resolves.toBeUndefined();
        expect(await carimbo()).toBeNull();
      });
    });
  },
);
