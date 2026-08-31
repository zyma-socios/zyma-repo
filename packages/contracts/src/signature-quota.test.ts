import { describe, expect, it } from "vitest";
import {
  MENSAGEM_DE_LOTE_INVALIDO,
  MENSAGEM_DE_TETO_GLOBAL_DE_ASSINATURAS,
  SIGNATURE_MONTHLY_HARD_CAP_DEFAULT,
  cruzouLimiarDeAlertaGlobal,
  decidirFranquiaDeAssinatura,
  lerHardCapDeAssinaturas,
  mensagemDeTetoDoPlano,
} from "./signature-quota";

/**
 * A DECISÃO da franquia de assinaturas (SPEC-ICP-CERTILLION, 5.1) — a
 * aritmética das duas camadas, varrida no DOMÍNIO.
 *
 * 🔴 B424: as tags deste arquivo carregam o slug `icp-certillion:` — sem ele a
 * tag colide com a SPEC-ASSISTENTE-IA e não prova criterion do sprint 5.
 *
 * ⚠️ A FIAÇÃO (de onde saem os números: contagem por `transactionId` no banco,
 * entitlements, env, alerta) é provada em
 * `apps/web/test/signature-quota.db.test.ts`, contra o Postgres. Aqui é a
 * trava no pacote DONO da decisão: mexer na aritmética reprova esta suíte
 * sozinha, sem depender de quem consome.
 */

describe("decidirFranquiaDeAssinatura — o domínio {vagas} × {lote} (INV-1, INV-3)", () => {
  /*
   * Regra da grade (B442): a SPEC afirma sobre TODO o domínio, e um caso (4,2)
   * prova um ponto. A grade varre vagas 0..6 × lotes 0..8 mais os extremos que
   * só um laço produz. O esperado vem da DEFINIÇÃO ("cabe se consumo + lote
   * não passa do teto"), escrita como soma — não da subtração que o produto
   * faz — e os pontos nomeados pela SPEC estão cravados como literais abaixo.
   */
  const TETO = 6;
  const LOTES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 20, 1_000];
  const HARD_CAP_FOLGADO = 1_000_000;

  for (let usado = 0; usado <= TETO; usado++) {
    for (const lote of LOTES) {
      const cabe = usado + lote <= TETO;
      it(`@spec:icp-certillion:AC-5.1.4 usado=${usado}/${TETO}, lote=${lote} → ${cabe ? "começa" : "recusado INTEIRO"}`, () => {
        const d = decidirFranquiaDeAssinatura({
          lote,
          usadoNoTenant: usado,
          tetoDoTenant: TETO,
          usadoGlobal: 0,
          hardCap: HARD_CAP_FOLGADO,
        });
        expect(d.ok).toBe(cabe);
        // `restante` é o que a recusa anuncia e o que a tela pode exibir:
        // nunca uma folga que não existe. Esperado pela definição (teto−usado).
        expect(d.restante).toBe(TETO - usado);
        if (!d.ok) {
          expect(d.motivo).toBe("teto_do_plano");
          // A mensagem diz QUANTAS cabem (INV-3) — o número efetivo, não o lote.
          expect(d.mensagem).toBe(mensagemDeTetoDoPlano(lote, TETO - usado));
        }
      });
    }
  }

  it("@spec:icp-certillion:AC-5.1.4 o ponto da SPEC, cravado: lote de 4 com 2 vagas é recusado inteiro dizendo que cabem 2", () => {
    const d = decidirFranquiaDeAssinatura({
      lote: 4,
      usadoNoTenant: 4,
      tetoDoTenant: 6,
      usadoGlobal: 0,
      hardCap: 1_000,
    });
    expect(d.ok).toBe(false);
    if (d.ok) throw new Error("inalcançável");
    /*
     * A frase INTEIRA, cravada como literal — fonte independente do código
     * (asserção de fragmento não vê gramática; lição da mensagemSemCreditoNoPsc).
     * É esta a mensagem de franquia que o resumo do lote exibe (4.3 ↔ 5.1).
     */
    expect(d.mensagem).toBe(
      "Este lote tem 4 assinaturas e só cabem 2 na franquia do mês. " +
        "Reduza a seleção para 2 ou amplie o plano.",
    );
    expect(d.restante).toBe(2);
  });

  it("@spec:icp-certillion:AC-5.1.4 franquia zerada fala 'acabou' e manda ampliar o plano — nunca tentar de novo", () => {
    const d = decidirFranquiaDeAssinatura({
      lote: 1,
      usadoNoTenant: 6,
      tetoDoTenant: 6,
      usadoGlobal: 0,
      hardCap: 1_000,
    });
    expect(d.ok).toBe(false);
    if (d.ok) throw new Error("inalcançável");
    expect(d.mensagem).toBe(
      "A franquia de assinaturas digitais do plano acabou neste mês. " +
        "Amplie o plano para continuar assinando — tentar de novo não muda o teto.",
    );
    expect(d.restante).toBe(0);
  });
});

describe("as duas camadas são SEPARADAS: disjuntor global × teto de plano", () => {
  it("@spec:icp-certillion:AC-5.1.5 o global recusa mesmo com franquia de plano sobrando — e a frase NÃO vende upgrade", () => {
    // Dois tenants pequenos somados estouram a credencial, cada um dentro do
    // próprio teto (D57): este tenant usou 10 de 700, e o global está no cap.
    const d = decidirFranquiaDeAssinatura({
      lote: 1,
      usadoNoTenant: 10,
      tetoDoTenant: 700,
      usadoGlobal: 200,
      hardCap: 200,
    });
    expect(d.ok).toBe(false);
    if (d.ok) throw new Error("inalcançável");
    expect(d.motivo).toBe("teto_global");
    expect(d.mensagem).toBe(MENSAGEM_DE_TETO_GLOBAL_DE_ASSINATURAS);
    // Upgrade não move teto de credencial: a frase não pode mandar para lá.
    expect(d.mensagem).not.toMatch(/amplie|plano|upgrade/i);
    expect(d.restante).toBe(0);
  });

  it("@spec:icp-certillion:AC-5.1.5 o plano recusa mesmo com o global folgado — a outra direção da independência", () => {
    const d = decidirFranquiaDeAssinatura({
      lote: 1,
      usadoNoTenant: 200,
      tetoDoTenant: 200,
      usadoGlobal: 0,
      hardCap: 1_000_000,
    });
    expect(d.ok).toBe(false);
    if (d.ok) throw new Error("inalcançável");
    expect(d.motivo).toBe("teto_do_plano");
  });

  it("plano sem teto conhecido (dev/override) NÃO desliga o disjuntor global", () => {
    // `tetoDoTenant: null` é o DEV_UNLIMITED — e a credencial não tem exceção.
    const barrado = decidirFranquiaDeAssinatura({
      lote: 3,
      usadoNoTenant: 0,
      tetoDoTenant: null,
      usadoGlobal: 199,
      hardCap: 200,
    });
    expect(barrado.ok).toBe(false);
    if (barrado.ok) throw new Error("inalcançável");
    expect(barrado.motivo).toBe("teto_global");
    expect(barrado.restante).toBe(1);

    const passa = decidirFranquiaDeAssinatura({
      lote: 1,
      usadoNoTenant: 0,
      tetoDoTenant: null,
      usadoGlobal: 199,
      hardCap: 200,
    });
    expect(passa).toEqual({ ok: true, restante: 1 });
  });

  it("quando as DUAS camadas barram, a frase é a do plano (o único gesto do médico) com o número EFETIVO", () => {
    const d = decidirFranquiaDeAssinatura({
      lote: 5,
      usadoNoTenant: 4,
      tetoDoTenant: 6, // cabem 2 pelo plano…
      usadoGlobal: 199,
      hardCap: 200, // …mas só 1 pelo global.
    });
    expect(d.ok).toBe(false);
    if (d.ok) throw new Error("inalcançável");
    expect(d.motivo).toBe("teto_do_plano");
    // O número anunciado é o efetivo (1), nunca a folga do plano (2) que o
    // disjuntor desmentiria na assinatura seguinte.
    expect(d.restante).toBe(1);
    expect(d.mensagem).toBe(mensagemDeTetoDoPlano(5, 1));
    expect(d.mensagem).toContain("só cabe 1");
  });
});

describe("entrada hostil — a server action recebe o que o cliente mandar", () => {
  for (const lote of [-1, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    it(`lote=${lote} é recusado como inválido, nunca liberado`, () => {
      const d = decidirFranquiaDeAssinatura({
        lote,
        usadoNoTenant: 0,
        tetoDoTenant: 100,
        usadoGlobal: 0,
        hardCap: 200,
      });
      expect(d.ok).toBe(false);
      if (d.ok) throw new Error("inalcançável");
      expect(d.motivo).toBe("lote_invalido");
      expect(d.mensagem).toBe(MENSAGEM_DE_LOTE_INVALIDO);
    });
  }

  it("lote 0 é trivialmente ok — o painel já barra lote vazio antes", () => {
    expect(
      decidirFranquiaDeAssinatura({
        lote: 0,
        usadoNoTenant: 5,
        tetoDoTenant: 10,
        usadoGlobal: 0,
        hardCap: 200,
      }),
    ).toEqual({ ok: true, restante: 5 });
  });
});

describe("lerHardCapDeAssinaturas (D57)", () => {
  it("ausente = default 200, o teto da credencial de integração", () => {
    expect(lerHardCapDeAssinaturas(undefined)).toEqual({ cap: 200, problema: null });
    expect(lerHardCapDeAssinaturas(null)).toEqual({ cap: 200, problema: null });
    expect(lerHardCapDeAssinaturas("")).toEqual({ cap: 200, problema: null });
    expect(SIGNATURE_MONTHLY_HARD_CAP_DEFAULT).toBe(200);
  });

  it("sobe por env quando o contrato de produção entrar", () => {
    expect(lerHardCapDeAssinaturas("5000")).toEqual({ cap: 5000, problema: null });
    // 0 é o interruptor "nenhuma assinatura sai" — um disjuntor precisa dele.
    expect(lerHardCapDeAssinaturas("0")).toEqual({ cap: 0, problema: null });
  });

  it("valor inválido cai no default E nomeia o problema — nunca vira 'sem teto'", () => {
    // Regra da B381: a forma se valida por regex fechada; `Number("1e9")`,
    // `parseInt("200 assinaturas")` e afins aceitariam calados.
    for (const raw of ["-1", "1e9", "200 assinaturas", "duzentos", "2.5", " 200"]) {
      const lido = lerHardCapDeAssinaturas(raw);
      expect(lido.cap).toBe(200);
      expect(lido.problema).toContain("SIGNATURE_MONTHLY_HARD_CAP");
    }
  });
});

describe("cruzouLimiarDeAlertaGlobal — o aviso vem ANTES de bater", () => {
  it("cruza exatamente em 80%, sem ponto flutuante", () => {
    expect(cruzouLimiarDeAlertaGlobal(159, 200)).toBe(false);
    expect(cruzouLimiarDeAlertaGlobal(160, 200)).toBe(true); // 80% cravado
    expect(cruzouLimiarDeAlertaGlobal(199, 200)).toBe(true);
    expect(cruzouLimiarDeAlertaGlobal(200, 200)).toBe(true);
  });

  it("quem está NO teto está sempre acima do limiar — é o que torna a frase global verdadeira", () => {
    // A frase da recusa global afirma "a equipe já foi alertada" (B432: tem de
    // ser verdade no instante em que é escrita). Isso exige que toda recusa
    // global implique alerta na MESMA chamada, para qualquer cap plausível.
    for (const cap of [1, 2, 5, 10, 200, 5000]) {
      expect(cruzouLimiarDeAlertaGlobal(cap, cap)).toBe(true);
    }
  });
});

describe("consumo ACIMA do teto — o clamp do restante (sonda M10)", () => {
  /*
   * Estado alcançável, e a grade {vagas}×{lote} nunca o exercitava (o gate de
   * discriminação mediu: remover o `Math.max(0, …)` sobrevivia a 135 casos):
   * teto REDUZIDO depois do consumo (downgrade, override apertado pelo admin)
   * ou o overshoot de corrida que a própria SPEC admite. Sem o clamp,
   * `restante` sai NEGATIVO (a tela exibiria folga -3) e — pior — o lote 0
   * passa a ser RECUSADO (`0 <= -3` é falso), invertendo o caso trivial.
   */
  it("restante nunca é negativo quando o consumo já passou do teto", () => {
    const d = decidirFranquiaDeAssinatura({
      lote: 1,
      usadoNoTenant: 8,
      tetoDoTenant: 5,
      usadoGlobal: 0,
      hardCap: 1000,
    });
    expect(d.ok).toBe(false);
    expect(d.restante).toBe(0); // M10: -3
  });

  it("lote 0 segue trivialmente ok mesmo com o consumo acima do teto", () => {
    const zero = decidirFranquiaDeAssinatura({
      lote: 0,
      usadoNoTenant: 8,
      tetoDoTenant: 5,
      usadoGlobal: 0,
      hardCap: 1000,
    });
    expect(zero).toEqual({ ok: true, restante: 0 }); // M10: recusa o lote vazio
  });

  it("o overshoot GLOBAL também é clampado — o disjuntor não anuncia folga negativa", () => {
    // A mesma propriedade na outra camada: consumo global acima do hard cap.
    const d = decidirFranquiaDeAssinatura({
      lote: 1,
      usadoNoTenant: 0,
      tetoDoTenant: null,
      usadoGlobal: 203,
      hardCap: 200,
    });
    expect(d.ok).toBe(false);
    expect(d.restante).toBe(0);
  });
});
