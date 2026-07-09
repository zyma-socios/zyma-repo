"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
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
import { updatePatient } from "@/lib/actions/patients";
import { maskCpfInput, maskPhoneInput } from "@/lib/masks";

const FormSchema = z.object({
  name: z.string().min(2, "Informe o nome."),
  birthDate: z.string().optional(),
  phone: z.string().optional(),
  cpf: z.string().optional(),
  sex: z.enum(["", "F", "M", "OUTRO"]).optional(),
});
type FormValues = z.infer<typeof FormSchema>;

export interface EditablePatient {
  id: string;
  name: string;
  birthDateISO: string | null;
  phone: string | null;
  cpf: string | null;
  sex: "F" | "M" | "OUTRO" | null;
}

/** Tab "Dados" da ficha: edição dos dados cadastrais (valida no server). */
export function EditPatientForm({ patient }: { patient: EditablePatient }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      name: patient.name,
      birthDate: patient.birthDateISO ? patient.birthDateISO.slice(0, 10) : "",
      phone: patient.phone ? maskPhoneInput(patient.phone) : "",
      cpf: patient.cpf ? maskCpfInput(patient.cpf) : "",
      sex: patient.sex ?? "",
    },
  });

  async function onSubmit(values: FormValues) {
    setPending(true);
    const res = await updatePatient({
      patientId: patient.id,
      name: values.name,
      birthDate: values.birthDate || null,
      phone: values.phone || null,
      cpf: values.cpf || null,
      sex: values.sex || null,
    });
    setPending(false);
    if (!res.ok) {
      if (res.error.toLowerCase().includes("cpf")) {
        form.setError("cpf", { message: res.error });
      } else if (res.error.toLowerCase().includes("telefone")) {
        form.setError("phone", { message: res.error });
      } else {
        toast.error(res.error);
      }
      return;
    }
    toast.success("Dados do paciente atualizados.");
    router.refresh();
  }

  return (
    <Card className="w-full p-6">
      <h2 className="mb-4 text-lg font-bold">Dados cadastrais</h2>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          noValidate
          className="flex flex-col gap-4"
        >
          <div className="grid gap-4 lg:grid-cols-2">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nome completo</FormLabel>
                  <FormControl>
                    <Input autoComplete="off" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FormField
              control={form.control}
              name="birthDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nascimento</FormLabel>
                  <FormControl>
                    <Input
                      type="date"
                      max={new Date().toISOString().slice(0, 10)}
                      {...field}
                    />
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
                  <Select value={field.value || undefined} onValueChange={field.onChange}>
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
          <div className="flex justify-end">
            <Button type="submit" loading={pending}>
              Salvar alterações
            </Button>
          </div>
        </form>
      </Form>
    </Card>
  );
}
