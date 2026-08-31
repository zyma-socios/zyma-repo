"use client";

import { SUPPORT_BODY_MAX } from "@repo/contracts";
import { AVISO_DADO_DE_PACIENTE } from "@/lib/assistant/avisos";
import { Label } from "@repo/ui/label";
import { Textarea } from "@repo/ui/textarea";

/**
 * CAMPO DE TEXTO DAS MENSAGENS DE SUPORTE — abertura e resposta usam este
 * mesmo, e é de propósito: as três coisas que ele carrega precisam ser idênticas
 * nas duas telas.
 *
 * 1. **O aviso de não escrever dado de paciente** (espelho de
 *    `apps/site/components/contact-form.tsx:167-170`). O produto não IMPEDE —
 *    impedir exigiria adivinhar o que é nome de paciente no meio de um texto
 *    livre e mutilaria o chamado de quem escreveu certo. O aviso e o teto são a
 *    mitigação declarada na SPEC.
 * 2. **O teto de 5.000 caracteres**, que vem de `SUPPORT_BODY_MAX` — o MESMO
 *    número que a server action valida. O `maxLength` do textarea é conveniência
 *    (corta inclusive o texto colado); quem manda é o servidor.
 * 3. **O contador**, ligado ao campo por `aria-describedby` em vez de região
 *    viva: uma live region a cada tecla faria o leitor de tela soletrar a
 *    contagem inteira enquanto a pessoa escreve. O anúncio só acontece QUANDO o
 *    limite chega, que é a única hora em que a informação muda uma decisão.
 */
export function SupportBodyField({
  id,
  label,
  value,
  onChange,
  placeholder,
  erro,
  rows = 6,
  disabled = false,
  required = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (valor: string) => void;
  placeholder?: string;
  /** Mensagem de erro do campo (vinda do Zod do contrato ou do servidor). */
  erro?: string;
  rows?: number;
  disabled?: boolean;
  required?: boolean;
}) {
  const noLimite = value.length >= SUPPORT_BODY_MAX;
  /*
   * "5.000", não "5000". Número de quatro dígitos sem separador é lido como
   * código, não como quantidade — e a SPEC fala em 5.000 caracteres em todo
   * lugar. `toLocaleString` com locale FIXO (nunca o do navegador) porque
   * servidor e cliente precisam gerar a mesma string, senão a hidratação
   * reclama.
   */
  const tetoEmTexto = SUPPORT_BODY_MAX.toLocaleString("pt-BR");
  const descritores = [`${id}-aviso`, `${id}-contador`];
  if (erro) descritores.unshift(`${id}-erro`);

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} required={required}>
        {label}
      </Label>
      <Textarea
        id={id}
        name={id}
        rows={rows}
        value={value}
        disabled={disabled}
        required={required}
        maxLength={SUPPORT_BODY_MAX}
        placeholder={placeholder}
        aria-invalid={erro ? true : undefined}
        aria-describedby={descritores.join(" ")}
        onChange={(e) => onChange(e.target.value)}
      />

      {/*
       * `role="alert"` além do `aria-describedby`: o describedby só é lido
       * quando o foco ENTRA no campo, e o erro de envio aparece com o foco já
       * dentro dele — sem o alerta, quem usa leitor de tela apertaria enviar e
       * não receberia notícia nenhuma.
       */}
      {erro ? (
        <p id={`${id}-erro`} role="alert" className="text-sm text-danger">
          {erro}
        </p>
      ) : null}

      {/* ⚠️ A frase vem de UMA constante (Sprint 5): o cartão de proposta de
          `abrir_chamado_de_suporte` mostra o mesmo aviso, e duas cópias do
          mesmo texto divergem no dia em que alguém apertar uma delas. */}
      <p id={`${id}-aviso`} className="text-sm text-text-2">
        {AVISO_DADO_DE_PACIENTE}
      </p>

      <p id={`${id}-contador`} className="text-sm tabular-nums text-text-2">
        {value.length.toLocaleString("pt-BR")} de {tetoEmTexto} caracteres
      </p>

      {/*
       * Só aparece (e só é anunciado) no limite. Sem isto, quem chega aos 5.000
       * vê o texto simplesmente parar de entrar, sem saber por quê — o
       * `maxLength` bloqueia em silêncio.
       */}
      {noLimite ? (
        <p role="status" className="text-sm font-medium text-warning-strong">
          Você chegou ao limite de {tetoEmTexto} caracteres. Envie assim e
          continue na resposta seguinte, se precisar.
        </p>
      ) : null}
    </div>
  );
}
