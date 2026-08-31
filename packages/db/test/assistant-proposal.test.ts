import { describe, expect, it } from "vitest";
import {
  ASSISTANT_PROPOSAL_TTL_MINUTES,
  estadoVisivel,
  prazoDaProposta,
} from "../src/assistant-proposal";

/**
 * A EXPIRAÇÃO É DO RELÓGIO (SPEC-ASSISTENTE-IA Sprint 5, feature 5.1 — D104).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO É UMA FUNÇÃO PURA E NÃO UM JOB
 *
 * O `AC-5.1.2` diz que uma proposta com `expiresAt` no passado é EXPIRED **na
 * leitura**, mesmo que varredura nenhuma tenha rodado. A diferença não é
 * estética: a **B415** provou, no sprint 4, o que custa depender de agendador —
 * a purga falhava FECHADA sem `CRON_SECRET` e o silêncio era indistinguível do
 * sucesso. Uma proposta que só expirasse quando um cron passasse teria a mesma
 * doença, e aqui o sintoma é pior: a janela de 10 minutos que o cartão promete
 * ao usuário ficaria de pé por horas, e o clique tardio EXECUTARIA.
 *
 * Então a verdade sobre o prazo mora no `expiresAt` + no relógio de quem lê. O
 * índice `(state, expiresAt)` da migration existe para uma varredura FUTURA
 * carimbar o estado — otimização de armazenamento, nunca a fonte da verdade.
 *
 * ⚠️ Os casos abaixo passam `agora` explícito. Teste de tempo que usa o relógio
 * da máquina é teste que falha sozinho às 23h59 — e, pior aqui, é a
 * fixture-escrita-a-partir-da-crença de novo: se o valor esperado e o código
 * lessem o mesmo `Date.now()`, a asserção passaria por construção.
 */
describe("estado visível de uma proposta", () => {
  const AGORA = new Date("2026-08-23T14:00:00.000Z");
  const base = { state: "PENDING" as const, expiresAt: new Date("2026-08-23T14:10:00.000Z") };

  it("pendente com prazo no futuro continua PENDING @spec:AC-5.1.2", () => {
    expect(estadoVisivel(base, AGORA)).toBe("PENDING");
  });

  it("☠️ pendente com prazo no passado é EXPIRED sem varredura nenhuma ter rodado @spec:AC-5.1.2", () => {
    const vencida = { ...base, expiresAt: new Date("2026-08-23T13:59:59.999Z") };
    /*
     * O estado GRAVADO continua 'PENDING' — ninguém passou por lá. É a leitura
     * que decide, e é isso que faz o clique tardio não executar.
     */
    expect(vencida.state).toBe("PENDING");
    expect(estadoVisivel(vencida, AGORA)).toBe("EXPIRED");
  });

  it("a borda exata: prazo IGUAL a agora já venceu @spec:AC-5.1.2", () => {
    /*
     * `expiresAt` é o instante em que o prazo ACABA, não o último em que ele
     * vale. Deixar o igual passar abriria uma janela de um milissegundo que
     * ninguém consegue testar depois — e a borda estrita é a mesma escolha dos
     * 30 dias da purga (AC-4.1.9).
     */
    expect(estadoVisivel({ ...base, expiresAt: AGORA }, AGORA)).toBe("EXPIRED");
  });

  it("decisão tomada NÃO expira: confirmada com prazo vencido segue CONFIRMED @spec:AC-5.1.2", () => {
    /*
     * ☠️ O caso que separa "prazo para decidir" de "validade do registro". A
     * proposta confirmada às 14h09 e lida às 15h já produziu efeito no mundo —
     * mostrá-la como expirada diria ao usuário que nada aconteceu, e a consulta
     * está na agenda.
     */
    const decidida = { state: "CONFIRMED" as const, expiresAt: new Date("2026-08-23T13:00:00.000Z") };
    expect(estadoVisivel(decidida, AGORA)).toBe("CONFIRMED");
  });

  it("rejeitada com prazo vencido segue REJECTED @spec:AC-5.1.2", () => {
    const decidida = { state: "REJECTED" as const, expiresAt: new Date("2026-08-23T13:00:00.000Z") };
    expect(estadoVisivel(decidida, AGORA)).toBe("REJECTED");
  });

  it("já carimbada como EXPIRED por varredura futura continua EXPIRED @spec:AC-5.1.2", () => {
    const varrida = { state: "EXPIRED" as const, expiresAt: new Date("2026-08-23T13:00:00.000Z") };
    expect(estadoVisivel(varrida, AGORA)).toBe("EXPIRED");
  });
});

describe("prazo da proposta", () => {
  it("são os 10 minutos da D104, contados de quando a proposta nasce @spec:AC-5.1.2", () => {
    /*
     * ⚠️ O número vem da D104 e não de uma constante que alguém achou razoável.
     * Se ele mudar, muda na decisão primeiro — o cartão mostra contagem
     * regressiva (AC-5.3.2) e a pessoa aprende a esperar esse prazo.
     */
    expect(ASSISTANT_PROPOSAL_TTL_MINUTES).toBe(10);
    const nascida = new Date("2026-08-23T14:00:00.000Z");
    expect(prazoDaProposta(nascida).toISOString()).toBe("2026-08-23T14:10:00.000Z");
  });
});
