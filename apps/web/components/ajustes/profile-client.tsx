"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AtSign, BadgeCheck, KeyRound, Palette, UserRound } from "lucide-react";
import { toast } from "sonner";
import {
  CONTA_SEM_CONFIRMACAO,
  ChangeMyPasswordSchema,
  EMAIL_SEM_CONFIRMACAO,
  RequestEmailChangeSchema,
  SENHA_SEM_CONFIRMACAO,
  UpdateMyCrmSchema,
  UpdateMyNameSchema,
  memberRoleLabel,
} from "@repo/contracts";
import { Alert, AlertDescription } from "@repo/ui/alert";
import { Avatar, AvatarFallback } from "@repo/ui/avatar";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@repo/ui/card";
import { initials } from "@repo/ui/initials";
import { Input } from "@repo/ui/input";
import { Label } from "@repo/ui/label";
import { PasswordInput } from "@repo/ui/password-input";
import { ThemeToggle } from "@repo/ui/theme";
import {
  changeMyPassword,
  requestEmailChange,
  updateMyCrm,
  updateMyName,
} from "@/lib/actions/profile";
import { chamarAction } from "@/lib/chamar-action";
import { PageHeader } from "@/components/dashboard/page-header";

/**
 * Meu perfil (Épico 20, Bloco 2). Um cartão por assunto, porque cada um tem
 * consequência diferente: nome é cosmético, CRM é pré-requisito de
 * assinatura, senha derruba as outras sessões e e-mail é identidade de login.
 * Um formulão só com "Salvar" esconderia isso.
 *
 * Toda action é sobre a PRÓPRIA conta: nenhum id de usuário sai daqui.
 */
export function ProfileClient({
  name,
  email,
  emailVerified,
  crm,
  clinicName,
  memberRole,
  canEditCrm,
  hasPassword,
}: {
  name: string;
  email: string;
  emailVerified: boolean;
  crm: string | null;
  clinicName: string;
  memberRole: string;
  canEditCrm: boolean;
  hasPassword: boolean;
}) {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader
        breadcrumbs={[
          { label: "Ajustes", href: "/ajustes" },
          { label: "Meu perfil" },
        ]}
        title="Meu perfil"
        description="Seus dados de acesso e preferências. Só você enxerga esta página."
      />

      <Card>
        <CardContent className="flex flex-wrap items-center gap-4 pt-6">
          <Avatar className="size-12">
            <AvatarFallback>{initials(name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{name}</p>
            <p className="truncate text-sm text-text-2">{clinicName}</p>
          </div>
          <Badge variant="neutral">{memberRoleLabel(memberRole)}</Badge>
        </CardContent>
      </Card>

      <NameCard name={name} />
      {canEditCrm && <CrmCard crm={crm} />}
      <EmailCard email={email} emailVerified={emailVerified} />
      {hasPassword ? <PasswordCard /> : <GoogleOnlyCard />}
      <ThemeCard />
    </div>
  );
}

/* ── Nome ─────────────────────────────────────────────────────────────── */

function NameCard({ name }: { name: string }) {
  const router = useRouter();
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  /**
   * ☠️ **B446, fatia 8.** ✅ CONVERGE: a action tem guarda por igualdade
   * (`if (parsed.data.name === ctx.userName) return { ok: true }`) e, sem ela,
   * seria um `update` para o mesmo valor de qualquer forma.
   *
   * ☠️ **A guarda `if (loading) return` conserta uma trava que era PINTURA** — o
   * `Button` do DS neutraliza o `onClick` quando `loading`, mas este é
   * `type="submit"`. Os QUATRO cartões desta tela tinham o mesmo defeito.
   */
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    const parsed = UpdateMyNameSchema.safeParse({ name: value });
    if (!parsed.success) {
      return setError(parsed.error.issues[0]?.message ?? "Dados inválidos.");
    }
    setError(null);
    setLoading(true);
    const res = await chamarAction(() => updateMyName(parsed.data), {
      semResposta: CONTA_SEM_CONFIRMACAO,
      rotulo: "perfil-nome",
    });
    setLoading(false);
    if (!res) return;
    if (!res.ok) return void toast.error(res.error);
    toast.success("Nome atualizado.");
    router.refresh();
  }

  return (
    <form onSubmit={submit}>
      <Card>
        <CardHeader>
          <CardTitle as="h2" className="flex items-center gap-2">
            <UserRound
              aria-hidden
              className="size-4 text-primary"
              strokeWidth={1.5}
            />
            Nome
          </CardTitle>
          <CardDescription>
            Aparece no seu avatar, no menu lateral e na lista da equipe.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="perfil-nome">Nome completo</Label>
            <Input
              id="perfil-nome"
              name="name"
              autoComplete="name"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "perfil-nome-erro" : undefined}
            />
            {error && (
              <p id="perfil-nome-erro" className="text-sm text-danger">
                {error}
              </p>
            )}
          </div>
          <div>
            <Button
              type="submit"
              loading={loading}
              disabled={value.trim() === name}
            >
              Salvar nome
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}

/* ── CRM ──────────────────────────────────────────────────────────────── */

function CrmCard({ crm }: { crm: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState(crm ?? "");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  /**
   * ☠️ **B446, fatia 8.** ✅ CONVERGE: `user.update` com o mesmo `crm` deixa
   * exatamente o mesmo estado. Não há versionamento e não sai `AuditLog`.
   * ☠️ Guarda `if (loading) return` pela PINTURA do `type="submit"`.
   */
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    const parsed = UpdateMyCrmSchema.safeParse({ crm: value });
    if (!parsed.success) {
      return setError(parsed.error.issues[0]?.message ?? "Dados inválidos.");
    }
    setError(null);
    setLoading(true);
    const res = await chamarAction(() => updateMyCrm(parsed.data), {
      semResposta: CONTA_SEM_CONFIRMACAO,
      rotulo: "perfil-crm",
    });
    setLoading(false);
    if (!res) return;
    if (!res.ok) return void toast.error(res.error);
    toast.success("Registro no conselho atualizado.");
    router.refresh();
  }

  return (
    <form onSubmit={submit}>
      <Card>
        <CardHeader>
          <CardTitle as="h2" className="flex items-center gap-2">
            <BadgeCheck
              aria-hidden
              className="size-4 text-primary"
              strokeWidth={1.5}
            />
            Registro no conselho
          </CardTitle>
          <CardDescription>
            Sai impresso na receita e no atestado, e é pré-requisito para
            assinar com certificado digital.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="perfil-crm">Registro (ex.: CRM/SP 123456)</Label>
            <Input
              id="perfil-crm"
              name="crm"
              placeholder="CRM/SP 123456"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "perfil-crm-erro" : undefined}
            />
            {error && (
              <p id="perfil-crm-erro" className="text-sm text-danger">
                {error}
              </p>
            )}
          </div>
          <div>
            <Button
              type="submit"
              loading={loading}
              disabled={value.trim() === (crm ?? "")}
            >
              Salvar registro
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}

/* ── E-mail ───────────────────────────────────────────────────────────── */

function EmailCard({
  email,
  emailVerified,
}: {
  email: string;
  emailVerified: boolean;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [requested, setRequested] = useState(false);

  /**
   * ☠️ **B446, fatia 8.**
   *
   * ✅ **Classe de LEITURA, e o dado é o desenho do fluxo**: esta action não
   * troca e-mail nenhum — ela pede ao Better Auth um link de confirmação para o
   * endereço ATUAL, e a troca só acontece no clique daquele link. Repetir manda
   * um segundo e-mail e nada mais.
   *
   * 🔴 **Frase PRÓPRIA, e não a `CONTA_SEM_CONFIRMACAO`**: quem pediu a troca
   * não teme cobrança — teme ter mudado o próprio login sem saber. E há o teto
   * de `rateLimit("email:…", { max: 3, windowMs: 1 h })`, que faz "tente de
   * novo" sem aviso virar uma parede. O porquê inteiro está na
   * `EMAIL_SEM_CONFIRMACAO`.
   *
   * ☠️ Guarda `if (loading) return` pela PINTURA do `type="submit"`.
   */
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    const parsed = RequestEmailChangeSchema.safeParse({ newEmail: value });
    if (!parsed.success) {
      return setError(parsed.error.issues[0]?.message ?? "Dados inválidos.");
    }
    setError(null);
    setLoading(true);
    const res = await chamarAction(() => requestEmailChange(parsed.data), {
      semResposta: EMAIL_SEM_CONFIRMACAO,
      rotulo: "perfil-trocar-email",
    });
    setLoading(false);
    if (!res) return;
    if (!res.ok) return void toast.error(res.error);
    setRequested(true);
    setValue("");
    toast.success("Pedido enviado. Confirme pelo e-mail atual.");
  }

  return (
    <form onSubmit={submit}>
      <Card>
        <CardHeader>
          <CardTitle as="h2" className="flex items-center gap-2">
            <AtSign
              aria-hidden
              className="size-4 text-primary"
              strokeWidth={1.5}
            />
            E-mail de acesso
          </CardTitle>
          <CardDescription>
            É com ele que você entra na Zyma. Trocar exige confirmação.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium">{email}</p>
            <Badge variant={emailVerified ? "success" : "warning"}>
              {emailVerified ? "Verificado" : "Não verificado"}
            </Badge>
          </div>

          {/* O aviso explica POR QUE nada mudou ainda: sem isso a pessoa acha
            que o botão falhou e clica de novo. */}
          {requested ? (
            <Alert>
              <AlertDescription>
                Enviamos um link de confirmação para <strong>{email}</strong>.
                Até você clicar nele, o seu acesso continua com este e-mail.
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="perfil-email">Novo e-mail</Label>
            <Input
              id="perfil-email"
              name="newEmail"
              type="email"
              inputMode="email"
              autoComplete="off"
              placeholder="voce@clinica.com.br"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby="perfil-email-ajuda"
            />
            <p id="perfil-email-ajuda" className="text-sm text-muted">
              Mandamos o link de confirmação para o e-mail{" "}
              <strong>atual</strong>, não para o novo. Você não fica sem acesso
              no meio do caminho.
            </p>
            {error && <p className="text-sm text-danger">{error}</p>}
          </div>
          <div>
            <Button
              type="submit"
              loading={loading}
              disabled={value.trim().length === 0}
            >
              Pedir troca de e-mail
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}

/* ── Senha ────────────────────────────────────────────────────────────── */

function PasswordCard() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  /**
   * ☠️ **B446, fatia 8 — o call-site desta tela em que "tente de novo" tem
   * PREÇO.**
   *
   * ✅ Classe de LEITURA: `auth.api.changePassword` não empilha nada, e a
   * repetição não cria segunda senha nem segunda sessão.
   *
   * 🔴 **Frase PRÓPRIA por duas medições que a genérica não carrega**: o
   * `rateLimit("senha:…", { max: 5, windowMs: 15 min })` roda ANTES do Better
   * Auth (trancar por quinze minutos quem está reagindo a *"acho que alguém
   * entrou na minha conta"* é o defeito oposto ao que a família combate), e, se
   * a troca aconteceu, a segunda tentativa responde *"A senha atual está
   * incorreta."* — que sem aviso lê como defeito e com aviso vira a evidência de
   * que deu certo. O porquê inteiro está na `SENHA_SEM_CONFIRMACAO`.
   *
   * ☠️ Guarda `if (loading) return` pela PINTURA do `type="submit"` — e aqui ela
   * vale dobrado: cada submissão a mais queima uma das cinco tentativas.
   */
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    const parsed = ChangeMyPasswordSchema.safeParse({
      currentPassword: current,
      newPassword: next,
      confirmPassword: confirm,
    });
    if (!parsed.success) {
      return setError(parsed.error.issues[0]?.message ?? "Dados inválidos.");
    }
    setError(null);
    setLoading(true);
    const res = await chamarAction(() => changeMyPassword(parsed.data), {
      semResposta: SENHA_SEM_CONFIRMACAO,
      rotulo: "perfil-trocar-senha",
    });
    setLoading(false);
    if (!res) return;
    if (!res.ok) return void setError(res.error);
    setCurrent("");
    setNext("");
    setConfirm("");
    toast.success("Senha trocada. As outras sessões foram encerradas.");
  }

  return (
    <form onSubmit={submit}>
      <Card>
        <CardHeader>
          <CardTitle as="h2" className="flex items-center gap-2">
            <KeyRound
              aria-hidden
              className="size-4 text-primary"
              strokeWidth={1.5}
            />
            Senha
          </CardTitle>
          <CardDescription>
            Trocar a senha encerra as sessões abertas nos outros aparelhos. Esta
            continua ativa.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="perfil-senha-atual">Senha atual</Label>
            <PasswordInput
              id="perfil-senha-atual"
              name="currentPassword"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="perfil-senha-nova">Nova senha</Label>
            <PasswordInput
              id="perfil-senha-nova"
              name="newPassword"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
            <p className="text-sm text-muted">Pelo menos 8 caracteres.</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="perfil-senha-confirma">Repita a nova senha</Label>
            <PasswordInput
              id="perfil-senha-confirma"
              name="confirmPassword"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <div>
            <Button
              type="submit"
              loading={loading}
              disabled={!current || !next || !confirm}
            >
              Trocar senha
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}

/** Conta criada pelo Google: não existe senha local para trocar. */
function GoogleOnlyCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2" className="flex items-center gap-2">
          <KeyRound
            aria-hidden
            className="size-4 text-primary"
            strokeWidth={1.5}
          />
          Senha
        </CardTitle>
        <CardDescription>
          Você entra na Zyma pelo Google, então não existe senha aqui para
          trocar. Ela é gerenciada na sua conta Google.
        </CardDescription>
      </CardHeader>
    </Card>
  );
}

/* ── Tema ─────────────────────────────────────────────────────────────── */

function ThemeCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2" className="flex items-center gap-2">
          <Palette
            aria-hidden
            className="size-4 text-primary"
            strokeWidth={1.5}
          />
          Aparência
        </CardTitle>
        <CardDescription>
          Tema claro ou escuro. Fica salvo neste navegador.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ThemeToggle />
      </CardContent>
    </Card>
  );
}
