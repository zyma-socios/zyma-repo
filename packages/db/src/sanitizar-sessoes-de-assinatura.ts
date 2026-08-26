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
 * ⚠️ NÃO toca sessão VIVA **nem sessão EM VOO** — e a segunda metade custou uma
 * regressão para entrar aqui (A6-R1, achada pelos DOIS gates de forma
 * independente). O predicado é `status = 'EXPIRADA'` **ou** janela vencida
 * **ou** janela ausente. A primeira versão dizia `status != 'ATIVA'`, o que
 * varria a `PENDENTE` do médico que estava no app do PSC naquele instante.
 *
 * ⚠️ E o alcance importa tanto quanto o predicado: `withTenant` isola a
 * CLÍNICA, não a pessoa. Quem chama pelo callback passa `userId`; o cron não
 * passa, porque ali a varredura global é o que se quer.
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
export async function sanitizarSessoesDeAssinatura(
  tx: PrismaClient | Prisma.TransactionClient,
  agora: Date = new Date(),
  opcoes: { userId?: string } = {},
): Promise<number> {
  const { count } = await tx.signatureSession.updateMany({
    where: {
      /*
       * 🔴 ESCOPO POR MÉDICO quando quem chama é o CALLBACK — e a ausência
       * disto foi uma regressão medida (achado A6-R1 do reteste).
       *
       * `withTenant` isola a CLÍNICA, não a pessoa. Sem este filtro, o médico
       * que acabava de conectar varria as sessões dos COLEGAS dele. O cron
       * chama sem `userId` de propósito: ali a varredura tenant-wide é o que
       * se quer.
       */
      ...(opcoes.userId ? { userId: opcoes.userId } : {}),
      OR: [
        /*
         * ☠️ `status: "EXPIRADA"` e NÃO `status != "ATIVA"`, e a diferença é a
         * regressão A6-R1 inteira.
         *
         * `!= "ATIVA"` casava toda linha `PENDENTE` — inclusive a criada há 30
         * segundos, com janela aberta: o médico que está no app do PSC NAQUELE
         * momento. O `state` sobrevivia ao saneamento, então o callback dele
         * ENCONTRAVA a linha e morria em `verifier_ausente`: autorização
         * queimada, e o sintoma parecendo defeito do fornecedor.
         *
         * Bastava uma clínica com dois médicos conectando na mesma manhã.
         *
         * ⚠️ E a `PENDENTE` abandonada continua coberta — pelo `expiresAt` de
         * 15 min abaixo, não pelo status. Abandono é o relógio que decide, não
         * o estado.
         */
        { status: "EXPIRADA" },
        /* Janela vencida, em qualquer status: o `getSignatureState` já não a
           considera conectada, então o token que ela guarda não serve mais. */
        { expiresAt: { lt: agora } },
        /*
         * Janela AUSENTE (achado A6-R3). `startSignatureAuth` sempre grava
         * `expiresAt`, então isto é linha legada ou anomalia — e o
         * `getSignatureState` exige `expiresAt > agora`, o que a torna
         * inalcançável como sessão conectada. Guardar token e CPF numa linha
         * que ninguém pode usar é só retenção.
         */
        { expiresAt: null },
      ],
      /* Só linha que ainda tem o que apagar: sem isto, `count` mediria a
         quantidade de linhas encerradas, não de segredos removidos. */
      AND: [{ OR: [{ credential: { not: Prisma.DbNull } }, { codeVerifier: { not: null } }] }],
    },
    data: { credential: Prisma.DbNull, codeVerifier: null },
  });
  return count;
}
