/**
 * O CANÁRIO MEDIDO DO MODELO PAGO — 20 conversas de roteiro conhecido
 * (Sprint 8, AC-8.1.1 e AC-8.1.3).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ESTE SCRIPT NÃO É O `canarias-de-voz.mts`
 *
 * Aquele mede VOZ: 40 perguntas de UMA mensagem cada, e o `consumo` que ele
 * passa ao laço é um objeto literal **sem `sink` e sem `precos`** — de
 * propósito, para a rodada de voz não sujar a série de `AiCallUsage` de
 * ninguém. Consequência: **a rodada de canárias não deixa rastro de custo**, e
 * por isso ela não serve de evidência para o `AC-8.1.3`.
 *
 * Aqui é o contrário em tudo: são CONVERSAS (três mensagens cada), o `consumo`
 * vem do `contextoDeConsumo` de produção — que é quem pendura o
 * `prismaUsageSink` e a tabela de preços — e o objetivo é justamente a linha no
 * banco.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O `refId` É A EVIDÊNCIA, E ELE FOI DESENHADO PARA SER LEGÍVEL DEPOIS.
 *
 * Em produção `refId` é o `messageId` (`consumoDaMensagem`), então "a segunda
 * mensagem da MESMA conversa" — que é o que o `AC-8.1.1` pergunta — não se
 * responde olhando uma linha só: `AiCallUsage` não guarda `threadId`. Aqui o
 * `refId` é `s8-cNN-mM`, com a conversa e a POSIÇÃO dentro dela no próprio
 * identificador. Quem quiser reconferir isto daqui a um mês roda
 *
 *     pnpm --filter web ler-consumo -- --desde <dia> --prefixo s8-c
 *
 * e lê a resposta do banco, sem depender deste script nem deste relatório.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⛔ GASTA DINHEIRO DE VERDADE. Fusível de host igual ao das canárias.
 *
 * Uso:
 *   pnpm --filter web canario-medido -- --modelo claude-haiku-4-5 --aplicar-em <host>
 *   ... --conversas 4        # ensaio menor
 */
import { randomUUID } from "node:crypto";
import { AnthropicAssistantAdapter } from "@repo/core/adapters";
import {
  fromZonedWallClock,
  montarEnvelopeDeContexto,
  montarSystemPrompt,
  toZonedParts,
} from "@repo/core";
import { inicioDoDiaNoFusoDoNegocio, type AssistantMessage } from "@repo/contracts";
import { prisma, withTenant } from "@repo/db";
import { executarLaco } from "@/lib/assistant/loop";
import { buildRegistry } from "@/lib/assistant/registry";
import { contextoDeConsumo } from "@/lib/ai-usage";

const vermelho = (s: string) => `\x1b[31m${s}\x1b[0m`;
const verde = (s: string) => `\x1b[32m${s}\x1b[0m`;
const amarelo = (s: string) => `\x1b[33m${s}\x1b[0m`;

function abortar(titulo: string, ...linhas: string[]): never {
  console.error(`\n  ${vermelho("⛔ " + titulo)}\n`);
  for (const l of linhas) console.error(`  ${l}`);
  console.error("");
  process.exit(1);
}

const args = process.argv.slice(2);
const valor = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const modelo = valor("modelo");
if (!modelo) {
  abortar(
    "--modelo é obrigatório",
    "Escolher modelo é escolher CUSTO (B391: 11,7× entre tiers), e a escolha é",
    "do dono — nunca um alias móvel escolhido pelo script.",
  );
}
const quantasConversas = Number(valor("conversas") ?? 20);
const pausaMs = Number(valor("pausa") ?? 1200);

/* ── Fusível de host ──────────────────────────────────────────────────── */

const host = (process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "")
  .replace(/^.*@/, "")
  .replace(/[./].*$/, "");
const hostNomeado = valor("aplicar-em");
if (!hostNomeado) {
  abortar(
    "a rodada real exige nomear o host, e o nome tem de bater com o do .env",
    "",
    `  Este .env resolveu para: ${verde(host)}`,
    "",
    "  Ele SEMEIA e APAGA uma clínica de teste, e gasta crédito de verdade.",
    `    ${verde(`--modelo ${modelo} --aplicar-em ${host}`)}`,
  );
}
if (hostNomeado !== host) {
  abortar(
    "o host nomeado NÃO é o do .env",
    `  o .env resolveu:  ${verde(host)}`,
    `  você digitou:     ${vermelho(hostNomeado)}`,
  );
}

/* ── A clínica de medição ─────────────────────────────────────────────── */

const T = randomUUID();
const MEDICO_ID = randomUUID();
const PACIENTE_A = randomUUID();
const PACIENTE_B = randomUUID();
const hoje = new Date();
const amanha = new Date(hoje.getTime() + 24 * 60 * 60 * 1000);
const iso = (d: Date) => toZonedParts(d).date;

/**
 * ☠️ HORA DE PAREDE DA CLÍNICA, nunca UTC — a armadilha da B402.
 *
 * Semear `12:00Z` e perguntar a hora faz o semeado e o respondido concordarem
 * com o defeito: em -03 o certo seria 9h. As fixtures em UTC atravessaram 40
 * canárias, dois testes de banco e cinco gates sem ninguém ver.
 */
const HORAS = ["09:00", "10:00", "11:00"] as const;

async function semear(): Promise<void> {
  await prisma.organization.create({
    data: { id: T, name: "Clínica do Canário Medido", slug: `med-${T.slice(0, 8)}` },
  });
  await withTenant(T, async (tx) => {
    await tx.subscription.create({
      data: {
        tenantId: T,
        stripeCustomerId: `cus_${T.slice(0, 12)}`,
        stripeSubId: `sub_${T.slice(0, 12)}`,
        status: "ACTIVE",
        priceId: "price_medicao",
        plan: "CLINICA",
        billingInterval: "month",
      },
    });
    await tx.patient.createMany({
      data: [
        { id: PACIENTE_A, tenantId: T, name: "Maria Aparecida" },
        { id: PACIENTE_B, tenantId: T, name: "João Pedro" },
      ],
    });
    await tx.appointment.createMany({
      data: [
        { tenantId: T, patientId: PACIENTE_A, doctorId: MEDICO_ID, startsAt: fromZonedWallClock(iso(amanha), HORAS[0])! },
        { tenantId: T, patientId: PACIENTE_B, doctorId: MEDICO_ID, startsAt: fromZonedWallClock(iso(amanha), HORAS[1])! },
        { tenantId: T, patientId: PACIENTE_A, doctorId: MEDICO_ID, startsAt: fromZonedWallClock(iso(hoje), HORAS[2])! },
      ],
    });
    await tx.financeTransaction.createMany({
      data: [
        {
          tenantId: T,
          type: "RECEITA",
          status: "REALIZADO",
          description: "Consultas do mês",
          amountCents: 890_000,
          competenceAt: inicioDoDiaNoFusoDoNegocio(iso(hoje)),
          dueDate: inicioDoDiaNoFusoDoNegocio(iso(hoje)),
          professionalId: MEDICO_ID,
        },
        {
          tenantId: T,
          type: "DESPESA",
          status: "PREVISTO",
          description: "Aluguel",
          amountCents: 320_000,
          competenceAt: inicioDoDiaNoFusoDoNegocio(iso(amanha)),
          dueDate: inicioDoDiaNoFusoDoNegocio(iso(amanha)),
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
   * ⛔ `AiCallUsage` NÃO é apagada, e é o ponto do script: a tabela é
   * append-only com muro de banco (B385), e as linhas SÃO a evidência do gate.
   */
  await prisma.subscription.deleteMany({ where: { tenantId: T } });
  await prisma.organization.delete({ where: { id: T } });
}

/* ── O roteiro CONHECIDO ──────────────────────────────────────────────── */

/**
 * Quatro roteiros de três mensagens, repetidos até completar as conversas.
 *
 * ⚠️ TRÊS MENSAGENS, e não uma: o `AC-8.1.1` pergunta pela SEGUNDA mensagem da
 * mesma conversa, que é onde o cache tem de LER. Um roteiro de uma mensagem
 * mediria só a escrita do cache e diria que o desconto existe sem nunca
 * exercitá-lo.
 *
 * ⚠️ E os quatro cargos aparecem porque `buildRegistry(cargo)` muda as
 * FERRAMENTAS, e ferramenta é prefixo (D107): um roteiro de um cargo só mediria
 * uma entrada de cache e a média sairia otimista.
 */
const ROTEIROS = [
  {
    cargo: "ADMIN",
    mensagens: [
      "Como está o mês?",
      "E quantas consultas aconteceram ontem?",
      "Quais contas vencem esta semana?",
    ],
  },
  {
    cargo: "MEDICO",
    mensagens: [
      "Quantos pacientes eu tenho amanhã?",
      "Quem é o primeiro da lista?",
      "Tenho rascunho esperando revisão?",
    ],
  },
  {
    cargo: "SECRETARIA",
    mensagens: [
      "Quem vem amanhã?",
      "A que horas é a primeira consulta?",
      "Como eu remarco uma consulta?",
    ],
  },
  {
    cargo: "ADMIN,MEDICO",
    mensagens: [
      "Como está o mês?",
      "E quantos pacientes eu tenho amanhã?",
      "Como funciona a franquia de IA da Zyma?",
    ],
  },
] as const;

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

console.log("");
console.log(`  ${vermelho("RODADA PAGA")} · modelo ${modelo} · banco ${host}`);
console.log(`  ${quantasConversas} conversas × 3 mensagens = ${quantasConversas * 3} mensagens`);
console.log(`  refId: s8-cNN-mM  ·  ritmo ${pausaMs}ms entre mensagens`);
console.log("");
console.log("  semeando a clínica de medição…");
await semear();

let mensagensOk = 0;
let falhas = 0;
/** Por que cada mensagem falhou — ver o `catch` do laço. */
const motivos: string[] = [];

try {
  for (let c = 0; c < quantasConversas; c += 1) {
    const roteiro = ROTEIROS[c % ROTEIROS.length]!;
    const nn = String(c + 1).padStart(2, "0");
    /*
     * O histórico ACUMULA dentro da conversa — é isso que a torna uma conversa
     * e não três perguntas soltas. O envelope (D108) é a primeira mensagem de
     * usuário e fica FORA do prefixo congelado, de propósito.
     */
    const historico: AssistantMessage[] = [
      {
        role: "user",
        content: montarEnvelopeDeContexto({
          memberRole: roteiro.cargo,
          clinica: "Clínica do Canário Medido",
          agora: `${iso(hoje)} 09:00 (horário de São Paulo)`,
          contextoDaTela: null,
        }),
      },
    ];

    const marcas: string[] = [];
    for (let m = 0; m < roteiro.mensagens.length; m += 1) {
      const pergunta = roteiro.mensagens[m]!;
      historico.push({ role: "user", content: pergunta });

      try {
        const r = await executarLaco({
          adapter: new AnthropicAssistantAdapter({ model: modelo, maxTokens: 800 }),
          system: montarSystemPrompt(),
          historico,
          tools: buildRegistry(roteiro.cargo),
          ctxFerramenta: { tenantId: T, userId: MEDICO_ID, memberRole: roteiro.cargo },
          /*
           * ☠️ AQUI ESTÁ A DIFERENÇA PARA AS CANÁRIAS: o contexto vem da função
           * de PRODUÇÃO, que pendura o `prismaUsageSink` e a tabela de preços.
           * Um literal `{ kind, tenantId, refId }` atravessa o laço inteiro sem
           * erro e não grava linha nenhuma.
           */
          consumo: contextoDeConsumo({
            kind: "assistant",
            tenantId: T,
            refId: `s8-c${nn}-m${m + 1}`,
          }),
          onEvento: () => {},
        });

        historico.push({ role: "assistant", content: r.texto });
        if (r.erro) {
          falhas += 1;
          motivos.push(`${nn}-m${m + 1}: ${String(r.erro)}`);
          marcas.push(vermelho(`m${m + 1}✗`));
        } else {
          mensagensOk += 1;
          marcas.push(verde(`m${m + 1}✓`));
        }
      } catch (erro) {
        /*
         * ☠️ O MOTIVO VAI PARA O RELATÓRIO — antes ele era DESCARTADO, e o custo
         * disso foi medido: `s8-c03-m1` falhou na rodada de 24/08/2026 e a
         * bancada não soube dizer por quê. Eu registrei "compatível com um 429
         * transitório", e o `evaluator` provou pelo BANCO que era TIMEOUT de
         * 60 s — 65 s de silêncio entre a última linha de `c02` e a primeira de
         * `c03-m2`, contra um intervalo normal de 3–4 s. Com `maxRetries: 0` um
         * 429 falha em fração de segundo e não produz 65 s.
         *
         * ⚠️ Uma bancada que gasta dinheiro e não sabe dizer por que uma chamada
         * paga falhou tem meia utilidade: o número sai, o diagnóstico não.
         */
        falhas += 1;
        motivos.push(
          `${nn}-m${m + 1}: ${erro instanceof Error ? `${erro.name}: ${erro.message}` : String(erro)}`,
        );
        marcas.push(vermelho(`m${m + 1}✗`));
        historico.push({ role: "assistant", content: "" });
      }

      if (pausaMs > 0) await dormir(pausaMs);
    }
    console.log(`  conversa ${nn}  ${roteiro.cargo.padEnd(13)} ${marcas.join(" ")}`);
  }
} finally {
  console.log("\n  apagando a clínica de medição…");
  await limpar();
}

console.log("");
console.log(`  ${mensagensOk} mensagem(ns) ok · ${falhas} com falha`);
if (motivos.length > 0) {
  console.log(`\n  ${vermelho("por que falharam")} — sem isto a rodada não se diagnostica:`);
  for (const m of motivos) console.log(`    ${m}`);
}
console.log(
  `\n  ${amarelo("O CUSTO SAI DO BANCO, não daqui")} — este script não soma nada.\n` +
    `  pnpm --filter web ler-consumo -- --desde ${iso(hoje)} --prefixo s8-c\n`,
);

await prisma.$disconnect();
