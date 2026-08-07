/**
 * SEED DE AMBIENTE — uma conta por TIPO, a frota de clínicas e os avisos.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ISTO EXISTE
 *
 * Em 06/08/2026 o banco foi apagado por um `prisma migrate diff` com
 * `--shadow-database-url` apontado para o banco real (ver o bloco 🔴 do
 * AGENTS.md). Não houve recuperação: a janela do Neon começava depois do dano.
 * Era tudo dado de teste, e este script é o que reconstrói esse dado — de forma
 * declarada e repetível, em vez de acumulado à mão ao longo de meses.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * A DIVISÃO COM O `seed-dev.ts`
 *
 * Os dois são complementares e NÃO se sobrepõem — namespaces diferentes,
 * nenhum apaga o do outro:
 *
 *   · `seed-dev.ts`      → PROFUNDIDADE. Uma clínica, um médico, seis
 *                          encontros, incluindo o prontuário aprovado há 31
 *                          minutos que torna a trava dos 30 min testável sem
 *                          esperar o relógio.
 *   · este arquivo       → LARGURA. Uma conta por papel e por caso de borda do
 *                          guard, vinte clínicas para a busca do sprint 7, e
 *                          avisos nos três estados.
 *
 * Para um ambiente completo, rode os dois:
 *   pnpm --filter web seed:dev
 *   pnpm --filter web seed:contas
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ELE VIVE EM `apps/web`
 *
 * Mesma razão do `seed-dev.ts`: a senha precisa passar pelo MESMO hash que o
 * login verifica, e `hashPassword` vem de `better-auth/crypto`. Reimplementar o
 * esquema noutro pacote daria contas que existem no banco e não entram no app —
 * o pior tipo de seed, o que parece ter funcionado.
 */
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient, prisma, withTenant } from "@repo/db";

/* Mesma ordem de env do `seed-dev.ts`: o mais específico primeiro. */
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

/* ── Namespace ────────────────────────────────────────────────────────── */

/**
 * Tudo que este seed cria é reconhecível por um destes dois prefixos, e a
 * limpeza usa exatamente eles. Nada fora do namespace é tocado — rodar num
 * banco com dado de verdade não o alcança.
 */
const PREFIXO_SLUG = "qa-";
const SUFIXO_EMAIL = "-qa@zyma.dev";
const SENHA = "SenhaForte123";

/**
 * O domínio é `zyma.dev` por continuidade com as contas que existiam antes (e
 * por escolha do dono). Ele NÃO é um TLD reservado como o `.test` que o
 * `seed-dev.ts` usa, então a mitigação é outra: toda conta nasce com
 * `emailVerified: true`, o que evita o disparo de e-mail de verificação. Em dev
 * os e-mails vão para o console do servidor, e o Resend em sandbox só entrega
 * para o endereço do dono.
 */

/* ── Travas: isto NUNCA pode rodar em produção ────────────────────────── */

function abortarSeForaDeDev(): void {
  const motivos: string[] = [];

  if (process.env.NODE_ENV === "production") motivos.push("NODE_ENV=production");
  if (process.env.VERCEL_ENV === "production") motivos.push("VERCEL_ENV=production");

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(appUrl)) {
    motivos.push(`NEXT_PUBLIC_APP_URL não é localhost (${appUrl || "vazio"})`);
  }

  if (motivos.length > 0) {
    console.error(
      [
        "",
        "  ⛔ SEED ABORTADO",
        "",
        "  Este script cria contas com SENHA CONHECIDA, publicada no",
        "  repositório. Ele só roda em ambiente local.",
        "",
        ...motivos.map((m) => `    · ${m}`),
        "",
      ].join("\n"),
    );
    process.exit(1);
  }
}

/* ── As contas, uma por TIPO ──────────────────────────────────────────── */

/**
 * Cada conta existe para percorrer UM caminho que as outras não alcançam. Não
 * é "várias contas para ter várias" — é uma por bifurcação do guard.
 */
interface ContaTeste {
  slug: string;
  nome: string;
  /** `null` = o usuário não tem `member` nenhum (cai no onboarding). */
  papel: string | null;
  /** Em qual clínica ele entra. `principal` é a que tem assinatura ativa. */
  clinica: "principal" | "sem-assinatura" | null;
  assento: "ACTIVE" | "INACTIVE";
  crm: string | null;
  /** O que só ESTA conta permite exercitar. Vai para o resumo do terminal. */
  serve: string;
}

const CONTAS: ContaTeste[] = [
  {
    slug: "admin",
    nome: "Alice Admin",
    papel: "ADMIN,MEDICO",
    clinica: "principal",
    assento: "ACTIVE",
    crm: "CRM-SP 100001",
    serve: "gestão E clínica: Usuários, Cobrança, Financeiro, e conduzir encontro",
  },
  {
    slug: "medico",
    nome: "Dr. Mário Médico",
    papel: "MEDICO",
    clinica: "principal",
    assento: "ACTIVE",
    crm: "CRM-SP 100002",
    serve: "MEDICO puro — prova o que o papel clínico NÃO vê (as telas de ADMIN)",
  },
  {
    slug: "secretaria",
    nome: "Sara Secretária",
    papel: "SECRETARIA",
    clinica: "principal",
    assento: "ACTIVE",
    crm: null,
    serve: "caminho NEGATIVO dos gates clínicos: agenda e cadastro sim, prontuário não",
  },
  {
    slug: "sem-clinica",
    nome: "Nina Sem Clínica",
    papel: null,
    clinica: null,
    assento: "ACTIVE",
    crm: null,
    serve: "usuário sem `member` — cai no /onboarding",
  },
  {
    slug: "assento-pausado",
    nome: "Paulo Pausado",
    papel: "MEDICO",
    clinica: "principal",
    assento: "INACTIVE",
    crm: "CRM-SP 100003",
    serve: "assento INATIVO — o quadro reduzido, sem nav de clínica e sem sino",
  },
  {
    slug: "sem-assinatura",
    nome: "Sônia Sem Plano",
    papel: "ADMIN,MEDICO",
    clinica: "sem-assinatura",
    assento: "ACTIVE",
    crm: "CRM-SP 100004",
    serve: "clínica SEM Subscription — o gate de cobrança redireciona toda rota",
  },
];

/* ── A frota de clínicas para a busca do sprint 7 (B48) ───────────────── */

/**
 * O B48 mede duas coisas que só aparecem com volume e com grafia variada:
 * a busca é acento-sensível ("clinica" não acha "Clínica") e o CNPJ só é
 * encontrável com pontuação. Estas vinte existem para que a correção do sprint
 * 7 tenha o que provar — e para que a segmentação de avisos por plano e por
 * status alcance recortes diferentes de zero.
 */
const PLANOS = ["SOLO", "CLINICA", "PRO"] as const;
const STATUS = ["ACTIVE", "ACTIVE", "ACTIVE", "TRIALING", "PAST_DUE", "CANCELED"] as const;

const NOMES_FROTA = [
  // Com acento — o lado que "clinica" sem acento NÃO acha hoje.
  "Clínica São Lucas",
  "Clínica Santa Mônica",
  "Clínica Coração",
  "Clínica Bem-Estar",
  "Clínica Órion",
  "Clínica Îlha Verde",
  "Policlínica Central",
  "Clínica Açucena",
  // Sem acento — o lado que "clínica" com acento NÃO acha hoje.
  "Clinica Popular Norte",
  "Clinica do Trabalhador",
  "Clinica Vida Nova",
  // Sem a palavra, para o filtro não virar tautologia.
  "Consultório Dr. Andrade",
  "Instituto Respirar",
  "Centro Médico Aurora",
  "Espaço Saúde Integrada",
  "Núcleo Ortopédico",
  "Day Hospital Ipê",
  "Ambulatório Vila Rica",
  "Med Center Paulista",
  "Casa de Saúde Bandeirantes",
];

/* ── Helpers ──────────────────────────────────────────────────────────── */

const dias = (n: number) => new Date(Date.now() + n * 24 * 3_600_000);

/** CNPJ formatado, determinístico pelo índice — sempre COM pontuação (B48). */
function cnpjDe(i: number): string {
  const n = String(10_000_000 + i * 1_111).padStart(8, "0");
  return `${n.slice(0, 2)}.${n.slice(2, 5)}.${n.slice(5, 8)}/0001-${String(10 + i).slice(0, 2)}`;
}

function slugDe(nome: string, i: number): string {
  const base = nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${PREFIXO_SLUG}${base}-${i}`;
}

async function criarClinica(input: {
  nome: string;
  slug: string;
  cnpj: string;
  plano?: (typeof PLANOS)[number];
  status?: (typeof STATUS)[number];
}): Promise<string> {
  const org = await prisma.organization.create({
    data: { id: randomUUID(), name: input.nome, slug: input.slug, cnpj: input.cnpj },
  });

  // Extraídos ANTES do closure: o TS não estreita `input.plano`/`input.status`
  // dentro da callback do `withTenant` (ele não sabe que ela roda já).
  const { plano, status } = input;

  // `Subscription` tem tenantId ⇒ tem RLS FORÇADA ⇒ vai dentro de withTenant.
  // Com o client base o INSERT seria recusado pela policy, não ignorado.
  if (plano && status) {
    await withTenant(org.id, (tx) =>
      tx.subscription.create({
        data: {
          tenantId: org.id,
          // `seed_*` de propósito: não existem no Stripe. É assinatura local,
          // só para o gate de cobrança passar.
          stripeCustomerId: `seed_cus_${org.id.slice(0, 12)}`,
          stripeSubId: `seed_sub_${org.id.slice(0, 12)}`,
          status,
          priceId: `seed_price_${plano.toLowerCase()}`,
          plan: plano,
          billingInterval: "month",
          quantity: 1,
          currentPeriodEnd: dias(30),
        },
      }),
    );
  }
  return org.id;
}

async function criarUsuario(conta: ContaTeste): Promise<string> {
  const email = `${conta.slug}${SUFIXO_EMAIL}`;
  const user = await prisma.user.create({
    data: {
      id: randomUUID(),
      name: conta.nome,
      email,
      // `requireEmailVerification` está ligado: sem isto o login recusa. E como
      // o domínio não é um TLD reservado, é isto que impede o disparo do e-mail.
      emailVerified: true,
      ...(conta.crm ? { crm: conta.crm } : {}),
    },
  });
  await prisma.account.create({
    data: {
      id: randomUUID(),
      accountId: user.id,
      providerId: "credential",
      userId: user.id,
      password: await hashPassword(SENHA),
    },
  });
  return user.id;
}

/* ── Limpeza do namespace ─────────────────────────────────────────────── */

async function limparNamespace(): Promise<number> {
  const orgs = await prisma.organization.findMany({
    where: { slug: { startsWith: PREFIXO_SLUG } },
    select: { id: true },
  });

  for (const { id } of orgs) {
    /*
     * ⚠️ TUDO que tem tenantId sai DENTRO de withTenant.
     *
     * Com o client base o RLS não dá erro no DELETE: ele não casa nenhuma linha
     * e apaga ZERO em silêncio. A limpeza pareceria ter funcionado e o seed
     * seguinte esbarraria em unique constraint.
     *
     * Ordem por FK: leitura de aviso → notificação → agenda → paciente →
     * assinatura. Este seed não cria prontuário (isso é do `seed-dev.ts`), mas
     * a limpeza cobre o caso de alguém ter navegado e gerado dado por cima.
     */
    await withTenant(id, async (tx) => {
      await tx.announcementRead.deleteMany({});
      await tx.notification.deleteMany({});
      await tx.userLink.deleteMany({});
      await tx.appointment.deleteMany({});
      await tx.patient.deleteMany({});
      await tx.usageCounter.deleteMany({});
      await tx.subscription.deleteMany({});
      await tx.auditLog.deleteMany({});
    });
    // Camada de AUTH (sem tenantId, sem RLS): fora do withTenant.
    await prisma.member.deleteMany({ where: { organizationId: id } });
  }
  await prisma.organization.deleteMany({ where: { slug: { startsWith: PREFIXO_SLUG } } });

  const usuarios = await prisma.user.findMany({
    where: { email: { endsWith: SUFIXO_EMAIL } },
    select: { id: true },
  });
  const ids = usuarios.map((u) => u.id);
  if (ids.length > 0) {
    await prisma.account.deleteMany({ where: { userId: { in: ids } } });
    await prisma.session.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }
  return orgs.length + ids.length;
}

/* ── Avisos ───────────────────────────────────────────────────────────── */

/**
 * Os avisos precisam do papel OWNER, e isso é consequência direta de uma
 * correção deste sprint: a migration `20260806010000_announcement_revoke_app_write`
 * tirou INSERT/UPDATE/DELETE de `Announcement` do `zyma_app`, porque o runtime
 * do web podia publicar para toda a base sem passar pelo Zod, pela action nem
 * pelo AdminAuditLog. O `prisma` de `@repo/db` conecta como `zyma_app`, então
 * daqui a escrita seria recusada — corretamente.
 *
 * `Announcement` é GLOBAL (sem tenantId, sem RLS), então não vai em withTenant.
 */
async function criarAvisos(): Promise<number> {
  const direct = process.env.DIRECT_URL;
  if (!direct) {
    console.warn("  ⚠ DIRECT_URL ausente — avisos pulados (o resto do seed rodou).");
    return 0;
  }

  const owner = new PrismaClient({ datasources: { db: { url: direct } } });
  try {
    await owner.announcement.deleteMany({ where: { createdByAdminId: "seed" } });
    await owner.announcement.createMany({
      data: [
        {
          title: "Manutenção programada no domingo",
          body: "O sistema ficará indisponível das 2h às 4h para atualização.\nNenhum dado é perdido; consultas agendadas não são afetadas.",
          linkLabel: "Ver página de status",
          linkUrl: "https://status.exemplo.com/",
          kind: "MANUTENCAO",
          audience: { tipo: "TODOS" },
          state: "PUBLICADO",
          startsAt: dias(-1),
          endsAt: dias(7),
          createdByAdminId: "seed",
        },
        {
          title: "Receita digital com assinatura ICP-Brasil",
          body: "Agora a receita sai assinada com validade jurídica. Disponível para os planos Clínica e Pro.",
          linkLabel: null,
          linkUrl: null,
          kind: "NOVIDADE",
          audience: { tipo: "PLANO", planos: ["CLINICA", "PRO"] },
          state: "PUBLICADO",
          startsAt: dias(-2),
          endsAt: null,
          createdByAdminId: "seed",
        },
        {
          // Agendado: PUBLICADO mas com a janela ainda fechada. É o estado que
          // a lista mostra como "Agendado" e que o sino NÃO deve entregar.
          title: "Novo relatório financeiro chega semana que vem",
          body: "A partir da próxima segunda, o financeiro ganha o fechamento mensal por profissional.",
          linkLabel: null,
          linkUrl: null,
          kind: "NOVIDADE",
          audience: { tipo: "TODOS" },
          state: "PUBLICADO",
          startsAt: dias(7),
          endsAt: null,
          createdByAdminId: "seed",
        },
        {
          title: "Regularize a sua assinatura",
          body: "Identificamos uma falha na cobrança. Atualize o meio de pagamento para não perder o acesso.",
          linkLabel: null,
          linkUrl: null,
          kind: "AVISO",
          audience: { tipo: "STATUS_ASSINATURA", status: ["PAST_DUE"] },
          state: "PUBLICADO",
          startsAt: dias(-1),
          endsAt: null,
          createdByAdminId: "seed",
        },
        {
          title: "Aviso antigo, já encerrado",
          body: "Este aviso existe para a tela ter uma linha ARQUIVADA — ele não aparece no sino de ninguém.",
          linkLabel: null,
          linkUrl: null,
          kind: "AVISO",
          audience: { tipo: "TODOS" },
          state: "ARQUIVADO",
          startsAt: dias(-30),
          endsAt: dias(-20),
          createdByAdminId: "seed",
        },
        {
          title: "Rascunho — não publicado",
          body: "Serve para a tela de avisos ter uma linha em RASCUNHO, com o botão de publicar disponível.",
          linkLabel: null,
          linkUrl: null,
          kind: "NOVIDADE",
          audience: { tipo: "PLANO", planos: ["SOLO"] },
          state: "RASCUNHO",
          startsAt: dias(1),
          endsAt: null,
          createdByAdminId: "seed",
        },
      ],
    });
    return 6;
  } finally {
    await owner.$disconnect();
  }
}

/* ── Seed ─────────────────────────────────────────────────────────────── */

async function main() {
  abortarSeForaDeDev();

  const removidos = await limparNamespace();
  if (removidos > 0) console.info(`· namespace anterior removido (${removidos} registros-raiz)`);

  /* 1. As duas clínicas das contas. */
  const principal = await criarClinica({
    nome: "Clínica QA Central",
    slug: `${PREFIXO_SLUG}central`,
    cnpj: "11.222.333/0001-44",
    plano: "CLINICA",
    status: "ACTIVE",
  });
  // SEM assinatura de propósito: é o que faz o gate de cobrança disparar.
  const semAssinatura = await criarClinica({
    nome: "Clínica QA Sem Plano",
    slug: `${PREFIXO_SLUG}sem-plano`,
    cnpj: "11.222.333/0001-55",
  });

  /* 2. As contas, uma por tipo. */
  const criadas: { email: string; serve: string }[] = [];
  for (const conta of CONTAS) {
    const userId = await criarUsuario(conta);
    if (conta.papel && conta.clinica) {
      await prisma.member.create({
        data: {
          id: randomUUID(),
          userId,
          organizationId: conta.clinica === "principal" ? principal : semAssinatura,
          // SEM espaço depois da vírgula: o guard do Better Auth faz
          // `role.split(",").includes("ADMIN")` sem `.trim()`.
          role: conta.papel,
          seatState: conta.assento,
        },
      });
    }
    criadas.push({ email: `${conta.slug}${SUFIXO_EMAIL}`, serve: conta.serve });
  }

  /* 3. A frota para a busca do sprint 7. */
  for (const [i, nome] of NOMES_FROTA.entries()) {
    await criarClinica({
      nome,
      slug: slugDe(nome, i),
      cnpj: cnpjDe(i),
      plano: PLANOS[i % PLANOS.length],
      status: STATUS[i % STATUS.length],
    });
  }

  /* 4. Avisos, pelo papel owner (ver `criarAvisos`). */
  const avisos = await criarAvisos();

  const totalClinicas = NOMES_FROTA.length + 2;
  console.info(
    [
      "",
      "  ✅ Ambiente de teste reconstruído",
      "",
      `  Senha de TODAS as contas: ${SENHA}`,
      "",
      ...criadas.flatMap((c) => [`  ${c.email}`, `      ${c.serve}`]),
      "",
      `  Clínicas ....... ${totalClinicas} (2 das contas + ${NOMES_FROTA.length} da frota)`,
      "     com e sem acento no nome, CNPJ sempre com pontuação — é o que o",
      "     sprint 7 (B48) precisa medir",
      `  Avisos ......... ${avisos} (publicado, agendado, arquivado, rascunho,`,
      "     segmentado por plano e por status)",
      "",
      "  Falta o AdminUser do painel — ele não sai daqui porque pede senha e",
      "  imprime o QR do TOTP:",
      "     pnpm --filter admin admin:create-user --email voce@zyma.com.br --name \"Seu Nome\"",
      "",
      "  Para o caminho clínico em profundidade (encontros, trava dos 30 min):",
      "     pnpm --filter web seed:dev",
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
