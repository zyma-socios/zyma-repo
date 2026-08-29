"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Crown, MailPlus, MoreHorizontal, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import {
  InviteMemberSchema,
  TEAM_ROLE_LABEL,
  formatBRL,
  memberRoleLabel,
  type SeatCostPreview,
  type TeamRole,
} from "@repo/contracts";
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
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@repo/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/ui/dropdown-menu";
import { initials } from "@repo/ui/initials";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/select";
import { CONTA_SEM_CONFIRMACAO } from "@repo/contracts";
import {
  cancelInvitation,
  inviteMember,
  removeMember,
  resendInvitation,
  updateMemberRole,
} from "@/lib/actions/team";
import { chamarAction } from "@/lib/chamar-action";
import { PageHeader } from "@/components/dashboard/page-header";

/**
 * Equipe da clínica (Épico 1): membros + convites. A UI esconde ações
 * inválidas (self-remove); o server SEMPRE revalida (actions de team.ts).
 */

export interface TeamMemberRow {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  sinceISO: string;
}

export interface TeamInvitationRow {
  id: string;
  email: string;
  role: string;
  expiresAtISO: string;
  expired: boolean;
}

const ROLE_OPTIONS: TeamRole[] = ["MEDICO", "SECRETARIA", "ADMIN", "ADMIN,MEDICO"];

function roleBadgeVariant(role: string): "info" | "success" | "neutral" | "primary" {
  if (role.includes("ADMIN") && role.includes("MEDICO")) return "primary";
  if (role.includes("ADMIN")) return "info";
  if (role.includes("MEDICO")) return "success";
  return "neutral";
}

export function TeamClient({
  perfil,
  currentUserId,
  ownerUserId,
  members,
  invitations,
}: {
  perfil: "CONSULTORIO" | "CLINICA";
  currentUserId: string;
  /** Dono da clínica (B23): protegido de remoção/rebaixe. `null` em clínicas
   *  antigas até o backfill. */
  ownerUserId: string | null;
  members: TeamMemberRow[];
  invitations: TeamInvitationRow[];
}) {
  const router = useRouter();
  const consultorio = perfil === "CONSULTORIO";

  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitePreset, setInvitePreset] = useState<TeamRole>("MEDICO");
  const [roleTarget, setRoleTarget] = useState<TeamMemberRow | null>(null);
  const [removeTarget, setRemoveTarget] = useState<TeamMemberRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function openInvite(preset: TeamRole) {
    setInvitePreset(preset);
    setInviteOpen(true);
  }

  /*
   * ☠️ **B446, fatia 8 — os dois handlers da lista de convites.**
   *
   * Os dois estão pendurados em `onClick={() => onResend(inv)}` / `onCancel`:
   * arrow **sem `async` e sem `await`**, a forma que descarta a promessa e faz
   * a própria recusa sumir. E os dois têm `setBusyId(null)` DEPOIS do `await`,
   * sem `finally`: na rejeição o botão daquela linha ficava travado para
   * sempre. Com o `chamarAction`, que nunca rejeita, a linha de baixo roda
   * sempre — e é por isso que ele não tem (nem precisa de) `destravar`.
   *
   * ⚠️ **UM handler, N botões**: um par por convite pendente.
   */

  /**
   * Reenviar o convite.
   *
   * ✅ CONVERGE. A action exige `invitation.status === "pending"` e passa
   * `resend: true` ao plugin, que **reaproveita** o convite pendente (renova a
   * expiração e reenvia o e-mail) em vez de criar outro. Nenhuma linha nova,
   * nenhum assento — assento só entra no ACEITE. O que a repetição produz é um
   * segundo e-mail para o convidado.
   */
  async function onResend(inv: TeamInvitationRow) {
    setBusyId(inv.id);
    const res = await chamarAction(() => resendInvitation(inv.id), {
      semResposta: CONTA_SEM_CONFIRMACAO,
      rotulo: "convite-reenviar",
    });
    setBusyId(null);
    if (!res) return;
    if (!res.ok) return void toast.error(res.error);
    toast.success(`Convite reenviado para ${inv.email}.`);
    router.refresh();
  }

  /**
   * Cancelar o convite.
   *
   * ✅ CONVERGE, e a guarda é do plugin de organização, lida no pacote
   * instalado (`better-auth@1.6.25`): `cancelInvitation` exige
   * `invitation.status === "pending"` e lança `INVITATION_NOT_FOUND` caso
   * contrário — que a action traduz para *"Convite não encontrado."*. Não
   * existe segundo cancelamento.
   */
  async function onCancel(inv: TeamInvitationRow) {
    setBusyId(inv.id);
    const res = await chamarAction(() => cancelInvitation(inv.id), {
      semResposta: CONTA_SEM_CONFIRMACAO,
      rotulo: "convite-cancelar",
    });
    setBusyId(null);
    if (!res) return;
    if (!res.ok) return void toast.error(res.error);
    toast.success("Convite cancelado.");
    router.refresh();
  }

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "Ajustes", href: "/ajustes" },
          { label: consultorio ? "Sua equipe" : "Usuários" },
        ]}
        title={consultorio ? "Sua equipe" : "Usuários"}
        description={
          consultorio
            ? "Convide sua equipe de recepção: agenda e cadastro, sem acesso ao prontuário."
            : "Convide profissionais de saúde, recepção e gestão. Cada papel vê só o que precisa."
        }
        actions={
          <Button onClick={() => openInvite(consultorio ? "SECRETARIA" : "MEDICO")}>
            <MailPlus strokeWidth={1.5} />
            {consultorio ? "Convidar para a recepção" : "Convidar"}
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Membros</CardTitle>
          <CardDescription>
            {members.length} {members.length === 1 ? "pessoa" : "pessoas"} na clínica
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col divide-y divide-border">
          {members.map((m) => {
            const self = m.userId === currentUserId;
            const isOwner = m.userId === ownerUserId;
            return (
              <div key={m.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <span
                  aria-hidden
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-sec-container text-sm font-semibold text-on-sec-container"
                >
                  {initials(m.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {m.name}
                    {self && <span className="ml-1.5 text-xs text-muted">(você)</span>}
                  </p>
                  <p className="truncate text-sm text-text-2">{m.email}</p>
                </div>
                <div className="hidden text-right text-xs text-muted sm:block">
                  desde{" "}
                  {format(new Date(m.sinceISO), "MMM yyyy", { locale: ptBR })}
                </div>
                {isOwner && (
                  <Badge variant="neutral">
                    <Crown aria-hidden strokeWidth={1.5} />
                    Dono
                  </Badge>
                )}
                <Badge variant={roleBadgeVariant(m.role)}>
                  {m.role.includes("ADMIN") ? (
                    <ShieldCheck aria-hidden strokeWidth={1.5} />
                  ) : (
                    <UserRound aria-hidden strokeWidth={1.5} />
                  )}
                  {memberRoleLabel(m.role)}
                </Badge>
                <MemberActions
                  member={m}
                  self={self}
                  isOwner={isOwner}
                  onChangeRole={() => setRoleTarget(m)}
                  onRemove={() => setRemoveTarget(m)}
                />
              </div>
            );
          })}
        </CardContent>
      </Card>

      {invitations.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Convites pendentes</CardTitle>
            <CardDescription>
              Quem ainda não aceitou. Convites expiram automaticamente.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col divide-y divide-border">
            {invitations.map((inv) => (
              <div key={inv.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{inv.email}</p>
                  <p className="text-sm text-text-2">
                    {inv.expired
                      ? "Expirado"
                      : `Expira em ${format(new Date(inv.expiresAtISO), "d 'de' MMMM", { locale: ptBR })}`}
                  </p>
                </div>
                <Badge variant={roleBadgeVariant(inv.role)}>
                  {memberRoleLabel(inv.role)}
                </Badge>
                <div className="flex gap-2">
                  <Button
                    variant="tonal"
                    size="sm"
                    loading={busyId === inv.id}
                    onClick={() => onResend(inv)}
                  >
                    Reenviar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busyId === inv.id}
                    onClick={() => onCancel(inv)}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <InviteDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        presetRole={invitePreset}
      />
      <ChangeRoleDialog
        member={roleTarget}
        isSelf={roleTarget?.userId === currentUserId}
        onOpenChange={() => setRoleTarget(null)}
      />
      <RemoveMemberDialog member={removeTarget} onOpenChange={() => setRemoveTarget(null)} />
    </div>
  );
}

/* ── Ações da linha ───────────────────────────────────────────────────── */

/**
 * Menu de ações de um membro (Épico 20, Bloco 1).
 *
 * O bug: os dois itens do menu ("Trocar papel" e "Remover da clínica") estavam
 * sob `{!self && …}`. Na própria linha sobravam ZERO itens e o menu abria um
 * popover vazio — o gatilho continuava lá, porque a instrução do Épico 14 foi
 * "esconda os itens" e não disse o que fazer com o botão.
 *
 * As duas correções pedidas, juntas:
 *
 * 1. **Gatilho sem ação não existe.** A lista de itens é montada ANTES do
 *    render; com `items.length === 0` o componente devolve `null`. Vale como
 *    regra geral do app: se você precisa condicionar todo item de um menu,
 *    condicione o gatilho pelo mesmo critério. (O padrão preferível, quando a
 *    ação existe mas não pode ser usada agora, é `disabled` no item — é o que
 *    o board de pacientes já faz.)
 * 2. **A própria linha ganha ação útil.** "Editar meu perfil" leva para
 *    /ajustes/perfil, que passou a existir no Bloco 2. Menu com conteúdo
 *    legítimo é melhor do que menu que some.
 */
function MemberActions({
  member,
  self,
  isOwner,
  onChangeRole,
  onRemove,
}: {
  member: TeamMemberRow;
  self: boolean;
  /** Alvo é o dono da clínica (B23). Reflete no menu a proteção do servidor. */
  isOwner: boolean;
  onChangeRole: () => void;
  onRemove: () => void;
}) {
  const router = useRouter();

  // B23: o dono visto por OUTRA pessoa não tem ação de equipe — o servidor barra
  // remover e rebaixar, então o menu não oferece o que seria recusado. O próprio
  // dono continua com as ações de si mesmo (trocar o próprio papel, editar perfil).
  const items =
    isOwner && !self
      ? []
      : self
        ? [
            // Trocar o próprio papel é permitido: o servidor (team.ts) só barra
            // TIRAR o próprio ADMIN. O diálogo desabilita as opções sem ADMIN.
            { key: "papel", label: "Trocar papel", danger: false, run: onChangeRole },
            {
              key: "perfil",
              label: "Editar meu perfil",
              danger: false,
              run: () => router.push("/ajustes/perfil"),
            },
          ]
        : [
            { key: "papel", label: "Trocar papel", danger: false, run: onChangeRole },
            {
              key: "remover",
              label: "Remover da clínica",
              danger: true,
              run: onRemove,
            },
          ];

  if (items.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Ações para ${member.name}`}>
          <MoreHorizontal strokeWidth={1.5} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((item) => (
          <DropdownMenuItem
            key={item.key}
            className={item.danger ? "text-danger focus:text-danger" : undefined}
            onSelect={item.run}
          >
            {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ── Dialogs ──────────────────────────────────────────────────────────── */

function InviteDialog({
  open,
  onOpenChange,
  presetRole,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  presetRole: TeamRole;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole>(presetRole);
  const [loading, setLoading] = useState(false);
  /**
   * Preço que o servidor devolveu quando o convite gera custo. Enquanto isto
   * está preenchido, o diálogo mostra a confirmação em vez do formulário.
   * Quem decide que precisa confirmar é a ACTION, não esta tela.
   */
  const [cost, setCost] = useState<SeatCostPreview | null>(null);

  // Preset muda conforme o botão que abriu (ex.: "Convidar para a recepção").
  const [lastPreset, setLastPreset] = useState(presetRole);
  if (lastPreset !== presetRole) {
    setLastPreset(presetRole);
    setRole(presetRole);
  }

  /**
   * ☠️ **B446, fatia 8 — UM handler, DOIS gestos.**
   *
   * `send()` é alcançado pelo `onSubmit` do formulário (botão `type="submit"`,
   * ou Enter num campo) **e** pelo *"Confirmar e convidar"* da etapa de custo,
   * via `onClick={() => void send(true)}`. Os dois descartavam a promessa, e o
   * `setLoading(false)` depois do `await` deixava o botão preso na rejeição.
   *
   * ✅ **CONVERGE, e a guarda é do plugin — conferida no pacote instalado, não
   * suposta.** `createInvitation` lança `USER_IS_ALREADY_INVITED` quando já há
   * convite pendente para o e-mail, e a action traduz para *"Já existe um
   * convite pendente para esse e-mail. Use Reenviar."*.
   * ⚠️ Essa guarda tem uma condição: ela só vale porque
   * `cancelPendingInvitationsOnReInvite` **não** está ligada em `lib/auth.ts`
   * (foi conferido). Se alguém a ligar, o plugin passa a cancelar o pendente e
   * criar outro — e a classe desta frase muda junto.
   *
   * 🔴 **E convite NÃO consome assento.** O assento — que é o que custa — entra
   * no ACEITE, pelo hook `afterAcceptInvitation → syncSeats`. Repetir o convite
   * não aumenta a mensalidade nem a `quantity` do Stripe.
   *
   * ⚠️ A repetição escreve uma segunda linha `team.extra_seat_accepted` (o
   * consentimento de custo é auditado ANTES da criação). Trilha, não cobrança.
   */
  async function send(acceptExtraCost: boolean) {
    const parsed = InviteMemberSchema.safeParse({ email, role, acceptExtraCost });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Dados inválidos.");
      return;
    }
    setLoading(true);
    const res = await chamarAction(() => inviteMember(parsed.data), {
      semResposta: CONTA_SEM_CONFIRMACAO,
      rotulo: "equipe-convidar",
    });
    setLoading(false);
    if (!res) return;
    if (!res.ok) {
      // O servidor está pedindo consentimento de custo: mostra o preço.
      if (res.costConsent) return void setCost(res.costConsent);
      return void toast.error(res.error);
    }
    toast.success(`Convite enviado para ${parsed.data.email}.`);
    setEmail("");
    setCost(null);
    onOpenChange(false);
    router.refresh();
  }

  /**
   * ☠️ **A guarda `if (loading) return` conserta uma trava que era PINTURA**: o
   * `Button` do DS neutraliza o `onClick` quando `loading`, mas o botão de
   * enviar é `type="submit"` e o formulário submetia assim mesmo. O outro gesto
   * que chega ao `send()` — *"Confirmar e convidar"* da etapa de custo — é
   * `type="button"` e já era neutralizado; a guarda cobre os dois de qualquer
   * forma, porque a decisão é do handler e não do botão.
   */
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    void send(false);
  }

  /*
   * Etapa de CONFIRMAÇÃO DE CUSTO (Épico 21, Bloco 1.6.1).
   *
   * Aparece só quando o servidor disse que o convite gera cobrança. Mostra o
   * que muda por mês, o proporcional de agora e o novo total — antes de
   * concluir, não depois na fatura.
   */
  if (cost) {
    return (
      <Dialog open={open} onOpenChange={(o) => { if (!o) setCost(null); onOpenChange(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Este convite aumenta a sua mensalidade</DialogTitle>
            <DialogDescription>
              {email} entraria como {cost.extraSeatNumber}º profissional além
              dos inclusos no seu plano.
            </DialogDescription>
          </DialogHeader>

          <dl className="flex flex-col gap-3 rounded-md border border-border bg-surface-2 p-4 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-text-2">Profissional adicional</dt>
              <dd className="font-semibold tabular-nums">
                {formatBRL(cost.monthlyCents)}/mês
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-text-2">
                Cobrado agora, pelos {cost.daysRemaining} dia(s) que restam do
                ciclo
              </dt>
              <dd className="font-semibold tabular-nums">
                ~{formatBRL(cost.proratedNowCents)}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 border-t border-border pt-3">
              <dt className="font-medium">Nova mensalidade</dt>
              <dd className="text-base font-bold tabular-nums">
                {formatBRL(cost.newMonthlyTotalCents)}/mês
              </dd>
            </div>
          </dl>
          <p className="text-sm text-muted">
            O valor proporcional é uma estimativa: quem fecha a conta exata é o
            Stripe, na próxima fatura. Removendo a pessoa depois, o assento cai
            e o valor é creditado proporcionalmente.
          </p>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setCost(null)}>
              Voltar
            </Button>
            <Button type="button" loading={loading} onClick={() => void send(true)}>
              Confirmar e convidar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Convidar para a clínica</DialogTitle>
          <DialogDescription>
            A pessoa recebe um e-mail com o link de aceite e entra com o papel
            escolhido.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="invite-email">E-mail</Label>
            <Input
              id="invite-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              placeholder="pessoa@clinica.com.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="invite-role">Papel</Label>
            <Select value={role} onValueChange={(v) => setRole(v as TeamRole)}>
              <SelectTrigger id="invite-role" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLE_OPTIONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {TEAM_ROLE_LABEL[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-sm text-muted">
              {role === "SECRETARIA"
                ? "Agenda e cadastro de pacientes, sem acesso ao prontuário."
                : role === "ADMIN"
                  ? "Gestão da clínica (equipe, cobrança), sem conteúdo clínico."
                  : role === "ADMIN,MEDICO"
                    ? "Atende e também administra a clínica."
                    : "Atende, aprova prontuários e emite documentos. Conta na assinatura."}
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={loading} disabled={email.trim().length === 0}>
              Enviar convite
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ChangeRoleDialog({
  member,
  isSelf,
  onOpenChange,
}: {
  member: TeamMemberRow | null;
  isSelf: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const [role, setRole] = useState<TeamRole | null>(null);
  const [loading, setLoading] = useState(false);

  const current = ROLE_OPTIONS.includes(member?.role as TeamRole)
    ? (member?.role as TeamRole)
    : "MEDICO";
  const value = role ?? current;

  /**
   * ☠️ **B446, fatia 8.**
   *
   * ✅ **CONVERGE por guarda explícita**: `if (member.role === role) return
   * { ok: true }` roda antes do `auth.api.updateMemberRole`, então a segunda
   * chamada não repete a troca **nem dispara o `afterUpdateMemberRole →
   * syncSeats`** que mexe na cobrança. Promover a MEDICO custa assento; repetir
   * a promoção que já valeu, não.
   * ⛔ Essa recusa é `ok: true` calado — daí a frase não prometer que "a
   * resposta vai dizer isso".
   *
   * ☠️ **A guarda `if (loading) return` conserta uma trava que era PINTURA**: o
   * `Button` do DS neutraliza o `onClick` quando `loading`, mas este é
   * `type="submit"` e o formulário submetia assim mesmo (Enter num campo
   * inclusive). Mesmo defeito de classe que a fatia 5 mediu em seis botões.
   */
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!member) return;
    if (loading) return;
    setLoading(true);
    const res = await chamarAction(
      () => updateMemberRole({ memberId: member.id, role: value }),
      { semResposta: CONTA_SEM_CONFIRMACAO, rotulo: "equipe-trocar-papel" },
    );
    setLoading(false);
    if (!res) return;
    if (!res.ok) return void toast.error(res.error);
    toast.success(`Papel de ${member.name} atualizado.`);
    setRole(null);
    onOpenChange(false);
    router.refresh();
  }

  return (
    <Dialog
      open={!!member}
      onOpenChange={(o) => {
        if (!o) setRole(null);
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Trocar papel</DialogTitle>
          <DialogDescription>
            {member
              ? `Defina o papel de ${member.name} na clínica. Profissionais de saúde contam na assinatura.`
              : null}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="member-role">Papel</Label>
            <Select value={value} onValueChange={(v) => setRole(v as TeamRole)}>
              <SelectTrigger id="member-role" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLE_OPTIONS.map((r) => {
                  // O servidor barra o usuário tirar o próprio ADMIN; espelhamos
                  // desabilitando as opções que não incluem ADMIN.
                  const removeAdmin = isSelf && !r.includes("ADMIN");
                  return (
                    <SelectItem key={r} value={r} disabled={removeAdmin}>
                      {TEAM_ROLE_LABEL[r]}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            {isSelf && (
              <p className="text-sm text-muted">
                Você pode adicionar Profissional de saúde ao seu papel, mas não
                remover o próprio acesso de gestão.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={loading}>
              Salvar papel
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RemoveMemberDialog({
  member,
  onOpenChange,
}: {
  member: TeamMemberRow | null;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  /**
   * ☠️ **B446, fatia 8 — e o botão fica em `AlertDialogAction`, fora do `Button`
   * do DS.** Ele usa `disabled={loading}` de verdade, então a trava não é
   * pintura; o defeito era o outro: `setLoading(false)` roda DEPOIS do `await`,
   * sem `finally`, e a rejeição deixava o botão desabilitado para sempre com o
   * diálogo aberto e nada escrito na tela.
   *
   * ✅ **CONVERGE**: `prisma.member.findUnique` não acha a linha na segunda vez e
   * a action recusa com *"Membro não encontrado."* **antes** do
   * `auth.api.removeMember` — então não há segunda remoção nem segundo
   * `afterRemoveMember → syncSeats`.
   * ⚠️ **Convergir não é ser reversível**, e as duas coisas são medidas
   * separadas (a régua está na `EXCLUSAO_SEM_CONFIRMACAO`): a remoção que
   * aconteceu não volta — quem sair precisa de convite novo. O que a classe
   * pergunta é só a primeira.
   */
  async function confirm() {
    if (!member) return;
    setLoading(true);
    const res = await chamarAction(() => removeMember(member.id), {
      semResposta: CONTA_SEM_CONFIRMACAO,
      rotulo: "equipe-remover-membro",
    });
    setLoading(false);
    if (!res) return;
    if (!res.ok) return void toast.error(res.error);
    toast.success(`${member.name} foi removido(a) da clínica.`);
    onOpenChange(false);
    router.refresh();
  }

  return (
    <AlertDialog open={!!member} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remover da clínica?</AlertDialogTitle>
          <AlertDialogDescription>
            {member
              ? `${member.name} (${member.email}) perde o acesso imediatamente. Os registros clínicos criados por ele(a) permanecem na clínica.`
              : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            onClick={confirm}
            disabled={loading}
            // Mesmas classes do Button destructive (contraste ok no dark).
            className="bg-danger text-white hover:opacity-90 dark:text-[#4a1010]"
          >
            Remover
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
