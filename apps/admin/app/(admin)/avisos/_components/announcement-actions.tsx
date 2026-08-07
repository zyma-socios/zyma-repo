"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, Pencil, Send } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@repo/ui/alert-dialog";
import { Button } from "@repo/ui/button";
import type { AnnouncementRow } from "@repo/contracts";
import {
  archiveAnnouncement,
  countAnnouncementReach,
  publishAnnouncement,
} from "@/lib/actions/announcements";
import { AnnouncementEditor } from "./announcement-editor";

/**
 * As três ações de uma linha: editar, publicar e arquivar.
 *
 * PUBLICAR PASSA POR CONFIRMAÇÃO COM A CONTAGEM, e isso é acceptance criteria e
 * não enfeite: `audience` é um `Json` e ninguém confere segmentação depois que o
 * aviso saiu. A contagem é buscada quando o diálogo ABRE — não vem congelada da
 * linha renderizada pelo servidor, que pode ter minutos de idade — e é
 * recalculada de novo na escrita, porque entre confirmar e gravar ainda cabe uma
 * clínica entrar.
 *
 * O erro de cada ação vira uma mensagem inline na própria linha em vez de um
 * alert: publicar duas vezes (dois cliques, duas abas) responde 422 e a pessoa
 * precisa ler o motivo sem perder de vista de qual aviso ele fala.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * DUAS REGRAS DE TOQUE E FOCO QUE ESTES BOTÕES CARREGAM
 *
 * 1. **44px no card, 32px na tabela.** Abaixo de 640px a linha vira card
 *    (`table.tsx`) e estes três botões são a interação principal dele — o piso
 *    do DS §4.1 (regra 4) é 44px no toque. `size="sm"` dá 32, então a altura é
 *    forçada a `h-11` e volta a `sm:h-8` no desktop, onde a régua é densidade
 *    de mouse e não polegar.
 *
 * 2. **`aria-disabled`, nunca `disabled`, enquanto a ação corre.** Foi a
 *    decisão do Épico 25 (ver `packages/ui/src/button.tsx`): `disabled` num
 *    botão focado tira o elemento da árvore de acessibilidade e o foco cai no
 *    `<body>`. Aqui isso mordia duas vezes — o AlertDialog devolve o foco ao
 *    gatilho ao fechar (`use-restore-focus.ts`), e um gatilho já desabilitado
 *    engole o `focus()` em silêncio: confirmar "Arquivar" mandava a pessoa
 *    para o topo do documento.
 */
export function AnnouncementActions({ aviso }: { aviso: AnnouncementRow }) {
  const router = useRouter();
  const [editando, setEditando] = useState(false);
  const [confirmandoPublicar, setConfirmandoPublicar] = useState(false);
  const [confirmandoArquivar, setConfirmandoArquivar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function agir(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setErro(null);
    startTransition(async () => {
      const r = await fn();
      if (r.ok) {
        router.refresh();
        return;
      }
      setErro(r.error ?? "Não foi possível concluir a ação.");
    });
  }

  /** 44px no card do mobile, 32px na tabela do desktop. Ver o cabeçalho. */
  const ALTURA = "h-11 sm:h-8";

  /** Sem `disabled`: `aria-disabled` anuncia sem tirar o foco. Ver o cabeçalho. */
  const ocupado = {
    "aria-disabled": isPending || undefined,
    "aria-busy": isPending || undefined,
  } as const;

  function seLivre(fn: () => void) {
    return () => {
      if (isPending) return;
      fn();
    };
  }

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <div className="flex flex-wrap gap-2 sm:gap-1.5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={ALTURA}
          onClick={seLivre(() => setEditando(true))}
          {...ocupado}
        >
          <Pencil aria-hidden className="size-4" strokeWidth={1.5} />
          <span className="sm:sr-only lg:not-sr-only">Editar</span>
          <span className="sr-only">{aviso.title}</span>
        </Button>

        {aviso.state === "RASCUNHO" && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className={ALTURA}
            onClick={seLivre(() => setConfirmandoPublicar(true))}
            {...ocupado}
          >
            <Send aria-hidden className="size-4" strokeWidth={1.5} />
            <span className="sm:sr-only lg:not-sr-only">Publicar</span>
            <span className="sr-only">{aviso.title}</span>
          </Button>
        )}

        {aviso.state !== "ARQUIVADO" && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={ALTURA}
            onClick={seLivre(() => setConfirmandoArquivar(true))}
            {...ocupado}
          >
            <Archive aria-hidden className="size-4" strokeWidth={1.5} />
            <span className="sm:sr-only lg:not-sr-only">Arquivar</span>
            <span className="sr-only">{aviso.title}</span>
          </Button>
        )}
      </div>

      {erro && (
        <p role="alert" className="text-small text-danger sm:text-right">
          {erro}
        </p>
      )}

      <AnnouncementEditor aviso={aviso} open={editando} onOpenChange={setEditando} />

      <ConfirmarPublicacao
        aviso={aviso}
        open={confirmandoPublicar}
        onOpenChange={setConfirmandoPublicar}
        pendente={isPending}
        onConfirmar={() => {
          setConfirmandoPublicar(false);
          agir(() => publishAnnouncement({ id: aviso.id }));
        }}
      />

      <AlertDialog open={confirmandoArquivar} onOpenChange={setConfirmandoArquivar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Arquivar “{aviso.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Ele some do sino dos usuários no próximo carregamento. A linha
              permanece aqui e na trilha de auditoria — arquivar não apaga.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={isPending}
              onClick={() => agir(() => archiveAnnouncement({ id: aviso.id }))}
            >
              Arquivar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * Confirmação de publicar, com a contagem BUSCADA NA HORA.
 *
 * O número da linha da tabela veio do último render do servidor e pode estar
 * velho. Publicar é irreversível na prática — o aviso alcança a base de clientes
 * e não há como "despublicar" da caixa de quem já viu —, então o número que
 * embasa a decisão é buscado quando o diálogo abre, e o botão só libera depois
 * que ele chega.
 */
function ConfirmarPublicacao({
  aviso,
  open,
  onOpenChange,
  pendente,
  onConfirmar,
}: {
  aviso: AnnouncementRow;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  pendente: boolean;
  onConfirmar: () => void;
}) {
  const [alcance, setAlcance] = useState<number | null>(null);
  const [falhou, setFalhou] = useState(false);

  /*
   * O aviso entra no ar AGORA ou depois?
   *
   * A comparação é `startsAt` × relógio, e não o `noAr` da linha — esse foi o
   * bug que o gate `testar-sistema` pegou. `noAr` sai de `avisoNoAr()`, que
   * exige `state === "PUBLICADO"`, e este botão só existe para RASCUNHO: o ramo
   * "imediatamente" era INALCANÇÁVEL, e todo rascunho — inclusive um com janela
   * aberta há uma hora — era anunciado como "quando a janela começar".
   *
   * Numa tela cujo propósito inteiro é ser a última rede antes de alcançar a
   * base de clientes, dizer que o aviso vai esperar quando ele sai na hora é o
   * pior texto possível.
   */
  const agendado = new Date(aviso.startsAtISO).getTime() > Date.now();

  useEffect(() => {
    if (!open) return;
    let vivo = true;
    setAlcance(null);
    setFalhou(false);
    if (!aviso.audience) {
      setFalhou(true);
      return;
    }
    void countAnnouncementReach(aviso.audience).then((r) => {
      if (!vivo) return;
      if (r.ok) setAlcance(r.data.clinicasAlcancadas);
      else setFalhou(true);
    });
    return () => {
      vivo = false;
    };
  }, [open, aviso.audience]);

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Publicar “{aviso.title}”?</AlertDialogTitle>
          {/*
            `aria-live` na própria descrição: ela é o `aria-describedby` do
            diálogo, lido UMA vez na abertura — e naquele instante ela ainda diz
            "Calculando…". Sem a região viva, o número de clínicas, que é a
            única informação que sustenta a decisão de publicar, nunca chega a
            quem usa leitor de tela: o botão só sai de desabilitado, em silêncio.
          */}
          <AlertDialogDescription aria-live="polite">
            {falhou ? (
              <>
                Não foi possível calcular quantas clínicas este aviso alcança.
                Publicar sem saber o alcance não é uma boa ideia — feche e tente
                de novo.
              </>
            ) : alcance === null ? (
              "Calculando quantas clínicas este aviso alcança…"
            ) : alcance === 0 ? (
              <>
                Este aviso alcança <strong>nenhuma clínica</strong> hoje. Ele
                pode ser publicado assim mesmo — se o segmento ganhar clínicas
                mais tarde, elas passam a vê-lo.
              </>
            ) : (
              <>
                Ele passa a aparecer no sino de{" "}
                <strong>
                  {alcance} {alcance === 1 ? "clínica" : "clínicas"}
                </strong>
                {agendado ? " quando a janela começar" : " imediatamente"}.
                Editar depois não alcança quem já leu.
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pendente}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            // Sem alcance calculado não há decisão informada a tomar.
            disabled={pendente || falhou || alcance === null}
            onClick={onConfirmar}
          >
            Publicar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
