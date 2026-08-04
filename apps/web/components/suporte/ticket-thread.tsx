"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Send } from "lucide-react";
import { SUPPORT_FALHA_RESPOSTA, type SupportStatus } from "@repo/contracts";
import { Alert, AlertDescription, AlertTitle } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";
import { replySupportTicket } from "@/lib/actions/support";
import { SupportBodyField } from "./support-body-field";

/**
 * THREAD DE UM CHAMADO — leitura em ordem cronológica + resposta (SPEC 4.2,
 * casos positivos 5 e 6).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * XSS ARMAZENADO: A DEFESA É AQUI, NA RENDERIZAÇÃO
 *
 * O corpo é texto livre e volta do banco como o usuário escreveu. Ele é
 * interpolado em JSX (`{m.body}`), que o React ESCAPA — `<img onerror=…>` vira
 * texto na tela, não elemento no DOM. Não existe `dangerouslySetInnerHTML` neste
 * arquivo e não deve passar a existir.
 *
 * Sanitizar na ENTRADA seria pior por dois motivos, e a SPEC decidiu contra:
 * corrompe o que a pessoa escreveu (um chamado sobre HTML quebrado é
 * legítimo — e é justamente o tipo de chamado que o suporte recebe), e cria a
 * ilusão de que o dado guardado é seguro, então a próxima superfície a ler a
 * mesma coluna (o painel admin, um e-mail, um relatório) esquece de escapar.
 * Escapar na saída vale para toda saída, inclusive as que ainda não existem.
 *
 * `whitespace-pre-wrap` preserva as quebras de linha do texto original sem
 * interpretar marcação nenhuma.
 * ─────────────────────────────────────────────────────────────────────────
 *
 * ERRO NÃO APAGA O TEXTO. Nenhum caminho de falha chama `setResposta("")` — só
 * o sucesso limpa. Perder o que se escreveu por causa de uma falha de rede é o
 * jeito mais rápido de fazer alguém desistir de pedir ajuda.
 *
 * E a falha tem DUAS formas, que o `enviar` trata como uma só na tela (B35): a
 * action pode RESOLVER com `{ ok:false }` (erro de negócio) ou REJEITAR (falha
 * de transporte — offline, túnel da action fora). A régua é a mesma nas duas:
 * saber que não foi, continuar com o texto, poder tentar de novo.
 */

export interface ThreadMessageVM {
  id: string;
  authorType: "USUARIO" | "ADMIN";
  body: string;
  /** "23 de julho · 21:30" — formatado no servidor (B9). */
  quando: string;
  /** Nome de quem escreveu, quando é da clínica. "Suporte Zyma" no admin. */
  autor: string;
}

export function TicketThread({
  ticketId,
  status,
  mensagens,
  podeResponder,
}: {
  ticketId: string;
  status: SupportStatus;
  mensagens: readonly ThreadMessageVM[];
  /** `can(role, "support", "create")`, decidido no servidor. */
  podeResponder: boolean;
}) {
  const router = useRouter();
  const idCorpo = `${useId()}-resposta`;

  const [resposta, setResposta] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  /**
   * A pessoa PEDIU para reabrir. Só com isto a resposta vai com `reabrir: true`.
   * Reabrir sozinho seria pior do que o 422: ela acha que deu a última palavra e
   * o chamado ressuscita na fila do suporte sem que ninguém tenha pedido.
   */
  const [reabrindo, setReabrindo] = useState(false);

  const fechado = status === "FECHADO";
  const formVisivel = podeResponder && (!fechado || reabrindo);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErro(null);
    if (resposta.trim().length === 0) {
      setErro("Escreva a sua resposta.");
      return;
    }

    setEnviando(true);
    try {
      const resultado = await replySupportTicket({
        ticketId,
        body: resposta,
        reabrir: reabrindo,
      });

      if (!resultado.ok) {
        setErro(resultado.error);
        // O chamado foi fechado enquanto a pessoa escrevia: em vez de um erro
        // seco, ela ganha o caminho de reabrir com o MESMO texto já digitado.
        if (resultado.code === "FECHADO") setReabrindo(true);
        return;
      }

      setResposta("");
      setReabrindo(false);
      router.refresh();
    } catch {
      // FALHA DE TRANSPORTE (B35), não de negócio: a chamada nem chegou ao
      // servidor, então não existe `resultado.error` para ler. Sem este `catch`
      // a promessa rejeitava, `setEnviando(false)` nunca rodava e a tela ficava
      // girando para sempre — anunciando `aria-busy` e com o campo travado em
      // `disabled`. Falha calada na tela que existe para quando algo falhou.
      //
      // A frase é a MESMA do erro de negócio (`SUPPORT_FALHA_RESPOSTA`): para
      // quem escreveu, "a rede caiu" e "o banco caiu" são o mesmo acontecimento.
      // O texto continua no campo — nenhum caminho de falha chama `setResposta`.
      setErro(SUPPORT_FALHA_RESPOSTA);
    } finally {
      // `finally` e não uma linha no fim de cada ramo: os `return` de cima
      // passam por aqui, e é isto que garante que o botão SEMPRE destrave.
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ol aria-label="Mensagens do chamado" className="flex flex-col gap-3">
        {mensagens.map((m) => {
          const doSuporte = m.authorType === "ADMIN";
          return (
            <li key={m.id}>
              <article
                aria-label={`Mensagem de ${m.autor}`}
                className={cn(
                  "flex flex-col gap-1.5 rounded-lg border p-4",
                  doSuporte
                    ? "border-primary/30 bg-sec-container/40"
                    : "border-border bg-surface",
                )}
              >
                <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p className="text-sm font-semibold text-text">{m.autor}</p>
                  <p className="text-xs tabular-nums text-text-2">{m.quando}</p>
                </header>
                {/* Interpolação simples = escapado pelo React. Ver o cabeçalho
                    deste arquivo antes de trocar por qualquer coisa. */}
                <p className="whitespace-pre-wrap break-words text-sm text-text">
                  {m.body}
                </p>
              </article>
            </li>
          );
        })}
      </ol>

      {fechado && !reabrindo ? (
        <Alert>
          <Lock strokeWidth={1.5} />
          <AlertTitle>Este chamado está fechado</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>
              A conversa continua aqui para consulta. Se o assunto voltou, reabra
              e escreva de novo — ele volta para a fila da nossa equipe.
            </span>
            {podeResponder ? (
              <Button variant="secondary" size="md" onClick={() => setReabrindo(true)}>
                Reabrir e responder
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {formVisivel ? (
        <form onSubmit={enviar} noValidate className="flex flex-col gap-3">
          <SupportBodyField
            id={idCorpo}
            rows={5}
            label={reabrindo ? "Reabrir com esta mensagem" : "Sua resposta"}
            value={resposta}
            onChange={setResposta}
            erro={erro ?? undefined}
            disabled={enviando}
            placeholder="Escreva aqui e a nossa equipe responde neste mesmo chamado."
          />

          <div className="flex flex-wrap justify-end gap-2">
            {reabrindo && fechado ? (
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={() => setReabrindo(false)}
              >
                Cancelar
              </Button>
            ) : null}
            <Button type="submit" size="md" loading={enviando}>
              <Send aria-hidden className="size-4" strokeWidth={1.5} />
              {reabrindo ? "Reabrir e enviar" : "Enviar resposta"}
            </Button>
          </div>
        </form>
      ) : null}

      {!podeResponder ? (
        <p className="text-sm text-text-2">
          Seu papel não permite responder chamados.
        </p>
      ) : null}
    </div>
  );
}
