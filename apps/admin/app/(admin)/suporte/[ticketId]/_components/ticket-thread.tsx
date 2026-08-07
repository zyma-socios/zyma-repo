import { cn } from "@repo/ui/cn";
import type { AdminSupportThreadMessage } from "@repo/contracts";

/**
 * A CONVERSA do chamado, em ordem cronológica (Feature 3.3, caso positivo 1).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * XSS ARMAZENADO: A DEFESA É AQUI, NA RENDERIZAÇÃO
 *
 * O corpo é texto livre escrito pela clínica e volta do banco como ela digitou.
 * Ele é interpolado em JSX (`{m.body}`), que o React ESCAPA — `<img onerror=…>`
 * vira texto na tela, não elemento no DOM. Não existe `dangerouslySetInnerHTML`
 * neste arquivo e não deve passar a existir.
 *
 * O risco é maior aqui do que na tela da clínica: quem lê é um admin com sessão
 * de BACKOFFICE, com poder sobre preço de plano e entitlement de toda a base. Um
 * script que rodasse nesta página rodaria com esse poder.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * QUEM ESCREVEU
 *
 * Mensagem da Zyma leva o nome do admin. Mensagem da clínica leva o nome da
 * CLÍNICA, não da pessoa — e a assimetria é a invariante 7 do AGENTS, não
 * economia: `user` está fora do allowlist do painel, porque o admin lê o negócio
 * das clínicas e não as pessoas delas nominalmente. Para responder um chamado,
 * "quem é o cliente" é a informação necessária; "quem digitou" não é.
 *
 * Componente de SERVIDOR: a thread não tem interação nenhuma. O que é
 * interativo (responder, mudar status, atribuir) vive em componentes próprios.
 */
const DATA_FMT = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

export function TicketThread({
  mensagens,
  clinicaNome,
}: {
  mensagens: AdminSupportThreadMessage[];
  clinicaNome: string | null;
}) {
  if (mensagens.length === 0) {
    // Não deveria acontecer (todo chamado nasce com a primeira mensagem), mas
    // uma thread vazia renderizada como `<ol>` em branco pareceria carregamento
    // travado. Dizer o que é vale mais que esconder.
    return (
      <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-small text-muted">
        Este chamado não tem mensagens.
      </p>
    );
  }

  return (
    <ol aria-label="Mensagens do chamado" className="flex flex-col gap-3">
      {mensagens.map((m) => {
        const daZyma = m.authorType === "ADMIN";
        const autor = daZyma
          ? `Zyma${m.autorNome ? ` — ${m.autorNome}` : ""}`
          : (clinicaNome ?? "Clínica");
        return (
          <li key={m.id}>
            <article
              aria-label={`Mensagem de ${autor}`}
              className={cn(
                "flex flex-col gap-1.5 rounded-lg border p-4",
                // A resposta da Zyma destacada: numa thread longa é o que o
                // admin procura primeiro ("o que já respondemos?").
                daZyma
                  ? "border-primary/30 bg-sec-container/40"
                  : "border-border bg-surface",
              )}
            >
              <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="text-sm font-semibold text-text">{autor}</p>
                <p className="text-xs tabular-nums text-text-2">
                  {DATA_FMT.format(new Date(m.createdAtISO))}
                </p>
              </header>
              {/* Interpolação simples = escapado pelo React. Ver o cabeçalho
                  deste arquivo antes de trocar por qualquer coisa. */}
              <p className="whitespace-pre-wrap break-words text-sm text-text">{m.body}</p>
            </article>
          </li>
        );
      })}
    </ol>
  );
}
