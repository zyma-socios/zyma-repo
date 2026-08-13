import Link from "next/link";
import { ZymaIcon } from "@repo/ui/brand";
import { ThemeToggle } from "@repo/ui/theme";
import { requireAdminContext } from "@/lib/admin-context";
import { AdminDrawer } from "./_components/admin-drawer";
import { AdminNav } from "./_components/admin-nav";
import { SignOutButton } from "./_components/sign-out-button";

/**
 * Gate e shell de TODO o painel do Admin.
 *
 * `requireAdminContext()` no topo é a única barreira de entrada das telas
 * autenticadas: sem sessão ou sem 2FA ele já faz `redirect("/login")` antes de
 * qualquer render. Por isso este layout PRECISA continuar server-side — nunca
 * `"use client"`. O `login` fica FORA deste grupo `(admin)`, então não é gateado.
 * Route groups não adicionam segmento de URL: `(admin)/page.tsx` resolve em `/`,
 * `(admin)/clientes` em `/clientes`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * SPRINT 5 — AS DUAS MUDANÇAS DE MOLDURA
 *
 * 1. **A sidebar caiu de 290px para 240px** (280px só a partir de `xl`). Não é
 *    gosto: `padroes-ui/shell-e-navegacao.md` lista "sidebar fixa de 280px em
 *    viewport de 1024px, comendo 27% da largura" como erro comum, e o B49 mede o
 *    efeito do outro lado — a tabela de clientes rolava 243px na horizontal num
 *    notebook de 1024px. Os 50px devolvidos vão para a área de conteúdo
 *    exatamente na largura onde o defeito aparecia.
 *
 * 2. **A tira horizontal do mobile virou DRAWER.** O porquê está inteiro no
 *    docblock de `admin-nav.tsx` (B50 + B57). Aqui a consequência é que a barra
 *    superior fica com três coisas — menu, marca e tema — em vez de espremer
 *    marca, e-mail, tema, sair E a nav numa faixa só. Identidade e saída moram
 *    no drawer, no mesmo lugar em que moram no rodapé da sidebar: um destino
 *    canônico por função, nas duas formas do shell.
 */
export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const ctx = await requireAdminContext();
  const email = ctx.adminUser.email;

  return (
    <div className="flex min-h-dvh flex-col bg-bg lg:flex-row">
      {/*
        Pular para o conteúdo (WCAG 2.4.1) — a PRIMEIRA coisa focável da página,
        invisível até receber foco.

        O `apps/web` tem isto desde o Épico 25; o painel nunca teve. Sem ele,
        quem navega por teclado atravessa a nav inteira a cada troca de tela, e
        no mobile ainda passa antes pelo gatilho do menu. São 5 destinos hoje e 6
        com o Financeiro — atrito que não aparece em teste automatizado e cansa a
        pessoa até ela desistir do teclado.
      */}
      <a
        href="#conteudo"
        className="sr-only rounded-sm bg-primary px-4 py-3 text-on-primary focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50"
      >
        Pular para o conteúdo
      </a>

      {/* Barra superior — só mobile/tablet (< lg). */}
      <header className="flex items-center gap-2 border-b border-border bg-surface px-2 py-2 lg:hidden">
        <AdminDrawer email={email} />
        <Link
          href="/"
          className="flex min-w-0 shrink items-center gap-2 rounded-sm px-1 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <ZymaIcon aria-hidden className="size-6 shrink-0 text-primary" />
          <span className="truncate text-small font-semibold text-text">Zyma Admin</span>
        </Link>
        <div className="ml-auto shrink-0">
          <ThemeToggle />
        </div>
      </header>

      {/*
        Sidebar — desktop (lg+).

        ⚠️ `sticky top-0 h-dvh` NÃO É ENFEITE, e a ausência dele foi um defeito
        DISFARÇADO por quatro sprints.

        Num flex em linha, a `aside` estica até a altura do item mais alto — o
        `main`. Enquanto todas as telas do painel eram longas, ela esticava
        junto e PARECIA fixa: você rolava e ela continuava lá, porque ia até o
        fim da página. Não estava fixa; estava alta.

        O disfarce caiu na primeira tela curta (a linha do tempo, depois de
        ganhar teto de altura): a página encolheu, a sidebar encolheu junto, e a
        navegação passou a sair de vista ao rolar.

        Com `sticky top-0 h-dvh`, ela ocupa a altura da JANELA e fica onde está,
        independente do tamanho do conteúdo. `overflow-y-auto` é a companhia
        obrigatória: com altura fixa, uma lista de destinos que cresça precisa
        rolar dentro dela em vez de vazar — e o rodapé de identidade continua
        ancorado pelo `mt-auto`, como a régua de shell pede.

        ⚠️ `self-start` É O QUE FAZ O `sticky` FUNCIONAR, e a primeira tentativa
        de conserto esqueceu dele. Num flex em linha, `align-items: stretch` (o
        padrão) estica a `aside` até a altura do container — 1223px na tela em
        que isto foi medido — SOBRESCREVENDO o `h-dvh`. E elemento que já ocupa
        a linha inteira não tem para onde grudar: `sticky` fica sem efeito, em
        silêncio, sem erro nenhum no console.

        `self-start` tira a barra do stretch. Só então `h-dvh` vale, e só então
        `sticky` tem folga para segurar.

        Só do `lg` para cima: abaixo disso quem navega é o drawer da barra
        superior, e o `hidden` já cuida disso.
      */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface lg:sticky lg:top-0 lg:flex lg:h-dvh lg:self-start lg:overflow-y-auto xl:w-[280px]">
        <div className="flex items-center justify-between gap-2 px-5 py-5">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <ZymaIcon aria-hidden className="size-7 text-primary" />
            <span className="text-small font-semibold text-text">Zyma Admin</span>
          </Link>
          <ThemeToggle />
        </div>

        <div className="px-3 py-2">
          <AdminNav />
        </div>

        {/*
          Rodapé: identidade do operador + logout, ancorados na base.

          A régua (`design-dashboards/shell-navegacao.md`) divide aqui — a Apple
          desaconselha ação crítica no pé da sidebar, o mercado faz mesmo assim —
          e o critério dela é objetivo: se a lista de destinos ROLA, o perfil sai
          do pé. Esta não rola (5 itens, 6 com o Financeiro), então o rodapé
          continua válido. O que a régua proíbe é ter os dois: perfil no pé E
          avatar no header. Por isso a barra do mobile não repete nenhum deles.
        */}
        <div className="mt-auto flex flex-col gap-2 border-t border-border px-3 py-4">
          <p className="truncate px-3 text-xs text-muted" title={email}>
            {email}
          </p>
          <SignOutButton />
        </div>
      </aside>

      {/* `tabIndex={-1}` para o alvo do skip link poder RECEBER o foco: sem ele
          o navegador rola até a âncora e deixa o foco onde estava, e a próxima
          tabulação volta para a nav — o pulo desfaz a si mesmo. */}
      <main id="conteudo" tabIndex={-1} className="min-w-0 flex-1 focus-visible:outline-none">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
          {children}
        </div>
      </main>
    </div>
  );
}
