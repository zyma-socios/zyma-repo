import "server-only";
import { withTenant } from "@repo/db";
import { TRAVA_DO_ATO_COBRADO_MS } from "@/lib/signature-attempt";

/**
 * A TRAVA DA CORRIDA DA `ProntuarioEntry` (lacuna L1, feature 4.2) — os dois
 * comandos que a tomam e a liberam.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE ELES SAÍRAM DE `lib/actions/signature.ts`
 *
 * Porque `signature.ts` abre com `"use server"`, e num módulo assim **todo
 * export vira server action** — expor um helper de trava ali seria publicar
 * uma rota que apaga o carimbo de qualquer entry. Enquanto eles eram privados,
 * a única forma de um teste alcançá-los era **copiar o SQL**, e foi o que a
 * sonda do gate fez: duas cópias VERBATIM, que continuaram medindo o
 * comportamento antigo depois de o original ser consertado.
 *
 * ☠️ Cópia de regra diverge na primeira edição de um dos lados, e o modo de
 * falha é silencioso — a trava fica verde sobre um código que não existe mais.
 * Regra permanente: **ponteiro, nunca cópia.**
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ ISTO NÃO É A TRAVA DO ATO COBRADO
 *
 * São duas travas, com sujeitos diferentes, e confundi-las apaga a razão de
 * cada uma:
 *
 *   esta (`ProntuarioEntry.signingStartedAt`)  → protege a **entry**: enquanto
 *     o PDF está em voo, `editEntryWithinWindow` recusa a edição, porque
 *     assinatura sobre versão que não existe mais não se desfaz.
 *
 *   a do ato cobrado (`SignatureAttempt.signingStartedAt`, em
 *     `lib/signature-attempt.ts`) → protege a **cobrança**: o passo que gasta
 *     crédito acontece uma vez só por (alvo × conteúdo), para QUALQUER
 *     chamador, inclusive os que ainda não existem.
 *
 * O prontuário passa pelas duas, e isso não é redundância: uma recusa a edição
 * do texto, a outra recusa a segunda cobrança. Um documento passa só pela
 * segunda, porque não há texto vivo para proteger.
 */

/**
 * O TETO DA TRAVA DA EDIÇÃO — o MESMO número da trava da cobrança, por
 * IDENTIDADE e não por coincidência.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 O DEFEITO QUE ISTO FECHA (achado N2 · decisão do dono, 29/08/2026)
 *
 * Até aqui esta trava usava `SIGNATURE_TIMEOUT_MS` (120 s) e a da cobrança
 * usava `TRAVA_DO_ATO_COBRADO_MS` (600 s). Os dois números respondiam à MESMA
 * pergunta — *"ainda há assinatura que pode pousar sobre este artefato?"* — e
 * respondiam **diferente durante 8 minutos**. Medido pelo gate
 * `testar-sistema:falhas`:
 *
 *   `SignatureAttempt.signingStartedAt`, teto 600 s → *"há assinatura em voo:
 *      recuso a segunda cobrança."*
 *   `ProntuarioEntry.signingStartedAt`,  teto 120 s → *"não há assinatura em
 *      voo: aceito a edição."*
 *
 * As duas não podem estar certas. Nessa janela o médico corrige a nota, a
 * assinatura pousa depois e passa a atestar **um texto que não existe mais** —
 * e o PDF assinado não se reescreve (invariante 6), não se apaga (invariante
 * 4) e não tem backfill (D56).
 *
 * ⛔ **A saída recusada foi o abort**: cancelar a chamada HTTP não desfaz a
 * cobrança (se o POST chegou ao fornecedor, a assinatura foi paga) e apaga o
 * NOSSO rastro dela, criando a ambiguidade *"foi cobrada?"* que a D76 existe
 * para evitar.
 *
 * ✅ A saída escolhida: **enquanto a assinatura puder pousar, o texto não se
 * edita.** Um número só, com um nome de cada lado.
 *
 * ⚠️ E é ALIAS, não cópia: `TRAVA_DA_EDICAO_MS = TRAVA_DO_ATO_COBRADO_MS` não
 * pode divergir na próxima edição de um dos lados, que é como a janela nasceu.
 * O nome próprio existe porque quem lê `editEntryWithinWindow` precisa saber
 * QUE teto está sendo aplicado ali — "ato cobrado" no meio da trava de edição
 * pareceria erro de copiar e colar.
 *
 * ⚠️ O CUSTO, declarado: um processo que morra sem liberar deixa o prontuário
 * inassinável e inalterável por até esse tempo. É paciência contra assinatura
 * ICP-Brasil real e irreversível — a mesma troca que já decidiu o valor de
 * `TRAVA_DO_ATO_COBRADO_MS`, e o teto dela tem trava própria
 * (`test/assinatura-tetos-das-travas.test.ts`).
 *
 * ⛔ **NÃO é o `SIGNATURE_TIMEOUT_MS`.** Aquele continua sendo outra coisa:
 * quanto o NOSSO lado espera antes de devolver erro ao médico. Desistir de
 * ESPERAR não é desistir da OPERAÇÃO — foi confundir os dois que abriu a
 * janela.
 */
export const TRAVA_DA_EDICAO_MS = TRAVA_DO_ATO_COBRADO_MS;

/**
 * TOMA a trava da corrida — atômico, num `UPDATE` condicional.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE NÃO É "LER E DEPOIS ESCREVER"
 *
 * Ler `signingStartedAt`, decidir que está livre e então gravar são três
 * momentos, e sob READ COMMITTED cabem duas requisições inteiras entre o
 * primeiro e o terceiro — as duas leem nulo, as duas gravam, as duas assinam.
 * O caso alternativo da 4.2 (*"duas assinaturas concorrentes do mesmo
 * prontuário: a segunda encontra a trava e recusa"*) morreria justamente no
 * cenário para o qual foi escrito.
 *
 * É a MESMA lição que produziu o índice único parcial da `SignatureSession`
 * (migration 20260826120000, achado D1 do gate de segurança): sob READ
 * COMMITTED, duas reconexões simultâneas gravavam duas sessões `ATIVA`.
 *
 * O `updateMany` com o predicado dentro do `where` é uma operação só: o
 * Postgres resolve o conflito, e quem chega depois recebe `count: 0`.
 *
 * ⚠️ O predicado admite DOIS estados livres — nunca assinou, ou o carimbo
 * estourou o teto. Sem o segundo, um processo que morresse no meio (deploy,
 * lambda derrubada) deixaria o prontuário preso PARA SEMPRE, sem nada nos
 * logs. Carimbo velho é entry abandonada, não entry travada.
 *
 * ⛔ **`carimboAnterior` vem de quem chamou, e NÃO de um `findUnique` daqui.**
 * A primeira versão relia a entry para saber se a trava tinha sido roubada — e
 * `scripts/check-clinical-access.mjs` **reprovou** (invariante 3: leitura de
 * `ProntuarioEntry` só sai de `lib/clinical-access.ts`). O guard estava certo:
 * a entry JÁ foi lida por `readEntry`, e a segunda leitura era um caminho novo
 * para o mesmo dado — que é exatamente como a classe de bug do B37 nasce.
 *
 * @returns `roubada: true` quando a trava tomada estava VENCIDA — quem lê isso
 *   deve registrar o estouro no AuditLog (AC-4.2.4).
 */
export async function tomarTravaDaAssinatura(
  tenantId: string,
  entryId: string,
  carimboAnterior: Date | null,
  agora: Date,
): Promise<{ tomada: boolean; roubada: boolean }> {
  const limite = new Date(agora.getTime() - TRAVA_DA_EDICAO_MS);
  const { count } = await withTenant(tenantId, (tx) =>
    tx.prontuarioEntry.updateMany({
      where: {
        id: entryId,
        OR: [{ signingStartedAt: null }, { signingStartedAt: { lte: limite } }],
      },
      data: { signingStartedAt: agora },
    }),
  );
  if (count === 0) return { tomada: false, roubada: false };

  /*
   * Tomamos a trava E havia carimbo antes: só há uma combinação que produz
   * isso — o carimbo estava vencido. É o que distingue "primeira assinatura"
   * de "a anterior travou e não voltou".
   */
  return { tomada: true, roubada: carimboAnterior !== null };
}

/**
 * LIBERA a trava — no sucesso, no erro e no estouro do teto. **Só a PRÓPRIA.**
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTE DOCBLOCK DIZIA *"NUNCA CONDICIONAL"*, E ERA O DEFEITO (achado F3)
 *
 * A intenção estava certa — entry presa é prontuário que o médico não consegue
 * mais corrigir, e o sintoma não tem log. A execução estava errada: um
 * `updateMany` sem cláusula sobre o carimbo apaga o carimbo de QUEM QUER QUE
 * SEJA, inclusive o de quem nos substituiu.
 *
 * A sequência que o produz é inteiramente normal, e foi medida contra o
 * Postgres em 29/08/2026:
 *
 *   1. **A** toma a trava e carimba. Depois disso ainda gera o PDF, grava no S3
 *      e o relê — o carimbo envelhece nesse trecho todo.
 *   2. O carimbo de A passa do `TRAVA_DA_EDICAO_MS`. **B** chega e rouba a
 *      trava: comportamento CORRETO (entry abandonada).
 *   3. A desiste, o `finally` dele roda, e apaga **o carimbo de B**.
 *   4. B segue em voo com a entry DESTRAVADA — `editEntryWithinWindow` volta a
 *      aceitar edição sobre um PDF que já está sendo assinado, e um TERCEIRO
 *      processo toma a trava. Medido: `carimbo=null · travada=false · um
 *      terceiro tomou a trava? count=1`.
 *
 * ✅ Com a cláusula, A não encontra nada (`count: 0`), a trava de B sobrevive, o
 * terceiro continua barrado — e o DONO segue destravando o próprio carimbo
 * normalmente, que é o que impede o conserto de virar um no-op.
 *
 * ⚠️ E o "entry nunca fica presa" continua de pé por OUTRA peça, que sempre foi
 * a certa para isso: o predicado de `tomarTravaDaAssinatura` aceita carimbo
 * vencido. Quem destrava a entry abandonada é a expiração, nunca o destrave
 * alheio.
 *
 * ⚠️ `.catch(() => undefined)`: falhar ao destravar não pode substituir o erro
 * que estava subindo — quem chamou perderia a causa e ganharia uma falha de
 * escrita no lugar dela.
 *
 * @param carimbo O instante que ESTA execução gravou em `tomarTravaDaAssinatura`.
 */
export async function liberarTravaDaAssinatura(
  tenantId: string,
  entryId: string,
  carimbo: Date,
): Promise<void> {
  await withTenant(tenantId, (tx) =>
    tx.prontuarioEntry.updateMany({
      /* `updateMany` e não `update`: não encontrar a linha é o desfecho
         ESPERADO quando a trava já foi roubada, e `update` lançaria por isso. */
      where: { id: entryId, signingStartedAt: carimbo },
      data: { signingStartedAt: null },
    }),
  ).catch(() => undefined);
}
