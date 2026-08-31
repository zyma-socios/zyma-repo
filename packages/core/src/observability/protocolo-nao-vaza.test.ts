import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { baseSentryOptions, scrubSentryEvent, scrubSentrySpan } from "./sentry-options";
import { scrubText } from "./scrub";

/**
 * O PROTOCOLO DE VERIFICAÇÃO NÃO SAI PARA O SENTRY — **B430**.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE ARQUIVO EXISTE, E POR QUE ELE COBRE DOZE CAMPOS
 *
 * O gate `verificar-seguranca:full` mediu isto três vezes e **corrigiu o próprio
 * número duas vezes**: reportou 2 canais na 1ª rodada, 4 na 2ª e **12** na 3ª.
 * A conclusão dele, e a razão da forma deste teste:
 *
 *   *"o conserto que propus cobre 4 dos 12 — porque `SPAN_URL_ATTRS` os manda
 *   para o `stripQuery`. Não cobre `transaction`, `span.description`,
 *   `next.route`, `exception`, `breadcrumbs`, `message` e `tags`: esses passam
 *   por `scrubText`, que não tem padrão que reconheça 26 caracteres de base32
 *   Crockford. A regra tem de nascer NO `scrubText`."*
 *
 * 🔴 A gravidade vem de a rota `/verificar/{protocolo}` ser PÚBLICA e ANÔNIMA
 * com uma defesa só: a POSSE do protocolo. O próprio `withVerificationProtocol`
 * diz "é a entropia ou nada", porque rate limit em memória não vale em
 * serverless. Quem abre a URL vazada vê tipo do documento, iniciais do paciente,
 * médico com CRM/UF e data — sobre pessoa identificável.
 *
 * ⚠️ Este teste enumera os DOZE campos de propósito, em vez de testar
 * `scrubText` isolado. Travar só o `scrubText` provaria a função e deixaria
 * livre quem a CHAMA — e foi exatamente assim que oito dos doze escaparam da
 * primeira proposta de conserto.
 */

/** Forma real do gerador: 26 caracteres do alfabeto Crockford. */
const PROTOCOLO = "Q11YTJTKCBH0G41PAM56C7RB3F";
const URL_COM_PROTOCOLO = `https://app.zyma.com.br/verificar/${PROTOCOLO}`;

describe("o protocolo não vaza para o Sentry", () => {
  it("🔴 os 8 campos do EVENTO que passam por scrubText", () => {
    const limpo = scrubSentryEvent({
      message: `documento ${PROTOCOLO} nao encontrado`,
      transaction: `/verificar/${PROTOCOLO}`,
      request: {
        url: URL_COM_PROTOCOLO,
        headers: { referer: URL_COM_PROTOCOLO },
      },
      exception: {
        values: [{ value: `falha ao ler ${URL_COM_PROTOCOLO}` }],
      },
      breadcrumbs: [
        { message: `GET /verificar/${PROTOCOLO}` },
        { message: `db query for ${PROTOCOLO}` },
      ],
      tags: { rota: `/verificar/${PROTOCOLO}` },
    });

    const inteiro = JSON.stringify(limpo);
    expect(inteiro, "o protocolo saiu inteiro em algum campo do evento").not.toContain(PROTOCOLO);
    // E o rótulo entrou no lugar — prova que foi REDIGIDO, não que o campo sumiu.
    expect(inteiro).toContain("[protocolo]");
  });

  it("🔴 os 4 campos do SPAN", () => {
    const limpo = scrubSentrySpan({
      description: `GET /verificar/${PROTOCOLO}`,
      data: {
        "url.full": URL_COM_PROTOCOLO,
        "http.target": `/verificar/${PROTOCOLO}`,
        "next.route": `/verificar/${PROTOCOLO}`,
      },
    });
    expect(JSON.stringify(limpo), "o protocolo saiu inteiro no span").not.toContain(PROTOCOLO);
  });

  it("🔴 a regra nasce no scrubText, e não só no stripQuery", () => {
    /*
     * ☠️ A trava que separa o conserto certo do quase-certo. Se alguém mover o
     * padrão para dentro do `stripQuery` (que é onde o instinto manda, porque o
     * protocolo está numa URL), este caso reprova — e são os oito campos que
     * NÃO são URL que ficariam descobertos.
     */
    expect(scrubText(`o codigo e ${PROTOCOLO} ok`)).not.toContain(PROTOCOLO);
    expect(scrubText(`o codigo e ${PROTOCOLO} ok`)).toContain("[protocolo]");
  });

  it("🔴 e sai varrido pelo gancho que o SDK REALMENTE usa para a transação", () => {
    /*
     * ☠️ ACHADO V1 do gate `verificar-seguranca:full`, 4ª rodada — e é a metade
     * que faltava nesta suíte, não um caso a mais.
     *
     * Os dois casos acima chamam `scrubSentryEvent`/`scrubSentrySpan` DIRETO. Eles
     * provam que as funções redigem, e nada sobre qual função o SDK chama. O
     * envelope que o gate fotografou saindo com `/verificar/{protocolo}` é uma
     * **transação** — não passa por `beforeSend`, passa por `beforeSendTransaction`
     * e `beforeSendSpan`. Com essas duas trocadas por identidade, os dois casos
     * acima seguiam verdes, e o B430 estava reaberto.
     *
     * ✅ A propriedade: o protocolo entregue a cada SAÍDA de `baseSentryOptions`
     * sai redigido. A asserção não nomeia a função pendurada em cada gancho —
     * outra implementação correta passa, identidade reprova.
     */
    const opts = baseSentryOptions({});

    const daTransacao = opts.beforeSendTransaction({
      transaction: `/verificar/${PROTOCOLO}`,
      request: { url: URL_COM_PROTOCOLO, headers: { referer: URL_COM_PROTOCOLO } },
    });
    expect(
      JSON.stringify(daTransacao),
      "o protocolo saiu inteiro pelo gancho da TRANSAÇÃO",
    ).not.toContain(PROTOCOLO);

    const doSpan = opts.beforeSendSpan({
      description: `GET /verificar/${PROTOCOLO}`,
      data: { "http.target": `/verificar/${PROTOCOLO}` },
    });
    expect(JSON.stringify(doSpan), "o protocolo saiu inteiro pelo gancho do SPAN").not.toContain(
      PROTOCOLO,
    );

    const doErro = opts.beforeSend({ message: `documento ${PROTOCOLO} nao encontrado` });
    expect(JSON.stringify(doErro), "o protocolo saiu inteiro pelo gancho do ERRO").not.toContain(
      PROTOCOLO,
    );
  });

  it("não redige texto comum que só parece protocolo", () => {
    // O contra-caso: sem ele, "redige tudo" passaria nos três acima.
    for (const inocente of [
      "RECEITA",
      "ABC123",
      "Dipirona 500mg de 6 em 6 horas",
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4", // sha-1, minúsculo
    ]) {
      expect(scrubText(inocente)).toBe(inocente);
    }
  });

  it("⚠️ NÃO cobre o token do /p/{token} — é outro formato, conserto irmão", () => {
    /*
     * Registrado como limitação MEDIDA, não como esquecimento: o gate apontou
     * que a mesma porta existe no portal do paciente, e o token de lá tem outra
     * forma. Este caso documenta a fronteira para quem vier depois.
     *
     * ☠️ ACHADO V4 do gate, 4ª rodada: A FIXTURE TINHA A FORMA ERRADA. Era um
     * literal de 32 hex, e o produto emite `randomBytes(16).toString("base64url")`
     * — 22 caracteres de outro alfabeto (`lib/actions/share.ts`). O caso passava,
     * mas documentava uma fronteira sobre um objeto que o produto NÃO produz:
     * quem viesse fechar o conserto irmão miraria no alvo errado.
     *
     * ⚠️ Bytes fixos, codificação REAL. O que precisa ser verdadeiro aqui é a
     * FORMA, não a aleatoriedade — e sortear o valor a cada execução tornaria
     * esta trava um dado de loteria (`-sk_XXXXXXXX` cai no padrão `[chave]`).
     * O comprimento é aferido contra o gerador de verdade, nunca contra o
     * número 22 escrito à mão: se a forma do produto mudar, isto acompanha.
     */
    const tokenDoPortal = Buffer.from("8f14e45fceea167a5a36dedd4bea2543", "hex").toString(
      "base64url",
    );
    expect(tokenDoPortal, "a fixture perdeu a forma do token do produto").toMatch(
      /^[A-Za-z0-9_-]+$/,
    );
    expect(tokenDoPortal).toHaveLength(randomBytes(16).toString("base64url").length);

    expect(scrubText(tokenDoPortal)).toBe(tokenDoPortal);
  });
});
