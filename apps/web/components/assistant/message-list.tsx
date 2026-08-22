import { cn } from "@repo/ui/cn";
import { MarkdownRestrito } from "./markdown";
import { ToolStep } from "./tool-step";
import { CartaoDeProposta, type PropostaNaTela } from "./proposta-card";

/**
 * A LISTA da conversa (Sprint 4, feature 4.3 — AC-4.3.4).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ COMO A LISTA TEM `aria-live` E MESMO ASSIM NÃO VIRA RUÍDO
 *
 * O critério pede as duas coisas ao mesmo tempo, e elas brigam: uma região
 * `aria-live` anuncia CADA mutação, e a resposta chega em pedaços. Ingênuo, o
 * leitor de tela lê a frase de novo a cada pedaço que chega — dezenas de vezes
 * para uma resposta só. Não é um detalhe de acessibilidade: é a diferença entre
 * a feature ser usável e ser insuportável para quem depende dele.
 *
 * O desenho:
 *
 *   1. a lista É a região `aria-live="polite"`, com `aria-atomic="false"` (só o
 *      que muda é anunciado, não a conversa inteira);
 *   2. a resposta EM ANDAMENTO renderiza dentro de um bloco `aria-hidden="true"`
 *      — visível na tela, invisível para o leitor. Ela pode mutar à vontade;
 *   3. quando o turno FECHA, a mensagem entra na lista como nó normal. É UMA
 *      inserção na região viva, e vale UM anúncio, com o texto inteiro.
 *
 * O usuário de leitor de tela ouve a resposta uma vez, completa — que é como
 * ele a ouviria se não houvesse streaming nenhum. O streaming continua servindo
 * a quem vê a tela.
 *
 * ⚠️ O PASSO DE FERRAMENTA também fica no bloco escondido, e de propósito:
 * "Consultando a agenda" é informação de progresso VISUAL. Anunciada, ela
 * atropelaria a resposta que vem logo depois.
 */

export interface MensagemNaTela {
  /** `null` quando a gravação falhou — não há linha no banco, logo não há id. */
  readonly id: string | null;
  readonly role: "user" | "assistant";
  readonly content: string;
  /** Resposta que parou no meio (AC-4.2.6). A tarja não é enfeite. */
  readonly incompleta?: boolean;
  /**
   * ☠️ A resposta foi entregue e NÃO foi gravada (B404).
   *
   * ⚠️ NÃO é o mesmo que `incompleta`, e a diferença importa para quem lê: ali
   * o texto é PARCIAL e **foi** guardado; aqui o texto é INTEIRO e **não** foi.
   * Sem este aviso a pessoa fecha o painel achando que a conversa está salva e
   * descobre pela ausência — que é a pior forma de descobrir.
   */
  readonly naoGuardada?: boolean;
  /**
   * ☠️ Horários citados que não estavam no dado (B409). Vazio ou ausente no
   * caso normal.
   */
  readonly horariosSuspeitos?: readonly string[];
  /**
   * ☠️ As propostas de escrita deste turno (Sprint 5, D104). Cada uma vira um
   * cartão que a pessoa confirma ou rejeita — a IA não escreve sozinha.
   */
  readonly propostas?: readonly PropostaNaTela[];
}

export function MessageList({
  mensagens,
  parcial,
  ferramentaEmCurso,
}: {
  readonly mensagens: readonly MensagemNaTela[];
  /** O texto que está chegando agora. `null` quando não há turno em andamento. */
  readonly parcial: string | null;
  readonly ferramentaEmCurso: string | null;
}) {
  return (
    <div
      className="flex-1 space-y-3 overflow-y-auto px-4 py-3"
      role="log"
      aria-live="polite"
      aria-atomic="false"
      aria-label="Conversa com a Zyma IA"
      data-testid="conversa"
    >
      {mensagens.map((m) => (
        <div
          key={m.id}
          className={cn(
            "max-w-[85%] rounded-lg px-3 py-2",
            m.role === "assistant"
              ? "bg-surface-2 text-text"
              : "ml-auto bg-primary text-on-primary",
          )}
        >
          {m.role === "assistant" ? (
            <MarkdownRestrito texto={m.content} />
          ) : (
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{m.content}</p>
          )}
          {m.incompleta && (
            /*
             * ⚠️ A TARJA É PARTE DA PROMESSA DO AC-4.2.6. A resposta parcial não
             * some — e ela também não pode se passar por inteira. Sem esta
             * linha, o usuário confia agora e descobre depois.
             */
            <p className="mt-1.5 text-xs text-text-2" data-testid="marca-incompleta">
              Essa resposta parou no meio.
            </p>
          )}
          {m.naoGuardada && (
            /*
             * ☠️ B404 — a resposta chegou inteira e NÃO foi guardada.
             *
             * ⚠️ O texto não fala de banco, de erro nem de gravação: fala do que
             * a pessoa precisa DECIDIR agora, que é copiar se importar. Jargão
             * técnico aqui é a D125 sendo quebrada no pior momento — quando
             * alguma coisa já deu errado.
             */
            <p className="mt-1.5 text-xs text-text-2" data-testid="marca-nao-guardada">
              Não consegui guardar essa resposta. Ela some quando você fechar.
            </p>
          )}
          {/*
            * ☠️ O CARTÃO ENTRA NA MESMA INSERÇÃO DA MENSAGEM, e é isso que faz
            * o leitor de tela anunciar os dois de uma vez (o desenho da B406).
            * Renderizá-lo depois, num segundo `setState`, produziria um segundo
            * anúncio — ou nenhum, que é pior.
            */}
          {m.propostas?.map((p) => (
            <CartaoDeProposta key={p.propostaId} proposta={p} />
          ))}
          {m.horariosSuspeitos && m.horariosSuspeitos.length > 0 && (
            /*
             * ☠️ B409 — ela citou um horário que não estava na agenda que leu.
             *
             * ⚠️ O texto NOMEIA o horário suspeito em vez de dizer "confira os
             * horários": a pessoa precisa saber QUAL número desconfiar, senão o
             * aviso a obriga a reconferir a resposta inteira e ela para de ler
             * o aviso. E ele não diz qual seria o certo — adivinhar isso é pior
             * que o defeito.
             */
            <p className="mt-1.5 text-xs text-warning-strong" data-testid="marca-horario-suspeito">
              Confira na agenda: eu escrevi{" "}
              {m.horariosSuspeitos.map((h) => h.replace(":00", "h").replace(":", "h")).join(" e ")}{" "}
              e isso não estava no que eu li.
            </p>
          )}
        </div>
      ))}

      {(parcial !== null || ferramentaEmCurso) && (
        <div
          /*
           * ☠️ `aria-hidden` ENQUANTO CHEGA — ver o cabeçalho. Tirar esta linha
           * faz o leitor de tela reler a resposta a cada pedaço.
           */
          aria-hidden="true"
          data-testid="em-andamento"
          className="max-w-[85%] rounded-lg bg-surface-2 px-3 py-2 text-text"
        >
          {ferramentaEmCurso && <ToolStep nome={ferramentaEmCurso} />}
          {parcial ? <MarkdownRestrito texto={parcial} /> : null}
        </div>
      )}
    </div>
  );
}
