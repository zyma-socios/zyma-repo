"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Plus, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@repo/ui/alert";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { Textarea } from "@repo/ui/textarea";
import {
  ANNOUNCEMENT_AUDIENCE_LABEL,
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_KIND_LABEL,
  ANNOUNCEMENT_LINK_LABEL_MAX,
  ANNOUNCEMENT_TITLE_MAX,
  PLANS,
  PLAN_IDS,
  SUBSCRIPTION_STATUS_LABEL,
  deCampoDataHora,
  paraCampoDataHora,
  type AnnouncementAudience,
  type AnnouncementKind,
  type AnnouncementRow,
  type PlanId,
  type SubscriptionStatus,
} from "@repo/contracts";
import {
  countAnnouncementReach,
  saveAnnouncement,
  type AnnouncementCampo,
} from "@/lib/actions/announcements";
import { AnnouncementPreview } from "./announcement-preview";

/**
 * Editor de aviso, em Dialog — espelha `entitlement-editor.tsx` na estrutura
 * (diálogo, validação por campo, erro do servidor separado da validação de
 * campo, loading no botão) e acrescenta o que é próprio daqui: a PRÉVIA e a
 * CONTAGEM de alcance.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * TRÊS COISAS QUE ESTA TELA PRECISA DIZER, E QUE NENHUMA VALIDAÇÃO RESOLVE
 *
 * 1. **Para quem isto vai.** A contagem de clínicas alcançadas aparece enquanto
 *    a pessoa mexe na segmentação, não só na confirmação. Publicar para o
 *    segmento errado é o erro caro deste sprint: manda aviso de manutenção para
 *    quem não é afetado — ou, pior, não manda para quem é. Ninguém confere
 *    segmentação depois de publicada.
 *
 * 2. **Como vai aparecer.** A prévia usa o MESMO componente do sino do usuário.
 *
 * 3. **Que a correção não alcança quem já leu.** Editar um aviso publicado é
 *    permitido, mas `AnnouncementRead` marca o AVISO, não a versão dele: quem já
 *    dispensou não vê a correção. Sem esse aviso na tela, alguém "corrige" um
 *    aviso achando que corrigiu para todo mundo.
 */

/** Modo do seletor de audiência — casa 1:1 com o `tipo` da union do contrato. */
type AudienceTipo = AnnouncementAudience["tipo"];

/**
 * Classes do gatilho de Select em estado pendente — MESMA regra do
 * `announcement-filters.tsx` e do `status-filter.tsx` do sprint 1.
 *
 * A opacidade cai no CONTEÚDO (`[&>span]`, `[&>svg]`), NUNCA na caixa: `opacity`
 * na caixa compõe com a borda do campo, que está no mínimo exato da WCAG 1.4.11
 * (3,06:1 no claro, 3,05:1 no escuro) e não tem folga.
 *
 * E sem `disabled={isPending}`: além de derrubar o foco no `<body>` quando o
 * menu do Radix fecha, o `disabled:opacity-40` do gatilho leva a borda a 1,50:1
 * nos dois temas (medido). Estado "salvando" não é o mesmo que "desabilitado".
 */
const GATILHO_PENDENTE = "aria-busy:[&>span]:opacity-70 aria-busy:[&>svg]:opacity-70";

const KIND_ORDER: AnnouncementKind[] = ["NOVIDADE", "MANUTENCAO", "AVISO"];
const AUDIENCE_ORDER: AudienceTipo[] = ["TODOS", "PLANO", "STATUS_ASSINATURA"];
const STATUS_ORDER: SubscriptionStatus[] = [
  "ACTIVE",
  "PAST_DUE",
  "TRIALING",
  "INCOMPLETE",
  "CANCELED",
];

/**
 * `datetime-local` fala hora de PAREDE, sem fuso; o `Date` fala em UTC. Estas
 * duas funções são a ponte — e agora a parede é **São Paulo** nos dois sentidos.
 *
 * ☠️ ATÉ 17/08/2026 ELAS USAVAM O FUSO DO NAVEGADOR (`getTimezoneOffset`), e
 * isso era o **B54**. A tabela ao lado (`announcements-table.tsx`) sempre
 * formatou com `America/Sao_Paulo` FIXO: um operador fora do Brasil agendava um
 * aviso para 14h e lia outro horário na linha logo abaixo, na mesma tela.
 *
 * O comentário antigo defendia o fuso do navegador — *"o operador é a Zyma e o
 * fuso certo é o dele"*. O argumento não sobrevive à tela ao lado discordando:
 * a régua tem de ser UMA. Escolhido São Paulo porque é o fuso em que a empresa
 * opera e o que a tabela já usava; alinhar o editor à tabela é uma mudança, e
 * alinhar a tabela ao navegador seriam duas telas mudando de comportamento
 * conforme quem abre.
 *
 * (A regra de ESLint que proíbe `toLocaleDateString` cru vale para `apps/web`,
 * onde a data sai no fuso da CLÍNICA. Aqui o fuso é o da empresa.)
 */
const paraInputLocal = paraCampoDataHora;
const deInputLocal = deCampoDataHora;

/** Estado inicial: edição pré-preenche, criação começa daqui a uma hora. */
function estadoInicial(aviso: AnnouncementRow | null) {
  const audience = aviso?.audience ?? { tipo: "TODOS" as const };
  const comecoPadrao = new Date(Date.now() + 60 * 60 * 1000);
  return {
    title: aviso?.title ?? "",
    body: aviso?.body ?? "",
    linkLabel: aviso?.linkLabel ?? "",
    linkUrl: aviso?.linkUrl ?? "",
    kind: aviso?.kind ?? ("NOVIDADE" as AnnouncementKind),
    audienceTipo: audience.tipo,
    planos: audience.tipo === "PLANO" ? audience.planos : [],
    status: audience.tipo === "STATUS_ASSINATURA" ? audience.status : [],
    startsAt: paraInputLocal(aviso ? new Date(aviso.startsAtISO) : comecoPadrao),
    endsAt: aviso?.endsAtISO ? paraInputLocal(new Date(aviso.endsAtISO)) : "",
  };
}

export function AnnouncementEditor({
  aviso,
  open,
  onOpenChange,
}: {
  /** `null` = criar. Preenchido = editar. */
  aviso: AnnouncementRow | null;
  open: boolean;
  onOpenChange: (aberto: boolean) => void;
}) {
  const router = useRouter();
  const tituloId = useId();
  const corpoId = useId();
  const tipoId = useId();
  const audId = useId();
  const inicioId = useId();
  const fimId = useId();
  const rotuloId = useId();
  const urlId = useId();

  const [form, setForm] = useState(() => estadoInicial(aviso));
  /**
   * O formulário como ele NASCEU nesta abertura — a referência do dirty state.
   *
   * Congelado num estado próprio, e não recomputado no render. `estadoInicial`
   * de um aviso NOVO contém `startsAt = agora + 1h`, um valor que muda de
   * minuto em minuto: recomputando, o baseline deixava de bater com o campo
   * assim que o relógio de parede virava o minuto, e o formulário ficava sujo
   * para sempre. Como escrever um aviso leva mais de um minuto, TODO "Novo
   * aviso" pedia confirmação ao cancelar, mesmo intocado.
   */
  const [baseline, setBaseline] = useState(() => estadoInicial(aviso));
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [erroCampo, setErroCampo] = useState<Partial<Record<AnnouncementCampo, string>>>({});
  const [confirmandoDescarte, setConfirmandoDescarte] = useState(false);
  const [alcance, setAlcance] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();

  /** `id` do campo por nome, para ligar erro ao input e mover o foco. */
  const idDoCampo: Record<AnnouncementCampo, string> = {
    title: tituloId,
    body: corpoId,
    linkLabel: rotuloId,
    linkUrl: urlId,
    audience: audId,
    startsAt: inicioId,
    endsAt: fimId,
  };

  /** Ordem VISUAL do formulário — é ela que decide qual erro leva o foco. */
  const ORDEM: AnnouncementCampo[] = [
    "title",
    "body",
    "audience",
    "startsAt",
    "endsAt",
    "linkLabel",
    "linkUrl",
  ];

  /**
   * Move o foco para o primeiro campo inválido (WCAG 3.3.1).
   *
   * Sem isto, num diálogo rolável de doze campos, marcar em vermelho um
   * `<Textarea>` que está fora da viewport não avisa ninguém — a pessoa vê o
   * botão não fazer nada.
   */
  function focarPrimeiroErro(campos: Partial<Record<AnnouncementCampo, string>>) {
    const primeiro = ORDEM.find((c) => campos[c] !== undefined);
    if (!primeiro) return;
    // No próximo frame: o React ainda não pintou o `aria-invalid`, e alguns
    // navegadores ignoram `focus()` num elemento em vias de re-renderizar.
    requestAnimationFrame(() => {
      document.getElementById(idDoCampo[primeiro])?.focus();
    });
  }

  /** Props de erro de um campo — `aria-invalid` + `aria-describedby` juntos. */
  function propsErro(campo: AnnouncementCampo) {
    const msg = erroCampo[campo];
    return {
      "aria-invalid": msg ? (true as const) : undefined,
      "aria-describedby": msg ? `${idDoCampo[campo]}-erro` : undefined,
    };
  }

  // Reabrir o diálogo (ou trocar o aviso editado) recomeça do estado certo. Sem
  // isto, abrir "Novo aviso" logo depois de editar traria o texto do anterior.
  useEffect(() => {
    if (open) {
      // O MESMO objeto vai para o formulário e para o baseline: computar duas
      // vezes reintroduziria a deriva de relógio do `startsAt` padrão.
      const inicial = estadoInicial(aviso);
      setForm(inicial);
      setBaseline(inicial);
      setErroForm(null);
      setErroCampo({});
      setConfirmandoDescarte(false);
    }
  }, [open, aviso]);

  /*
   * A audiência memoizada nas TRÊS entradas que a compõem, e não derivada a
   * cada render: o efeito abaixo depende dela, e um objeto novo por render
   * dispararia uma chamada de contagem por tecla digitada no título.
   */
  const audience = useMemo(
    () => montarAudience(form.audienceTipo, form.planos, form.status),
    [form.audienceTipo, form.planos, form.status],
  );

  /*
   * Contagem de alcance, recalculada quando a segmentação muda.
   *
   * `pedidoRef` descarta resposta VELHA: trocar de PLANO para TODOS dispara duas
   * chamadas, e se a primeira voltar depois da segunda o número na tela seria o
   * do segmento anterior. Contagem errada aqui não é um detalhe — é a base da
   * decisão de publicar.
   */
  const pedidoRef = useRef(0);
  useEffect(() => {
    if (!open) return;
    if (!audience) {
      setAlcance(null);
      return;
    }
    const meu = ++pedidoRef.current;
    setAlcance(null);
    void countAnnouncementReach(audience).then((r) => {
      if (meu !== pedidoRef.current) return;
      setAlcance(r.ok ? r.data.clinicasAlcancadas : null);
    });
  }, [audience, open]);

  function set<K extends keyof typeof form>(campo: K, valor: (typeof form)[K]) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  function alternar<T extends string>(lista: T[], valor: T): T[] {
    return lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor];
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErroForm(null);
    setErroCampo({});

    const inicio = deInputLocal(form.startsAt);
    if (!inicio) {
      setErroCampo({ startsAt: "Informe quando o aviso começa a valer." });
      focarPrimeiroErro({ startsAt: "x" });
      return;
    }
    if (!audience) {
      setErroCampo({ audience: "Escolha ao menos um item na segmentação." });
      focarPrimeiroErro({ audience: "x" });
      return;
    }

    startTransition(async () => {
      const r = await saveAnnouncement({
        id: aviso?.id ?? null,
        title: form.title,
        body: form.body,
        linkLabel: form.linkLabel || null,
        linkUrl: form.linkUrl || null,
        kind: form.kind,
        audience,
        startsAt: inicio.toISOString(),
        endsAt: deInputLocal(form.endsAt)?.toISOString() ?? null,
      });

      if (r.ok) {
        onOpenChange(false);
        // Reexecuta o server component: a linha nova/editada aparece na tabela
        // sem recarregar a página.
        router.refresh();
        return;
      }

      /*
       * Erro POR CAMPO, e não um alerta genérico — a SPEC é literal nisso e o
       * gate `testar-sistema` reprovou a primeira versão. A action devolve
       * TODAS as issues mapeadas por campo: com título e corpo inválidos, os
       * dois acendem de uma vez, em vez de a pessoa consertar um, reenviar e
       * descobrir o outro.
       *
       * O foco vai para o primeiro campo inválido (WCAG 3.3.1): num diálogo
       * rolável de doze campos, marcar em vermelho um `<Textarea>` que está
       * fora da viewport não avisa ninguém.
       */
      setErroCampo(r.campos);
      // A frase geral fica no alerta do topo só quando ela ACRESCENTA algo — o
      // "Confira os campos destacados" seria ruído em cima dos campos já
      // destacados.
      setErroForm(Object.keys(r.campos).length > 0 && r.code === "validation" ? null : r.error);
      focarPrimeiroErro(r.campos);
    });
  }

  const editandoPublicado = aviso?.state === "PUBLICADO";

  /*
   * DIRTY STATE (caso alternativo da SPEC).
   *
   * Fechar com Esc, com o X, com "Cancelar" ou clicando no overlay descarta o
   * formulário — e o corpo tem até 2.000 caracteres. Sem confirmação, um Esc
   * distraído joga fora um aviso inteiro que alguém acabou de redigir.
   *
   * A comparação é contra o estado INICIAL, não contra "algum campo foi
   * tocado": digitar e apagar volta a ser limpo, e aí a confirmação seria só
   * atrito. `JSON.stringify` basta porque o formulário é um objeto raso de
   * strings e arrays de string.
   */
  const sujo = JSON.stringify(form) !== JSON.stringify(baseline);

  function pedirParaFechar() {
    if (isPending) return;
    if (sujo) {
      setConfirmandoDescarte(true);
      return;
    }
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(proximo) => {
        // Só interceptamos o FECHAR: abrir nunca precisa de confirmação.
        if (proximo) {
          onOpenChange(true);
          return;
        }
        pedirParaFechar();
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{aviso ? "Editar aviso" : "Novo aviso"}</DialogTitle>
          <DialogDescription>
            O corpo é texto puro — nada de HTML nem markdown. Para apontar para
            uma página, use o par de campos de link.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {/* B61: o remendo (`border-warning/40` + ícone recolorido à mão) virou
              variante do design system. Mesmo desenho, um dono só. */}
          {editandoPublicado && (
            <Alert variant="warning">
              <TriangleAlert aria-hidden />
              <AlertDescription>
                Este aviso já está publicado. Quem já o dispensou{" "}
                <strong>não verá a correção</strong> — a leitura é marcada por
                aviso, não por versão. Para alcançar todo mundo de novo, arquive
                este e publique um novo.
              </AlertDescription>
            </Alert>
          )}

          {erroForm && (
            <Alert variant="destructive">
              <CircleAlert aria-hidden />
              <AlertDescription>{erroForm}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={tituloId} required>
              Título
            </Label>
            <Input
              id={tituloId}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
              maxLength={ANNOUNCEMENT_TITLE_MAX}
              placeholder="Ex.: Manutenção programada no domingo"
              disabled={isPending}
              aria-required
              {...propsErro("title")}
            />
            <ErroDoCampo id={`${tituloId}-erro`} mensagem={erroCampo.title} />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={corpoId} required>
              Corpo
            </Label>
            <Textarea
              id={corpoId}
              value={form.body}
              onChange={(e) => set("body", e.target.value)}
              maxLength={ANNOUNCEMENT_BODY_MAX}
              rows={4}
              placeholder="Conte o que muda, quando, e o que a clínica precisa fazer."
              disabled={isPending}
              aria-required
              {...propsErro("body")}
            />
            <ErroDoCampo id={`${corpoId}-erro`} mensagem={erroCampo.body} />
            <p className="text-small tabular-nums text-muted">
              {form.body.length} de {ANNOUNCEMENT_BODY_MAX} caracteres
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label id={`${tipoId}-label`}>Tipo</Label>
              <Select
                value={form.kind}
                onValueChange={(v) => set("kind", v as AnnouncementKind)}
              >
                <SelectTrigger
                  id={tipoId}
                  aria-labelledby={`${tipoId}-label`}
                  aria-busy={isPending}
                  className={GATILHO_PENDENTE}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {KIND_ORDER.map((k) => (
                    <SelectItem key={k} value={k}>
                      {ANNOUNCEMENT_KIND_LABEL[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label id={`${audId}-label`}>Quem recebe</Label>
              <Select
                value={form.audienceTipo}
                onValueChange={(v) => set("audienceTipo", v as AudienceTipo)}
              >
                <SelectTrigger
                  id={audId}
                  aria-labelledby={`${audId}-label`}
                  aria-busy={isPending}
                  className={GATILHO_PENDENTE}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {AUDIENCE_ORDER.map((t) => (
                    <SelectItem key={t} value={t}>
                      {ANNOUNCEMENT_AUDIENCE_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/*
            Caixas de seleção e não um multi-select: são três planos e cinco
            status, todos visíveis de uma vez cabem numa linha e não escondem o
            que foi escolhido atrás de um resumo truncado.
          */}
          {form.audienceTipo === "PLANO" && (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-label text-text-2">Planos</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {PLAN_IDS.map((p) => (
                  <label key={p} className="flex min-h-11 items-center gap-2 text-small text-text">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--primary)]"
                      checked={form.planos.includes(p)}
                      onChange={() => set("planos", alternar(form.planos, p as PlanId))}
                      disabled={isPending}
                    />
                    {PLANS[p].name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {form.audienceTipo === "STATUS_ASSINATURA" && (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-label text-text-2">Status da assinatura</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {STATUS_ORDER.map((s) => (
                  <label key={s} className="flex min-h-11 items-center gap-2 text-small text-text">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--primary)]"
                      checked={form.status.includes(s)}
                      onChange={() => set("status", alternar(form.status, s))}
                      disabled={isPending}
                    />
                    {SUBSCRIPTION_STATUS_LABEL[s]}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <ContagemAlcance alcance={alcance} temAudience={audience !== null} />
          <ErroDoCampo id={`${audId}-erro`} mensagem={erroCampo.audience} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={inicioId} required>
                Começa em
              </Label>
              <Input
                id={inicioId}
                type="datetime-local"
                value={form.startsAt}
                onChange={(e) => set("startsAt", e.target.value)}
                disabled={isPending}
                aria-required
                {...propsErro("startsAt")}
              />
              <ErroDoCampo id={`${inicioId}-erro`} mensagem={erroCampo.startsAt} />
              <p className="text-small text-muted">No futuro, o aviso fica agendado.</p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={fimId}>Termina em</Label>
              <Input
                id={fimId}
                type="datetime-local"
                value={form.endsAt}
                onChange={(e) => set("endsAt", e.target.value)}
                disabled={isPending}
                {...propsErro("endsAt")}
              />
              <ErroDoCampo id={`${fimId}-erro`} mensagem={erroCampo.endsAt} />
              <p className="text-small text-muted">Em branco, vale por tempo indeterminado.</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={rotuloId}>Rótulo do link</Label>
              <Input
                id={rotuloId}
                value={form.linkLabel}
                onChange={(e) => set("linkLabel", e.target.value)}
                maxLength={ANNOUNCEMENT_LINK_LABEL_MAX}
                placeholder="Ex.: Ver página de status"
                disabled={isPending}
                {...propsErro("linkLabel")}
              />
              <ErroDoCampo id={`${rotuloId}-erro`} mensagem={erroCampo.linkLabel} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={urlId}>Endereço do link</Label>
              <Input
                id={urlId}
                type="url"
                inputMode="url"
                value={form.linkUrl}
                onChange={(e) => set("linkUrl", e.target.value)}
                placeholder="https://status.exemplo.com"
                disabled={isPending}
                {...propsErro("linkUrl")}
              />
              <ErroDoCampo id={`${urlId}-erro`} mensagem={erroCampo.linkUrl} />
              <p className="text-small text-muted">
                Só https. Os dois campos andam juntos ou ficam vazios.
              </p>
            </div>
          </div>

          <AnnouncementPreview
            kind={form.kind}
            title={form.title}
            body={form.body}
            linkLabel={form.linkLabel}
            linkUrl={form.linkUrl}
          />

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="md"
              disabled={isPending}
              onClick={pedirParaFechar}
            >
              Cancelar
            </Button>
            <Button type="submit" size="md" loading={isPending}>
              {aviso ? "Salvar alterações" : "Criar rascunho"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>

      {/*
        Confirmação de descarte — o dirty state que a SPEC pede.

        Fica FORA do `DialogContent` de propósito: aninhar um `AlertDialog`
        dentro do `Dialog` faz os dois disputarem o focus trap, e fechar o de
        dentro devolve o foco a um elemento que o de fora pode ter desmontado.
        Como irmão, cada um tem a sua armadilha de foco e o editor continua
        montado atrás — que é o ponto: cancelar o descarte precisa devolver o
        texto intacto.
      */}
      <AlertDialog open={confirmandoDescarte} onOpenChange={setConfirmandoDescarte}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar as alterações?</AlertDialogTitle>
            <AlertDialogDescription>
              {aviso
                ? "As mudanças que você fez neste aviso não foram salvas e serão perdidas."
                : "O aviso que você começou a escrever não foi salvo e será perdido."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmandoDescarte(false);
                onOpenChange(false);
              }}
            >
              Descartar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}

/**
 * Erro de UM campo, embaixo dele.
 *
 * O `id` casa com o `aria-describedby` do input, e o `role="alert"` é o que faz
 * o leitor de tela anunciar sem esperar a pessoa navegar até lá — o foco já foi
 * movido para o campo, mas a mensagem nasce depois do foco chegar.
 */
function ErroDoCampo({ id, mensagem }: { id: string; mensagem: string | undefined }) {
  if (!mensagem) return null;
  return (
    <p id={id} role="alert" className="text-small text-danger">
      {mensagem}
    </p>
  );
}

/**
 * Monta a audiência, ou `null` se ela está incompleta (tipo escolhido mas nada
 * marcado). Recebe os três campos soltos em vez do formulário inteiro para
 * poder ser memoizada: dependendo do objeto `form`, ela recalcularia a cada
 * tecla digitada no título.
 */
function montarAudience(
  tipo: AudienceTipo,
  planos: PlanId[],
  status: SubscriptionStatus[],
): AnnouncementAudience | null {
  if (tipo === "TODOS") return { tipo: "TODOS" };
  if (tipo === "PLANO") return planos.length > 0 ? { tipo: "PLANO", planos } : null;
  return status.length > 0 ? { tipo: "STATUS_ASSINATURA", status } : null;
}

/**
 * O número de clínicas alcançadas, com os três desfechos distinguidos.
 *
 * ZERO é mostrado como um AVISO, não como erro: pode ser intencional (aviso
 * preparado para um plano que ainda não tem cliente), e a SPEC manda deixar
 * publicar. Mas ninguém escreve um aviso querendo que ele não chegue a ninguém —
 * então ele aparece em destaque, para a pessoa decidir de olhos abertos.
 */
function ContagemAlcance({
  alcance,
  temAudience,
}: {
  alcance: number | null;
  temAudience: boolean;
}) {
  const zero = temAudience && alcance === 0;

  /*
   * UM parágrafo só, sempre no DOM, e o `aria-live` nele desde o primeiro
   * render.
   *
   * Antes eram quatro `<p>` alternativos, cada um com o seu `aria-live`: trocar
   * de "escolha um item" para "calculando" INSERE um nó vivo em vez de mudar o
   * conteúdo de um que já existia, e leitor de tela não anuncia região viva
   * recém-montada. O número que sustenta a decisão de publicar simplesmente não
   * era falado. Trocar o texto de um nó estável é o que a WCAG 4.1.3 pede.
   *
   * O fundo âmbar do caso ZERO sai de `--surface-warning`, o token que o DS já
   * nomeia (theme.css) — o `color-mix` que estava aqui era o mesmo hex do
   * token repetido à mão, com 15% em vez de 10% (5,06:1 contra 5,34:1 no claro).
   */
  return (
    <p
      aria-live="polite"
      className={
        zero
          ? // `border-warning/40` acompanha `bg-surface-warning` em todo bloco de
            // atenção do monorepo (agenda, financeiro, documentos legais); sem
            // ela este seria o único âmbar sem contorno da casa.
            "rounded-sm border border-warning/40 bg-surface-warning px-3 py-2 text-small font-medium text-warning-strong"
          : "rounded-sm bg-surface-2 px-3 py-2 text-small text-text-2"
      }
    >
      {!temAudience ? (
        "Escolha ao menos um item para ver quantas clínicas o aviso alcança."
      ) : alcance === null ? (
        "Calculando o alcance…"
      ) : alcance === 0 ? (
        "Nenhuma clínica está neste segmento hoje. O aviso pode ser publicado, mas não aparecerá para ninguém enquanto isso não mudar."
      ) : (
        <>
          Alcança <strong className="tabular-nums text-text">{alcance}</strong>{" "}
          {alcance === 1 ? "clínica" : "clínicas"} hoje.
        </>
      )}
    </p>
  );
}

/** Botão "Novo aviso" com o editor acoplado — o que o cabeçalho da página usa. */
export function NovoAvisoButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="md" onClick={() => setOpen(true)}>
        <Plus aria-hidden className="size-4" strokeWidth={2} />
        Novo aviso
      </Button>
      <AnnouncementEditor aviso={null} open={open} onOpenChange={setOpen} />
    </>
  );
}
