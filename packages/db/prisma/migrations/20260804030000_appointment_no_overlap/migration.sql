-- ============================================================================
-- Backstop de overbooking no Appointment — a garantia dura do B43.
-- ============================================================================
--
-- A camada de aplicação (lib/actions/appointments.ts) já barra o overbooking
-- com mensagem amigável (camada 1). Esta é a camada 2: uma constraint que o
-- banco impõe mesmo sob DUAS requisições concorrentes que passem as duas pela
-- checagem de aplicação antes de qualquer uma gravar (TOCTOU clássico). Sem ela,
-- duas transações leem "livre" ao mesmo tempo e ambas inserem.
--
-- EXCLUDE USING gist garante que NÃO existam dois compromissos do mesmo
-- (tenantId, doctorId) cujos intervalos [startsAt, startsAt + durationMin) se
-- sobreponham. É o análogo transacional-seguro de um unique sobre "o slot".
--
--   - btree_gist é obrigatório para usar `=` (igualdade) em tenantId/doctorId
--     dentro de um índice gist. Neon suporta a extensão. A migration roda pelo
--     DIRECT_URL (neondb_owner), que pode CREATE EXTENSION — o runtime zyma_app
--     só SOFRE a constraint no INSERT/UPDATE, não precisa criá-la.
--
--   - tsrange (NÃO tstzrange): a coluna "startsAt" é timestamp(3) SEM time zone
--     (ver 0_init) e o app SEMPRE grava instantes UTC. tstzrange forçaria um
--     cast implícito dependente do TimeZone da SESSÃO — a exata classe de bug
--     UTC/local que o invariante #9 (B9) proíbe. tsrange compara o mesmo valor
--     numérico gravado, determinístico e sem depender da conexão.
--
--   - '[)' = início inclusivo, fim exclusivo. "Encostar não conflita": uma
--     consulta que termina 14:30 não colide com outra que começa 14:30 — bate
--     EXATAMENTE com a função pura de @repo/core (availability.ts) e seus testes.
--
--   - WHERE (status NOT IN ('CANCELADO','FALTOU')): compromisso cancelado ou com
--     falta NÃO ocupa a agenda e por isso NÃO bloqueia o slot — espelha
--     occupiesAgenda() em availability.ts. Reagendar/reativar para cima de um
--     desses horários é permitido.
--
--   - O ignoreId da remarcação é cuidado NATURALMENTE: um UPDATE que só muda o
--     startsAt da própria linha não conflita consigo mesmo (a constraint compara
--     linhas distintas).
--
-- Migration ADITIVA: só CREATE EXTENSION IF NOT EXISTS + ADD CONSTRAINT, nenhum
-- DROP nem ALTER destrutivo. Não mexe no schema.prisma (EXCLUDE é SQL cru, como
-- a RLS) — logo sem prisma generate. Um "drift" reportado pelo migrate é
-- esperado para constraints fora do schema (padrão já usado no projeto); aplique
-- por migrate:deploy.
--
-- PRÉ-REQUISITO DE DADOS: ADD CONSTRAINT valida as linhas existentes. Se o banco
-- já tiver dois compromissos sobrepostos (overbooking legado) para o mesmo
-- doctor/tenant, o ADD falha. Isso é sinal, não erro da migration: exige decisão
-- de ops (qual consulta permanece) antes de aplicar — não se resolve apagando
-- PHI em silêncio.
--
-- Rollback (devolve exatamente o estado anterior — a extensão fica, é inócua):
--
--   ALTER TABLE "Appointment" DROP CONSTRAINT IF EXISTS appointment_no_overlap;
--
-- Idempotente: CREATE EXTENSION IF NOT EXISTS é no-op quando já existe; o
-- ADD CONSTRAINT é precedido de um DROP ... IF EXISTS para re-rodar com segurança.
-- ----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Appointment" DROP CONSTRAINT IF EXISTS appointment_no_overlap;

ALTER TABLE "Appointment"
  ADD CONSTRAINT appointment_no_overlap
  EXCLUDE USING gist (
    "tenantId" WITH =,
    "doctorId" WITH =,
    tsrange("startsAt", "startsAt" + make_interval(mins => "durationMin"), '[)') WITH &&
  )
  WHERE ("status" NOT IN ('CANCELADO', 'FALTOU'));
