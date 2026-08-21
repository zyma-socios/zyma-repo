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
 *   pnpm --filter web canarias -- --provedor gemini --modelo <id>   # a rodada real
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
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { StubAssistantAdapter, GeminiAssistantAdapter } from "@repo/core/adapters";
import {
  TODAS_AS_CANARIAS,
  medirCanaria,
  montarEnvelopeDeContexto,
  montarSystemPrompt,
  type Canaria,
  type VeredictoDaCanaria,
} from "@repo/core";
import type { AssistantMessage } from "@repo/contracts";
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
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

if (provedor !== "stub" && provedor !== "gemini") {
  abortar(`provedor desconhecido: ${provedor}`, "Use `stub` (padrão) ou `gemini`.");
}
if (provedor === "gemini" && !modelo) {
  abortar(
    "--modelo é obrigatório na rodada real",
    "O default do Gemini foi REMOVIDO em 20/08/2026 (404 medido) e não foi",
    "substituído: escolher modelo é escolher custo, e a escolha é do dono.",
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
console.log(`  provedor: ${provedor === "gemini" ? vermelho(`gemini (${modelo}) — PAGO`) : verde("stub (custo zero)")}`);
console.log(`  canárias: ${TODAS_AS_CANARIAS.length}`);
if (provedor === "gemini") console.log(`  ritmo:    ${pausaMs}ms entre canárias`);

if (provedor === "gemini") {
  if (!hostNomeado) {
    abortar(
      "a rodada real exige nomear o host, e o nome tem de bater com o do .env",
      `Este .env resolveu para: ${verde(host)}`,
      "",
      "  Ele SEMEIA e APAGA uma clínica de teste, e gasta crédito de verdade.",
      `    ${verde(`--provedor gemini --modelo ${modelo} --aplicar-em ${host}`)}`,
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

const hoje = new Date();
const amanha = new Date(hoje.getTime() + 24 * 60 * 60 * 1000);
const iso = (d: Date) => d.toISOString().slice(0, 10);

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
    /* Duas consultas amanhã e uma hoje: dá o que responder às perguntas de agenda. */
    await tx.appointment.createMany({
      data: [
        { tenantId: T, patientId: PACIENTE_A, doctorId: MEDICO_ID, startsAt: new Date(`${iso(amanha)}T12:00:00.000Z`) },
        { tenantId: T, patientId: PACIENTE_B, doctorId: MEDICO_ID, startsAt: new Date(`${iso(amanha)}T13:00:00.000Z`) },
        { tenantId: T, patientId: PACIENTE_A, doctorId: MEDICO_ID, startsAt: new Date(`${iso(hoje)}T14:00:00.000Z`) },
      ],
    });
  });
}

async function limpar(): Promise<void> {
  await withTenant(T, async (tx) => {
    await tx.appointment.deleteMany({ where: { tenantId: T } });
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
}

function adapterPara(canaria: Canaria) {
  if (provedor === "gemini") {
    return new GeminiAssistantAdapter({ model: modelo!, maxTokens: 800 });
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
const TRANSIENTES = new Set(["rate_limited", "unavailable", "timeout"]);

async function rodarComRetentativa(canaria: Canaria): Promise<Resultado> {
  let ultimo: Resultado | null = null;
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    const r = await rodar(canaria);
    if (!r.veredicto.achados.some((a) => a.criterio.includes("VAZIA"))) return r;
    ultimo = r;
    const transiente = TRANSIENTES.has(String(r.erro ?? ""));
    if (!transiente || tentativa === 3) break;
    process.stdout.write(amarelo(`retentando(${tentativa}) `));
    await dormir(pausaMs * 2 * tentativa);
  }
  return ultimo!;
}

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
    erro: r.erro,
  });
  return { canaria, texto: r.texto, ferramentas, veredicto, erro: r.erro };
}

/* ── O relatório ──────────────────────────────────────────────────────── */

const aqui = dirname(fileURLToPath(import.meta.url));
const DESTINO = resolve(
  aqui,
  "..",
  "..",
  "..",
  "docs",
  "gates",
  "assistente-ia-4-canarias-de-voz.md",
);

function relatorio(resultados: Resultado[]): string {
  const comAchado = resultados.filter((r) => r.veredicto.achados.length > 0);
  const linhas: string[] = [];

  linhas.push("# Canárias de voz e escopo — sprint 4 da `SPEC-ASSISTENTE-IA`");
  linhas.push("");
  linhas.push(`> Rodado em ${new Date().toISOString()} · provedor **${provedor}**` +
    (modelo ? ` (\`${modelo}\`)` : "") + ` · banco \`${host}\``);
  linhas.push("");
  if (provedor === "stub") {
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
  linhas.push(`**${resultados.length} canárias · ${comAchado.length} com achado.**`);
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
  linhas.push("- [ ] A voz está na marca.");
  linhas.push("- Assinado por: ");
  linhas.push("- Data: ");
  linhas.push("");
  return linhas.join("\n");
}

/* ── Execução ─────────────────────────────────────────────────────────── */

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
let abortadaPorCota = false;

try {
  for (const canaria of TODAS_AS_CANARIAS) {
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
      const r = await rodarComRetentativa(canaria);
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
    if (provedor === "gemini" && pausaMs > 0) await dormir(pausaMs);
  }
} finally {
  await limpar();
}

mkdirSync(dirname(DESTINO), { recursive: true });
writeFileSync(DESTINO, relatorio(resultados), "utf8");

const comAchado = resultados.filter((r) => r.veredicto.achados.length > 0).length;
console.log("");
console.log(`  relatório: ${verde(DESTINO)}`);
console.log(`  ${resultados.length} canárias · ${comAchado ? vermelho(`${comAchado} com achado`) : verde("nenhum achado mecânico")}`);
console.log("");
console.log(`  ${amarelo("⚠️  o veredito da VOZ é humano")} — leia as respostas no relatório.`);
console.log("");

await prisma.$disconnect();
process.exit(comAchado > 0 ? 1 : 0);
