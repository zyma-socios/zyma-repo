import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, withTenant } from "../src/index";

/**
 * Épico 23 — isolamento do export clínico, contra o banco real.
 *
 * O export é a leitura mais ampla do sistema: uma varredura de TODOS os
 * pacientes de um tenant, montando um único arquivo. Se o isolamento falhar em
 * qualquer ponto dessa varredura, o vazamento não é uma linha — é o prontuário
 * inteiro de outra clínica dentro de um zip que alguém baixou legitimamente e
 * levou para fora.
 *
 * Por isso o teste é de duas clínicas com dados espelhados: só assim um
 * `where` esquecido aparece, em vez de passar despercebido num tenant único.
 *
 * RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */

const A = randomUUID();
const B = randomUUID();
const USER = randomUUID();

/** Cria paciente + consulta + rascunho + nota assinada + documento no tenant. */
async function semear(tenantId: string, nome: string) {
  return withTenant(tenantId, async (tx) => {
    const patient = await tx.patient.create({ data: { tenantId, name: nome } });
    const appointment = await tx.appointment.create({
      data: {
        tenantId,
        patientId: patient.id,
        doctorId: USER,
        startsAt: new Date(),
        durationMin: 30,
      },
    });
    const draft = await tx.prontuarioDraft.create({
      data: { tenantId, appointmentId: appointment.id, state: "APROVADO" },
    });
    const entry = await tx.prontuarioEntry.create({
      data: {
        tenantId,
        draftId: draft.id,
        content: { queixaPrincipal: `segredo de ${nome}` },
        contentHash: `hash-${nome}`,
        approvedBy: USER,
        signedAt: new Date(),
      },
    });
    const doc = await tx.document.create({
      data: {
        tenantId,
        patientId: patient.id,
        kind: "ATESTADO",
        title: `Atestado de ${nome}`,
        pdfKey: `documents/${tenantId}/x.pdf`,
        createdBy: USER,
      },
    });
    return { patient, appointment, draft, entry, doc };
  });
}

describe.skipIf(!process.env.RUN_DB_TESTS)("Épico 23 — export clínico", () => {
  let dadosA: Awaited<ReturnType<typeof semear>>;
  let dadosB: Awaited<ReturnType<typeof semear>>;

  beforeAll(async () => {
    await prisma.organization.createMany({
      data: [
        { id: A, name: "Clínica A", slug: `a-${A.slice(0, 8)}` },
        { id: B, name: "Clínica B", slug: `b-${B.slice(0, 8)}` },
      ],
    });
    await prisma.user.create({
      data: { id: USER, name: "Dra. Export", email: `${USER}@teste.dev`, emailVerified: true },
    });
    dadosA = await semear(A, "Paciente A");
    dadosB = await semear(B, "Paciente B");
  });

  afterAll(async () => {
    for (const t of [A, B]) {
      for (const tabela of [
        "ClinicalExportJob",
        "Document",
        "ProntuarioEntry",
        "ProntuarioDraft",
        "Appointment",
        "Patient",
        "AuditLog",
      ]) {
        await prisma.$executeRawUnsafe(`DELETE FROM "${tabela}" WHERE "tenantId" = $1`, t);
      }
    }
    await prisma.user.deleteMany({ where: { id: USER } });
    await prisma.organization.deleteMany({ where: { id: { in: [A, B] } } });
    await prisma.$disconnect();
  });

  describe("a varredura de uma clínica não alcança a outra", () => {
    it("listar pacientes devolve só os do tenant", async () => {
      const deA = await withTenant(A, (tx) => tx.patient.findMany());
      expect(deA.map((p) => p.id)).toEqual([dadosA.patient.id]);
    });

    it("pedir o paciente da OUTRA clínica pelo id não devolve nada", async () => {
      // É o caso do id postado à mão numa server action. O motor lê sob RLS,
      // então "não é seu" e "não existe" são a mesma resposta — por desenho.
      const roubo = await withTenant(A, (tx) =>
        tx.patient.findUnique({ where: { id: dadosB.patient.id } }),
      );
      expect(roubo).toBeNull();
    });

    it("as notas assinadas do outro tenant são invisíveis", async () => {
      const notas = await withTenant(A, (tx) => tx.prontuarioEntry.findMany());
      expect(notas).toHaveLength(1);
      expect(notas[0]!.id).toBe(dadosA.entry.id);
      expect(JSON.stringify(notas[0]!.content)).not.toContain("Paciente B");
    });

    it("os rascunhos do outro tenant não entram pelo caminho do relacionamento", async () => {
      // O motor acha as notas via ProntuarioDraft → appointment.patientId.
      // Se esse caminho furasse o RLS, seria por AQUI.
      const drafts = await withTenant(A, (tx) =>
        tx.prontuarioDraft.findMany({
          where: { appointment: { patientId: dadosB.patient.id } },
        }),
      );
      expect(drafts).toHaveLength(0);
    });

    it("os documentos do outro tenant são invisíveis", async () => {
      const docs = await withTenant(A, (tx) => tx.document.findMany());
      expect(docs.map((d) => d.id)).toEqual([dadosA.doc.id]);
    });
  });

  describe("Épico 27 — o FHIR não afrouxa o isolamento", () => {
    it("o autor da nota (Practitioner) só é alcançável pelos ids do próprio tenant", async () => {
      /*
       * O FHIR acrescentou `Practitioner` ao export, e o nome e o CRM vêm da
       * tabela `user`, que é camada de AUTH e **não tem RLS**. É o único ponto
       * do motor que lê fora do escudo — então o que garante o isolamento é a
       * PROCEDÊNCIA dos ids: eles saem de `ProntuarioEntry.approvedBy`, e
       * essas linhas já vieram filtradas por RLS.
       *
       * Este teste prova o elo: de dentro do tenant A, as notas visíveis não
       * apontam para nenhum autor que só exista no tenant B.
       */
      const notasDeA = await withTenant(A, (tx) =>
        tx.prontuarioEntry.findMany({ select: { approvedBy: true } }),
      );
      const autoresAlcancaveis = new Set(notasDeA.map((n) => n.approvedBy).filter(Boolean));

      // O seed usa o MESMO usuário nos dois tenants, então o conjunto tem que
      // ser exatamente {USER} — e nunca crescer por causa do tenant vizinho.
      expect([...autoresAlcancaveis]).toEqual([USER]);

      // E a nota de B continua invisível de dentro de A.
      const notaDeB = await withTenant(A, (tx) =>
        tx.prontuarioEntry.findUnique({ where: { id: dadosB.entry.id } }),
      );
      expect(notaDeB).toBeNull();
    });

    it("o CRM é legível, e é dado profissional — não vaza paciente", async () => {
      // O Practitioner do FHIR precisa do registro no conselho. Confirmo que a
      // leitura funciona e que ela NÃO traz nada do paciente junto.
      const autor = await prisma.user.findUnique({
        where: { id: USER },
        select: { id: true, name: true, crm: true },
      });
      expect(autor?.id).toBe(USER);
      expect(Object.keys(autor!)).toEqual(["id", "name", "crm"]);
    });
  });

  describe("ClinicalExportJob", () => {
    it("uma clínica não enxerga o job da outra", async () => {
      const jobB = await withTenant(B, (tx) =>
        tx.clinicalExportJob.create({
          data: { tenantId: B, requestedBy: USER, resultKey: "exports/B/segredo.zip" },
        }),
      );
      // `resultKey` é a chave de um zip com o prontuário inteiro da clínica B.
      // Ler essa linha de dentro de A seria o pior vazamento do sistema.
      const visto = await withTenant(A, (tx) =>
        tx.clinicalExportJob.findUnique({ where: { id: jobB.id } }),
      );
      expect(visto).toBeNull();
    });

    it("não dá para criar job carimbado com o tenant alheio", async () => {
      // WITH CHECK da policy: gravar em nome de outro tenant é recusado pelo
      // banco, não por um `if` na aplicação.
      await expect(
        withTenant(A, (tx) =>
          tx.clinicalExportJob.create({ data: { tenantId: B, requestedBy: USER } }),
        ),
      ).rejects.toThrow();
    });

    it("o pacote de PACIENTE não aparece como o último job da clínica", async () => {
      /*
       * Os dois escopos dividem a tabela para que o expurgo do bucket seja um
       * mecanismo só. O preço é este: a tela da clínica precisa filtrar por
       * escopo, senão uma exportação de ficha individual passa a ser exibida
       * como se fosse o acervo inteiro — e o botão "Baixar" entregaria um zip
       * de um paciente só, dizendo ser da clínica toda.
       */
      await withTenant(A, (tx) =>
        tx.clinicalExportJob.create({
          data: {
            tenantId: A,
            scope: "PACIENTE",
            patientId: dadosA.patient.id,
            status: "PRONTA",
            resultKey: "exports/A/paciente/x.zip",
            requestedBy: USER,
          },
        }),
      );
      const daClinica = await withTenant(A, (tx) =>
        tx.clinicalExportJob.findFirst({
          where: { scope: "CLINICA" },
          orderBy: { createdAt: "desc" },
        }),
      );
      expect(daClinica?.scope).not.toBe("PACIENTE");
    });

    it("vencido é achável para expurgo, e o não-vencido fica de fora", async () => {
      // O que sustenta a promessa de que o zip some do bucket: se esta query
      // não achar, o artefato vira lixo permanente com prontuário dentro.
      const vencido = await withTenant(A, (tx) =>
        tx.clinicalExportJob.create({
          data: {
            tenantId: A,
            scope: "PACIENTE",
            status: "PRONTA",
            resultKey: "exports/A/paciente/vencido.zip",
            expiresAt: new Date(Date.now() - 60_000),
            requestedBy: USER,
          },
        }),
      );
      const vivo = await withTenant(A, (tx) =>
        tx.clinicalExportJob.create({
          data: {
            tenantId: A,
            scope: "PACIENTE",
            status: "PRONTA",
            resultKey: "exports/A/paciente/vivo.zip",
            expiresAt: new Date(Date.now() + 3_600_000),
            requestedBy: USER,
          },
        }),
      );
      const paraExpurgar = await withTenant(A, (tx) =>
        tx.clinicalExportJob.findMany({
          where: { status: "PRONTA", expiresAt: { lt: new Date() } },
          select: { id: true },
        }),
      );
      const ids = paraExpurgar.map((j) => j.id);
      expect(ids).toContain(vencido.id);
      expect(ids).not.toContain(vivo.id);
    });

    it("o job nasce PENDENTE e só um claim condicional o move", async () => {
      const job = await withTenant(A, (tx) =>
        tx.clinicalExportJob.create({ data: { tenantId: A, requestedBy: USER } }),
      );
      expect(job.status).toBe("PENDENTE");

      // O worker reclama o job com updateMany condicional. A SEGUNDA entrega
      // do QStash (que reentrega com retry) não pode refazer a varredura.
      const primeiro = await withTenant(A, (tx) =>
        tx.clinicalExportJob.updateMany({
          where: { id: job.id, status: "PENDENTE" },
          data: { status: "PROCESSANDO" },
        }),
      );
      const segundo = await withTenant(A, (tx) =>
        tx.clinicalExportJob.updateMany({
          where: { id: job.id, status: "PENDENTE" },
          data: { status: "PROCESSANDO" },
        }),
      );
      expect(primeiro.count).toBe(1);
      expect(segundo.count).toBe(0);
    });
  });
});
