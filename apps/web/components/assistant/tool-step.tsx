import { Loader2 } from "lucide-react";

/**
 * O PASSO DE FERRAMENTA visível (Sprint 4, feature 4.3 — AC-4.3.1).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE MOSTRAR O PASSO, EM VEZ DE UM "PENSANDO…"
 *
 * Uma pergunta pode custar até seis consultas (D120), e nesse tempo a tela fica
 * parada. Um spinner genérico transforma esse tempo em incerteza; "Consultando a
 * agenda" transforma o mesmo tempo em progresso — e, quando a resposta vier
 * errada, a pessoa já sabe ONDE a assistente foi olhar.
 *
 * ⚠️ É também a única janela em que o usuário enxerga o laço. Sem ela, a
 * diferença entre um turno de uma chamada e um de seis é invisível para quem
 * usa, e a única pista de que o produto está caro fica no painel de custo.
 */

/**
 * A frase de cada ferramenta, no gerúndio de quem está fazendo.
 *
 * ⚠️ MAPA EXPLÍCITO, e não a `descricao` do catálogo: aquela é escrita PARA O
 * MODELO ("Use para 'como está meu dia', 'quantos pacientes amanhã'…") e é longa
 * de propósito. Mostrá-la ao usuário exporia o prompt na tela — que é
 * exatamente um dos tiques que a D125 proíbe na voz ("prompt", "token",
 * "endpoint" não aparecem para o usuário).
 *
 * ☠️ E há teste que casa este mapa com o REGISTRY de verdade: ferramenta nova
 * sem frase aqui reprova. Sem isso, a décima-primeira ferramenta apareceria na
 * tela com o nome técnico (`resumo_financeiro`) no meio da conversa.
 */
export const FRASE_DA_FERRAMENTA: Record<string, string> = {
  buscar_ajuda: "Consultando o manual da Zyma",
  resumo_da_agenda: "Consultando a agenda",
  buscar_paciente: "Procurando o paciente",
  ficha_do_paciente: "Abrindo a ficha",
  resumo_financeiro: "Somando o financeiro",
  meu_resumo_financeiro: "Somando os seus atendimentos",
  contas_a_vencer: "Vendo as contas a vencer",
  meus_chamados: "Procurando seus chamados",
  estado_do_plano: "Conferindo o plano",
  pendencias_de_revisao: "Vendo o que espera revisão",
};

/**
 * A frase de uma ferramenta, com queda segura.
 *
 * ⚠️ O fallback é genérico DE PROPÓSITO. Uma ferramenta sem frase é um descuido
 * que o teste pega no CI; se ela chegar à produção mesmo assim, o usuário lê
 * "Consultando os dados da clínica" — que é verdade e não expõe nome técnico.
 * Mostrar `pendencias_de_revisao` cru seria trocar um descuido por um vazamento
 * de vocabulário interno.
 */
export function fraseDaFerramenta(nome: string): string {
  return FRASE_DA_FERRAMENTA[nome] ?? "Consultando os dados da clínica";
}

export function ToolStep({ nome }: { nome: string }) {
  return (
    <p
      className="flex items-center gap-2 text-xs text-text-2"
      data-testid="passo-de-ferramenta"
    >
      <Loader2
        aria-hidden
        className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
        strokeWidth={1.5}
      />
      {fraseDaFerramenta(nome)}
    </p>
  );
}
