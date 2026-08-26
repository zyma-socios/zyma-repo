/**
 * @repo/db — Prisma client + schema + isolamento multi-tenant (RLS).
 *
 * Regra de ouro: para dados de domínio use SEMPRE `forTenant(tenantId)` ou os
 * repositórios escopados (`createTenantRepositories`). O `prisma` base só para
 * a camada de auth (Better Auth) e tarefas de sistema.
 */
export { prisma } from "./client";
export {
  conferirHost,
  hostDaUrl,
  mensagemDoFusivel,
  primeiroArgumentoPosicional,
  valorDaFlag,
  type VeredictoDoHost,
} from "./fusivel-de-host";
export {
  forTenant,
  withTenant,
  withFeedToken,
  withShareToken,
  withVerificationProtocol,
  type TenantPrismaClient,
} from "./tenant";
// Normalização da busca (D58): a chave gravada e o termo do usuário precisam
// passar pela MESMA régua, e quem compara os dois é o `apps/admin`.
export {
  buildSearchKey,
  buildTicketSearchKey,
  normalizeText,
  onlyDigits,
  searchTermVariants,
  type OrganizationSearchParts,
} from "./search-key";
/*
 * Resposta do suporte pela Zyma (SPEC-ADMIN-OPERACAO sprint 3).
 *
 * Mora aqui, e não em `apps/web`, porque os DOIS apps a chamam e a transação
 * escreve `Notification` e `AuditLog` do tenant — tabelas que o allowlist do
 * painel admin não libera, de propósito. Módulo ESTREITO: só a resposta de
 * suporte. Ler o cabeçalho de `support-reply.ts` antes de mexer.
 */
/*
 * Purga das conversas do assistente (SPEC-ASSISTENTE-IA, D115) — B415.
 *
 * ⚠️ Exportado daqui porque o AGENDADOR mora em `apps/web`
 * (`/api/worker/purge-assistant`), e não no script. O script
 * (`scripts/purge-assistant-threads.mts`) continua sendo a saída manual e
 * importa direto de `./purge-assistant`; a rota importa por aqui.
 *
 * ☠️ `executarPurga` recebe o CLIENTE por parâmetro, e isso não é gosto: a rota
 * roda como `zyma_app`, que é NOBYPASSRLS, então ela precisa injetar um `tx` de
 * `withTenant` por clínica. Chamar com o `prisma` base apagaria ZERO linhas sem
 * erro nenhum.
 */
export {
  ASSISTANT_RETENTION_DAYS,
  assistantPurgeCutoff,
  descreverPurga,
  executarPurga,
  type ClientePurga,
  type ResumoDaPurga,
} from "./purge-assistant";

/*
 * Mesma regra do `executarPurga` acima, e pela mesma razão: `SignatureSession`
 * tem RLS e quem chama precisa injetar um `tx` de `withTenant`. Ver o docblock
 * do arquivo — a origem dele é um achado de gate, não uma precaução genérica.
 */
export {
  SESSAO_DE_ASSINATURA_RETENCAO_DIAS,
  apagarSessoesDeAssinaturaVelhas,
  sanitizarSessoesDeAssinatura,
} from "./sanitizar-sessoes-de-assinatura";

export {
  recordAdminSupportReply,
  entregarAvisoDeRespostaDoSuporte,
  type AdminSupportReplyPorts,
  type AdminSupportReplyResult,
} from "./support-reply";

/**
 * Resolve quem avisar na clínica (Sprint 8, D62). Mora aqui pelo MESMO motivo do
 * `support-reply`: o painel não pode rodar SQL cru, e a view que substitui o
 * `GRANT SELECT ON "user"` (D59) só se lê por `$queryRaw`. Ler o cabeçalho de
 * `tenant-notice.ts` antes de mexer.
 */
export { resolveTenantAdminEmails } from "./tenant-notice";

/**
 * Desde quando ESTA base guarda cobrança por cliente (Sprint 14). Mora aqui pelo
 * mesmo motivo dos dois acima: a resposta só existe em `_prisma_migrations`, que
 * não tem model do Prisma e só se lê por `$queryRaw` — proibido no painel. Ler o
 * cabeçalho de `charge-registry-start.ts` antes de mexer.
 */
export { chargeRegistryStart, _resetChargeRegistryStart } from "./charge-registry-start";

/**
 * A proposta de escrita do assistente (Sprint 5, D104) — o mecanismo que separa
 * "a IA sugeriu" de "a IA fez". A tomada é condicional no UPDATE e os argumentos
 * saem do banco, nunca do cliente. Ler o cabeçalho de `assistant-proposal.ts`
 * antes de mexer.
 */
export {
  ASSISTANT_PROPOSAL_TTL_MINUTES,
  criarProposta,
  estadoVisivel,
  marcarExecutada,
  marcarRejeitada,
  rejeitarPropostaPendente,
  lerProposta,
  prazoDaProposta,
  tomarPropostaPendente,
  type DadosDaProposta,
  type EstadoVisivelDaProposta,
  type PropostaLida,
  type PropostaTomada,
  type TomadaDaProposta,
} from "./assistant-proposal";
export * from "./repositories/index";

// Tipos e enums do Prisma reexportados para consumidores (web, worker).
export {
  Prisma,
  PrismaClient,
  AppointmentStatus,
  DraftState,
  SubscriptionStatus,
} from "@prisma/client";
export type {
  Subscription,
  StripeEvent,
  Patient,
  PatientStage,
  Appointment,
  ProntuarioDraft as ProntuarioDraftRow,
  ProntuarioEntry as ProntuarioEntryRow,
  AuditLog,
  Consent,
  user as User,
  session as Session,
  account as Account,
  organization as Organization,
  member as Member,
  invitation as Invitation,
} from "@prisma/client";
