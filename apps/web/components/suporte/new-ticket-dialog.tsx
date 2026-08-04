"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CreateSupportTicketSchema,
  SUPPORT_FALHA_ABERTURA,
  SUPPORT_SUBJECT_MAX,
  SupportCategorySchema,
  type SupportCategory,
} from "@repo/contracts";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { createSupportTicket } from "@/lib/actions/support";
import { SupportBodyField } from "./support-body-field";
import { SUPPORT_CATEGORY_LABEL } from "./support-labels";

/**
 * ABERTURA DE CHAMADO (SPEC 4.2, caso positivo 2) — categoria, assunto e
 * descrição. SEM ANEXO, por D44: o `apps/admin` consome estas tabelas e tem
 * guard que reprova o lint ao tocar dado clínico; aceitar arquivo faria o painel
 * hospedar PHI por outra porta.
 *
 * A validação do cliente é o MESMO `CreateSupportTicketSchema` que a server
 * action roda (AGENTS §5). Não é DRY por elegância: com dois schemas, o do
 * cliente é o que fica para trás, e a pessoa descobre a regra só depois de
 * escrever quinhentas palavras e apertar enviar.
 *
 * O texto NUNCA é limpo num erro. Falha de rede que apaga o que a pessoa
 * escreveu é a diferença entre "tento de novo" e "desisto do suporte". Vale para
 * as duas formas de falha: a action que RESOLVE com `{ ok:false }` e a que
 * REJEITA porque nem chegou ao servidor (B35).
 *
 * ERRO DE VALIDAÇÃO MOVE O FOCO (WCAG 3.3.1). Sem isso o foco fica no botão
 * "Abrir chamado" e quem usa leitor de tela não recebe notícia nenhuma: o
 * `aria-describedby` do campo só é lido quando o foco ENTRA nele, e o campo
 * errado pode estar fora da viewport num diálogo que rola. Levar o foco ao
 * primeiro campo inválido resolve os dois — o anúncio e o "onde é que está".
 */

/** Ordem dos itens: o motivo mais comum de abrir chamado primeiro. */
const CATEGORIAS = SupportCategorySchema.options;

type Erros = Partial<Record<"category" | "subject" | "body", string>>;

export function NewTicketDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (aberto: boolean) => void;
}) {
  const router = useRouter();
  const baseId = useId();
  const idAssunto = `${baseId}-assunto`;
  const idCorpo = `${baseId}-corpo`;
  const idCategoria = `${baseId}-categoria`;

  const [category, setCategory] = useState<SupportCategory | "">("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  function fechar(aberto: boolean) {
    if (enviando) return;
    onOpenChange(aberto);
  }

  /**
   * Leva o foco ao primeiro campo com erro, na ordem em que ele aparece na
   * tela. Por `id` (e não por `ref`) porque o gatilho do `Select` é do Radix e
   * já é identificado por `id` para o `Label` — dois jeitos de apontar para o
   * mesmo elemento é um a mais do que precisa existir.
   */
  function focarPrimeiroErro(novos: Erros) {
    const alvo =
      (novos.category && idCategoria) ||
      (novos.subject && idAssunto) ||
      (novos.body && idCorpo);
    if (!alvo) return;
    // Depois do render que este `setErros` provoca: o campo só recebe
    // `aria-invalid` nele, e focar antes anunciaria o campo como válido.
    // `setTimeout` e não `rAF` — rAF não roda em aba fora de composição.
    setTimeout(() => document.getElementById(alvo)?.focus(), 0);
  }

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setErroGeral(null);

    const validado = CreateSupportTicketSchema.safeParse({ category, subject, body });
    if (!validado.success) {
      const novos: Erros = {};
      for (const issue of validado.error.issues) {
        const campo = issue.path[0];
        if (campo === "category" || campo === "subject" || campo === "body") {
          novos[campo] ??= issue.message;
        }
      }
      // Categoria não escolhida cai como enum inválido, que o Zod descreve em
      // inglês e por opção — a frase útil é esta.
      if (!category) novos.category = "Escolha o tipo do chamado.";
      setErros(novos);
      focarPrimeiroErro(novos);
      return;
    }

    setErros({});
    setEnviando(true);
    try {
      const resultado = await createSupportTicket(validado.data);

      if (!resultado.ok) {
        // O campo continua preenchido: `setBody`/`setSubject` não são tocados.
        if (resultado.code === "INVALIDO") {
          setErros({ body: resultado.error });
          focarPrimeiroErro({ body: resultado.error });
        } else setErroGeral(resultado.error);
        return;
      }

      toast.success("Chamado aberto. Respondemos em dias úteis, no horário comercial.");
      setCategory("");
      setSubject("");
      setBody("");
      onOpenChange(false);
      router.push(`/suporte/${resultado.data?.ticketId ?? ""}`);
    } catch {
      // FALHA DE TRANSPORTE (B35). Aqui o custo era maior do que um botão preso:
      // `fechar()` sai cedo enquanto `enviando` for true, então o diálogo não
      // enviava E não fechava — tela sem saída, com o texto da pessoa dentro.
      setErroGeral(SUPPORT_FALHA_ABERTURA);
    } finally {
      // Destrava o envio E a saída do diálogo, em qualquer desfecho.
      setEnviando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={fechar}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Novo chamado</DialogTitle>
          <DialogDescription>
            Conte o que aconteceu, o que você esperava e o que apareceu na tela.
            Quanto mais contexto, menos idas e vindas.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={idCategoria} required>
              Tipo do chamado
            </Label>
            {/*
             * `value=""` (e não `undefined`) mantém o Select CONTROLADO desde a
             * montagem — o Radix já trata string vazia como "sem escolha" e
             * mostra o placeholder. Com `undefined` ele nasce não-controlado e
             * troca de regime na primeira escolha, que é um aviso do React e um
             * campo que pode parar de responder ao reset do formulário.
             */}
            <Select value={category} onValueChange={(v) => setCategory(v as SupportCategory)}>
              {/*
               * `aria-required` na mão: o gatilho do Radix é um `<button>`, e
               * botão não tem atributo `required`. Sem isto o asterisco do
               * `Label required` promete "obrigatório" a quem enxerga e não
               * entrega nada a quem ouve (WCAG 3.3.2).
               */}
              <SelectTrigger
                id={idCategoria}
                aria-required
                aria-invalid={erros.category ? true : undefined}
                aria-describedby={erros.category ? `${idCategoria}-erro` : undefined}
              >
                <SelectValue placeholder="Escolha o tipo" />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIAS.map((c) => (
                  <SelectItem key={c} value={c}>
                    {SUPPORT_CATEGORY_LABEL[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {erros.category ? (
              <p id={`${idCategoria}-erro`} role="alert" className="text-sm text-danger">
                {erros.category}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={idAssunto} required>
              Assunto
            </Label>
            <Input
              id={idAssunto}
              name="subject"
              value={subject}
              required
              maxLength={SUPPORT_SUBJECT_MAX}
              autoComplete="off"
              placeholder="Ex.: o agendamento some depois de salvar"
              aria-invalid={erros.subject ? true : undefined}
              aria-describedby={erros.subject ? `${idAssunto}-erro` : undefined}
              onChange={(e) => setSubject(e.target.value)}
            />
            {erros.subject ? (
              <p id={`${idAssunto}-erro`} role="alert" className="text-sm text-danger">
                {erros.subject}
              </p>
            ) : null}
          </div>

          <SupportBodyField
            id={idCorpo}
            required
            label="O que está acontecendo"
            value={body}
            onChange={setBody}
            erro={erros.body}
            placeholder="Descreva o passo a passo do que você fez e o que aconteceu."
          />

          {erroGeral ? (
            <p role="alert" className="text-sm text-danger">
              {erroGeral}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => fechar(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" size="md" loading={enviando}>
              Abrir chamado
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
