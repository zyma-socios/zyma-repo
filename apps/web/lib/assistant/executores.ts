import "server-only";
import type { WriteToolName } from "@repo/contracts";
import {
  cancelAppointment,
  createAppointment,
  rescheduleAppointment,
} from "@/lib/actions/appointments";
import { createPatient, movePatientStage } from "@/lib/actions/patients";
import { recordPayment } from "@/lib/actions/financeiro";
import { createSupportTicket } from "@/lib/actions/support";

/**
 * OS INVÓLUCROS DE PRODUÇÃO — a pilha que só o CLIQUE alcança (Sprint 5,
 * feature 5.2 — D101/D104).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ ESTE ARQUIVO É O ÚNICO QUE ESCREVE DE VERDADE, E O LAÇO NÃO PODE ALCANÇÁ-LO
 *
 * `lib/actions/assistant.ts` é o único importador legítimo. Um import a partir
 * de `loop.ts`, `registry.ts`, `tools/*` ou `propostas.ts` cria um caminho de
 * código em que o modelo escreve sem humano nenhum — a invariante 3 (D104) é
 * exatamente a ausência desse caminho, e `escrita-estatica.test.ts` a cobra por
 * varredura enquanto `test/assistant-escrita.db.test.ts` a cobra olhando a
 * agenda depois da chamada.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ INVÓLUCRO FINO, NUNCA REIMPLEMENTAÇÃO (D101)
 *
 * Cada entrada aqui chama a MESMA server action que a tela chama. Ela já carrega
 * cinco coisas que ninguém quer escrever de novo: `requireAppContext` (sessão,
 * assento, suspensão, gate de assinatura), o `can()` do papel, a validação Zod
 * da borda, o RLS por tenant e o `AuditLog` próprio. Uma escrita que montasse
 * query aqui nasceria sem as cinco — e a primeira que esquecesse uma seria um
 * IDOR com cara de conveniência.
 *
 * ⚠️ O QUE ESTE ARQUIVO FAZ ALÉM DE CHAMAR: **traduz o vocabulário**. A
 * ferramenta fala pt-BR (`pacienteId`, `inicio`, `valorCents`) e a action fala o
 * do domínio (`patientId`, `startsAt`, `priceCents`). A D143 registra os
 * mapeamentos que não são óbvios — `documento` → `cpf`, e o `status: 'PAGO'`
 * que a ferramenta não pede porque o nome dela já diz "recebimento".
 */

/** O que a confirmação precisa saber depois de executar. */
export type ResultadoDaExecucao =
  | { readonly ok: true; readonly href: string | null }
  | { readonly ok: false; readonly error: string };

type Args = Record<string, unknown>;

function str(args: Args, campo: string): string {
  const valor = args[campo];
  return typeof valor === "string" ? valor : "";
}

function opcional(args: Args, campo: string): string | undefined {
  const valor = args[campo];
  return typeof valor === "string" && valor.length > 0 ? valor : undefined;
}

/**
 * Traduz o `ActionResult` da produção no nosso, preservando a MENSAGEM DELA.
 *
 * ☠️ A mensagem é o ponto (AC-5.2.7). "Não foi possível" obriga a pessoa a
 * adivinhar; "Já existe uma consulta nesse horário" ela confere na tela ao lado
 * e resolve sozinha. Genérico aqui é a D125 quebrada no pior momento — quando
 * algo já deu errado.
 */
function traduzir(
  resultado: { ok: true; data?: unknown } | { ok: false; error: string },
  href: (dados: unknown) => string | null,
): ResultadoDaExecucao {
  return resultado.ok ? { ok: true, href: href(resultado.data) } : { ok: false, error: resultado.error };
}

/**
 * As sete, por nome de ferramenta. `Record` completo e tipado: acrescentar uma
 * ferramenta de escrita ao catálogo sem escrever o invólucro não compila.
 */
export const EXECUTORES_DE_ESCRITA: Record<
  WriteToolName,
  (args: Args) => Promise<ResultadoDaExecucao>
> = {
  agendar_consulta: async (args) =>
    traduzir(
      await createAppointment({
        patientId: str(args, "pacienteId"),
        doctorId: str(args, "profissionalId"),
        startsAt: str(args, "inicio"),
        type: str(args, "tipo"),
        notes: opcional(args, "observacao"),
      }),
      () => "/agenda",
    ),

  remarcar_consulta: async (args) =>
    traduzir(
      await rescheduleAppointment({
        appointmentId: str(args, "appointmentId"),
        startsAt: str(args, "novoInicio"),
      }),
      () => "/agenda",
    ),

  /* ⚠️ O `motivo` NÃO viaja para a action: não há coluna de motivo no
     agendamento, e o enum `CancelReason` é do registro CLÍNICO, que a D103
     proíbe tocar. Ele é narrativa — vive no resumo do cartão e na trilha de
     auditoria (D143). */
  cancelar_consulta: async (args) =>
    traduzir(
      await cancelAppointment({ appointmentId: str(args, "appointmentId") }),
      () => "/agenda",
    ),

  cadastrar_paciente: async (args) =>
    traduzir(
      await createPatient({
        name: str(args, "nome"),
        phone: opcional(args, "telefone") ?? null,
        /* `documento` → `cpf` (D143). CPF inválido volta como a recusa legível
           da própria action, que é o desenho do AC-5.2.7. */
        cpf: opcional(args, "documento") ?? null,
        birthDate: opcional(args, "nascimento") ?? null,
      }),
      (dados) => {
        const id = (dados as { id?: string } | undefined)?.id;
        return id ? `/pacientes/${id}` : "/pacientes";
      },
    ),

  mover_paciente_de_estagio: async (args) =>
    traduzir(
      await movePatientStage({
        patientId: str(args, "pacienteId"),
        stageId: str(args, "estagioId"),
      }),
      () => "/pacientes",
    ),

  /* ⚠️ `status: 'PAGO'` é decisão registrada (D143): o nome da ferramenta é
     "lançar RECEBIMENTO", e um lançamento pendente seria outra ferramenta. */
  lancar_recebimento: async (args) =>
    traduzir(
      await recordPayment({
        appointmentId: str(args, "appointmentId"),
        status: "PAGO",
        method: opcional(args, "metodo"),
        priceCents: typeof args.valorCents === "number" ? args.valorCents : undefined,
        paidAtISO: opcional(args, "data"),
      }),
      () => "/financeiro",
    ),

  abrir_chamado_de_suporte: async (args) =>
    traduzir(
      await createSupportTicket({
        category: str(args, "categoria"),
        subject: str(args, "assunto"),
        body: str(args, "corpo"),
      }),
      (dados) => {
        const id = (dados as { ticketId?: string } | undefined)?.ticketId;
        return id ? `/suporte/${id}` : "/suporte";
      },
    ),
};
