import { describe, expect, it } from "vitest";
import {
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_LINK_LABEL_MAX,
  ANNOUNCEMENT_TITLE_MAX,
  AnnouncementAudienceSchema,
  ListAnnouncementsSchema,
  SaveAnnouncementSchema,
  avisoNoAr,
  clinicaNoSegmento,
  parseAudience,
  parseHttpsUrl,
} from "./announcement";

const BASE = {
  id: null,
  title: "Manutenção programada",
  body: "O sistema ficará indisponível no domingo, das 2h às 4h.",
  kind: "MANUTENCAO" as const,
  audience: { tipo: "TODOS" as const },
  startsAt: "2026-08-10T03:00:00.000Z",
  endsAt: null,
};

/** Só o caminho do erro: devolve as mensagens por campo, achatadas. */
function erros(input: unknown): Record<string, string[]> {
  const r = SaveAnnouncementSchema.safeParse(input);
  if (r.success) return {};
  const out: Record<string, string[]> = {};
  for (const issue of r.error.issues) {
    const campo = issue.path.join(".") || "_";
    (out[campo] ??= []).push(issue.message);
  }
  return out;
}

describe("parseHttpsUrl — a barreira de protocolo do D56", () => {
  it("aceita https", () => {
    expect(parseHttpsUrl("https://status.zyma.com.br/incidente/12")?.protocol).toBe("https:");
  });

  it("aceita domínio de terceiro: a página de status raramente é nossa", () => {
    expect(parseHttpsUrl("https://zyma.statuspage.io")).not.toBeNull();
  });

  it.each([
    ["javascript:", "javascript:alert(document.cookie)"],
    ["data:", "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=="],
    ["file:", "file:///etc/passwd"],
    ["http: (sem TLS)", "http://status.zyma.com.br"],
    ["vazio", ""],
    ["relativo", "/avisos"],
    ["texto solto", "clique aqui"],
  ])("recusa %s", (_rotulo, bruta) => {
    expect(parseHttpsUrl(bruta)).toBeNull();
  });

  it("recusa javascript: disfarçado de espaço/maiúscula", () => {
    // O parser normaliza o esquema; a comparação por PROTOCOLO pega os dois.
    expect(parseHttpsUrl("  JaVaScRiPt:alert(1)")).toBeNull();
  });

  it.each([
    ["usuário e senha", "https://user:pass@evil.com/"],
    ["só usuário — o disfarce clássico", "https://zyma.com.br@evil.com/"],
  ])("recusa credencial embutida: %s", (_rotulo, bruta) => {
    // Spoofing de URL de um lado, e do outro um token que ficaria para sempre no
    // metadata do AdminAuditLog, que é append-only e não tem DELETE.
    expect(parseHttpsUrl(bruta)).toBeNull();
  });

  it("host legítimo com o mesmo texto no caminho continua passando", () => {
    // A recusa é de USERINFO, não da string "@": barrar o caractere quebraria
    // link de página de status com âncora ou query legítima.
    expect(parseHttpsUrl("https://status.exemplo.com/incidente?ref=zyma@2026")).not.toBeNull();
  });
});

describe("SaveAnnouncementSchema — o par de link anda junto (D56)", () => {
  it("aceita aviso sem link nenhum", () => {
    expect(SaveAnnouncementSchema.safeParse(BASE).success).toBe(true);
  });

  it("aceita o par completo e válido", () => {
    const r = SaveAnnouncementSchema.safeParse({
      ...BASE,
      linkLabel: "Ver página de status",
      linkUrl: "https://status.zyma.com.br",
    });
    expect(r.success).toBe(true);
  });

  it("recusa URL sem rótulo — renderizaria link cru", () => {
    expect(erros({ ...BASE, linkUrl: "https://status.zyma.com.br" })).toHaveProperty("linkLabel");
  });

  it("recusa rótulo sem URL — texto morto que parece clicável", () => {
    expect(erros({ ...BASE, linkLabel: "Ver status" })).toHaveProperty("linkUrl");
  });

  it("recusa javascript: no par completo", () => {
    expect(erros({ ...BASE, linkLabel: "Clique", linkUrl: "javascript:alert(1)" })).toHaveProperty(
      "linkUrl",
    );
  });

  it("string vazia conta como ausente, não como par preenchido", () => {
    // Formulário manda "" no campo em branco; se ele contasse como preenchido,
    // o refine cobraria a outra metade de um par que a pessoa não quis.
    const r = SaveAnnouncementSchema.safeParse({ ...BASE, linkLabel: "", linkUrl: "" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.linkLabel).toBeNull();
      expect(r.data.linkUrl).toBeNull();
    }
  });

  it("cobra o teto curto do rótulo — ele vive dentro de um item de notificação", () => {
    expect(
      erros({
        ...BASE,
        linkLabel: "a".repeat(ANNOUNCEMENT_LINK_LABEL_MAX + 1),
        linkUrl: "https://status.zyma.com.br",
      }),
    ).toHaveProperty("linkLabel");
  });
});

describe("SaveAnnouncementSchema — corpo e título", () => {
  it("recusa corpo vazio POR CAMPO, não com erro genérico", () => {
    expect(erros({ ...BASE, body: "" })).toHaveProperty("body");
  });

  it("cobra os tetos", () => {
    expect(erros({ ...BASE, title: "a".repeat(ANNOUNCEMENT_TITLE_MAX + 1) })).toHaveProperty("title");
    expect(erros({ ...BASE, body: "a".repeat(ANNOUNCEMENT_BODY_MAX + 1) })).toHaveProperty("body");
  });

  it("NÃO mexe no corpo com HTML — quem escapa é a renderização (D56)", () => {
    // Sanitizar na entrada corromperia o texto e ainda deixaria passar o que
    // não foi previsto. O corpo chega inteiro; o JSX é que não interpreta.
    const corpo = '<script>alert("xss")</script> & <img src=x onerror=alert(1)>';
    const r = SaveAnnouncementSchema.safeParse({ ...BASE, body: corpo });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.body).toBe(corpo);
  });

  it("NÃO valida endsAt < startsAt — isso é 422 da action, não 400 de forma", () => {
    const r = SaveAnnouncementSchema.safeParse({
      ...BASE,
      startsAt: "2026-08-10T00:00:00.000Z",
      endsAt: "2026-08-01T00:00:00.000Z",
    });
    expect(r.success).toBe(true);
  });
});

describe("AnnouncementAudienceSchema", () => {
  it("aceita as três formas", () => {
    expect(AnnouncementAudienceSchema.safeParse({ tipo: "TODOS" }).success).toBe(true);
    expect(
      AnnouncementAudienceSchema.safeParse({ tipo: "PLANO", planos: ["SOLO"] }).success,
    ).toBe(true);
    expect(
      AnnouncementAudienceSchema.safeParse({ tipo: "STATUS_ASSINATURA", status: ["PAST_DUE"] })
        .success,
    ).toBe(true);
  });

  it("recusa array vazio — alcançaria zero com cara de segmentação legítima", () => {
    expect(AnnouncementAudienceSchema.safeParse({ tipo: "PLANO", planos: [] }).success).toBe(false);
  });

  it("recusa tipo desconhecido em vez de virar audiência vazia", () => {
    expect(AnnouncementAudienceSchema.safeParse({ tipo: "CIDADE", cidades: ["SP"] }).success).toBe(
      false,
    );
  });

  it("parseAudience devolve null para lixo do Json — o sino não mostra", () => {
    expect(parseAudience(null)).toBeNull();
    expect(parseAudience("TODOS")).toBeNull();
    expect(parseAudience({ tipo: "PLANO" })).toBeNull();
    expect(parseAudience({ tipo: "TODOS" })).toEqual({ tipo: "TODOS" });
  });
});

describe("clinicaNoSegmento — a mesma regra que conta e que entrega", () => {
  const solo = { plan: "SOLO" as const, status: "ACTIVE" as const };
  const proInadimplente = { plan: "PRO" as const, status: "PAST_DUE" as const };
  const onboarding = { plan: null, status: null };

  it("TODOS alcança qualquer clínica, inclusive a que ainda não assinou", () => {
    for (const c of [solo, proInadimplente, onboarding]) {
      expect(clinicaNoSegmento({ tipo: "TODOS" }, c)).toBe(true);
    }
  });

  it("PLANO alcança quem está no plano e mais ninguém", () => {
    const seg = { tipo: "PLANO" as const, planos: ["SOLO" as const] };
    expect(clinicaNoSegmento(seg, solo)).toBe(true);
    expect(clinicaNoSegmento(seg, proInadimplente)).toBe(false);
  });

  it("STATUS alcança quem está no status e mais ninguém", () => {
    const seg = { tipo: "STATUS_ASSINATURA" as const, status: ["PAST_DUE" as const] };
    expect(clinicaNoSegmento(seg, proInadimplente)).toBe(true);
    expect(clinicaNoSegmento(seg, solo)).toBe(false);
  });

  it("clínica em onboarding só é alcançada por TODOS", () => {
    expect(clinicaNoSegmento({ tipo: "PLANO", planos: ["SOLO"] }, onboarding)).toBe(false);
    expect(
      clinicaNoSegmento({ tipo: "STATUS_ASSINATURA", status: ["ACTIVE"] }, onboarding),
    ).toBe(false);
  });
});

describe("avisoNoAr — janela e estado", () => {
  const agora = new Date("2026-08-06T12:00:00.000Z");
  const publicado = { state: "PUBLICADO" as const };

  it("no ar quando publicado e dentro da janela", () => {
    expect(
      avisoNoAr(
        { ...publicado, startsAt: new Date("2026-08-01T00:00:00Z"), endsAt: null },
        agora,
      ),
    ).toBe(true);
  });

  it("agendado para o futuro não aparece antes de startsAt", () => {
    expect(
      avisoNoAr(
        { ...publicado, startsAt: new Date("2026-08-20T00:00:00Z"), endsAt: null },
        agora,
      ),
    ).toBe(false);
  });

  it("some depois de endsAt", () => {
    expect(
      avisoNoAr(
        {
          ...publicado,
          startsAt: new Date("2026-08-01T00:00:00Z"),
          endsAt: new Date("2026-08-05T00:00:00Z"),
        },
        agora,
      ),
    ).toBe(false);
  });

  it("endsAt é EXCLUSIVO: no instante exato do fim já saiu", () => {
    expect(
      avisoNoAr({ ...publicado, startsAt: new Date("2026-08-01T00:00:00Z"), endsAt: agora }, agora),
    ).toBe(false);
  });

  it("endsAt nulo vale indefinidamente", () => {
    expect(
      avisoNoAr(
        { ...publicado, startsAt: new Date("2020-01-01T00:00:00Z"), endsAt: null },
        agora,
      ),
    ).toBe(true);
  });

  it("rascunho e arquivado nunca estão no ar", () => {
    const janela = { startsAt: new Date("2026-08-01T00:00:00Z"), endsAt: null };
    expect(avisoNoAr({ state: "RASCUNHO", ...janela }, agora)).toBe(false);
    expect(avisoNoAr({ state: "ARQUIVADO", ...janela }, agora)).toBe(false);
  });
});

describe("ListAnnouncementsSchema — a URL é digitada à mão", () => {
  it("tudo ausente cai no padrão", () => {
    const r = ListAnnouncementsSchema.parse({});
    expect(r).toMatchObject({ q: "", state: null, kind: null, ord: "recentes", page: 1 });
  });

  it("recusa página zero e negativa", () => {
    expect(ListAnnouncementsSchema.safeParse({ page: 0 }).success).toBe(false);
    expect(ListAnnouncementsSchema.safeParse({ page: -3 }).success).toBe(false);
  });

  it("recusa ordenação que o servidor não sabe traduzir", () => {
    expect(ListAnnouncementsSchema.safeParse({ ord: "aleatorio" }).success).toBe(false);
  });
});
