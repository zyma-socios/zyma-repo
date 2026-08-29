"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@repo/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@repo/ui/form";
import { Input } from "@repo/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { CADASTRO_SEM_CONFIRMACAO } from "@repo/contracts";
import { chamarAction } from "@/lib/chamar-action";
import { createPatient } from "@/lib/actions/patients";
import { maskCpfInput, maskPhoneInput } from "@/lib/masks";

/**
 * Form leve em strings; a validação forte (CPF com dígito verificador,
 * telefone normalizado) roda no server action via @repo/contracts.
 */
const FormSchema = z.object({
  name: z.string().min(2, "Informe o nome."),
  birthDate: z.string().optional(),
  phone: z.string().optional(),
  cpf: z.string().optional(),
  sex: z.enum(["", "F", "M", "OUTRO"]).optional(),
});
type FormValues = z.infer<typeof FormSchema>;

export function NewPatientDialog({
  open,
  onOpenChange,
  defaultStageId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  defaultStageId: string | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { name: "", birthDate: "", phone: "", cpf: "", sex: "" },
  });

  /**
   * ☠️ CADASTRAR PACIENTE — o segundo clique mais caro da fatia 5. **B446**.
   *
   * 🔴 **Classe de ESCRITA, sem atenuante**: `patient.create` é **incondicional**
   * — não há dedupe por nome, por CPF nem por telefone (os três foram procurados
   * na action). Repetir cria a **segunda ficha do mesmo paciente**, e a partir do
   * primeiro registro vinculado ela não pode mais ser apagada
   * (`canHardDeletePatient` reprova, invariante 4 manda arquivar): o prontuário
   * passa a nascer em dois lugares e o conserto vira convivência.
   *
   * ⚠️ **Por que a frase NÃO é a `ALTERACAO_SEM_CONFIRMACAO`**: ela manda
   * *"confira nesta tela"*, e esta tela é um diálogo que não lista paciente
   * nenhum — seria falso no instante em que fosse escrito (B432). A
   * `CADASTRO_SEM_CONFIRMACAO` aponta para a lista de pacientes, e o furo do
   * gesto está declarado no docblock dela.
   *
   * ☠️ **A guarda `if (pending) return` conserta uma trava que era PINTURA**: o
   * `Button` do DS neutraliza o `onClick` quando `loading`, mas este é
   * `type="submit"` e o formulário submetia assim mesmo. Medido pela grade —
   * seis membros nesta fatia, e neste o preço da pintura é uma ficha duplicada.
   */
  async function onSubmit(values: FormValues) {
    if (pending) return;
    setPending(true);
    const res = await chamarAction(
      () =>
        createPatient({
          name: values.name,
          birthDate: values.birthDate || null,
          phone: values.phone || null,
          cpf: values.cpf || null,
          sex: values.sex || null,
          stageId: defaultStageId,
        }),
      {
        semResposta: CADASTRO_SEM_CONFIRMACAO,
        rotulo: "paciente-cadastrar",
        executarGesto: () => router.refresh(),
      },
    );
    setPending(false);
    /* `null` quer dizer *quem clicou já foi avisado pelo helper*. O formulário
       fica ABERTO e preenchido: o desfecho é incerto e perder o que foi digitado
       seria defeito pior que o consertado. */
    if (!res) return;
    if (!res.ok) {
      // Erros de campo mais prováveis vêm do CPF/telefone.
      if (res.error.toLowerCase().includes("cpf")) {
        form.setError("cpf", { message: res.error });
      } else if (res.error.toLowerCase().includes("telefone")) {
        form.setError("phone", { message: res.error });
      } else {
        toast.error(res.error);
      }
      return;
    }
    toast.success(`Paciente ${values.name} cadastrado.`);
    form.reset();
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Novo paciente</DialogTitle>
          <DialogDescription>
            Só o nome é obrigatório. Complete o resto quando precisar.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            noValidate
            className="flex flex-col gap-4"
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nome completo</FormLabel>
                  <FormControl>
                    <Input autoComplete="off" placeholder="Maria da Silva" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="birthDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nascimento</FormLabel>
                    <FormControl>
                      <Input type="date" max={new Date().toISOString().slice(0, 10)} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="sex"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Sexo</FormLabel>
                    <Select
                      value={field.value || undefined}
                      onValueChange={field.onChange}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Não informar" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="F">Feminino</SelectItem>
                        <SelectItem value="M">Masculino</SelectItem>
                        <SelectItem value="OUTRO">Outro</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Telefone</FormLabel>
                    <FormControl>
                      <Input
                        type="tel"
                        inputMode="tel"
                        placeholder="(11) 98888-7777"
                        {...field}
                        onChange={(e) => field.onChange(maskPhoneInput(e.target.value))}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="cpf"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>CPF</FormLabel>
                    <FormControl>
                      <Input
                        inputMode="numeric"
                        placeholder="123.456.789-09"
                        {...field}
                        onChange={(e) => field.onChange(maskCpfInput(e.target.value))}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button type="submit" loading={pending}>
                Cadastrar paciente
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
