// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CANONICAL_FIELDS } from "@repo/contracts";
import { TooltipProvider } from "@repo/ui/tooltip";

/**
 * A GRADE DA **CONTA, DO PLANO E DA EQUIPE** — *"nenhum clique destas dez telas
 * deixa quem clicou sem resposta quando a chamada não volta"*. **B446**, fatia
 * 8. Ela FECHA a fatia 8.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A CONTAGEM: 23 CALL-SITES POR NOME DE ACTION, 24 GESTOS
 *
 * A regra permanente manda varrer por **nome de action**, nunca por leitura de
 * handler (*lista de endereços num prompt é PISTA, nunca INVENTÁRIO*). A
 * varredura dos dez arquivos partiu dos `import` de `@/lib/actions/` e procurou
 * cada nome importado fora do import: **23 menções**, alcançando **23 actions**
 * — uma por call-site, sem nenhuma action chamada de dois lugares. O escopo
 * recebido dizia "10 superfícies" e não arriscou número de handler, que é o
 * único jeito de a conta fechar.
 *
 * ⚠️ **Gestos são 24, e a diferença tem nome**: `inviteMember` tem UM handler
 * (`send(acceptExtraCost)`) e **DOIS botões** — *"Enviar convite"*
 * (`type="submit"` do formulário) e *"Confirmar e convidar"* (`type="button"`
 * da etapa de consentimento de custo, que só existe quando o servidor pede).
 * Mesmo padrão do `reprocessImportedRecord` da fatia 5 e do `startManualEntry`
 * da 4c: **a decisão de trava se afirma por BOTÃO**, então cada botão é célula.
 *
 * ⛔ **UM gesto ficou FORA da família e é declarado, não esquecido** (furo nº 4):
 * o *"Sair e entrar com …"* de `accept-invitation-actions.tsx` é
 * `onClick={async () => { …; await authClient.signOut(); … }}` — arrow `async`
 * numa prop, com a promessa descartada e o `setLoading(false)` inexistente. É o
 * MESMO modo de falha, mas **não é server action**: `authClient.signOut()` não
 * devolve `{ ok }`, e o `chamarAction` é tipado em `T extends { ok: boolean }`.
 * Migrá-lo exigiria alargar o contrato do helper para uma família que não é
 * esta. **Reportado, não consertado aqui.**
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 A PERGUNTA, RESPONDIDA POR ACTION — e nesta fatia ela custa DINHEIRO
 *
 * *O que acontece se quem clicou repetir?* — regra permanente (*a classe da
 * frase se decide pela CONSEQUÊNCIA DE REPETIR, nunca pelo verbo*). Quatro
 * destas telas escrevem no Stripe, então cada uma foi lida **na action E no
 * adapter** (`packages/core/src/adapters/stripe-payment.ts`), porque presumir
 * idempotência de um provedor de cobrança é o erro que esta fatia existe para
 * não cometer.
 *
 * • **`confirmPlanChange` → NÃO CONVERGE, e é o call-site mais caro da família
 *   inteira.** `planChangeIntent.create` é **incondicional**. No caminho
 *   `immediate` o adapter faz `subscriptions.update` apagando todos os itens
 *   atuais e recriando-os com `proration_behavior: "create_prorations"` —
 *   **sem chave de idempotência em lugar nenhum do adapter**. No `end_of_cycle`
 *   faz `subscriptionSchedules.create({ from_subscription })`, que o Stripe
 *   recusa quando já existe agendamento: a intenção morre em `FALHOU` e a tela
 *   lê *"Nada foi alterado na clínica."*, frase que na REPETIÇÃO é falsa.
 *   ☠️ E o desenho antigo empurrava exatamente para a repetição: na rejeição,
 *   sem toast, diálogo ABERTO e o botão voltando do `isPending` com o mesmo
 *   destino selecionado.
 *
 * • **`cancelSubscription` e `resumeSubscription` → CONVERGEM, e o par é o
 *   melhor exemplo de verbo que engana nesta fatia.** Os dois são
 *   `subscriptions.update` de uma FLAG: `cancel_at_period_end` para `true` e
 *   para `false`. Escrever o mesmo valor duas vezes deixa o mesmo estado, e —
 *   o que assusta e por isso está escrito — **nenhum dos dois emite fatura**.
 *   Não há cobrança, devolução nem antecipação de ciclo.
 *
 * • **`reactivateSeat` → CONVERGE, e assento é justamente o que custa.** A
 *   guarda `if (member.seatState === "ACTIVE") return { ok: true }` roda
 *   **antes** do `member.update` e antes do `syncSeatQuantity`, que é quem mexe
 *   na `quantity` do Stripe. Repetir não cria segundo assento nem toca a
 *   cobrança.
 *
 * • **`cancelScheduledPlanChange` → CONVERGE por guarda, e ela é DUPLA.** A
 *   action exige uma intenção `PENDENTE` antes de falar com o Stripe; e o
 *   adapter só chama `subscriptionSchedules.release` se houver `schedule`,
 *   comentando *"nada agendado: idempotente"*.
 *
 * • **`inviteMember` → CONVERGE, e a guarda é de TERCEIRO.** O plugin de
 *   organização lança `USER_IS_ALREADY_INVITED` para e-mail já convidado.
 *   ⚠️ Conferido no pacote instalado (`better-auth@1.6.25`) que essa guarda tem
 *   condição: ela só vale porque `cancelPendingInvitationsOnReInvite` **não**
 *   está ligada em `lib/auth.ts`. E **convite não consome assento** — o assento
 *   entra no ACEITE, pelo hook `afterAcceptInvitation → syncSeats`.
 *
 * • **`acceptInvitation` e `cancelInvitation` → CONVERGEM**, pela mesma leitura
 *   do plugin: os dois exigem `status === "pending"` e lançam
 *   `INVITATION_NOT_FOUND` na segunda vez.
 *
 * • **`resendInvitation` → CONVERGE.** `resend: true` REAPROVEITA o convite
 *   pendente (renova expiração, reenvia e-mail) em vez de criar outro. O que a
 *   repetição produz é um segundo e-mail.
 *
 * • **`removeMember` → CONVERGE**, pela forma que a `EXCLUSAO_SEM_CONFIRMACAO`
 *   já descreveu: `findUnique` vazio vira *"Membro não encontrado."* antes de
 *   qualquer remoção. ⚠️ Convergir não é ser reversível — quem saiu precisa de
 *   convite novo —, e as duas coisas são medidas separadas.
 *
 * • **`updateMemberRole`, `updateMyName` → CONVERGEM por guarda de igualdade**
 *   (`member.role === role`, `name === ctx.userName`), que devolve `ok: true`
 *   sem repetir a escrita nem o `syncSeats`.
 *
 * • **`updateMyCrm`, `setClinicPricing`, `setDefaultNoteTemplate` → CONVERGEM
 *   por reescrita do mesmo valor** (`update`, `upsert` por chave composta,
 *   `updateMany` + `update` no mesmo id).
 *
 * • **`changeMyPassword` → CONVERGE, mas repetir TEM PREÇO** — e é por isso que
 *   ele não usa a genérica desta fatia. `rateLimit("senha:…", { max: 5,
 *   windowMs: 15 min })` roda antes do Better Auth, e se a troca aconteceu a
 *   segunda tentativa responde *"A senha atual está incorreta."*.
 *
 * • **`requestEmailChange` → CONVERGE, e não troca e-mail nenhum**: manda um
 *   link de confirmação para o endereço ATUAL; a troca acontece no clique dele.
 *   Teto de 3 pedidos por hora.
 *
 * • **`recordTermsAcceptance` → CONVERGE por desenho**: `findFirst({ userId,
 *   version })` e `create` só se não houver. ☠️ E é o call-site mais preso da
 *   fatia: o diálogo é BLOQUEANTE (Esc, clique fora e botão de fechar todos
 *   desativados), então a rejeição que não destravava o botão **trancava a
 *   pessoa fora do app** até recarregar a página.
 *
 * • **`saveNoteTemplate` e `saveAnamneseTemplate` → NÃO CONVERGEM no modo
 *   NOVO.** Os dois têm dois caminhos: com `id` fazem `update` (convergem), sem
 *   `id` fazem `create` **incondicional**, sem dedupe por nome. Repetir em
 *   *"Novo modelo"* cria um segundo modelo idêntico. A frase de escrita serve
 *   aos dois modos porque não afirma falha e não manda repetir.
 *
 * • **`deleteNoteTemplate`, `deleteAnamneseTemplate` → CONVERGEM**: `findUnique`
 *   vazio vira *"Modelo não encontrado."* antes do `delete`.
 *
 * • **`planChangePreview` → LEITURA PURA.** Não escreve linha nenhuma.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ OS DOIS DEFEITOS DE CLASSE QUE AS FATIAS 4c E 5 ENSINARAM A PROCURAR
 *
 *  1. **Trava que era PINTURA.** `packages/ui/src/button.tsx` neutraliza o
 *     `onClick` quando `loading`, mas **não** o `type="submit"`. Nesta fatia
 *     havia **SETE** botões assim — `pricing-card` (1), `profile-client` (4) e
 *     `team-client` (2) —, e em todos o formulário submetia de novo com a
 *     chamada em voo, inclusive por Enter num campo. O conserto é a guarda
 *     `if (loading) return` no handler, que foi o precedente da fatia 5. O caso
 *     `a decisão de trava, medida pelo SEGUNDO gesto` é o que separa a trava da
 *     pintura: ele conta **quantas vezes a action foi alcançada**, nunca lê
 *     atributo.
 *
 *  2. **Pintura otimista sem rollback.** Procurada nas dez e **não encontrada**:
 *     nenhuma destas telas pinta o desfecho antes da resposta. O que existe de
 *     mais parecido é a escrita otimista do plano, e ela é do SERVIDOR
 *     (`confirmPlanChange` grava local antes de responder), não da tela.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ FUROS DECLARADOS — no primeiro dia, como o `AGENTS.md` exige
 *
 *  1. **Não afere COPY.** Nenhum caso casa o texto de uma frase. O que se
 *     afirma é que a rejeição diz **algo** legível, sem jargão, e que diz algo
 *     que os outros desfechos não dizem. Casar frase é o que a regra permanente
 *     proíbe (*casar frase não é casar classe, e o texto é de PRODUTO*).
 *  2. **Não há META de família.** Quem responde *"quem mais existe?"* é
 *     `superficie-de-action-tem-dono.test.ts` — mesma escolha das grades das
 *     fatias 4 e 5.
 *  3. **jsdom.** Nenhum caso depende de foco ou de visibilidade: as travas são
 *     medidas pela contagem de chamadas à action, não por atributo.
 *  4. **O `signOut` do convite** fica fora, pela razão do topo.
 *  5. **`@repo/ui/theme` é dublado** no cartão de perfil: o `ThemeToggle` monta
 *     `next-themes` fora de qualquer provider, e o objeto desta grade é o botão
 *     de salvar, não a alternância de tema.
 */

/* ═══════════════════════════ O QUE SE DUBLA ═══════════════════════════ */

type NomeDeAcao =
  | "planChangePreview"
  | "confirmPlanChange"
  | "cancelSubscription"
  | "cancelScheduledPlanChange"
  | "resumeSubscription"
  | "reactivateSeat"
  | "inviteMember"
  | "resendInvitation"
  | "cancelInvitation"
  | "updateMemberRole"
  | "removeMember"
  | "acceptInvitation"
  | "updateMyName"
  | "updateMyCrm"
  | "changeMyPassword"
  | "requestEmailChange"
  | "setClinicPricing"
  | "saveNoteTemplate"
  | "setDefaultNoteTemplate"
  | "deleteNoteTemplate"
  | "saveAnamneseTemplate"
  | "deleteAnamneseTemplate"
  | "recordTermsAcceptance";

type Desfecho =
  | { tipo: "em-voo" }
  | { tipo: "sucesso" }
  | { tipo: "recusa"; error: string }
  | { tipo: "rejeita" };

interface Registro {
  toasts: { canal: string; texto: string }[];
  refreshes: number;
  pushes: string[];
  chamadas: NomeDeAcao[];
  reportados: string[];
  liberar?: () => void;
}

/** O consentimento de custo que leva o diálogo de convite à segunda etapa. */
const CUSTO_DO_ASSENTO = {
  extraSeatNumber: 2,
  monthlyCents: 9900,
  newMonthlyTotalCents: 39900,
  proratedNowCents: 4500,
  daysRemaining: 14,
};

/** A resposta de sucesso de cada action, na FORMA que o call-site consome. */
function sucessoDe(nome: NomeDeAcao): unknown {
  if (nome === "planChangePreview") {
    return {
      ok: true,
      data: {
        fromPlan: "PRO",
        toPlan: "SOLO",
        activeDoctors: 1,
        outcome: { kind: "fits" },
        newMonthlyCents: 19900,
        timing: "immediate",
        effectiveAt: null,
        professionals: [],
      },
    };
  }
  if (nome === "saveNoteTemplate" || nome === "saveAnamneseTemplate") {
    return { ok: true, data: { id: "tpl_novo" } };
  }
  if (nome === "acceptInvitation") return { ok: true, data: { organizationId: "org_1" } };
  return { ok: true };
}

/**
 * Instala os dublês e devolve o registro do que quem clicou percebeu.
 *
 * `vi.resetModules()` antes de cada montagem: sem ele o segundo caso importa o
 * componente já ligado aos dublês do primeiro e mede o NADA.
 *
 * @param primeiraRespostaDoAlvo Resposta ÚNICA da primeira chamada ao alvo,
 *   quando o gesto medido só existe depois de uma primeira ida ao servidor. Só
 *   a etapa de consentimento de custo do convite precisa disto — e é declarado
 *   aqui em vez de escondido num montador para que o caso não meça o gesto
 *   errado sem ninguém ver.
 */
async function bancada(
  alvo: NomeDeAcao,
  desfecho: Desfecho,
  primeiraRespostaDoAlvo?: unknown,
): Promise<Registro> {
  cleanup();
  vi.resetModules();

  const registro: Registro = {
    toasts: [],
    refreshes: 0,
    pushes: [],
    chamadas: [],
    reportados: [],
  };

  /*
   * ☠️ O ALARME. A janela sem resposta é, em boa parte das vezes, a chamada que
   * **não chegou ao servidor** — não há `captureIssue` nenhum lá, e sem isto ela
   * some sem deixar rastro. É a segunda garantia do helper, invisível na tela.
   */
  vi.doMock("@sentry/nextjs", () => ({
    captureException: (erro: unknown) => {
      registro.reportados.push(erro instanceof Error ? erro.message : String(erro));
    },
  }));
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://chave@exemplo.ingest/1");

  let primeiraJaGasta = false;
  const dubla = (nome: NomeDeAcao) => async (): Promise<unknown> => {
    registro.chamadas.push(nome);
    if (nome !== alvo) return sucessoDe(nome);

    if (primeiraRespostaDoAlvo !== undefined && !primeiraJaGasta) {
      primeiraJaGasta = true;
      return primeiraRespostaDoAlvo;
    }

    switch (desfecho.tipo) {
      case "em-voo":
        return new Promise((resolver) => {
          registro.liberar = () => resolver(sucessoDe(nome));
        });
      case "sucesso":
        return sucessoDe(nome);
      case "recusa":
        return { ok: false, error: desfecho.error };
      case "rejeita":
        /* ☠️ A mensagem carrega vocabulário de dev DE PROPÓSITO: se a superfície
           a jogar na tela, a asserção de jargão reprova. */
        throw new Error("TypeError: Failed to fetch — POST /ajustes (server action)");
    }
  };

  vi.doMock("sonner", () => ({
    toast: {
      success: (texto: string) => registro.toasts.push({ canal: "success", texto }),
      error: (texto: string) => registro.toasts.push({ canal: "error", texto }),
      warning: (texto: string) => registro.toasts.push({ canal: "warning", texto }),
      info: (texto: string) => registro.toasts.push({ canal: "info", texto }),
    },
  }));

  vi.doMock("next/navigation", () => ({
    useRouter: () => ({
      refresh: () => {
        registro.refreshes += 1;
      },
      push: (destino: string) => {
        registro.pushes.push(destino);
      },
      replace: () => {},
      prefetch: () => {},
    }),
    usePathname: () => "/ajustes",
    useSearchParams: () => new URLSearchParams(),
  }));

  vi.doMock("@/lib/actions/plan-change", () => ({
    planChangePreview: dubla("planChangePreview"),
    confirmPlanChange: dubla("confirmPlanChange"),
    cancelSubscription: dubla("cancelSubscription"),
    cancelScheduledPlanChange: dubla("cancelScheduledPlanChange"),
    resumeSubscription: dubla("resumeSubscription"),
    reactivateSeat: dubla("reactivateSeat"),
  }));

  vi.doMock("@/lib/actions/team", () => ({
    inviteMember: dubla("inviteMember"),
    resendInvitation: dubla("resendInvitation"),
    cancelInvitation: dubla("cancelInvitation"),
    updateMemberRole: dubla("updateMemberRole"),
    removeMember: dubla("removeMember"),
    acceptInvitation: dubla("acceptInvitation"),
  }));

  vi.doMock("@/lib/actions/profile", () => ({
    updateMyName: dubla("updateMyName"),
    updateMyCrm: dubla("updateMyCrm"),
    changeMyPassword: dubla("changeMyPassword"),
    requestEmailChange: dubla("requestEmailChange"),
  }));

  vi.doMock("@/lib/actions/financeiro", () => ({
    setClinicPricing: dubla("setClinicPricing"),
  }));

  vi.doMock("@/lib/actions/note-templates", () => ({
    saveNoteTemplate: dubla("saveNoteTemplate"),
    setDefaultNoteTemplate: dubla("setDefaultNoteTemplate"),
    deleteNoteTemplate: dubla("deleteNoteTemplate"),
  }));

  vi.doMock("@/lib/actions/prontuario", () => ({
    saveAnamneseTemplate: dubla("saveAnamneseTemplate"),
    deleteAnamneseTemplate: dubla("deleteAnamneseTemplate"),
  }));

  vi.doMock("@/lib/actions/legal", () => ({
    recordTermsAcceptance: dubla("recordTermsAcceptance"),
  }));

  /* Furo declarado nº 4: o `signOut` não é server action e não entra na grade.
     O dublê existe só para o módulo do convite carregar sob jsdom. */
  vi.doMock("@/lib/auth-client", () => ({
    authClient: { signOut: async () => ({ data: null, error: null }) },
  }));

  /* Furo declarado nº 5: `next-themes` fora de provider não é o objeto daqui. */
  vi.doMock("@repo/ui/theme", () => ({
    ThemeToggle: () => null,
    ThemeProvider: ({ children }: { children: React.ReactNode }) => children,
  }));

  return registro;
}

/* ═══════════════ O INSTRUMENTO DA TRAVA, E A ÂNCORA DELE ═══════════════ */

interface Botao {
  /** Índice + rótulo LIDO NA MONTAGEM. Ver o porquê do índice abaixo. */
  chave: string;
  no: HTMLElement;
  /**
   * Estava DENTRO de um diálogo na hora da fotografia?
   *
   * ☠️ É identidade, não valor — e a distinção é a que a regra permanente
   * exige. Ela precisa ser lida ANTES do gesto: seis diálogos desta fatia se
   * fecham, e na hora de assertar já não existe `[role="dialog"]` nenhum para
   * perguntar. Sem isto, declarar "os botões do diálogo saem" viraria uma
   * lista de rótulos e índices que quebra ao mexer no layout da tela.
   */
  noDialogo: boolean;
}

/**
 * Fotografa TODO `<button>` do documento, ANTES do gesto.
 *
 * ⚠️ **O rótulo é lido na montagem, e a chave carrega o índice** — o `Button` do
 * DS troca o conteúdo por *"Carregando…"* quando trava, então o nome de depois
 * não identifica o botão de antes, e telas com botões de mesmo rótulo
 * colapsariam num só. Nesta fatia isso não é hipótese: a tela de assinatura tem
 * *"Cancelar assinatura"* no card E no diálogo, e o de convite tem *"Cancelar"*
 * em duas linhas diferentes.
 */
function fotografarBotoes(): Botao[] {
  const dialogos = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')];
  return [...document.querySelectorAll("button")].map((no, i) => ({
    chave: `#${i} ${(no.textContent ?? "").replace(/\s+/g, " ").trim() || "(sem rótulo)"}`,
    no: no as HTMLElement,
    noDialogo: dialogos.some((d) => d.contains(no)),
  }));
}

/**
 * Lê a trava de cada botão fotografado.
 *
 * ☠️ **`document.body.contains` ANTES de ler o atributo.** Nó que o React já
 * derrubou mantém `aria-busy="true"` para sempre, e ler dele produz o veredito
 * *"o botão fica preso"* sobre um botão que não existe mais — a classe de erro
 * dominante deste repositório. Aqui não é hipótese: SEIS dos dez diálogos desta
 * fatia se fecham no sucesso.
 */
function lerTravas(botoes: Botao[]): Record<string, string> {
  const estado: Record<string, string> = {};
  for (const b of botoes) {
    estado[b.chave] = document.body.contains(b.no)
      ? (b.no.getAttribute("aria-busy") ?? "sem trava")
      : "SAIU DO DOCUMENTO";
  }
  return estado;
}

/** Ninguém trava — o mapa das telas cujo gesto não deixa nada preso. */
function nenhumaTrava(botoes: Botao[]) {
  return Object.fromEntries(botoes.map((b) => [b.chave, "sem trava"]));
}

/**
 * O diálogo se fecha: sai quem estava DENTRO dele na fotografia, fica o resto.
 *
 * ⚠️ Ler o DOM para saber QUAL botão é qual não é derivar o esperado do que
 * aconteceu — o que a regra permanente proíbe é derivar o VALOR asserido, e os
 * dois valores (`SAIU DO DOCUMENTO` e `sem trava`) continuam declarados aqui. A
 * pertinência ao diálogo é lida na MONTAGEM, junto com o rótulo, pelo mesmo
 * motivo: depois do gesto o diálogo já não existe para ser perguntado.
 */
function saemOsDoDialogo(botoes: Botao[]) {
  return Object.fromEntries(
    botoes.map((b) => [b.chave, b.noDialogo ? "SAIU DO DOCUMENTO" : "sem trava"]),
  );
}

/* ═══════════════════════ OS MONTADORES DAS TELAS ═══════════════════════ */

const MEMBROS = [
  {
    id: "mem_1",
    userId: "usr_1",
    name: "Dra. Helena Prado",
    email: "helena@clinica.test",
    role: "ADMIN,MEDICO",
    sinceISO: "2026-01-10T12:00:00.000Z",
  },
  {
    id: "mem_2",
    userId: "usr_2",
    name: "Dr. Ivo Sales",
    email: "ivo@clinica.test",
    role: "MEDICO",
    sinceISO: "2026-03-02T12:00:00.000Z",
  },
];

const CONVITES = [
  {
    id: "inv_1",
    email: "novo@clinica.test",
    role: "SECRETARIA",
    expiresAtISO: "2027-01-01T12:00:00.000Z",
    expired: false,
  },
];

/**
 * ⚠️ **As seções levam TODOS os campos canônicos, e não é enfeite de fixture.**
 *
 * O botão de salvar do editor nasce `disabled={!canSave}`, e `canSave` exige
 * `unassigned.length === 0` — cada campo do prontuário em exatamente uma seção.
 * Com uma fixture parcial o botão fica inerte, o gesto não alcança action
 * nenhuma e TODO caso desta superfície mediria o nada, em verde. Foi assim que
 * a fatia 4b passou sob sabotagem.
 */
const TODOS_OS_CAMPOS = Object.keys(CANONICAL_FIELDS);

const MODELOS_DE_NOTA = [
  {
    id: "tpl_1",
    name: "SOAP",
    isDefault: true,
    sections: [{ label: "Nota", keys: TODOS_OS_CAMPOS }],
  },
  {
    id: "tpl_2",
    name: "Retorno",
    isDefault: false,
    sections: [{ label: "Resumo", keys: TODOS_OS_CAMPOS }],
  },
];

const MODELOS_DE_ANAMNESE = [
  {
    id: "anm_1",
    name: "Primeira consulta",
    system: false,
    questions: [
      { id: "q1", label: "Qual a queixa?", type: "TEXTO", target: "queixaPrincipal" },
    ],
  },
];

const ASSENTO_PAUSADO = [
  { userId: "usr_9", name: "Dra. Nara Lima", email: "nara@clinica.test", reason: null },
];

/** Abre um `DropdownMenu` do Radix por TECLADO — o clique não o abre neste jsdom. */
function abrirMenu(gatilho: HTMLElement): void {
  fireEvent.keyDown(gatilho, { key: "Enter" });
}

/* eslint-disable @typescript-eslint/no-explicit-any */

async function montarAssinatura(over: Record<string, unknown> = {}): Promise<void> {
  const mod = await import("@/components/ajustes/subscription-manager");
  const C = mod.SubscriptionManager as any;
  render(
    <C
      currentPlan="PRO"
      interval="month"
      currentPeriodEndISO="2026-09-30T12:00:00.000Z"
      cancelScheduled={false}
      scheduledChange={null}
      inactiveSeats={[]}
      planMenor="SOLO"
      {...over}
    />,
  );
}

/** A tela de assinatura com o alerta de troca agendada aberto. */
async function montarDesfazerTroca(): Promise<void> {
  await montarAssinatura({
    scheduledChange: { toPlan: "SOLO", effectiveAtISO: "2026-09-30T12:00:00.000Z" },
  });
}

/** A tela de assinatura com o alerta de cancelamento agendado. */
async function montarRetomar(): Promise<void> {
  await montarAssinatura({ cancelScheduled: true });
}

/** A tela de assinatura com um assento pausado para reativar. */
async function montarReativarAssento(): Promise<void> {
  await montarAssinatura({ inactiveSeats: ASSENTO_PAUSADO });
}

/** Abre o diálogo de CANCELAMENTO a partir da tela de assinatura. */
async function montarCancelarAssinatura(): Promise<void> {
  await montarAssinatura();
  fireEvent.click(screen.getByRole("button", { name: /^cancelar assinatura$/i }));
  await screen.findByText(/o que acontece com os prontuários/i);
}

/**
 * Abre o diálogo de TROCA DE PLANO a partir da tela de assinatura, e espera o
 * preview chegar.
 *
 * ⚠️ A espera é pelo botão de confirmar, que nasce `disabled={!preview}`: sem
 * ela o gesto cairia num botão inerte e TODO caso desta superfície mediria o
 * nada, em verde. É a armadilha que a fatia 4b pagou.
 */
async function montarTrocarPlano(): Promise<void> {
  await montarAssinatura();
  fireEvent.click(screen.getByRole("button", { name: /mudar para clínica/i }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: /mudar agora/i })).not.toBeDisabled(),
  );
}

/** O mesmo diálogo, mas o gesto medido é a MONTAGEM (a busca do preview). */
async function montarPreviaDoPlano(): Promise<void> {
  await montarAssinatura();
  fireEvent.click(screen.getByRole("button", { name: /mudar para clínica/i }));
}

async function montarEquipe(): Promise<void> {
  const mod = await import("@/components/ajustes/team-client");
  const C = mod.TeamClient as any;
  render(
    <C
      perfil="CLINICA"
      currentUserId="usr_1"
      ownerUserId="usr_1"
      members={MEMBROS}
      invitations={CONVITES}
    />,
  );
}

/** Abre o diálogo de CONVITE com o e-mail preenchido (o botão exige um). */
async function montarConvidar(): Promise<void> {
  await montarEquipe();
  fireEvent.click(screen.getByRole("button", { name: /^convidar$/i }));
  const campo = await screen.findByLabelText(/e-mail/i);
  fireEvent.change(campo, { target: { value: "pessoa@clinica.test" } });
}

/**
 * Leva o diálogo de convite até a ETAPA DE CUSTO — o segundo gesto do
 * `inviteMember`.
 *
 * A primeira chamada devolve `costConsent` (via `primeiraRespostaDoAlvo`), que é
 * o que o servidor faz quando o convite gera cobrança; só então existe o botão
 * *"Confirmar e convidar"*.
 */
async function montarConfirmarCusto(): Promise<void> {
  await montarConvidar();
  fireEvent.click(screen.getByRole("button", { name: /enviar convite/i }));
  await screen.findByRole("button", { name: /confirmar e convidar/i });
}

/** Abre o diálogo de TROCAR PAPEL pelo menu de ações do membro. */
async function montarTrocarPapel(): Promise<void> {
  await montarEquipe();
  abrirMenu(screen.getByLabelText("Ações para Dr. Ivo Sales"));
  fireEvent.click(await screen.findByRole("menuitem", { name: /trocar papel/i }));
  await screen.findByRole("button", { name: /salvar papel/i });
}

/** Abre o AlertDialog de REMOVER pelo menu de ações do membro. */
async function montarRemoverMembro(): Promise<void> {
  await montarEquipe();
  abrirMenu(screen.getByLabelText("Ações para Dr. Ivo Sales"));
  fireEvent.click(await screen.findByRole("menuitem", { name: /remover da clínica/i }));
  await screen.findByRole("button", { name: /^remover$/i });
}

/**
 * ⚠️ Os cartões de nome e de registro nascem com o botão `disabled` até o campo
 * MUDAR (`disabled={value.trim() === name}`). O montador altera os dois, senão o
 * gesto cai num botão inerte e toda a célula mediria o nada, em verde.
 */
async function montarPerfil(): Promise<void> {
  const mod = await import("@/components/ajustes/profile-client");
  const C = mod.ProfileClient as any;
  render(
    <C
      name="Dra. Helena Prado"
      email="helena@clinica.test"
      emailVerified
      crm="CRM/SP 123456"
      clinicName="Clínica Aurora"
      memberRole="ADMIN,MEDICO"
      canEditCrm
      hasPassword
    />,
  );
  fireEvent.change(screen.getByLabelText(/nome completo/i), {
    target: { value: "Dra. Helena Prado Neves" },
  });
  fireEvent.change(screen.getByLabelText(/registro \(ex/i), {
    target: { value: "CRM/SP 654321" },
  });
}

/** O cartão da SENHA precisa dos três campos preenchidos para o Zod passar. */
async function montarTrocarSenha(): Promise<void> {
  await montarPerfil();
  fireEvent.change(screen.getByLabelText(/senha atual/i), {
    target: { value: "senhaAntiga1" },
  });
  fireEvent.change(screen.getByLabelText(/^nova senha$/i), {
    target: { value: "senhaNova12345" },
  });
  fireEvent.change(screen.getByLabelText(/repita a nova senha/i), {
    target: { value: "senhaNova12345" },
  });
}

/** O cartão do E-MAIL precisa de um endereço diferente do atual. */
async function montarTrocarEmail(): Promise<void> {
  await montarPerfil();
  fireEvent.change(screen.getByLabelText(/novo e-mail/i), {
    target: { value: "outro@clinica.test" },
  });
}

async function montarPrecos(): Promise<void> {
  const mod = await import("@/components/ajustes/pricing-card");
  const C = mod.PricingCard as any;
  render(<C initial={{}} />);
  fireEvent.click(screen.getByRole("button", { name: /financeiro/i }));
  await screen.findByRole("button", { name: /salvar preços/i });
}

async function montarModelosDeNota(): Promise<void> {
  const mod = await import("@/components/ajustes/note-templates");
  const C = mod.NoteTemplates as any;
  render(<C templates={MODELOS_DE_NOTA} />);
}

/** Abre o EDITOR de modelo de nota, no modo EDITAR (o `id` vai junto). */
async function montarEditarModeloDeNota(): Promise<void> {
  await montarModelosDeNota();
  fireEvent.click(screen.getAllByRole("button", { name: /^editar$/i })[0]!);
  await screen.findByRole("button", { name: /salvar modelo/i });
}

/** Abre o AlertDialog de EXCLUIR modelo de nota. */
async function montarExcluirModeloDeNota(): Promise<void> {
  await montarModelosDeNota();
  fireEvent.click(screen.getByLabelText("Excluir Retorno"));
  await screen.findByRole("button", { name: /^excluir$/i });
}

/**
 * ⚠️ **O `TooltipProvider` é do LAYOUT, não desta tela** — o cabeçalho do cartão
 * usa `InfoHint`, que monta um `Tooltip` do Radix e explode sem provider. Ele
 * entra no montador porque em produção quem o fornece é o `app/(app)/layout`;
 * dublá-lo esconderia o componente que a grade quer montar de verdade.
 */
async function montarModelosDeAnamnese(): Promise<void> {
  const mod = await import("@/components/ajustes/anamnese-templates");
  const C = mod.AnamneseTemplates as any;
  render(
    <TooltipProvider>
      <C templates={MODELOS_DE_ANAMNESE} />
    </TooltipProvider>,
  );
}

/**
 * Abre o EDITOR de anamnese.
 *
 * ⚠️ O botão de salvar nasce `disabled` enquanto houver problema de validação
 * (nome vazio, pergunta sem texto), e a fixture já vem válida — a espera abaixo
 * é a âncora de que ele está mesmo alcançável.
 */
async function montarEditarModeloDeAnamnese(): Promise<void> {
  await montarModelosDeAnamnese();
  fireEvent.click(screen.getByLabelText("Editar Primeira consulta"));
  const salvar = await screen.findByRole("button", { name: /salvar modelo/i });
  expect(salvar, "o editor abriu com o salvar inerte: o gesto não alcançaria a action").not.toBeDisabled();
}

/**
 * A remoção de modelo de anamnese passa por `window.confirm`.
 *
 * ⚠️ O dublê devolve `true` **sempre**, e isso é declarado: sem ele o gesto
 * pararia antes da action e todo caso desta superfície mediria o nada, em
 * verde. O `confirm` nativo do jsdom não é implementado.
 */
async function montarRemoverModeloDeAnamnese(): Promise<void> {
  vi.stubGlobal("confirm", () => true);
  await montarModelosDeAnamnese();
}

async function montarAceitarConvite(): Promise<void> {
  const mod = await import("@/components/auth/accept-invitation-actions");
  const C = mod.AcceptInvitationActions as any;
  render(
    <C
      invitationId="inv_1"
      invitedEmail="helena@clinica.test"
      sessionEmail="helena@clinica.test"
      redirectTo="/accept-invitation/inv_1"
    />,
  );
}

async function montarTermos(): Promise<void> {
  const mod = await import("@/components/legal/terms-gate");
  const C = mod.TermsGate as any;
  render(<C version="2026-08-01" />);
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * ⚠️ Teto FOLGADO para reencontrar o ponto de partida, e a razão é determinismo,
 * não tolerância: com a trava ligada o `Button` do DS troca o nome acessível por
 * *"Carregando…"*, e quatro call-sites desta fatia rodam dentro de
 * `useTransition`. Botão que nunca destrave continua reprovando: o teto é 4s,
 * não infinito.
 */
const ESPERA_DA_VOLTA = { timeout: 4000 };

/* ═══════════════════════════ AS SUPERFÍCIES ═══════════════════════════ */

interface Superficie {
  nome: string;
  /** O que o quarto META cruza com o fonte. Não é decoração. */
  arquivo: string;
  /** A action cujo desfecho esta célula controla. */
  acao: NomeDeAcao;
  /**
   * 🔴 A CLASSE DA FRASE, decidida pela CONSEQUÊNCIA DE REPETIR. É ela que
   * define se existe gesto — e é o que o caso `só recarrega quando há o que
   * CONFERIR` torna observável. Sem este campo, trocar a classe de uma frase não
   * moveria um caso sequer.
   */
  classe: "escrita" | "leitura";
  /**
   * 🔴 A DECISÃO DE TRAVA, na forma que se pode INVERTER.
   *
   * `true` = este gesto bloqueia o segundo enquanto a chamada está em voo. O
   * caso que a mede conta **quantas vezes a action foi alcançada**, nos dois
   * sentidos — nunca o atributo, que pode ser pintura.
   */
  trava: boolean;
  /**
   * 🔴 **A TRAVA É O SUMIÇO DO BOTÃO, não um atributo nele.**
   *
   * O `AlertDialogAction` do Radix **fecha o alerta no próprio clique** (é o
   * comportamento padrão, e nenhum dos dois call-sites o previne). O botão sai
   * do documento antes de a resposta chegar, então o segundo gesto não tem
   * alvo: a trava é real e mais forte que `disabled`, mas o caso genérico
   * reprovaria por *"o alvo saiu do documento"* — que aqui é a propriedade, não
   * o defeito.
   *
   * ⚠️ Declarado por célula de propósito. Se um call-site destes passar a
   * segurar o alerta aberto (`onSelect` com `preventDefault`), esta linha fica
   * falsa e o caso reprova — que é como tem de ser.
   */
  travaPorSumico?: true;
  /** Rótulo curto da decisão no sucesso — entra no nome do caso. */
  decisaoNoSucesso: string;
  /**
   * 🔴 A DECISÃO DE TRAVA NO CAMINHO FELIZ, **botão a botão**.
   *
   * ⛔ O mapa é DECLARADO, nunca lido do DOM: derivar o esperado do que aconteceu
   * é escrever a fixture a partir da crença do código (regra permanente).
   */
  travasNoSucesso(botoes: Botao[], alvo: Botao): Record<string, string>;
  /** O que quem clicou lê quando a action RECUSA — a frase é dela, não nossa. */
  recusa: { error: string };
  /** Resposta única da PRIMEIRA chamada, quando o gesto medido é o segundo. */
  primeiraResposta?: unknown;
  montar(): Promise<void>;
  /** O gesto é a MONTAGEM, não um clique. */
  gestoEhMontagem?: true;
  /** Dá o gesto e devolve o botão alvo da trava — ou `null` se o gesto é montar. */
  clicar(): Promise<HTMLElement | null>;
  /** Reencontra o ponto de partida do segundo gesto, por PAPEL e não por nó. */
  reencontrar(): Promise<HTMLElement>;
  /** O gesto INTEIRO de tentar de novo, quando é maior que "clicar de novo". */
  clicarDeNovo?(): Promise<HTMLElement | null>;
}

/** Clica um botão pelo papel e devolve o nó — o gesto mais comum da grade. */
async function pelaAcao(nome: RegExp): Promise<HTMLElement> {
  const botao = screen.getByRole("button", { name: nome });
  fireEvent.click(botao);
  return botao;
}

const SUPERFICIES: Superficie[] = [
  /* ─────────────────────── subscription-manager.tsx ─────────────────────── */
  {
    nome: "desfazer a troca agendada — cancelScheduledPlanChange",
    arquivo: "components/ajustes/subscription-manager.tsx",
    acao: "cancelScheduledPlanChange",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — o alerta continua na tela',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Não há troca agendada." },
    montar: montarDesfazerTroca,
    clicar: () => pelaAcao(/desfazer a troca/i),
    reencontrar: () => screen.findByRole("button", { name: /desfazer a troca/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "retomar a assinatura cancelada — resumeSubscription",
    arquivo: "components/ajustes/subscription-manager.tsx",
    acao: "resumeSubscription",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — o alerta continua na tela',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Não foi possível retomar a assinatura agora." },
    montar: montarRetomar,
    clicar: () => pelaAcao(/retomar a assinatura/i),
    reencontrar: () => screen.findByRole("button", { name: /retomar a assinatura/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "devolver o assento pausado — reactivateSeat",
    arquivo: "components/ajustes/subscription-manager.tsx",
    acao: "reactivateSeat",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — a lista continua na tela',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Pessoa não encontrada nesta clínica." },
    montar: montarReativarAssento,
    clicar: () => pelaAcao(/^reativar$/i),
    reencontrar: () => screen.findByRole("button", { name: /^reativar$/i }, ESPERA_DA_VOLTA),
  },

  /* ───────────────────────────── cancel-dialog.tsx ───────────────────────── */
  {
    nome: "agendar o cancelamento — cancelSubscription",
    arquivo: "components/ajustes/cancel-dialog.tsx",
    acao: "cancelSubscription",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: "o diálogo INTEIRO sai; ficam os botões da tela de trás",
    /* Os do card de assinatura ficam; os do diálogo saem. Declarado pelos
       rótulos de MONTAGEM — o "Cancelar assinatura" #0 é o do card. */
    travasNoSucesso: (botoes) =>
      saemOsDoDialogo(botoes),
    recusa: { error: "Sem assinatura ativa." },
    montar: montarCancelarAssinatura,
    async clicar() {
      /* O diálogo repete o rótulo do card: o alvo é o ÚLTIMO. */
      const todos = screen.getAllByRole("button", { name: /^cancelar assinatura$/i });
      const botao = todos[todos.length - 1]!;
      fireEvent.click(botao);
      return botao;
    },
    async reencontrar() {
      const todos = await screen.findAllByRole(
        "button",
        { name: /^cancelar assinatura$/i },
        ESPERA_DA_VOLTA,
      );
      return todos[todos.length - 1]!;
    },
  },

  /* ─────────────────────── plan-change-dialog.tsx ─────────────────────── */
  {
    nome: "calcular o impacto da troca — planChangePreview",
    arquivo: "components/ajustes/plan-change-dialog.tsx",
    acao: "planChangePreview",
    classe: "leitura",
    trava: false,
    decisaoNoSucesso: "nada trava e o diálogo mostra os números",
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Plano inválido." },
    montar: montarPreviaDoPlano,
    gestoEhMontagem: true,
    clicar: async () => null,
    reencontrar: () => screen.findByRole("button", { name: /tentar de novo/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "confirmar a troca de plano — confirmPlanChange",
    arquivo: "components/ajustes/plan-change-dialog.tsx",
    acao: "confirmPlanChange",
    classe: "escrita",
    trava: true,
    decisaoNoSucesso: "o diálogo INTEIRO sai; ficam os botões da tela de trás",
    travasNoSucesso: (botoes) => saemOsDoDialogo(botoes),
    recusa: { error: "A clínica ainda não tem assinatura ativa." },
    montar: montarTrocarPlano,
    clicar: () => pelaAcao(/mudar agora|agendar a troca/i),
    /**
     * 🔴 **O ponto de partida do segundo gesto é o BOTÃO DA TELA DE TRÁS, e essa
     * é a consequência visível da decisão desta superfície.**
     *
     * Nas outras células ele é o mesmo botão de antes. Aqui não pode ser: o
     * `executarGesto` FECHA o diálogo na janela sem resposta, de propósito —
     * é o que tira da frente o botão cuja repetição seria a segunda proração, e
     * o que torna *"confira nesta tela"* verdadeiro. Repetir passa a ser um ato
     * deliberado (reabrir, esperar o cálculo, confirmar), não um reflexo.
     */
    reencontrar: () => screen.findByRole("button", { name: /mudar para clínica/i }, ESPERA_DA_VOLTA),
    async clicarDeNovo() {
      fireEvent.click(screen.getByRole("button", { name: /mudar para clínica/i }));
      const confirmar = await screen.findByRole(
        "button",
        { name: /mudar agora|agendar a troca/i },
        ESPERA_DA_VOLTA,
      );
      await waitFor(() => expect(confirmar).not.toBeDisabled());
      fireEvent.click(confirmar);
      return confirmar;
    },
  },

  /* ────────────────────────────── team-client.tsx ────────────────────────── */
  {
    nome: "reenviar o convite pendente — resendInvitation",
    arquivo: "components/ajustes/team-client.tsx",
    acao: "resendInvitation",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — a lista continua na tela',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Este convite não está mais pendente." },
    montar: montarEquipe,
    clicar: () => pelaAcao(/^reenviar$/i),
    reencontrar: () => screen.findByRole("button", { name: /^reenviar$/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "cancelar o convite pendente — cancelInvitation",
    arquivo: "components/ajustes/team-client.tsx",
    acao: "cancelInvitation",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — a lista continua na tela',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Convite não encontrado." },
    montar: montarEquipe,
    clicar: () => pelaAcao(/^cancelar$/i),
    reencontrar: () => screen.findByRole("button", { name: /^cancelar$/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "enviar o convite pelo formulário — inviteMember (submit)",
    arquivo: "components/ajustes/team-client.tsx",
    acao: "inviteMember",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: "o diálogo INTEIRO sai; ficam os botões da tela de trás",
    travasNoSucesso: (botoes) => saemOsDoDialogo(botoes),
    recusa: { error: "Essa pessoa já faz parte da clínica." },
    montar: montarConvidar,
    clicar: () => pelaAcao(/enviar convite/i),
    reencontrar: () => screen.findByRole("button", { name: /enviar convite/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "confirmar o convite que aumenta a mensalidade — inviteMember (custo)",
    arquivo: "components/ajustes/team-client.tsx",
    acao: "inviteMember",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: "o diálogo INTEIRO sai; ficam os botões da tela de trás",
    travasNoSucesso: (botoes) => saemOsDoDialogo(botoes),
    recusa: { error: "Essa pessoa já faz parte da clínica." },
    /* A primeira ida ao servidor é o que ABRE a etapa de custo. */
    primeiraResposta: {
      ok: false,
      error: "Este convite aumenta a sua mensalidade. Confirme para continuar.",
      costConsent: CUSTO_DO_ASSENTO,
    },
    montar: montarConfirmarCusto,
    clicar: () => pelaAcao(/confirmar e convidar/i),
    reencontrar: () =>
      screen.findByRole("button", { name: /confirmar e convidar/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "trocar o papel do membro — updateMemberRole",
    arquivo: "components/ajustes/team-client.tsx",
    acao: "updateMemberRole",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: "o diálogo INTEIRO sai; ficam os botões da tela de trás",
    travasNoSucesso: (botoes) => saemOsDoDialogo(botoes),
    recusa: { error: "Membro não encontrado." },
    montar: montarTrocarPapel,
    clicar: () => pelaAcao(/salvar papel/i),
    reencontrar: () => screen.findByRole("button", { name: /salvar papel/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "remover o membro da clínica — removeMember",
    arquivo: "components/ajustes/team-client.tsx",
    acao: "removeMember",
    classe: "leitura",
    trava: true,
    travaPorSumico: true,
    decisaoNoSucesso: "o alerta INTEIRO sai; ficam os botões da tela de trás",
    travasNoSucesso: (botoes) => saemOsDoDialogo(botoes),
    recusa: { error: "Membro não encontrado." },
    montar: montarRemoverMembro,
    clicar: () => pelaAcao(/^remover$/i),
    /* O alerta se fecha no próprio clique, então o ponto de partida do segundo
       gesto é o menu do membro — e repetir é o gesto INTEIRO de reabrir. */
    reencontrar: () => screen.findByLabelText("Ações para Dr. Ivo Sales", undefined, ESPERA_DA_VOLTA),
    async clicarDeNovo() {
      abrirMenu(screen.getByLabelText("Ações para Dr. Ivo Sales"));
      fireEvent.click(await screen.findByRole("menuitem", { name: /remover da clínica/i }));
      const remover = await screen.findByRole("button", { name: /^remover$/i }, ESPERA_DA_VOLTA);
      fireEvent.click(remover);
      return remover;
    },
  },

  /* ───────────────────────────── profile-client.tsx ──────────────────────── */
  {
    nome: "salvar o nome — updateMyName",
    arquivo: "components/ajustes/profile-client.tsx",
    acao: "updateMyName",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — o formulário fica na tela',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Dados inválidos." },
    montar: montarPerfil,
    clicar: () => pelaAcao(/salvar nome/i),
    reencontrar: () => screen.findByRole("button", { name: /salvar nome/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "salvar o registro no conselho — updateMyCrm",
    arquivo: "components/ajustes/profile-client.tsx",
    acao: "updateMyCrm",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — o formulário fica na tela',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Somente profissionais de saúde têm registro no conselho." },
    montar: montarPerfil,
    clicar: () => pelaAcao(/salvar registro/i),
    reencontrar: () => screen.findByRole("button", { name: /salvar registro/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "pedir a troca do e-mail — requestEmailChange",
    arquivo: "components/ajustes/profile-client.tsx",
    acao: "requestEmailChange",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — o cartão ganha o aviso do link',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Este já é o seu e-mail atual." },
    montar: montarTrocarEmail,
    clicar: () => pelaAcao(/pedir troca de e-mail/i),
    reencontrar: () =>
      screen.findByRole("button", { name: /pedir troca de e-mail/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "trocar a senha — changeMyPassword",
    arquivo: "components/ajustes/profile-client.tsx",
    acao: "changeMyPassword",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — o formulário fica na tela',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "A senha atual está incorreta." },
    montar: montarTrocarSenha,
    clicar: () => pelaAcao(/^trocar senha$/i),
    reencontrar: () => screen.findByRole("button", { name: /^trocar senha$/i }, ESPERA_DA_VOLTA),
  },

  /* ────────────────────────────── pricing-card.tsx ───────────────────────── */
  {
    nome: "salvar os preços por tipo de consulta — setClinicPricing",
    arquivo: "components/ajustes/pricing-card.tsx",
    acao: "setClinicPricing",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: "o diálogo INTEIRO sai; fica o cartão de trás",
    travasNoSucesso: (botoes) => saemOsDoDialogo(botoes),
    recusa: { error: "Somente a gestão configura preços." },
    montar: montarPrecos,
    clicar: () => pelaAcao(/salvar preços/i),
    reencontrar: () => screen.findByRole("button", { name: /salvar preços/i }, ESPERA_DA_VOLTA),
  },

  /* ───────────────────────────── note-templates.tsx ──────────────────────── */
  {
    nome: "tornar o modelo o padrão da clínica — setDefaultNoteTemplate",
    arquivo: "components/ajustes/note-templates.tsx",
    acao: "setDefaultNoteTemplate",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — a lista continua na tela',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Modelo não encontrado." },
    montar: montarModelosDeNota,
    clicar: () => pelaAcao(/tornar padrão/i),
    reencontrar: () => screen.findByRole("button", { name: /tornar padrão/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "salvar o modelo de nota — saveNoteTemplate",
    arquivo: "components/ajustes/note-templates.tsx",
    acao: "saveNoteTemplate",
    classe: "escrita",
    trava: true,
    decisaoNoSucesso: "o editor INTEIRO sai; ficam os botões da lista de trás",
    travasNoSucesso: (botoes) => saemOsDoDialogo(botoes),
    recusa: { error: "Modelo não encontrado." },
    montar: montarEditarModeloDeNota,
    clicar: () => pelaAcao(/salvar modelo/i),
    reencontrar: () => screen.findByRole("button", { name: /salvar modelo/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "excluir o modelo de nota — deleteNoteTemplate",
    arquivo: "components/ajustes/note-templates.tsx",
    acao: "deleteNoteTemplate",
    classe: "leitura",
    trava: true,
    travaPorSumico: true,
    decisaoNoSucesso: "o alerta INTEIRO sai; ficam os botões da lista de trás",
    travasNoSucesso: (botoes) => saemOsDoDialogo(botoes),
    recusa: { error: "A clínica precisa de ao menos um modelo de nota." },
    montar: montarExcluirModeloDeNota,
    clicar: () => pelaAcao(/^excluir$/i),
    /* O alerta se fecha no próprio clique: o ponto de partida do segundo gesto
       é o ícone de excluir na lista. */
    reencontrar: () => screen.findByLabelText("Excluir Retorno", undefined, ESPERA_DA_VOLTA),
    async clicarDeNovo() {
      fireEvent.click(screen.getByLabelText("Excluir Retorno"));
      const excluir = await screen.findByRole("button", { name: /^excluir$/i }, ESPERA_DA_VOLTA);
      fireEvent.click(excluir);
      return excluir;
    },
  },

  /* ──────────────────────────── anamnese-templates.tsx ───────────────────── */
  {
    nome: "salvar o modelo de anamnese — saveAnamneseTemplate",
    arquivo: "components/ajustes/anamnese-templates.tsx",
    acao: "saveAnamneseTemplate",
    classe: "escrita",
    trava: true,
    decisaoNoSucesso: "o editor INTEIRO sai; ficam os botões da lista de trás",
    travasNoSucesso: (botoes) =>
      saemOsDoDialogo(botoes),
    recusa: { error: "O modelo padrão não pode ser alterado. Duplique-o e edite a cópia." },
    montar: montarEditarModeloDeAnamnese,
    clicar: () => pelaAcao(/salvar modelo/i),
    reencontrar: () => screen.findByRole("button", { name: /salvar modelo/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "remover o modelo de anamnese — deleteAnamneseTemplate",
    arquivo: "components/ajustes/anamnese-templates.tsx",
    acao: "deleteAnamneseTemplate",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — a lista continua na tela',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Modelo não encontrado." },
    montar: montarRemoverModeloDeAnamnese,
    async clicar() {
      const botao = screen.getByLabelText("Remover Primeira consulta");
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: () =>
      screen.findByLabelText("Remover Primeira consulta", undefined, ESPERA_DA_VOLTA),
  },

  /* ─────────────────────── accept-invitation-actions.tsx ─────────────────── */
  {
    nome: "entrar na clínica pelo convite — acceptInvitation",
    arquivo: "components/auth/accept-invitation-actions.tsx",
    acao: "acceptInvitation",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — a navegação é do roteador',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Convite não encontrado." },
    montar: montarAceitarConvite,
    clicar: () => pelaAcao(/entrar na clínica/i),
    reencontrar: () => screen.findByRole("button", { name: /entrar na clínica/i }, ESPERA_DA_VOLTA),
  },

  /* ───────────────────────────────── terms-gate.tsx ──────────────────────── */
  {
    nome: "aceitar os termos atualizados — recordTermsAcceptance",
    arquivo: "components/legal/terms-gate.tsx",
    acao: "recordTermsAcceptance",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — quem tira o gate é o servidor',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Sessão expirada. Entre novamente." },
    montar: montarTermos,
    clicar: () => pelaAcao(/li e aceito/i),
    reencontrar: () => screen.findByRole("button", { name: /li e aceito/i }, ESPERA_DA_VOLTA),
  },
];

/* ═════════════════════════ O MOTOR DA GRADE ═════════════════════════ */

/** Tudo que quem clicou pôde LER — toasts e os `Alert` que ficam na tela. */
function mensagens(r: Registro): string {
  const alertas = [...document.querySelectorAll('[role="alert"], [role="status"]')].map(
    (n) => n.textContent ?? "",
  );
  return [...r.toasts.map((t) => t.texto), ...alertas].join(" | ");
}

/**
 * Roda uma célula da grade: monta, fotografa, dá o gesto e devolve tudo junto.
 *
 * ⚠️ A fotografia é tirada ENTRE montar e clicar — é a única janela em que os
 * rótulos ainda são os de repouso.
 */
async function exercitar(s: Superficie, desfecho: Desfecho) {
  const r = await bancada(s.acao, desfecho, s.primeiraResposta);
  await s.montar();

  /*
   * ☠️ ÂNCORA UNIVERSAL DO MONTADOR, e ela é mais forte que a da fatia 5: conta
   * as chamadas que já existiam ANTES do gesto e exige que o gesto produza uma
   * NOVA. Sem isso, a célula do consentimento de custo — cujo montador já chama
   * `inviteMember` uma vez — passaria só pela chamada da montagem, medindo o
   * gesto errado em verde.
   */
  const antesDoGesto = r.chamadas.filter((c) => c === s.acao).length;

  const botoes = fotografarBotoes();
  /* ÂNCORA: tela sem botão nenhum deixaria toda asserção de mapa passar por
     igualdade entre dois objetos vazios. */
  expect(botoes.length, "a fotografia não pode sair vazia").toBeGreaterThan(0);

  const clicado = await s.clicar();
  const alvo = clicado ? botoes.find((b) => b.no === clicado) : null;
  if (clicado) {
    /* ÂNCORA: seletor que achasse um botão fora da fotografia mediria um mapa
       que não contém o alvo — e o `toEqual` passaria falando de outros botões. */
    expect(alvo, "o botão clicado tem de estar na fotografia").toBeDefined();
  }

  if (s.gestoEhMontagem) {
    await waitFor(() =>
      expect(r.chamadas, "a montagem não alcançou a action").toContain(s.acao),
    );
  } else {
    await waitFor(() =>
      expect(
        r.chamadas.filter((c) => c === s.acao).length,
        "o gesto não alcançou a action — o montador deixou o botão inerte?",
      ).toBeGreaterThan(antesDoGesto),
    );
  }

  return { r, botoes, alvo: alvo ?? botoes[0]! };
}

/** As palavras "de conteúdo" de um texto, para a régua de excedente. */
function palavras(texto: string): Set<string> {
  return new Set(
    texto
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length > 3),
  );
}

const JARGAO = [
  "TypeError",
  "Failed to fetch",
  "server action",
  "undefined",
  "[object Object]",
  "Error:",
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/* ═══════════════ A ÂNCORA DO INSTRUMENTO, ANTES DE TUDO ═══════════════ */

describe("o instrumento desta grade", () => {
  /**
   * ☠️ SEM ESTE CASO, METADE DOS MAPAS DE TRAVA PASSA POR VÁCUO.
   *
   * Para as superfícies que não travam por `aria-busy` o mapa esperado é "sem
   * trava" em todo botão — igualdade que um instrumento **cego** também
   * satisfaz. O que impede o vácuo é existir superfície que trava e o
   * instrumento a ver ligada.
   */
  it("🔴 ÂNCORA: alguma superfície TRAVA, senão `lerTravas` nunca é exercido com valor", () => {
    expect(
      SUPERFICIES.filter((s) => s.trava).map((s) => s.nome),
      "nenhuma superfície trava: o instrumento nunca vê `aria-busy` e todo mapa vira vácuo",
    ).not.toHaveLength(0);
  });

  it("🔴 ÂNCORA: o instrumento VÊ a trava ligada num botão real", async () => {
    /* O de aceitar os termos usa `loading` do `Button` do DS, que é quem
       escreve `aria-busy` — os que travam por `disabled` de verdade nunca o
       escrevem, e por isso não serviriam de âncora do instrumento. */
    const s = SUPERFICIES.find((x) => x.acao === "recordTermsAcceptance")!;
    const { r, botoes, alvo } = await exercitar(s, { tipo: "em-voo" });

    await waitFor(() =>
      expect(
        lerTravas(botoes)[alvo.chave],
        "o instrumento não leu a trava do botão que a tem",
      ).toBe("true"),
    );
    expect(
      [...document.querySelectorAll('button[aria-busy="true"]')].length,
      "nenhum botão do documento anuncia trava — o instrumento não viu nada",
    ).toBeGreaterThan(0);

    await act(async () => {
      r.liberar?.();
    });
  });

  /**
   * ⚠️ A grade cobre os 23 call-sites medidos por NOME DE ACTION, em 24 células
   * (o `inviteMember` tem dois botões). A contagem é afirmada para que **apagar
   * uma célula** seja um ato visível em vez de uma linha a menos.
   */
  it("ÂNCORA: os dez arquivos entram com os 24 gestos medidos", () => {
    const porArquivo = SUPERFICIES.reduce<Record<string, number>>((acc, s) => {
      acc[s.arquivo] = (acc[s.arquivo] ?? 0) + 1;
      return acc;
    }, {});
    expect(porArquivo).toEqual({
      "components/ajustes/anamnese-templates.tsx": 2,
      "components/ajustes/cancel-dialog.tsx": 1,
      "components/ajustes/note-templates.tsx": 3,
      "components/ajustes/plan-change-dialog.tsx": 2,
      "components/ajustes/pricing-card.tsx": 1,
      "components/ajustes/profile-client.tsx": 4,
      "components/ajustes/subscription-manager.tsx": 3,
      "components/ajustes/team-client.tsx": 6,
      "components/auth/accept-invitation-actions.tsx": 1,
      "components/legal/terms-gate.tsx": 1,
    });
    /* 23 call-sites por nome de action, 23 actions, 24 gestos: a única action
       com dois botões é o `inviteMember`. */
    expect(SUPERFICIES.length, "24 gestos").toBe(24);
    expect(new Set(SUPERFICIES.map((s) => s.acao)).size, "23 actions distintas").toBe(23);
  });

  /**
   * 🔴 ÂNCORA DA CLASSE: sem superfície de ESCRITA, o caso `só recarrega quando
   * há o que CONFERIR` vira uma afirmação de `refreshes === 0` em todas as
   * células — que um helper quebrado, que nunca chama gesto nenhum, também
   * satisfaz.
   */
  it("🔴 ÂNCORA: alguma superfície é de ESCRITA e alguma é de LEITURA", () => {
    expect(SUPERFICIES.filter((s) => s.classe === "escrita")).not.toHaveLength(0);
    expect(SUPERFICIES.filter((s) => s.classe === "leitura")).not.toHaveLength(0);
  });

  /**
   * 🔴 ÂNCORA DA COBERTURA POR HOSPEDEIRO — e ela existe porque três células
   * desta grade **não montam o próprio arquivo diretamente**.
   *
   * ☠️ `cancel-dialog.tsx` e `plan-change-dialog.tsx` são renderizados por
   * `subscription-manager.tsx`, que é o ÚNICO lugar do produto que os monta. A
   * grade os alcança pelo hospedeiro de propósito: montá-los soltos exigiria
   * inventar os `open`/`target`/`onOpenChange` que em produção vêm do estado do
   * pai — e a decisão mais cara desta fatia (o `executarGesto` do
   * `confirmPlanChange` FECHAR o diálogo) só é observável com essa fiação real.
   *
   * ⛔ O preço da escolha é este risco: se alguém trocar o que o
   * `SubscriptionManager` renderiza, as duas células continuariam verdes
   * medindo OUTRO componente, e o censo
   * (`superficie-de-action-tem-dono.test.ts`) continuaria chamando os dois
   * arquivos de COBERTOS. Este caso fecha o buraco nas duas metades: os módulos
   * existem e exportam o que se espera, **e** o hospedeiro põe na tela o texto
   * que só cada um deles escreve.
   */
  it("🔴 ÂNCORA: o hospedeiro monta MESMO os dois diálogos que a grade diz cobrir", async () => {
    await bancada("cancelSubscription", { tipo: "sucesso" });

    const cancelamento = await import("@/components/ajustes/cancel-dialog");
    const trocaDePlano = await import("@/components/ajustes/plan-change-dialog");
    expect(typeof cancelamento.CancelDialog).toBe("function");
    expect(typeof trocaDePlano.PlanChangeDialog).toBe("function");

    /* O texto da retenção de 20 anos só existe no `cancel-dialog.tsx`. */
    await montarCancelarAssinatura();
    expect(
      screen.getByText(/a resolução cfm 1\.821\/2007/i),
      "o hospedeiro não montou o diálogo de cancelamento",
    ).toBeInTheDocument();
    cleanup();

    /* E o título do destino só existe no `plan-change-dialog.tsx`. */
    await bancada("planChangePreview", { tipo: "sucesso" });
    await montarTrocarPlano();
    expect(
      screen.getByText(/mudar para o plano/i),
      "o hospedeiro não montou o diálogo de troca de plano",
    ).toBeInTheDocument();
  });
});

/* ═══════════════════════════════ A GRADE ═══════════════════════════════ */

describe("todo clique da conta, do plano e da equipe responde a quem clicou", () => {
  for (const s of SUPERFICIES) {
    /* ══════════ A DECISÃO DE TRAVA, PELA CONSEQUÊNCIA ══════════ */

    /**
     * 🔴 O CASO QUE TORNA A DECISÃO DE TRAVA INVERTÍVEL.
     *
     * ☠️ Ele não lê atributo: lê **quantas vezes a action foi alcançada**. Um
     * `aria-busy` bonito com o handler vivo passaria numa asserção de atributo e
     * reprova aqui — e é exatamente o defeito que os SETE `type="submit"` desta
     * fatia tinham. Vale nos DOIS sentidos: quem declara `trava: false` tem de
     * deixar o segundo gesto passar.
     */
    if (!s.gestoEhMontagem) {
      it(`🔴 ${s.nome} — a decisão de trava, medida pelo SEGUNDO gesto (trava: ${s.trava})`, async () => {
        const { r, alvo } = await exercitar(s, { tipo: "em-voo" });

        /*
         * ⚠️ **O `clicarDeNovo` NÃO entra aqui, e a razão é medida.** Ele é o
         * gesto de RETOMAR depois da rejeição, quando a tela já se fechou — e
         * com a chamada em voo ela ainda está aberta. Pior: um diálogo modal do
         * Radix marca o resto da página com `aria-hidden`, então o caminho de
         * retomada (que passa pelo botão de trás) simplesmente não existe neste
         * instante. O segundo clique é no nó da fotografia.
         */
        const antes = r.chamadas.filter((c) => c === s.acao).length;
        if (s.travaPorSumico) {
          /* A trava declarada É o sumiço: o alerta se fechou no próprio clique.
             Afirmar isso nos dois sentidos — o botão saiu, E clicar no nó órfão
             não alcança a action — é o que impede a linha `travaPorSumico` de
             virar uma dispensa silenciosa do caso. */
          expect(
            document.body.contains(alvo.no),
            "o alerta continuou aberto: `travaPorSumico` ficou falso e tem de sair",
          ).toBe(false);
          fireEvent.click(alvo.no);
        } else {
          /* ☠️ O SEGUNDO CLIQUE VAI NO NÓ DA FOTOGRAFIA, NUNCA POR `getByRole`:
             com a trava ligada o `Button` do DS troca o conteúdo por
             *"Carregando…"* e o rótulo de antes não acha mais nada. */
          expect(
            document.body.contains(alvo.no),
            "o alvo saiu do documento com a chamada em voo — o clique abaixo mediria um cadáver",
          ).toBe(true);
          fireEvent.click(alvo.no);
        }
        await new Promise((resolver) => setTimeout(resolver, 50));

        const depois = r.chamadas.filter((c) => c === s.acao).length;
        expect(
          depois - antes,
          s.trava
            ? "o segundo gesto alcançou a action com a chamada em voo — a trava é pintura"
            : "o segundo gesto NÃO alcançou a action — travou um botão que a decisão diz não travar",
        ).toBe(s.trava ? 0 : 1);

        await act(async () => {
          r.liberar?.();
        });
      });
    }

    /* ═══════════════════════ O CAMINHO FELIZ ═══════════════════════ */

    it(`🔴 ${s.nome} — no sucesso, ${s.decisaoNoSucesso}`, async () => {
      const { botoes, alvo } = await exercitar(s, { tipo: "sucesso" });
      await waitFor(() => expect(lerTravas(botoes)).toEqual(s.travasNoSucesso(botoes, alvo)), {
        timeout: 4000,
      });
    });

    /* ═══════════════════════ A RECUSA DA ACTION ═══════════════════════ */

    it(`${s.nome} — a recusa chega a quem clicou com o texto DELA`, async () => {
      const { r } = await exercitar(s, { tipo: "recusa", ...s.recusa });
      /* A frase é da action: ela tem contexto que a superfície não tem, e
         trocá-la por uma genérica é a perda de informação que a família combate. */
      await waitFor(() => expect(mensagens(r)).toContain(s.recusa.error));
    });

    /* ═════════════════ 🔴 A REJEIÇÃO — O ACHADO DA B446 ═════════════════ */

    it(`🔴 ${s.nome} — a action REJEITANDO ainda deixa resposta na tela`, async () => {
      const { r } = await exercitar(s, { tipo: "rejeita" });

      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

      const texto = mensagens(r);
      expect(texto.trim().length).toBeGreaterThan(0);
      for (const jargao of JARGAO) expect(texto).not.toContain(jargao);
    });

    it(`🔴 ${s.nome} — na rejeição a tela só recarrega quando há o que CONFERIR`, async () => {
      const { r } = await exercitar(s, { tipo: "rejeita" });
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

      /*
       * ☠️ A propriedade não é "recarregar é bom". É: **o gesto existe quando, e
       * só quando, a frase manda conferir** — e é a classe da frase que decide.
       * `FraseComGesto` EXIGE gesto por tipo; `FraseSemGesto` não o aceita.
       * Sem este caso, trocar a classe de uma frase não moveria nada.
       */
      if (s.classe === "escrita") {
        await waitFor(() => expect(r.refreshes).toBeGreaterThan(0));
      } else {
        /* Espera ativa curta: um refresh atrasado ainda contaria como violação. */
        await new Promise((r2) => setTimeout(r2, 50));
        expect(r.refreshes).toBe(0);
      }
    });

    if (!s.gestoEhMontagem) {
      it(`🔴 ${s.nome} — a rejeição DESTRAVA: dá para tentar de novo`, async () => {
        const { r } = await exercitar(s, { tipo: "rejeita" });
        await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

        /* A prova de que destravou é o SEGUNDO gesto produzir chamada nova —
           atributo ARIA limpo com o `onClick` neutralizado seria trava por outro
           nome. */
        const devolta = await s.reencontrar();
        expect(document.body.contains(devolta), "o ponto de partida sumiu da tela").toBe(true);
        expect(devolta.getAttribute("aria-busy")).not.toBe("true");

        const antes = r.chamadas.filter((c) => c === s.acao).length;
        if (s.clicarDeNovo) await s.clicarDeNovo();
        else fireEvent.click(devolta);
        await waitFor(() =>
          expect(r.chamadas.filter((c) => c === s.acao).length).toBeGreaterThan(antes),
        );
      });
    } else {
      /**
       * 🔴 O QUE SUBSTITUI O "DESTRAVA" ONDE NÃO HÁ BOTÃO.
       *
       * ☠️ O `planChangePreview` roda num `useEffect` de montagem com a promessa
       * descartada. A rejeição ali não prende botão nenhum: **derruba a RAIZ** —
       * rejeição não tratada em componente de cliente apaga a árvore inteira, e
       * a página de cobrança ficaria em branco. Mesmo mecanismo do
       * `getImportedRecordUrl` da fatia 5 e do `generateQr` da 4c.
       *
       * 🔴 E a segunda metade é o que o conserto ACRESCENTOU: o diálogo parava
       * de dizer *"Calculando o impacto..."* para sempre e passa a oferecer um
       * *"Tentar de novo"* — sem ele, a frase de leitura mandaria repetir um
       * gesto que não existia na tela, que é conselho vazio.
       */
      it(`🔴 ${s.nome} — a rejeição na montagem NÃO derruba a tela, e oferece o retry`, async () => {
        const { r } = await exercitar(s, { tipo: "rejeita" });
        await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

        const sobrevivente = await screen.findByRole("button", { name: /tentar de novo/i });
        expect(
          document.body.contains(sobrevivente),
          "o diálogo do plano caiu junto com a chamada",
        ).toBe(true);
        /* ÂNCORA: um `<body>` esvaziado também "não contém" o botão sem que o
           `findByRole` acima chegue a rodar — este piso separa os dois. */
        expect(
          (document.body.textContent ?? "").length,
          "o corpo do documento encolheu: é o sintoma da raiz derrubada",
        ).toBeGreaterThan(80);

        /* E a tela não pode continuar prometendo um cálculo que parou. */
        expect(
          document.body.textContent ?? "",
          "o diálogo continua dizendo que está calculando depois de a chamada não voltar",
        ).not.toContain("Calculando o impacto");

        /* O retry ALCANÇA a action de novo — botão decorativo não conta. */
        const antes = r.chamadas.filter((c) => c === s.acao).length;
        fireEvent.click(sobrevivente);
        await waitFor(() =>
          expect(r.chamadas.filter((c) => c === s.acao).length).toBeGreaterThan(antes),
        );
      });
    }

    it(`🔴 ${s.nome} — a janela sem resposta deixa RASTRO no alarme`, async () => {
      const { r } = await exercitar(s, { tipo: "rejeita" });

      /*
       * ☠️ A OUTRA METADE DO PREJUÍZO, E ELA NÃO APARECE NA TELA. Um toast
       * conserta quem clicou; ninguém conserta o produto se a janela some sem
       * registro. ⚠️ E o que sai é erro SINTETIZADO, só com o rótulo.
       */
      await waitFor(() =>
        expect(r.reportados, "a janela sem resposta sumiu sem deixar rastro").toHaveLength(1),
      );
      for (const jargao of JARGAO) expect(r.reportados[0]).not.toContain(jargao);
    });

    /* ═══════════════════ A RÉGUA DO TEXTO (EXCEDENTE) ═══════════════════ */

    it(`${s.nome} — a frase da rejeição diz algo que NENHUM outro desfecho diz`, async () => {
      /*
       * ⚠️ Régua de EXCEDENTE, não casamento de copy. O que precisa ser verdade:
       * quem clicou consegue DISTINGUIR "não recebemos resposta" de "o servidor
       * respondeu e recusou" — se as duas telas dissessem o mesmo, a instrução de
       * conferir (ou de repetir) se perderia.
       */
      const outros = new Set<string>();
      for (const desfecho of [
        { tipo: "sucesso" } as const,
        { tipo: "recusa", ...s.recusa } as const,
      ]) {
        const { r } = await exercitar(s, desfecho);
        await waitFor(() => expect(r.chamadas).toContain(s.acao));
        for (const p of palavras(mensagens(r))) outros.add(p);
      }

      const { r } = await exercitar(s, { tipo: "rejeita" });
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));
      const daRejeicao = palavras(mensagens(r));

      /* ÂNCORAS: sem texto dos outros desfechos TODA palavra seria excedente e o
         caso aprovaria qualquer coisa; sem texto na rejeição o conjunto vazio
         reprovaria por outro motivo que não o que está sendo medido. */
      expect(outros.size, "os outros desfechos não disseram nada?").toBeGreaterThan(0);
      expect(daRejeicao.size, "a rejeição não disse nada?").toBeGreaterThan(0);
      expect([...daRejeicao].filter((p) => !outros.has(p))).not.toHaveLength(0);
    });
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
 * 🔴 AS PROPRIEDADES QUE SÓ EXISTEM NUMA SUPERFÍCIE CADA
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("o diálogo da troca de plano não pode CONVIDAR a cobrar duas vezes", () => {
  /**
   * ☠️ ESTE É O CALL-SITE MAIS CARO DA FAMÍLIA, E O DEFEITO NÃO ERA SÓ
   * "FALTA RESPOSTA": ERA "A TELA CONVIDA A REPETIR".
   *
   * Na rejeição o diálogo ficava ABERTO, com o destino ainda selecionado e o
   * botão de confirmar voltando do `isPending`. O gesto seguinte natural é
   * clicar de novo — e `confirmPlanChange` NÃO CONVERGE: `planChangeIntent`
   * nasce incondicional e o adapter chama `subscriptions.update` com
   * `create_prorations` **sem chave de idempotência**.
   *
   * 🔴 **A decisão: o gesto FECHA o diálogo.** Ela é mais forte que o
   * `router.refresh()` que as outras frases de escrita usam, e a razão é a
   * régua da própria `ALTERACAO_SEM_CONFIRMACAO`: ela manda *"confira nesta
   * tela"*, e com o diálogo por cima isso seria o conselho vazio que a
   * `CONEXAO_SEM_RESPOSTA` descreve. Atrás dele está a página de cobrança, que
   * mostra o plano corrente e a troca agendada.
   *
   * ⚠️ O preço da decisão está declarado no docblock do call-site: perde-se a
   * seleção de "quem permanece". Foi a troca escolhida — a
   * `CADASTRO_SEM_CONFIRMACAO` decidiu ao contrário porque lá o que se perdia
   * era texto digitado.
   */
  it("🔴 na rejeição o diálogo FECHA — o botão que cobraria de novo sai da tela", async () => {
    const r = await bancada("confirmPlanChange", { tipo: "rejeita" });
    await montarTrocarPlano();

    const confirmar = screen.getByRole("button", { name: /mudar agora|agendar a troca/i });
    /* ÂNCORA: se o botão já não estivesse na tela, a asserção final passaria
       por vácuo — ela afirma justamente que ele SAIU. */
    expect(document.body.contains(confirmar)).toBe(true);

    fireEvent.click(confirmar);
    await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /mudar agora|agendar a troca/i }),
        "o diálogo ficou aberto depois de uma chamada que não respondeu — o próximo clique é a segunda proração",
      ).toBeNull(),
    );
    /* E o gesto recarregou a tela de trás, que é o que torna "confira nesta
       tela" executável em vez de conselho vazio. */
    expect(r.refreshes).toBeGreaterThan(0);
  });
});

describe("o aceite de termos não pode TRANCAR quem não recebeu resposta", () => {
  /**
   * ☠️ O `TermsGate` É BLOQUEANTE DE PROPÓSITO, e era isso que transformava o
   * silêncio da B446 num beco sem saída.
   *
   * `onEscapeKeyDown`, `onPointerDownOutside` e `onInteractOutside` chamam
   * `preventDefault()`, e o botão de fechar é escondido por CSS. A única saída é
   * aceitar. Com a promessa rejeitando, o `setLoading(false)` da linha seguinte
   * nunca rodava; o `Button` do DS neutraliza o `onClick` enquanto `loading`; e
   * a pessoa ficava com o app inteiro atrás de um diálogo que não respondia mais
   * a gesto nenhum.
   *
   * 🔴 A propriedade: **depois da janela sem resposta, o aceite ainda é
   * possível** — que é a única saída que esta tela tem.
   */
  it("🔴 depois da rejeição o botão de aceitar volta a ALCANÇAR a action", async () => {
    const r = await bancada("recordTermsAcceptance", { tipo: "rejeita" });
    await montarTermos();

    fireEvent.click(screen.getByRole("button", { name: /li e aceito/i }));
    await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

    /* O diálogo continua na tela — ele é bloqueante e não deve sumir. */
    expect(screen.getByText(/atualizamos nossos termos/i)).toBeInTheDocument();

    const botao = await screen.findByRole("button", { name: /li e aceito/i }, ESPERA_DA_VOLTA);
    expect(
      botao.getAttribute("aria-busy"),
      "o botão ficou preso em carregando — e este diálogo não tem outra saída",
    ).not.toBe("true");

    const antes = r.chamadas.filter((c) => c === "recordTermsAcceptance").length;
    fireEvent.click(botao);
    await waitFor(() =>
      expect(
        r.chamadas.filter((c) => c === "recordTermsAcceptance").length,
        "o segundo aceite não alcançou a action: a pessoa segue trancada",
      ).toBeGreaterThan(antes),
    );
  });
});

describe("os SETE `type=submit` desta fatia não podem submeter com a chamada em voo", () => {
  /**
   * ☠️ O DEFEITO DE CLASSE QUE A FATIA 5 ACHOU, MEDIDO AQUI SOBRE O CONJUNTO.
   *
   * `packages/ui/src/button.tsx:97` faz `onClick={carregando ? undefined :
   * props.onClick}` — e `type="submit"` **não passa por `onClick`**. Sete botões
   * desta fatia eram assim. O caso por célula já mede cada um; este mede o
   * CONJUNTO, para que acrescentar um oitavo submit sem guarda seja visível.
   *
   * ⚠️ Ele NÃO varre o fonte atrás de `if (loading) return` — travar a forma do
   * conserto é o que a regra permanente proíbe. Ele afirma a PROPRIEDADE: em
   * toda célula cuja tela tem botão `type="submit"`, o segundo gesto não
   * alcança a action.
   */
  const COM_SUBMIT: NomeDeAcao[] = [
    "setClinicPricing",
    "updateMyName",
    "updateMyCrm",
    "requestEmailChange",
    "changeMyPassword",
    "inviteMember",
    "updateMemberRole",
  ];

  it("🔴 ÂNCORA: as sete telas realmente têm um botão `type=submit`", async () => {
    const vistos: string[] = [];
    for (const acao of COM_SUBMIT) {
      const s = SUPERFICIES.find((x) => x.acao === acao)!;
      await bancada(acao, { tipo: "sucesso" });
      await s.montar();
      const submits = [...document.querySelectorAll('button[type="submit"]')];
      if (submits.length > 0) vistos.push(acao);
      cleanup();
    }
    expect(
      vistos.sort(),
      "alguma tela deixou de ter submit: a varredura acima passaria por vácuo",
    ).toEqual([...COM_SUBMIT].sort());
  });
});
