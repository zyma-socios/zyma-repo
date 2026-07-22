"use client";

import * as React from "react";
import type * as LabelPrimitive from "@radix-ui/react-label";
import { Slot } from "@radix-ui/react-slot";
import {
  Controller,
  FormProvider,
  useFormContext,
  useFormState,
  type ControllerProps,
  type FieldPath,
  type FieldValues,
} from "react-hook-form";
import { CircleAlert } from "lucide-react";
import { cn } from "./cn";
import { Label } from "./label";

/*
 * Padrão de formulário — DS §2.11 (shadcn form + react-hook-form).
 * FormControl injeta id/aria-describedby/aria-invalid no campo; FormMessage
 * renderiza o erro (ícone + texto) ligado por aria-describedby.
 */

const Form = FormProvider;

interface FormFieldContextValue<
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
> {
  name: TName;
}

const FormFieldContext = React.createContext<FormFieldContextValue | null>(null);

function FormField<
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
>(props: ControllerProps<TFieldValues, TName>) {
  return (
    <FormFieldContext.Provider value={{ name: props.name }}>
      <Controller {...props} />
    </FormFieldContext.Provider>
  );
}

function useFormField() {
  const fieldContext = React.useContext(FormFieldContext);
  const itemContext = React.useContext(FormItemContext);
  const { getFieldState } = useFormContext();
  const formState = useFormState({ name: fieldContext?.name });

  if (!fieldContext) {
    throw new Error("useFormField deve ser usado dentro de <FormField>");
  }
  const fieldState = getFieldState(fieldContext.name, formState);
  const { id } = itemContext ?? { id: fieldContext.name };

  return {
    id,
    name: fieldContext.name,
    formItemId: `${id}-form-item`,
    formDescriptionId: `${id}-form-item-description`,
    formMessageId: `${id}-form-item-message`,
    ...fieldState,
  };
}

interface FormItemContextValue {
  id: string;
}

const FormItemContext = React.createContext<FormItemContextValue | null>(null);

function FormItem({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const id = React.useId();
  return (
    <FormItemContext.Provider value={{ id }}>
      <div className={cn("flex flex-col gap-1.5", className)} {...props} />
    </FormItemContext.Provider>
  );
}

function FormLabel({
  className,
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root>) {
  const { error, formItemId } = useFormField();
  return (
    <Label
      className={cn(error && "text-danger", className)}
      htmlFor={formItemId}
      {...props}
    />
  );
}

function FormControl(props: React.ComponentProps<typeof Slot>) {
  const { error, formItemId, formDescriptionId, formMessageId } = useFormField();
  return (
    <Slot
      id={formItemId}
      aria-describedby={
        error ? `${formDescriptionId} ${formMessageId}` : formDescriptionId
      }
      aria-invalid={!!error}
      {...props}
    />
  );
}

function FormDescription({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  const { error, formDescriptionId } = useFormField();

  // Helper fixo e erro com o mesmo texto (ex.: "Mínimo 8 caracteres."):
  // mostra só o erro para não duplicar a linha.
  if (error && typeof children === "string" && error.message === children) {
    return null;
  }

  return (
    <p
      id={formDescriptionId}
      className={cn("text-xs leading-normal text-muted", className)}
      {...props}
    >
      {children}
    </p>
  );
}

function FormMessage({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  const { error, formMessageId } = useFormField();
  const body = error ? String(error.message ?? "") : children;
  if (!body) return null;

  return (
    /*
     * `role="alert"` (Épico 25). O `aria-describedby` do FormControl faz o
     * erro ser LIDO quando o foco chega ao campo — e o react-hook-form move o
     * foco para o primeiro campo inválido no submit, então o primeiro erro era
     * anunciado.
     *
     * O que ficava mudo era todo o resto: o segundo e o terceiro erro do
     * mesmo formulário, e qualquer erro que apareça sem mover o foco
     * (validação assíncrona no servidor, campo que falha depois do blur).
     */
    <p
      role="alert"
      id={formMessageId}
      className={cn(
        "inline-flex items-start gap-1.5 text-xs leading-normal text-danger",
        className,
      )}
      {...props}
    >
      <CircleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
      <span>{body}</span>
    </p>
  );
}

export {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormDescription,
  FormMessage,
  useFormField,
};
