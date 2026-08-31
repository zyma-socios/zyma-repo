"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Download, FileText, Search, Stethoscope } from "lucide-react";
import { toast } from "sonner";
import {
  AVISO_DOWNLOAD_SEM_VALIDADE,
  FALHA_AO_BAIXAR_DOCUMENTO,
  DOCUMENT_KIND_LABEL,
  DocumentKindSchema,
  type DocumentKind,
} from "@repo/contracts";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { Pagination } from "@repo/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { getDocumentUrl } from "@/lib/actions/documents";
import { AvisoModoTeste } from "@/components/assinatura/aviso-modo-teste";
import { EmptyState } from "@/components/dashboard/empty-state";
import { InfoHint } from "@/components/dashboard/info-hint";

/**
 * Lista de documentos emitidos (Épico 4) — usada na página /documentos
 * (variante completa, filtros na URL) e na aba Documentos da ficha
 * (variant="compact": sem filtros nem coluna de paciente).
 * Tolerante ao Épico 5: `signed` vira badge "Assinado ICP" quando presente.
 */

export interface DocumentRow {
  id: string;
  createdAtISO: string;
  kind: DocumentKind;
  title: string;
  patientId: string;
  patientName: string;
  issuerName: string;
  /** Sessão de consulta de origem (para "Ver consulta"), se resolvida. */
  sessionId: string | null;
  /** Assinatura ICP (Épico 5) — badge quando true. */
  signed?: boolean;
  /**
   * Qual adapter produziu a assinatura, lido da COLUNA `signatureAdapter`.
   *
   * 🔴 Do banco, e não da env: um documento assinado pelo mock durante o beta
   * tem de continuar marcado depois de a Certillion real entrar no ar
   * (AC-2.2.3). Se este badge lesse `SIGNATURE_ADAPTER`, o acervo inteiro do
   * beta passaria a parecer válido de um deploy para o outro.
   *
   * `null` é documento anterior à migration do sprint 2 — "não sabemos", e
   * por isso NÃO ganha o aviso: marcar por suposição inverteria o erro.
   */
  signatureAdapter?: string | null;
}

const KIND_BADGE: Record<DocumentKind, "info" | "success" | "warning"> = {
  RECEITA: "success",
  ATESTADO: "info",
  PEDIDO_EXAME: "warning",
};

export function DocumentsList({
  documents,
  patients = [],
  variant = "full",
  total,
  page = 1,
  totalPages = 1,
}: {
  documents: DocumentRow[];
  /** Para o filtro por paciente (variante completa). */
  patients?: { id: string; name: string }[];
  variant?: "full" | "compact";
  /** Total no FILTRO inteiro, não na página. */
  total?: number;
  page?: number;
  totalPages?: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [busyId, setBusyId] = useState<string | null>(null);

  const compact = variant === "compact";

  function updateParams(patch: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === "" || value === "todos") params.delete(key);
      else params.set(key, value);
    }
    params.delete("p"); // filtro novo volta para a primeira página
    startTransition(() => {
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    });
  }

  /** Href de uma página, preservando os filtros da URL. */
  function pageHref(target: number) {
    const params = new URLSearchParams(searchParams.toString());
    if (target > 1) params.set("p", String(target));
    else params.delete("p");
    const qs = params.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  }

  /**
   * ☠️ O CLIQUE SEMPRE RESPONDE, E O BOTÃO SEMPRE DESTRAVA.
   *
   * `onClick={() => download(row)}` DESCARTA esta promessa: se ela rejeitar, o
   * React não mostra nada e sobra um `unhandledrejection` (achado 🔴 dos gates
   * `conserta-design-ruim` e `acessibilidade` A10 da 3ª rodada — medido no
   * navegador: **zero** toasts, botão inalterado).
   *
   * 🔴 Aqui o silêncio tem uma segunda cara: `busyId` ficava preso no `row.id`
   * para sempre, então o botão girava em `loading` sem fim — resposta nenhuma E
   * nenhuma segunda tentativa possível. Por isso o `finally`.
   *
   * 🔴 E esta é a lista que o aviso da emissão manda o médico usar (*"baixe
   * pela lista de documentos"*). Sem resposta, ele conclui que não saiu nada e
   * emite a SEGUNDA receita sobre o mesmo ato clínico — sem exclusão
   * (invariante 4), sem backfill (D56), sem reescrita do PDF (invariante 6).
   *
   * ⚠️ A action já não rejeita mais (devolve `{ ok: false }` com frase para o
   * médico). Este `catch` é a OUTRA ponta e não é redundância: server action
   * falha também ANTES de chegar ao servidor — rede caiu, deploy trocou no
   * meio, resposta não desserializa. Aí não há `{ ok: false }` que chegue.
   */
  async function download(row: DocumentRow) {
    setBusyId(row.id);
    try {
      const res = await getDocumentUrl(row.id);
      if (!res.ok || !res.data) {
        toast.error(res.ok ? FALHA_AO_BAIXAR_DOCUMENTO : res.error);
        return;
      }
      /*
       * TERCEIRA superfície do aviso de modo teste (feature 2.2, item 5). O
       * download é o momento em que o papel sai do sistema — é aqui que o médico
       * está prestes a entregar ao paciente ou à farmácia, e é o último ponto em
       * que dá para dizer que aquilo não vale.
       *
       * ⚠️ Lê a COLUNA, não a env: o acervo assinado pelo mock durante o beta
       * continua avisando depois de a Certillion real entrar (AC-2.2.3).
       * ⚠️ `duration` longo de propósito — é a única superfície das três que
       * desaparece sozinha, e um aviso jurídico que some em 4 s não avisou.
       */
      if (row.signatureAdapter === "mock") {
        /* Texto ÚNICO, de `@repo/contracts`: a mesma frase já foi escrita à mão
           três vezes neste sprint (achado A14). */
        toast.warning(AVISO_DOWNLOAD_SEM_VALIDADE.titulo, {
          description: AVISO_DOWNLOAD_SEM_VALIDADE.descricao,
          duration: 10_000,
        });
      }
      window.open(res.data.url, "_blank", "noopener");
    } catch {
      /* O erro NÃO vai para a tela: quem tem o diagnóstico é o servidor, que já
         registrou (`captureIssue`), e mensagem de exceção é vocabulário de dev
         — o médico está com o paciente na frente. */
      toast.error(FALHA_AO_BAIXAR_DOCUMENTO);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {!compact && (
        <form
          role="search"
          aria-label="Filtrar documentos"
          onSubmit={(e) => {
            e.preventDefault();
            updateParams({ q: q.trim() || null });
          }}
          className="flex flex-wrap items-end gap-3"
        >
          <div className="relative min-w-56 flex-1">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              strokeWidth={1.5}
            />
            <Input
              aria-label="Buscar por título"
              placeholder="Buscar por título…"
              className="pl-9"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>

          <Select
            value={searchParams.get("tipo") ?? "todos"}
            onValueChange={(v) => updateParams({ tipo: v })}
          >
            <SelectTrigger aria-label="Filtrar por tipo" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os tipos</SelectItem>
              {DocumentKindSchema.options.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {DOCUMENT_KIND_LABEL[kind]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {patients.length > 0 && (
            <Select
              value={searchParams.get("paciente") ?? "todos"}
              onValueChange={(v) => updateParams({ paciente: v })}
            >
              <SelectTrigger aria-label="Filtrar por paciente" className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os pacientes</SelectItem>
                {patients.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <div className="flex items-end gap-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              De
              <Input
                type="date"
                aria-label="Emitidos a partir de"
                className="w-36"
                defaultValue={searchParams.get("de") ?? ""}
                onChange={(e) => updateParams({ de: e.target.value || null })}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              Até
              <Input
                type="date"
                aria-label="Emitidos até"
                className="w-36"
                defaultValue={searchParams.get("ate") ?? ""}
                onChange={(e) => updateParams({ ate: e.target.value || null })}
              />
            </label>
            <Button type="submit" variant="tonal" size="md" loading={isPending}>
              Filtrar
            </Button>
          </div>
        </form>
      )}

      {/* A regra "documento não se edita" só existia na descrição da página
          /documentos: quem chega pela ficha do paciente nunca a via, e quem
          errou uma receita procura um botão de editar que não existe. */}
      {compact ? (
        <h2 className="flex items-center gap-1.5 text-h2">
          Documentos emitidos
          <InfoHint label="Por que um documento emitido não é editado">
            Documento emitido não é alterado: ele fica registrado como saiu, com
            a data e quem assinou. Se algo saiu errado, emita outro na consulta,
            e o anterior continua no histórico.
          </InfoHint>
        </h2>
      ) : (
        typeof total === "number" && (
          <div className="flex items-center gap-1.5">
            <p aria-live="polite" className="text-sm text-text-2">
              {total === 0
                ? "Nenhum documento encontrado."
                : `${total} documento${total > 1 ? "s" : ""} encontrado${total > 1 ? "s" : ""}.`}
            </p>
            <InfoHint label="Por que um documento emitido não é editado">
              Documento emitido não é alterado: ele fica registrado como saiu,
              com a data e quem assinou. Se algo saiu errado, emita outro na
              consulta, e o anterior continua no histórico.
            </InfoHint>
          </div>
        )
      )}

      {documents.length === 0 ? (
        <EmptyState
          icon={<FileText strokeWidth={1.5} />}
          title={
            compact ? "Nenhum documento deste paciente" : "Nenhum documento por aqui"
          }
          description="Receitas, atestados e pedidos de exame emitidos nas consultas aparecem aqui, prontos para baixar."
          /* Empty state sem saída não ensina nada: documento nasce na
             consulta, então a única ação coerente é ir para lá. */
          action={
            <Button asChild variant="tonal" size="md">
              <Link href="/encontros">
                <Stethoscope aria-hidden className="size-4" strokeWidth={1.5} />
                Ver consultas
              </Link>
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
          {documents.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"
            >
              <div className="min-w-0 flex-1 basis-56">
                <p className="truncate font-semibold">{row.title}</p>
                <p className="mt-0.5 text-xs text-text-2">
                  {format(new Date(row.createdAtISO), "d 'de' MMM 'de' yyyy · HH:mm", {
                    locale: ptBR,
                  })}
                  {" · "}
                  {row.issuerName}
                  {!compact && (
                    <>
                      {" · "}
                      <Link
                        href={`/pacientes/${row.patientId}`}
                        className="rounded-sm font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {row.patientName}
                      </Link>
                    </>
                  )}
                </p>
              </div>

              {/* `flex-wrap` MEDIDO no gate do sprint 2 (bancada a 375px): com
                  três badges a fileira dispunha de 309px e os três somavam
                  309,1px — o terceiro era espremido e quebrava dentro da
                  pílula (2 linhas com "Receita", 3 com "Pedido de exame").
                  Com o wrap ele desce inteiro, e a altura da fileira para de
                  depender do rótulo do kind. */}
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={KIND_BADGE[row.kind]}>
                  {DOCUMENT_KIND_LABEL[row.kind]}
                </Badge>
                {row.signed && <Badge variant="primary">Assinado ICP</Badge>}
                {row.signed && row.signatureAdapter === "mock" && (
                  <AvisoModoTeste contexto="linha" />
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {row.sessionId && (
                  <Button asChild variant="ghost" size="sm">
                    <Link href={`/encontros/${row.sessionId}/revisao`}>
                      <Stethoscope aria-hidden className="size-4" strokeWidth={1.5} />
                      Ver consulta
                    </Link>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="tonal"
                  size="sm"
                  loading={busyId === row.id}
                  onClick={() => download(row)}
                >
                  <Download aria-hidden className="size-4" strokeWidth={1.5} />
                  Baixar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Saiu o "Carregar mais" por ?n= crescente (refazia a consulta inteira
          maior a cada clique e travava em 500 sem avisar). Entra o padrão
          único de paginação do app, com o estado na URL. */}
      {!compact && (
        <Pagination
          page={page}
          totalPages={totalPages}
          hrefFor={pageHref}
          label="documentos"
          total={total}
        />
      )}
    </div>
  );
}
