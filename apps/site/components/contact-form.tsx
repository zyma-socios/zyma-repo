"use client";

import { useId, useRef, useState } from "react";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import { Textarea } from "@repo/ui/textarea";
import { ContactMessageSchema } from "@repo/contracts";

type Status =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "sent" }
  | { kind: "error"; message: string };

/**
 * Formulário de contato (Épico 19, Bloco 5).
 *
 * A validação daqui é conveniência: erra por campo sem ida ao servidor. Quem
 * decide é o route handler, com o MESMO schema (@repo/contracts) — por isso
 * ele mora no pacote, e não neste arquivo.
 *
 * Mobile: `type`/`inputMode`/`autoComplete` corretos em todo campo (teclado
 * errado é atrito silencioso), rótulo sempre visível (placeholder some ao
 * digitar) e campos de 44px, que é o piso de alvo de toque.
 */
/**
 * @param token Token anti-spam assinado no servidor (B45). Vai num campo hidden
 * e é devolvido no POST; a rota mede há quanto tempo o formulário foi renderizado.
 */
export function ContactForm({ token }: { token: string }) {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLFormElement>(null);
  const statusId = useId();
  const ids = {
    name: `${statusId}-nome`,
    email: `${statusId}-email`,
    phone: `${statusId}-telefone`,
    message: `${statusId}-mensagem`,
  };

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input = {
      name: String(data.get("name") ?? ""),
      email: String(data.get("email") ?? ""),
      phone: String(data.get("phone") ?? ""),
      message: String(data.get("message") ?? ""),
      website: String(data.get("website") ?? ""),
      token: String(data.get("token") ?? ""),
    };

    const parsed = ContactMessageSchema.safeParse(input);
    if (!parsed.success) {
      const byField: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? "");
        byField[field] ??= issue.message;
      }
      setErrors(byField);
      setStatus({ kind: "idle" });
      return;
    }

    setErrors({});
    setStatus({ kind: "sending" });

    try {
      const response = await fetch("/api/contato", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const body: { ok?: boolean; error?: string; field?: string } =
        await response.json().catch(() => ({}));

      if (!response.ok || !body.ok) {
        if (body.field) setErrors({ [body.field]: body.error ?? "" });
        setStatus({
          kind: "error",
          message:
            body.error ?? "Não conseguimos enviar agora. Tente de novo.",
        });
        return;
      }

      formRef.current?.reset();
      setStatus({ kind: "sent" });
    } catch {
      // Rede caiu ou o servidor não respondeu. Mensagem em pt-BR, sem
      // "Error:" e sem detalhe técnico que não ajuda quem está lendo.
      setStatus({
        kind: "error",
        message:
          "Não foi possível falar com o servidor. Confira a conexão e tente de novo.",
      });
    }
  }

  if (status.kind === "sent") {
    return (
      <div
        role="status"
        className="flex flex-col items-center gap-3 rounded-lg border border-primary/40 bg-sec-container/30 p-8 text-center"
      >
        <CheckCircle2 aria-hidden className="size-8 text-primary" strokeWidth={1.5} />
        <p className="text-h3 text-text">Mensagem enviada.</p>
        <p className="text-body text-text-2">
          Respondemos por e-mail em até 1 dia útil.
        </p>
        <button
          type="button"
          onClick={() => setStatus({ kind: "idle" })}
          className="mt-1 inline-flex min-h-11 items-center rounded-sm px-3 text-label text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          Enviar outra mensagem
        </button>
      </div>
    );
  }

  const sending = status.kind === "sending";

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      noValidate
      className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5 sm:p-6"
    >
      <Field
        id={ids.name}
        name="name"
        label="Nome"
        error={errors.name}
        autoComplete="name"
      />
      <Field
        id={ids.email}
        name="email"
        label="E-mail"
        type="email"
        inputMode="email"
        error={errors.email}
        autoComplete="email"
      />
      <Field
        id={ids.phone}
        name="phone"
        label="Telefone (opcional)"
        type="tel"
        inputMode="tel"
        error={errors.phone}
        autoComplete="tel"
      />

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={ids.message}>Mensagem</Label>
        <Textarea
          id={ids.message}
          name="message"
          rows={5}
          required
          aria-invalid={errors.message ? true : undefined}
          aria-describedby={
            errors.message ? `${ids.message}-erro` : `${ids.message}-aviso`
          }
        />
        {/* Aviso explícito: canal comercial, não suporte clínico. */}
        <p id={`${ids.message}-aviso`} className="text-small text-muted">
          Não escreva dados de paciente aqui. Este é um canal público de contato
          comercial, não de suporte clínico.
        </p>
        {errors.message ? (
          <p id={`${ids.message}-erro`} className="text-small text-danger">
            {errors.message}
          </p>
        ) : null}
      </div>

      {/* Token anti-spam (B45): assinado no servidor, devolvido intacto. Não é
          honeypot — é campo funcional que a rota verifica. */}
      <input type="hidden" name="token" defaultValue={token} />

      {/* Honeypot: fora da tela, sem foco, sem leitura. Humano não vê; bot
          preenche e a rota descarta em silêncio. `hidden` puro não serve —
          muito bot ignora campo com display:none. */}
      <div aria-hidden className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
        <label htmlFor={`${statusId}-website`}>Site</label>
        <input
          id={`${statusId}-website`}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      {status.kind === "error" ? (
        <p role="alert" className="text-small text-danger">
          {status.message}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={sending}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-sm bg-primary px-6 font-semibold text-on-primary shadow-soft transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:opacity-60"
      >
        {sending ? (
          <Loader2 aria-hidden className="size-4 animate-spin" strokeWidth={2} />
        ) : (
          <Send aria-hidden className="size-4" strokeWidth={2} />
        )}
        {sending ? "Enviando..." : "Enviar mensagem"}
      </button>
    </form>
  );
}

/** Campo de uma linha: rótulo visível, erro por campo e `aria-invalid`. */
function Field({
  id,
  name,
  label,
  error,
  ...props
}: {
  id: string;
  name: string;
  label: string;
  error?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-erro` : undefined}
        {...props}
      />
      {error ? (
        <p id={`${id}-erro`} className="text-small text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
