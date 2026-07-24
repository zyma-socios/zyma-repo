/**
 * SEED DE DESENVOLVIMENTO — conta de médico + encontros de exemplo.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ISTO EXISTE
 *
 * Não havia como percorrer o caminho clínico. A única conta de QA com senha
 * conhecida é SECRETARIA, que não conduz encontro, e o banco de dev tinha zero
 * `ConsultationSession`. Resultado: a Onda 3 inteira (encontros por tipo,
 * aprovação, trava de 30 min, adendo, cancelamento, exportação) nunca rodou
 * ponta a ponta — os épicos 29 e 30 foram entregues com essa ressalva escrita
 * nos relatórios.
 *
 * O caso mais difícil de testar é a TRAVA DOS 30 MINUTOS: exige um prontuário
 * aprovado no passado. Este seed cria um aprovado há 31 minutos (travado, só
 * adendo) e outro há 1 minuto (janela aberta), então os dois estados existem
 * no instante em que o seed termina — sem esperar o relógio.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELE VIVE EM `apps/web` E NÃO EM `packages/db`
 *
 * A senha precisa passar pelo MESMO hash que o login verifica. `hashPassword`
 * de `better-auth/crypto` é a função que o próprio Better Auth usa; reimplementar
 * o esquema em outro pacote daria um usuário que existe no banco e não entra no
 * app — o pior tipo de seed, o que parece ter funcionado.
 *
 * Uso:
 *   pnpm --filter web seed:dev
 * ─────────────────────────────────────────────────────────────────────────
 */
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { hashPassword } from "better-auth/crypto";
import { prisma, withTenant } from "@repo/db";

/*
 * Carrega o ambiente ANTES de qualquer outra coisa.
 *
 * O Next carrega `.env.local` sozinho; um script solto com tsx, não. Sem isto,
 * `NEXT_PUBLIC_APP_URL` chega vazia e a própria trava de produção aborta o
 * seed em dev — falha segura, mas inútil. `process.loadEnvFile` é nativo do
 * Node 20+, então não custa dependência nova.
 *
 * Ordem igual à do Next: o mais específico primeiro, e quem já está no
 * ambiente vence (por isso `loadEnvFile` não sobrescreve o que existe).
 */
for (const arquivo of [
  resolve(process.cwd(), ".env.local"),
  resolve(process.cwd(), ".env"),
  resolve(process.cwd(), "../../packages/db/.env"),
]) {
  try {
    process.loadEnvFile(arquivo);
  } catch {
    // Arquivo ausente é normal: cada máquina tem os seus.
  }
}

/* ── Namespace do seed — tudo aqui é descartável e reconhecível ────────── */

const SEED_TAG = "[TESTE]";
const ORG_SLUG = "clinica-teste-dev";
const EMAIL = "medico.dev@zyma.test";
const SENHA = "SenhaForte123";

/**
 * `.test` é um TLD reservado (RFC 2606) que nunca resolve na internet: nem
 * e-mail de verificação nem redefinição de senha sai daqui por acidente. E o
 * prefixo `[TESTE]` deixa qualquer linha deste seed óbvia na tela.
 */

/* ── Travas: isto NUNCA pode rodar em produção ────────────────────────── */

function abortarSeForaDeDev(): void {
  const motivos: string[] = [];

  if (process.env.NODE_ENV === "production") {
    motivos.push("NODE_ENV=production");
  }
  if (process.env.VERCEL_ENV === "production") {
    motivos.push("VERCEL_ENV=production");
  }
  /*
   * `NEXT_PUBLIC_APP_URL` é a URL do próprio app e o repo já a exige. Fora do
   * localhost, presumir "é dev" seria adivinhação — e o custo de errar aqui é
   * uma conta com senha conhecida e publicada no repositório dentro de um
   * ambiente real.
   */
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(appUrl)) {
    motivos.push(`NEXT_PUBLIC_APP_URL não é localhost (${appUrl || "vazio"})`);
  }

  if (motivos.length > 0) {
    console.error(
      [
        "",
        "  ⛔ SEED DE DESENVOLVIMENTO ABORTADO",
        "",
        "  Este script cria uma conta com SENHA CONHECIDA, publicada no",
        "  repositório. Ele só roda em ambiente local.",
        "",
        ...motivos.map((m) => `    · ${m}`),
        "",
      ].join("\n"),
    );
    process.exit(1);
  }
}

/* ── Helpers ──────────────────────────────────────────────────────────── */

const minutosAtras = (n: number) => new Date(Date.now() - n * 60_000);

const CONTEUDO_APROVADO = {
  queixaPrincipal: "Cefaleia há três dias, de forte intensidade.",
  historiaDoencaAtual:
    "Dor holocraniana, pulsátil, iniciada há 3 dias, sem febre. Piora com luz.",
  antecedentes: "Enxaqueca em acompanhamento desde 2021.",
  medicacoesEmUso: ["Propranolol 40mg, 1x ao dia"],
  alergias: ["Dipirona"],
  hipotesesDiagnosticas: ["Crise de enxaqueca sem aura"],
  conduta: "Repouso em ambiente escuro. Retorno em 7 dias se não melhorar.",
  prescricoes: ["Sumatriptano 50mg, 1 comprimido no início da crise"],
};

/**
 * Cria agendamento + rascunho + sessão de uma vez.
 *
 * `ProntuarioDraft` exige `appointmentId` (FK composta com tenantId, do Épico
 * 13), então todo encontro precisa de um agendamento por trás — inclusive os
 * manuais, exatamente como `resolveAppointmentId` faz em produção.
 */
async function criarEncontro(
  tx: Parameters<Parameters<typeof withTenant>[1]>[0],
  base: {
    tenantId: string;
    patientId: string;
    doctorId: string;
    tipo: "CONSULTA" | "PROCEDIMENTO" | "EXAME" | "PERSONALIZADO";
    quandoMin: number;
    estadoSessao: "PRONTA" | "APROVADA";
    estadoRascunho: "AGUARDANDO_REVISAO" | "APROVADO";
    structured: Record<string, unknown>;
    /** Minutos atrás da APROVAÇÃO — define a trava dos 30 min. */
    aprovadoHaMin?: number;
  },
) {
  const quando = minutosAtras(base.quandoMin);

  const appointment = await tx.appointment.create({
    data: {
      tenantId: base.tenantId,
      patientId: base.patientId,
      doctorId: base.doctorId,
      startsAt: quando,
      durationMin: 30,
      type: "ROTINA",
      status: "CONCLUIDO",
    },
  });

  const draft = await tx.prontuarioDraft.create({
    data: {
      tenantId: base.tenantId,
      appointmentId: appointment.id,
      state: base.estadoRascunho,
      structured: base.structured as object,
      transcript:
        base.tipo === "CONSULTA"
          ? `${SEED_TAG} Transcrição de exemplo. Não é áudio real de paciente.`
          : null,
    },
  });

  const session = await tx.consultationSession.create({
    data: {
      tenantId: base.tenantId,
      patientId: base.patientId,
      professionalId: base.doctorId,
      appointmentId: appointment.id,
      type: base.tipo,
      state: base.estadoSessao,
      captureMethod: base.tipo === "CONSULTA" ? "COMPUTADOR" : "MANUAL",
      draftId: draft.id,
      createdAt: quando,
    },
  });

  let entryId: string | null = null;
  if (base.aprovadoHaMin !== undefined) {
    const entry = await tx.prontuarioEntry.create({
      data: {
        tenantId: base.tenantId,
        draftId: draft.id,
        content: base.structured as object,
        approvedBy: base.doctorId,
        // É ISTO que torna a trava testável na hora: `prontuarioLock` mede a
        // janela a partir daqui, então o passado vira estado real.
        signedAt: minutosAtras(base.aprovadoHaMin),
      },
    });
    entryId = entry.id;
  }

  return { sessionId: session.id, entryId };
}

/* ── Seed ─────────────────────────────────────────────────────────────── */

async function main() {
  abortarSeForaDeDev();

  /*
   * Idempotente: apaga e recria SÓ o namespace do seed, achado pelo e-mail e
   * pelo slug. Nada fora dele é tocado — rodar duas vezes não duplica clínica
   * nem deixa lixo, e rodar num banco com dados de verdade não os alcança.
   */
  const anterior = await prisma.organization.findUnique({
    where: { slug: ORG_SLUG },
    select: { id: true },
  });
  if (anterior) {
    const t = anterior.id;
    /*
     * ⚠️ TUDO que tem `tenantId` sai DENTRO de `withTenant`.
     *
     * Com o client base, o RLS não dá erro no DELETE: ele simplesmente não casa
     * nenhuma linha e apaga ZERO em silêncio. A limpeza pareceria ter
     * funcionado e o seed seguinte esbarraria em unique constraint — ou pior,
     * deixaria dado velho por baixo do novo.
     *
     * Ordem obrigatória por FK: adendo → entry → sessão → rascunho →
     * agendamento → paciente. A FK do adendo é ON DELETE RESTRICT (Épico 30),
     * então ele é o primeiro a sair.
     */
    await withTenant(t, async (tx) => {
      await tx.prontuarioAddendum.deleteMany({});
      await tx.prontuarioEntry.deleteMany({});
      await tx.consultationSession.deleteMany({});
      await tx.document.deleteMany({});
      await tx.appointmentPayment.deleteMany({});
      await tx.prontuarioDraft.deleteMany({});
      await tx.appointment.deleteMany({});
      await tx.consent.deleteMany({});
      await tx.financeTransaction.deleteMany({});
      await tx.financeCategory.deleteMany({});
      await tx.financeAccount.deleteMany({});
      await tx.anamneseTemplate.deleteMany({});
      await tx.prontuarioTemplate.deleteMany({});
      await tx.patientShareLink.deleteMany({});
      await tx.patient.deleteMany({});
      await tx.patientStage.deleteMany({});
      await tx.calendarFeed.deleteMany({});
      await tx.notification.deleteMany({});
      await tx.userLink.deleteMany({});
      await tx.clinicPricing.deleteMany({});
      await tx.payoutRule.deleteMany({});
      await tx.usageCounter.deleteMany({});
      await tx.subscription.deleteMany({});
      await tx.auditLog.deleteMany({});
    });
    // Camada de AUTH (sem tenantId, sem RLS): fora do withTenant.
    await prisma.member.deleteMany({ where: { organizationId: t } });
    await prisma.organization.delete({ where: { id: t } });
    await prisma.user.deleteMany({ where: { email: EMAIL } });
    console.info("· seed anterior removido");
  }

  const org = await prisma.organization.create({
    data: {
      id: randomUUID(),
      name: `${SEED_TAG} Clínica de Desenvolvimento`,
      slug: ORG_SLUG,
      cnpj: "00.000.000/0001-00",
    },
  });

  const doctor = await prisma.user.create({
    data: {
      id: randomUUID(),
      name: "Dra. Ana Teste",
      email: EMAIL,
      // `requireEmailVerification` está ligado: sem isto o login recusa.
      emailVerified: true,
      crm: "CRM-SP 123456",
    },
  });

  await prisma.account.create({
    data: {
      id: randomUUID(),
      accountId: doctor.id,
      providerId: "credential",
      userId: doctor.id,
      password: await hashPassword(SENHA),
    },
  });

  await prisma.member.create({
    data: {
      id: randomUUID(),
      userId: doctor.id,
      organizationId: org.id,
      // SEM ESPAÇO depois da vírgula: o guard do Better Auth faz
      // `role.split(",").includes("ADMIN")` sem `.trim()`, então "ADMIN, MEDICO"
      // não contaria como ADMIN para ele (ver permissions.ts).
      role: "ADMIN,MEDICO",
    },
  });

  /*
   * Assinatura ACTIVE: o gate de cobrança está ligado em dev (STRIPE_SECRET_KEY
   * no .env.local), e sem ela TODA rota do app redireciona para
   * /ajustes/cobranca — a conta existiria e não abriria nada. Os ids `seed_*`
   * não existem no Stripe de propósito: é assinatura local, para o gate passar.
   */
  // `Subscription` tem tenantId ⇒ tem RLS ⇒ vai dentro de withTenant.
  await withTenant(org.id, (tx) =>
    tx.subscription.create({
      data: {
        tenantId: org.id,
        stripeCustomerId: `seed_cus_${org.id.slice(0, 8)}`,
        stripeSubId: `seed_sub_${org.id.slice(0, 8)}`,
        status: "ACTIVE",
        priceId: "seed_price_clinica",
        plan: "CLINICA",
        billingInterval: "month",
        quantity: 1,
        currentPeriodEnd: new Date(Date.now() + 30 * 24 * 3_600_000),
      },
    }),
  );

  const encontros = await withTenant(org.id, async (tx) => {
    const patient = await tx.patient.create({
      data: {
        tenantId: org.id,
        name: `${SEED_TAG} Maria Oliveira`,
        birthDate: new Date("1988-04-12"),
        phone: "(11) 90000-0000",
        sex: "F",
      },
    });

    const comum = { tenantId: org.id, patientId: patient.id, doctorId: doctor.id };

    /* 1. TRAVADO — aprovado há 31 min. É o caso que o relógio não deixa criar. */
    const travado = await criarEncontro(tx, {
      ...comum,
      tipo: "CONSULTA",
      quandoMin: 40,
      estadoSessao: "APROVADA",
      estadoRascunho: "APROVADO",
      structured: CONTEUDO_APROVADO,
      aprovadoHaMin: 31,
    });

    /* 2. JANELA ABERTA — aprovado há 1 min: dá para ver a contagem e corrigir. */
    const janelaAberta = await criarEncontro(tx, {
      ...comum,
      tipo: "CONSULTA",
      quandoMin: 10,
      estadoSessao: "APROVADA",
      estadoRascunho: "APROVADO",
      structured: {
        ...CONTEUDO_APROVADO,
        queixaPrincipal: "Retorno de enxaqueca. Melhora parcial.",
      },
      aprovadoHaMin: 1,
    });

    /* 3. A REVISAR — para exercitar aprovar, anamnese e cancelar sem prontuário. */
    const aRevisar = await criarEncontro(tx, {
      ...comum,
      tipo: "CONSULTA",
      quandoMin: 5,
      estadoSessao: "PRONTA",
      estadoRascunho: "AGUARDANDO_REVISAO",
      structured: {
        queixaPrincipal: "Dor lombar após esforço.",
        historiaDoencaAtual: "Início ontem, ao levantar caixa. Sem irradiação.",
      },
    });

    /* 4–6. Um de cada tipo manual (Épico 29). */
    const procedimento = await criarEncontro(tx, {
      ...comum,
      tipo: "PROCEDIMENTO",
      quandoMin: 120,
      estadoSessao: "PRONTA",
      estadoRascunho: "AGUARDANDO_REVISAO",
      structured: {
        queixaPrincipal: "Drenagem de abscesso em antebraço direito.",
        conduta: "Retorno em 7 dias para retirada de pontos. Manter curativo seco.",
      },
    });

    const exame = await criarEncontro(tx, {
      ...comum,
      tipo: "EXAME",
      quandoMin: 180,
      estadoSessao: "PRONTA",
      estadoRascunho: "AGUARDANDO_REVISAO",
      structured: {
        queixaPrincipal: "Hemograma completo.",
        resultados: "Hb 13,2 · Ht 40% · leucócitos 7.300 sem desvio · plaquetas 250 mil.",
      },
    });

    const personalizado = await criarEncontro(tx, {
      ...comum,
      tipo: "PERSONALIZADO",
      quandoMin: 240,
      estadoSessao: "PRONTA",
      estadoRascunho: "AGUARDANDO_REVISAO",
      structured: {
        queixaPrincipal: "Orientação por telefone.",
        observacoes:
          "Paciente ligou relatando melhora. Orientada a manter a medicação e retornar se piorar.",
      },
    });

    return {
      patientId: patient.id,
      travado,
      janelaAberta,
      aRevisar,
      procedimento,
      exame,
      personalizado,
    };
  });

  console.info(
    [
      "",
      "  ✅ Seed de desenvolvimento pronto",
      "",
      `  Login .......... ${EMAIL}`,
      `  Senha .......... ${SENHA}`,
      "  Papel .......... ADMIN,MEDICO (vê gestão E conduz encontro)",
      `  Clínica ........ ${org.name}`,
      `  Paciente ....... ${SEED_TAG} Maria Oliveira`,
      "",
      "  Encontros criados:",
      `   · TRAVADO (aprovado há 31 min) → /encontros/${encontros.travado.sessionId}/revisao`,
      "       só adendo; a edição direta não é oferecida",
      `   · JANELA ABERTA (aprovado há 1 min) → /encontros/${encontros.janelaAberta.sessionId}/revisao`,
      "       contagem regressiva e correção direta",
      `   · A REVISAR (consulta) → /encontros/${encontros.aRevisar.sessionId}/revisao`,
      `   · PROCEDIMENTO → /encontros/${encontros.procedimento.sessionId}/revisao`,
      `   · EXAME (não emite documento) → /encontros/${encontros.exame.sessionId}/revisao`,
      `   · PERSONALIZADO → /encontros/${encontros.personalizado.sessionId}/revisao`,
      "",
      "  Rodar de novo apaga e recria só este namespace.",
      "",
    ].join("\n"),
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exitCode = 1;
  });
