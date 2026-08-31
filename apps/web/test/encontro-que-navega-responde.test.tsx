// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * A GRADE DA SUBCLASSE **HANDLER CUJO CAMINHO FELIZ NAVEGA**, ramo `router.push`
 * — *"nenhum clique que leva o médico embora o deixa sem resposta quando a
 * chamada não volta"*. **B446**, fatia 4a.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE OS TRÊS ESTÃO NO MESMO ARQUIVO
 *
 * Não é conveniência de agenda: é a lição **B433/B434/B435** (três defeitos que
 * eram *um* mecanismo lido como três acidentes). O docblock do `connect()` em
 * `components/scribe/signature-panel.tsx` **nomeou esta subclasse** em vez de
 * tratar o caso dele como único, e listou os cinco membros. Este arquivo fecha
 * os três de `router.push`; o quinto (`app/(onboarding)/onboarding/page.tsx`,
 * `window.location.href`) é da fatia 9.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 A PERGUNTA DA SUBCLASSE — E ELA **NÃO** TEM RESPOSTA UNIFORME
 *
 * *O componente sobrevive à navegação?* O `connect()` respondeu **não** (
 * `window.location.href` entrega a página ao navegador) e por isso a trava dele
 * **permanece** no sucesso. ⛔ Uniformizar os cinco por simetria quebraria um
 * dos dois lados — e, medido, quebra mesmo: aqui a resposta é **diferente entre
 * os três**, e o campo `travaNoSucesso` é o que torna essa escolha OBSERVÁVEL.
 * Sem ele, inverter a decisão de um membro não moveria um caso sequer.
 *
 * **AS DUAS MEDIÇÕES QUE DECIDIRAM** (28/08/2026, `next@16.2.12` — lidas do
 * pacote INSTALADO, não escritas de memória; fixture escrita a partir da crença
 * concorda com o defeito):
 *
 *  1. **`router.push` NÃO desmonta nada.** `dist/client/components/
 *     app-router-instance.js:343-354` — o corpo inteiro é
 *     `startTransition(() => dispatchNavigateAction(…))`. Ele retorna na hora, e
 *     transição do React mantém a UI antiga **montada e INTERATIVA** enquanto
 *     pende. O botão continua clicável. É o oposto de `window.location.href`.
 *  2. **A navegação sempre acontece.** `dist/client/components/router-reducer/
 *     fetch-server-response.js:193-200` — se o RSC não vem, o Next cai em
 *     navegação de navegador para a mesma URL (*"Falling back to browser
 *     navigation"*). Então manter a trava **não** pode prender o médico para
 *     sempre numa tela que não vai a lugar nenhum, e o argumento do "botão
 *     morto" cai.
 *
 * ⚠️ **O que NÃO foi medido, e é declarado**: quanto tempo a transição leva para
 * comprometer. Não é do nosso lado e não foi aferido. É exatamente por isso que a
 * decisão não se apoia nele: ela se apoia na **assimetria do custo** de errar.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 A DECISÃO, POR MEMBRO — com o dado que a sustenta
 *
 * • **`consent-gate` e `new-encounter` → a trava PERMANECE no sucesso.**
 *   As duas actions criam **incondicionalmente**: `startConsultationWithConsent`
 *   cria sessão + linha de `Consent` (evidência de LGPD) + 2 `AuditLog`;
 *   `createManualEncounter` cria sessão + `ProntuarioDraft` já com o texto
 *   clínico. Com a medição 1, destravar devolve um botão clicável durante a
 *   transição, e o segundo clique cria o **segundo encontro**. Com a medição 2,
 *   travar não estraga nada. Custos assimétricos: perder a primeira aposta é
 *   artefato clínico duplicado (sem exclusão — invariante 4); perder a segunda é
 *   um botão que diz "Carregando…" numa página que está saindo.
 *   ☠️ **É a mesma conclusão do `connect()`, por caminho independente** — lá o
 *   artefato duplicado era uma segunda autorização no PSC (rate limit por CPF).
 *
 * • **`cancel-encounter-dialog` → a trava CAI no sucesso.** ⚠️ **Aqui a resposta
 *   é a OPOSTA à do `connect()`, e o dado é o desenho da própria tela**: o
 *   caminho feliz chama `onOpenChange(false)` ANTES de navegar, então o
 *   `DialogContent` do Radix **desmonta e o botão sai do documento** (medido: o
 *   caso do sucesso lê `SAIU DO DOCUMENTO`, não um atributo). Não há botão para
 *   ficar preso — mas o **componente sobrevive com o estado dele**, e é isso que
 *   decide: com a trava ligada, quem reabrir o diálogo durante a transição
 *   encontra um botão morto em "Carregando…". O caso `reabrindo o diálogo` mede
 *   exatamente isso. E repetir o cancelamento **converge** (`cancellationOutcome`
 *   recusa `alreadyCanceled`), então o segundo clique não custa artefato nenhum
 *   — a assimetria que segurava os outros dois não existe aqui.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O DOMÍNIO É UMA GRADE, E O MODO DE FALHAR É A CRUZ
 *
 * Regra irmã (B442, achado Q35: *o espaço de entrada era uma CRUZ e não uma
 * GRADE*). Aqui é **{toda superfície} × {todo desfecho}**:
 *
 *   superfícies: cancelar encontro/`cancelEncounter` ·
 *                consentir e começar/`startConsultationWithConsent` ·
 *                registrar manual/`createManualEncounter`
 *   desfechos  : EM VOO (a âncora) · sucesso · resolve `{ ok:false }` ·
 *                **REJEITA**
 *
 * 🔴 **`aria-busy` é aferido POR BOTÃO, e o mapa é COMPLETO** — todo `<button>`
 * do documento comparado de uma vez com `toEqual`. Travar o botão errado é o
 * mesmo defeito com outro endereço.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ FUROS DECLARADOS (o `AGENTS.md` exige de toda trava por varredura)
 *
 *  1. **NÃO há META de família aqui, e é deliberado.** Um META chaveado em
 *     `@/lib/actions/scribe` cobraria as outras SETE superfícies da fatia 4
 *     (`review-client`, `session-client`, `recorder`, …) que esta fatia **não
 *     migra de propósito** — e inventário parcial que se anuncia completo é pior
 *     que inventário nenhum (a mesma razão do furo nº 2 da grade da assinatura).
 *     Quem responde *"quem mais existe?"* é o **quarto META**,
 *     `superficie-de-action-tem-dono.test.ts`: superfície nova de scribe cai em
 *     `semDono` e fica vermelha no mesmo commit.
 *  2. **jsdom não decide o que é do navegador** (regra permanente). O que se
 *     afirma aqui é o que ele representa com honestidade: que um toast FOI
 *     emitido, que um atributo ARIA está num nó **que ainda está no documento** e
 *     que `router.push` foi (ou não foi) chamado. Foco, visibilidade e o tempo da
 *     transição ficam de fora.
 *  3. **`router.push` é DUBLÊ.** Ele registra em vez de navegar, então o que os
 *     casos de sucesso medem é **o que o nosso código faz até a chamada**, não o
 *     que o Next faz depois. O depois está nas duas medições do pacote instalado,
 *     acima — e é lá, não aqui, que ele foi verificado.
 *
 * ⚠️ **Não casa COPY.** A régua do texto é de EXCEDENTE: a frase da rejeição tem
 * de dizer algo que **nenhum outro desfecho diz**. Casar a frase quebraria no dia
 * em que a copy melhorar (B421/D158) e passaria a guardar a redação em vez da
 * propriedade.
 *
 * ⚠️ **Sem tag `@spec:`**: a SPEC não tem acceptance criterion para esta janela, e
 * tag apontando para criterion de outro assunto é cobertura falsa (**B424**).
 */

/* ═══════════════════════════ A BANCADA ═══════════════════════════ */

/** O que a action faz nesta rodada. */
type Desfecho =
  | { tipo: "em-voo" }
  | { tipo: "sucesso" }
  | { tipo: "recusa"; error: string }
  | { tipo: "rejeita" };

/** As três actions que um clique desta subclasse alcança. */
type NomeDeAcao = "cancelEncounter" | "startConsultationWithConsent" | "createManualEncounter";

/** O id que as duas actions de criação devolvem — o destino do caminho feliz. */
const SESSAO_CRIADA = "enc_novo";

interface Registro {
  /** O que o médico leu, por canal. */
  toasts: { canal: string; texto: string }[];
  /** Para onde o médico foi mandado (`router.push`/`replace`). */
  navegacoes: string[];
  /** Quantas vezes a tela foi recarregada. */
  refreshes: number;
  /** Quais actions o clique alcançou — a âncora de que ele fez algo. */
  chamadas: NomeDeAcao[];
  /** Solta a chamada que ficou EM VOO. */
  liberar?: () => void;
}

/**
 * Instala os dublês e devolve o registro do que o médico percebeu.
 *
 * `vi.resetModules()` antes de cada montagem: sem ele o segundo caso importa o
 * componente já ligado aos dublês do primeiro e mede o NADA.
 */
async function bancada(alvo: NomeDeAcao, desfecho: Desfecho): Promise<Registro> {
  cleanup();
  vi.resetModules();

  const registro: Registro = { toasts: [], navegacoes: [], refreshes: 0, chamadas: [] };

  const sucessoDe = (nome: NomeDeAcao) =>
    nome === "cancelEncounter" ? { ok: true } : { ok: true, data: { sessionId: SESSAO_CRIADA } };

  const dubla = (nome: NomeDeAcao) => async (): Promise<unknown> => {
    registro.chamadas.push(nome);
    if (nome !== alvo) return sucessoDe(nome);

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
        throw new Error("TypeError: Failed to fetch — POST /encontros (server action)");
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
      push: (url: string) => registro.navegacoes.push(url),
      replace: (url: string) => registro.navegacoes.push(url),
      prefetch: () => {},
    }),
    usePathname: () => "/encontros/novo",
    useSearchParams: () => new URLSearchParams(),
  }));

  vi.doMock("@/lib/actions/prontuario", () => ({ cancelEncounter: dubla("cancelEncounter") }));

  vi.doMock("@/lib/actions/scribe", () => ({
    startConsultationWithConsent: dubla("startConsultationWithConsent"),
    createManualEncounter: dubla("createManualEncounter"),
  }));

  return registro;
}

/* ═══════════════ O INSTRUMENTO DA TRAVA, E A ÂNCORA DELE ═══════════════ */

interface Botao {
  /** Índice + rótulo LIDO NA MONTAGEM. Ver o porquê do índice abaixo. */
  chave: string;
  no: HTMLElement;
}

/**
 * Fotografa TODO `<button>` do documento, ANTES do clique.
 *
 * ⚠️ **O rótulo é lido na montagem, e a chave carrega o índice** — o `Button` do
 * DS troca o conteúdo por *"Carregando…"* quando trava, então o nome de depois
 * não identifica o botão de antes, e telas com botões de mesmo rótulo
 * colapsariam num só. (Instrumento herdado da grade da assinatura, fatia 1.)
 *
 * ⚠️ `document.querySelectorAll` e não `getAllByRole`: o diálogo do Radix marca
 * `aria-hidden` no resto da página, e o inventário que interessa é o do
 * DOCUMENTO, não o da consulta por papel.
 */
function fotografarBotoes(): Botao[] {
  return [...document.querySelectorAll("button")].map((no, i) => ({
    chave: `#${i} ${(no.textContent ?? "").replace(/\s+/g, " ").trim() || "(sem rótulo)"}`,
    no: no as HTMLElement,
  }));
}

/**
 * Lê a trava de cada botão fotografado.
 *
 * ☠️ **`document.body.contains` ANTES de ler o atributo.** Nó que o React já
 * derrubou mantém `aria-busy="true"` para sempre, e ler dele produz o veredito
 * *"o botão fica preso"* sobre um botão que não existe mais — é a classe de erro
 * dominante deste repositório (*asserção sobre o objeto errado*). Nesta grade
 * isso não é hipótese: o diálogo de cancelamento FECHA no caminho feliz, e sem
 * esta linha o caso do sucesso dele acusaria trava eterna todas as vezes.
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

/** O mapa que se espera: o alvo em `valorDoAlvo`, todo o resto destravado. */
function travasEsperadas(botoes: Botao[], alvo: Botao, valorDoAlvo: string) {
  const mapa: Record<string, string> = {};
  for (const b of botoes) mapa[b.chave] = b === alvo ? valorDoAlvo : "sem trava";
  return mapa;
}

/* ═══════════════════════ OS MONTADORES DAS TRÊS TELAS ═══════════════════════ */

const PACIENTES = [{ id: "pat_1", name: "Maria Silva" }];

/**
 * Monta o diálogo de cancelamento com o `open` CONTROLADO por um pai de teste —
 * como o `review-client.tsx` faz (`open={cancelOpen} onOpenChange={setCancelOpen}`).
 *
 * ☠️ O pai é essencial e não é cerimônia: é ele que faz `onOpenChange(false)`
 * desmontar o `DialogContent`. Um `onOpenChange={() => {}}` deixaria o botão no
 * documento e mediria uma tela que não existe.
 *
 * O botão "reabrir" existe para o caso que torna a decisão de trava observável
 * depois de o nó sair do documento.
 */
async function montarDialogoDeCancelamento() {
  const { CancelEncounterDialog } = await import("@/components/scribe/cancel-encounter-dialog");

  function Pai() {
    const [aberto, setAberto] = useState(true);
    return (
      <>
        <button type="button" onClick={() => setAberto(true)}>
          reabrir
        </button>
        <CancelEncounterDialog
          sessionId="enc_1"
          hasApprovedEntry={false}
          open={aberto}
          onOpenChange={setAberto}
        />
      </>
    );
  }

  render(<Pai />);
  await escolherMotivo();
}

/**
 * Escolhe um motivo no `Select` do Radix.
 *
 * ☠️ **A receita foi MEDIDA, não deduzida** (28/08/2026, jsdom deste runner), e
 * as duas metades surpreendem:
 *
 *   • **abrir**: `fireEvent.pointerDown(gatilho, { button: 0 })` deixa a lista
 *     com **0 opções** — mesmo com `PointerEvent` existindo neste jsdom. Quem
 *     abre é `fireEvent.keyDown(gatilho, { key: "ArrowDown" })` → **1 opção**.
 *   • **escolher**: `fireEvent.pointerUp(opcao)` deixa o gatilho no placeholder
 *     ("Escolha o motivo"); `keyDown(listbox, { key: "Enter" })` também. Quem
 *     escolhe é `fireEvent.click(opcao)`.
 *
 * ⚠️ É a regra permanente do jsdom: ele não decide o que é do navegador, e o
 * caminho que a pessoa real usa (ponteiro) é justamente o que não funciona aqui.
 * A âncora ao fim é o que impede o montador de falhar em SILÊNCIO — sem motivo
 * escolhido o botão nasce `disabled`, o clique mediria o NADA e as oito células
 * desta superfície passariam por vácuo.
 */
async function escolherMotivo() {
  const gatilho = screen.getByRole("combobox", { name: /motivo/i });
  fireEvent.keyDown(gatilho, { key: "ArrowDown" });
  const opcao = await screen.findByRole("option", { name: /paciente/i });
  fireEvent.click(opcao);
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /cancelar encontro/i }),
      "o motivo não foi escolhido — o botão continua desabilitado e o clique mediria o nada",
    ).toBeEnabled(),
  );
}

/** Monta o gate de consentimento e marca a caixa (sem ela o botão é `disabled`). */
async function montarGateDeConsentimento() {
  const { ConsentGate } = await import("@/components/scribe/consent-gate");
  render(
    <ConsentGate
      patientId="pat_1"
      appointmentId={null}
      patientPicker={<div data-testid="picker" />}
      patientChip={null}
    />,
  );
  fireEvent.click(screen.getByRole("checkbox"));
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /confirmar consentimento/i }),
      "a caixa de consentimento não marcou — o botão segue desabilitado",
    ).toBeEnabled(),
  );
}

/**
 * Monta a criação de encontro no ramo MANUAL (`PROCEDIMENTO`).
 *
 * ⚠️ `initialPatientId` preenchido de propósito: com ele o seletor de paciente
 * nasce `disabled` e o caso não depende de dirigir um segundo `Select` do Radix —
 * o que importa aqui é o clique que cria, não o seletor.
 */
async function montarNovoEncontroManual() {
  const { NewEncounter } = await import("@/components/scribe/new-encounter");
  render(
    <NewEncounter
      patients={PACIENTES}
      initialPatientId="pat_1"
      appointmentId={null}
      aiExhausted={false}
    />,
  );
  fireEvent.click(screen.getByRole("radio", { name: /procedimento/i }));
  fireEvent.change(await screen.findByLabelText(/procedimento realizado/i), {
    target: { value: "Drenagem de abscesso em antebraço direito" },
  });
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: /registrar procedimento/i }),
      "o campo obrigatório não foi preenchido — o botão segue desabilitado",
    ).toBeEnabled(),
  );
}

/* ═══════════════════════════ AS SUPERFÍCIES ═══════════════════════════ */

interface Superficie {
  nome: string;
  /** O que o quarto META cruza com o fonte. Não é decoração. */
  arquivo: string;
  /** A action que ESTE clique exerce. */
  acao: NomeDeAcao;
  /** Para onde o caminho feliz manda o médico. Define a subclasse. */
  destino: RegExp;
  /** Rótulo curto da decisão do membro — entra no nome do caso. */
  decisaoNoSucesso: string;
  /**
   * 🔴 A DECISÃO DE TRAVA NO CAMINHO FELIZ, **botão a botão**. Ver o bloco do
   * topo, "A DECISÃO, POR MEMBRO".
   *
   * ⚠️ É uma função por membro, e não uma constante, porque o desfecho feliz não
   * mexe só no botão clicado nos três: no cancelamento ele **fecha o diálogo**, e
   * aí TODO botão desenhado por ele sai do documento junto. Espremer isso num
   * `alvo × resto` (a forma da grade da assinatura) mediria o botão certo e
   * mentiria sobre os vizinhos.
   *
   * ⛔ O mapa é DECLARADO, nunca lido do DOM: derivar o esperado do que aconteceu
   * é escrever a fixture a partir da crença do código, e aí a asserção passa por
   * construção (regra permanente).
   */
  travasNoSucesso(botoes: Botao[], alvo: Botao): Record<string, string>;
  /**
   * NA REJEIÇÃO, a tela recarrega? A resposta não é "sempre" nem "nunca": é
   * *existe algo que o médico consiga conferir?* — e é o que torna OBSERVÁVEL a
   * escolha da classe da frase (`FraseComGesto` exige gesto; `FraseSemGesto` não
   * o aceita). Sem este campo, trocar a classe não moveria um caso sequer.
   */
  recarregaNaRejeicao: boolean;
  /** O que o médico lê quando a action RECUSA — a frase é dela, não nossa. */
  recusa: { error: string };
  montar(): Promise<void>;
  /** Dá o clique e devolve o botão clicado — o alvo da trava. */
  clicar(): Promise<HTMLElement>;
  /**
   * Só para quem some da tela no sucesso: traz o botão de volta, para que a
   * decisão de trava continue observável depois de o nó sair do documento.
   */
  reabrir?(): Promise<HTMLElement>;
}

const SUPERFICIES: Superficie[] = [
  {
    nome: "cancelar encontro — cancelEncounter",
    arquivo: "components/scribe/cancel-encounter-dialog.tsx",
    acao: "cancelEncounter",
    destino: /^\/encontros$/,
    decisaoNoSucesso: "o diálogo INTEIRO sai do documento",
    /*
     * O caminho feliz chama `onOpenChange(false)` antes de navegar, então o
     * `DialogContent` desmonta e TUDO que ele desenhou some — o botão de
     * cancelar, o "Voltar" e o gatilho do `Select`. O único que fica é o
     * "reabrir", que é do pai de teste e nunca foi clicado.
     */
    travasNoSucesso: (botoes) =>
      Object.fromEntries(
        botoes.map((b) => [b.chave, /reabrir$/.test(b.chave) ? "sem trava" : "SAIU DO DOCUMENTO"]),
      ),
    /* Classe LEITURA: `cancellationOutcome` recusa `alreadyCanceled`, então
       repetir converge. Sem gesto — e a tela está indo embora de qualquer jeito. */
    recarregaNaRejeicao: false,
    recusa: { error: "Este encontro já foi cancelado." },
    montar: montarDialogoDeCancelamento,
    async clicar() {
      const botao = screen.getByRole("button", { name: /cancelar encontro/i });
      fireEvent.click(botao);
      return botao;
    },
    async reabrir() {
      fireEvent.click(screen.getByRole("button", { name: /^reabrir$/i }));
      return await screen.findByRole("button", { name: /cancelar encontro/i });
    },
  },
  {
    nome: "consentir e começar a consulta — startConsultationWithConsent",
    arquivo: "components/scribe/consent-gate.tsx",
    acao: "startConsultationWithConsent",
    destino: new RegExp(`^/encontros/${SESSAO_CRIADA}$`),
    decisaoNoSucesso: 'a trava PERMANECE ("true")',
    /* Cria sessão + linha de `Consent` + 2 `AuditLog`, sem checagem de "já
       existe": o segundo clique cria o segundo consentimento. */
    travasNoSucesso: (botoes, alvo) => travasEsperadas(botoes, alvo, "true"),
    recarregaNaRejeicao: true,
    recusa: { error: "Somente profissionais de saúde conduzem consultas." },
    montar: montarGateDeConsentimento,
    async clicar() {
      const botao = screen.getByRole("button", { name: /confirmar consentimento/i });
      fireEvent.click(botao);
      return botao;
    },
  },
  {
    nome: "registrar encontro manual — createManualEncounter",
    arquivo: "components/scribe/new-encounter.tsx",
    acao: "createManualEncounter",
    destino: new RegExp(`^/encontros/${SESSAO_CRIADA}/revisao$`),
    decisaoNoSucesso: 'a trava PERMANECE ("true")',
    /* Cria sessão + `ProntuarioDraft` com o texto clínico digitado. */
    travasNoSucesso: (botoes, alvo) => travasEsperadas(botoes, alvo, "true"),
    recarregaNaRejeicao: true,
    recusa: { error: "Paciente não encontrado." },
    montar: montarNovoEncontroManual,
    async clicar() {
      const botao = screen.getByRole("button", { name: /registrar procedimento/i });
      fireEvent.click(botao);
      return botao;
    },
  },
];

/** Vocabulário que o médico com paciente na frente não pode ler na tela. */
const JARGAO = [
  "TypeError",
  "Failed to fetch",
  "server action",
  "undefined",
  "[object Object]",
  "Error:",
];

/**
 * Roda uma célula da grade: monta, fotografa, clica e devolve tudo junto.
 *
 * ⚠️ A fotografia é tirada ENTRE montar e clicar — é a única janela em que os
 * rótulos ainda são os de repouso.
 */
async function exercitar(s: Superficie, desfecho: Desfecho) {
  const r = await bancada(s.acao, desfecho);
  await s.montar();
  const botoes = fotografarBotoes();
  /* ÂNCORA: tela sem botão nenhum deixaria toda asserção de mapa passar por
     igualdade entre dois objetos vazios. */
  expect(botoes.length, "a fotografia não pode sair vazia").toBeGreaterThan(0);

  const clicado = await s.clicar();
  const alvo = botoes.find((b) => b.no === clicado);
  /* ÂNCORA: seletor que achasse um botão fora da fotografia mediria um mapa que
     não contém o alvo — e o `toEqual` passaria falando de outros botões. */
  expect(alvo, "o botão clicado tem de estar na fotografia").toBeDefined();

  /* ÂNCORA UNIVERSAL DO MONTADOR: se o botão estava `disabled` (motivo não
     escolhido, caixa não marcada, campo vazio), o clique não alcança action
     nenhuma e TODO caso desta superfície mediria o nada — em verde. */
  await waitFor(() =>
    expect(r.chamadas, "o clique não alcançou a action — o montador deixou o botão inerte?").toContain(
      s.acao,
    ),
  );

  return { r, botoes, alvo: alvo! };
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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("todo clique que NAVEGA responde ao médico", () => {
  for (const s of SUPERFICIES) {
    /* ═══════════ A ÂNCORA DO INSTRUMENTO, POR SUPERFÍCIE ═══════════ */

    /**
     * ☠️ SEM ESTE CASO, TODO O RESTO DO ARQUIVO PASSA POR VÁCUO.
     *
     * As asserções de "destravou" leem `aria-busy` ausente. Um instrumento
     * quebrado — nó errado, botão que nunca trava, mapa vazio — devolve
     * "destravado" SEMPRE e aprova o defeito inteiro. Este caso obriga o
     * instrumento a ver a trava LIGADA, e ligada **só no botão clicado**.
     */
    it(`ÂNCORA: ${s.nome} — com a chamada EM VOO, a trava liga no botão certo e SÓ nele`, async () => {
      const { r, botoes, alvo } = await exercitar(s, { tipo: "em-voo" });

      expect(lerTravas(botoes)).toEqual(travasEsperadas(botoes, alvo, "true"));

      /* Solta a chamada para o componente não terminar o caso em suspenso. */
      await act(async () => {
        r.liberar?.();
      });
    });

    /* ═══════════════════════ O CAMINHO FELIZ ═══════════════════════ */

    it(`🔴 ${s.nome} — no sucesso o médico NAVEGA, e ${s.decisaoNoSucesso}`, async () => {
      const { r, botoes, alvo } = await exercitar(s, { tipo: "sucesso" });

      /* A subclasse é definida por isto: o caminho feliz sai da tela. */
      await waitFor(() => expect(r.navegacoes).toHaveLength(1));
      expect(r.navegacoes[0]).toMatch(s.destino);

      /*
       * 🔴 A DECISÃO DO MEMBRO, medida. Ver o bloco do topo: `router.push` é
       * `startTransition` e não desmonta nada, então onde o botão sobrevive
       * destravar devolve um clique que cria o segundo encontro; onde o próprio
       * caminho feliz fecha o diálogo, não há botão para prender.
       */
      await waitFor(() => expect(lerTravas(botoes)).toEqual(s.travasNoSucesso(botoes, alvo)));
    });

    if (s.reabrir) {
      /**
       * 🔴 O CASO QUE TORNA A DECISÃO OBSERVÁVEL DEPOIS DE O NÓ SUMIR.
       *
       * "SAIU DO DOCUMENTO" no caso acima é compatível com as DUAS decisões — um
       * botão que saiu não conta história sobre a trava. Mas o COMPONENTE
       * sobrevive com o estado dele, e `router.push` é transição: quem reabrir o
       * diálogo enquanto ela pende encontra o botão. Com a trava presa, ele vem
       * morto em "Carregando…" e não há segunda tentativa.
       */
      it(`🔴 ${s.nome} — reabrindo o diálogo depois do sucesso, o botão volta SEM trava`, async () => {
        const { r } = await exercitar(s, { tipo: "sucesso" });
        await waitFor(() => expect(r.navegacoes).toHaveLength(1));

        const devolta = await s.reabrir!();
        expect(document.body.contains(devolta), "o diálogo não reabriu").toBe(true);
        expect(devolta.getAttribute("aria-busy")).not.toBe("true");
        expect(devolta).toBeEnabled();
      });
    }

    /* ═══════════════════════ A RECUSA DA ACTION ═══════════════════════ */

    it(`${s.nome} — a recusa chega ao médico com o texto DELA, e a trava cai`, async () => {
      const { r, botoes, alvo } = await exercitar(s, { tipo: "recusa", ...s.recusa });

      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));
      /* A frase é da action: ela tem contexto que a superfície não tem, e
         trocá-la por uma genérica é a perda de informação que a família combate. */
      expect(r.toasts.map((t) => t.texto).join(" | ")).toContain(s.recusa.error);
      /* Recusa não é caminho feliz: ninguém sai da tela. */
      expect(r.navegacoes).toHaveLength(0);
      await waitFor(() =>
        expect(lerTravas(botoes)).toEqual(travasEsperadas(botoes, alvo, "sem trava")),
      );
    });

    /* ═════════════════ 🔴 A REJEIÇÃO — O ACHADO DA B446 ═════════════════ */

    it(`🔴 ${s.nome} — a action REJEITANDO ainda deixa o médico com resposta`, async () => {
      const { r } = await exercitar(s, { tipo: "rejeita" });

      /* 1. O médico LÊ alguma coisa. É a propriedade inteira. */
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

      /* 2. E o que ele lê é para ele. */
      const texto = r.toasts.map((t) => t.texto).join(" | ");
      expect(texto.trim().length).toBeGreaterThan(0);
      for (const jargao of JARGAO) expect(texto).not.toContain(jargao);

      /* 3. 🔴 Ninguém é mandado a um destino que pode não existir. É a metade
         que só esta subclasse tem: o caminho feliz NAVEGA, e navegar sobre uma
         chamada que não respondeu levaria o médico a um encontro que talvez não
         tenha nascido. */
      expect(r.navegacoes).toHaveLength(0);
    });

    it(`🔴 ${s.nome} — na rejeição a tela só recarrega quando há o que CONFERIR`, async () => {
      const { r } = await exercitar(s, { tipo: "rejeita" });
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

      /*
       * ☠️ A propriedade não é "recarregar é bom". É: **o gesto existe quando, e
       * só quando, há algo que o médico consiga olhar.**
       *
       * Criação de encontro → a escrita PODE ter acontecido e aparece na lista;
       * a frase manda conferir e o gesto re-sincroniza o servidor desta tela.
       * Cancelamento → repetir CONVERGE, a frase é de leitura e o diálogo está
       * indo embora: recarregar não compraria nada.
       */
      if (s.recarregaNaRejeicao) {
        await waitFor(() => expect(r.refreshes).toBeGreaterThan(0));
      } else {
        /* Espera ativa curta: um refresh atrasado ainda contaria como violação. */
        await new Promise((r2) => setTimeout(r2, 50));
        expect(r.refreshes).toBe(0);
      }
    });

    it(`🔴 ${s.nome} — a rejeição DESTRAVA o botão: dá para tentar de novo`, async () => {
      const { r, botoes, alvo } = await exercitar(s, { tipo: "rejeita" });

      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));
      await waitFor(() =>
        expect(lerTravas(botoes)).toEqual(travasEsperadas(botoes, alvo, "sem trava")),
      );

      /* E a prova de que destravou é o SEGUNDO clique produzir resposta nova —
         atributo ARIA limpo com o `onClick` neutralizado seria trava por outro
         nome. */
      const antes = r.toasts.length;
      fireEvent.click(alvo.no);
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(antes));
    });

    /* ═══════════════════ A RÉGUA DO TEXTO (EXCEDENTE) ═══════════════════ */

    it(`${s.nome} — a frase da rejeição diz algo que NENHUM outro desfecho diz`, async () => {
      /*
       * ⚠️ Régua de EXCEDENTE, não casamento de copy. O que precisa ser verdade:
       * o médico consegue DISTINGUIR "não recebemos resposta" de "o servidor
       * respondeu e recusou" — se as duas telas dissessem o mesmo, a instrução
       * de conferir antes de repetir se perderia.
       */
      const outros = new Set<string>();
      for (const desfecho of [
        { tipo: "sucesso" } as const,
        { tipo: "recusa", ...s.recusa } as const,
      ]) {
        const { r } = await exercitar(s, desfecho);
        for (const p of palavras(r.toasts.map((t) => t.texto).join(" "))) outros.add(p);
      }

      const { r } = await exercitar(s, { tipo: "rejeita" });
      await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));
      const daRejeicao = palavras(r.toasts.map((t) => t.texto).join(" "));

      /* ÂNCORAS: sem texto dos outros desfechos, TODA palavra seria excedente e
         o caso aprovaria qualquer coisa; sem texto na rejeição, o conjunto vazio
         reprovaria por outro motivo que não o que está sendo medido. */
      expect(outros.size, "os outros desfechos não disseram nada?").toBeGreaterThan(0);
      expect(daRejeicao.size, "a rejeição não disse nada?").toBeGreaterThan(0);
      expect([...daRejeicao].filter((p) => !outros.has(p))).not.toHaveLength(0);
    });
  }
});
