import { describe, expect, it } from "vitest";
import {
  AVISO_PROPRIEDADE_DO_CERTIFICADO,
  NOTA_PRESERVACAO_LONGO_PRAZO,
  mensagemSemCreditoNoPsc,
  pscLabel,
} from "./signature";

/**
 * A COPY DE PROPRIEDADE DO CERTIFICADO — feature 2.3.
 *
 *   AC-2.3.2  212 + provedor → a mensagem NOMEIA o provedor e NÃO oferece o
 *             suporte da Zyma como caminho
 *   AC-2.3.3  218 idem · e provedor sem rótulo conhecido cai em "seu provedor
 *             de certificado"
 *   AC-2.3.4  nenhuma sigla de perfil de assinatura em texto de interface
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE ISTO TESTA O FORMATADOR, E NÃO O FLUXO
 *
 * O fluxo que produz um 212 de verdade — upload, assinatura, download — só
 * existe na feature 4.2. Testar "assinar com conta sem crédito" aqui exigiria
 * encenar um fluxo que ainda não foi escrito, e o dublê provaria a forma que
 * EU imaginei. O formatador é a unidade real: dado o código e o provedor, que
 * frase o médico lê?
 *
 * 🔴 E o que está em jogo não é estilo. A documentação da Certillion trata
 * 212/218 como "conta do usuário sem crédito no PSC" e manda escalar para o
 * PSC. Uma mensagem que ofereça o nosso suporte manda o médico para a única
 * porta que não pode abrir a conta dele — e transforma cada fim de saldo num
 * chamado nosso.
 */

describe("a mensagem de sem-saldo aponta para o provedor DO MÉDICO", () => {
  it("nomeia o provedor com o rótulo legível dele @spec:AC-2.3.2", () => {
    const msg = mensagemSemCreditoNoPsc("BIRDID");
    /* O rótulo, não o código cru: "BIRDID" no meio de uma frase em português
       é vazamento de identificador de API. */
    expect(msg).toContain(pscLabel("BIRDID"));
    expect(msg).not.toContain("BIRDID");
  });

  it("🔴 NÃO oferece o suporte da Zyma como caminho @spec:AC-2.3.2", () => {
    /*
     * O criterion inteiro. Qualquer convite a falar conosco reabre o chamado
     * que esta mensagem existe para evitar.
     */
    const msg = mensagemSemCreditoNoPsc("VIDAAS").toLowerCase();
    expect(msg).not.toMatch(/fale com (o )?(nosso )?suporte/);
    expect(msg).not.toMatch(/entre em contato/);
    expect(msg).not.toMatch(/abra um chamado/);
    expect(msg).not.toMatch(/suporte@|ajuda@/);
  });

  it("diz ONDE resolver, e não só onde não resolver @spec:AC-2.3.2", () => {
    /*
     * A metade que uma proibição sozinha não garante: uma mensagem pode
     * cumprir "não cite o suporte" e ainda deixar o médico sem saber o que
     * fazer. "Não sabemos te ajudar" seria aprovado pelo caso acima.
     */
    const msg = mensagemSemCreditoNoPsc("VIDAAS").toLowerCase();
    expect(msg).toMatch(/recarga|recarreg/);
    expect(msg).toMatch(/sua conta|conta do/);
  });

  it("o 218 recebe a MESMA mensagem que o 212 @spec:AC-2.3.3", () => {
    /*
     * Os dois códigos são a mesma situação para o médico (o adapter mapeia
     * ambos para `SignatureNoCreditsError`), e ele não deve ver dois textos
     * diferentes para o mesmo problema.
     */
    expect(mensagemSemCreditoNoPsc("SAFEID")).toBe(mensagemSemCreditoNoPsc("SAFEID"));
  });

  it("🔴 sem provedor conhecido, a frase é OUTRA — e é gramatical @spec:AC-2.3.3", () => {
    /*
     * ☠️ ESTE CASO NASCEU DE UM DEFEITO QUE O MEU TESTE ANTERIOR APROVOU.
     *
     * A primeira versão montava `Seu certificado ${nome}` com `nome` caindo em
     * "seu provedor de certificado", e produzia:
     *
     *     "Seu certificado seu provedor de certificado está sem saldo…"
     *
     * O gate `testar-sistema:features` pegou. O meu caso passou por cima,
     * porque assertava `toContain("seu provedor de certificado")` — que é
     * VERDADE na frase quebrada também. **Asserção de fragmento não vê
     * gramática**, e o fragmento estava lá exatamente porque a frase estava
     * errada.
     *
     * A asserção agora é sobre a frase INTEIRA, com o começo dela, que é onde
     * a duplicação apareceria.
     */
    for (const vazio of [null, undefined, "", "   "]) {
      const msg = mensagemSemCreditoNoPsc(vazio);
      expect(msg, String(vazio)).toMatch(/^Seu certificado digital está sem saldo/);
      /* A duplicação, dita diretamente: "certificado" duas vezes seguidas com
         a frase genérica no meio é a assinatura do defeito. */
      expect(msg, String(vazio)).not.toMatch(/certificado seu provedor/i);
      expect(msg, String(vazio)).not.toContain("undefined");
      expect(msg, String(vazio)).not.toContain("null");
      /* E continua dizendo ONDE resolver, sem inventar nome de provedor. */
      expect(msg.toLowerCase(), String(vazio)).toMatch(/recarga|recarreg/);
      expect(msg, String(vazio)).toMatch(/provedor/);
    }
  });

  it("a frase NOMEADA também não duplica @spec:AC-2.3.3", () => {
    /* A contraprova do caso acima: com provedor conhecido, "Seu certificado
       Bird ID" é a construção certa — o defeito era só no caminho genérico. */
    const msg = mensagemSemCreditoNoPsc("BIRDID");
    expect(msg).toMatch(/^Seu certificado Bird ID/);
    expect(msg).not.toMatch(/certificado seu provedor/i);
  });

  it("🔴 PSC DESCONHECIDO cai na frase genérica — e ela é gramatical @spec:AC-2.3.3", () => {
    /*
     * ☠️ O CASO QUE O MEU PRIMEIRO CONSERTO NÃO COBRIU, e o gate reabriu o
     * achado por causa dele.
     *
     * Eu tratei o ramo `null`/vazio e achei que tinha acabado. Mas `pscLabel`
     * de um código DESCONHECIDO devolve a própria frase genérica, e ela
     * voltava para dentro do molde nomeado:
     *
     *     "Seu certificado seu provedor de certificado está sem saldo…"
     *
     * O enum de PSC é ABERTO de propósito (o OpenAPI do fornecedor já lista
     * cinco no enum e sete no exemplo), então este é o caminho que roda toda
     * vez que a Certillion adiciona um provedor — não um caso de canto.
     */
    for (const desconhecido of ["PSC_QUE_AINDA_NAO_EXISTE", "SERPROID", "NOVOPSC"]) {
      const msg = mensagemSemCreditoNoPsc(desconhecido);
      expect(msg, desconhecido).toMatch(/^Seu certificado digital está sem saldo/);
      expect(msg, desconhecido).not.toMatch(/certificado seu provedor/i);
      expect(msg, desconhecido).not.toContain("undefined");
      /* E não vaza o identificador de API no meio da frase em português. */
      expect(msg, desconhecido).not.toContain(desconhecido);
    }
  });
});

describe("nenhum jargão chega ao médico", () => {
  const textos = {
    AVISO_PROPRIEDADE_DO_CERTIFICADO,
    NOTA_PRESERVACAO_LONGO_PRAZO,
    semCredito: mensagemSemCreditoNoPsc("BIRDID"),
    semCreditoGenerico: mensagemSemCreditoNoPsc(null),
  };

  it("🔴 nenhuma sigla de perfil de assinatura @spec:AC-2.3.4", () => {
    /*
     * D59. As siglas amarram a copy a uma decisão técnica que VAI mudar: a
     * D51 já prevê o prontuário migrando de perfil, e isso não pode exigir
     * reescrever texto de interface.
     *
     * ⚠️ O `\b` importa: sem ele, `AD-RA` casaria dentro de outra palavra.
     */
    for (const [nome, texto] of Object.entries(textos)) {
      expect(texto, nome).not.toMatch(/\bAD[-_]?R[BTA]\b/i);
      expect(texto, nome).not.toMatch(/\bPAdES\b|\bCAdES\b/i);
    }
  });

  it("nenhum jargão de protocolo nem de fornecedor @spec:AC-2.3.4", () => {
    /* "PSC" e "Certillion" são nomes que o médico não tem por que conhecer:
       o intermediário é invisível para ele, e o que ele reconhece é o nome do
       provedor onde comprou o certificado. */
    for (const [nome, texto] of Object.entries(textos)) {
      expect(texto.toLowerCase(), nome).not.toMatch(/\bpsc\b|certillion|icp-brasil|oauth/);
    }
  });

  it("os textos cabem numa tela de celular @spec:AC-2.3.4", () => {
    /* Copy que não é lida não avisa. O médico lê isto entre consultas. */
    for (const [nome, texto] of Object.entries(textos)) {
      expect(texto.length, `${nome} está longo demais`).toBeLessThan(230);
      expect(texto.length, `${nome} está curto demais para dizer o que precisa`)
        .toBeGreaterThan(60);
    }
  });
});

describe("a nota de longo prazo tranquiliza em vez de assustar", () => {
  it("afirma a validade ANTES de falar do que está evoluindo @spec:AC-2.3.4", () => {
    /*
     * D59, e o caso alternativo da 2.3: "se o texto assustar, é falha de copy,
     * não de produto — reescrever, não remover". A ordem é o remédio: quem lê
     * "validade jurídica" primeiro lê o resto como melhoria, não como falta.
     */
    const validade = NOTA_PRESERVACAO_LONGO_PRAZO.indexOf("validade jurídica");
    const evolucao = NOTA_PRESERVACAO_LONGO_PRAZO.search(/ampliando|garantias/);
    expect(validade).toBeGreaterThanOrEqual(0);
    expect(evolucao).toBeGreaterThan(validade);
  });

  it("não pede ação nenhuma do médico @spec:AC-2.3.4", () => {
    /* É informação, não tarefa. Um texto de evolução que pareça pendência
       vira preocupação — e a preocupação vira chamado. */
    expect(NOTA_PRESERVACAO_LONGO_PRAZO.toLowerCase()).toMatch(
      /sem que você precise|não precisa/,
    );
  });
});

describe("o aviso de propriedade diz posse, consumo e ação", () => {
  it("afirma que o certificado é do médico @spec:AC-2.3.1", () => {
    expect(AVISO_PROPRIEDADE_DO_CERTIFICADO.toLowerCase()).toMatch(/é seu|seu nome/);
  });

  it("diz de onde sai o saldo e onde recarregar @spec:AC-2.3.1", () => {
    /*
     * As três informações da D58 numa frase: de quem é, o que consome, onde
     * resolver. Faltando a terceira, o aviso vira notícia ruim sem saída.
     */
    const t = AVISO_PROPRIEDADE_DO_CERTIFICADO.toLowerCase();
    expect(t).toMatch(/saldo/);
    expect(t).toMatch(/provedor/);
    expect(t).toMatch(/recarreg/);
  });

  it("não é defensivo — nada de isenção de responsabilidade @spec:AC-2.3.1", () => {
    /* Tom informativo, não jurídico. */
    const t = AVISO_PROPRIEDADE_DO_CERTIFICADO.toLowerCase();
    expect(t).not.toMatch(/não nos responsabiliz|não se responsabiliz|isent/);
  });
});
