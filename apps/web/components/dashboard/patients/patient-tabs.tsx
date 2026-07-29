"use client";

import { useCallback } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@repo/ui/tabs";

const VALID = ["visao-geral", "consultas", "procedimentos", "documentos", "dados"] as const;

/**
 * Tabs da ficha, controladas pela URL (?tab=…): links como "Editar" →
 * ?tab=dados funcionam mesmo sem remontar a página, e a tab sobrevive a
 * refresh/compartilhamento. Conteúdo chega server-rendered via props.
 */
export function PatientTabs({
  overview,
  consultas,
  procedimentos,
  documentos,
  dados,
}: {
  overview: React.ReactNode;
  consultas: React.ReactNode;
  /** Aba de procedimentos (Épico 31): o que já foi feito neste paciente. */
  procedimentos: React.ReactNode;
  documentos: React.ReactNode;
  dados: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const param = searchParams.get("tab") ?? "visao-geral";
  const tab = (VALID as readonly string[]).includes(param) ? param : "visao-geral";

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
        <TabsTrigger value="visao-geral">Visão geral</TabsTrigger>
        {/* "Histórico" (não "Encontros"): o rótulo colidia com o /encontros da
            barra lateral, que lista outra entidade (sessões do scribe). O valor
            do param segue "consultas" para não quebrar links existentes (B15). */}
        <TabsTrigger value="consultas">Histórico</TabsTrigger>
        <TabsTrigger value="procedimentos">Procedimentos</TabsTrigger>
        <TabsTrigger value="documentos">Documentos</TabsTrigger>
        <TabsTrigger value="dados">Dados</TabsTrigger>
      </TabsList>
      <TabsContent value="visao-geral">{overview}</TabsContent>
      <TabsContent value="consultas">{consultas}</TabsContent>
      <TabsContent value="procedimentos">{procedimentos}</TabsContent>
      <TabsContent value="documentos">{documentos}</TabsContent>
      <TabsContent value="dados">{dados}</TabsContent>
    </Tabs>
  );
}
