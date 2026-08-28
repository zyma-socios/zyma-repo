// @vitest-environment node
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * O QUARTO META DA **B446** — *"toda superfície que alcança uma server action
 * tem DONO: ou uma grade de família a exercita, ou ela está na fila com a fatia
 * que a leva"*. Fatia 3.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ELE EXISTE — OS TRÊS METAS DE HOJE NÃO O SUBSTITUEM
 *
 * As grades de família já têm META próprio, e cada um deles é **fechado na sua
 * família**: o da emissão chaveia em `issueDocument`
 * (`emissao-superficie-responde.test.tsx`), o do download na substring
 * `getDocumentUrl` (`download-superficie-responde.test.tsx`), o da assinatura
 * em `@/lib/actions/signature`, o da exportação em `clinical-export` e
 * `whatsapp-consent`. **Uma superfície nova de OUTRA família é invisível aos
 * quatro** — nasce sem trava, sem dono e sem ninguém para notar.
 *
 * ⚠️ A coluna de remediação da B446 chegou a afirmar que os METAs do sprint 3 já
 * cobriam o helper. **Não cobrem** — foi corrigido em 28/08/2026, e este arquivo
 * é a consequência. Ele não substitui grade nenhuma: ele responde a pergunta
 * que nenhuma delas responde, que é *"quem mais existe?"*.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A PROPRIEDADE — E ELA NÃO É A FORMA DO CONSERTO
 *
 * Regra permanente do `AGENTS.md` (*trava escrita em resposta a um achado prova
 * a PROPRIEDADE, nunca a forma do conserto*, com lastro de sete episódios
 * medidos entre B437 e B438): **nada aqui pergunta como o call-site é escrito.**
 *
 * ⛔ Este arquivo NÃO varre `try`, NÃO varre `catch`, NÃO varre `finally`, NÃO
 * exige o nome `chamarAction` e NÃO liga `no-misused-promises`. Quatro razões,
 * todas medidas antes de escrever a primeira linha:
 *
 *  1. **Já foi avaliado e RECUSADO nesta base.** O `check-audit-actions.mjs`
 *     (B368, `docs/BUGS.md`) morreu com o veredito *"cobre grafia, não
 *     comportamento… trocando manutenção real por confiança falsa"*, e o
 *     `AGENTS.md` diz para não o repropor.
 *  2. **Reprovaria os próprios consertos-modelo.** `documents-panel.tsx:197`
 *     **não tem `finally`** e está certo — não tem trava nenhuma para soltar. E
 *     `clinic-export-card.tsx` tem um `catch` local **mudo de propósito** no
 *     polling, com a razão escrita no arquivo.
 *  3. **Citaria o conserto.** O `AGENTS.md` nomeia esse sintoma: *"se ela nomeia
 *     a função, o arquivo ou a frase que você acabou de escrever, ela guarda o
 *     seu conserto, não a propriedade"*.
 *  4. **A segunda forma do defeito passaria por baixo** — os
 *     `startTransition(async …)`, em que a rejeição não deixa botão preso:
 *     derruba a raiz. Uma varredura de `try`/`catch` os aprovaria calados.
 *
 * A propriedade que sobra, e que este arquivo afirma, é de **INVENTÁRIO**:
 *
 *     varredura === COBERTAS ∪ PENDENTES     e     COBERTAS ∩ PENDENTES === ∅
 *
 * Nenhum dos três conjuntos afere uma linha de código de conserto. O que a
 * equação garante é que **superfície nova não nasce muda em silêncio**: ela cai
 * fora dos dois conjuntos e este arquivo fica vermelho no mesmo commit.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 `COBERTAS` NÃO É LISTA ESCRITA À MÃO — E ISSO É O CORAÇÃO DO DESENHO
 *
 * Se "coberta" quisesse dizer *"alguém a listou aqui"*, este META viraria a
 * lista de tarefas que ele deveria substituir: bastaria escrever o nome do
 * arquivo para calar a trava, sem grade nenhuma do outro lado.
 *
 * Então `COBERTAS` é **derivada**: é a união dos campos `arquivo` das tabelas
 * `SUPERFICIES` das quatro grades de família — o MESMO array que cada grade
 * itera para montar e clicar. Entrar em `COBERTAS` exige editar a tabela de uma
 * grade, e a grade então **monta e clica** aquela entrada (e o META dela cobra
 * que o arquivo importe a action da família). Não há como se declarar coberto
 * sem alguém do outro lado exercitando o arquivo.
 *
 * ⚠️ **A leitura é TEXTUAL, e é uma escolha, não um descuido.** A alternativa
 * era extrair as tabelas para módulos compartilhados (`test/superficies/*.ts`) e
 * importá-las aqui. Foi **recusada** — a justificativa completa está em
 * "A DECISÃO SOBRE EXTRAIR AS TABELAS", abaixo.
 *
 * ⚠️ **A leitura textual falha para o lado seguro.** Se o extrator parar de
 * enxergar as entradas de uma grade, o arquivo coberto sai de `COBERTAS`, não
 * entra em `PENDENTES` e a equação fica **vermelha**. O modo de falhar perigoso
 * — inventar cobertura — exigiria escrever `arquivo: "…"` dentro do bloco
 * `SUPERFICIES` de uma grade, que é exatamente o gesto que a grade cobra.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A DECISÃO SOBRE EXTRAIR AS TABELAS (e por que ela não foi tomada)
 *
 * O desenho **proibiu** mexer nas duas grades de documents (*"mexer em META
 * verde para criar META novo é trocar risco conhecido por risco novo"*) e
 * **permitiu** extrair as duas novas (assinatura, exportação). Extrair as duas
 * permitidas foi avaliado e recusado por três medidas:
 *
 *  1. **Compraria pouco.** Das SEIS entradas de `COBERTAS`, a extração tornaria
 *     estruturais quatro (`signature-panel`, `export-record-button`,
 *     `clinic-export-card`, `whatsapp-consent-toggle`) e deixaria duas
 *     (`documents-panel`, `documents-list`) como literais — porque as grades
 *     donas delas são intocáveis. O resultado seria um **híbrido**: dois
 *     caminhos de verdade para a mesma pergunta, com o mais fraco mandando no
 *     resultado. Uniforme e textual é mais fácil de auditar que meio e meio.
 *  2. **Custaria caro.** As tabelas não são dados: cada linha carrega
 *     `montar()`/`clicar()` que fecham sobre `screen`, `fireEvent`, os
 *     montadores locais e — no caso da assinatura — sobre módulos que a grade
 *     `vi.mock`a. Mover a tabela move tudo isso para um módulo que passa a
 *     depender do registro de mocks do arquivo que o importa. É acoplamento
 *     sutil dentro de duas suítes verdes.
 *  3. **O que a extração compraria, a âncora de montagem compra sem tocar em
 *     nada.** Ver o caso `ÂNCORA: toda coberta é MONTADA pela grade que a
 *     lista`: ele exige que a grade tenha um `import("@/…")` do arquivo, o que
 *     é o mesmo *"existe grade que monta este arquivo"* — e vale para as
 *     QUATRO grades, inclusive as duas que não podem ser tocadas.
 *
 * ⛔ Como nenhuma grade foi tocada, não há regressão a provar: os três METAs
 * antigos rodam sobre bytes idênticos aos de antes desta fatia.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ FUROS DECLARADOS — o `AGENTS.md` exige de toda trava por varredura que eles
 * sejam declarados **no primeiro dia** (`check-fuso.mjs` declara seis no próprio
 * script). Cada número abaixo foi **medido no HEAD de hoje**, não estimado.
 *
 *  1. **Casa a DECLARAÇÃO DE IMPORT de `@/lib/actions/…`.** Superfície que
 *     alcançasse uma action por reexport, por `import()` com string montada ou
 *     por import de namespace/default seria invisível. **Medido hoje: 0, 0 e
 *     0** — ninguém cita `@/lib/actions/` sem declaração de import, não há
 *     `import()` com especificador não-literal no escopo, e não há um único
 *     reexport de action em todo o `apps/web`. O furo é real e está vazio; o
 *     dia em que deixar de estar, esta trava não avisa.
 *  2. **O escopo é `apps/web/{app,components}`.** DOIS arquivos importam action
 *     de fora dele — `lib/actions/onboarding.ts` e `lib/assistant/executores.ts`
 *     — e ficam de fora **de propósito**: nenhum dos dois é superfície de
 *     gesto (um é action chamando action, o outro é o executor de ferramentas
 *     do assistente). Alargar o escopo para `lib/` traria ruído sem trazer
 *     clique nenhum.
 *  3. **Prova que o arquivo tem DONO, não que a grade seja BOA.** Uma grade que
 *     monte o arquivo e clique num botão irrelevante satisfaz este META. A
 *     qualidade de cada grade é responsabilidade dela — e cada uma tem as suas
 *     próprias âncoras de instrumento para isso. Este arquivo é um censo.
 *  4. **O discriminador é `"use client"` ∪ `on(Click|Submit)=`.** Componente de
 *     cliente **sem** a diretiva que chamasse action de um `useEffect` ou de um
 *     `onCheckedChange` escaparia. ⚠️ O risco não é teórico: o
 *     `whatsapp-consent-toggle` é hoje o **único** dos 51 que entra só pela
 *     diretiva (`onClick`/`onSubmit` = 0 nele), então `onClick` sozinho **não
 *     bastava**. O caso `ÂNCORA: quem o discriminador descartou não tem gesto`
 *     guarda o furo por proxy: ele reprova se algum descartado passar a exibir
 *     handler ou hook de cliente.
 *  5. **Não afere COPY nem forma do conserto.** Nem a frase que o médico lê, nem
 *     `try`, nem `catch`, nem `finally`, nem o nome do helper. Ver acima.
 *
 * ⚠️ **Sem tag `@spec:`** — a SPEC não tem acceptance criterion para esta
 * janela, e tag apontando para criterion de outro assunto é cobertura falsa
 * (**B424**).
 */

/* ═══════════════════════ O ESCOPO E O DISCRIMINADOR ═══════════════════════ */

/** `apps/web`. As duas pastas varridas são filhas dela. */
const RAIZ = resolve(__dirname, "..");

/** Onde mora superfície. Furo declarado nº 2. */
const PASTAS_VARRIDAS = ["app", "components"] as const;

/**
 * A DECLARAÇÃO DE IMPORT, e não o nome solto: menção em comentário ou em
 * docblock não é call-site, e esta base tem arquivos que citam action em prosa.
 * Furo declarado nº 1.
 */
const IMPORTA_ACTION = /import\s*(?:type\s*)?\{[^}]*\}\s*from\s*"@\/lib\/actions\//;

/** Abre com a diretiva de cliente. */
const DIRETIVA_DE_CLIENTE = /^["']use client["']/;

/** Liga um gesto do médico a alguma coisa. Furo declarado nº 4. */
const GESTO = /\bon(?:Click|Submit)=/;

/** Handler JSX de qualquer nome — o proxy que guarda o furo nº 4. */
const QUALQUER_HANDLER = /\bon[A-Z]\w*=/;

/** Hook que só existe em componente de cliente — o outro proxy do furo nº 4. */
const HOOK_DE_CLIENTE = /\buse(?:State|Effect|Transition|Optimistic|Callback|Router)\b/;

interface Arquivo {
  /** Caminho relativo a `apps/web`, sempre com `/`. */
  arquivo: string;
  fonte: string;
}

function varrerPasta(dir: string, achados: Arquivo[] = []): Arquivo[] {
  if (!existsSync(dir)) return achados;
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    const caminho = join(dir, entrada.name);
    if (entrada.isDirectory()) {
      if (["node_modules", ".next", "test", ".turbo"].includes(entrada.name)) continue;
      varrerPasta(caminho, achados);
    } else if (/\.tsx?$/.test(entrada.name) && !/\.test\.tsx?$/.test(entrada.name)) {
      achados.push({
        arquivo: relative(RAIZ, caminho).split("\\").join("/"),
        fonte: readFileSync(caminho, "utf8"),
      });
    }
  }
  return achados;
}

const NO_ESCOPO: Arquivo[] = PASTAS_VARRIDAS.flatMap((p) => varrerPasta(join(RAIZ, p)));
const IMPORTAM_ACTION = NO_ESCOPO.filter((a) => IMPORTA_ACTION.test(a.fonte));
const ehSuperficie = (a: Arquivo) =>
  DIRETIVA_DE_CLIENTE.test(a.fonte.trimStart()) || GESTO.test(a.fonte);

/** ☠️ O DOMÍNIO. É sobre ELE que a equação afirma. */
const VARREDURA = new Set(IMPORTAM_ACTION.filter(ehSuperficie).map((a) => a.arquivo));

/** Importam action mas o discriminador descartou — o guarda do furo nº 4. */
const DESCARTADOS = IMPORTAM_ACTION.filter((a) => !ehSuperficie(a));

/* ═════════════════════ COBERTAS — DERIVADA DAS GRADES ═════════════════════ */

/**
 * As grades de família de hoje. ⚠️ Esta lista É escrita à mão, e é a única que
 * pode ser: ela nomeia INSTRUMENTOS, não superfícies cobertas. Grade nova que
 * não entre aqui não afrouxa nada — as superfícies dela continuam cobradas em
 * `PENDENTES`, e o arquivo fica vermelho até alguém reconciliar.
 */
const GRADES = [
  "assinatura-superficie-responde.test.tsx",
  "exportacao-e-consentimento-responde.test.tsx",
  "emissao-superficie-responde.test.tsx",
  "download-superficie-responde.test.tsx",
] as const;

const escaparParaRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Lê o bloco `const SUPERFICIES: … = [ … ];` de uma grade e devolve os
 * `arquivo` dela.
 *
 * ⚠️ Recorta o BLOCO antes de casar `arquivo:` — sem isso, um `arquivo:` que
 * aparecesse em qualquer outro objeto da grade (o `achados.push` das varreduras
 * delas usa esse mesmo nome de campo) entraria em `COBERTAS` de graça.
 */
function tabelaDaGrade(nomeDoArquivo: string): { arquivos: string[]; fonte: string } {
  const caminho = resolve(__dirname, nomeDoArquivo);
  const fonte = readFileSync(caminho, "utf8");
  const inicio = fonte.indexOf("const SUPERFICIES");
  const fim = inicio < 0 ? -1 : fonte.indexOf("\n];", inicio);
  const bloco = fim < 0 ? "" : fonte.slice(inicio, fim + 3);
  const arquivos = [...bloco.matchAll(/\barquivo:\s*"([^"]+)"/g)].map((m) => m[1]!);
  return { arquivos: [...new Set(arquivos)], fonte };
}

const TABELAS = new Map(GRADES.map((g) => [g, tabelaDaGrade(g)]));

/** ☠️ Coberta = *"existe grade que monta este arquivo e clica nele"*. */
const COBERTAS = new Set([...TABELAS.values()].flatMap((t) => t.arquivos));

/* ══════════════════════════ PENDENTES — A FILA ══════════════════════════ */

/**
 * A FILA, com a fatia que leva cada uma. Literal de propósito: é uma promessa
 * de trabalho, e promessa não se deriva do código — se derivasse, apagar a
 * promessa seria apagar a dívida.
 *
 * ⚠️ O rótulo da fatia é ROTEAMENTO, não compromisso de ordem: nenhum caso deste
 * arquivo afirma sobre ele além de exigir que não esteja em branco. Rótulo
 * errado custa uma correção de texto; entrada FALTANDO custa vermelho, que é
 * como tem de ser.
 */
const PENDENTES: Record<string, string> = {
  /* ── fatia 4 — o ENCONTRO (scribe) ── */
  "components/scribe/addendum-panel.tsx": "fatia 4 — encontro",
  "components/scribe/anamnese-dialog.tsx": "fatia 4 — encontro",
  "components/scribe/cancel-encounter-dialog.tsx": "fatia 4 — encontro",
  "components/scribe/consent-gate.tsx": "fatia 4 — encontro",
  "components/scribe/new-encounter.tsx": "fatia 4 — encontro",
  "components/scribe/recorder.tsx": "fatia 4 — encontro",
  "components/scribe/review-client.tsx": "fatia 4 — encontro",
  "components/scribe/session-client.tsx": "fatia 4 — encontro",
  "components/scribe/share-access.tsx": "fatia 4 — encontro",
  "components/scribe/share-dialog.tsx": "fatia 4 — encontro",

  /* ── fatia 5 — o PACIENTE (cadastro, importação, ficha) ── */
  "components/dashboard/patients/board.tsx": "fatia 5 — paciente",
  "components/dashboard/patients/edit-patient-form.tsx": "fatia 5 — paciente",
  "components/dashboard/patients/import-wizard.tsx": "fatia 5 — paciente",
  "components/dashboard/patients/new-patient-dialog.tsx": "fatia 5 — paciente",
  "components/dashboard/patients/stage-dialogs.tsx": "fatia 5 — paciente",
  "components/pacientes/imported-record-review.tsx": "fatia 5 — paciente",
  "components/pacientes/imported-record-viewer.tsx": "fatia 5 — paciente",
  "components/pacientes/imported-records-section.tsx": "fatia 5 — paciente",
  "components/pacientes/patient-actions-menu.tsx": "fatia 5 — paciente",

  /* ── fatia 6 — a AGENDA ── */
  "components/agenda/agenda-client.tsx": "fatia 6 — agenda",
  "components/agenda/appointment-dialog.tsx": "fatia 6 — agenda",
  "components/agenda/connect-calendar.tsx": "fatia 6 — agenda",

  /* ── fatia 7 — DINHEIRO E ESTOQUE ── */
  "components/estoque/estoque-client.tsx": "fatia 7 — financeiro e estoque",
  "components/financeiro/finance-settings.tsx": "fatia 7 — financeiro e estoque",
  "components/financeiro/finance-tabs.tsx": "fatia 7 — financeiro e estoque",
  "components/financeiro/ledger-list.tsx": "fatia 7 — financeiro e estoque",
  "components/financeiro/transaction-dialogs.tsx": "fatia 7 — financeiro e estoque",

  /* ── fatia 8 — CONTA, PLANO E EQUIPE (a família que cobra cartão) ── */
  "components/ajustes/anamnese-templates.tsx": "fatia 8 — conta, plano e equipe",
  "components/ajustes/cancel-dialog.tsx": "fatia 8 — conta, plano e equipe",
  "components/ajustes/note-templates.tsx": "fatia 8 — conta, plano e equipe",
  "components/ajustes/plan-change-dialog.tsx": "fatia 8 — conta, plano e equipe",
  "components/ajustes/pricing-card.tsx": "fatia 8 — conta, plano e equipe",
  "components/ajustes/profile-client.tsx": "fatia 8 — conta, plano e equipe",
  "components/ajustes/subscription-manager.tsx": "fatia 8 — conta, plano e equipe",
  "components/ajustes/team-client.tsx": "fatia 8 — conta, plano e equipe",
  "components/auth/accept-invitation-actions.tsx": "fatia 8 — conta, plano e equipe",
  "components/legal/terms-gate.tsx": "fatia 8 — conta, plano e equipe",

  /* ── fatia 9 — ENTRADA E APOIO (onboarding, shell, suporte, assistente) ── */
  "app/(onboarding)/onboarding/page.tsx": "fatia 9 — entrada e apoio",
  "components/ajuda/restore-first-steps.tsx": "fatia 9 — entrada e apoio",
  "components/assistant/proposta-card.tsx": "fatia 9 — entrada e apoio",
  "components/dashboard/app-shell.tsx": "fatia 9 — entrada e apoio",
  "components/dashboard/first-steps.tsx": "fatia 9 — entrada e apoio",
  "components/dashboard/quick-links.tsx": "fatia 9 — entrada e apoio",
  "components/suporte/new-ticket-dialog.tsx": "fatia 9 — entrada e apoio",
  "components/suporte/ticket-thread.tsx": "fatia 9 — entrada e apoio",
};

const NA_FILA = new Set(Object.keys(PENDENTES));

/* ═══════════════════════════════ OS CASOS ═══════════════════════════════ */

describe("toda superfície de action tem dono", () => {
  /**
   * ☠️ ÂNCORAS ANTES DA EQUAÇÃO — SEM ELAS O META PASSA POR VÁCUO.
   *
   * `A === B` com `A` e `B` vazios é verde. Varredura que não acha nada (pasta
   * renomeada, regex quebrada, `readdirSync` mudando de forma) aprovaria o
   * repositório inteiro em silêncio, e é assim que trava por varredura morre:
   * verde, calada e inútil. Cada conjunto ganha o seu piso.
   */
  it("ÂNCORA: a varredura enxerga arquivo, import e superfície — nenhum conjunto está vazio", () => {
    expect(NO_ESCOPO.length, "nenhum .ts(x) em app|components? o caminho quebrou").toBeGreaterThan(
      0,
    );
    expect(
      IMPORTAM_ACTION.length,
      "ninguém importa action? a regex de import quebrou",
    ).toBeGreaterThan(0);
    expect(VARREDURA.size, "nenhuma superfície? o discriminador quebrou").toBeGreaterThan(0);
  });

  it("ÂNCORA: COBERTAS vem das grades, e nenhuma grade contribui com zero", () => {
    for (const grade of GRADES) {
      const tabela = TABELAS.get(grade)!;
      expect(
        tabela.arquivos.length,
        `a grade ${grade} não rendeu entrada nenhuma — o extrator do bloco SUPERFICIES quebrou`,
      ).toBeGreaterThan(0);
    }
    expect(COBERTAS.size, "COBERTAS vazia passaria por vácuo").toBeGreaterThan(0);
  });

  /**
   * ☠️ O CASO QUE IMPEDE `COBERTAS` DE VIRAR LISTA DE DESEJOS.
   *
   * *"Coberta"* tem de significar **existe grade que monta este arquivo**, e não
   * *"alguém escreveu o nome dele"*. Sem este caso, mover uma superfície de
   * `PENDENTES` para a tabela de uma grade — sem montá-la — apagaria a dívida
   * de graça, e o quarto META viraria a lista de tarefas que ele substitui.
   *
   * ⚠️ Casa o especificador do `import()` **tolerando quebra de linha**: medido
   * antes de assertar, porque o montador do `whatsapp-consent-toggle` quebra a
   * linha dentro do parêntese e um `includes` simples o dava por não montado.
   */
  it("🔴 ÂNCORA: toda coberta é MONTADA pela grade que a lista", () => {
    const semMontagem: string[] = [];
    for (const [grade, tabela] of TABELAS) {
      for (const arquivo of tabela.arquivos) {
        const especificador = `@/${arquivo.replace(/\.tsx?$/, "")}`;
        const monta = new RegExp(
          `import\\(\\s*["'\`]${escaparParaRegex(especificador)}["'\`]\\s*\\)`,
        );
        if (!monta.test(tabela.fonte)) semMontagem.push(`${grade} → ${arquivo}`);
      }
    }
    expect(
      semMontagem,
      "entrada de tabela sem `import(\"@/…\")` na grade: alguém se declarou coberto sem montar nada",
    ).toEqual([]);
  });

  it("ÂNCORA: a fila não está vazia e toda entrada dela diz qual fatia a leva", () => {
    expect(NA_FILA.size, "fila vazia passaria por vácuo").toBeGreaterThan(0);
    const semFatia = Object.entries(PENDENTES)
      .filter(([, fatia]) => fatia.trim().length === 0)
      .map(([arquivo]) => arquivo);
    expect(semFatia, "pendente sem fatia é dívida sem dono").toEqual([]);
  });

  /**
   * ⚠️ O GUARDA DO FURO nº 4, POR PROXY.
   *
   * O discriminador é `"use client"` ∪ `on(Click|Submit)=`. Ele descarta hoje
   * SETE arquivos, todos `page.tsx` de servidor. A propriedade que os mantém
   * descartáveis não é *"serem page.tsx"* — é **não terem gesto nenhum**: nem
   * handler JSX de qualquer nome, nem hook que só roda no cliente.
   *
   * ⛔ Este caso NÃO fecha o furo: um componente de cliente sem a diretiva que
   * chame action de um `onCheckedChange` casaria `QUALQUER_HANDLER` e ficaria
   * vermelho — que é o aviso —, mas um que a chame de um efeito com nome de hook
   * fora da lista ainda escaparia. Ele encurta o furo e o torna barulhento.
   */
  it("🔴 ÂNCORA: quem o discriminador descartou não tem gesto nem hook de cliente", () => {
    const suspeitos = DESCARTADOS.filter(
      (a) => QUALQUER_HANDLER.test(a.fonte) || HOOK_DE_CLIENTE.test(a.fonte),
    ).map((a) => a.arquivo);
    expect(
      suspeitos,
      "arquivo descartado pelo discriminador tem cara de cliente — o discriminador precisa crescer",
    ).toEqual([]);
  });

  /* ═══════════════════════════ A EQUAÇÃO ═══════════════════════════ */

  /**
   * ☠️ Os dois conjuntos são EXCLUDENTES. Sem este caso, uma superfície poderia
   * estar nos dois e a união ainda bateria com a varredura — a dívida ficaria
   * escrita depois de paga, e a fila deixaria de dizer o que falta.
   */
  it("🔴 COBERTAS ∩ PENDENTES === ∅ — ninguém é coberto e devido ao mesmo tempo", () => {
    const nosDois = [...COBERTAS].filter((a) => NA_FILA.has(a)).sort();
    expect(
      nosDois,
      "superfície coberta por grade que continua na fila: a fila mente sobre o que falta",
    ).toEqual([]);
  });

  /**
   * ☠️ A PROPRIEDADE INTEIRA, NAS DUAS DIREÇÕES.
   *
   *   • `semDono`   — está no código e em nenhum dos dois conjuntos. É a
   *     superfície NOVA que nasceria muda sem ninguém perceber, e é o motivo de
   *     este arquivo existir.
   *   • `fantasmas` — está num dos conjuntos e não está no código. É a entrada
   *     que envelheceu: arquivo apagado, renomeado, ou que deixou de importar
   *     action. Sem esta metade, a fila incharia de dívida imaginária e o
   *     "coberto" apontaria para o vazio.
   */
  it("🔴 varredura === COBERTAS ∪ PENDENTES — nenhuma superfície sem dono, nenhum dono sem superfície", () => {
    const uniao = new Set([...COBERTAS, ...NA_FILA]);

    const semDono = [...VARREDURA].filter((a) => !uniao.has(a)).sort();
    expect(
      semDono,
      "superfície que alcança action e não tem dono: ou entra numa grade, ou entra em PENDENTES com a fatia que a leva",
    ).toEqual([]);

    const fantasmas = [...uniao].filter((a) => !VARREDURA.has(a)).sort();
    expect(
      fantasmas,
      "entrada de COBERTAS/PENDENTES que não é mais superfície: some do código, some daqui",
    ).toEqual([]);

    /* A equação literal, depois dos dois diagnósticos que a explicam. */
    expect([...VARREDURA].sort()).toEqual([...uniao].sort());
  });
});
