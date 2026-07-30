"use client";

import { useCallback } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/tabs";

/**
 * Tabs da ficha, controladas pela URL (?tab=…): links como "Editar" →
 * ?tab=dados funcionam mesmo sem remontar a página, e a tab sobrevive a
 * refresh/compartilhamento. Conteúdo chega server-rendered via props.
 *
 * `importados` é OPCIONAL: só entra para quem tem `prontuario:read_content`
 * (registro importado é conteúdo clínico). Sem a prop, a aba nem existe — não
 * é um placeholder "restrito", é ausência (SPEC 1.3).
 */
export function PatientTabs({
  overview,
  consultas,
  procedimentos,
  documentos,
  importados,
  dados,
}: {
  overview: React.ReactNode;
  consultas: React.ReactNode;
  /** Aba de procedimentos (Épico 31): o que já foi feito neste paciente. */
  procedimentos: React.ReactNode;
  documentos: React.ReactNode;
  /** Registros importados (Sprint 1) — só para papéis com read_content. */
  importados?: React.ReactNode;
  dados: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const tabs = [
    { value: "visao-geral", label: "Visão geral", node: overview },
    // "Histórico" (não "Encontros"): o rótulo colidia com o /encontros da barra
    // lateral, que lista outra entidade (sessões do scribe). O valor do param
    // segue "consultas" para não quebrar links existentes (B15).
    { value: "consultas", label: "Histórico", node: consultas },
    { value: "procedimentos", label: "Procedimentos", node: procedimentos },
    { value: "documentos", label: "Documentos", node: documentos },
    ...(importados != null
      ? [{ value: "importados", label: "Importados", node: importados }]
      : []),
    { value: "dados", label: "Dados", node: dados },
  ];
  const valid = tabs.map((t) => t.value);
  const param = searchParams.get("tab") ?? "visao-geral";
  const tab = valid.includes(param) ? param : "visao-geral";

  const onChange = useCallback(
    (value: string) => {
      // Shallow routing: troca instantânea (sem RSC roundtrip); o
      // useSearchParams acompanha o history.replaceState no App Router.
      const qs = new URLSearchParams(searchParams);
      if (value === "visao-geral") qs.delete("tab");
      else qs.set("tab", value);
      window.history.replaceState(null, "", `${pathname}${qs.size ? `?${qs}` : ""}`);
    },
    [pathname, searchParams],
  );

  return (
    <Tabs value={tab} onValueChange={onChange}>
      <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
        {tabs.map((t) => (
          <TabsTrigger key={t.value} value={t.value}>
            {t.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((t) => (
        <TabsContent key={t.value} value={t.value}>
          {t.node}
        </TabsContent>
      ))}
    </Tabs>
  );
}
