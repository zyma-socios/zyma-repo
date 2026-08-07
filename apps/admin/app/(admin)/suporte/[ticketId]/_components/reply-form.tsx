"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { Button } from "@repo/ui/button";
import { Checkbox } from "@repo/ui/checkbox";
import { Label } from "@repo/ui/label";
import { Textarea } from "@repo/ui/textarea";
import {
  SUPPORT_BODY_MAX,
  SUPPORT_FALHA_RESPOSTA,
  type SupportStatus,
} from "@repo/contracts";
import { replyToTicket } from "@/lib/actions/support";

/**
 * O CAMPO DE RESPOSTA do painel (Feature 3.3, caso positivo 2).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O ERRO DE ENVIO NÃO PERDE O QUE FOI DIGITADO — e este é literalmente o B35
 *
 * A falha tem DUAS formas, e a segunda é a que mordeu o sprint 4 do web:
 *
 *   • erro de NEGÓCIO — a action rodou e resolveu `{ ok:false }`. Há `error`
 *     para ler, e a frase vem de lá;
 *   • falha de TRANSPORTE — offline, túnel da server action fora, deploy que
 *     trocou o id da action. A promessa REJEITA: não existe `resultado` para
 *     ler, e sem o `catch` o `setEnviando(false)` nunca roda. A tela fica
 *     girando para sempre, anunciando `aria-busy`, com o campo travado em
 *     `disabled` — falha calada na tela que existe para quando algo falhou.
 *
 * Daí o `try/catch` em volta do `await` da action, e o `finally` destravando o
 * botão: os `return` dos ramos de erro passam por ele.
 *
 * A frase é a MESMA nos dois casos (`SUPPORT_FALHA_RESPOSTA`, do contrato):
 * para quem escreveu, "a rede caiu" e "o banco caiu" são o mesmo acontecimento.
 * E a promessa "o texto continua aqui" é literal — NENHUM caminho de falha
 * chama `setResposta`. Só o sucesso limpa.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * "FECHAR AO ENVIAR"
 *
 * Responder já leva o chamado a RESPONDIDO. O checkbox existe porque o desfecho
 * mais comum de uma dúvida simples é responder E encerrar, e obrigar dois atos
 * para isso faria o segundo ser esquecido — deixando a fila cheia de chamados
 * já resolvidos.
 *
 * O caso alternativo "fechar SEM responder" mora nas ações do cabeçalho, com
 * confirmação própria: são coisas diferentes, e achatá-las num botão só é como
 * alguém encerra um chamado achando que respondeu.
 */
export function ReplyForm({
  ticketId,
  statusAtual,
}: {
  ticketId: string;
  statusAtual: SupportStatus;
}) {
  const router = useRouter();
  const idCorpo = useId();
  const idFechar = useId();
  const [resposta, setResposta] = useState("");
  const [fecharAoEnviar, setFecharAoEnviar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const vazio = resposta.trim().length === 0;
  const noLimite = resposta.length >= SUPPORT_BODY_MAX;
  const tetoEmTexto = SUPPORT_BODY_MAX.toLocaleString("pt-BR");

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    if (enviando || vazio) return;
    setErro(null);
    setEnviando(true);
    try {
      const resultado = await replyToTicket({
        ticketId,
        body: resposta,
        novoStatus: fecharAoEnviar ? "FECHADO" : null,
      });
      if (!resultado.ok) {
        setErro(resultado.error);
        return;
      }
      // Só o SUCESSO limpa o campo. Ver o cabeçalho.
      setResposta("");
      setFecharAoEnviar(false);
      router.refresh();
    } catch {
      // FALHA DE TRANSPORTE (B35) — ver o cabeçalho. O texto continua no campo.
      setErro(SUPPORT_FALHA_RESPOSTA);
    } finally {
      // `finally` e não uma linha no fim de cada ramo: o `return` do erro de
      // negócio passa por aqui, e é isto que garante que o botão SEMPRE destrave.
      setEnviando(false);
    }
  }

  const descritores = [`${idCorpo}-aviso`, `${idCorpo}-contador`];
  if (erro) descritores.unshift(`${idCorpo}-erro`);

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={idCorpo}>
          {statusAtual === "FECHADO" ? "Responder e reabrir" : "Sua resposta"}
        </Label>
        <Textarea
          id={idCorpo}
          name={idCorpo}
          rows={6}
          value={resposta}
          disabled={enviando}
          maxLength={SUPPORT_BODY_MAX}
          placeholder="Escreva a resposta. Ela chega no chamado da clínica e por e-mail."
          aria-invalid={erro ? true : undefined}
          aria-describedby={descritores.join(" ")}
          onChange={(e) => setResposta(e.target.value)}
        />

        {/*
          `role="alert"` além do `aria-describedby`: o describedby só é lido
          quando o foco ENTRA no campo, e o erro de envio aparece com o foco já
          dentro dele (a pessoa acabou de clicar em enviar).
        */}
        {erro ? (
          <p id={`${idCorpo}-erro`} role="alert" className="text-small text-danger">
            {erro}
          </p>
        ) : null}

        {/*
          O aviso vale para os DOIS lados do balcão. A clínica é avisada de não
          escrever dado de paciente; quem responde também não pode citá-lo de
          volta — a mensagem cai na mesma tabela, atravessa o mesmo e-mail de
          aviso e fica no mesmo histórico.
        */}
        <p id={`${idCorpo}-aviso`} className="text-xs text-muted">
          Não cite nome, CPF ou dado de paciente na resposta. Se precisar tratar
          de um caso específico, peça o identificador que a clínica já usa.
        </p>

        <p
          id={`${idCorpo}-contador`}
          className={`text-xs tabular-nums ${noLimite ? "text-danger" : "text-muted"}`}
        >
          {noLimite
            ? `Limite de ${tetoEmTexto} caracteres atingido.`
            : `${resposta.length.toLocaleString("pt-BR")} de ${tetoEmTexto} caracteres`}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Checkbox
            id={idFechar}
            checked={fecharAoEnviar}
            disabled={enviando}
            onCheckedChange={(v) => setFecharAoEnviar(v === true)}
          />
          <Label htmlFor={idFechar} className="text-small font-normal text-text-2">
            Fechar o chamado ao enviar
          </Label>
        </div>

        {/*
          `h-11 sm:h-10`, o mesmo par que o `announcement-actions.tsx` do sprint
          2 usa: 44px no toque, a densidade de `md` (40px) de volta no desktop.
          O DS §2.1 é explícito — "em ação de toque … use `lg` ou `icon` (44)" —
          e esta é A ação da tela. Medido em 375px: `size="md"` sozinho entrega
          40px, 4px abaixo do piso do §4.1 (regra 4).
        */}
        <Button
          type="submit"
          size="md"
          className="h-11 sm:h-10"
          loading={enviando}
          disabled={vazio}
        >
          {!enviando && <Send aria-hidden className="size-4" strokeWidth={1.5} />}
          {statusAtual === "FECHADO" ? "Responder e reabrir" : "Enviar resposta"}
        </Button>
      </div>
    </form>
  );
}
