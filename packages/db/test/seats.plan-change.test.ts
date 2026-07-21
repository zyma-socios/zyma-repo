import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withTenant } from "../src/index";

/**
 * Épico 21, Bloco 1.3 — as garantias do fluxo de assentos, contra o banco.
 *
 * A que mais importa: **falha no Stripe não desativa ninguém.** O pior
 * desfecho deste fluxo não é um bug de tela, é um médico perder o acesso por
 * causa de um erro de rede — e ficar com prontuário pendente que só ele pode
 * revisar (o Épico 14 travou a aprovação no autor).
 *
 * RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */

const T = randomUUID();
const ADMIN = randomUUID();
const MED_A = randomUUID();
const MED_B = randomUUID();

async function criarMembro(userId: string, role: string, nome: string) {
  await prisma.user.create({
    data: { id: userId, name: nome, email: `${userId}@teste.dev`, emailVerified: true },
  });
  await prisma.member.create({
    data: { id: randomUUID(), userId, organizationId: T, role },
  });
}

describe.skipIf(!process.env.RUN_DB_TESTS)("Épico 21 — assentos e troca de plano", () => {
  beforeAll(async () => {
    await prisma.organization.create({
      data: { id: T, name: "Clínica Assentos", slug: `s-${T.slice(0, 8)}` },
    });
    await criarMembro(ADMIN, "ADMIN,MEDICO", "Dra. Gestora");
    await criarMembro(MED_A, "MEDICO", "Dr. A");
    await criarMembro(MED_B, "MEDICO", "Dr. B");
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(`DELETE FROM "PlanChangeIntent" WHERE "tenantId" = $1`, T);
    await prisma.member.deleteMany({ where: { organizationId: T } });
    await prisma.user.deleteMany({ where: { id: { in: [ADMIN, MED_A, MED_B] } } });
    await prisma.organization.deleteMany({ where: { id: T } });
    await prisma.$disconnect();
  });

  describe("1.3.5 — estado de assento é separado do papel", () => {
    it("desativar NÃO muda o papel nem apaga o vínculo", async () => {
      await prisma.member.updateMany({
        where: { organizationId: T, userId: MED_B },
        data: { seatState: "INACTIVE", seatChangedAt: new Date(), seatReason: "teste" },
      });
      const m = await prisma.member.findFirst({
        where: { organizationId: T, userId: MED_B },
      });
      // O papel continua MEDICO: senão a autoria dos prontuários e o histórico
      // deixariam de fazer sentido. O que muda é o ACESSO.
      expect(m?.role).toBe("MEDICO");
      expect(m?.seatState).toBe("INACTIVE");
      expect(m).not.toBeNull();
    });

    it("só assentos ATIVOS contam como seat cobrado", async () => {
      const ativos = await prisma.member.findMany({
        where: { organizationId: T, seatState: "ACTIVE" },
        select: { role: true },
      });
      const medicosAtivos = ativos.filter((m) => m.role.includes("MEDICO")).length;
      // ADMIN,MEDICO + MED_A ativos; MED_B inativo não conta.
      expect(medicosAtivos).toBe(2);

      const todos = await prisma.member.findMany({
        where: { organizationId: T },
        select: { role: true },
      });
      expect(todos.filter((m) => m.role.includes("MEDICO")).length).toBe(3);
    });

    it("reativar devolve o assento", async () => {
      await prisma.member.updateMany({
        where: { organizationId: T, userId: MED_B },
        data: { seatState: "ACTIVE", seatChangedAt: new Date(), seatReason: "reativado" },
      });
      const m = await prisma.member.findFirst({
        where: { organizationId: T, userId: MED_B },
      });
      expect(m?.seatState).toBe("ACTIVE");
    });
  });

  describe("1.3.8 — a sessão escolhe a clínica ATIVA", () => {
    it("com um vínculo inativo e um ativo, o ativo é o escolhido", async () => {
      const outra = randomUUID();
      await prisma.organization.create({
        data: { id: outra, name: "Clínica B", slug: `b-${outra.slice(0, 8)}` },
      });
      // MED_A: inativo na clínica ANTIGA (T) e ativo na nova.
      await prisma.member.updateMany({
        where: { organizationId: T, userId: MED_A },
        data: { seatState: "INACTIVE" },
      });
      await prisma.member.create({
        data: { id: randomUUID(), userId: MED_A, organizationId: outra, role: "MEDICO" },
      });

      try {
        // Réplica da consulta do hook `session.create.before` em lib/auth.ts.
        const escolhida = await prisma.member.findFirst({
          where: { userId: MED_A, seatState: "ACTIVE" },
          orderBy: { createdAt: "asc" },
        });
        // Antes o critério era só `createdAt`: cairia em T, a ÚNICA clínica
        // onde ele não pode entrar.
        expect(escolhida?.organizationId).toBe(outra);
        expect(escolhida?.organizationId).not.toBe(T);
      } finally {
        await prisma.member.deleteMany({ where: { organizationId: outra } });
        await prisma.organization.deleteMany({ where: { id: outra } });
        await prisma.member.updateMany({
          where: { organizationId: T, userId: MED_A },
          data: { seatState: "ACTIVE" },
        });
      }
    });
  });

  describe("1.3.6 — falha no Stripe NÃO desativa ninguém", () => {
    it("intenção FALHOU deixa todos os assentos intactos", async () => {
      // Simula o caminho de erro de `confirmPlanChange`: a intenção é criada
      // ANTES do Stripe e, quando ele falha, vira FALHOU — sem tocar em member.
      const intent = await withTenant(T, (tx) =>
        tx.planChangeIntent.create({
          data: {
            tenantId: T,
            toPlan: "SOLO",
            interval: "month",
            status: "PENDENTE",
            deactivateUserIds: JSON.stringify([MED_A, MED_B]),
            createdBy: ADMIN,
          },
          select: { id: true },
        }),
      );

      await withTenant(T, (tx) =>
        tx.planChangeIntent.update({
          where: { id: intent.id },
          data: { status: "FALHOU", error: "stripe fora do ar" },
        }),
      );

      const membros = await prisma.member.findMany({
        where: { organizationId: T },
        select: { userId: true, seatState: true },
      });
      // A garantia: ninguém perdeu acesso por causa de erro de rede.
      expect(membros.every((m) => m.seatState === "ACTIVE")).toBe(true);
    });

    it("só a intenção PENDENTE do plano CONFIRMADO é aplicada", async () => {
      // Idempotência do passo 3: reentrega de webhook não desativa duas vezes,
      // e uma intenção para outro plano não é aplicada por engano.
      const intent = await withTenant(T, (tx) =>
        tx.planChangeIntent.create({
          data: {
            tenantId: T,
            toPlan: "SOLO",
            interval: "month",
            status: "PENDENTE",
            deactivateUserIds: JSON.stringify([MED_B]),
            createdBy: ADMIN,
          },
          select: { id: true },
        }),
      );

      // Webhook confirma CLINICA (outro plano): a intenção de SOLO não casa.
      const naoCasa = await withTenant(T, (tx) =>
        tx.planChangeIntent.findFirst({
          where: { status: "PENDENTE", toPlan: "CLINICA" },
        }),
      );
      expect(naoCasa).toBeNull();

      // Webhook confirma SOLO: casa.
      const casa = await withTenant(T, (tx) =>
        tx.planChangeIntent.findFirst({ where: { status: "PENDENTE", toPlan: "SOLO" } }),
      );
      expect(casa?.id).toBe(intent.id);

      // Depois de aplicada, deixa de casar — reentrega vira no-op.
      await withTenant(T, (tx) =>
        tx.planChangeIntent.update({
          where: { id: intent.id },
          data: { status: "APLICADA", appliedAt: new Date() },
        }),
      );
      const depois = await withTenant(T, (tx) =>
        tx.planChangeIntent.findFirst({ where: { status: "PENDENTE", toPlan: "SOLO" } }),
      );
      expect(depois).toBeNull();
    });
  });

  describe("RLS do PlanChangeIntent", () => {
    it("uma clínica não enxerga a intenção da outra", async () => {
      const outra = randomUUID();
      await prisma.organization.create({
        data: { id: outra, name: "Clínica C", slug: `c-${outra.slice(0, 8)}` },
      });
      try {
        const daOutra = await withTenant(outra, (tx) => tx.planChangeIntent.findMany());
        expect(daOutra).toHaveLength(0);
        const minhas = await withTenant(T, (tx) => tx.planChangeIntent.findMany());
        expect(minhas.length).toBeGreaterThan(0);
      } finally {
        await prisma.organization.deleteMany({ where: { id: outra } });
      }
    });
  });
});
