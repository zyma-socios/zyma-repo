"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileText } from "lucide-react";
import { toast } from "sonner";
import {
  AVISO_DOWNLOAD_SEM_VALIDADE,
  EMISSAO_SEM_CONFIRMACAO,
  FALHA_AO_BAIXAR_DOCUMENTO,
  DOCUMENT_KIND_LABEL,
  ENCOUNTER_TYPE_LABEL,
  type DocumentKind,
  type EncounterType,
  type StructuredProntuario,
} from "@repo/contracts";
import { documentsForEncounter } from "@repo/core";
import { Button } from "@repo/ui/button";
import { Card } from "@repo/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Label } from "@repo/ui/label";
import { Textarea } from "@repo/ui/textarea";
import { getDocumentUrl, issueDocument } from "@/lib/actions/documents";
import { rotuloDeArtefato } from "@/lib/rotulo-de-artefato";

export interface IssuedDocument {
  id: string;
  kind: DocumentKind;
  title: string;
  createdAtISO: string;
  /**
   * Qual adapter assinou, lido da COLUNA `signatureAdapter`.
   *
   * ⚠️ Este painel é a QUARTA superfície de download (achado A2 do gate
   * `testar-sistema:features`), e fica na MESMA tela do painel de assinatura
   * — o médico vê o aviso de modo teste de um lado e baixava sem aviso do
   * outro. `null` é documento anterior à migration do sprint 2.
   */
  signatureAdapter?: string | null;
}

/** Sugestão de corpo por tipo, a partir do prontuário aprovado. */
function suggestBody(kind: DocumentKind, s: StructuredProntuario): string {
  if (kind === "RECEITA") {
    return (s.prescricoes ?? []).map((p, i) => `${i + 1}. ${p}`).join("\n") || "1. ";
  }
  if (kind === "ATESTADO") {
    return "Atesto, para os devidos fins, que o(a) paciente esteve em consulta médica nesta data, necessitando de afastamento de suas atividades por ___ dia(s).";
  }
  return (s.hipotesesDiagnosticas ?? [])
    .map((h) => `Solicito avaliação/exames para investigação de: ${h}.`)
    .join("\n") || "Solicito os seguintes exames: ";
}

export function DocumentsPanel({
  sessionId,
  patientId,
  entryId,
  structured,
  documents,
  enabled,
  encounterType,
}: {
  sessionId: string;
  patientId: string;
  entryId: string | null;
  structured: StructuredProntuario;
  documents: IssuedDocument[];
  enabled: boolean;
  /** Decide QUAIS documentos este encontro emite (Épico 29). */
  encounterType: EncounterType;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<DocumentKind | null>(null);
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);

  function open(k: DocumentKind) {
    setKind(k);
    setBody(suggestBody(k, structured));
  }

  /**
   * ☠️ O CLIQUE SEMPRE RESPONDE, E O BOTÃO SEMPRE DESTRAVA.
   *
   * `onClick={generate}` DESCARTA esta promessa: se ela rejeitar, o React não
   * mostra nada. Era o IRMÃO do achado 🔴 do `download` logo abaixo, vivo no
   * mesmo arquivo — `issueDocument` fazia a checagem do encontro fora do `try`
   * e rejeitava. Medido pelo gate, com o clique dado:
   *
   *     toasts no DOM      : 0
   *     botão "Gerar PDF"  : preso em aria-busy="true" PARA SEMPRE
   *
   * 🔴 Resposta nenhuma E nenhuma segunda ação possível — nem a de conferir. O
   * médico conclui que não saiu nada e emite a SEGUNDA receita sobre o mesmo
   * ato clínico, sem exclusão (invariante 4), sem backfill (D56), sem
   * reescrita do PDF assinado (invariante 6). Por isso o `finally`.
   *
   * ⚠️ A action já não rejeita mais (devolve `{ ok: false }` com frase para o
   * médico). Este `catch` é a OUTRA ponta e não é redundância: server action
   * falha também ANTES de chegar ao servidor — rede caiu, deploy trocou no
   * meio, resposta não desserializa. Aí não há `{ ok: false }` que chegue.
   *
   * ⛔ E o que ele mostra NÃO afirma que falhou (B432): daqui não dá para saber
   * se a linha foi gravada — `withTenant` é transação interativa e a resposta
   * pode ter se perdido na volta. A frase é do `@repo/contracts`, e vem
   * acompanhada do `router.refresh()`: mandar conferir a lista sem recarregá-la
   * é conselho vazio.
   */
  async function generate() {
    if (!kind) return;
    setPending(true);

    let res: Awaited<ReturnType<typeof issueDocument>>;
    /*
     * ⚠️ O `try` cobre A CHAMADA, e só ela — o mesmo desenho da fronteira do
     * commit em `issueDocument`. Envolver também o que vem depois faria uma
     * exceção do `window.open` dizer *"não recebemos confirmação"* sobre um
     * documento CONFIRMADO: a mesma classe de afirmação falsa (B432), só que
     * na ponta oposta.
     */
    try {
      res = await issueDocument({ patientId, entryId: entryId ?? undefined, sessionId, kind, body });
    } catch {
      /* O diálogo fica ABERTO de propósito: o corpo digitado é trabalho do
         médico e o desfecho é incerto — fechá-lo custaria o texto sem nenhum
         ganho. A lista atrás dele é recarregada para a instrução do toast ser
         executável. */
      router.refresh();
      toast.error(EMISSAO_SEM_CONFIRMACAO);
      return;
    } finally {
      setPending(false);
    }

    if (!res.ok) {
      toast.error(res.error);
      return;
    }

    /*
     * ═════════════════════════════════════════════════════════════════════
     * ☠️ `ok: true` QUER DIZER QUE O DOCUMENTO EXISTE — achado **R1** 🔴 do
     * gate `testar-sistema:falhas` (4ª rodada).
     *
     * A action só devolve `ok` DEPOIS do commit, e a URL é um passo posterior
     * a ele: pode faltar. Antes, uma falha nesse passo virava `ok: false`, o
     * painel mostrava *"Não foi possível gerar o documento agora. Tente de
     * novo"* e **retornava sem recarregar a lista** — o médico não via o
     * documento, clicava de novo, e saía a SEGUNDA receita válida com outro
     * protocolo sobre o mesmo ato clínico. Sem exclusão (invariante 4), sem
     * backfill (D56), sem reescrita do PDF assinado (invariante 6).
     *
     * Então aqui a lista é recarregada e o diálogo fecha SEMPRE. O que muda é
     * só o que o médico lê — e nenhuma das duas frases pode dizer que falhou,
     * porque não falhou.
     */
    setKind(null);
    router.refresh();
    const rotulo = DOCUMENT_KIND_LABEL[kind].toLowerCase();
    if (res.data?.url) {
      toast.success(`Documento gerado (${rotulo}).`);
      window.open(res.data.url, "_blank", "noopener");
      return;
    }
    toast.warning(
      `Documento gerado (${rotulo}). Não foi possível abrir o arquivo agora — baixe pela lista de documentos.`,
    );
  }

  /**
   * ☠️ O CLIQUE SEMPRE RESPONDE — o `onClick` abaixo DESCARTA esta promessa.
   *
   * `onClick={() => download(d.id)}` não espera nem trata: se esta função
   * rejeitar, o React não mostra nada, o botão não muda e sobra um
   * `unhandledrejection` (achado 🔴 dos gates `conserta-design-ruim` e
   * `acessibilidade` A10 da 3ª rodada — medido no navegador: **zero** toasts).
   *
   * 🔴 E o silêncio é caro exatamente AQUI: esta é a lista que o aviso da
   * emissão manda o médico usar (*"baixe pela lista de documentos"*). Sem
   * resposta, ele conclui que não saiu nada e emite a SEGUNDA receita sobre o
   * mesmo ato clínico — sem exclusão (invariante 4), sem backfill (D56), sem
   * reescrita do PDF assinado (invariante 6).
   *
   * ⚠️ A action já não rejeita mais (ela devolve `{ ok: false }` com frase para
   * o médico). Este `catch` é a OUTRA ponta e não é redundância: server action
   * também falha antes de chegar ao servidor — rede caiu, deploy trocou no
   * meio, resposta não desserializa. Nesses casos não há `{ ok: false }` que
   * chegue.
   */
  async function download(id: string) {
    try {
      const res = await getDocumentUrl(id);
      if (!res.ok || !res.data) {
        toast.error(res.ok ? FALHA_AO_BAIXAR_DOCUMENTO : res.error);
        return;
      }
      /* Mesmo aviso e mesma razão do `documents-list`: o download é o momento em
         que o papel sai do sistema. Ver o docblock de `IssuedDocument`. */
      if (documents.find((d) => d.id === id)?.signatureAdapter === "mock") {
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
    }
  }

  /*
   * Só os documentos que ESTE tipo emite (Épico 29). Antes o painel listava as
   * três opções sempre, porque só existia um tipo de encontro.
   *
   * Isto é a camada de conveniência: quem barra de verdade é `issueDocument`
   * no servidor, que refaz a mesma pergunta com o tipo lido do banco.
   */
  const allowed = documentsForEncounter(encounterType);

  return (
    <Card className="p-4">
      <h2 className="mb-3 text-h3 text-text">Documentos</h2>
      {!enabled && allowed.length > 0 && (
        <p className="mb-3 text-xs text-muted">
          Disponível após aprovar o prontuário.
        </p>
      )}
      {allowed.length === 0 ? (
        /* Exame não emite documento: o registro é o próprio prontuário. Dizer
           isso é melhor que um painel vazio, que parece defeito. */
        <p className="text-xs text-muted">
          Encontro do tipo {ENCOUNTER_TYPE_LABEL[encounterType].toLowerCase()} não
          emite documento: o registro fica no prontuário do paciente.
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {allowed.map((k) => (
            <Button
              key={k}
              type="button"
              variant="secondary"
              size="md"
              disabled={!enabled}
              onClick={() => open(k)}
              className="justify-start"
            >
              <FileText aria-hidden className="size-4" strokeWidth={1.5} />
              Gerar {DOCUMENT_KIND_LABEL[k].toLowerCase()}
            </Button>
          ))}
        </div>
      )}

      {documents.length > 0 && (
        <ul className="mt-4 flex flex-col gap-1.5 border-t border-border pt-3">
          {documents.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2">
              {/* 🔴 O MESMO rótulo do painel de assinatura, pela MESMA função:
                  dois documentos do mesmo tipo e paciente têm `title` idêntico,
                  e esta lista fica na mesma tela daquela. Consertar só um lado
                  seria consertar a instância, não a classe. */}
              <span className="min-w-0 truncate text-xs text-text-2">
                {rotuloDeArtefato(d)}
              </span>
              <button
                type="button"
                aria-label={`Baixar ${rotuloDeArtefato(d)}`}
                onClick={() => download(d.id)}
                className="relative toque-44 inline-flex size-8 shrink-0 items-center justify-center rounded-sm text-primary hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <Download aria-hidden className="size-4" strokeWidth={1.5} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!kind} onOpenChange={(o) => !o && setKind(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-text">
              {kind ? DOCUMENT_KIND_LABEL[kind] : ""}
            </DialogTitle>
            <DialogDescription>
              Revise o conteúdo: o PDF sai com cabeçalho da clínica, seus dados
              e a nota de emissão eletrônica (CFM 2.381/2024).
            </DialogDescription>
          </DialogHeader>

          {kind === "RECEITA" && (
            <p className="rounded-lg border border-warning/40 bg-surface-warning p-3 text-xs leading-relaxed text-text">
              <strong>Medicamentos de controle especial (Portaria 344):</strong>{" "}
              use o receituário físico por enquanto. A receita eletrônica de
              controlados exige integração com o SNCR (RDC Anvisa 1.000/2025),
              ainda não disponível na Zyma.
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="doc-body">Conteúdo</Label>
            <Textarea
              id="doc-body"
              rows={7}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setKind(null)}>
              Cancelar
            </Button>
            <Button type="button" loading={pending} onClick={generate}>
              Gerar PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
