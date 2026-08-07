import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { supportReplyEmail, supportTicketOpenedEmail } from "./templates";

/**
 * O QUE OS E-MAILS DE SUPORTE NÃO CARREGAM, E PARA ONDE CADA LINK APONTA.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE ESTE ARQUIVO NASCEU NO GATE `testar-sistema:falhas` DO SPRINT 3
 *
 * Os templates MUDARAM DE CASA neste sprint (`apps/web/lib/email-templates.ts`
 * → aqui) e o `supportTicketOpenedEmail` GANHOU UM LINK. As duas coisas
 * entraram sem uma única trava do lado de cá: a suíte que existia
 * (`apps/web/test/support-reply-email.test.ts`) cobre só o `supportReplyEmail`,
 * e nada em lugar nenhum exercitava o template interno.
 *
 * Duas regras estão sendo protegidas, e nenhuma é de layout:
 *
 *   1. NEM CORPO NEM ASSUNTO viajam por e-mail, nos DOIS templates, nem no
 *      `html` nem no `text`. Os dois são texto livre do usuário e podem conter
 *      dado de paciente apesar do aviso na tela — e-mail é o canal menos
 *      controlado que existe. Quem for incluir "um trechinho para dar contexto"
 *      encontra este arquivo vermelho.
 *   2. O LINK DO E-MAIL INTERNO vai para o PAINEL (`ADMIN_BASE_URL`, porta
 *      3002), NUNCA para o app da clínica (`NEXT_PUBLIC_APP_URL`, porta 3000).
 *      São apps diferentes, com instâncias de auth diferentes: montado com a
 *      env errada o botão leva o time da Zyma para a tela do CLIENTE, e o
 *      sintoma que chega é "o e-mail interno está quebrado", não "a env está
 *      errada". A troca das duas envs é uma linha de diff e nenhum tipo a pega.
 */

const APP_URL = "https://app.zyma.test";
const ADMIN_URL = "https://painel.zyma.test";

/** Texto livre do usuário: os dois campos que NUNCA podem sair por e-mail. */
const ASSUNTO_DO_CHAMADO = "Não consigo abrir o prontuário de Maria Aparecida";
const CORPO_DO_CHAMADO =
  "A paciente Maria Aparecida da Silva, CPF 123.456.789-00, não abre no sistema.";

const envAnterior = {
  app: process.env.NEXT_PUBLIC_APP_URL,
  admin: process.env.ADMIN_BASE_URL,
};

beforeEach(() => {
  process.env.NEXT_PUBLIC_APP_URL = APP_URL;
  process.env.ADMIN_BASE_URL = ADMIN_URL;
});

afterEach(() => {
  process.env.NEXT_PUBLIC_APP_URL = envAnterior.app;
  process.env.ADMIN_BASE_URL = envAnterior.admin;
});

/**
 * Extrai os destinos de `href` do HTML.
 *
 * A conferência é pelo LINK, e não por "o HTML contém a URL do app": o
 * cabeçalho branded busca o logo em `NEXT_PUBLIC_APP_URL` (é um PNG público, e
 * é o mesmo shell dos quatro e-mails). Um `not.toContain(APP_URL)` cru ficaria
 * vermelho por causa da imagem e esconderia a pergunta que importa — para onde
 * o BOTÃO leva.
 */
function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1] as string);
}

describe("supportTicketOpenedEmail — o aviso INTERNO de chamado aberto", () => {
  const email = () =>
    supportTicketOpenedEmail({
      ticketId: "tkt_abc123",
      category: "PROBLEMA",
      clinicName: "Clínica Bem Viver",
    });

  it("não transporta o assunto nem o corpo escritos pela clínica", () => {
    const { text, html, subject } = email();
    for (const parte of [text, html, subject]) {
      expect(parte).not.toContain(ASSUNTO_DO_CHAMADO);
      expect(parte).not.toContain(CORPO_DO_CHAMADO);
      expect(parte).not.toContain("Maria Aparecida");
      expect(parte).not.toContain("123.456.789-00");
    }
  });

  /** O que ele PODE levar: enum de categoria, nome da clínica e o id opaco. */
  it("leva categoria, clínica e o id do chamado — e nada de texto livre", () => {
    const { text, subject } = email();
    expect(text).toContain("problema");
    expect(text).toContain("Clínica Bem Viver");
    expect(text).toContain("tkt_abc123");
    expect(subject).toBe("Novo chamado de problema — Clínica Bem Viver");
  });

  /* ── O LINK: painel, nunca o app da clínica ─────────────────────────────── */

  it("o botão aponta para o PAINEL (ADMIN_BASE_URL), no html e no text", () => {
    const { text, html } = email();
    const destino = `${ADMIN_URL}/suporte/tkt_abc123`;
    expect(text).toContain(destino);
    expect(hrefs(html)).toContain(destino);
  });

  it("NENHUM link do e-mail interno leva ao app da clínica", () => {
    const { text, html } = email();
    for (const link of hrefs(html)) {
      expect(link.startsWith(APP_URL)).toBe(false);
    }
    expect(text).not.toContain(APP_URL);
    // E o caminho `/suporte/...` do app da clínica em particular: é ele que
    // existe nos DOIS apps e por isso é o engano plausível.
    expect(text).not.toContain(`${APP_URL}/suporte`);
    expect(html).not.toContain(`${APP_URL}/suporte`);
  });

  /**
   * SEM A ENV o link continua NÃO sendo o do app.
   *
   * É o caso que um `??` mal colocado produziria em silêncio: cair no
   * `appBaseUrl()` como fallback daria um link plausível para a tela errada. O
   * fallback correto é a porta de dev do painel — visivelmente errado em
   * produção, que é o defeito barulhento, não o calado.
   */
  it("sem ADMIN_BASE_URL cai em localhost:3002, e não no app da clínica", () => {
    delete process.env.ADMIN_BASE_URL;
    const { text, html } = email();
    const destino = "http://localhost:3002/suporte/tkt_abc123";
    expect(text).toContain(destino);
    expect(hrefs(html)).toContain(destino);
    for (const link of hrefs(html)) {
      expect(link.startsWith(APP_URL)).toBe(false);
    }
  });

  /** Com as DUAS envs ausentes, o painel ainda é 3002 e o app ainda é 3000. */
  it("sem env nenhuma, as duas portas de dev continuam distintas", () => {
    delete process.env.ADMIN_BASE_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    const { text } = email();
    expect(text).toContain("http://localhost:3002/suporte/tkt_abc123");
    expect(text).not.toContain("http://localhost:3000/suporte");
  });

  it("escapa o nome da clínica e o id antes de interpolar no HTML", () => {
    const { html } = supportTicketOpenedEmail({
      ticketId: "tkt_<img src=x>",
      category: "DUVIDA",
      clinicName: '<script>alert("x")</script>',
    });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("funciona sem nome de clínica (o assunto não fica com traço solto)", () => {
    const { subject, text } = supportTicketOpenedEmail({
      ticketId: "tkt_9",
      category: "COBRANCA",
      clinicName: null,
    });
    expect(subject).toBe("Novo chamado de cobrança");
    expect(text).toContain("Uma clínica abriu um chamado");
  });
});

/**
 * O ESPELHO: o e-mail do CLIENTE vai para o app da clínica, nunca para o
 * painel. As duas asserções juntas são o que impede a troca silenciosa das
 * envs — uma sozinha passaria com os dois templates apontando para o mesmo
 * lugar.
 */
describe("supportReplyEmail — o aviso para a CLÍNICA", () => {
  it("o link vai para o app da clínica, e nenhum leva ao painel", () => {
    const { text, html } = supportReplyEmail({
      ticketId: "tkt_abc123",
      category: "PROBLEMA",
      clinicName: "Clínica Bem Viver",
    });
    const destino = `${APP_URL}/suporte/tkt_abc123`;
    expect(text).toContain(destino);
    expect(hrefs(html)).toContain(destino);
    for (const link of hrefs(html)) {
      expect(link.startsWith(ADMIN_URL)).toBe(false);
    }
    expect(text).not.toContain(ADMIN_URL);
  });

  it("não transporta assunto nem corpo do chamado", () => {
    const { text, html, subject } = supportReplyEmail({
      ticketId: "tkt_abc123",
      category: "PROBLEMA",
      clinicName: "Clínica Bem Viver",
    });
    for (const parte of [text, html, subject]) {
      expect(parte).not.toContain(ASSUNTO_DO_CHAMADO);
      expect(parte).not.toContain(CORPO_DO_CHAMADO);
      expect(parte).not.toContain("Maria Aparecida");
    }
  });
});
