import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  countExportsInWindow,
  isPatientExportWithinLimit,
  prisma,
  reserveClinicExportSlot,
  withTenant,
} from "../src/index";

/**
 * B38 — teto DURÁVEL de export de acervo clínico, contra o banco real.
 *
 * O bug: os dois tetos (paciente 5/h, clínica 1/24h) eram impostos só por um
 * `Map` em memória (`apps/web/lib/rate-limit.ts`). Na Vercel são N lambdas e o
 * cold start zera o Map — o teto virava "por instância", e o "acervo inteiro
 * 1x por dia" virava Nx/dia.
 *
 * Estes testes provam que o teto agora vive no Postgres e NÃO depende do Map:
 * cada `withTenant`/`reserve*` abre a sua própria transação/conexão — o análogo
 * de uma lambda fria diferente — e mesmo assim a segunda enxerga a linha que a
 * primeira criou. Também provam que a janela EXPIRA (o export volta a ser
 * permitido depois dela) e que a corrida do 1/24h fica fechada pela trava.
 *
 * Nenhum dado real de paciente: o fixture é um tenant de teste com jobs de
 * export sintéticos. O teto conta LINHAS de `ClinicalExportJob`, não conteúdo.
 *
 * RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */

const T = randomUUID();
const USER = randomUUID();

const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;

/** Cria N jobs de export do escopo dado, opcionalmente antedatados. */
async function semearJobs(
  scope: "PACIENTE" | "CLINICA",
  n: number,
  opts: { createdAt?: Date; status?: "PENDENTE" | "PRONTA" } = {},
): Promise<void> {
  await withTenant(T, async (tx) => {
    for (let i = 0; i < n; i++) {
      await tx.clinicalExportJob.create({
        data: {
          tenantId: T,
          scope,
          status: opts.status ?? "PRONTA",
          requestedBy: USER,
          ...(scope === "PACIENTE" ? { patientId: `pac-${i}` } : {}),
          ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
        },
      });
    }
  });
}

/**
 * Zera os jobs do tenant entre casos, para cada teste partir de um teto limpo.
 * O DELETE roda sob `withTenant`: `ClinicalExportJob` tem FORCE ROW LEVEL
 * SECURITY, então sem `app.current_tenant` setado o RLS apaga zero linhas —
 * até o dono da tabela obedece à política.
 */
async function limparJobs(): Promise<void> {
  await withTenant(T, (tx) => tx.clinicalExportJob.deleteMany({}));
  await withTenant(T, (tx) => tx.auditLog.deleteMany({}));
}

describe.skipIf(!process.env.RUN_DB_TESTS)("B38 — teto durável de export", () => {
  beforeAll(async () => {
    await prisma.organization.create({
      data: { id: T, name: "Clínica B38", slug: `b38-${T.slice(0, 8)}` },
    });
    await prisma.user.create({
      data: { id: USER, name: "Dra. Export", email: `${USER}@teste.dev`, emailVerified: true },
    });
  });

  afterAll(async () => {
    await limparJobs();
    // user/organization são tabelas de auth, sem RLS — base prisma apaga direto.
    await prisma.user.deleteMany({ where: { id: USER } });
    await prisma.organization.deleteMany({ where: { id: T } });
    await prisma.$disconnect();
  });

  describe("contagem na janela (o coração do teto)", () => {
    it("conta só o escopo e só o que está dentro da janela", async () => {
      await limparJobs();
      await semearJobs("PACIENTE", 3);
      await semearJobs("CLINICA", 1);
      // Um paciente antigo (fora da janela de 1h) não pode entrar na conta.
      await semearJobs("PACIENTE", 2, { createdAt: new Date(Date.now() - 2 * HORA) });

      const dentro = await withTenant(T, (tx) =>
        countExportsInWindow(tx, {
          scope: "PACIENTE",
          since: new Date(Date.now() - HORA),
        }),
      );
      expect(dentro).toBe(3); // os 2 antigos ficaram de fora
    });
  });

  describe("teto de PACIENTE (5/h) durável — não depende do Map", () => {
    it("barra o 6º export quando já há 5 na última hora", async () => {
      await limparJobs();
      await semearJobs("PACIENTE", 5);
      // Chamada nova = transação/conexão nova = análogo de outra lambda fria.
      const permitido = await isPatientExportWithinLimit(T, {
        windowMs: HORA,
        max: 5,
      });
      expect(permitido).toBe(false);
    });

    it("permite quando ainda há 4 na janela", async () => {
      await limparJobs();
      await semearJobs("PACIENTE", 4);
      const permitido = await isPatientExportWithinLimit(T, { windowMs: HORA, max: 5 });
      expect(permitido).toBe(true);
    });

    it("a janela EXPIRA: 5 exports de mais de 1h atrás liberam de novo", async () => {
      await limparJobs();
      await semearJobs("PACIENTE", 5, { createdAt: new Date(Date.now() - 2 * HORA) });
      const permitido = await isPatientExportWithinLimit(T, { windowMs: HORA, max: 5 });
      expect(permitido).toBe(true);
    });
  });

  describe("teto de CLÍNICA (1/24h) durável e sem corrida", () => {
    it("cria o primeiro e barra o segundo dentro de 24h", async () => {
      await limparJobs();
      // Primeira reserva vira PRONTA (simula que já terminou), para que o teste
      // do teto não seja mascarado pela idempotência de 'job em andamento'.
      const primeira = await reserveClinicExportSlot(T, {
        requestedBy: USER,
        windowMs: DIA,
        max: 1,
      });
      expect(primeira.outcome).toBe("created");
      await withTenant(T, (tx) =>
        tx.clinicalExportJob.updateMany({
          where: { scope: "CLINICA" },
          data: { status: "PRONTA" },
        }),
      );

      const segunda = await reserveClinicExportSlot(T, {
        requestedBy: USER,
        windowMs: DIA,
        max: 1,
      });
      expect(segunda.outcome).toBe("rate_limited");
    });

    it("clique duplo com job em andamento é idempotente (mesmo id, não dois jobs)", async () => {
      await limparJobs();
      const a = await reserveClinicExportSlot(T, { requestedBy: USER, windowMs: DIA, max: 1 });
      const b = await reserveClinicExportSlot(T, { requestedBy: USER, windowMs: DIA, max: 1 });
      expect(a.outcome).toBe("created");
      expect(b.outcome).toBe("existing");
      if (a.outcome !== "rate_limited" && b.outcome !== "rate_limited") {
        expect(b.jobId).toBe(a.jobId);
      }
      const total = await withTenant(T, (tx) =>
        tx.clinicalExportJob.count({ where: { scope: "CLINICA" } }),
      );
      expect(total).toBe(1);
    });

    it("a corrida fica fechada: 2 reservas simultâneas geram no máximo 1 job", async () => {
      await limparJobs();
      // Dispara as duas ao mesmo tempo. Sem a trava, ambas contariam 0 e
      // ambas criariam — o teto de 1/24h viraria 2. A trava serializa.
      const [r1, r2] = await Promise.all([
        reserveClinicExportSlot(T, { requestedBy: USER, windowMs: DIA, max: 1 }),
        reserveClinicExportSlot(T, { requestedBy: USER, windowMs: DIA, max: 1 }),
      ]);
      const criados = [r1, r2].filter((r) => r.outcome === "created");
      expect(criados).toHaveLength(1);

      const total = await withTenant(T, (tx) =>
        tx.clinicalExportJob.count({ where: { scope: "CLINICA" } }),
      );
      expect(total).toBe(1);
    });

    it("a janela EXPIRA: um export de mais de 24h atrás não conta mais", async () => {
      await limparJobs();
      await semearJobs("CLINICA", 1, {
        createdAt: new Date(Date.now() - 25 * HORA),
        status: "PRONTA",
      });
      const reserva = await reserveClinicExportSlot(T, {
        requestedBy: USER,
        windowMs: DIA,
        max: 1,
      });
      expect(reserva.outcome).toBe("created");
    });
  });
});
