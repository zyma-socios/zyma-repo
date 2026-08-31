"use server";

/*
 * ⚠️ `"use server"` e não `import "server-only"`: quem chama `podeAssinar` é o
 * PAINEL, que é componente de cliente (e, desde o conserto S1, também o
 * `portaoDeCobranca` das actions — servidor puro, que não paga nada por isto)
 * — o item 3 do caso positivo da 4.3 pede a
 * checagem ANTES de o lote começar, e essa decisão é tomada no navegador. Com
 * `server-only` o import quebraria o build do cliente; como server action, o
 * corpo continua 100% no servidor e o cliente só carrega a referência.
 *
 * ⛔ Consequência do `"use server"`: este módulo só pode exportar função ASSÍNCRONA
 * (tipos são apagados na compilação e não contam). As constantes e a DECISÃO
 * moram em `@repo/contracts` (`signature-quota.ts` de lá) — este arquivo é a
 * FIAÇÃO: contexto, contagens no banco, env e alerta.
 */

import {
  cruzouLimiarDeAlertaGlobal,
  decidirFranquiaDeAssinatura,
  lerHardCapDeAssinaturas,
  limitOf,
  usagePeriod,
} from "@repo/contracts";
import { toZonedParts, zonedMonthRange, zonedNextMonthStart } from "@/lib/date-format";

/*
 * ☠️ OS MÓDULOS DE SERVIDOR ENTRAM POR IMPORT TARDIO, E ISSO É REGRA, NÃO
 * ESTILO. Quem importa ESTE arquivo é o PAINEL (componente de cliente) — e,
 * por tabela, toda bancada de teste que monta o painel. Um import estático de
 * `@/lib/app-context` aqui arrasta o Better Auth (que inicializa no load do
 * módulo) para o grafo desses testes; MEDIDO em 30/08/2026: a suíte do web
 * fechou com 2189 casos verdes e **exit 1**, por 45 unhandled rejections de
 * `BetterAuthError: Invalid base URL` — nenhum caso vermelho, só o grafo
 * envenenado. Tardio, o registry de módulos paga o custo UMA vez por processo
 * e só quando a action é de fato chamada, que acontece exclusivamente no
 * servidor. Só os módulos PUROS (`@repo/contracts`, `@/lib/date-format`)
 * ficam estáticos.
 */
async function dependenciasDeServidor() {
  const [{ requireAppContext }, { prisma, withTenant }, { entitlements }, observability] =
    await Promise.all([
      import("@/lib/app-context"),
      import("@repo/db"),
      import("@/lib/entitlements"),
      import("@/lib/observability"),
    ]);
  return { requireAppContext, prisma, withTenant, entitlements, observability };
}
type DependenciasDeServidor = Awaited<ReturnType<typeof dependenciasDeServidor>>;

/**
 * A FRANQUIA DE ASSINATURAS DO PLANO — o corpo REAL (feature 5.1, destravada
 * pela Q2 em 30/08/2026: SOLO 200 · CLINICA 700 · PRO 1.500).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 O QUE SE CONTA (INV-4, aprovada pelo dono)
 *
 * Consumo é o ATO COBRADO: linhas de `SignatureAttempt` com `transactionId`
 * no mês corrente do fuso da clínica — **nunca por status**. O sprint 4 provou
 * da pior forma o que cada campo significa: linha com `transactionId` PAGOU,
 * inclusive com `status: ERRO` (B453/M15); `BAIXADA` ≠ "guardado" (B465); e a
 * órfã da D84 foi cobrada e a fatura da Certillion a traz. Contar por status
 * divergiria da fatura — e um teto que diverge da fatura não protege margem.
 *
 * Vale para TODO caminho que assina, inclusive a consulta MANUAL que não passa
 * pelo scribe e não consome franquia de IA: quem grava `SignatureAttempt` é a
 * orquestração (4.1), por onde toda assinatura passa — o teto é INDEPENDENTE
 * da franquia de IA por construção, não por checagem.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * AS DUAS CAMADAS (a aritmética mora em `@repo/contracts`)
 *
 * 1. **Teto do plano** — `max_signatures_per_month`, resolvido por
 *    `entitlements()` (override por tenant > plano no banco > catálogo em
 *    código, D46). Recusa manda AMPLIAR O PLANO.
 * 2. **Disjuntor global** — `SIGNATURE_MONTHLY_HARD_CAP` (env, default 200):
 *    o limite mensal é da CREDENCIAL (D57), então a soma de TODOS os tenants
 *    conta — pela view `signature_monthly_consumption`, porque `zyma_app` sob
 *    RLS leria ZERO sem erro e o disjuntor ficaria sempre aberto (a armadilha
 *    da D113). O alerta ao dono dispara aos 80%, ANTES de bater.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 POR QUE A CHECAGEM É ANTES DO LOTE, E NÃO POR ITEM (INV-3)
 *
 * *"Nunca assinar 2 e travar na 3ª"* — item 3 do caso positivo da 4.3. O
 * médico já teria PAGO pelas duas (não existe sandbox: toda assinatura é real
 * e cobrada, R2) e ficaria com a consulta pela metade, sem como desfazer: o
 * PDF assinado não se reescreve (invariante 6) nem se apaga (invariante 4).
 * Por isso `podeAssinar(n)` pergunta pelo lote INTEIRO e a recusa diz QUANTAS
 * cabem — recusar inteiro dizendo o número é o que deixa o médico escolher.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ LEITURA POR ANTECIPAÇÃO NO PAINEL, REAVALIAÇÃO POR ATO NO SERVIDOR (S1)
 *
 * A chamada do PAINEL (`podeAssinar(lote)`) é antecipada — UX, e só UX. A
 * garantia de servidor da INV-1 é a REAVALIAÇÃO `podeAssinar(1)` dentro do
 * `antesDeCobrar` da orquestração (`portaoDeCobranca`, em
 * `lib/actions/signature.ts`), uma linha acima da chamada que cobra — conserto
 * do S1 do gate `verificar-seguranca:full` do sprint 5, decidido pelo dono em
 * 30/08/2026. (O texto anterior deste bloco dizia que o fatiamento proibia
 * esse segundo ponto de contato; a decisão do dono o autorizou, e ele é o
 * ÚNICO além da mensagem no resumo do lote.)
 *
 * A janela residual é a de DOIS atos simultâneos entre a contagem de cada um e
 * a própria cobrança: estouro máximo = nº de atos em voo na borda (≤ 1 por
 * corrida de par). Cada contagem roda numa transação (snapshot consistente —
 * "contar em transação", caso alternativo da SPEC), a SPEC aceita ("estourar
 * por 1 é aceitável, por 50 não") e o rate limit da 4.2 (20/5min por médico,
 * Q5 — ortogonal a esta franquia, não fundi-los) limita o pior caso.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ NÃO É O TETO CONTRA ABUSO
 *
 * Aquele é o `rateLimit` de `lib/actions/signature.ts` (20 assinaturas por 5
 * min, por médico, Q5) e serve a outro propósito: impedir que uma sessão
 * roubada queime a franquia em laço. São duas coisas com donos diferentes — um
 * é defesa, o outro é comercial — e confundi-las faria a franquia do plano
 * virar limite de segurança ou o contrário.
 *
 * ⚠️ Mora em `apps/web` e NÃO em `lib/entitlements.ts`, que só LÊ o catálogo. É
 * o que a `file_structure` da SPEC determina.
 */

export interface FranquiaDeAssinatura {
  /** O lote pode começar? */
  ok: boolean;
  /**
   * Quantas assinaturas ainda cabem no mês, já considerando AS DUAS camadas
   * (o menor entre a folga do plano e a do disjuntor global).
   *
   * ⚠️ O tipo mantém `null` ("não há teto conhecido") do contrato da 4.3, mas
   * o corpo real nunca o devolve: o disjuntor global sempre existe, então
   * sempre há um número honesto para a tela — nunca uma folga inventada.
   */
  restante: number | null;
  /**
   * A frase que o médico lê quando `ok` é falso — presente em TODA recusa,
   * ausente enquanto libera. É a mensagem de franquia que o resumo do lote
   * exibe (o segundo ponto de contato da 5.1 com a 4.3). Nasce em
   * `@repo/contracts` como literal única: a do teto de plano manda FAZER
   * UPGRADE (repetir não muda o teto); a do teto global não vende upgrade,
   * porque upgrade não move teto de credencial.
   */
  mensagem?: string;
}

/**
 * O lote de `n` assinaturas pode começar?
 *
 * @param n Quantos artefatos o médico selecionou. ⚠️ O lote INTEIRO, nunca 1.
 */
export async function podeAssinar(n: number): Promise<FranquiaDeAssinatura> {
  const deps = await dependenciasDeServidor();
  const {
    requireAppContext,
    entitlements,
    observability: { captureIssue, log },
  } = deps;

  const ctx = await requireAppContext();
  const agora = new Date();

  const { cap: hardCap, problema } = lerHardCapDeAssinaturas(
    process.env.SIGNATURE_MONTHLY_HARD_CAP,
  );
  if (problema) {
    // Um teto silenciosamente trocado pelo default é defeito que só aparece
    // na fatura — o problema sobe para o log com o valor que foi ignorado.
    log.assinatura.warn(problema, { tenantId: ctx.tenantId });
  }

  const [{ values }, usadoNoTenant, usadoGlobal] = await Promise.all([
    entitlements(ctx.tenantId),
    contarAtosCobradosDoTenantNoMes(deps, ctx.tenantId, agora),
    contarAtosCobradosGlobaisNoMes(deps, agora),
  ]);

  /*
   * 🔴 O ALERTA VEM ANTES DA DECISÃO, e a ordem é parte do contrato: a frase
   * da recusa global afirma "a equipe da Zyma já foi alertada", e afirmação
   * escrita tem de ser verdade no instante em que é escrita (B432). Quem está
   * no teto está sempre acima dos 80%, então toda recusa global implica este
   * disparo na mesma chamada. `void` como no resolvedor de entitlements: o
   * aviso não pode atrasar a resposta ao médico.
   */
  if (cruzouLimiarDeAlertaGlobal(usadoGlobal, hardCap)) {
    void captureIssue(
      log.assinatura,
      "consumo global de assinaturas cruzou 80% do hard cap da credencial",
      new Error("signature.hard_cap_80"),
      { usadoGlobal, hardCap, mes: usagePeriod(agora) },
    );
  }

  const decisao = decidirFranquiaDeAssinatura({
    lote: n,
    usadoNoTenant,
    tetoDoTenant: limitOf(values, "max_signatures_per_month"),
    usadoGlobal,
    hardCap,
  });

  /*
   * ⛔ `motivo` NÃO atravessa a serialização da server action de propósito: o
   * painel decide pela `mensagem`, e um discriminador extra viraria a tentação
   * de decidir comportamento por ele no cliente — a classe da D158 (casar o
   * detalhe em vez do contrato). Quem precisar do motivo no futuro o promove
   * ao contrato conscientemente, não por vazamento.
   */
  return decisao.ok
    ? { ok: true, restante: decisao.restante }
    : { ok: false, restante: decisao.restante, mensagem: decisao.mensagem };
}

/**
 * Linhas de `SignatureAttempt` com `transactionId` deste tenant, no mês
 * corrente do fuso da clínica (INV-4).
 *
 * ⚠️ A janela é `[início do mês, início do mês seguinte)` em instantes UTC
 * derivados pela porta única de fuso (B9) — a MESMA conversão que a view
 * global faz em SQL, para os dois números não brigarem. `createdAt` e não
 * `updatedAt`: o modelo não tem coluna do instante do ato cobrado (Q6), e
 * `updatedAt` se move a cada retentativa — `createdAt` é estável e fica a
 * segundos do ato no caminho normal.
 */
async function contarAtosCobradosDoTenantNoMes(
  { withTenant }: DependenciasDeServidor,
  tenantId: string,
  agora: Date,
): Promise<number> {
  const partes = toZonedParts(agora);
  const inicio = zonedMonthRange(partes.year, partes.month).start;
  const fim = zonedNextMonthStart(agora);
  return withTenant(tenantId, (tx) =>
    tx.signatureAttempt.count({
      where: {
        tenantId,
        transactionId: { not: null },
        createdAt: { gte: inicio, lt: fim },
      },
    }),
  );
}

/**
 * O consumo da INSTALAÇÃO inteira no mês — pela view
 * `signature_monthly_consumption` (migration 20260830150000).
 *
 * ☠️ Pela VIEW e nunca pela tabela: `SignatureAttempt` tem RLS e o `zyma_app`
 * é NOBYPASSRLS — um `count` cru devolveria ZERO SEM ERRO e o disjuntor
 * ficaria sempre aberto (a armadilha medida da D113, que criou a
 * `ai_monthly_spend`). A view roda com os privilégios do owner e devolve um
 * agregado sem sujeito. Se ela não existir (migration não aplicada), a query
 * LANÇA e a recusa chega ao painel como erro — alto, nunca um zero calado.
 */
async function contarAtosCobradosGlobaisNoMes(
  { prisma }: DependenciasDeServidor,
  agora: Date,
): Promise<number> {
  const mes = usagePeriod(agora);
  const linhas = await prisma.$queryRaw<{ assinaturas: bigint }[]>`
    SELECT "assinaturas" FROM signature_monthly_consumption WHERE "period" = ${mes}
  `;
  // Mês sem linha na view = mês sem ato cobrado = zero, que é a verdade.
  return Number(linhas[0]?.assinaturas ?? 0n);
}
