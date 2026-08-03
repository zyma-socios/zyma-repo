import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { supportReplyEmail } from "@/lib/email-templates";

/**
 * AC da feature 4.3: "Revisão: o e-mail não contém o corpo da resposta".
 *
 * Vira TESTE em vez de revisão porque revisão passa uma vez e o template muda
 * depois. O que está sendo protegido não é o layout: é a regra de que PHI
 * possível não sai da aplicação por e-mail — o canal menos controlado que
 * existe. Quem incluir "um trechinho da resposta para dar contexto" no futuro
 * vai encontrar este arquivo vermelho.
 */

const APP_URL = "https://app.zyma.test";
const CORPO_DA_RESPOSTA =
  "Olá! Sobre a paciente Maria Aparecida da Silva, o exame de sangue dela já está anexado.";
const ASSUNTO_DO_CHAMADO = "Não consigo abrir o prontuário de Maria Aparecida";

describe("supportReplyEmail", () => {
  const anterior = process.env.NEXT_PUBLIC_APP_URL;
  beforeEach(() => {
    process.env.NEXT_PUBLIC_APP_URL = APP_URL;
  });
  afterEach(() => {
    process.env.NEXT_PUBLIC_APP_URL = anterior;
  });

  const email = () =>
    supportReplyEmail({
      ticketId: "tkt_123",
      category: "PROBLEMA",
      clinicName: "Clínica Bem Viver",
    });

  it("não transporta o corpo da resposta em nenhuma das versões", () => {
    const { text, html, subject } = email();
    for (const parte of [text, html, subject]) {
      expect(parte).not.toContain(CORPO_DA_RESPOSTA);
      expect(parte).not.toContain("Maria Aparecida");
    }
  });

  /**
   * Nem o ASSUNTO vai junto: ele também é texto livre do usuário, e o aviso da
   * tela não impede ninguém de escrever o nome do paciente ali.
   */
  it("não transporta o assunto escrito pelo usuário", () => {
    const { text, html, subject } = email();
    for (const parte of [text, html, subject]) {
      expect(parte).not.toContain(ASSUNTO_DO_CHAMADO);
    }
  });

  it("leva o aviso e o LINK para o chamado (é para isso que ele existe)", () => {
    const { text, html } = email();
    const url = `${APP_URL}/suporte/tkt_123`;
    expect(text).toContain(url);
    expect(html).toContain(url);
    expect(text).toContain("problema");
  });

  it("usa o layout branded compartilhado (mesmo shell dos outros e-mails)", () => {
    const { html, subject } = email();
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("/brand/zyma-logo-dark.png");
    expect(subject).toBe("O suporte da Zyma respondeu seu chamado");
  });

  it("funciona sem nome de clínica (autor sem organização resolvida)", () => {
    const semClinica = supportReplyEmail({
      ticketId: "tkt_9",
      category: "COBRANCA",
      clinicName: null,
    });
    expect(semClinica.text).toContain("cobrança");
    expect(semClinica.text).not.toContain("da clínica");
  });

  it("escapa o nome da clínica antes de interpolar no HTML", () => {
    const { html } = supportReplyEmail({
      ticketId: "tkt_9",
      category: "DUVIDA",
      clinicName: '<script>alert("x")</script>',
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
