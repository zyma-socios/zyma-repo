/* `Prisma` entra como VALOR (não `import type`): `Prisma.DbNull` é o sentinela
   em tempo de execução que grava NULL numa coluna `Json?` — passar `null` ali
   significa "JSON null", que é outra coisa e deixaria o token no banco. */
import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";

/**
 * APAGA O SEGREDO DE SESSÃO DE CERTIFICADO QUE NÃO SERVE MAIS.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO EXISTE, e a origem importa
 *
 * O sprint 2 da `SPEC-ICP-CERTILLION` passou a persistir o `codeVerifier` do
 * PKCE, e eu justifiquei deixá-lo em claro com uma frase que escrevi em
 * comentário de código: *"a tabela tem RLS e o valor vive minutos"*. O gate
 * `verificar-seguranca:full` mediu e derrubou a segunda metade — **nada
 * apagava `SignatureSession`**. O único cron do projeto era o das conversas do
 * assistente, e não havia outra referência à tabela.
 *
 * Na prática: um fluxo abandonado guardava o `codeVerifier` para sempre, e uma
 * sessão `EXPIRADA` guardava **access token do PSC + CPF do médico** intactos,
 * indefinidamente. Nada vazou e o RLS está de pé — é retenção, não exposição.
 * Mas retenção indefinida de credencial e de dado pessoal em produto de saúde
 * não se resolve com comentário.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 SANEIA, NÃO APAGA — e a diferença é deliberada
 *
 * A linha FICA. Ela responde "por que o certificado do Dr. Fulano desconectou
 * no dia 12?", que é pergunta legítima de auditoria, e é a mesma escolha que a
 * migration do sprint 1 fez ao EXPIRAR em vez de deletar. O que sai é só o que
 * é segredo ou dado pessoal:
 *
 *   `credential`   — o access token do PSC e o CPF do titular
 *   `codeVerifier` — a metade do par PKCE
 *
 * O que fica (`provider`, `status`, `expiresAt`, `lifetimeSec`, `grantedSec`,
 * as datas) é metadado operacional: diz o que aconteceu sem guardar com o quê.
 *
 * ⚠️ NÃO toca sessão VIVA **nem sessão EM VOO**. O predicado está escrito por
 * NEGAÇÃO — "não dá mais para usar" — e o porquê dessa forma está no comentário
 * dele, com as duas versões erradas que vieram antes. Ele custou uma regressão
 * (A6-R1, achada pelos DOIS gates) e um segundo achado de forma (C6).
 *
 * ⚠️ E o alcance importa tanto quanto o predicado: `withTenant` isola a
 * CLÍNICA, não a pessoa. O `escopo` é declarado por quem chama e o `tsc` cobra
 * — filtro opcional aqui falha ABERTO, na direção da própria A6-R1.
 *
 * ⚠️ IDEMPOTENTE: o predicado exige que haja algo a apagar, então a segunda
 * passada casa zero linhas. Isso é o que torna o número devolvido honesto —
 * "saneei 4" significa que havia 4, não que rodou 4 vezes.
 *
 * ☠️ RECEBE O CLIENTE POR PARÂMETRO, como o `executarPurga` ao lado, e pela
 * mesma razão: `SignatureSession` tem RLS e o `zyma_app` é **NOBYPASSRLS**. Um
 * `updateMany` cross-tenant daqui casaria com política nenhuma e devolveria
 * **zero linhas com sucesso** — o cron ficaria verde para sempre enquanto o
 * token segue no banco, sem erro nenhum para alarmar. Quem chama precisa estar
 * dentro de um `withTenant`.
 */
/**
 * Quanto tempo a linha JÁ SANEADA fica antes de ser apagada de vez.
 *
 * Decidido pelo dono em 25/08/2026, depois de o gate `testar-sistema:features`
 * medir a carga (9.000 linhas, pico realista ×3) e apontar que a tabela só
 * CRESCE. O segredo sai em horas; o que fica é metadado operacional — provedor,
 * duração pedida e concedida, datas —, e 12 meses cobre com folga a pergunta
 * de auditoria que a linha existe para responder ("por que este certificado
 * desconectou no dia 12?").
 */
export const SESSAO_DE_ASSINATURA_RETENCAO_DIAS = 365;

/**
 * Apaga as linhas já saneadas e velhas demais para servir à auditoria.
 *
 * ⚠️ Só alcança linha SEM segredo: o `credential` e o `codeVerifier` têm de
 * já estar nulos. Uma linha antiga que por algum motivo ainda guarde token
 * não é apagada aqui — ela é SANEADA primeiro, pela função acima, e só na
 * passada SEGUINTE (o dia seguinte, porque o cron é diário) vira candidata.
 * Apagar direto esconderia o fato de que o saneamento não a alcançou.
 *
 * ⚠️ A idade é do `createdAt`, e o comentário dentro do `where` explica por
 * quê: ancorar no `updatedAt` fazia o próprio saneamento zerar o relógio.
 */
export async function apagarSessoesDeAssinaturaVelhas(
  tx: PrismaClient | Prisma.TransactionClient,
  agora: Date = new Date(),
  dias: number = SESSAO_DE_ASSINATURA_RETENCAO_DIAS,
): Promise<number> {
  const corte = new Date(agora.getTime() - dias * 24 * 60 * 60 * 1000);
  const { count } = await tx.signatureSession.deleteMany({
    where: {
      /*
       * ⚠️ A JANELA DO ALARME (achado D2 do delta, decisão do dono em
       * 26/08/2026): a linha recém-saneada espera uma passada antes de poder
       * ser apagada.
       *
       * Sem isto, o cron saneia e apaga na MESMA execução — e some a única
       * pergunta que a purga responde de graça: *"sobrou linha com segredo?"*.
       * Com a espera, sobrar segredo volta a significar **o saneamento
       * falhou**, em vez de "a purga ainda não passou por aqui".
       *
       * ⛔ Isto NÃO é a propriedade de segurança: essa é o predicado abaixo
       * (`credential` e `codeVerifier` nulos), e ela nunca dependeu do tempo.
       * O que a janela protege é o SINAL, não o dado.
       *
       * 6 h: mais que o intervalo entre duas passadas do cron diário não faz
       * sentido, e menos que isso não separa nada.
       */
      updatedAt: { lt: new Date(agora.getTime() - 6 * 60 * 60 * 1000) },
      /*
       * ☠️ `createdAt` e NÃO `updatedAt` para a IDADE — o gate mediu por que.
       *
       * O saneamento ESCREVE na linha, então ele mexe no `updatedAt`. Ancorar
       * a idade ali faz o relógio ZERAR na faxina: o gate semeou uma linha de
       * 400 dias, saneou, e ela ganhou 365 dias novos. A prosa do docblock
       * dizia "só na passada seguinte vira candidata"; no código, a passada
       * seguinte era daqui a um ano.
       *
       * `createdAt` responde a pergunta que a política faz — há quanto tempo
       * esta sessão EXISTE —, e nada a reescreve.
       */
      createdAt: { lt: corte },
      /* ⚠️ Na LEITURA o sentinela é `{ equals: Prisma.DbNull }`; `DbNull` solto
         só vale na ESCRITA. Escrevê-lo aqui não compila — e essa é a única
         razão de a distinção aparecer duas vezes neste arquivo. */
      credential: { equals: Prisma.DbNull },
      codeVerifier: null,
    },
  });
  return count;
}

export async function sanitizarSessoesDeAssinatura(
  tx: PrismaClient | Prisma.TransactionClient,
  agora: Date = new Date(),
  opcoes: { escopo: "clinica-inteira" } | { escopo: "medico"; userId: string },
): Promise<number> {
  /*
   * 🔴 ESCOPO EXPLÍCITO, e a forma do tipo é o conserto do achado A15.
   *
   * A primeira versão era `{ userId?: string }` com `...(userId ? {…} : {})`.
   * Isso falha ABERTO, e na direção exata da regressão A6-R1: um `userId`
   * vazio ou `undefined` — um refactor, um campo renomeado — degradava
   * silenciosamente para a clínica INTEIRA. O modo de falha de um filtro
   * opcional é sempre esse, e aqui ele custa a autorização de um colega.
   *
   * Com a união discriminada, quem chama DECLARA o alcance e o `tsc` cobra.
   * `withTenant` isola a clínica, não a pessoa: o cron quer a varredura
   * inteira, o callback quer só quem acabou de reconectar.
   */
  const escopoDoMedico = opcoes.escopo === "medico" ? { userId: opcoes.userId } : {};
  const { count } = await tx.signatureSession.updateMany({
    where: {
      ...escopoDoMedico,
      /*
       * ☠️ O PREDICADO É POR NEGAÇÃO, e as duas versões anteriores erraram em
       * direções opostas — vale registrar as duas.
       *
       * 1ª: `status != "ATIVA"` — larga DEMAIS. Casava a `PENDENTE` criada há
       *     30 segundos, do médico que estava no app do PSC naquele instante.
       *     Foi a regressão A6-R1, achada pelos dois gates.
       * 2ª: `status = "EXPIRADA" OR janela vencida OR janela nula` — estreita
       *     demais, e o defeito é de FORMA: virou lista FECHADA de status. O
       *     gate mediu `'REVOGADA'` com janela aberta guardando token e CPF
       *     para sempre, e uma `EXPIRADA` com janela FUTURA (que o `signDocument`
       *     produzia no 401) escapando (achado C6).
       *
       * A pergunta certa não é "que status estão mortos?" — essa lista muda.
       * É **"esta sessão ainda dá para usar?"**, e só duas combinações dão:
       * `ATIVA` ou `PENDENTE`, com janela no futuro. Todo o resto é morto,
       * inclusive status que ninguém inventou ainda.
       */
      OR: [
        /*
         * ☠️ A JANELA NULA PRECISA DE RAMO PRÓPRIO, e a razão é lógica de TRÊS
         * VALORES do SQL — não estilo.
         *
         * `NOT (status IN (…) AND expiresAt > now())` com `expiresAt` NULL
         * avalia `NOT (TRUE AND NULL)` = `NOT NULL` = **NULL**, e linha que
         * avalia NULL não entra no `WHERE`. A negação sozinha deixava escapar
         * exatamente o caso A6-R3 — medido contra o Postgres, não deduzido.
         */
        { expiresAt: null },
        /* "Não dá mais para usar": ver o comentário do predicado acima. */
        {
          NOT: {
            status: { in: ["ATIVA", "PENDENTE"] },
            expiresAt: { gt: agora },
          },
        },
      ],
      /* Só linha que ainda tem o que apagar: sem isto, `count` mediria a
         quantidade de linhas encerradas, não de segredos removidos. */
      AND: [{ OR: [{ credential: { not: Prisma.DbNull } }, { codeVerifier: { not: null } }] }],
    },
    data: { credential: Prisma.DbNull, codeVerifier: null },
  });
  return count;
}
