-- Sprint 1 da SPEC-ICP-CERTILLION (feature 1.3) — o formato de
-- `SignatureSession.credential` MUDOU.
--
-- Antes (moldado na BRy):  { uuidCert, url, token, expiresAt, subjectName, cpf }
-- Agora (Certillion):      { accessToken, expiresAt, subjectName, cpf }
--
-- Uma sessão ATIVA gravada no formato antigo não é lida pelo
-- `SignatureCredentialSchema` novo: ela falharia no `parse` no momento em que o
-- médico clicasse em assinar — depois de o produto ter dito a ele que o
-- certificado estava conectado. Melhor invalidar agora.
--
-- ⚠️ EXPIRA em vez de APAGAR. A SPEC autoriza o DELETE ("as sessões existentes
-- são de teste e podem ser invalidadas"), e o efeito prático é o mesmo — o
-- médico reconecta, é gratuito e leva segundos. Expirar é estritamente mais
-- seguro: preserva a linha para quem for auditar "por que este certificado
-- desconectou em 24/08", e não depende de a premissa "são todas de teste"
-- estar certa em toda instalação. O `credential` vai a NULL porque o conteúdo
-- é credencial morta — não há motivo para guardar token que não serve mais.
--
-- Idempotente: rodar duas vezes não muda nada na segunda.

UPDATE "SignatureSession"
SET    "status"     = 'EXPIRADA',
       "credential" = NULL,
       "state"      = NULL,
       "updatedAt"  = NOW()
WHERE  "status" = 'ATIVA'
   AND "credential" IS NOT NULL
   -- Só o formato ANTIGO. Uma credencial já no formato novo tem `accessToken`
   -- e não deve ser tocada — senão rodar a migration depois do primeiro uso
   -- real derrubaria a sessão de um médico do meio de um plantão.
   AND "credential" ? 'uuidCert';
