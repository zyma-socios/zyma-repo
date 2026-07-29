-- Modo ditado (B27): novo valor do enum de captura. Grava como COMPUTADOR, mas
-- o worker processa a transcrição com o prompt de ditado (narração de um único
-- locutor) em vez do prompt de diálogo. Appended ao fim do enum (Postgres 12+
-- permite ADD VALUE em transação desde que o valor não seja usado nela).
ALTER TYPE "CaptureMethod" ADD VALUE 'DITADO';
