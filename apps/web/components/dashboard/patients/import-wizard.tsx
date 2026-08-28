"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Download, FileUp } from "lucide-react";
import { toast } from "sonner";
import { ImportRowSchema } from "@repo/contracts";
import { Button } from "@repo/ui/button";
import { cn } from "@repo/ui/cn";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Label } from "@repo/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { CADASTRO_SEM_CONFIRMACAO } from "@repo/contracts";
import { chamarAction } from "@/lib/chamar-action";
import { bulkCreatePatients } from "@/lib/actions/patients";

/*
 * Importar planilha (handoff §3): modelo → upload → mapear → preview validado
 * → confirmar. CSV via papaparse, XLSX via SheetJS — ambos dynamic import
 * para não pesar o bundle do board.
 */

type Step = "upload" | "map" | "preview" | "done";

const TARGET_FIELDS = [
  { key: "name", label: "Nome", required: true },
  { key: "birthDate", label: "Nascimento", required: false },
  { key: "phone", label: "Telefone", required: false },
  { key: "cpf", label: "CPF", required: false },
] as const;
type TargetField = (typeof TARGET_FIELDS)[number]["key"];

interface ParsedSheet {
  headers: string[];
  rows: Record<string, string>[];
}

interface ValidatedRow {
  index: number;
  raw: Record<TargetField, string>;
  data?: { name: string; birthDate: Date | null; phone: string | null; cpf: string | null };
  error?: string;
}

function guessMapping(headers: string[]): Record<TargetField, string> {
  const find = (re: RegExp) => headers.find((h) => re.test(h.toLowerCase())) ?? "";
  return {
    name: find(/nome|name|paciente/),
    birthDate: find(/nasc|birth|data/),
    phone: find(/tele|fone|cel|whats|phone/),
    cpf: find(/cpf|documento/),
  };
}

const MODEL_ROWS = [
  ["Nome", "Nascimento", "Telefone", "CPF"],
  ["Maria da Silva", "15/03/1980", "(11) 98888-7777", ""],
  ["João Souza", "02/11/1975", "(21) 97777-6666", ""],
];

export function ImportWizard({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("upload");
  const [sheet, setSheet] = useState<ParsedSheet | null>(null);
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<Record<TargetField, string>>({
    name: "",
    birthDate: "",
    phone: "",
    cpf: "",
  });
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ created: number; skipped: number } | null>(null);

  function reset() {
    setStep("upload");
    setSheet(null);
    setFileName("");
    setResult(null);
    setPending(false);
  }

  function close(o: boolean) {
    onOpenChange(o);
    if (!o) reset();
  }

  /* ── Passo 1: modelo + upload ─────────────────────────────────────── */

  function downloadCsvModel() {
    const csv = MODEL_ROWS.map((r) => r.join(";")).join("\r\n");
    // BOM faz o Excel abrir o CSV como UTF-8.
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    triggerDownload(blob, "modelo-pacientes.csv");
  }

  async function downloadXlsxModel() {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.aoa_to_sheet(MODEL_ROWS);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Pacientes");
    const out = XLSX.write(wb, { type: "array", bookType: "xlsx" });
    triggerDownload(
      new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
      "modelo-pacientes.xlsx",
    );
  }

  function triggerDownload(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function onFile(file: File) {
    setFileName(file.name);
    try {
      const parsed = file.name.toLowerCase().endsWith(".csv")
        ? await parseCsv(file)
        : await parseXlsx(file);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        toast.error("Arquivo vazio ou sem cabeçalho.");
        return;
      }
      setSheet(parsed);
      setMapping(guessMapping(parsed.headers));
      setStep("map");
    } catch {
      toast.error("Não foi possível ler o arquivo. Use CSV ou XLSX.");
    }
  }

  async function parseCsv(file: File): Promise<ParsedSheet> {
    const Papa = (await import("papaparse")).default;
    return new Promise((resolve, reject) => {
      Papa.parse<Record<string, string>>(file, {
        header: true,
        skipEmptyLines: "greedy",
        complete: (res) => {
          const headers = (res.meta.fields ?? []).filter(Boolean);
          resolve({ headers, rows: res.data });
        },
        error: reject,
      });
    });
  }

  async function parseXlsx(file: File): Promise<ParsedSheet> {
    const XLSX = await import("xlsx");
    const wb = XLSX.read(await file.arrayBuffer(), { cellDates: false });
    const ws = wb.Sheets[wb.SheetNames[0]!];
    if (!ws) return { headers: [], rows: [] };
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
      defval: "",
      raw: false,
    });
    const headers = Object.keys(rows[0] ?? {});
    return {
      headers,
      rows: rows.map((r) =>
        Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? "").trim()])),
      ),
    };
  }

  /* ── Passo 3: preview validado (Zod) ──────────────────────────────── */

  const validated: ValidatedRow[] = useMemo(() => {
    if (!sheet || step === "upload" || step === "map") return [];
    return sheet.rows.map((row, index) => {
      const raw: Record<TargetField, string> = {
        name: mapping.name ? (row[mapping.name] ?? "") : "",
        birthDate: mapping.birthDate ? (row[mapping.birthDate] ?? "") : "",
        phone: mapping.phone ? (row[mapping.phone] ?? "") : "",
        cpf: mapping.cpf ? (row[mapping.cpf] ?? "") : "",
      };
      const parsed = ImportRowSchema.safeParse({
        name: raw.name,
        birthDate: raw.birthDate || null,
        phone: raw.phone || null,
        cpf: raw.cpf || null,
      });
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const fieldLabel =
          TARGET_FIELDS.find((f) => f.key === issue?.path[0])?.label ?? "Linha";
        return { index, raw, error: `${fieldLabel}: ${issue?.message ?? "inválido"}` };
      }
      return {
        index,
        raw,
        data: {
          name: parsed.data.name,
          birthDate: parsed.data.birthDate ?? null,
          phone: parsed.data.phone ?? null,
          cpf: parsed.data.cpf ?? null,
        },
      };
    });
  }, [sheet, mapping, step]);

  const valid = validated.filter((r) => r.data);
  const invalid = validated.filter((r) => r.error);

  /**
   * ☠️ IMPORTAR A PLANILHA — **B446**, fatia 5. Classe de ESCRITA, e a única que
   * MULTIPLICA.
   *
   * 🔴 `patient.createMany` roda **sem `skipDuplicates`**. Repetir não cria uma
   * ficha duplicada: cria a **leva inteira** de novo, com o tamanho da planilha.
   * O contrato aceita até 2000 linhas.
   *
   * ⚠️ Divide a `CADASTRO_SEM_CONFIRMACAO` com o cadastro avulso, e a
   * conferência de que o contexto é o mesmo foi feita: o que difere entre eles é
   * o VOLUME; o que a frase promete depende só de onde está a evidência, e nos
   * dois ela está na lista de pacientes. *"Confira nesta tela"* seria falso aqui
   * também — o assistente está no passo de conferência, que mostra a PLANILHA e
   * não a lista.
   *
   * ☠️ **A guarda `if (pending) return` é a única desta fatia num botão
   * `type="button"`**, e por isso é a única que não conserta a pintura do
   * `type="submit"` — aqui o `onClick` neutralizado do DS já barrava. Ela fica
   * pelo mesmo motivo que a guarda de baixo existe: a decisão de travar é do
   * handler, e deixá-la só no componente de UI é pôr a trava no consumidor.
   */
  async function confirmImport() {
    if (pending) return;
    setPending(true);
    const res = await chamarAction(
      () => bulkCreatePatients({ patients: valid.map((r) => r.data!) }),
      {
        semResposta: CADASTRO_SEM_CONFIRMACAO,
        rotulo: "pacientes-importar-planilha",
        executarGesto: () => router.refresh(),
      },
    );
    setPending(false);
    /* `null` quer dizer *quem clicou já foi avisado pelo helper*. O passo de
       conferência FICA: o desfecho é incerto e ir para "concluído" afirmaria uma
       importação que ninguém observou. */
    if (!res) return;
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setResult({ created: res.data?.created ?? valid.length, skipped: invalid.length });
    setStep("done");
    router.refresh();
  }

  const stepIndex = { upload: 1, map: 2, preview: 3, done: 4 }[step];

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Cadastrar vários pacientes</DialogTitle>
          <DialogDescription>
            Importe uma planilha (CSV ou XLSX) e crie todos de uma vez. Passo{" "}
            {stepIndex} de 4 ·{" "}
            {step === "upload"
              ? "envie o arquivo (baixe o modelo se quiser um ponto de partida)"
              : step === "map"
                ? "relacione as colunas da sua planilha aos campos"
                : step === "preview"
                  ? "confira antes de importar"
                  : "resultado"}
          </DialogDescription>
        </DialogHeader>

        {step === "upload" && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="md" onClick={downloadCsvModel}>
                <Download aria-hidden className="size-4" strokeWidth={1.5} />
                Baixar modelo CSV
              </Button>
              <Button type="button" variant="secondary" size="md" onClick={downloadXlsxModel}>
                <Download aria-hidden className="size-4" strokeWidth={1.5} />
                Baixar modelo XLSX
              </Button>
            </div>
            <label
              htmlFor="import-file"
              className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border px-6 py-10 text-center transition-colors hover:border-primary"
            >
              <FileUp aria-hidden className="size-8 text-muted" strokeWidth={1.5} />
              <span className="text-sm font-semibold">
                {fileName || "Clique para escolher o arquivo"}
              </span>
              <span className="text-xs text-muted">CSV ou XLSX, até 2000 linhas</span>
              <input
                id="import-file"
                type="file"
                accept=".csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onFile(f);
                }}
              />
            </label>
          </div>
        )}

        {step === "map" && sheet && (
          <div className="flex flex-col gap-4">
            {TARGET_FIELDS.map((f) => (
              <div key={f.key} className="grid grid-cols-2 items-center gap-3">
                <Label htmlFor={`map-${f.key}`}>
                  {f.label}
                  {f.required && <span className="text-danger"> *</span>}
                </Label>
                <Select
                  value={mapping[f.key] || "__none__"}
                  onValueChange={(v) =>
                    setMapping((m) => ({ ...m, [f.key]: v === "__none__" ? "" : v }))
                  }
                >
                  <SelectTrigger id={`map-${f.key}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Não importar</SelectItem>
                    {sheet.headers.map((h) => (
                      <SelectItem key={h} value={h}>
                        {h}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setStep("upload")}>
                Voltar
              </Button>
              <Button
                type="button"
                disabled={!mapping.name}
                onClick={() => setStep("preview")}
              >
                Ver preview
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === "preview" && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-3 text-sm">
              <span className="inline-flex items-center gap-1.5 text-primary">
                <CircleCheck aria-hidden className="size-4" strokeWidth={2} />
                {valid.length} válida{valid.length !== 1 && "s"}
              </span>
              {invalid.length > 0 && (
                <span className="inline-flex items-center gap-1.5 text-danger">
                  <CircleAlert aria-hidden className="size-4" strokeWidth={2} />
                  {invalid.length} com erro (serão ignoradas)
                </span>
              )}
            </div>
            <div className="max-h-72 overflow-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface-2 text-left text-xs text-text-2">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Nome</th>
                    <th className="px-3 py-2 font-semibold">Nascimento</th>
                    <th className="px-3 py-2 font-semibold">Telefone</th>
                    <th className="px-3 py-2 font-semibold">CPF</th>
                    <th className="px-3 py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {validated.slice(0, 100).map((r) => (
                    <tr
                      key={r.index}
                      className={cn("border-t border-border", r.error && "bg-danger/5")}
                    >
                      <td className="max-w-40 truncate px-3 py-2">{r.raw.name || "—"}</td>
                      <td className="px-3 py-2">{r.raw.birthDate || "—"}</td>
                      <td className="px-3 py-2">{r.raw.phone || "—"}</td>
                      <td className="px-3 py-2">{r.raw.cpf || "—"}</td>
                      <td className="px-3 py-2">
                        {r.error ? (
                          <span className="text-xs font-medium text-danger">{r.error}</span>
                        ) : (
                          <span className="text-xs text-primary">OK</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {validated.length > 100 && (
                <p className="border-t border-border px-3 py-2 text-xs text-muted">
                  Mostrando 100 de {validated.length} linhas.
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setStep("map")}>
                Voltar
              </Button>
              <Button
                type="button"
                loading={pending}
                disabled={valid.length === 0}
                onClick={confirmImport}
              >
                Importar {valid.length} paciente{valid.length !== 1 && "s"}
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === "done" && result && (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <span className="inline-flex size-12 items-center justify-center rounded-full bg-sec-container text-on-sec-container">
              <CircleCheck aria-hidden className="size-6" strokeWidth={1.5} />
            </span>
            <p className="text-base font-semibold">
              {result.created} paciente{result.created !== 1 && "s"} importado
              {result.created !== 1 && "s"}
            </p>
            {result.skipped > 0 && (
              <p className="text-sm text-text-2">
                {result.skipped} linha{result.skipped !== 1 && "s"} inválida
                {result.skipped !== 1 && "s"} ignorada{result.skipped !== 1 && "s"}.
              </p>
            )}
            <Button type="button" className="mt-2" onClick={() => close(false)}>
              Concluir
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
