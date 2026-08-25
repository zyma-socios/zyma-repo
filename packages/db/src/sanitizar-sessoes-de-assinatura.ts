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
 * ⚠️ NÃO toca sessão VIVA. O predicado exige `status != 'ATIVA'` **ou**
 * `expiresAt` no passado — sanear uma sessão em uso derrubaria o médico do meio
 * de um plantão, que é justamente o modo de falha que a migration do sprint 1
 * se deu ao trabalho de evitar.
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
): Promise<number> {
  const { count } = await tx.signatureSession.updateMany({
    where: {
      OR: [
        /* Já encerrada: PENDENTE abandonada, EXPIRADA, ou o que vier depois. */
        { status: { not: "ATIVA" } },
        /* Ou ATIVA cuja janela já venceu — o `getSignatureState` não a
           considera conectada, então o token que ela guarda não serve mais. */
        { expiresAt: { lt: agora } },
      ],
      /* Só linha que ainda tem o que apagar: sem isto, `count` mediria a
         quantidade de linhas encerradas, não de segredos removidos. */
      AND: [{ OR: [{ credential: { not: Prisma.DbNull } }, { codeVerifier: { not: null } }] }],
    },
    data: { credential: Prisma.DbNull, codeVerifier: null },
  });
  return count;
}
