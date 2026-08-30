// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TooltipProvider } from "@repo/ui/tooltip";
import {
  SIGNATURE_CALLBACK_ERRORS,
  SIGNATURE_CALLBACK_ERROR_MESSAGE,
  signatureCallbackErrorMessage,
} from "@repo/contracts";

/* Os dois componentes chamam `useRouter().refresh()` depois de assinar. Sem
   o dublê, o render morre com "invariant expected app router to be mounted" —
   erro sobre a bancada, não sobre o produto. */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  usePathname: () => "/encontros/enc_1/revisao",
  useSearchParams: () => new URLSearchParams(),
}));

/**
 * O PAINEL DE CONEXÃO DO CERTIFICADO — feature 2.2.
 *
 *   AC-2.2.1  com o mock, as TRÊS superfícies avisam que é teste
 *   AC-2.2.2  os motivos de falha do callback chegam ao médico
 *   AC-2.2.3  documento assinado por mock segue marcado após trocar o adapter
 *   AC-2.2.4  select vem da API, com o FALLBACK exercitado
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O QUE ESTE ARQUIVO **NÃO** PROVA, e está escrito para ninguém ler demais
 *
 * O jsdom não decide o que é do navegador. Foco, visibilidade e a geometria a
 * 375px divergem dele — e divergem para o lado que CONCORDA com o código
 * bugado. O AC-2.2.5 (375px + acessibilidade) é medido na bancada de estilo
 * compilado e pelo gate, não aqui.
 */

/**
 * Abre o diálogo de conexão.
 *
 * ⚠️ `apps/web` não tem `@testing-library/user-event`. Aqui o `fireEvent.click`
 * BASTA porque o gatilho é um `onClick` de React comum (`setConnectOpen(true)`)
 * e não um `Dialog.Trigger` do Radix — este último abriria no `pointerdown`,
 * que o `click` sozinho não dispara.
 */
async function abrirDialogo() {
  fireEvent.click(screen.getByRole("button", { name: /conectar certificado/i }));
  return waitFor(() => screen.getByRole("dialog"));
}

const documentoAssinadoPorMock = {
  id: "doc_1",
  createdAtISO: "2026-08-25T12:00:00.000Z",
  kind: "RECEITA" as const,
  title: "Receita simples",
  patientId: "pac_1",
  patientName: "Maria",
  issuerName: "Dr. Fulano",
  sessionId: null,
  signed: true,
  signatureAdapter: "mock",
};

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

/* ── AC-2.2.2 — os motivos chegam ao médico ───────────────────────────── */

describe("os motivos de falha do callback viram texto", () => {
  it("🔴 TODOS os motivos que a rota emite têm tradução @spec:AC-2.2.2", async () => {
    /*
     * ☠️ ESTE CASO NASCEU DE UMA DIVERGÊNCIA REAL: a SPEC contava CINCO
     * motivos, a rota tinha SEIS (`code_ausente` nunca entrou na conta) e o
     * `verifier_ausente` da 2.1 faria SETE. O dono decidiu em 25/08/2026
     * pelos sete, com a SPEC corrigida.
     *
     * A asserção lê os motivos do ARQUIVO DA ROTA — não de uma lista que eu
     * escrevi aqui. Uma lista minha concordaria com a minha crença; o arquivo
     * é fonte independente, e um `fail("motivo_novo")` acrescentado amanhã sem
     * texto reprova este caso.
     */
    /* ⚠️ Caminho a partir do `cwd` e NÃO `new URL(..., import.meta.url)`: sob
       jsdom o `import.meta.url` não é `file:` e o `readFile` recusa. */
    const [fs, path] = await Promise.all([
      import("node:fs/promises"),
      import("node:path"),
    ]);
    const fonte = await fs.readFile(
      path.join(process.cwd(), "app/api/assinatura/callback/route.ts"),
      "utf8",
    );
    const naRota = [...fonte.matchAll(/fail\("([a-z_]+)"\)/g)].map((m) => m[1]!);

    expect(naRota.length).toBeGreaterThan(0);
    for (const motivo of naRota) {
      expect(
        (SIGNATURE_CALLBACK_ERRORS as readonly string[]).includes(motivo),
        `o motivo "${motivo}" é emitido pela rota mas não tem tradução`,
      ).toBe(true);
    }
    /* E na direção contrária: nenhum motivo declarado que a rota não emita —
       texto morto envelhece sem ninguém notar. */
    for (const declarado of SIGNATURE_CALLBACK_ERRORS) {
      expect(naRota, `"${declarado}" está declarado mas nenhum fail() o emite`).toContain(
        declarado,
      );
    }
  });

  it("são OITO, e `code_ausente` é um deles @spec:AC-2.2.2", async () => {
    /*
     * A contagem explícita, porque foi ela que estava errada na SPEC (que
     * dizia 5, depois 6). Chegou a 7 com o `verifier_ausente` da 2.1 e a 8
     * com o `janela_vencida` do achado A16.
     *
     * ⚠️ Este número vai mudar de novo, e tudo bem: o caso acima confere os
     * motivos contra o ARQUIVO DA ROTA nos dois sentidos, então é ele que
     * pega motivo novo sem texto. Este aqui só documenta a contagem viva.
     */
    expect(SIGNATURE_CALLBACK_ERRORS).toHaveLength(8);
    expect(SIGNATURE_CALLBACK_ERRORS).toContain("code_ausente");
    expect(SIGNATURE_CALLBACK_ERRORS).toContain("verifier_ausente");
    expect(SIGNATURE_CALLBACK_ERRORS).toContain("janela_vencida");
  });

  it("nenhum texto vaza jargão de protocolo @spec:AC-2.2.2", async () => {
    /* `state`, `PKCE` e `code_verifier` não são coisas sobre as quais o
       médico possa agir. Jargão aqui transforma "tente de novo" em chamado. */
    for (const [motivo, texto] of Object.entries(SIGNATURE_CALLBACK_ERROR_MESSAGE)) {
      expect(texto.toLowerCase(), motivo).not.toMatch(/\bstate\b|pkce|code_verifier|oauth/);
      expect(texto.length, `${motivo} está longo demais`).toBeLessThan(200);
    }
  });

  it("motivo desconhecido devolve null, nunca o texto cru da URL @spec:AC-2.2.2", async () => {
    /*
     * 🔴 É uma trava de SEGURANÇA, não de estilo: ecoar `?motivo=` na página
     * seria conteúdo controlado pelo cliente renderizado como se fosse nosso.
     */
    expect(signatureCallbackErrorMessage("<script>alert(1)</script>")).toBeNull();
    expect(signatureCallbackErrorMessage("motivo_inventado")).toBeNull();
    expect(signatureCallbackErrorMessage(undefined)).toBeNull();
    expect(signatureCallbackErrorMessage(42)).toBeNull();
    /* E o caminho feliz continua funcionando. */
    expect(signatureCallbackErrorMessage("verifier_ausente")).toBeTruthy();
  });
});

/* ── AC-2.2.1 / AC-2.2.4 — o painel ───────────────────────────────────── */

async function montarPainel(props: Record<string, unknown> = {}) {
  vi.doMock("@/lib/actions/signature", () => ({
    startSignatureAuth: vi.fn(async () => ({ ok: true, data: { url: "https://psc/x" } })),
    signDocument: vi.fn(),
    signProntuario: vi.fn(),
  }));
  vi.doMock("@/lib/actions/profile", () => ({ updateMyCrm: vi.fn() }));
  const { SignaturePanel } = await import("@/components/scribe/signature-panel");
  return render(
    <SignaturePanel
      sessionId="enc_1"
      entry={null}
      documents={[]}
      connected={false}
      provider={null}
      expiresAtISO={null}
      hasCrm
      pscs={{ providers: ["VIDAAS", "BIRDID"], aoVivo: true }}
      modoTeste={false}
      {...props}
    />,
  );
}

describe("o aviso de modo teste — superfície 1 de 3: o painel", () => {
  it("com modoTeste, o painel avisa que não tem validade @spec:AC-2.2.1", async () => {
    await montarPainel({ modoTeste: true });
    expect(screen.getAllByText(/modo de teste/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/validade jurídica/i).length).toBeGreaterThan(0);
  });

  it("sem modoTeste, o painel NÃO avisa @spec:AC-2.2.1", async () => {
    /* A contraprova. Sem ela, "avisa" passaria num componente que avisa
       SEMPRE — e um aviso permanente é um aviso que ninguém lê. */
    await montarPainel({ modoTeste: false });
    expect(screen.queryByText(/modo de teste/i)).toBeNull();
  });
});

describe("o seletor de provedor vem da API, e o fallback é de verdade", () => {
  it("a lista viva popula o select @spec:AC-2.2.4", async () => {
    await montarPainel({ pscs: { providers: ["SAFEID", "NEOID"], aoVivo: true } });
    const dialogo = await abrirDialogo();
    /* Os rótulos vêm de `pscLabel`, que é função — PSC novo nunca vira
       `undefined` no meio da lista. */
    expect(within(dialogo).getByText(/SafeID/i)).toBeTruthy();
    /* E o que NÃO está na lista viva não aparece. */
    expect(within(dialogo).queryByText(/VIDaaS/i)).toBeNull();
  });

  it("🔴 o FALLBACK avisa que a lista está offline @spec:AC-2.2.4", async () => {
    /*
     * O caso alternativo da 2.2: `/psc-info` fora do ar não pode travar o
     * formulário. O aviso é discreto porque o médico não pode resolver isso —
     * mas tem de existir, senão "meu provedor sumiu" vira chamado.
     */
    await montarPainel({ pscs: { providers: ["VIDAAS"], aoVivo: false } });
    const dialogo = await abrirDialogo();
    expect(within(dialogo).getByText(/lista offline/i)).toBeTruthy();
    /* E o formulário SEGUE utilizável — é a metade que importa. */
    expect(
      within(dialogo).getByRole("button", { name: /continuar no provedor/i }),
    ).toBeTruthy();
  });

  it("🔴 PSC DESCONHECIDO vira opção DISTINGUÍVEL, não a frase genérica @spec:AC-2.2.4", async () => {
    /*
     * Achado A5 do gate `testar-sistema:features`: com `pscLabel` no select,
     * dois PSCs novos viravam a MESMA opção — medido:
     * `["VIDaaS (Valid)", "seu provedor de certificado", "seu provedor de
     * certificado"]`. O médico não tinha como escolher o dele.
     *
     * "seu provedor de certificado" é a frase certa dentro de uma SENTENÇA e a
     * errada dentro de uma LISTA. Por isso existe `pscOptionLabel`.
     *
     * ⚠️ A fixture usa DOIS desconhecidos de propósito: com um só, a frase
     * genérica passaria — é a duplicação que denuncia.
     */
    await montarPainel({
      pscs: { providers: ["PSC_NOVO_A", "PSC_NOVO_B"], aoVivo: true },
    });
    const dialogo = await abrirDialogo();

    /*
     * ⚠️ A asserção é sobre o VALOR SELECIONADO (o gatilho), não sobre a lista
     * de opções: o Radix só monta o popup quando ele abre, e abrir popup em
     * jsdom é justamente o tipo de coisa que este repositório já aprendeu a
     * não confiar. O gatilho renderiza o rótulo do provedor escolhido pela
     * MESMA função da lista, então ele discrimina igual.
     *
     * Com `pscLabel` (o defeito), aqui apareceria "seu provedor de
     * certificado"; com `pscOptionLabel`, aparece o código, que distingue.
     */
    const gatilho = within(dialogo).getByRole("combobox", { name: /provedor/i });
    expect(gatilho.textContent).toContain("PSC_NOVO_A");
    expect(gatilho.textContent).not.toContain("seu provedor de certificado");
  });

  it("com a lista viva, o aviso de offline NÃO aparece @spec:AC-2.2.4", async () => {
    await montarPainel({ pscs: { providers: ["VIDAAS"], aoVivo: true } });
    const dialogo = await abrirDialogo();
    expect(within(dialogo).queryByText(/lista offline/i)).toBeNull();
  });
});

describe("a duração da sessão é escolhida, e a promessa é honesta", () => {
  it("as três durações são oferecidas, com 12 h pré-selecionada @spec:AC-2.2.4", async () => {
    await montarPainel();
    const dialogo = await abrirDialogo();
    /* 12 h é o dia de consultas — mas a escolha FICA, para quem atende meio
       período não carregar uma sessão de 12 h à toa. */
    expect(within(dialogo).getByText("12 horas")).toBeTruthy();
  });

  it("🔴 a duração ESCOLHIDA viaja da tela até a action @spec:AC-2.2.4", async () => {
    /*
     * ☠️ Achado B5 do reteste: a action É guardada — mas ela guarda o que
     * RECEBE. Quem escolhe é a tela, e a tela não tinha caso. Trocar
     * `lifetimeSec: duracao` por `43200` fixo deixava 1049 casos verdes.
     *
     * A SPEC nomeia o custo: *"a escolha FICA porque quem atende meio período
     * não deve carregar uma sessão de 12 h à toa"*. Com o defeito, quem escolhe
     * 1 h leva 12 h — uma credencial de assinatura viva 12× mais tempo do que
     * a pessoa pediu.
     *
     * ⚠️ O caso escolhe 1 h de propósito: é o valor MAIS distante do default,
     * então ele separa "a escolha viajou" de "a constante viajou".
     */
    const enviado: Record<string, unknown>[] = [];
    vi.doMock("@/lib/actions/signature", () => ({
      startSignatureAuth: async (input: Record<string, unknown>) => {
        enviado.push(input);
        return { ok: true, data: { url: "https://psc/x" } };
      },
      signDocument: vi.fn(),
      signProntuario: vi.fn(),
    }));
    vi.doMock("@/lib/actions/profile", () => ({ updateMyCrm: vi.fn() }));
    vi.stubGlobal("location", { href: "" });

    const { SignaturePanel } = await import("@/components/scribe/signature-panel");
    render(
      <SignaturePanel
        sessionId="enc_1"
        entry={null}
        documents={[]}
        connected={false}
        provider={null}
        expiresAtISO={null}
        hasCrm
        pscs={{ providers: ["VIDAAS"], aoVivo: true }}
        modoTeste={false}
      />,
    );
    const dialogo = await abrirDialogo();

    /*
     * Escolhe 1 hora. ⚠️ O Radix monta as opções num PORTAL, fora do nó do
     * diálogo — por isso a busca é no `screen` e não no `within(dialogo)`.
     */
    const seletor = within(dialogo).getByRole("combobox", { name: /duração/i });
    expect(seletor.textContent).toContain("12 horas");
    fireEvent.keyDown(seletor, { key: "Enter" });
    const umaHora = await screen.findByRole("option", { name: "1 hora" });
    fireEvent.click(umaHora);

    /* O gatilho passa a mostrar a escolha — se isto falhar, o problema é a
       bancada, e a asserção seguinte não significaria nada. */
    await waitFor(() => expect(seletor.textContent).toContain("1 hora"));

    fireEvent.click(screen.getByRole("button", { name: /continuar no provedor/i }));
    await waitFor(() => expect(enviado).toHaveLength(1));

    /* 🔴 A asserção que mata a `M1`: o que VIAJA é a escolha, não a constante. */
    expect(enviado[0]!.lifetimeSec).toBe(3600);
  });

  it("🔴 a tela NÃO promete a duração pedida @spec:AC-2.2.4", async () => {
    /*
     * R6: quem decide é o PSC. Um texto dizendo "sua sessão durará 12 horas"
     * seria mentira em todo provedor que conceda menos — e o SerproID
     * concede 15 minutos por padrão.
     */
    await montarPainel();
    const dialogo = await abrirDialogo();
    expect(within(dialogo).getByText(/pode conceder menos/i)).toBeTruthy();
  });

  it("conectado, mostra o horário REAL de expiração e o caminho de reconectar @spec:AC-2.2.4", async () => {
    /*
     * ⚠️ A fixture usa um horário que NÃO coincide com nenhuma das durações
     * ofertadas: se a tela estivesse renderizando a duração pedida em vez do
     * `expiresAt` gravado, a asserção falharia.
     */
    const expira = new Date("2026-08-25T14:37:00.000Z");
    await montarPainel({
      connected: true,
      provider: "BIRDID",
      expiresAtISO: expira.toISOString(),
    });

    expect(screen.getByText(/Bird ID/i)).toBeTruthy();
    expect(screen.getByText(/conectado até/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /reconectar/i })).toBeTruthy();
  });
});

describe("a sessão de 12 h atravessa a meia-noite, e a tela precisa dizer QUANDO", () => {
  it("🔴 expiração em OUTRO dia mostra a data, não só a hora @spec:AC-2.2.4", async () => {
    /*
     * Achado A12 do gate `testar-sistema:features`: "Conectado até 08:00" era
     * medido IDÊNTICO para hoje, amanhã e daqui a três dias.
     *
     * E o caso não é raro — é o PADRÃO: 12 h é a duração pré-selecionada, e
     * toda conexão feita depois do meio-dia vence no dia seguinte. "Conectado
     * até 08:00" às 15h de terça é uma frase que o médico lê como "já venceu".
     */
    const amanha = new Date();
    amanha.setDate(amanha.getDate() + 1);
    amanha.setHours(8, 0, 0, 0);

    await montarPainel({
      connected: true,
      provider: "BIRDID",
      expiresAtISO: amanha.toISOString(),
    });

    const linha = screen.getByText(/conectado até/i).closest("div")!;
    /* `d/MM` — a data precisa estar lá. */
    expect(linha.textContent).toMatch(/\d{1,2}\/\d{2}/);
  });

  it("expiração HOJE mostra só a hora — a contraprova @spec:AC-2.2.4", async () => {
    /*
     * Sem esta, "mostra a data" passaria num código que mostra data SEMPRE — e
     * "Conectado até 25/08 às 20:00" no mesmo dia é ruído que faz o médico
     * parar para conferir se é hoje mesmo.
     */
    const hoje = new Date();
    hoje.setHours(23, 30, 0, 0);

    await montarPainel({
      connected: true,
      provider: "BIRDID",
      expiresAtISO: hoje.toISOString(),
    });

    const linha = screen.getByText(/conectado até/i).closest("div")!;
    expect(linha.textContent).toMatch(/23:30/);
    expect(linha.textContent).not.toMatch(/\d{1,2}\/\d{2}/);
  });
});

/* ── AC-2.2.1 / AC-2.2.3 — a lista de documentos ──────────────────────── */

async function montarLista(rows: unknown[]) {
  vi.doMock("@/lib/actions/documents", () => ({
    getDocumentUrl: vi.fn(async () => ({ ok: true, data: { url: "https://x/y.pdf" } })),
  }));
  const { DocumentsList } = await import("@/components/documents/documents-list");
  /* A lista usa Tooltip do Radix, que exige o provider acima. No app ele vem
     do `app-shell`; aqui é a bancada que precisa fornecê-lo. */
  return render(
    <TooltipProvider>
      <DocumentsList documents={rows as never} variant="compact" />
    </TooltipProvider>,
  );
}

describe("o aviso de modo teste — superfície 2 de 3: a lista", () => {
  it("documento assinado por MOCK ganha a marca @spec:AC-2.2.1", async () => {
    await montarLista([documentoAssinadoPorMock]);
    expect(screen.getByText(/sem validade/i)).toBeTruthy();
  });

  it("🔴 a marca vem do BANCO, não da env — troca de adapter não a apaga @spec:AC-2.2.3", async () => {
    /*
     * O criterion inteiro. Simulo o dia seguinte à virada: a env agora é
     * `certillion`, e o documento do beta continua com `signatureAdapter:
     * "mock"` na linha. Se o badge lesse a env, o acervo inteiro do beta
     * passaria a parecer válido de um deploy para o outro — e quem
     * descobriria seria o farmacêutico.
     */
    vi.stubEnv("SIGNATURE_ADAPTER", "certillion");
    vi.stubEnv("CERTILLION_CLIENT_ID", "id");
    vi.stubEnv("CERTILLION_CLIENT_SECRET", "segredo");

    await montarLista([documentoAssinadoPorMock]);
    expect(screen.getByText(/sem validade/i)).toBeTruthy();

    vi.unstubAllEnvs();
  });

  it("documento assinado pela CERTILLION não ganha marca @spec:AC-2.2.3", async () => {
    await montarLista([{ ...documentoAssinadoPorMock, signatureAdapter: "certillion" }]);
    expect(screen.queryByText(/sem validade/i)).toBeNull();
  });

  it("documento ANTERIOR à migration (adapter nulo) não ganha marca @spec:AC-2.2.3", async () => {
    /*
     * `null` é "não sabemos", e marcar por suposição inverteria o erro: o
     * acervo pré-sprint-2 apareceria inteiro como teste. A D56 já trata esse
     * legado do mesmo jeito no protocolo de verificação.
     */
    await montarLista([{ ...documentoAssinadoPorMock, signatureAdapter: null }]);
    expect(screen.queryByText(/sem validade/i)).toBeNull();
  });
});

/* ── AC-2.2.1 — superfície 3 de 3: o download ─────────────────────────── */

describe("o aviso de modo teste — superfície 3 de 3: o download", () => {
  it("🔴 baixar documento de teste avisa ANTES de abrir o PDF @spec:AC-2.2.1", async () => {
    /*
     * O download é o momento em que o papel sai do sistema — o médico está
     * prestes a entregar ao paciente ou à farmácia, e é o último ponto em que
     * dá para dizer que aquilo não vale.
     */
    const avisos: { titulo: string; descricao?: string }[] = [];
    vi.doMock("sonner", () => ({
      toast: {
        error: () => {},
        success: () => {},
        warning: (titulo: string, opts?: { description?: string }) =>
          avisos.push({ titulo, descricao: opts?.description }),
      },
    }));
    /* `window.open` não existe de verdade no jsdom; sem o dublê o caso morre
       por "not implemented" DEPOIS de já ter feito o que interessa. */
    vi.stubGlobal("open", () => null);

    await montarLista([documentoAssinadoPorMock]);
    fireEvent.click(screen.getByRole("button", { name: /baixar/i }));

    await waitFor(() => expect(avisos).toHaveLength(1));
    expect(avisos[0]!.titulo).toMatch(/sem validade/i);
    expect(avisos[0]!.descricao).toMatch(/farmácia|paciente/i);
  });

  it("documento da Certillion baixa SEM aviso @spec:AC-2.2.1", async () => {
    /* A contraprova: aviso em todo download seria ruído, e ruído se ignora. */
    const avisos: unknown[] = [];
    vi.doMock("sonner", () => ({
      toast: { error: () => {}, success: () => {}, warning: () => avisos.push(1) },
    }));
    vi.stubGlobal("open", () => null);

    await montarLista([{ ...documentoAssinadoPorMock, signatureAdapter: "certillion" }]);
    fireEvent.click(screen.getByRole("button", { name: /baixar/i }));

    await waitFor(() => expect(screen.getByRole("button", { name: /baixar/i })).toBeTruthy());
    expect(avisos).toHaveLength(0);
  });
});

/* ── AC-2.3.1 / AC-2.3.4 — a copy no painel ───────────────────────────── */

describe("de quem é o certificado, dito antes de dar problema", () => {
  it("o aviso de propriedade aparece no DIÁLOGO de conexão @spec:AC-2.3.1", async () => {
    /*
     * D58. É o momento de PRIMEIRO CONTATO — não existe passo de certificado
     * no onboarding, e criar um está fora do escopo desta feature.
     */
    await montarPainel();
    const dialogo = await abrirDialogo();
    expect(within(dialogo).getByText(/o certificado é seu/i)).toBeTruthy();
    expect(within(dialogo).getByText(/recarrega na conta/i)).toBeTruthy();
  });

  it("e no PAINEL, quando conectado @spec:AC-2.3.1", async () => {
    /*
     * ⚠️ UMA linha somada à lista de definição da 2.2 — a 2.3 não
     * reimplementa aquela região. O caso confere que as duas coexistem: se
     * alguém reescrevesse o bloco, "Conectado até" sumiria.
     */
    await montarPainel({
      connected: true,
      provider: "BIRDID",
      expiresAtISO: "2026-08-25T14:37:00.000Z",
    });
    expect(screen.getByText(/franquia/i)).toBeTruthy();
    expect(screen.getByText(/do seu provedor/i)).toBeTruthy();
    /* A região da 2.2 continua de pé. */
    expect(screen.getByText(/conectado até/i)).toBeTruthy();
    /* E a nota da D59. */
    expect(screen.getByText(/validade jurídica/i)).toBeTruthy();
  });
});

describe("🔴 nenhuma sigla de perfil de assinatura na INTERFACE", () => {
  it("grep nos componentes de assinatura não acha AD-RB/AD-RT/AD-RA @spec:AC-2.3.4", async () => {
    /*
     * O criterion pede "verificável por grep nos componentes", e é isso que
     * este caso faz — sobre os ARQUIVOS, não sobre as constantes que eu
     * escrevi. A diferença importa: uma sigla digitada direto no JSX
     * escaparia de um teste que só olhasse `@repo/contracts`.
     *
     * ⚠️ Só o texto que o médico LÊ. Comentários de código citam as siglas de
     * propósito (a D51 vive neles), então eles são removidos antes do grep —
     * proibi-los ali empurraria a explicação para fora do arquivo, que é o
     * oposto do que este repositório quer.
     */
    const [fs, path] = await Promise.all([import("node:fs/promises"), import("node:path")]);
    const arquivos = [
      "components/scribe/signature-panel.tsx",
      "components/assinatura/aviso-modo-teste.tsx",
      "components/documents/documents-list.tsx",
    ];
    for (const rel of arquivos) {
      const bruto = await fs.readFile(path.join(process.cwd(), rel), "utf8");
      const semComentarios = bruto
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|[^:])\/\/.*$/gm, "$1");
      expect(semComentarios, rel).not.toMatch(/\bAD[-_]?R[BTA]\b/i);
      expect(semComentarios, rel).not.toMatch(/\bPAdES\b|\bCAdES\b/i);
    }
  });
});

describe("sessão que morre no meio da lista de documentos", () => {
  /**
   * Caso alternativo da 2.2, palavra por palavra: *"mensagem única com caminho
   * de reconectar, não um erro por documento"* — achado B4 do reteste.
   *
   * ⚠️ A metade discutível é a CONTAGEM de toasts: o médico clica documento a
   * documento, então é uma mensagem por AÇÃO, e lote não existe neste produto.
   * Não travo isso.
   *
   * ⛔ A metade que NÃO é discutível está aqui: sem `router.refresh()`, o
   * painel segue anunciando "Conectado até HH:mm" para uma sessão morta — o
   * caminho de reconectar na tela, e ao lado dele o produto dizendo que não é
   * preciso. O gate mediu `router.refresh(): 0×`.
   */
  async function montarComFalha(erro: string, code?: string) {
    const refreshes: number[] = [];
    vi.doMock("next/navigation", () => ({
      useRouter: () => ({
        refresh: () => refreshes.push(1),
        push: () => {},
        replace: () => {},
      }),
      usePathname: () => "/encontros/enc_1/revisao",
      useSearchParams: () => new URLSearchParams(),
    }));
    vi.doMock("@/lib/actions/signature", () => ({
      startSignatureAuth: vi.fn(),
      signDocument: async () => ({ ok: false, error: erro, ...(code ? { code } : {}) }),
      signProntuario: vi.fn(),
    }));
    vi.doMock("@/lib/actions/profile", () => ({ updateMyCrm: vi.fn() }));
    vi.doMock("sonner", () => ({
      toast: { error: () => {}, success: () => {}, warning: () => {} },
    }));

    const { SignaturePanel } = await import("@/components/scribe/signature-panel");
    render(
      <SignaturePanel
        sessionId="enc_1"
        entry={null}
        documents={[
          {
            id: "d1",
            kind: "RECEITA",
            title: "Receita",
            createdAtISO: "2026-08-29T17:42:00.000Z",
            status: "NAO_ASSINADO",
            signedAtISO: null,
          },
        ]}
        connected
        provider="BIRDID"
        expiresAtISO={new Date(Date.now() + 3600_000).toISOString()}
        hasCrm
        pscs={{ providers: ["BIRDID"], aoVivo: true }}
        modoTeste={false}
      />,
    );
    /* ⚠️ O nome acessível do botão de assinar um DOCUMENTO deixou de ser só
       "Assinar": desde 29/08/2026 ele carrega o rótulo do artefato, porque
       três botões com a mesma palavra na mesma lista são indistinguíveis por
       voz e cada um é uma assinatura cobrada. O que este helper quer é o botão
       do documento — não o do prontuário nem o do lote. */
    const [botao] = screen
      .getAllByRole("button", { name: /^assinar /i })
      .filter(
        (b) =>
          !/prontuário|selecionados/i.test(
            b.getAttribute("aria-label") ?? b.textContent ?? "",
          ),
      );
    fireEvent.click(botao!);
    return refreshes;
  }

  it("🔴 sessão expirada RECARREGA o painel — ele não pode seguir dizendo 'Conectado até' @spec:AC-2.2.4", async () => {
    /*
     * ⚠️ O caso passa o CÓDIGO, não só a frase — é o achado C1. O painel
     * decidia por regex e errava justamente a frase do caminho literal da
     * SPEC ("Conecte seu certificado digital antes de assinar."), que NÃO
     * casava com `conecte o certificado`.
     */
    const refreshes = await montarComFalha(
      "Conecte seu certificado digital antes de assinar.",
      "sessao_morta",
    );
    await waitFor(() => expect(refreshes.length).toBeGreaterThan(0));
  });

  it("falha do DOCUMENTO não recarrega — a conexão segue viva @spec:AC-2.2.4", async () => {
    /*
     * A contraprova, e ela é produto: um documento recusado pelo provedor
     * (711/712/713) não invalida a sessão. Recarregar ali só piscaria a tela
     * sem mudar nada — e um refresh a cada erro esconderia o toast.
     */
    const refreshes = await montarComFalha(
      "O serviço de assinatura recusou este documento. Gere o documento novamente.",
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(refreshes).toHaveLength(0);
  });
});
