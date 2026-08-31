/**
 * A DECISÃO da franquia de assinaturas digitais (SPEC-ICP-CERTILLION, 5.1).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE A DECISÃO MORA AQUI, E NÃO EM `apps/web/lib/signature-quota.ts`
 *
 * Aquele arquivo é `"use server"` — só pode exportar função assíncrona, e o
 * próprio docblock dele manda constante nova para cá. Mas a razão de fundo é a
 * regra da casa: **a trava mora no pacote onde o comportamento mora**. A
 * aritmética "cabe ou não cabe, e quantas cabem" é contrato puro (duas camadas
 * de teto, INV-1/INV-3); o que é do `apps/web` é a FIAÇÃO — de onde saem os
 * números (contagem no banco, entitlements, env). Separar os dois é o que
 * permite varrer o DOMÍNIO {vagas} × {lote} em teste de mesa (regra da grade,
 * B442) sem uma linha de banco, e deixa a suíte deste pacote reprovar sozinha
 * quando alguém mexer na aritmética.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * AS DUAS CAMADAS, E POR QUE ELAS NÃO SE FUNDEM
 *
 * - **Teto do PLANO** (`max_signatures_per_month`, por tenant): regra
 *   COMERCIAL. Estourou → a saída é ampliar o plano, e a frase diz isso —
 *   repetir não muda o teto.
 * - **Teto GLOBAL da instalação** (`SIGNATURE_MONTHLY_HARD_CAP`, somando TODOS
 *   os tenants): DISJUNTOR da credencial (D57 — as 200/mês são da CREDENCIAL,
 *   não do plano; dois tenants pequenos somados estouram, cada um dentro do
 *   próprio teto). Estourou → upgrade de plano NÃO resolve, e a frase NÃO pode
 *   mandar para lá.
 *
 * ⚠️ E nenhuma das duas é o rate limit da 4.2 (20 assinaturas/5 min, Q5):
 * aquele é anti-abuso por minuto, estas são franquia por mês. Ortogonais.
 */

/* ── O hard cap global (D57) ─────────────────────────────────────────────── */

/**
 * Default do teto global enquanto a credencial for a de integração: 200/mês é
 * o limite DELA (D57). Sobe por env (`SIGNATURE_MONTHLY_HARD_CAP`) quando o
 * contrato de produção entrar — sem deploy de código.
 */
export const SIGNATURE_MONTHLY_HARD_CAP_DEFAULT = 200;

export interface HardCapLido {
  cap: number;
  /**
   * `null` quando a env estava ausente (default é o caminho normal) ou válida;
   * uma frase de diagnóstico quando o valor foi IGNORADO por inválido — quem
   * chama loga, porque um teto silenciosamente trocado pelo default é a classe
   * de defeito que só aparece na fatura.
   */
  problema: string | null;
}

/**
 * Lê `SIGNATURE_MONTHLY_HARD_CAP`. Forma exigida: inteiro decimal puro.
 *
 * ⚠️ Regra permanente da B381: regex casa a FORMA, e a FAIXA se valida à parte
 * — aqui a faixa é `>= 0` por construção (`\d+` não produz negativo), e `0` é
 * aceito de propósito: é o interruptor "nenhuma assinatura sai", que um
 * disjuntor precisa ter. Valor inválido cai no DEFAULT (fail-closed: 200 é o
 * teto da credencial, nunca "sem teto") e o problema sobe para quem loga.
 */
export function lerHardCapDeAssinaturas(raw: string | null | undefined): HardCapLido {
  if (raw === null || raw === undefined || raw === "") {
    return { cap: SIGNATURE_MONTHLY_HARD_CAP_DEFAULT, problema: null };
  }
  if (!/^\d{1,9}$/.test(raw)) {
    return {
      cap: SIGNATURE_MONTHLY_HARD_CAP_DEFAULT,
      problema: `SIGNATURE_MONTHLY_HARD_CAP inválida ("${raw.slice(0, 32)}"): não é inteiro decimal; usando o default ${SIGNATURE_MONTHLY_HARD_CAP_DEFAULT}`,
    };
  }
  return { cap: Number(raw), problema: null };
}

/**
 * O consumo global cruzou 80% do hard cap? — o gatilho do alerta ao dono
 * (AC-5.1.5), que dispara ANTES de bater, não depois.
 *
 * Aritmética inteira (`usado * 5 >= cap * 4`) em vez de `usado / cap >= 0.8`:
 * sem ponto flutuante não há borda que dependa de arredondamento.
 */
export function cruzouLimiarDeAlertaGlobal(usadoGlobal: number, hardCap: number): boolean {
  return usadoGlobal * 5 >= hardCap * 4;
}

/* ── As frases (literal única — a união de tipos colapsa com concatenação) ── */

/**
 * Recusa pelo teto GLOBAL. Classe LEITURA idempotente (a conferência não cria
 * nada), então pode afirmar — e NÃO manda ampliar o plano, porque upgrade não
 * move um teto que é da credencial da instalação.
 *
 * ⚠️ "A equipe da Zyma já foi alertada" é VERDADE no instante em que é escrita
 * (regra B432): o alerta de 80% dispara na MESMA chamada que produz esta
 * recusa — quem está no teto está acima do limiar, e `podeAssinar` avalia o
 * alerta antes de decidir.
 */
export const MENSAGEM_DE_TETO_GLOBAL_DE_ASSINATURAS =
  "A plataforma atingiu o limite mensal de assinaturas digitais e novas assinaturas estão pausadas até a virada do mês. A equipe da Zyma já foi alertada.";

/**
 * O lote pedido não é um número utilizável (não-inteiro, negativo, NaN — a
 * server action recebe o que o cliente mandar). Classe LEITURA: repetir não
 * cria nada, então pode mandar tentar de novo.
 */
export const MENSAGEM_DE_LOTE_INVALIDO =
  "Não foi possível conferir a franquia de assinaturas deste lote. Recarregue a página e tente de novo.";

/**
 * Recusa pelo teto do PLANO — a frase que o resumo do lote exibe (o segundo
 * ponto de contato da 5.1 com a 4.3).
 *
 * DUAS frases e não uma com interpolação (lição da `mensagemSemCreditoNoPsc`):
 * "acabou" não é "cabem N" com N trocado por zero — a gramática muda junto.
 * As duas mandam AMPLIAR O PLANO, nunca tentar de novo: repetir não muda o
 * teto (é a mesma régua da franquia de IA, e a classe da frase se decide pela
 * consequência de repetir).
 *
 * ⚠️ `cabem > 0` implica `lote >= 2` (um lote de 1 com 1 vaga teria coubado),
 * então o plural de "assinaturas" no molde do lote é seguro por construção.
 */
export function mensagemDeTetoDoPlano(lote: number, cabem: number): string {
  if (cabem <= 0) {
    return (
      "A franquia de assinaturas digitais do plano acabou neste mês. " +
      "Amplie o plano para continuar assinando — tentar de novo não muda o teto."
    );
  }
  const vagas = cabem === 1 ? "só cabe 1" : `só cabem ${cabem}`;
  return (
    `Este lote tem ${lote} assinaturas e ${vagas} na franquia do mês. ` +
    `Reduza a seleção para ${cabem} ou amplie o plano.`
  );
}

/* ── A decisão ───────────────────────────────────────────────────────────── */

export type MotivoDeRecusaDeFranquia =
  | "lote_invalido"
  | "teto_do_plano"
  | "teto_global";

/**
 * O resultado — união discriminada: recusa SEMPRE carrega mensagem e motivo,
 * e o compilador reprova quem construir uma recusa muda.
 */
export type DecisaoDeFranquiaDeAssinatura =
  | { ok: true; restante: number }
  | { ok: false; restante: number; motivo: MotivoDeRecusaDeFranquia; mensagem: string };

/**
 * O lote de `lote` assinaturas cabe no mês?
 *
 * A propriedade (INV-1 + INV-3): **nenhuma assinatura é cobrada acima do teto —
 * nem do plano, nem do global — e um lote nunca começa se não cabe inteiro.**
 * `restante` é quantas ainda cabem AGORA, já considerando as duas camadas
 * (`min` delas): é o número que a recusa anuncia ("cabem 2") e que a tela pode
 * exibir sem inventar folga.
 *
 * - `tetoDoTenant: null` = sem teto de plano conhecido (é o `DEV_UNLIMITED` de
 *   dev sem Stripe, ou um override comercial explícito) — o global continua
 *   valendo: o disjuntor não tem exceção, porque a credencial não tem.
 * - Consumos negativos não existem no mundo (contagens do banco); `Math.max(0)`
 *   é cinto de segurança contra chamador quebrado, nunca um caminho esperado.
 */
export function decidirFranquiaDeAssinatura(input: {
  /** Tamanho do lote INTEIRO — nunca 1 por item (docblock de `podeAssinar`). */
  lote: number;
  /** Linhas de SignatureAttempt com transactionId no mês, deste tenant (INV-4). */
  usadoNoTenant: number;
  /** `limitOf(values, "max_signatures_per_month")` — `null` = sem teto de plano. */
  tetoDoTenant: number | null;
  /** O mesmo consumo, somando TODOS os tenants (view `signature_monthly_consumption`). */
  usadoGlobal: number;
  /** `lerHardCapDeAssinaturas(...).cap`. */
  hardCap: number;
}): DecisaoDeFranquiaDeAssinatura {
  const { lote, usadoNoTenant, tetoDoTenant, usadoGlobal, hardCap } = input;

  const restanteGlobal = Math.max(0, hardCap - Math.max(0, usadoGlobal));
  const restanteDoTenant =
    tetoDoTenant === null ? null : Math.max(0, tetoDoTenant - Math.max(0, usadoNoTenant));
  const restante =
    restanteDoTenant === null ? restanteGlobal : Math.min(restanteDoTenant, restanteGlobal);

  if (!Number.isInteger(lote) || lote < 0) {
    return { ok: false, restante, motivo: "lote_invalido", mensagem: MENSAGEM_DE_LOTE_INVALIDO };
  }

  if (lote <= restante) return { ok: true, restante };

  /*
   * Qual camada barrou decide a frase, porque decide o GESTO que resolve:
   * plano → ampliar o plano; global → nada que o médico faça resolve, e
   * mandá-lo ao upgrade seria vender uma saída que não existe. Quando as DUAS
   * barram, a do plano fala — é a única em que o médico tem um gesto, e o
   * número anunciado ("cabem N") continua sendo o efetivo (`restante`, o menor
   * dos dois), nunca uma folga que a outra camada desmentiria.
   */
  const motivo: MotivoDeRecusaDeFranquia =
    restanteDoTenant !== null && lote > restanteDoTenant ? "teto_do_plano" : "teto_global";

  return {
    ok: false,
    restante,
    motivo,
    mensagem:
      motivo === "teto_do_plano"
        ? mensagemDeTetoDoPlano(lote, restante)
        : MENSAGEM_DE_TETO_GLOBAL_DE_ASSINATURAS,
  };
}
