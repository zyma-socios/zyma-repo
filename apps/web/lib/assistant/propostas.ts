import "server-only";
import { criarProposta, prazoDaProposta } from "@repo/db";
import { formatZoned } from "@repo/core";
import { isWriteTool, type WriteToolName } from "@repo/contracts";
import { AVISO_DADO_DE_PACIENTE } from "./avisos";
import { lerNomesDaProposta, type NomesDaProposta } from "./data";
import type { ContextoDaFerramenta, ResultadoDeFerramenta } from "./tipos";

/**
 * A CAMADA DE PROPOSTA — onde a ferramenta de escrita para (Sprint 5, feature
 * 5.2 — D104).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O QUE ESTE MÓDULO NÃO FAZ, E É A RAZÃO DE ELE EXISTIR
 *
 * Ele **não executa nada**. Nenhuma das sete ferramentas de escrita produz
 * efeito no mundo quando o modelo a chama: o que acontece aqui é uma linha em
 * `AssistantProposal` e um resumo de volta. Quem executa é
 * `lib/actions/assistant.ts`, depois do clique de um humano — e ele é o único
 * módulo do repositório que importa `executores.ts`.
 *
 * ⚠️ Este arquivo está no caminho do laço, e `escrita-estatica.test.ts` reprova
 * se ele citar `executores`. A separação das duas pilhas é a invariante 3.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O RESUMO LEVA NOME; OS `args` LEVAM O ID — e a divisão não é estética
 *
 * O resumo volta ao MODELO (D104), então vale para ele a mesma minimização das
 * outras ferramentas: PRIMEIRO nome (D132/D140). Um resumo com id seria a
 * quarta ocorrência da lição mais cara do sprint 4 — quando a ferramenta não
 * devolve aquilo sobre o que a conversa é, a assistente improvisa, e improviso é
 * pior que silêncio.
 *
 * Os `args` gravados guardam os ids e o que a pessoa ditou por inteiro. Eles
 * NUNCA viajam ao provedor: servem para a confirmação executar e para o cartão
 * mostrar o que for preciso mostrar.
 */

/** O que a ferramenta devolve ao modelo: id, resumo e prazo. Nada além. */
export interface PropostaCriada {
  readonly propostaId: string;
  readonly resumo: string;
  /** Hora de PAREDE da clínica, como todo instante que sai daqui (B402). */
  readonly expiraEm: string;
  /** Aviso a exibir no cartão, quando a ferramenta pede um (AC-5.2.6). */
  readonly aviso: string | null;
}

/**
 * O aviso que o cartão desta ferramenta carrega, ou `null`.
 *
 * ⚠️ DERIVADO do nome da ferramenta, não gravado numa coluna: um campo
 * persistido guardaria a decisão do dia em que a proposta nasceu, e mudar o
 * aviso deixaria de alcançar as propostas vivas. A regra é do produto, não da
 * linha.
 */
export function avisoDaProposta(tool: string): string | null {
  return tool === "abrir_chamado_de_suporte" ? AVISO_DADO_DE_PACIENTE : null;
}

type Args = Record<string, unknown>;

function texto(args: Args, campo: string): string | null {
  const valor = args[campo];
  return typeof valor === "string" && valor.length > 0 ? valor : null;
}

/** `2026-08-27T17:00:00.000Z` → `27/08/2026 14:00`, na parede da clínica. */
function parede(iso: string | null): string | null {
  if (!iso) return null;
  const instante = new Date(iso);
  return Number.isNaN(instante.getTime()) ? null : formatZoned(instante);
}

function reais(centavos: unknown): string {
  const valor = typeof centavos === "number" ? centavos : 0;
  return (valor / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/**
 * ☠️ O PRIMEIRO NOME, e só ele, para tudo que sai daqui rumo ao MODELO (D132).
 *
 * A cópia do helper de `data.ts` é deliberada: importá-lo de lá arrastaria a
 * camada de leitura inteira para um módulo que só precisa de uma linha.
 */
function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}

/** Quem falta: o nome quando existe, o rótulo genérico quando não. */
function ou(nome: string | null, generico: string): string {
  return nome ?? generico;
}

/**
 * A frase que a pessoa lê antes de clicar — em pt-BR, sem jargão, dizendo o que
 * VAI ACONTECER e não o que foi pedido.
 *
 * ⚠️ Pura de propósito: é a parte que erra em silêncio (um rótulo trocado passa
 * em qualquer teste de fiação), então ela se testa sem banco.
 */
export function resumoDaProposta(
  tool: WriteToolName,
  args: Args,
  nomes: NomesDaProposta,
): string {
  switch (tool) {
    case "agendar_consulta":
      return (
        `Agendar consulta de ${ou(nomes.paciente, "paciente")} com ` +
        `${ou(nomes.profissional, "o profissional")} em ` +
        `${ou(parede(texto(args, "inicio")), "data a confirmar")}.`
      );
    case "remarcar_consulta":
      return (
        `Remarcar a consulta de ${ou(nomes.paciente, "paciente")}` +
        `${nomes.consulta ? `, hoje em ${nomes.consulta},` : ""} para ` +
        `${ou(parede(texto(args, "novoInicio")), "nova data")}.`
      );
    case "cancelar_consulta":
      return (
        `Cancelar a consulta de ${ou(nomes.paciente, "paciente")}` +
        `${nomes.consulta ? ` em ${nomes.consulta}` : ""}` +
        /* O motivo é NARRATIVA (D143): não há coluna de motivo no agendamento,
           e ele fica aqui e na trilha de auditoria, nunca na consulta. */
        `${texto(args, "motivo") ? ` — motivo: ${texto(args, "motivo")}` : ""}.`
      );
    case "cadastrar_paciente": {
      /*
       * ☠️ PRIMEIRO NOME, E SEM TELEFONE — achado do gate `verificar-seguranca`.
       *
       * A primeira versão devolvia o nome COMPLETO e o telefone, e a D132 diz,
       * com todas as letras: *"nenhuma ferramenta do assistente entrega nome
       * completo de paciente ao provedor de LLM"*.
       *
       * ⚠️ O argumento fácil ("a pessoa já digitou o nome inteiro na pergunta,
       * o provedor já viu") é o que torna o defeito PIOR, não menor: o resumo é
       * PERSISTIDO e volta ao provedor em TODO turno seguinte da conversa. Uma
       * menção vira N. Quem precisa do nome inteiro é o CARTÃO, e ele o recebe
       * por `detalheDaProposta`, que não passa pelo modelo.
       */
      const nome = texto(args, "nome");
      return `Cadastrar ${nome ? primeiroNome(nome) : "novo paciente"}.`;
    }
    case "mover_paciente_de_estagio":
      return (
        `Mover ${ou(nomes.paciente, "paciente")} para ` +
        `${ou(nomes.estagio, "outro estágio")} no funil.`
      );
    case "lancar_recebimento":
      return (
        `Lançar ${reais(args.valorCents)} recebido` +
        `${nomes.paciente ? ` da consulta de ${nomes.paciente}` : ""}` +
        `${nomes.consulta ? ` em ${nomes.consulta}` : ""}` +
        `${texto(args, "metodo") ? ` (${texto(args, "metodo")})` : ""}.`
      );
    case "abrir_chamado_de_suporte":
      return `Abrir chamado para a Zyma: "${ou(texto(args, "assunto"), "sem assunto")}".`;
  }
}

/**
 * Grava a proposta e devolve ao modelo o id, o resumo e o prazo.
 *
 * ☠️ O caminho feliz desta função é o caminho INTEIRO da escrita do lado do
 * laço. Se um dia alguém acrescentar aqui uma chamada de action "só para o caso
 * simples", a invariante 3 morre sem que teste nenhum de ferramenta reclame — é
 * por isso que a prova está em `test/assistant-escrita.db.test.ts`, olhando a
 * AGENDA depois da chamada.
 */
export async function proporEscrita(
  ctx: ContextoDaFerramenta,
  tool: string,
  args: unknown,
): Promise<ResultadoDeFerramenta> {
  if (!isWriteTool(tool)) {
    // Erro de programação: só ferramenta da lista fechada da D105 chega aqui.
    return { ok: false, reason: "failed" };
  }

  const dados = (args ?? {}) as Args;
  const nomes = await lerNomesDaProposta(
    { tenantId: ctx.tenantId, userId: ctx.userId },
    {
      pacienteId: texto(dados, "pacienteId"),
      profissionalId: texto(dados, "profissionalId"),
      appointmentId: texto(dados, "appointmentId"),
      estagioId: texto(dados, "estagioId"),
    },
  );

  const resumo = resumoDaProposta(tool, dados, nomes);
  const expiresAt = prazoDaProposta(new Date());

  const { id } = await criarProposta(ctx.tenantId, {
    threadId: ctx.threadId,
    userId: ctx.userId,
    tool,
    args: dados as never,
    resumo,
    expiresAt,
  });

  const criada: PropostaCriada = {
    propostaId: id,
    resumo,
    expiraEm: formatZoned(expiresAt),
    aviso: avisoDaProposta(tool),
  };
  return { ok: true, dados: criada };
}

/**
 * O que o CARTÃO mostra além do resumo — e que NUNCA passa pelo modelo.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE CAMPO EXISTE, e por que ele não é "o resumo com mais coisa"
 *
 * As duas superfícies têm réguas OPOSTAS e igualmente legítimas:
 *
 *   · o **resumo** vai ao provedor → vale a minimização da D132: primeiro nome,
 *     sem telefone, sem documento;
 *   · o **cartão** é a última tela antes de o mundo mudar → quem confirma um
 *     cadastro precisa conferir o nome INTEIRO, porque erro de digitação em
 *     nome é o clássico, e "João" não permite conferir nada.
 *
 * Atender as duas com um campo só obriga a escolher entre vazar e cegar. O
 * caminho deste campo é `AssistantProposal.args` → rota → SSE → cartão, e os
 * `args` nunca viajam ao provedor.
 */
export function detalheDaProposta(tool: string, args: unknown): string | null {
  if (tool !== "cadastrar_paciente") return null;
  const dados = (args ?? {}) as Args;
  const partes = [
    texto(dados, "nome"),
    texto(dados, "telefone"),
    texto(dados, "documento"),
    texto(dados, "nascimento"),
  ].filter((x): x is string => x !== null);
  return partes.length > 0 ? partes.join(" · ") : null;
}
