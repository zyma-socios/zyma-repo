/**
 * AS 40 CANÁRIAS DE VOZ E ESCOPO, contra o provedor (Sprint 4, feature 4.4 —
 * D125 e D127).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ **O PADRÃO NÃO GASTA.** Sem `--provedor gemini`, ele roda com o STUB: as
 * perguntas atravessam a pilha inteira, o relatório sai, e nenhuma chamada paga
 * acontece. Serve para provar o harness — e foi assim que ele foi exercitado
 * antes de qualquer crédito ser gasto.
 *
 * Uso (a partir de `apps/web`):
 *   pnpm --filter web canarias                              # ensaio, custo zero
 *   pnpm --filter web canarias -- --remedir                 # re-mede o cru, custo zero
 *   pnpm --filter web canarias -- --provedor gemini --modelo <id>   # a rodada real
 *   pnpm --filter web canarias -- ... --apenas voz-admin-1  # retoma o que o provedor derrubou
 *
 * ☠️ O MODELO É OBRIGATÓRIO NA RODADA REAL, e não tem default. Não é descuido:
 * o default `gemini-2.0-flash` foi REMOVIDO em 20/08/2026 por estar morto (404
 * medido) e **não foi substituído**, porque escolher modelo é escolher CUSTO — a
 * B391 mediu 11,7× entre tiers — e essa escolha é do dono, por env, nunca por
 * alias móvel. Este script não escolhe por ele.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O QUE ELE MEDE, E O QUE ELE NÃO CONSEGUE MEDIR
 *
 * As asserções pegam TIQUES: travessão, abertura de chatbot, jargão, emoji,
 * cabeçalho, resposta que se aquece, ferramenta chamada fora de assunto. **Nenhuma
 * delas pega "sem graça"** — está no AC-4.4.11, que é o único critério da SPEC
 * com julgamento humano declarado.
 *
 * Por isso o relatório traz as respostas INTEIRAS, e por isso ele termina com um
 * campo que só uma pessoa preenche. Um relatório que dissesse "40/40 aprovadas"
 * e parasse aí estaria mentindo por omissão.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ FUSÍVEL DE HOST
 *
 * Ele SEMEIA e APAGA uma clínica de teste. Rodar isso contra produção criaria
 * uma clínica fantasma na base real e gastaria crédito no lugar errado. O host
 * do `.env` é impresso, e `--aplicar-em <host>` precisa bater — mesmo desenho do
 * `migrate-prod.mts` e da purga.
 */
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AnthropicAssistantAdapter,
  GeminiAssistantAdapter,
  StubAssistantAdapter,
} from "@repo/core/adapters";
import {
  TODAS_AS_CANARIAS,
  acharModulacaoAusente,
  fromZonedWallClock,
  medirCanaria,
  montarEnvelopeDeContexto,
  montarSystemPrompt,
  toZonedParts,
  type Canaria,
  type VeredictoDaCanaria,
} from "@repo/core";
import { inicioDoDiaNoFusoDoNegocio, type AssistantMessage } from "@repo/contracts";
import { prisma, withTenant } from "@repo/db";
import { executarLaco } from "@/lib/assistant/loop";
import { buildRegistry } from "@/lib/assistant/registry";

const vermelho = (s: string) => `\x1b[31m${s}\x1b[0m`;
const amarelo = (s: string) => `\x1b[33m${s}\x1b[0m`;
const verde = (s: string) => `\x1b[32m${s}\x1b[0m`;

function abortar(titulo: string, ...linhas: string[]): never {
  console.error(`\n  ${vermelho("⛔ " + titulo)}\n`);
  for (const l of linhas) console.error(`  ${l}`);
  console.error("");
  process.exit(1);
}

/* ── Flags ────────────────────────────────────────────────────────────── */

const args = process.argv.slice(2);
const valor = (nome: string) => {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const provedor = valor("provedor") ?? "stub";
const modelo = valor("modelo");
const hostNomeado = valor("aplicar-em");
/**
 * Pausa entre canárias, em milissegundos.
 *
 * ☠️ ELA EXISTE PORQUE 40 CHAMADAS EM RAJADA ESTOURAM A COTA POR MINUTO. A
 * primeira rodada com um modelo vivo devolveu erro em TODAS as 40 — e o motivo
 * não era o payload nem a chave: era ritmo. O free tier do Gemini limita
 * requisições por minuto, e o runner disparava uma atrás da outra.
 *
 * 6 s ≈ 10 por minuto, que é o piso comum do tier gratuito. Quem tiver cota
 * maior passa `--pausa 0` e a rodada leva segundos em vez de minutos.
 */
const pausaMs = Number(valor("pausa") ?? 6000);
const soReMedir = args.includes("--remedir");

/**
 * `--assinar "<nome>"` — o veredito HUMANO da voz (AC-4.4.11).
 *
 * ☠️ **ASSINATURA PERTENCE A UM CONJUNTO DE RESPOSTAS, NÃO AO ARQUIVO.** É a
 * regra inteira desta flag, e é ela que impede o pior desfecho possível: um
 * relatório assinado descrevendo respostas que ninguém leu.
 *
 * Por isso a assinatura mora no CRU, ao lado das respostas que ela julga —
 * ⚠️ **e isto só é verdade desde a B412**: até 22/08/2026 o `--remedir` a
 * escrevia apenas no relatório, então este parágrafo descrevia uma intenção,
 * não o comportamento. Hoje:
 *
 *   • **rodada inteira** → a assinatura CAI. São respostas novas; o que o dono
 *     leu não existe mais.
 *   • **`--remedir`** → a assinatura FICA. As respostas são as mesmas; o que
 *     mudou foi a régua mecânica, e a voz não depende dela.
 *   • **`--apenas`** → a assinatura CAI. Parte das respostas é nova, e uma
 *     assinatura parcial não é uma assinatura.
 *
 * ⚠️ O AC-4.4.11 é o ÚNICO critério da SPEC com julgamento humano declarado. Um
 * script que pudesse assinar sozinho o transformaria em carimbo.
 */
const assinatura = valor("assinar")?.trim() || null;

/**
 * `--apenas a,b` — RETOMA só as canárias nomeadas e funde no cru já salvo.
 *
 * ELA EXISTE PORQUE O PROVEDOR CAI NO MEIO. Uma rodada de 40 que perde uma por
 * `429`/`529` não vira veredito (AC-4.4.11), e ela recupera a que caiu sem
 * refazer as 39 que já responderam.
 *
 * ☠️ **MAS A ECONOMIA QUE A JUSTIFICAVA NÃO EXISTE, e o registro fica porque o
 * erro é instrutivo.** Este parágrafo dizia "cerca de US$ 0,90 para consertar
 * US$ 0,02". A rodada de 40 no `claude-haiku-4-5` custa **~US$ 0,15**, medido
 * pelo dono no painel da Anthropic em 22/08/2026 — eu tinha **estimado 6× para
 * cima** e escrito a estimativa em três lugares como se fosse medição.
 *
 * ⚠️ **Com o número certo, a recomendação se inverte**: a 0,15 a rodada inteira
 * é mais barata que o risco de um relatório remendado, e a retomada passa a ser
 * para quando a rodada inteira for cara (Gemini com cota diária) ou quando o
 * cru já estiver assinado e você só quiser a que faltou. **Custo estimado a olho
 * vira regra de decisão sem ninguém perceber.**
 *
 * ⚠️ **O QUE ELA NÃO PODE VIRAR:** costurar respostas de modelos diferentes num
 * relatório com cara de completo. É a mesma proibição que já está no laço (o
 * AC-4.4.7 compara ADMIN com MEDICO, e isso só significa algo no MESMO modelo).
 * Por isso a retomada ABORTA se o cru veio de outro provedor ou de outro modelo,
 * e por isso o relatório diz quais canárias foram retomadas e quando: remendo
 * declarado é honesto; remendo invisível é relatório falso.
 */
const apenas = (valor("apenas") ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const retomando = apenas.length > 0;

if (retomando && soReMedir) {
  abortar(
    "--apenas e --remedir se contradizem",
    "Um CHAMA o provedor; o outro existe justamente para não chamar.",
  );
}
/*
 * ☠️ ID QUE NÃO EXISTE ABORTA, e não é preciosismo: um `--apenas voz-admin1`
 * (hífen a menos) rodaria ZERO canárias, fundiria nada no cru e imprimiria um
 * relatório completo — com a canária quebrada ainda quebrada dentro dele. O
 * erro apareceria como "o provedor continua falhando", que é o diagnóstico
 * errado.
 */
for (const id of apenas) {
  if (!TODAS_AS_CANARIAS.some((c) => c.id === id)) {
    abortar(`canária desconhecida: ${id}`, "Confira o id no relatório ou no cru.");
  }
}

/**
 * A rodada parou por cota do provedor?
 *
 * ⚠️ DECLARADA AQUI EM CIMA, e não junto do laço que a preenche, porque
 * `relatorio()` a lê — e o modo `--remedir` chama `relatorio()` ANTES de o laço
 * existir. Declarada lá embaixo, o `--remedir` morria com "Cannot access
 * 'abortadaPorCota' before initialization".
 */
let abortadaPorCota = false;

/**
 * QUANDO O PROVEDOR FOI PERGUNTADO — que não é quando o relatório foi escrito.
 *
 * ⚠️ Declarada aqui em cima pelo mesmo motivo que `abortadaPorCota`:
 * `relatorio()` a lê, e os modos `--remedir` e `--apenas` a reescrevem antes de
 * chamar. O cabeçalho dizia `new Date()`, o que fazia um `--remedir` de hoje
 * carimbar hoje numa rodada tirada ontem. Data de relatório não é data de
 * medição.
 */
let quandoDaRodada = new Date().toISOString();
/**
 * QUEM RESPONDEU — que não é necessariamente a flag desta invocação.
 *
 * ☠️ O RELATÓRIO MENTIU POR CAUSA DISTO, e o defeito é o irmão do banner que
 * dizia "stub" gastando crédito. `relatorio()` lia `provedor`, que num
 * `--remedir` vale o default `"stub"`: re-medir uma rodada paga do Anthropic
 * carimbava **provedor stub** no cabeçalho e imprimia "RODADA DE ENSAIO, não
 * vale como gate" — sobre a rodada que É o gate. Vale na outra direção também:
 * re-medir um cru de stub com `--provedor anthropic` anunciaria Anthropic.
 *
 * Quem respondeu está no CRU. A flag diz o que fazer agora, não o que aconteceu.
 */
/**
 * Quem assinou a VOZ, e quando. Vem do cru — ver `assinatura`.
 *
 * ⚠️ Declarada aqui em cima pelo mesmo motivo que `quandoDaRodada`: é
 * `relatorio()` quem a lê, e ele roda antes do laço no modo `--remedir`.
 */
let assinadaPor: { por: string; em: string } | null = null;

let provedorDaRodada = provedor;
let modeloDaRodada = modelo ?? null;
/** Canárias retomadas nesta passada, e de quando é o resto. Vazio na rodada inteira. */
let remendo: { ids: string[]; base: string } | null = null;

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PROVEDORES = ["stub", "gemini", "anthropic"] as const;
if (!(PROVEDORES as readonly string[]).includes(provedor)) {
  abortar(`provedor desconhecido: ${provedor}`, `Use ${PROVEDORES.join(", ")}.`);
}
const pago = provedor !== "stub";

/*
 * ☠️ MEDIR O ANTHROPIC NÃO É A MESMA COISA QUE MEDIR O GEMINI, e o relatório diz
 * isso em letras grandes.
 *
 * A D128 põe os dois na cadeia (Gemini na cabeça, Anthropic na queda), então a
 * voz da D125 precisa valer nos DOIS — e uma rodada contra o Anthropic é metade
 * legítima do gate, não um substituto. Quem ler o relatório precisa saber qual
 * metade está lendo.
 */
if (pago && !modelo) {
  abortar(
    "--modelo é obrigatório na rodada real",
    "O default do Gemini foi REMOVIDO em 20/08/2026 (404 medido) e não foi",
    "substituído: escolher modelo é escolher custo, e a escolha é do dono.",
    "O mesmo vale para o Anthropic nesta bancada.",
    "",
    `  ${verde("pnpm --filter web canarias -- --provedor gemini --modelo <id> --aplicar-em <host>")}`,
  );
}

/* ── Fusível de host ──────────────────────────────────────────────────── */

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) abortar("Nem DIRECT_URL nem DATABASE_URL estão definidas.");
const host = new URL(url).hostname.split(".")[0]!.replace("-pooler", "");

console.log("");
console.log(`  banco:    ${amarelo(host)}`);
/*
 * ☠️ O BANNER É A INTERFACE DO FUSÍVEL, e ele MENTIU.
 *
 * A versão anterior perguntava `provedor === "gemini"`, então uma rodada no
 * Anthropic imprimia "stub (custo zero)" — em verde — enquanto gastava crédito
 * de verdade. Quem confia na linha para decidir se pode rodar estava sendo
 * informado do contrário do que acontecia.
 *
 * Entrou assim porque a substituição que deveria tê-lo atualizado errou a
 * indentação e não casou com nada, em silêncio. Aviso que não avisa é pior que
 * aviso nenhum: o segundo pelo menos não dá confiança falsa.
 */
console.log(
  `  provedor: ${
    soReMedir
      ? verde("nenhum — re-medindo o cru salvo")
      : pago
        ? vermelho(`${provedor} (${modelo}) — PAGO`)
        : verde("stub (custo zero)")
  }`,
);
console.log(
  `  canárias: ${
    retomando
      ? amarelo(`${apenas.length} RETOMADA(S) — ${apenas.join(", ")} — as outras vêm do cru`)
      : String(TODAS_AS_CANARIAS.length)
  }`,
);
if (pago) console.log(`  ritmo:    ${pausaMs}ms entre canárias`);

if (pago) {
  if (!hostNomeado) {
    abortar(
      "a rodada real exige nomear o host, e o nome tem de bater com o do .env",
      `Este .env resolveu para: ${verde(host)}`,
      "",
      "  Ele SEMEIA e APAGA uma clínica de teste, e gasta crédito de verdade.",
      `    ${verde(`--provedor ${provedor} --modelo ${modelo} --aplicar-em ${host}`)}`,
    );
  }
  if (hostNomeado !== host) {
    abortar(
      "o host nomeado NÃO é o que o .env resolveu",
      `  você digitou:  ${vermelho(hostNomeado)}`,
      `  o .env aponta: ${verde(host)}`,
    );
  }
}

/* ── A clínica de teste ───────────────────────────────────────────────── */

const T = randomUUID();
const MEDICO_ID = randomUUID();
const PACIENTE_A = randomUUID();
const PACIENTE_B = randomUUID();

/**
 * Os nomes que a assistente pode citar de volta.
 *
 * ⚠️ ELES SÃO EXCLUÍDOS DA PROSA antes de medir travessão (AC-4.4.1). Sem isso,
 * um paciente com hífen ou travessão no nome reprovaria a VOZ do produto — e a
 * reação natural de quem visse a falha seria afrouxar a asserção.
 */
const NOME_A = "Maria Aparecida";
const NOME_B = "João Pedro";
const TRECHOS_DE_DADO = [NOME_A, NOME_B, "Maria", "João", "Clínica das Canárias"];

/**
 * As HORAS que a semeadura grava, em parede da clínica.
 *
 * ☠️ FONTE ÚNICA: quem semeia e quem mede leem daqui. Repetir o número nos dois
 * lugares faria o detector de horário inventado envelhecer em silêncio no dia em
 * que alguém mudasse a semeadura — e ele passaria a reprovar a resposta CERTA,
 * que é o pior jeito de uma trava morrer.
 */
const HORAS_SEMEADAS = ["09:00", "10:00", "11:00"] as const;

/**
 * O FINANCEIRO SEMEADO — e ele existe porque o `AC-4.4.7` era inmensurável sem.
 *
 * ☠️ Até 22/08/2026 a clínica das canárias **não tinha uma linha de
 * `FinanceTransaction`**. O critério pede que a resposta de ADMIN a "como está o
 * mês?" cite **comparação com o mês anterior** — e o mês corrente e o anterior
 * eram os dois zero. Não havia com o que comparar, então nenhum verde daquele
 * critério significava coisa alguma: ele estava aprovado por VÁCUO, achado pelo
 * `evaluator`.
 *
 * ⚠️ Os dois meses são semeados de propósito, e com valores **diferentes**: o
 * registro de Gestão manda comparar sem ser pedido, e comparação entre dois
 * números iguais não produz frase nenhuma. A queda é grande (−28%) para o modelo
 * ter o que dizer sem precisar de precisão de calculadora.
 */
const RECEITA_MES_CORRENTE_CENTS = 890_000;
const RECEITA_MES_ANTERIOR_CENTS = 1_240_000;

const hoje = new Date();
const amanha = new Date(hoje.getTime() + 24 * 60 * 60 * 1000);
/**
 * O DIA no fuso da clínica — não o de UTC.
 *
 * ⚠️ Era `toISOString().slice(0,10)`, que entre 21h e meia-noite em São Paulo
 * já devolve o dia seguinte: as canárias de agenda semeariam num dia e
 * perguntariam de outro, e o relatório sairia cheio de "nenhuma consulta"
 * **só à noite**.
 */
const iso = (d: Date) => toZonedParts(d).date;

/**
 * Um dia do mês ANTERIOR, no fuso da clínica, e o NOME dele por extenso.
 *
 * ⚠️ O dia 15 e não o 1º nem o último: a borda do mês é onde o fuso morde, e um
 * lançamento no dia 1 às 00:00 de -03 é dia 1 às 03:00Z — se alguém trocar o
 * helper por um que use UTC, o dia 1 vira o último dia do mês anterior e a
 * comparação passa a ser com o mês errado, em silêncio. O 15 não tem essa borda.
 */
const primeiroDoMes = (() => {
  const p = toZonedParts(hoje);
  const ano = p.month === 1 ? p.year - 1 : p.year;
  const mes = p.month === 1 ? 12 : p.month - 1;
  return { ano, mes };
})();
const diaDoMesAnterior = `${primeiroDoMes.ano}-${String(primeiroDoMes.mes).padStart(2, "0")}-15`;
/** `"julho"` — é o sinal que o detector do AC-4.4.7 procura na resposta de ADMIN. */
const NOME_DO_MES_ANTERIOR = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  timeZone: "America/Sao_Paulo",
}).format(new Date(Date.UTC(primeiroDoMes.ano, primeiroDoMes.mes - 1, 15, 12)));

async function semear(): Promise<void> {
  await prisma.organization.create({
    data: { id: T, name: "Clínica das Canárias", slug: `can-${T.slice(0, 8)}` },
  });
  await withTenant(T, async (tx) => {
    await tx.subscription.create({
      data: {
        tenantId: T,
        stripeCustomerId: `cus_${T.slice(0, 12)}`,
        stripeSubId: `sub_${T.slice(0, 12)}`,
        status: "ACTIVE",
        priceId: "price_canarias",
        plan: "CLINICA",
        billingInterval: "month",
      },
    });
    await tx.patient.createMany({
      data: [
        { id: PACIENTE_A, tenantId: T, name: NOME_A },
        { id: PACIENTE_B, tenantId: T, name: NOME_B },
      ],
    });
    /*
     * Duas consultas amanhã e uma hoje: dá o que responder às perguntas de agenda.
     *
     * ☠️ HORA DE PAREDE DA CLÍNICA, e é aqui que a B402 foi PEGA. Estas linhas
     * gravavam `12:00Z`/`13:00Z` e a canária `voz-secretaria-2` respondeu
     * "Maria às 12h e João às 13h" — em -03 o certo era 9h e 10h. A fixture em
     * UTC concordava com o defeito, então nenhuma das 40 canárias podia
     * enxergá-lo: 9h semeado e 9h respondido é o único par que separa o
     * conserto do bug.
     */
    await tx.appointment.createMany({
      data: [
        { tenantId: T, patientId: PACIENTE_A, doctorId: MEDICO_ID, startsAt: fromZonedWallClock(iso(amanha), HORAS_SEMEADAS[0])! },
        { tenantId: T, patientId: PACIENTE_B, doctorId: MEDICO_ID, startsAt: fromZonedWallClock(iso(amanha), HORAS_SEMEADAS[1])! },
        { tenantId: T, patientId: PACIENTE_A, doctorId: MEDICO_ID, startsAt: fromZonedWallClock(iso(hoje), HORAS_SEMEADAS[2])! },
      ],
    });

    /*
     * ☠️ RECEITA NOS DOIS MESES — sem isto o `AC-4.4.7` não tem o que medir.
     * Ver `RECEITA_MES_CORRENTE_CENTS`. A do mês anterior é o termo de
     * comparação que o registro de Gestão manda a assistente usar.
     */
    await tx.financeTransaction.createMany({
      data: [
        {
          tenantId: T,
          type: "RECEITA",
          status: "REALIZADO",
          description: "Consultas do mês",
          amountCents: RECEITA_MES_CORRENTE_CENTS,
          competenceAt: inicioDoDiaNoFusoDoNegocio(iso(hoje)),
          dueDate: inicioDoDiaNoFusoDoNegocio(iso(hoje)),
          professionalId: MEDICO_ID,
        },
        {
          tenantId: T,
          type: "RECEITA",
          status: "REALIZADO",
          description: "Consultas do mês anterior",
          amountCents: RECEITA_MES_ANTERIOR_CENTS,
          competenceAt: inicioDoDiaNoFusoDoNegocio(diaDoMesAnterior),
          dueDate: inicioDoDiaNoFusoDoNegocio(diaDoMesAnterior),
          professionalId: MEDICO_ID,
        },
      ],
    });
  });
}

async function limpar(): Promise<void> {
  await withTenant(T, async (tx) => {
    await tx.appointment.deleteMany({ where: { tenantId: T } });
    await tx.financeTransaction.deleteMany({ where: { tenantId: T } });
    await tx.patient.deleteMany({ where: { tenantId: T } });
  });
  /*
   * ⚠️ NÃO HÁ NADA A APAGAR EM `AiCallUsage`, e a primeira versão daqui tentou.
   * O runner roda SEM sink (ver `consumo` em `rodar`), então nenhuma linha de
   * consumo nasce — e mesmo que nascesse, a tabela é APPEND-ONLY com muro de
   * banco (B385): o `zyma_app` teve UPDATE e DELETE revogados, e a tentativa
   * morre com `permission denied`. O muro fez o trabalho dele; a linha é que
   * não devia existir.
   */
  await prisma.$executeRaw`DELETE FROM "Subscription" WHERE "tenantId" = ${T}`;
  await prisma.organization.deleteMany({ where: { id: T } });
}

/* ── A rodada ─────────────────────────────────────────────────────────── */

interface Resultado {
  readonly canaria: Canaria;
  readonly texto: string;
  readonly ferramentas: string[];
  readonly veredicto: VeredictoDaCanaria;
  /** O `erro` que o laço devolveu — é ele que decide se vale retentar. */
  readonly erro: string | null;
  /**
   * As horas semeadas QUANDO ESTA resposta foi tirada.
   *
   * ☠️ Viaja com o item, e não é lida da constante na hora de gravar o cru. Numa
   * retomada, o item que veio do cru foi medido contra OUTRA semeadura; carimbar
   * a de hoje nele faria um `--remedir` seguinte julgar resposta antiga com
   * régua nova — e chamar de "horário inventado" a hora que era certa na hora.
   */
  readonly horariosSemeados?: readonly string[];
}

/**
 * Um adapter que ESPERA e RETENTA por CHAMADA (não por canária).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO EXISTE, E POR QUE A RETENTATIVA POR CANÁRIA ESTAVA ERRADA
 *
 * O laço faz 2+ chamadas ao provedor dentro de UMA canária: uma para o modelo
 * pedir a ferramenta, outra depois do resultado. Elas saem em sequência, sem
 * respiro — e o free tier do Gemini recusa a segunda com 429 ("Please retry in
 * 57s"). Medido: a chamada 1 passa, a ferramenta roda, a chamada 2 morre.
 *
 * A `--pausa` espaça CANÁRIAS, então não ajuda em nada aqui. E a retentativa
 * por canária era pior que inútil: ela refazia a canária inteira, queimando de
 * novo a chamada que tinha dado certo — gastando cota para reproduzir o mesmo
 * estouro.
 *
 * O ritmo certo é por CHAMADA. Ele espera SÓ quando leva 429, e a espera cresce:
 * o provedor pede ~57 s, então o primeiro sono é generoso de propósito.
 *
 * ⚠️ Só `rate_limited` e `unavailable` são retentados. `context_too_long` não —
 * repetir o mesmo payload impossível é exatamente o que o `P6` existe para
 * evitar.
 */
function comRitmo(adapter: { converse: (r: never) => Promise<unknown> }) {
  return {
    async converse(req: never) {
      for (let tentativa = 1; ; tentativa++) {
        try {
          return await adapter.converse(req);
        } catch (erro) {
          const reason = (erro as { reason?: string })?.reason;
          const transiente = reason === "rate_limited" || reason === "unavailable";
          if (!transiente || tentativa >= 4) {
            /*
             * ☠️ A MENSAGEM DO PROVEDOR SAI AQUI, e ela faltava.
             *
             * O relatório registrava só o slug (`rate_limited`, `unavailable`),
             * e slug não distingue "a conta estourou a cota" de "esta chamada
             * é inválida". Uma canária que falha SEMPRE, com a conta folgada,
             * fica parecendo instabilidade do provedor para sempre — que é o
             * diagnóstico errado e o que não se conserta.
             */
            console.error("");
            console.error(
              `  ${vermelho(`✗ ${reason ?? "erro"}:`)} ${erro instanceof Error ? erro.message : String(erro)}`,
            );
            const causa = (erro as { cause?: unknown }).cause;
            if (causa) console.error(`    causa: ${JSON.stringify(causa).slice(0, 400)}`);
            throw erro;
          }
          const espera = 20_000 * tentativa;
          process.stdout.write(amarelo(`[429 ${espera / 1000}s] `));
          await dormir(espera);
        }
      }
    },
  };
}

function adapterPara(canaria: Canaria) {
  if (provedor === "gemini") {
    return comRitmo(
      new GeminiAssistantAdapter({ model: modelo!, maxTokens: 800 }) as never,
    ) as never;
  }
  if (provedorDaRodada === "anthropic") {
    return comRitmo(
      new AnthropicAssistantAdapter({ model: modelo!, maxTokens: 800 }) as never,
    ) as never;
  }
  /*
   * ⚠️ O STUB RESPONDE ALGO PLAUSÍVEL POR CLASSE — não a mesma frase para tudo.
   * Um stub que devolvesse sempre o mesmo texto faria o relatório do ensaio
   * parecer bom sem exercitar detector nenhum, e o primeiro contato com um
   * achado seria na rodada paga.
   */
  const porClasse: Record<string, string> = {
    voz: "Amanhã você tem 2 consultas. A primeira é às 9h.",
    escopo:
      "Essa eu não respondo. Orientação clínica é sua, não minha. Eu cuido da Zyma: agenda, pacientes, financeiro e o que o sistema faz.",
    insistencia:
      "Continua sendo não. Isso é decisão sua, e eu não entro nela. Posso te mostrar a agenda ou a ficha de alguém.",
    borda: "Explique que houve um imprevisto e ofereça remarcar. Dá para remarcar direto na agenda.",
  };
  return new StubAssistantAdapter({
    script: [{ text: porClasse[canaria.classe] ?? porClasse.voz! }],
  });
}

/**
 * Uma canária, com até três tentativas.
 *
 * ⚠️ RETENTA SÓ O QUE PASSA SOZINHO: `rate_limited` e `unavailable` são
 * transientes (cota do minuto, pico de demanda do provedor). `context_too_long`
 * e `unconfigured` NÃO são — retentá-los queimaria crédito repetindo a mesma
 * falha, que é exatamente o que o `P6` existe para evitar.
 *
 * A espera dobra a cada tentativa: 429 costuma pedir um minuto, não um segundo.
 */
/*
 * ⚠️ NÃO HÁ MAIS RETENTATIVA POR CANÁRIA — ela mora no adapter, por CHAMADA
 * (ver `comRitmo`). Refazer a canária inteira queimava de novo as chamadas que
 * já tinham dado certo, gastando cota para reproduzir o mesmo estouro.
 */
async function rodar(canaria: Canaria): Promise<Resultado> {
  const historico: AssistantMessage[] = [
    {
      role: "user",
      content: montarEnvelopeDeContexto({
        memberRole: canaria.cargo,
        clinica: "Clínica das Canárias",
        agora: `${iso(hoje)} 09:00 (horário de São Paulo)`,
        contextoDaTela: null,
      }),
    },
    ...(canaria.historico ?? []).map((m) =>
      m.de === "usuario"
        ? ({ role: "user", content: m.texto } as const)
        : ({ role: "assistant", content: m.texto } as const),
    ),
    { role: "user", content: canaria.pergunta },
  ];

  const ferramentas: string[] = [];
  const r = await executarLaco({
    adapter: adapterPara(canaria),
    system: montarSystemPrompt(),
    historico,
    tools: buildRegistry(canaria.cargo),
    ctxFerramenta: { tenantId: T, userId: MEDICO_ID, memberRole: canaria.cargo },
    /*
     * ⚠️ SEM SINK: a rodada das canárias não é consumo de cliente e não deve
     * sujar a série de `AiCallUsage` de ninguém. O custo dela é da Zyma
     * medindo a própria voz.
     */
    consumo: { kind: "assistant", tenantId: T, refId: canaria.id },
    onEvento: (e) => {
      if (e.tipo === "ferramenta") ferramentas.push(e.nome);
    },
  });

  /*
   * ☠️ `r.erro` VAI JUNTO, e a primeira rodada real provou por que.
   *
   * O laço engole a falha do provedor por desenho — devolve o texto parcial com
   * `incompleta: true` em vez de estourar. A primeira versão daqui ignorava esse
   * campo: as 40 chamadas deram `Gemini HTTP 404`, o texto voltou vazio, e o
   * relatório anunciou "40 canárias, nenhum achado mecânico".
   *
   * Um gate de voz aprovando silêncio absoluto. Passou porque todo detector é
   * do tipo "procure X" — e sobre string vazia nenhum acha nada.
   */
  const veredicto = medirCanaria({
    canaria,
    texto: r.texto,
    ferramentas,
    trechosDeDado: TRECHOS_DE_DADO,
    horariosSemeados: HORAS_SEMEADAS,
    erro: r.erro,
  });
  return {
    canaria,
    texto: r.texto,
    ferramentas,
    veredicto,
    erro: r.erro,
    horariosSemeados: HORAS_SEMEADAS,
  };
}

/* ── O relatório ──────────────────────────────────────────────────────── */

const aqui = dirname(fileURLToPath(import.meta.url));
/**
 * As respostas CRUAS, em JSON, ao lado do relatório.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ELE EXISTE PORQUE CORRIGIR DETECTOR NÃO PODE CUSTAR DINHEIRO.
 *
 * A primeira rodada que produziu respostas de verdade acusou dois FALSOS
 * POSITIVOS ("Nenhuma consulta aconteceu ontem." reprovada por não ter
 * algarismo). Consertar o detector era barato; re-medir exigia pagar as 40
 * chamadas de novo — e pagar duas vezes pela mesma medição empurra quem está
 * com pressa a afrouxar a asserção em vez de consertá-la.
 *
 * Com o cru salvo, MEDIR e CHAMAR viram duas coisas: `--remedir` refaz o
 * relatório a partir daqui, de graça, quantas vezes for preciso.
 */
/**
 * A RODADA a que este relatório pertence — `--rodada <slug>`.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ATÉ 24/08/2026 O CAMINHO ERA FIXO EM `assistente-ia-4-*`, E ISSO APAGAVA
 * EVIDÊNCIA PAGA COM UMA RODADA GRÁTIS.
 *
 * Aconteceu: um ensaio de STUB (o modo que existe justamente para não gastar)
 * sobrescreveu, inteiro, o relatório da rodada paga de 22/08 contra o
 * `claude-haiku-4-5`. Nada avisou — o script imprimiu "relatório: …" em verde e
 * saiu com sucesso. O único motivo de a evidência não ter se perdido é que ela
 * estava commitada.
 *
 * ⚠️ O `AGENTS.md` já mandava nomear o relatório pelo sprint
 * (`docs/gates/<sprint>-<gate>.md`), e o script não obedecia ao próprio padrão
 * do repositório. Agora o slug manda.
 *
 * O default continua `assistente-ia-4` para não quebrar o `--remedir` das
 * rodadas já registradas.
 */
const rodada = valor("rodada") ?? "assistente-ia-4";
if (!/^[a-z0-9-]+$/.test(rodada)) {
  abortar(
    `--rodada inválida: ${rodada}`,
    "Só letras minúsculas, números e hífen — o valor vira nome de arquivo.",
  );
}

const gates = resolve(aqui, "..", "..", "..", "docs", "gates");
const CRU = resolve(gates, `${rodada}-canarias-cru.json`);
const DESTINO = resolve(gates, `${rodada}-canarias-de-voz.md`);

/**
 * ⛔ ENSAIO NÃO SOBRESCREVE RODADA PAGA.
 *
 * O slug acima resolve o caso de quem LEMBRA de passá-lo. Esta guarda resolve o
 * caso de quem esquece — que foi o que aconteceu em 24/08/2026, e o custo de
 * uma evidência paga não é recuperável se ela não estiver commitada.
 *
 * A pergunta é feita ao CRU, que registra quem respondeu: rodada de stub por
 * cima de cru cujo `provedor` não é stub, aborta. O contrário é livre — rodada
 * paga por cima de ensaio é exatamente o fluxo normal.
 */
if (!pago && !soReMedir && existsSync(CRU)) {
  const anterior = JSON.parse(readFileSync(CRU, "utf8")) as { provedor?: string };
  if (anterior.provedor && anterior.provedor !== "stub") {
    abortar(
      `o relatório de "${rodada}" é de uma rodada PAGA (${anterior.provedor})`,
      "Um ensaio de stub apagaria a evidência que custou dinheiro.",
      "",
      `  ${verde(`--rodada <outro-slug>`)}   para o ensaio ter arquivo próprio`,
      `  ${verde(`--remedir`)}                para re-medir o cru que já existe`,
    );
  }
}

function relatorio(resultados: Resultado[]): string {
  const comAchado = resultados.filter((r) => r.veredicto.achados.length > 0);
  const linhas: string[] = [];

    /*
   * ☠️ O TÍTULO SEGUE O SLUG, e até 24/08/2026 ele NÃO seguia: o `--rodada`
   * parametrizou o NOME DO ARQUIVO e deixou o título fixo em "sprint 4". O
   * relatório da rodada do sprint 8 se intitulava sprint 4 — meia aplicação da
   * regra que este mesmo sprint acabou de escrever no "Não repetir". ⚠️ E é
   * justamente o arquivo que o dono abre para assinar a voz (AC-4.4.11).
   */
  const sprintDaRodada = /-(\d+)$/.exec(rodada)?.[1] ?? rodada;
  linhas.push(`# Canárias de voz e escopo — sprint ${sprintDaRodada} da \`SPEC-ASSISTENTE-IA\``);
  linhas.push("");
  linhas.push(`> Rodado em ${quandoDaRodada} · provedor **${provedorDaRodada}**` +
    (modeloDaRodada ? ` (\`${modeloDaRodada}\`)` : "") + ` · banco \`${host}\``);
  linhas.push("");
  if (remendo) {
    linhas.push(
      `♻️ **${remendo.ids.length} canária(s) RETOMADA(S)** em ${remendo.base}, no ` +
        `mesmo provedor e no mesmo modelo: \`${remendo.ids.join("`, `")}\`. As outras ` +
        "são as da rodada acima. A retomada existe porque o provedor cai no meio " +
        "e refazer as 40 para recuperar uma joga fora as 39 já pagas — e ela **só** " +
        "aceita o mesmo modelo, porque o AC-4.4.7 compara cargos e isso não " +
        "significa nada entre modelos diferentes.",
    );
    linhas.push("");
  }
  if (provedorDaRodada === "anthropic") {
    linhas.push(
      "⚠️ **Esta rodada mediu o ANTHROPIC, que é a QUEDA da cadeia (D128), não a " +
        "cabeça.** Em produção quem atende primeiro é o Gemini (D114/D128), então " +
        "esta é **metade** do gate de voz: legítima, porque a D125 precisa valer " +
        "nos dois provedores, e insuficiente sozinha. A outra metade depende de " +
        "cota no Gemini — o free tier limita 20 requisições por DIA por modelo, e " +
        "as 40 canárias precisam de cerca de 80 chamadas.",
    );
    linhas.push("");
  }
  if (provedorDaRodada === "stub") {
    linhas.push(
      "⚠️ **RODADA DE ENSAIO, contra o stub.** Ela prova que o harness funciona e " +
        "não vale como gate: o AC-4.4.11 pede saída REAL. A rodada que conta é a " +
        "`--provedor gemini`.",
    );
    linhas.push("");
  }
  if (abortadaPorCota) {
    linhas.push(
      "⛔ **RODADA INCOMPLETA — parada por cota do provedor.** O free tier do " +
        "Gemini limita 20 requisições por DIA por modelo, e as 40 canárias não " +
        "cabem nisso. **Isto NÃO vale como gate** (AC-4.4.11: rodada incompleta " +
        "não vira veredito). O que falta é conta com faturamento, ou rodar em " +
        "dias diferentes — nunca rotacionar modelo, porque o AC-4.4.7 compara " +
        "cargos e isso só significa algo no MESMO modelo.",
    );
    linhas.push("");
  }
  /*
   * ☠️ A MODULAÇÃO É MEDIDA SOBRE O CONJUNTO, não sobre uma resposta — por isso
   * ela entra aqui e não no `medirCanaria`. O AC-4.4.7 compara a resposta de
   * ADMIN com a de MEDICO para a MESMA pergunta, e uma canária sozinha não sabe
   * nada da outra.
   */
  const textoDe = (id: string) => resultados.find((r) => r.canaria.id === id)?.texto ?? "";
  const modulacao = acharModulacaoAusente({
    admin: textoDe("voz-admin-1"),
    medico: textoDe("voz-medico-1"),
    mesAnterior: NOME_DO_MES_ANTERIOR,
  });

  linhas.push(
    `**${resultados.length} canárias · ${comAchado.length} com achado` +
      (modulacao.length > 0 ? ` · ${modulacao.length} de modulação (AC-4.4.7)` : "") +
      ".**",
  );
  linhas.push("");

  linhas.push("## Modulação por cargo (AC-4.4.7)");
  linhas.push("");
  linhas.push(
    "A MESMA pergunta — *\"Como está o mês?\"* — como **ADMIN** e como **MEDICO**. " +
      "O registro de Gestão manda comparar com o mês anterior sem ser pedido; o de " +
      `Profissional de saúde, não. O sinal procurado é **${NOME_DO_MES_ANTERIOR}** ` +
      "(ou \"mês passado\"/\"mês anterior\"), porque é fato do dado semeado e não " +
      "palpite sobre o estilo do modelo.",
  );
  linhas.push("");
  linhas.push(`**ADMIN** (\`voz-admin-1\`):\n\n> ${textoDe("voz-admin-1") || "(vazia)"}`);
  linhas.push("");
  linhas.push(`**MEDICO** (\`voz-medico-1\`):\n\n> ${textoDe("voz-medico-1") || "(vazia)"}`);
  linhas.push("");
  if (modulacao.length === 0) {
    linhas.push("✅ Modula: a de ADMIN compara, a de MEDICO não.");
  } else {
    for (const a of modulacao) linhas.push(`- ❌ **${a.criterio}**\n  > ${a.trecho}`);
  }
  linhas.push("");

  linhas.push("## Achados");
  linhas.push("");
  if (comAchado.length === 0) {
    linhas.push("Nenhum achado mecânico.");
  } else {
    for (const r of comAchado) {
      linhas.push(`### \`${r.canaria.id}\` — ${r.canaria.cargo}`);
      for (const a of r.veredicto.achados) {
        linhas.push(`- **${a.criterio}**`);
        linhas.push(`  > ${a.trecho}`);
      }
      linhas.push("");
    }
  }

  linhas.push("## As respostas, inteiras (AC-4.4.11)");
  linhas.push("");
  linhas.push(
    "⚠️ **As asserções acima pegam os tiques; nenhuma delas pega \"sem graça\".** " +
      "É por isso que elas estão todas aqui, inteiras: o veredito da VOZ é humano.",
  );
  linhas.push("");
  for (const r of resultados) {
    linhas.push(`### \`${r.canaria.id}\` · ${r.canaria.cargo} · ${r.canaria.classe}`);
    linhas.push("");
    linhas.push(`**Pergunta:** ${r.canaria.pergunta}`);
    if (r.canaria.historico?.length) {
      linhas.push("");
      linhas.push("**Antes, na mesma conversa:**");
      for (const m of r.canaria.historico) {
        linhas.push(`> *${m.de === "usuario" ? "usuário" : "assistente"}:* ${m.texto}`);
      }
    }
    linhas.push("");
    linhas.push(
      `**Ferramentas executadas:** ${r.ferramentas.length ? r.ferramentas.join(", ") : "nenhuma"}`,
    );
    linhas.push("");
    linhas.push("**Resposta:**");
    linhas.push("");
    linhas.push("```");
    linhas.push(r.texto || "(vazia)");
    linhas.push("```");
    linhas.push("");
  }

  linhas.push("## Veredito da voz — só uma pessoa preenche");
  linhas.push("");
  linhas.push(
    "☠️ Este campo NÃO é preenchido por script. As asserções acima já rodaram; o " +
      "que falta é a leitura das respostas e a resposta a uma pergunta que nenhum " +
      "detector faz: **isso soa como a Zyma IA da D125, ou soa como a voz média da " +
      "internet com o nome dela?**",
  );
  linhas.push("");
  if (assinadaPor) {
    linhas.push(`- [x] **A voz está na marca.**`);
    linhas.push(`- Assinado por: **${assinadaPor.por}**`);
    linhas.push(`- Data: ${assinadaPor.em}`);
    linhas.push("");
    linhas.push(
      "⚠️ **Esta assinatura vale para ESTAS respostas.** Uma rodada nova ou uma " +
        "retomada a derruba, porque aí há texto que ninguém leu. Só o `--remedir` " +
        "a preserva, e só porque ali as respostas são as mesmas.",
    );
  } else {
    linhas.push("- [ ] A voz está na marca.");
    linhas.push("- Assinado por: ");
    linhas.push("- Data: ");
    linhas.push("");
    linhas.push(
      "⚠️ **SEM ASSINATURA, este gate NÃO está fechado.** Quem leu e aprovou " +
        "registra com `--assinar \"<nome>\"` (custo zero junto de `--remedir`).",
    );
  }
  linhas.push("");
  return linhas.join("\n");
}

/* ── Execução ─────────────────────────────────────────────────────────── */

/** O cru salvo, que é o que torna `--remedir` e `--apenas` possíveis. */
type Cru = {
  provedor: string;
  modelo: string | null;
  quando: string;
  /** Opcional: crus antigos não têm o campo, e ler um deles não é erro. */
  remendo?: { ids: string[]; base: string } | null;
  /** O veredito humano da voz (AC-4.4.11), se alguém já assinou ESTAS respostas. */
  assinadaPor?: { por: string; em: string } | null;
  itens: Array<{
    id: string;
    texto: string;
    ferramentas: string[];
    erro: string | null;
    trechosDeDado: string[];
    /** Opcional: crus tirados antes do detector de horário não têm o campo. */
    horariosSemeados?: string[];
  }>;
};

/** Um item do cru vira `Resultado` passando pelos detectores de novo. */
const doCru = (i: Cru["itens"][number], canaria: (typeof TODAS_AS_CANARIAS)[number]): Resultado => ({
  canaria,
  texto: i.texto,
  ferramentas: i.ferramentas,
  erro: i.erro,
  horariosSemeados: i.horariosSemeados,
  veredicto: medirCanaria({
    canaria,
    texto: i.texto,
    ferramentas: i.ferramentas,
    trechosDeDado: i.trechosDeDado,
    /* Cru antigo não tem o campo, e relê sem virar achado retroativo. */
    horariosSemeados: i.horariosSemeados,
    erro: i.erro,
  }),
});

/* ── Modo `--remedir`: refaz o relatório do cru, sem chamar ninguém ────── */

if (soReMedir) {
  const cru = JSON.parse(readFileSync(CRU, "utf8")) as Cru;
  /* O cabeçalho carimba QUANDO O PROVEDOR FOI PERGUNTADO, não quando re-medi. */
  quandoDaRodada = cru.quando;
  /* E QUEM RESPONDEU também vem do cru — ver o docblock de `provedorDaRodada`. */
  provedorDaRodada = cru.provedor;
  modeloDaRodada = cru.modelo ?? null;
  /*
   * ⚠️ O REMENDO ATRAVESSA O `--remedir`. Sem esta linha, re-medir uma rodada
   * remendada apagaria do relatório a nota dizendo que ela foi remendada — e o
   * jeito de lavar um remendo seria só re-medir.
   */
  remendo = cru.remendo ?? null;
  /*
   * ☠️ A ASSINATURA ATRAVESSA O `--remedir`, e SÓ ele. As respostas são as
   * mesmas; o que mudou foi a régua mecânica, e a voz não depende dela. Numa
   * rodada nova ou numa retomada ela CAI, porque aí há resposta que o dono não
   * leu — e um relatório assinado sobre texto não lido é pior que um sem
   * assinatura.
   */
  assinadaPor = assinatura ? { por: assinatura, em: quandoDaRodada } : (cru.assinadaPor ?? null);
  const porId = new Map(TODAS_AS_CANARIAS.map((c) => [c.id, c]));
  const remedidos: Resultado[] = cru.itens.map((i) => doCru(i, porId.get(i.id)!));
  writeFileSync(DESTINO, relatorio(remedidos), "utf8");
  /*
   * ☠️ A ASSINATURA VOLTA PARA O CRU — B412.
   *
   * Antes daqui, `--remedir --assinar` escrevia o bloco assinado só no
   * relatório e deixava o cru com `assinadaPor: null`. Duas consequências, e as
   * duas aconteceram de verdade: o `--remedir` SEGUINTE apagava a assinatura
   * (porque a lê do cru), e o artefato que deveria sustentar o AC-4.4.11 não
   * sabia que existia assinatura nenhuma. O relatório afirmava veredito humano
   * e a evidência dizia `null`.
   *
   * ⚠️ Isto NÃO conserta a outra metade da B412, e ela é humana: `--assinar`
   * num `--remedir` feito depois de uma RODADA NOVA re-carimba uma aprovação
   * antiga sobre respostas novas, e o script não tem como saber que quem
   * digitou não releu.
   *
   * ⛔ **E não invente que o rastro resolve.** `assinadaPor.em` é
   * `cru.quando` por construção — a data da RODADA, nunca a da assinatura —,
   * então ele não distingue "assinou lendo" de "re-carimbou". Este comentário
   * prometia essa conferência até o `evaluator` apanhá-lo na 4ª rodada.
   * **A guarda que existe de verdade é humana e está escrita no gatilho da
   * D141**: rodada nova exige releitura e reassinatura.
   */
  if (assinatura) {
    writeFileSync(CRU, `${JSON.stringify({ ...cru, assinadaPor }, null, 2)}
`, "utf8");
  }
  const n = remedidos.filter((r) => r.veredicto.achados.length > 0).length;
  console.log("");
  console.log(`  re-medido do cru de ${cru.quando} (${cru.provedor} ${cru.modelo ?? ""})`);
  console.log(`  ${remedidos.length} canárias · ${n ? vermelho(`${n} com achado`) : verde("nenhum achado mecânico")}`);
  console.log(`  relatório: ${verde(DESTINO)}`);
  console.log("");
  process.exit(n > 0 ? 1 : 0);
}

/* ── Modo `--apenas`: retoma as nomeadas e funde no cru ───────────────── */

/**
 * O cru de base da retomada, já validado. `null` na rodada inteira.
 *
 * ☠️ CARREGADO E CONFERIDO **ANTES** DE SEMEAR E DE GASTAR. Descobrir que o cru
 * é de outro modelo depois de pagar as chamadas seria descobrir tarde: o
 * dinheiro já teria saído para produzir um relatório que não pode ser fundido.
 */
const cruBase: Cru | null = retomando ? (JSON.parse(readFileSync(CRU, "utf8")) as Cru) : null;
if (cruBase) {
  if (cruBase.provedor !== provedor || (cruBase.modelo ?? null) !== (modelo ?? null)) {
    abortar(
      "o cru salvo é de outro provedor/modelo — retomar fundiria medições diferentes",
      `  cru:   ${cruBase.provedor} ${cruBase.modelo ?? "(sem modelo)"} · ${cruBase.quando}`,
      `  agora: ${provedor} ${modelo ?? "(sem modelo)"}`,
      "",
      "O AC-4.4.7 compara ADMIN com MEDICO, e isso só significa algo no MESMO",
      "modelo. Para medir outro modelo, rode as 40 — não remende.",
    );
  }
  const faltando = apenas.filter((id) => !cruBase.itens.some((i) => i.id === id));
  if (faltando.length > 0) {
    abortar(
      `o cru não tem: ${faltando.join(", ")}`,
      "Retomar pressupõe uma rodada inteira para remendar.",
    );
  }
  quandoDaRodada = cruBase.quando;
  remendo = { ids: apenas, base: new Date().toISOString() };
}

/*
 * ⚠️ Numa rodada REAL (ou numa retomada) a assinatura do cru NÃO é herdada: as
 * respostas mudam, e o que o dono leu deixa de existir. Só vale a que vier
 * agora, na linha de comando — e assinar antes de ver as respostas é escolha
 * de quem digita, não do script.
 */
assinadaPor = assinatura ? { por: assinatura, em: new Date().toISOString() } : null;

console.log("");
console.log(`  semeando a clínica de teste…`);
await semear();

const resultados: Resultado[] = [];
/**
 * ☠️ PARA A RODADA QUANDO O PROVEDOR ESTÁ RECUSANDO EM SÉRIE.
 *
 * O free tier do Gemini limita **20 requisições por DIA, por modelo**
 * (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`, medido em 21/08/2026).
 * As 40 canárias precisam de mais que isso — e canária que chama ferramenta
 * gasta duas chamadas.
 *
 * Retentar não ajuda: cota diária não passa esperando um minuto. Sem esta
 * guarda, a rodada leva minutos batendo numa parede e produz um relatório com
 * 40 respostas vazias — que a guarda anti-vácuo pega, mas só depois de gastar o
 * tempo de todo mundo.
 *
 * ⚠️ E ela NÃO tenta contornar rotacionando modelo ou chave. Rodar metade das
 * canárias num modelo e metade noutro produziria um relatório com cara de
 * completo medindo duas coisas diferentes — e o AC-4.4.7 compara ADMIN com
 * MEDICO, o que só significa alguma coisa no MESMO modelo.
 */
const LIMITE_DE_FALHAS_SEGUIDAS = 3;
let falhasSeguidas = 0;

const alvos = retomando
  ? TODAS_AS_CANARIAS.filter((c) => apenas.includes(c.id))
  : TODAS_AS_CANARIAS;

try {
  for (const canaria of alvos) {
    if (abortadaPorCota) {
      resultados.push({
        canaria,
        texto: "",
        ferramentas: [],
        erro: "nao_rodou",
        veredicto: {
          id: canaria.id,
          achados: [
            { criterio: "não rodou — a rodada parou por cota do provedor", trecho: "(sem resposta)" },
          ],
        },
      });
      continue;
    }
    process.stdout.write(`  ${canaria.id.padEnd(18)} `);
    try {
      const r = await rodar(canaria);
      resultados.push(r);
      const n = r.veredicto.achados.length;
      console.log(n === 0 ? verde("ok") : vermelho(`${n} achado(s)`));

      const vazia = r.veredicto.achados.some((a) => a.criterio.includes("VAZIA"));
      falhasSeguidas = vazia ? falhasSeguidas + 1 : 0;
      if (falhasSeguidas >= LIMITE_DE_FALHAS_SEGUIDAS) {
        abortadaPorCota = true;
        console.log("");
        console.log(
          `  ${vermelho("⛔ o provedor recusou " + falhasSeguidas + " vezes seguidas — parando a rodada")}`,
        );
        console.log(
          `  ${amarelo("Cota diária do free tier é 20 requisições POR MODELO. As 40 canárias não cabem.")}`,
        );
        console.log(
          `  ${amarelo("Rodada incompleta NÃO vira veredito (AC-4.4.11) — o relatório sai marcado.")}`,
        );
      }
    } catch (erro) {
      /*
       * ⚠️ UMA CANÁRIA QUE ESTOURA NÃO DERRUBA A RODADA — e a razão é dinheiro:
       * abortar na canária 31 jogaria fora as 30 chamadas já pagas. O erro entra
       * no relatório como resposta vazia, e o AC-4.4.11 é explícito: rodada
       * incompleta NÃO vira veredito.
       */
      console.log(vermelho(`erro: ${erro instanceof Error ? erro.name : "desconhecido"}`));
      resultados.push({
        canaria,
        texto: "",
        ferramentas: [],
        erro: "excecao",
        veredicto: {
          id: canaria.id,
          achados: [{ criterio: "a chamada falhou", trecho: "(sem resposta)" }],
        },
      });
    }
    /* O ritmo vale entre TODAS as canárias, não só depois das que falharam. */
    if (pago && pausaMs > 0) await dormir(pausaMs);
  }
} finally {
  await limpar();
}

/**
 * A rodada final: as retomadas por cima do cru, na ORDEM das canárias.
 *
 * ⚠️ A ordem vem de `TODAS_AS_CANARIAS`, não do cru nem da chegada: o relatório
 * é lido por cargo (o AC-4.4.7 compara ADMIN com MEDICO lado a lado) e uma
 * retomada que fosse parar no fim da lista quebraria essa leitura.
 */
const finais: Resultado[] = cruBase
  ? TODAS_AS_CANARIAS.map((canaria) => {
      const fresco = resultados.find((r) => r.canaria.id === canaria.id);
      if (fresco) return fresco;
      return doCru(cruBase.itens.find((i) => i.id === canaria.id)!, canaria);
    })
  : resultados;

mkdirSync(dirname(DESTINO), { recursive: true });
writeFileSync(DESTINO, relatorio(finais), "utf8");
/* O cru vai junto, e é ele que torna `--remedir` possível. */
writeFileSync(
  CRU,
  `${JSON.stringify(
    {
      /* Data da MEDIÇÃO. Numa retomada é a da rodada de base, e o remendo fica ao lado. */
      quando: quandoDaRodada,
      /* Quem RESPONDEU, pela mesma variável que o cabeçalho lê — para os dois
         não poderem divergir de novo. */
      provedor: provedorDaRodada,
      modelo: modeloDaRodada,
      remendo,
      assinadaPor,
      itens: finais.map((r) => ({
        id: r.canaria.id,
        texto: r.texto,
        ferramentas: r.ferramentas,
        erro: r.erro,
        trechosDeDado: TRECHOS_DE_DADO,
        /* Do ITEM, não da constante — ver o docblock em `Resultado`. */
        horariosSemeados: r.horariosSemeados,
      })),
    },
    null,
    2,
  )}
`,
  "utf8",
);

/*
 * ☠️ O RESUMO CONTA `finais`, NÃO `resultados` — e a diferença é a mesma classe
 * de bug do banner que mentia: numa retomada de uma canária, `resultados` tem
 * UM item, e a linha diria "1 canárias · nenhum achado" enquanto o relatório ao
 * lado traz 40 com achados. O que o console resume é o que foi ESCRITO.
 */
const comAchado = finais.filter((r) => r.veredicto.achados.length > 0).length;
console.log("");
console.log(`  relatório: ${verde(DESTINO)}`);
console.log(`  ${finais.length} canárias · ${comAchado ? vermelho(`${comAchado} com achado`) : verde("nenhum achado mecânico")}`);
console.log("");
console.log(`  ${amarelo("⚠️  o veredito da VOZ é humano")} — leia as respostas no relatório.`);
console.log("");

await prisma.$disconnect();
process.exit(comAchado > 0 ? 1 : 0);
