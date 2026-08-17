#!/usr/bin/env node
/**
 * TRAVA DE FUSO — nenhuma aritmética de fuso escrita à mão (D77, critério 8 do
 * sprint 2 da SPEC-PRE-PENTEST).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ELA IMPEDE, E POR QUE UMA TRAVA E NÃO UM COMENTÁRIO
 *
 * A D77 mandou migrar tudo para `date-fns-tz` e "não sobrar aritmética de fuso
 * à mão em lugar nenhum". Migrar é fácil; o difícil é continuar migrado. Antes
 * desta trava o repositório tinha o offset `-03:00` escrito à mão em DOIS
 * lugares — e cada um deles carregava um comentário prometendo ser "o ponto
 * único a mudar se o horário de verão voltar". Comentário não segura padrão;
 * foi a lição do B72 nesta base.
 *
 * Os quatro padrões proibidos, cada um com o defeito real que ele produziu:
 *
 *   1. `getTimezoneOffset(` — o fuso do NAVEGADOR. Foi o **B54**: o editor de
 *      avisos convertia por ele e a tabela ao lado formatava em São Paulo fixo,
 *      então um operador fora do Brasil digitava 14h e lia outro horário na
 *      linha de baixo;
 *   2. offset somado em milissegundos (`3 * 60 * 60 * 1000`) — o mesmo erro
 *      travestido de aritmética;
 *   3. `Date.UTC(` COM componente de hora — era o `saoPauloMonthStartUtc`,
 *      que somava 3h ao dia 1 e errava por uma hora em qualquer data anterior
 *      a 2019, quando o Brasil ainda tinha horário de verão;
 *   4. offset literal dentro de string de data (`...T23:59:59-03:00`) — era o
 *      `coupon-editor`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ A ALLOWLIST É NOMEADA, ARQUIVO A ARQUIVO, COM MOTIVO
 *
 * Exceção sem motivo escrito vira exceção que ninguém revisa. Cada entrada
 * abaixo diz POR QUE aquele arquivo pode o que os outros não podem — e a régua
 * para entrar é estreita: ou o arquivo JÁ usa o banco de fusos do runtime
 * (`Intl` com `timeZone`, que é exatamente o que a D77 quer), ou o `Date.UTC`
 * dali só monta um instante para ser FORMATADO e descartado.
 *
 * ☠️ "Parece formatação e é comparação" é justamente o que o B352 era. Antes de
 * acrescentar uma linha aqui, confira se o valor construído é COMPARADO ou
 * GRAVADO em algum lugar — se for, não é exceção, é o próximo bug.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O QUE ESTA TRAVA NÃO É — MEDIDO, NÃO SUPOSTO (3ª rodada do `evaluator`)
 *
 * Ela cobre GRAFIA, e grafia é o que muda primeiro. Seis formas de grudar hora
 * fixa numa data passam por ela, todas produzindo o mesmo instante errado:
 *
 *     data.concat("T00:00:00.000Z")
 *     [data, "T00:00:00.000Z"].join("")
 *     `${data}T00:00:00.000` + "Z"
 *     data + SUFIXO        (com `const SUFIXO = "T00:…Z"`)  ← o refactor natural
 *     `${data}t00:00:00.000z`   (minúsculas)
 *     `${data}T${"00"}:00:00.000Z`
 *
 * Mais os dois já declarados nos padrões: `3 * 3600 * 1000` e o `Date.UTC(…, 3)`
 * casando qualquer argumento igual a 3.
 *
 * ⚠️ E A MIRA DELA FOI CALIBRADA ERRADO TRÊS VEZES neste mesmo sprint: offset em
 * ms deu 24 falsos positivos (duração ≠ offset), `Date.UTC` com hora deu 4
 * (fixture ≠ ancoragem), e o padrão do B355 primeiro deixou concatenação passar
 * e depois reprovou o NOME de um teste que citava o formato.
 *
 * A lição é sobre quem escreve: **eu miro a trava nas formas que já vi.** Então
 * ela é uma REDE PARA A FORMA ÓBVIA — vale por isso, e não mais que isso. Quem
 * guarda de verdade é prova de comportamento (teste que entra pela tela e
 * reprova na mutação), e é ela que existe nos pontos que importam.
 *
 * ⚠️ NÃO trate um verde daqui como "não há aritmética de fuso à mão". Trate como
 * "não há na forma que esta trava conhece".
 *
 * Uso: `node scripts/check-fuso.mjs` (roda no `lint` da raiz).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const VARRE = ["apps", "packages"];
const IGNORA = new Set(["node_modules", ".next", "dist", ".turbo", "coverage", "generated"]);
const EXTENSOES = [".ts", ".tsx", ".mts", ".mjs"];

/**
 * A allowlist. Chave = caminho relativo com `/`; valor = o motivo, que é lido
 * por quem for revisar e impresso quando alguém pede `--porque`.
 */
const PERMITIDOS = {
  "packages/contracts/src/fuso.ts":
    "É A FONTE ÚNICA de conversão (D77). Ela importa `date-fns-tz` e é o único " +
    "lugar do repositório autorizado a falar de fuso diretamente — os padrões " +
    "que ela cita aparecem em prosa, explicando o que foi removido.",

  "packages/core/src/time/sao-paulo.ts":
    "⚠️ NÃO É O FUSO DO DINHEIRO — é o fuso da CLÍNICA (`CLINIC_TIMEZONE`), " +
    "outro domínio, e está previsto virar coluna em `Clinic` quando houver " +
    "clínica fora de -03. Ele NÃO usa offset fixo: resolve tudo por " +
    "`Intl.DateTimeFormat` com a IANA time zone, inclusive histórico — que é " +
    "exatamente o que a D77 pede. O `Date.UTC` com hora ali dentro reconstrói " +
    "a parede já lida do `Intl` para calcular o offset real do instante, com " +
    "round-trip de validação. Trocá-lo por `date-fns-tz` seria mudança sem " +
    "ganho, no caminho clínico, fora do escopo deste sprint. " +
    "⚠️ ELE NÃO ESTAVA NO `inventario_do_fuso` DA SPEC — achado por esta trava " +
    "em 17/08/2026 e reportado no gate.",

  "packages/core/src/time/sao-paulo.test.ts":
    "Os testes do módulo acima. Um deles AFIRMA `-3 * 60 * 60 * 1000` como " +
    "resultado esperado de `zoneOffsetMs` — é asserção sobre o offset que a " +
    "biblioteca devolve, não aritmética construindo data.",

  "packages/core/src/time/clinic-date.ts":
    "Irmão do `sao-paulo.ts`, mesmo domínio (fuso da clínica) e mesma técnica " +
    "(`Intl` com `timeZone`). Entra pelo mesmo motivo.",

  "packages/contracts/src/coupon.test.ts":
    "Um caso afirma que o schema aceita `redeemBy` em ISO com Z **e** com " +
    "offset — é teste de TOLERÂNCIA DE ENTRADA, não gravação. O offset ali é o " +
    "dado hostil sob teste; tirá-lo apagaria a metade da prova.",

  "apps/web/lib/date-format.ts":
    "A porta única de formatação de data do `apps/web`, no fuso da CLÍNICA — " +
    "a invariante 9 do AGENTS.md aponta para cá, e a regra de ESLint do app " +
    "existe para forçar todo mundo a passar por ela. Formata e descarta.",
};

/** Os quatro padrões proibidos. `teste` recebe a linha e devolve boolean. */
const PROIBIDOS = [
  {
    nome: "getTimezoneOffset(",
    dica: "é o fuso do NAVEGADOR (B54). Use `paraCampoDataHora`/`deCampoDataHora` de `@repo/contracts`.",
    re: /getTimezoneOffset\s*\(/,
  },
  {
    nome: "offset de São Paulo somado em milissegundos",
    dica: "offset à mão erra quando a regra do país muda. Use os helpers de `@repo/contracts/fuso`.",
    /*
     * ⚠️ SÓ TRÊS HORAS, e a mira estreita foi CALIBRADA CONTRA O REPOSITÓRIO —
     * as duas versões anteriores desta regex mediram mal:
     *
     *   1. `\d+ * 60 * 60 * 1000` → 24 achados, TODOS legítimos:
     *      `24 * 60 * 60 * 1000` é um dia, `90 * 24 * ...` são noventa dias;
     *   2. `[23] * 60 * 60 * 1000` → ainda pegava `2 * 60 * 60 * 1000`, que
     *      neste repositório aparece como DURAÇÃO de duas horas (janela de SLA,
     *      cupom expirado "duas horas atrás").
     *
     * Sobrou o 3, que é o offset de São Paulo e não é duração de nada por aqui.
     * ⚠️ O CUSTO ESTÁ DECLARADO: um offset de DUAS horas escrito à mão (o que
     * São Paulo teve sob horário de verão até 2019) passa por esta trava. É o
     * preço de não gritar no legítimo — trava com falso positivo é trava que
     * alguém desliga na primeira semana, e aí não sobra nenhuma.
     */
    re: /\b3\s*\*\s*60\s*\*\s*60\s*\*\s*1000\b|\b10[_.]?800[_.]?000\b/,
  },
  {
    nome: "Date.UTC( ancorando a hora do offset de São Paulo",
    dica: "somar 3h ao dia 1 é o `saoPauloMonthStartUtc` antigo. Use `inicioDoDiaNoFusoDoNegocio`.",
    /*
     * ⚠️ SÓ QUANDO A HORA É LITERALMENTE `3`, e a distinção é o que separa esta
     * trava de um alarme inútil.
     *
     * O critério 8 da SPEC diz "`Date.UTC(` com componente de HORA". Aplicado
     * ao pé da letra, ele reprova 4 arquivos de teste que constroem instante de
     * fixture — `Date.UTC(2026, 7, 11, 14, 30)` é um carimbo às 14h30 UTC e não
     * tem nada a ver com fuso. Pôr esses arquivos na allowlist encheria a lista
     * de exceções sem defeito, e lista de exceção que ninguém lê é o mesmo que
     * não ter trava.
     *
     * O que o critério quer pegar é a ANCORAGEM: `Date.UTC(y, m-1, 1, 3)`, o
     * dia 1 deslocado pelo offset — que era exatamente o `saoPauloMonthStartUtc`
     * e é a forma que volta se alguém "otimizar" o helper novo.
     *
     * ⚠️ Desvio de leitura literal da SPEC, declarado no relatório do gate.
     */
    re: /Date\.UTC\s*\([^)]*,\s*3\s*[,)]/,
  },
  {
    nome: "offset literal em string de data",
    dica: "o `-03:00` escrito na string é o `coupon-editor` antigo. Use `fimDoDiaNoFusoDoNegocio`.",
    re: /\d{2}:\d{2}(:\d{2})?(\.\d+)?[-+]0[0-9]:\d{2}/,
  },
  {
    nome: "hora fixa colada numa data digitada (`${dia}T…Z`)",
    dica: "carimbar hora à mão numa data de campo é o B355. Use `inicioDoDiaNoFusoDoNegocio`/`fimDoDiaNoFusoDoNegocio`.",
    /*
     * ☠️ ESTE PADRÃO NASCEU EM 17/08/2026 PORQUE A TRAVA NÃO VIU O B355 — E FOI
     * AMPLIADO NO MESMO DIA PORQUE A PRIMEIRA VERSÃO DELE TAMBÉM ERA ESTREITA.
     *
     * `saldo-dialog.tsx` gravava `` `${data}T12:00:00.000Z` ``, e nenhum dos
     * quatro padrões anteriores casava: não tem offset literal (é `Z`), não tem
     * `Date.UTC`, não tem `getTimezoneOffset`. Resultado: informar o saldo de
     * HOJE entre 00:00 e 09:00 de São Paulo era recusado, nove horas por dia, e
     * a trava do sprint que existe para eliminar essa classe passou ao lado.
     *
     * ⚠️ E A PRIMEIRA CORREÇÃO MIROU SÓ O TEMPLATE LITERAL. O `evaluator`
     * (achado N3) mostrou que `data + "T00:00:00.000Z"` — **mesma semântica,
     * mesmo defeito, outra grafia** — passava reto. Ele mutou o `repasse-dialog`
     * e o `coupon-editor` assim, sem nenhum sinal.
     *
     * A lição, duas vezes seguidas: **eu escrevo a trava mirando as formas que
     * já vi.**
     *
     * ⚠️ E A TERCEIRA TENTATIVA TAMBÉM ERROU — para o outro lado. Mirar só o
     * sufixo (`"T00:00:00.000Z"` em qualquer lugar) reprovou o NOME de um teste
     * que legitimamente cita o formato esperado. Trava que grita no certo é
     * trava que alguém desliga, e essa lição já apareceu três vezes neste
     * mesmo arquivo.
     *
     * A mira que ficou é o ATO DE COLAR, não o texto: ou o sufixo vem dentro de
     * um template com interpolação, ou vem depois de um `+`. As duas são "estou
     * grudando uma hora fixa numa data"; nenhuma outra escrita é.
     *
     * ⚠️ Assim ficam livres, de propósito: data completa em fixture
     * (`"2026-08-01T00:00:00.000Z"`), nome de teste que cita o formato, e
     * asserção que compara contra o valor esperado.
     */
    re: /\$\{[^}]+\}T\d{2}:\d{2}(:\d{2})?(\.\d+)?Z|\+\s*["'`]T\d{2}:\d{2}(:\d{2})?(\.\d+)?Z["'`]/,
  },
];

function* arquivos(dir) {
  for (const nome of readdirSync(dir)) {
    if (IGNORA.has(nome)) continue;
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) {
      yield* arquivos(caminho);
      continue;
    }
    if (EXTENSOES.some((e) => nome.endsWith(e))) yield caminho;
  }
}

/**
 * Tira comentários de linha e de bloco antes de procurar.
 *
 * ⚠️ É A LIÇÃO DO B345: regex casa DENTRO de comentário, e foi assim que uma
 * trava desta base foi vencida sem ninguém notar. Aqui o efeito seria o
 * inverso e igualmente ruim — os docblocks deste sprint EXPLICAM os padrões
 * proibidos, então uma varredura ingênua reprovaria os arquivos consertados.
 */
function semComentarios(fonte) {
  return fonte
    .replace(/\/\*[\s\S]*?\*\//g, (bloco) => bloco.replace(/[^\n]/g, " "))
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, antes) => antes + " ".repeat(m.length - antes.length));
}

const achados = [];
for (const base of VARRE) {
  for (const caminho of arquivos(join(RAIZ, base))) {
    const rel = relative(RAIZ, caminho).split(sep).join("/");
    if (PERMITIDOS[rel]) continue;

    const linhas = semComentarios(readFileSync(caminho, "utf8")).split("\n");
    linhas.forEach((linha, i) => {
      for (const p of PROIBIDOS) {
        if (p.re.test(linha)) achados.push({ rel, linha: i + 1, padrao: p });
      }
    });
  }
}

if (process.argv.includes("--porque")) {
  console.log("\nAllowlist da trava de fuso — quem pode, e por quê:\n");
  for (const [arquivo, motivo] of Object.entries(PERMITIDOS)) {
    console.log(`  ${arquivo}\n    ${motivo}\n`);
  }
}

if (achados.length === 0) {
  console.log(
    `✓ fuso: nenhuma aritmética à mão em ${VARRE.join("/ e ")}/ ` +
      `(${Object.keys(PERMITIDOS).length} exceções nomeadas)`,
  );
  process.exit(0);
}

console.error(`\n✗ Aritmética de fuso à mão em ${achados.length} ponto(s):\n`);
for (const a of achados) {
  console.error(`  ${a.rel}:${a.linha}`);
  console.error(`    padrão: ${a.padrao.nome}`);
  console.error(`    ${a.padrao.dica}\n`);
}
console.error(
  "A conversão de fuso do projeto mora em `packages/contracts/src/fuso.ts` (D77).\n" +
    "Se este arquivo for exceção legítima, acrescente-o à allowlist deste script\n" +
    "COM O MOTIVO — e confira antes se o valor construído é comparado ou gravado:\n" +
    "\"parece formatação e é comparação\" é exatamente o que o B352 era.\n",
);
process.exit(1);
