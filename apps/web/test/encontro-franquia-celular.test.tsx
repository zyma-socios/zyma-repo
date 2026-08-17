import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_QUOTA_ERROR } from "@repo/contracts";
import { aiQuotaResetLabel } from "@/lib/ai-quota-notice";

/**
 * ☠️ O BLOQUEIO POR FRANQUIA NO CAMINHO DO CELULAR (QR) — critérios 1 e 2 do
 * sprint 3 da SPEC-PRE-PENTEST (D78), na PÁGINA.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A LIGAÇÃO QUE ESTAVA SEM DONO
 *
 * ⚠️ CONFERIDO CONTRA O `git show HEAD`, e a versão de ouvir-falar está errada:
 * esta página NUNCA imprimiu `franquia_ia_esgotada` na cara do médico. O ramo de
 * franquia já trazia prosa ("Franquia de IA esgotada" + "Use o modo manual no
 * computador ou peça um upgrade do plano"); `claim.error` cru aparecia só no
 * OUTRO ramo, o do pareamento inválido — onde a string é uma frase em português e
 * está certa. O que faltava aqui eram a SEGUNDA e a TERCEIRA coisas da D78:
 * quantas consultas o plano inclui e quando a franquia volta. É isso que o sprint
 * acrescentou, e é isso que estava sem trava:
 *
 *   grep -rln "encontros/\[sessionId\]" --include=*.test.ts --include=*.test.tsx
 *     apps/web/   →  nenhum arquivo
 *
 * ⚠️ E a cobertura ALEGADA não podia existir: `franquia-ia-tela.test.tsx`
 * exercita `SessionClient`/`MethodChooser`, que são client components. Nenhum
 * deles passa por `requireAppContext()`, por `tenantDb()` ou por `claimPairing()`
 * — que é o trio que decide o que esta tela mostra. Testar o componente de baixo
 * e declarar a página coberta é prova por construção (o padrão de B141, B190,
 * B303, B320, B329 desta base).
 *
 * ⚠️ E este é o caminho do CELULAR, que o produto RECOMENDA ("Pelo celular ·
 * Recomendado") e é o que roda com paciente na sala.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * COMO A PÁGINA É EXERCITADA
 *
 * Server Component async chamado como função, com o elemento devolvido
 * renderizado — o padrão de `app-layout-assento.test.tsx`. As dependências de
 * servidor entram como dublês; o que NÃO é dublado, de propósito:
 *
 *   • `can()` de `@repo/contracts` — a permissão real decide o `redirect`;
 *   • `aiQuotaResetLabel()` de `@/lib/ai-quota-notice` — o "quando volta" é a
 *     data DE VERDADE, no fuso da clínica, com o relógio fixado em 17/08/2026.
 *     Dublar isso deixaria a afirmação sobre a terceira coisa da D78 vazia.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A MUTAÇÃO QUE REPROVA (rodada): reverter esta página para a versão de `HEAD`,
 * ou seja, desfazer o sprint nela. **5 dos 8 casos reprovam** — os do "quantas" e
 * "quando volta", o do caminho manual e o do plano sem teto. Os dois casos do
 * pareamento inválido continuam VERDES, e é para isso que eles existem: eles
 * afirmam o que NÃO deve mudar, então uma mutação da conversa de franquia não pode
 * derrubá-los.
 */

const h = vi.hoisted(() => ({
  ctx: {
    userId: "u_medico",
    userName: "Dra. Ana",
    userEmail: "ana@clinica.com.br",
    tenantId: "org_1",
    clinicName: "Clínica Aurora",
    role: "MEDICO",
    memberRole: "MEDICO",
    seatInactive: false,
  },
  /** Resultado de `claimPairing` — `ActionResult` de `lib/actions/scribe.ts`. */
  claim: { ok: false, error: "" } as { ok: boolean; error?: string },
  quota: { used: 50, limit: 50 as number | null, exhausted: true },
  /** Contado: a leitura da franquia só deve acontecer no ramo de franquia. */
  leiturasDeQuota: 0,
  redirecionamentos: [] as string[],
  sessao: {
    id: "s1",
    state: "CAPTURANDO",
    captureMethod: "CELULAR",
    patientId: "p1",
    draftId: null as string | null,
  },
}));

vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound()");
  },
  redirect: (destino: string) => {
    h.redirecionamentos.push(destino);
    throw new Error(`redirect(${destino})`);
  },
}));

vi.mock("@/lib/app-context", () => ({
  requireAppContext: async () => h.ctx,
}));

vi.mock("@/lib/tenant", () => ({
  tenantDb: async () => ({
    consultationSession: { findUnique: async () => h.sessao },
    patient: { findUnique: async () => ({ name: "Maria de Souza" }) },
  }),
}));

vi.mock("@/lib/ai-quota", () => ({
  getAiQuota: async () => {
    h.leiturasDeQuota += 1;
    return h.quota;
  },
}));

vi.mock("@/lib/actions/scribe", () => ({
  claimPairing: async () => h.claim,
}));

vi.mock("@/lib/clinical-access", () => ({
  CLINICAL_ACCESS_METADATA_ONLY: "metadata_only",
  readDraft: async () => null,
}));

/* Marcadores no lugar do quadro completo — o teste pergunta "o que a tela DIZ". */
vi.mock("@/components/dashboard/page-backdrop", () => ({
  PageBackdrop: () => <div data-testid="backdrop" />,
}));
vi.mock("@/components/dashboard/page-header", () => ({
  PageHeader: () => <div data-testid="page-header" />,
}));
vi.mock("@/components/dashboard/reveal", () => ({
  Reveal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/scribe/session-client", () => ({
  SessionClient: () => <div data-testid="session-client" />,
}));

const ConsultaSessionPage = (await import("@/app/(app)/encontros/[sessionId]/page")).default;

/** Abre a página como o celular abre: `?t=<token do QR>`. */
async function abrirPeloCelular(token = "tok_do_qr") {
  const elemento = await ConsultaSessionPage({
    params: Promise.resolve({ sessionId: "s1" }),
    searchParams: Promise.resolve({ t: token }),
  });
  return render(elemento);
}

beforeEach(() => {
  vi.useFakeTimers();
  // 17/08/2026 12:00 BRT — a franquia volta em 1º de setembro de 2026.
  vi.setSystemTime(new Date("2026-08-17T15:00:00Z"));
  h.claim = { ok: false, error: AI_QUOTA_ERROR };
  h.quota = { used: 50, limit: 50, exhausted: true };
  h.leiturasDeQuota = 0;
  h.redirecionamentos = [];
});

afterEach(() => {
  vi.useRealTimers();
});

/* ── Critério 1: as TRÊS coisas, pelo celular ────────────────────────────── */

describe("celular abre o QR com a franquia esgotada", () => {
  /**
   * ☠️ A AFIRMAÇÃO CONTRA A CONSTANTE, nunca contra a string escrita à mão. Se
   * alguém mudar o valor de `AI_QUOTA_ERROR` em `@repo/contracts`, este teste
   * continua perguntando a coisa certa — uma cópia literal de
   * "franquia_ia_esgotada" viraria uma trava que testa a própria cópia.
   */
  it("não mostra o código cru na tela", async () => {
    await abrirPeloCelular();

    expect(screen.queryByText(AI_QUOTA_ERROR), "o código do erro chegou ao médico").toBeNull();
  });

  it("(1) diz que a franquia do mês acabou", async () => {
    await abrirPeloCelular();

    expect(
      screen.getByRole("heading", { name: /franquia de consultas com IA do mês acabou/i }),
    ).toBeInTheDocument();
  });

  it("(2) diz QUANTAS consultas o plano inclui", async () => {
    await abrirPeloCelular();

    expect(screen.getByText(/plano inclui 50 consultas com IA por mês/i)).toBeInTheDocument();
  });

  /**
   * ☠️ (3) QUANDO VOLTA — a data por extenso, calculada pelo helper de verdade no
   * fuso da clínica. O relógio está fixado em 17/08/2026, então o rótulo é
   * "1º de setembro de 2026"; a asserção casa o texto literal E confere que ele é
   * o que `aiQuotaResetLabel()` produz, para o dia em que a virada do mês mudar de
   * regra não sobrar uma data escrita à mão neste arquivo.
   */
  it("(3) diz QUANDO volta, por extenso e no fuso da clínica", async () => {
    await abrirPeloCelular();

    expect(aiQuotaResetLabel()).toBe("1º de setembro de 2026");
    expect(screen.getByText(/1º de setembro de 2026/)).toBeInTheDocument();
  });

  /**
   * ⚠️ CRITÉRIO 2 NO CELULAR. Bloquear a IA não pode bloquear o atendimento — e
   * pelo celular não há como digitar o prontuário, então a saída tem de DIZER
   * para onde ir. Sem esta frase o médico fica com um beco.
   */
  it("oferece o caminho MANUAL, dizendo onde ele fica", async () => {
    await abrirPeloCelular();

    expect(screen.getByText(/registro manual continua liberado/i)).toBeInTheDocument();
    expect(screen.getByText(/volte ao computador/i)).toBeInTheDocument();
    expect(screen.getByText(/Digitar o prontuário/i)).toBeInTheDocument();
  });

  /**
   * ⚠️ PLANO SEM TETO que ainda assim caiu neste ramo: a frase com o número não
   * pode dizer "inclui null consultas". O `limit === null` é o caso que uma
   * interpolação ingênua quebra em silêncio (mesmo defeito do critério 4, aqui na
   * outra tela).
   */
  it("plano sem teto: fala das consultas do mês sem inventar um número", async () => {
    h.quota = { used: 220, limit: null, exhausted: true };

    await abrirPeloCelular();

    expect(screen.getByText(/consultas com IA deste mês já foram usadas/i)).toBeInTheDocument();
    expect(screen.queryByText(/inclui null/i)).toBeNull();
    expect(screen.queryByText(/inclui undefined/i)).toBeNull();
  });
});

/* ── O espelho: o outro motivo de recusa não pode ser engolido ───────────── */

describe("celular abre o QR com pareamento inválido", () => {
  /**
   * ☠️ O ESPELHO. Um helper que traduz TODA recusa em "a franquia acabou" esconde
   * o diagnóstico — e o pareamento expirado tem conserto imediato (gerar outro
   * QR), enquanto a franquia não tem conserto neste mês. Dizer um pelo outro manda
   * o médico para o lado errado.
   */
  it("mostra o motivo do pareamento, e NÃO a conversa de franquia", async () => {
    h.claim = { ok: false, error: "Pareamento inválido ou expirado. Gere um novo QR no computador." };

    await abrirPeloCelular();

    expect(screen.getByRole("heading", { name: /Pareamento expirado/i })).toBeInTheDocument();
    expect(screen.getByText(/Gere um novo QR no computador/i)).toBeInTheDocument();
    expect(screen.queryByText(/franquia volta em/i)).toBeNull();
  });

  /**
   * ⚠️ E A LEITURA DA FRANQUIA NÃO ACONTECE aqui. `getAiQuota` faz duas consultas
   * (entitlements + contador) e o Neon é free tier com horas de compute contadas —
   * ler a franquia para explicar um QR expirado é custo por nada, em cada abertura
   * de celular com token velho.
   */
  it("não consulta a franquia quando o motivo não é franquia", async () => {
    h.claim = { ok: false, error: "Pareamento inválido ou expirado. Gere um novo QR no computador." };

    await abrirPeloCelular();

    expect(h.leiturasDeQuota).toBe(0);
  });
});
