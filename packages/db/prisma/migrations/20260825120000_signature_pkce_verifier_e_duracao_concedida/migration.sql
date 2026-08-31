-- Sprint 2 da SPEC-ICP-CERTILLION (feature 2.1) — o PKCE ganha onde morar e a
-- duração passa a ser a CONCEDIDA.
--
-- ADITIVA e reversível: cinco colunas novas, todas anuláveis, nenhuma escrita
-- em linha existente, nenhum default, nenhuma constraint. O rollback é o
-- DROP COLUMN simétrico e não perde dado de ninguém — o que existe hoje
-- continua exatamente como está.
--
-- ⚠️ NÃO repete a expiração das sessões em formato antigo: isso já foi feito na
-- 20260824160000_signature_credencial_formato_certillion, do sprint 1. O texto
-- da SPEC (sprint 2, caso positivo item 1) pede as duas coisas na "mesma
-- migration" porque foi escrito antes de o sprint 1 ser fatiado assim. Rodar
-- de novo seria inócuo (aquele UPDATE é idempotente), mas escrever de novo
-- sugeriria à próxima sessão que há duas travas onde há uma.
--
-- Por que cada coluna:
--
-- SignatureSession.codeVerifier — o par PKCE nasce em `startSignatureAuth`,
--   mas o verifier só é apresentado no `/token`, uma viagem de navegador
--   depois. Sem persistir, o `/token` responde `invalid_grant` DEPOIS de o
--   médico já ter autenticado no celular: a autorização dele queima e o
--   sintoma parece defeito do fornecedor. Era exatamente por causa desta
--   coluna ausente que o sprint 1 deixou `startSignatureAuth` recusando
--   `SIGNATURE_ADAPTER=certillion` — guarda que esta feature remove.
--
-- SignatureSession.lifetimeSec / grantedSec — são coisas DIFERENTES e
--   confundi-las é promessa falsa na cara do médico. `lifetimeSec` é o que
--   pedimos (1 h, 4 h ou 12 h); `grantedSec` é o que o PSC concedeu, e quem
--   manda é o segundo (regra R6). Guardamos os dois porque o pedido é o que
--   explica um concedido menor quando alguém for diagnosticar.
--
-- Document.signatureAdapter / ProntuarioEntry.signatureAdapter — qual adapter
--   produziu a assinatura (`mock` | `certillion`). Nascem AQUI, e não no
--   sprint 4, porque é a feature 2.2 que precisa LER o campo: sem ele, um
--   documento assinado pelo mock durante o beta passa a parecer válido no
--   instante em que o fornecedor real for ligado (lacuna L3). Nulo em
--   documento anterior a esta migration, e é assim que se lê "não sabemos" —
--   a 2.2 trata nulo como legado, não como certillion.

-- AlterTable
ALTER TABLE "SignatureSession" ADD COLUMN     "codeVerifier" TEXT,
ADD COLUMN     "grantedSec" INTEGER,
ADD COLUMN     "lifetimeSec" INTEGER;

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "signatureAdapter" TEXT;

-- AlterTable
ALTER TABLE "ProntuarioEntry" ADD COLUMN     "signatureAdapter" TEXT;
