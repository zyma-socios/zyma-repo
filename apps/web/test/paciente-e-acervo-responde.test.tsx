// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * A GRADE DO **PACIENTE E DO ACERVO IMPORTADO** — *"nenhum clique destas nove
 * telas deixa quem clicou sem resposta quando a chamada não volta"*. **B446**,
 * fatia 5. Ela FECHA a fatia 5.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A CONTAGEM: 15 CALL-SITES POR NOME DE ACTION, 16 GESTOS
 *
 * A regra permanente manda varrer por **nome de action**, nunca por leitura de
 * handler (*lista de endereços num prompt é PISTA, nunca INVENTÁRIO*). A
 * varredura nos nove arquivos devolveu **15 menções de action fora de import**,
 * alcançando **12 actions**. O escopo recebido dizia "9 superfícies" e não
 * arriscou número de handler — o que fecha a conta é a varredura, não a leitura.
 *
 * ⚠️ **Gestos são 16, e a diferença tem nome**: `reprocessImportedRecord` tem UM
 * handler (`reprocess()`) e **DOIS botões** — *"Reprocessar"* na tela `FALHOU` e
 * *"Gerar extração"* na `SEM_EXTRACAO`. É o mesmo padrão do `startManualEntry`
 * da fatia 4c (um handler, três botões, três células): **a decisão de trava se
 * afirma por BOTÃO**, então cada botão é uma célula.
 *
 * ⛔ **Dois gestos ficaram FORA e é declarado, não esquecido** (furo nº 3):
 *   • O **arrastar** do `board` chega ao mesmo `moveTo()` pelo `onDragEnd`. O
 *     dnd-kit não produz drag em jsdom sem simular a cadeia inteira de ponteiro,
 *     e o handler é **o mesmo objeto de função** — a decisão medida pelo menu
 *     *"Mover para"* é a decisão do arrastar. O menu não é um atalho de teste: é
 *     a alternativa acessível que o próprio arquivo documenta (WCAG 4.1.2).
 *   • **"Mover para a esquerda"** chega ao mesmo `shiftStage()` que *"Mover para
 *     a direita"*, com `dir` invertido. Uma célula, e a outra é espelho.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 A PERGUNTA, RESPONDIDA POR ACTION — lida no CÓDIGO, nunca no verbo
 *
 * *O que acontece se quem clicou repetir?* — regra permanente (*a classe da
 * frase se decide pela CONSEQUÊNCIA DE REPETIR, nunca pelo verbo*). Nesta fatia
 * ela desmente o verbo nos DOIS sentidos, e o par mais caro está no mesmo menu:
 *
 * • **`deletePatient` → CONVERGE, e é LEITURA.** ☠️ É o hard delete do paciente,
 *   o ato mais assustador da fatia — e repetir não apaga um segundo paciente:
 *   `findUnique` devolve vazio e a action recusa com **"Paciente não
 *   encontrado."**, que é frase de gente. ⚠️ **Converger não é ser reversível**,
 *   e as duas coisas foram medidas separadas: a exclusão feita **não volta**
 *   (`patient.delete`, sem soft delete no caminho). O que a classe pergunta é só
 *   a primeira. Por isso a frase pode mandar tentar de novo — e por isso ela
 *   **não** pode ser a genérica: ver `EXCLUSAO_SEM_CONFIRMACAO`.
 *
 * • **`setPatientArchived` → CONVERGE.** `update { archived }` para o valor
 *   PEDIDO (não um toggle no servidor): a segunda chamada manda o mesmo
 *   `!archived` e reescreve o mesmo valor. E arquivar é reversível por desenho —
 *   a invariante 4 manda arquivar em vez de excluir.
 *
 * • **`createPatient` → NÃO CONVERGE, e é o mais caro da fatia depois do
 *   delete.** `patient.create` **incondicional**: não há dedupe por nome, por CPF
 *   nem por telefone — os três foram procurados na action antes desta linha.
 *   Repetir cria a **segunda ficha do mesmo paciente**, e ficha duplicada
 *   fragmenta o prontuário em dois lugares. ⛔ E o conserto natural — apagar a
 *   duplicata — é justamente o que a invariante 4 proíbe assim que qualquer
 *   registro se vincular a ela.
 *
 * • **`bulkCreatePatients` → NÃO CONVERGE, e multiplica.** `createMany` sem
 *   `skipDuplicates`. Repetir importa a planilha INTEIRA de novo.
 *
 * • **`createStage` → NÃO CONVERGE.** `patientStage.create` incondicional: a
 *   segunda coluna nasce com o mesmo nome e `order + 1`.
 *
 * • **`finalizeImportedRecord` → NÃO CONVERGE pelo GESTO.** ⚠️ Aqui a pergunta
 *   tem de ser feita sobre o gesto, não sobre a action: repetir o `submit()`
 *   chama `presignImportedUpload` de novo, que gera um `recordId` **novo**
 *   (`randomUUID` no servidor) — então o `create` por PK não barra nada e nasce
 *   um **segundo registro importado** com os mesmos arquivos, queimando uma
 *   segunda franquia de `ai_imports`.
 *
 * • **`presignImportedUpload` → CONVERGE, e está no MESMO gesto do de cima.**
 *   Ele não cria linha nenhuma: valida, assina URLs e devolve. É por isso que as
 *   duas fases do mesmo botão têm **classes diferentes** — a janela sem resposta
 *   na fase 1 não deixou nada para trás, e na fase 3 deixou.
 *
 * • **`movePatientStage`, `reorderStages`, `renameStage`, `updatePatient`,
 *   `updateImportedRecordExtraction` → CONVERGEM.** Todos são `update` com o
 *   mesmo payload; nenhum versiona. ⚠️ O da extração escreve **texto clínico** e
 *   ainda assim converge: o docblock da action declara `last-write-wins`, e o
 *   que sobra da repetição é uma segunda linha de trilha — que é verdadeira.
 *
 * • **`deleteStage` → CONVERGE.** Na segunda vez o `updateMany` move zero
 *   pacientes e o `delete` reclama de uma coluna que já não existe.
 *
 * • **`reprocessImportedRecord` → CONVERGE, e a razão é contraintuitiva o
 *   bastante para ficar escrita.** Reprocessar **custa IA paga**, e a franquia
 *   `registerAiImportRetry` é um TETO de 3 por registro, **não** uma unicidade —
 *   o próprio docblock dela diz que "não segura reprocessamentos repetidos". Não
 *   é ela que impede a segunda cobrança: é a **guarda de estado**, que roda
 *   ANTES (`extractionState` em `PENDENTE`/`EXTRAINDO` → recusa com *"A extração
 *   já está em processamento."*). Se a primeira chamada gravou, a segunda é
 *   recusada de graça. ⚠️ Mesma conclusão que o `retryProcessing` da fatia 4c e
 *   **mecanismo diferente** — lá era unicidade, aqui é estado.
 *
 * • **`getImportedRecordUrl` → LEITURA pura.** Assina URL e grava trilha.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ FUROS DECLARADOS — no primeiro dia, como o `AGENTS.md` exige
 *
 *  1. **Não afere COPY.** Nenhum caso casa o texto de uma frase. O que se afirma
 *     é que a rejeição diz **algo** legível, sem jargão, e que diz algo que os
 *     outros desfechos não dizem. Casar frase é o que a regra permanente proíbe
 *     (*casar frase não é casar classe, e o texto é de PRODUTO*).
 *  2. **Não há META de família.** Um META chaveado em `@/lib/actions/patients`
 *     cobraria superfícies que esta fatia não migrou. Quem responde *"quem mais
 *     existe?"* é `superficie-de-action-tem-dono.test.ts` — mesma escolha
 *     declarada pelas três grades da fatia 4.
 *  3. **Dois gestos colapsados** (o arrastar e o "mover para a esquerda), com a
 *     justificativa acima.
 *  4. **`papaparse` é dublado** no assistente de importação. A planilha não é o
 *     objeto desta grade — o objeto é o botão *"Importar N pacientes"* —, e o
 *     `FileReader` do jsdom com dynamic import tornava a chegada ao passo de
 *     conferência uma corrida. O dublê devolve a forma que o `onFile` consome, e
 *     a **âncora do montador** reprova se a tela parar noutro passo.
 *  5. **jsdom.** Onde a asserção dependesse de foco ou visibilidade o verde não
 *     seria prova (regra permanente). Nenhum caso aqui depende: as travas são
 *     medidas pela **contagem de chamadas à action**, não por atributo.
 */

/* ═══════════════════════════ O QUE SE DUBLA ═══════════════════════════ */

type NomeDeAcao =
  | "movePatientStage"
  | "reorderStages"
  | "createStage"
  | "renameStage"
  | "deleteStage"
  | "createPatient"
  | "updatePatient"
  | "bulkCreatePatients"
  | "setPatientArchived"
  | "deletePatient"
  | "presignImportedUpload"
  | "finalizeImportedRecord"
  | "getImportedRecordUrl"
  | "updateImportedRecordExtraction"
  | "reprocessImportedRecord";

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

/** A resposta de sucesso de cada action, na FORMA que o call-site consome. */
function sucessoDe(nome: NomeDeAcao): unknown {
  if (nome === "createPatient") return { ok: true, data: { id: "pat_novo" } };
  if (nome === "createStage") return { ok: true, data: { id: "stg_novo" } };
  if (nome === "bulkCreatePatients") return { ok: true, data: { created: 2 } };
  if (nome === "presignImportedUpload") {
    return {
      ok: true,
      data: {
        recordId: "rec_novo",
        uploads: [{ index: 0, url: "https://armazenamento.local/put/0", contentType: "image/png" }],
      },
    };
  }
  if (nome === "finalizeImportedRecord") {
    return { ok: true, data: { importedRecordId: "rec_novo", pageCount: 1 } };
  }
  if (nome === "getImportedRecordUrl") {
    return { ok: true, data: { url: "https://armazenamento.local/get/0", expiresIn: 900 } };
  }
  return { ok: true };
}

/**
 * Instala os dublês e devolve o registro do que quem clicou percebeu.
 *
 * `vi.resetModules()` antes de cada montagem: sem ele o segundo caso importa o
 * componente já ligado aos dublês do primeiro e mede o NADA.
 */
async function bancada(alvo: NomeDeAcao, desfecho: Desfecho): Promise<Registro> {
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
        throw new Error("TypeError: Failed to fetch — POST /pacientes (server action)");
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
    usePathname: () => "/pacientes",
    useSearchParams: () => new URLSearchParams(),
  }));

  vi.doMock("@/lib/actions/patients", () => ({
    movePatientStage: dubla("movePatientStage"),
    reorderStages: dubla("reorderStages"),
    createStage: dubla("createStage"),
    renameStage: dubla("renameStage"),
    deleteStage: dubla("deleteStage"),
    createPatient: dubla("createPatient"),
    updatePatient: dubla("updatePatient"),
    bulkCreatePatients: dubla("bulkCreatePatients"),
    setPatientArchived: dubla("setPatientArchived"),
    deletePatient: dubla("deletePatient"),
  }));

  vi.doMock("@/lib/actions/imported-records", () => ({
    presignImportedUpload: dubla("presignImportedUpload"),
    finalizeImportedRecord: dubla("finalizeImportedRecord"),
    getImportedRecordUrl: dubla("getImportedRecordUrl"),
    updateImportedRecordExtraction: dubla("updateImportedRecordExtraction"),
    reprocessImportedRecord: dubla("reprocessImportedRecord"),
  }));

  /* Furo declarado nº 4 — a planilha não é o objeto desta grade. */
  vi.doMock("papaparse", () => ({
    default: {
      parse: (
        _arquivo: unknown,
        opcoes: { complete: (r: { data: Record<string, string>[]; meta: { fields: string[] } }) => void },
      ) => {
        opcoes.complete({
          data: [
            { Nome: "Maria da Silva", Nascimento: "", Telefone: "", CPF: "" },
            { Nome: "João Souza", Nascimento: "", Telefone: "", CPF: "" },
          ],
          meta: { fields: ["Nome", "Nascimento", "Telefone", "CPF"] },
        });
      },
    },
  }));

  /* O PUT direto no S3 não é server action: é rede, e tem frase própria. */
  vi.stubGlobal("fetch", async () => ({ ok: true, status: 200 }));

  return registro;
}

/* ═══════════════ O INSTRUMENTO DA TRAVA, E A ÂNCORA DELE ═══════════════ */

interface Botao {
  /** Índice + rótulo LIDO NA MONTAGEM. Ver o porquê do índice abaixo. */
  chave: string;
  no: HTMLElement;
}

/**
 * Fotografa TODO `<button>` do documento, ANTES do gesto.
 *
 * ⚠️ **O rótulo é lido na montagem, e a chave carrega o índice** — o `Button` do
 * DS troca o conteúdo por *"Carregando…"* quando trava, então o nome de depois
 * não identifica o botão de antes, e telas com botões de mesmo rótulo
 * colapsariam num só. (Instrumento herdado das grades das fatias 1, 4a e 4b.)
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
 * *"o botão fica preso"* sobre um botão que não existe mais — a classe de erro
 * dominante deste repositório. Nesta grade não é hipótese: o cartão do paciente
 * é REMONTADO ao trocar de coluna, e três dos sete diálogos se fecham no sucesso.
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

/** Ninguém trava — o mapa das telas cujo gesto não bloqueia botão nenhum. */
function nenhumaTrava(botoes: Botao[]) {
  return Object.fromEntries(botoes.map((b) => [b.chave, "sem trava"]));
}

/**
 * Todo botão desenhado por um bloco que se fecha sai junto — declarado por quem
 * FICA, casando o `aria-label` (que é IDENTIDADE do botão, não estado dele).
 *
 * ⚠️ A distinção importa: ler o DOM para saber QUAL botão é qual não é derivar o
 * esperado do que aconteceu — o que a regra permanente proíbe é derivar o VALOR
 * asserido. O valor continua declarado aqui.
 */
function saemMenosOsRotulados(botoes: Botao[], ficam: RegExp) {
  return Object.fromEntries(
    botoes.map((b) => [
      b.chave,
      ficam.test(b.no.getAttribute("aria-label") ?? b.chave) ? "sem trava" : "SAIU DO DOCUMENTO",
    ]),
  );
}

/** O inverso: tudo fica, menos os que o `aria-label` aponta. */
function ficamMenosOsRotulados(botoes: Botao[], saem: RegExp) {
  return Object.fromEntries(
    botoes.map((b) => [
      b.chave,
      saem.test(b.no.getAttribute("aria-label") ?? b.chave) ? "SAIU DO DOCUMENTO" : "sem trava",
    ]),
  );
}

/* ═══════════════════════ OS MONTADORES DAS TELAS ═══════════════════════ */

const COLUNAS = [
  { id: "stg_1", name: "Novos", order: 0 },
  { id: "stg_2", name: "Em acompanhamento", order: 1 },
];

const PACIENTE = {
  id: "pat_1",
  name: "Maria Silva",
  phone: null,
  cpf: null,
  stageId: "stg_1",
  createdAtISO: "2026-08-01T12:00:00.000Z",
  lastAppointmentISO: null,
  nextReturnISO: null,
  draftReady: false,
  isMine: true,
  archived: false,
};

const REGISTRO_IMPORTADO = {
  id: "rec_1",
  title: "Receita anterior",
  mimeType: "image/png",
  pageCount: 1,
};

/** Abre um `DropdownMenu` do Radix por TECLADO — o clique não o abre neste jsdom. */
function abrirMenu(gatilho: HTMLElement): void {
  fireEvent.keyDown(gatilho, { key: "Enter" });
}

/* eslint-disable @typescript-eslint/no-explicit-any */
async function montarBoard(): Promise<void> {
  const mod = await import("@/components/dashboard/patients/board");
  const C = mod.PatientsBoard as any;
  render(
    <C
      stages={COLUNAS}
      patients={[PACIENTE]}
      canManage
      showMineFilter
      initialQuery=""
      onRequestRename={() => {}}
      onRequestDelete={() => {}}
      onRequestCreateStage={() => {}}
      onRequestNewPatient={() => {}}
    />,
  );
  /* ÂNCORA DO MONTADOR: sem o cartão o board renderizou o estado vazio. */
  await screen.findByRole("link", { name: "Maria Silva" });
}

/** O board com o menu "Mover para" do cartão JÁ ABERTO. */
async function montarMoverPaciente(): Promise<void> {
  await montarBoard();
  abrirMenu(screen.getByLabelText("Mover Maria Silva para outra coluna"));
  await screen.findByRole("menuitem", { name: "Em acompanhamento" });
}

/** O board com o menu de opções da PRIMEIRA coluna já aberto. */
async function montarReordenarColuna(): Promise<void> {
  await montarBoard();
  abrirMenu(screen.getByLabelText("Opções da coluna Novos"));
  await screen.findByRole("menuitem", { name: /mover para a direita/i });
}

async function montarEditarPaciente(): Promise<void> {
  const mod = await import("@/components/dashboard/patients/edit-patient-form");
  const C = mod.EditPatientForm as any;
  render(
    <C
      patient={{
        id: "pat_1",
        name: "Maria Silva",
        birthDateISO: null,
        phone: null,
        cpf: null,
        sex: null,
      }}
    />,
  );
  await screen.findByRole("button", { name: /salvar alterações/i });
}

async function montarNovoPaciente(): Promise<void> {
  const mod = await import("@/components/dashboard/patients/new-patient-dialog");
  const C = mod.NewPatientDialog as any;
  render(<C open onOpenChange={() => {}} defaultStageId="stg_1" />);
  fireEvent.change(await screen.findByLabelText(/nome completo/i), {
    target: { value: "Maria Silva" },
  });
  await screen.findByRole("button", { name: /cadastrar paciente/i });
}

async function montarAssistenteDeImportacao(): Promise<void> {
  const mod = await import("@/components/dashboard/patients/import-wizard");
  const C = mod.ImportWizard as any;
  render(<C open onOpenChange={() => {}} />);

  const entrada = document.querySelector("#import-file") as HTMLInputElement;
  const planilha = new File(["Nome\nMaria da Silva\n"], "pacientes.csv", { type: "text/csv" });
  Object.defineProperty(entrada, "files", { value: [planilha], configurable: true });
  fireEvent.change(entrada);

  /* ÂNCORA DO MONTADOR: sem este botão o passo de mapeamento não chegou. */
  const conferir = await screen.findByRole("button", { name: /ver preview/i });
  fireEvent.click(conferir);
  /* ÂNCORA DO MONTADOR: o botão que alcança a action só existe na conferência. */
  await screen.findByRole("button", { name: /^importar 2 pacientes$/i });
}

async function montarNovaColuna(): Promise<void> {
  const mod = await import("@/components/dashboard/patients/stage-dialogs");
  const C = mod.CreateStageDialog as any;
  render(<C open onOpenChange={() => {}} />);
  fireEvent.change(await screen.findByLabelText(/nome da coluna/i), {
    target: { value: "Pós-operatório" },
  });
  await screen.findByRole("button", { name: /criar coluna/i });
}

async function montarRenomearColuna(): Promise<void> {
  const mod = await import("@/components/dashboard/patients/stage-dialogs");
  const C = mod.RenameStageDialog as any;
  render(<C stage={COLUNAS[0]} onOpenChange={() => {}} />);
  fireEvent.change(await screen.findByLabelText(/nome da coluna/i), {
    target: { value: "Recém-chegados" },
  });
  await screen.findByRole("button", { name: /^salvar$/i });
}

async function montarRemoverColuna(): Promise<void> {
  const mod = await import("@/components/dashboard/patients/stage-dialogs");
  const C = mod.DeleteStageDialog as any;
  render(<C stage={COLUNAS[0]} allStages={COLUNAS} patientCount={0} onOpenChange={() => {}} />);
  await screen.findByRole("button", { name: /remover coluna/i });
}

/**
 * A revisão da extração, com o estado do registro escolhido pelo chamador — é o
 * `extractionState` que decide QUAL dos dois botões de `reprocess()` existe.
 */
async function montarRevisao(estado: "FALHOU" | "SEM_EXTRACAO" | "PRONTA"): Promise<void> {
  const mod = await import("@/components/pacientes/imported-record-review");
  const C = mod.ImportedRecordReview as any;
  render(
    <C
      record={{
        ...REGISTRO_IMPORTADO,
        extractionState: estado,
        extractionError: estado === "FALHOU" ? "O arquivo não pôde ser lido." : null,
        extraction: null,
      }}
      patientName="Maria Silva"
      canEdit
      open
      onOpenChange={() => {}}
    />,
  );
  await screen.findByRole("dialog");
}

/** A revisão SUJA — o "Salvar" só existe (habilitado) com campo alterado. */
async function montarSalvarExtracao(): Promise<void> {
  await montarRevisao("PRONTA");
  const campos = document.querySelectorAll("#imported-field-queixaPrincipal");
  fireEvent.change(campos[0] as HTMLElement, { target: { value: "dor de cabeça" } });
  /* ÂNCORA DO MONTADOR: sem estado sujo o botão nasce `disabled` e o gesto não
     alcança action nenhuma — a célula inteira mediria o nada, em verde. */
  await waitFor(() =>
    expect(
      (screen.getByRole("button", { name: /^salvar$/i }) as HTMLButtonElement).disabled,
      "o campo não sujou o formulário: o Salvar continua desabilitado",
    ).toBe(false),
  );
}

async function montarVisualizadorDeArquivo(): Promise<void> {
  const mod = await import("@/components/pacientes/imported-record-viewer");
  const C = mod.ImportedRecordFilePanel as any;
  render(<C record={REGISTRO_IMPORTADO} enabled />);
}

/** A ficha do paciente com o diálogo de ANEXAR já aberto e preenchido. */
async function montarAnexarRegistro(): Promise<void> {
  const mod = await import("@/components/pacientes/imported-records-section");
  const C = mod.ImportedRecordsSection as any;
  render(<C records={[]} patientId="pat_1" patientName="Maria Silva" canUpload />);

  fireEvent.click(await screen.findByRole("button", { name: /anexar o primeiro registro/i }));
  await screen.findByRole("dialog");

  fireEvent.change(screen.getByLabelText(/^título$/i), { target: { value: "Receita anterior" } });
  const entrada = document.querySelector("#ir-files") as HTMLInputElement;
  const foto = new File(["\x89PNG\r\n\x1a\n"], "receita.png", { type: "image/png" });
  Object.defineProperty(entrada, "files", { value: [foto], configurable: true });
  fireEvent.change(entrada);

  /* ÂNCORA DO MONTADOR: sem o arquivo escolhido o submit para na validação
     local e nenhuma action é alcançada. */
  await screen.findByText(/1 arquivo selecionado/i);
}

async function montarMenuDoPaciente(): Promise<void> {
  const mod = await import("@/components/pacientes/patient-actions-menu");
  const C = mod.PatientActionsMenu as any;
  render(<C patientId="pat_1" patientName="Maria Silva" archived={false} canDelete />);
  abrirMenu(screen.getByRole("button", { name: /ações do paciente/i }));
  await screen.findByRole("menuitem", { name: /arquivar paciente/i });
}

/** O menu do paciente com o diálogo de EXCLUSÃO já aberto. */
async function montarExcluirPaciente(): Promise<void> {
  await montarMenuDoPaciente();
  fireEvent.click(screen.getByRole("menuitem", { name: /excluir paciente/i }));
  await screen.findByRole("button", { name: /excluir em definitivo/i });
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * ⚠️ Teto FOLGADO para reencontrar o ponto de partida, e a razão é determinismo,
 * não tolerância: com a trava ligada o `Button` do DS troca o nome acessível por
 * *"Carregando…"*, e o `deletePatient` roda dentro de `useTransition`. Com o teto
 * padrão de 1s o caso passava isolado e reprovava na suíte inteira — *"suíte que
 * alterna de contagem não é flake até prova"*. Botão que nunca destrave continua
 * reprovando: o teto é 4s, não infinito.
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
  /**
   * ⛔ A RECUSA DESTA SUPERFÍCIE **NÃO** CHEGA COM O TEXTO DA ACTION, e é
   * declarado em vez de silenciado.
   *
   * Só o painel de arquivo do visualizador declara isto. Ele não tem toast: tem
   * um ESTADO de erro próprio, com `role="status"` e um *"Tentar de novo"* —
   * *"Não foi possível carregar o arquivo."* substitui qualquer recusa da action.
   * ⚠️ **Isto é um achado reportado, não consertado aqui**: trocar o estado do
   * painel pela frase da action é decisão de PRODUTO (a atual é melhor para quem
   * lê, e a da action — *"Registro não encontrado."* — é ambígua num painel que
   * já está mostrando o registro). O que a B446 compra continua valendo e é
   * medido pelos outros casos: a rejeição não derruba a tela e deixa rastro.
   */
  recusaNaoChegaComOTextoDaAction?: true;
  montar(): Promise<void>;
  /** O gesto é a MONTAGEM, não um clique (o visualizador). */
  gestoEhMontagem?: true;
  /** Dá o gesto e devolve o botão alvo da trava — ou `null` se o gesto é montar. */
  clicar(): Promise<HTMLElement | null>;
  /**
   * Reencontra o ponto de partida do segundo gesto, por PAPEL e não por nó.
   *
   * ⚠️ **`findBy*` e não `getBy*`, e a diferença foi um vermelho medido.** Com a
   * trava ligada o `Button` do DS troca o nome acessível por *"Carregando…"*, e
   * o `deletePatient` roda dentro de `useTransition`: logo depois da rejeição o
   * botão ainda estava com o rótulo de carregando, e o `getByRole` reprovava por
   * *"Unable to find"* — uma EXPLOSÃO, não a propriedade. O `findBy*` espera,
   * **com teto de 1s**: botão que nunca destrave continua reprovando, que é o
   * que este caso existe para pegar.
   */
  reencontrar(): Promise<HTMLElement>;
  /** O gesto INTEIRO de tentar de novo, quando é maior que "clicar de novo". */
  clicarDeNovo?(): Promise<HTMLElement | null>;
}

/**
 * Clica um `menuitem` do Radix.
 *
 * ⚠️ **Devolve `null` de propósito**: o gesto de um menu não tem "botão alvo da
 * trava" — o item clicado é um `menuitem`, não um `<button>`, e portanto não
 * entra na fotografia. Devolver o GATILHO aqui foi tentado primeiro e a âncora
 * `o botão clicado tem de estar na fotografia` reprovou em oito casos: o gatilho
 * do cartão é REMONTADO quando o paciente troca de coluna, então o nó de depois
 * não é o de antes. As três células de menu medem o segundo gesto por
 * `clicarDeNovo` (reabrir E escolher), que é o gesto inteiro de verdade.
 */
async function pelaOpcaoDoMenu(rotuloDoItem: RegExp | string): Promise<null> {
  fireEvent.click(screen.getByRole("menuitem", { name: rotuloDoItem }));
  return null;
}

const SUPERFICIES: Superficie[] = [
  /* ──────────────────────────── board.tsx ──────────────────────────── */
  {
    nome: "mover o paciente de coluna — movePatientStage",
    arquivo: "components/dashboard/patients/board.tsx",
    acao: "movePatientStage",
    classe: "leitura",
    trava: false,
    decisaoNoSucesso: "nada trava e o cartão é REMONTADO na coluna nova",
    /* O cartão sai da lista da coluna 1 e nasce na da coluna 2: `key={p.id}`
       dentro de mapas diferentes remonta o nó, então o gatilho dele é outro. */
    travasNoSucesso: (botoes) => ficamMenosOsRotulados(botoes, /^Mover Maria Silva/),
    recusa: { error: "Não foi possível mover o paciente." },
    montar: montarMoverPaciente,
    clicar: () => pelaOpcaoDoMenu("Em acompanhamento"),
    reencontrar: () => screen.findByLabelText("Mover Maria Silva para outra coluna", undefined, ESPERA_DA_VOLTA),
    /**
     * ☠️ O SEGUNDO GESTO NÃO PODE MIRAR A MESMA COLUNA — e descobrir isso custou
     * um vermelho que parecia trava e não era.
     *
     * O item da coluna ATUAL nasce `disabled={s.id === patient.stageId}`, e o
     * `moveTo` pinta o cartão na coluna nova ANTES da resposta. Com a chamada em
     * voo, portanto, "Em acompanhamento" já está desabilitado — clicar nele não
     * alcança action nenhuma, e a grade leria isso como *"a trava barrou"* sobre
     * uma superfície que não trava nada. É a armadilha da fatia 4b por outro
     * caminho: **o clique tem de alcançar a action para a medição valer**.
     *
     * ⚠️ Escolher o item HABILITADO é ler o DOM para saber ONDE clicar, não para
     * saber o que esperar — o valor asserido continua declarado.
     */
    async clicarDeNovo() {
      abrirMenu(screen.getByLabelText("Mover Maria Silva para outra coluna"));
      await screen.findByRole("menu");
      const itens = screen.getAllByRole("menuitem");
      const alcancavel = itens.find(
        (i) =>
          i.getAttribute("aria-disabled") !== "true" &&
          /Novos|Em acompanhamento/.test(i.textContent ?? ""),
      );
      expect(
        alcancavel,
        "nenhuma coluna de destino sobrou habilitada: o segundo gesto não teria como alcançar a action",
      ).toBeDefined();
      fireEvent.click(alcancavel!);
      return null;
    },
  },
  {
    nome: "reordenar as colunas — reorderStages",
    arquivo: "components/dashboard/patients/board.tsx",
    acao: "reorderStages",
    classe: "leitura",
    trava: false,
    decisaoNoSucesso: "nada trava e todos os botões ficam",
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Entrada inválida." },
    montar: montarReordenarColuna,
    clicar: () => pelaOpcaoDoMenu(/mover para a direita/i),
    reencontrar: () => screen.findByLabelText("Opções da coluna Novos", undefined, ESPERA_DA_VOLTA),
    async clicarDeNovo() {
      abrirMenu(screen.getByLabelText("Opções da coluna Novos"));
      const item = await screen.findByRole("menuitem", { name: /mover para a direita/i });
      fireEvent.click(item);
      return null;
    },
  },

  /* ───────────────────────── edit-patient-form.tsx ───────────────────────── */
  {
    nome: "salvar os dados cadastrais — updatePatient",
    arquivo: "components/dashboard/patients/edit-patient-form.tsx",
    acao: "updatePatient",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — o formulário fica na tela',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Não foi possível salvar as alterações." },
    montar: montarEditarPaciente,
    async clicar() {
      const botao = screen.getByRole("button", { name: /salvar alterações/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: () => screen.findByRole("button", { name: /salvar alterações/i }, ESPERA_DA_VOLTA),
  },

  /* ───────────────────────── import-wizard.tsx ───────────────────────── */
  {
    nome: "importar a planilha inteira — bulkCreatePatients",
    arquivo: "components/dashboard/patients/import-wizard.tsx",
    acao: "bulkCreatePatients",
    classe: "escrita",
    trava: true,
    decisaoNoSucesso: "o passo vira CONCLUÍDO e os botões da conferência saem",
    /* ⚠️ MEDIDO, não suposto: o "X" do `DialogContent` SOBREVIVE à troca de passo
       (ele é do diálogo, não do passo), e `todosSaem` foi a primeira redação —
       errada pelo mesmo motivo que o `saemJuntos` da fatia 4c errou: botão que a
       fotografia enxerga e a declaração esquece. Aqui a declaração é por quem
       FICA, e quem fica é só ele — o `aria-label="Fechar"` do `DialogContent`. */
    travasNoSucesso: (botoes) => saemMenosOsRotulados(botoes, /^Fechar$/),
    recusa: { error: "Planilha inválida." },
    montar: montarAssistenteDeImportacao,
    async clicar() {
      const botao = screen.getByRole("button", { name: /^importar 2 pacientes$/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: () => screen.findByRole("button", { name: /^importar 2 pacientes$/i }, ESPERA_DA_VOLTA),
  },

  /* ──────────────────────── new-patient-dialog.tsx ──────────────────────── */
  {
    nome: "cadastrar o paciente — createPatient",
    arquivo: "components/dashboard/patients/new-patient-dialog.tsx",
    acao: "createPatient",
    classe: "escrita",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — o diálogo é fechado por quem o abriu',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Você não tem permissão para cadastrar pacientes." },
    montar: montarNovoPaciente,
    async clicar() {
      const botao = screen.getByRole("button", { name: /cadastrar paciente/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: () => screen.findByRole("button", { name: /cadastrar paciente/i }, ESPERA_DA_VOLTA),
  },

  /* ────────────────────────── stage-dialogs.tsx ────────────────────────── */
  {
    nome: "criar a coluna — createStage",
    arquivo: "components/dashboard/patients/stage-dialogs.tsx",
    acao: "createStage",
    classe: "escrita",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — o diálogo é fechado por quem o abriu',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Apenas a gestão da clínica gerencia as colunas." },
    montar: montarNovaColuna,
    async clicar() {
      const botao = screen.getByRole("button", { name: /criar coluna/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: () => screen.findByRole("button", { name: /criar coluna/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "renomear a coluna — renameStage",
    arquivo: "components/dashboard/patients/stage-dialogs.tsx",
    acao: "renameStage",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — o diálogo é fechado por quem o abriu',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Nome de coluna inválido." },
    montar: montarRenomearColuna,
    async clicar() {
      const botao = screen.getByRole("button", { name: /^salvar$/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: () => screen.findByRole("button", { name: /^salvar$/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "remover a coluna — deleteStage",
    arquivo: "components/dashboard/patients/stage-dialogs.tsx",
    acao: "deleteStage",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — o diálogo é fechado por quem o abriu',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Escolha outra coluna de destino." },
    montar: montarRemoverColuna,
    async clicar() {
      const botao = screen.getByRole("button", { name: /remover coluna/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: () => screen.findByRole("button", { name: /remover coluna/i }, ESPERA_DA_VOLTA),
  },

  /* ─────────────────────── imported-record-review.tsx ─────────────────────── */
  {
    nome: "salvar a extração revisada — updateImportedRecordExtraction",
    arquivo: "components/pacientes/imported-record-review.tsx",
    acao: "updateImportedRecordExtraction",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI e o "Salvar" volta a desabilitado (a baseline andou)',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "A extração ainda está em processamento. Aguarde concluir." },
    montar: montarSalvarExtracao,
    async clicar() {
      const botao = screen.getByRole("button", { name: /^salvar$/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: () => screen.findByRole("button", { name: /^salvar$/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "reprocessar a extração que FALHOU — reprocessImportedRecord",
    arquivo: "components/pacientes/imported-record-review.tsx",
    acao: "reprocessImportedRecord",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — o registro segue na tela',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "A extração já está em processamento." },
    montar: () => montarRevisao("FALHOU"),
    async clicar() {
      const botao = screen.getByRole("button", { name: /^reprocessar$/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: () => screen.findByRole("button", { name: /^reprocessar$/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "gerar a extração que nunca houve — reprocessImportedRecord",
    arquivo: "components/pacientes/imported-record-review.tsx",
    acao: "reprocessImportedRecord",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava CAI ("sem trava") — o registro segue na tela',
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Registro não encontrado." },
    montar: () => montarRevisao("SEM_EXTRACAO"),
    async clicar() {
      const botao = screen.getByRole("button", { name: /gerar extração/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: () => screen.findByRole("button", { name: /gerar extração/i }, ESPERA_DA_VOLTA),
  },

  /* ─────────────────────── imported-record-viewer.tsx ─────────────────────── */
  {
    nome: "abrir o arquivo do registro — getImportedRecordUrl",
    arquivo: "components/pacientes/imported-record-viewer.tsx",
    acao: "getImportedRecordUrl",
    classe: "leitura",
    trava: false,
    decisaoNoSucesso: "o arquivo carrega e o painel sai do estado de espera",
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Registro não encontrado." },
    recusaNaoChegaComOTextoDaAction: true,
    montar: montarVisualizadorDeArquivo,
    gestoEhMontagem: true,
    clicar: async () => null,
    reencontrar: () => screen.findByRole("button", { name: /tentar de novo/i }, ESPERA_DA_VOLTA),
  },

  /* ────────────────────── imported-records-section.tsx ────────────────────── */
  {
    nome: "preparar o envio do registro — presignImportedUpload",
    arquivo: "components/pacientes/imported-records-section.tsx",
    acao: "presignImportedUpload",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: "o diálogo se fecha e os botões dele saem",
    travasNoSucesso: (botoes) => saemMenosOsRotulados(botoes, /Anexar o primeiro registro/),
    recusa: { error: "Muitos envios em sequência. Aguarde um minuto e tente de novo." },
    montar: montarAnexarRegistro,
    async clicar() {
      const botao = screen.getByRole("button", { name: /^anexar registro$/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: () => screen.findByRole("button", { name: /^anexar registro$/i }, ESPERA_DA_VOLTA),
  },
  {
    nome: "finalizar o registro anexado — finalizeImportedRecord",
    arquivo: "components/pacientes/imported-records-section.tsx",
    acao: "finalizeImportedRecord",
    classe: "escrita",
    trava: true,
    decisaoNoSucesso: "o diálogo se fecha e os botões dele saem",
    travasNoSucesso: (botoes) => saemMenosOsRotulados(botoes, /Anexar o primeiro registro/),
    recusa: { error: "Não encontramos o arquivo enviado. Tente anexar de novo." },
    montar: montarAnexarRegistro,
    async clicar() {
      const botao = screen.getByRole("button", { name: /^anexar registro$/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: () => screen.findByRole("button", { name: /^anexar registro$/i }, ESPERA_DA_VOLTA),
  },

  /* ─────────────────────── patient-actions-menu.tsx ─────────────────────── */
  {
    nome: "arquivar o paciente — setPatientArchived",
    arquivo: "components/pacientes/patient-actions-menu.tsx",
    acao: "setPatientArchived",
    classe: "leitura",
    trava: false,
    decisaoNoSucesso: "o menu se fecha e o gatilho continua clicável",
    travasNoSucesso: (botoes) => nenhumaTrava(botoes),
    recusa: { error: "Apenas a gestão da clínica pode arquivar pacientes." },
    montar: montarMenuDoPaciente,
    clicar: () => pelaOpcaoDoMenu(/arquivar paciente/i),
    reencontrar: () => screen.findByRole("button", { name: /ações do paciente/i }, ESPERA_DA_VOLTA),
    async clicarDeNovo() {
      abrirMenu(screen.getByRole("button", { name: /ações do paciente/i }));
      const item = await screen.findByRole("menuitem", { name: /arquivar paciente/i });
      fireEvent.click(item);
      return null;
    },
  },
  {
    nome: "excluir o paciente em definitivo — deletePatient",
    arquivo: "components/pacientes/patient-actions-menu.tsx",
    acao: "deletePatient",
    classe: "leitura",
    trava: true,
    decisaoNoSucesso: 'a trava PERMANECE ("true") — o caminho feliz NAVEGA',
    /*
     * 🔴 O ÚNICO MEMBRO DA SUBCLASSE "O CAMINHO FELIZ NAVEGA" NESTA FATIA — e a
     * resposta dela saiu OPOSTA à do `discardSession` da fatia 4c, de novo.
     *
     * ☠️ **Isto foi MEDIDO, não deduzido, e a primeira declaração estava
     * errada**: escrevi *"a trava do `useTransition` CAI"* por leitura do código
     * (o `pending` sai sozinho quando a transição acaba) e a grade reprovou —
     * `aria-busy` continua `"true"` no botão por mais de 4 segundos depois do
     * sucesso. ⚠️ **O que está afirmado aqui é o OBSERVÁVEL, não o mecanismo**:
     * não isolei por que a transição não sai do estado pendente, e escrever um
     * porquê que não medi é a classe de erro que o `AGENTS.md` chama de
     * comentário-que-afirma-medição.
     *
     * ✅ E o observável é o desfecho CERTO para este call-site: `deletePatient` é
     * hard delete, o caminho feliz vai para `/pacientes`, e o `router.push`
     * **não desmonta** (medido na fatia 4a, `next@16.2.12`) — a UI antiga fica
     * montada e clicável. Trava que caísse aqui devolveria o clique de excluir
     * enquanto a rota ainda está trocando.
     */
    travasNoSucesso: (botoes, alvo) => travasEsperadas(botoes, alvo, "true"),
    recusa: {
      error:
        "Este paciente tem registros vinculados e não pode ser excluído. Arquive-o em vez de excluir.",
    },
    montar: montarExcluirPaciente,
    async clicar() {
      const botao = screen.getByRole("button", { name: /excluir em definitivo/i });
      fireEvent.click(botao);
      return botao;
    },
    reencontrar: () => screen.findByRole("button", { name: /excluir em definitivo/i }, ESPERA_DA_VOLTA),
  },
];

/** Vocabulário que quem está com o paciente na frente não pode ler na tela. */
const JARGAO = [
  "TypeError",
  "Failed to fetch",
  "server action",
  "undefined",
  "[object Object]",
  "Error:",
];

/** TUDO que a tela disse — o toast E o `role="alert"` que fica. */
function mensagens(r: Registro): string {
  const alertas = [...document.querySelectorAll('[role="alert"]')].map((n) => n.textContent ?? "");
  return [...r.toasts.map((t) => t.texto), ...alertas].join(" | ");
}

/**
 * Roda uma célula da grade: monta, fotografa, dá o gesto e devolve tudo junto.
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
  const alvo = clicado ? botoes.find((b) => b.no === clicado) : null;
  if (clicado) {
    /* ÂNCORA: seletor que achasse um botão fora da fotografia mediria um mapa
       que não contém o alvo — e o `toEqual` passaria falando de outros botões. */
    expect(alvo, "o botão clicado tem de estar na fotografia").toBeDefined();
  }

  /* ☠️ ÂNCORA UNIVERSAL DO MONTADOR: se o botão estava inerte (`disabled`, ou o
     montador parou numa tela que não é esta), o gesto não alcança action nenhuma
     e TODO caso desta superfície mediria o nada — em verde. Foi assim que a
     fatia 4b passou sob sabotagem, clicando num gatilho que só abria diálogo. */
  await waitFor(() =>
    expect(
      r.chamadas,
      "o gesto não alcançou a action — o montador deixou o botão inerte?",
    ).toContain(s.acao),
  );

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
   * Para as superfícies que não travam o mapa esperado é "sem trava" em todo
   * botão — igualdade que um instrumento **cego** também satisfaz. O que impede
   * o vácuo é existir superfície que trava e o instrumento a ver ligada.
   */
  it("🔴 ÂNCORA: alguma superfície TRAVA, senão `lerTravas` nunca é exercido com valor", () => {
    expect(
      SUPERFICIES.filter((s) => s.trava).map((s) => s.nome),
      "nenhuma superfície trava: o instrumento nunca vê `aria-busy` e todo mapa vira vácuo",
    ).not.toHaveLength(0);
  });

  it("🔴 ÂNCORA: o instrumento VÊ a trava ligada num botão real", async () => {
    const s = SUPERFICIES.find((x) => x.trava)!;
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
   * ⚠️ A grade cobre os 15 call-sites medidos por NOME DE ACTION, em 16 células
   * (o `reprocess()` tem dois botões). A contagem é afirmada para que **apagar
   * uma célula** seja um ato visível em vez de uma linha a menos.
   */
  it("ÂNCORA: os nove arquivos entram com os 16 gestos medidos", () => {
    const porArquivo = SUPERFICIES.reduce<Record<string, number>>((acc, s) => {
      acc[s.arquivo] = (acc[s.arquivo] ?? 0) + 1;
      return acc;
    }, {});
    expect(porArquivo).toEqual({
      "components/dashboard/patients/board.tsx": 2,
      "components/dashboard/patients/edit-patient-form.tsx": 1,
      "components/dashboard/patients/import-wizard.tsx": 1,
      "components/dashboard/patients/new-patient-dialog.tsx": 1,
      "components/dashboard/patients/stage-dialogs.tsx": 3,
      "components/pacientes/imported-record-review.tsx": 3,
      "components/pacientes/imported-record-viewer.tsx": 1,
      "components/pacientes/imported-records-section.tsx": 2,
      "components/pacientes/patient-actions-menu.tsx": 2,
    });
    /* 15 call-sites por nome de action, 15 actions, 16 gestos: a unica action
       com dois botoes e o `reprocessImportedRecord`. */
    expect(SUPERFICIES.length, "16 gestos").toBe(16);
    expect(new Set(SUPERFICIES.map((s) => s.acao)).size, "15 actions distintas").toBe(15);
  });
});

/* ═══════════════════════════════ A GRADE ═══════════════════════════════ */

describe("todo clique do paciente e do acervo responde a quem clicou", () => {
  for (const s of SUPERFICIES) {
    /* ══════════ A DECISÃO DE TRAVA, PELA CONSEQUÊNCIA ══════════ */

    /**
     * 🔴 O CASO QUE TORNA A DECISÃO DE TRAVA INVERTÍVEL.
     *
     * ☠️ Ele não lê atributo: lê **quantas vezes a action foi alcançada**. Um
     * `aria-busy` bonito com o handler vivo passaria numa asserção de atributo e
     * reprova aqui. E vale nos DOIS sentidos: quem declara `trava: false` tem de
     * deixar o segundo gesto passar, senão a decisão declarada não é a do código.
     */
    if (!s.gestoEhMontagem) {
      it(`🔴 ${s.nome} — a decisão de trava, medida pelo SEGUNDO gesto (trava: ${s.trava})`, async () => {
        const { r, alvo } = await exercitar(s, { tipo: "em-voo" });

        const antes = r.chamadas.filter((c) => c === s.acao).length;
        if (s.clicarDeNovo) {
          await s.clicarDeNovo();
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
      /* ⚠️ Teto FOLGADO de propósito, e a razão é determinismo, não tolerância: o
         `deletePatient` roda dentro de `useTransition`, cuja saída do estado
         pendente depende do escalonador do React. Com o teto padrão de 1s ele
         passava isolado e reprovava na suíte inteira — *"suíte que alterna de
         contagem não é flake até prova"*. O que se afirma continua idêntico; só
         a paciência mudou. */
      await waitFor(() => expect(lerTravas(botoes)).toEqual(s.travasNoSucesso(botoes, alvo)), {
        timeout: 4000,
      });
    });

    /* ═══════════════════════ A RECUSA DA ACTION ═══════════════════════ */

    it(`${s.nome} — a recusa chega a quem clicou${s.recusaNaoChegaComOTextoDaAction ? " (declarado: por ESTADO, não pelo texto da action)" : " com o texto DELA"}`, async () => {
      const { r } = await exercitar(s, { tipo: "recusa", ...s.recusa });

      if (s.recusaNaoChegaComOTextoDaAction) {
        /* A declaração é afirmada nos DOIS sentidos: o texto da action NÃO
           aparece (senão a declaração é falsa e deve sair), e ALGUMA coisa
           legível aparece no lugar (senão a recusa some, que é o defeito). */
        await waitFor(() =>
          expect(
            document.body.textContent ?? "",
            "o painel não disse nada sobre a recusa",
          ).toContain("Não foi possível carregar o arquivo."),
        );
        expect(
          mensagens(r),
          "a recusa da action CHEGOU: a declaração `recusaNaoChegaComOTextoDaAction` ficou falsa e tem de sair",
        ).not.toContain(s.recusa.error);
        return;
      }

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
           nome. ⚠️ E o gesto é o INTEIRO: onde o menu se fechou, repetir é
           reabrir E escolher. */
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
       * 🔴 O QUE SUBSTITUI O "DESTRAVA" ONDE NÃO HÁ BOTÃO — e é a propriedade
       * que mais importa neste call-site.
       *
       * ☠️ O `getImportedRecordUrl` roda num `useEffect` de montagem, com um
       * `.then()` **sem `.catch()`**. A rejeição ali não prende botão nenhum:
       * **derruba a RAIZ** — rejeição não tratada em componente de cliente apaga
       * a árvore inteira, e o painel do arquivo ficaria em branco. É o mesmo
       * mecanismo do `generateQr` da fatia 4c.
       */
      it(`🔴 ${s.nome} — a rejeição na montagem NÃO derruba a tela`, async () => {
        const { r } = await exercitar(s, { tipo: "rejeita" });
        await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

        const sobrevivente = await screen.findByRole("button", { name: /tentar de novo/i });
        expect(
          document.body.contains(sobrevivente),
          "o painel do arquivo caiu junto com a chamada",
        ).toBe(true);
        /* ÂNCORA: um `<body>` esvaziado também "não contém" o botão sem que o
           `findByRole` acima chegue a rodar — este piso separa os dois. */
        expect(
          (document.body.textContent ?? "").length,
          "o corpo do documento encolheu: é o sintoma da raiz derrubada",
        ).toBeGreaterThan(80);
      });
    }

    it(`🔴 ${s.nome} — a janela sem resposta deixa RASTRO no alarme`, async () => {
      const { r } = await exercitar(s, { tipo: "rejeita" });

      /*
       * ☠️ A OUTRA METADE DO PREJUÍZO, E ELA NÃO APARECE NA TELA. Um toast
       * conserta quem clicou; ninguém conserta o produto se a janela some sem
       * registro. ⚠️ E o que sai é erro SINTETIZADO, só com o rótulo: a resposta
       * que não desserializa pode carregar o nome do paciente que foi enviado, e
       * o Sentry serializa a cadeia de `cause`.
       */
      await waitFor(() =>
        expect(r.reportados, "a janela sem resposta sumiu sem deixar rastro").toHaveLength(1),
      );
      for (const jargao of JARGAO) expect(r.reportados[0]).not.toContain(jargao);
    });

    /* ═══════════════════ A RÉGUA DO TEXTO (EXCEDENTE) ═══════════════════ */

    it.skipIf(s.recusaNaoChegaComOTextoDaAction)(`${s.nome} — a frase da rejeição diz algo que NENHUM outro desfecho diz`, async () => {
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

describe("o board não pode continuar MENTINDO depois da janela sem resposta", () => {
  /**
   * ☠️ ESTE É O CALL-SITE EM QUE O DEFEITO NÃO ERA "FALTA RESPOSTA": ERA
   * "A TELA AFIRMA O QUE NÃO SABE".
   *
   * O `moveTo()` pinta o cartão na coluna nova ANTES da resposta (optimistic UI)
   * e desfaz a pintura no ramo `!res.ok`. Com a promessa **rejeitando**, o
   * `await` estourava e o `setPatients(before)` **nunca rodava** — então o
   * cartão ficava na coluna errada, sem toast nenhum, e quem clicou concluía que
   * o paciente tinha mudado de estágio. É o modo de falha mais caro da família,
   * porque não parece falha.
   *
   * 🔴 **A decisão: a pintura VOLTA.** Ela é contra o reflexo da classe de
   * leitura (que só avisa e manda tentar de novo) e tem precedente medido nesta
   * casa — a `CONSENTIMENTO_SEM_CONFIRMACAO` escolheu exatamente isto e escreveu
   * o porquê: *"o valor de repouso é o único para o qual existe evidência"*.
   * Manter a pintura otimista seria afirmar um desfecho que ninguém observou; o
   * valor antigo, ao menos, foi observado.
   */
  it("🔴 na rejeição o cartão VOLTA para a coluna de origem", async () => {
    const r = await bancada("movePatientStage", { tipo: "rejeita" });
    await montarMoverPaciente();

    const colunaDeOrigem = () =>
      document.querySelector('section[aria-label^="Coluna Novos"]')?.getAttribute("aria-label") ?? "";

    /* ÂNCORA: se o cartão não começa em "Novos, 1 pacientes", o montador não
       montou o que este caso diz medir e a asserção final não significa nada. */
    expect(colunaDeOrigem()).toContain("1 pacientes");

    fireEvent.click(screen.getByRole("menuitem", { name: "Em acompanhamento" }));
    await waitFor(() => expect(r.toasts.length).toBeGreaterThan(0));

    expect(
      colunaDeOrigem(),
      "o cartão ficou na coluna nova depois de uma chamada que não respondeu — a tela afirma o que não sabe",
    ).toContain("1 pacientes");
  });
});

describe("o anexo de registro não pode engolir o sinal do framework", () => {
  /**
   * ☠️ O `submit()` DO ANEXO TINHA UM `catch` LARGO — e ele é a armadilha que a
   * fatia 4b já pagou no `recorder.tsx`.
   *
   * `requireAppContext()` manda quem perdeu a sessão para o login, e o
   * `redirect()` do Next sinaliza **por exceção**. Um `catch (err)` em volta da
   * chamada de action engole esse sinal e o troca por um toast de rede — quem
   * está com o paciente na frente lê *"verifique a conexão"* numa **tela morta**,
   * em vez de ir para o login. O docblock do helper chama isso de pior que os 63
   * defeitos, porque criaria um defeito novo em cada lugar onde fosse copiado.
   *
   * 🔴 A propriedade: **o sinal do framework ATRAVESSA o handler.** Ela é
   * afirmada sobre o comportamento (a promessa do gesto rejeita com o sinal
   * intacto), nunca sobre a forma do `try` — que é o que a regra permanente
   * proíbe travar.
   */
  it("🔴 o NEXT_REDIRECT de uma sessão morta não vira toast de rede", async () => {
    const r = await bancada("presignImportedUpload", { tipo: "sucesso" });
    await montarAnexarRegistro();

    /* O sinal, com o digest LIDO do pacote instalado (`next@16.2.12`) — não
       escrito de memória, que é como a B449 nasceu. */
    const sinal = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/entrar;307;",
    });
    const mod = await import("@/lib/actions/imported-records");
    vi.spyOn(mod, "presignImportedUpload").mockImplementation(async () => {
      r.chamadas.push("presignImportedUpload");
      throw sinal;
    });

    /*
     * ☠️ A CAPTURA É NO PROCESSO, NÃO NA `window` — e a primeira versão errava.
     *
     * Um `window.addEventListener("unhandledrejection")` com `preventDefault()`
     * não impede o vitest de contabilizar a rejeição: ela subia como *"1 error"*
     * e derrubava o `exit code` da suíte inteira com 1689 casos verdes. Trocar
     * pelo `process` também **fortalece** o caso: em vez de só afirmar que o
     * sinal não virou texto, dá para afirmar que ele **escapou intacto**, que é
     * a propriedade de verdade (é assim que o Next leva a pessoa ao login).
     */
    const anteriores = process.listeners("unhandledRejection");
    process.removeAllListeners("unhandledRejection");
    const escaparam: unknown[] = [];
    process.on("unhandledRejection", (motivo) => escaparam.push(motivo));

    fireEvent.click(screen.getByRole("button", { name: /^anexar registro$/i }));
    await waitFor(() => expect(r.chamadas).toContain("presignImportedUpload"));
    await new Promise((resolver) => setTimeout(resolver, 50));

    process.removeAllListeners("unhandledRejection");
    for (const ouvinte of anteriores) process.on("unhandledRejection", ouvinte);

    /* 1. O sinal ATRAVESSOU o handler — é o que leva a sessão morta ao login. */
    const digests = escaparam.map((e) => (e as { digest?: unknown } | null)?.digest);
    expect(
      digests,
      "o sinal do framework não saiu do handler: alguém o engoliu e a sessão morta fica na tela",
    ).toContain("NEXT_REDIRECT;replace;/entrar;307;");

    /* 2. E não virou mensagem na tela: quem o engole troca a ida ao login por um
          conselho falso sobre a conexão. */
    expect(
      mensagens(r),
      "o sinal de redirecionamento virou texto na tela — a sessão morta não vai ao login",
    ).not.toContain("conexão");
    expect(
      r.reportados,
      "o sinal do framework foi reportado como janela sem resposta — ele não é uma",
    ).toHaveLength(0);
  });
});
