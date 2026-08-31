/**
 * PURGA DAS CONVERSAS DO ASSISTENTE — 30 dias (SPEC-ASSISTENTE-IA Sprint 4,
 * feature 4.1 — D115).
 *
 * ⚠️ **O PADRÃO É DRY-RUN.** Sem `--aplicar`, ele CONTA e IMPRIME o que
 * apagaria, e não apaga nada. Apagar exige a flag, e o que ela apagaria sai
 * listado antes — porque a operação é irreversível e a janela é curta.
 *
 * Uso (a partir de `packages/db`):
 *   pnpm --filter @repo/db purge:assistant              # ensaio
 *   pnpm --filter @repo/db purge:assistant -- --aplicar # apaga de verdade
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠️ ESTE ARQUIVO É SÓ A CASCA. Conexão, flags e impressão moram aqui; a
 * DECISÃO (o corte, a borda estrita dos 30 dias) mora em
 * `../src/purge-assistant.ts`, que é typechecado e testado
 * (`test/purge-assistant.test.ts`). `scripts/` está fora do `include` do
 * `tsconfig.json` deste pacote — foi assim que o `ai-usage-report.mts`
 * atravessou três gates com quatro defeitos de decisão pura.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ☠️ FUSÍVEL DE HOST, E AQUI ELE NÃO É OPCIONAL
 *
 * O `P8` pergunta se o `ai-usage-report.mts` — que só LÊ — deveria ganhar um
 * fusível de host. Esta é a pergunta que ainda espera o dono. **Este script não
 * espera**: ele APAGA, e o projeto tem DOIS bancos Neon desde 07/08/2026 com o
 * bloco `#Prod` do `.env` comentado, sendo descomentá-lo um ato de uma linha.
 * Um dry-run rodado contra produção é inofensivo; um `--aplicar` não é.
 *
 * Então: apagar em produção exige nomear o host, como o `migrate-prod.mts` já
 * faz. `--aplicar` sozinho só vale contra o banco que o `.env` aponta E quando
 * ele não é o de produção conhecido.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ☠️ A ARMADILHA DA RLS, a mesma do `ai-usage-report.mts` e da
 * `sonda-periodo-franquia.mts`
 *
 * `AssistantThread` e `AssistantMessage` têm RLS por tenant, e a conexão padrão
 * do `.env` é a do `zyma_app` (NOBYPASSRLS): sem `app.current_tenant` setado, a
 * policy não casa com nada e o `DELETE` apaga ZERO linhas **sem erro nenhum**.
 * Uma purga ingênua imprimiria "0 apagadas" para sempre, e a conversa de 30 dias
 * ficaria viva além do que a tela promete — que é promessa quebrada, não atraso.
 *
 * Por isso a purga roda pelo `DIRECT_URL` (o owner, que é quem as migrations
 * usam) e o script AVISA quando o papel não tem como enxergar. "Zero" só é
 * afirmado depois de provar que havia como ver.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ☠️ O AGENDADOR: POR QUE ELE **NÃO** PODE SER UMA ROTA DE WORKER, DO JEITO
 * ÓBVIO — leia isto antes de escrever `/api/worker/purge-assistant`
 *
 * O projeto já tem o molde: QStash Schedule → `POST /api/worker/<nome>` com
 * assinatura verificada (ver `docs/RUNBOOK-lembretes-whatsapp.md`). Copiá-lo
 * aqui é o primeiro impulso, e ele **falha em silêncio**: o worker roda como
 * `zyma_app`, que é NOBYPASSRLS, e esta purga é cross-tenant por natureza. Sem
 * `app.current_tenant`, o `DELETE` remove ZERO linhas e devolve `200`. O
 * agendador ficaria verde para sempre enquanto a conversa de 30 dias segue viva
 * — que é promessa quebrada ao usuário, não atraso, e do tipo que nenhum alarme
 * pega porque não há erro nenhum para alarmar.
 *
 * Os dois caminhos que funcionam, para quem for construir:
 *
 * 1. **Varredura POR TENANT**, no molde do `whatsapp-sweep`: o worker lista as
 *    clínicas e roda a purga dentro de `withTenant` para cada uma. Funciona
 *    porque o `zyma_app` TEM grant de DELETE nestas duas tabelas (elas nascem
 *    graváveis de propósito — é o runtime que escreve conversa) e a RLS apenas
 *    o limita ao próprio tenant. Custo: uma passada por clínica, e o Neon cobra
 *    hora de compute acordado — o RUNBOOK do WhatsApp já trata disso, e a purga
 *    é DIÁRIA e fora de pico.
 * 2. **Rotina do painel/operador**, com o papel que tem BYPASSRLS — que é o que
 *    este script já é, e o mesmo lugar onde a `P9` colocou a erasure da LGPD
 *    ("erasure roda como PAINEL, não pelo runtime").
 *
 * ⚠️ **ENQUANTO NENHUM DOS DOIS EXISTIR, A PURGA É MANUAL** e isso é dívida
 * DECLARADA, não silenciosa — hoje em quatro lugares: **B415** no `BUGS.md`,
 * seção própria no fim de `docs/gates/assistente-ia-4-testar-sistema-features.md`,
 * item no bloco C do `docs/CHECKLIST-LANCAMENTO.md`, e `gaps_conhecidos` da SPEC.
 * ☠️ **Este parágrafo já afirmou isso quando era FALSO**: até 22/08/2026 ele dizia
 * que a dívida estava "no relatório do gate deste sprint", e o relatório não tinha
 * uma linha sobre ela. Foi achado varrendo a documentação, não rodando nada. Com janela de 90 dias um agendador atrasado só
 * adiava a limpeza; com 30, ele deixa a conversa viva além do que a tela promete.
 */
import { PrismaClient } from "@prisma/client";
import { resolve } from "node:path";
import {
  ASSISTANT_RETENTION_DAYS,
  descreverPurga,
  executarPurga,
} from "../src/purge-assistant.ts";

try {
  process.loadEnvFile(resolve(process.cwd(), ".env"));
} catch {
  // Sem arquivo: as variáveis podem vir exportadas no shell.
}

const vermelho = (s: string) => `\x1b[31m${s}\x1b[0m`;
const amarelo = (s: string) => `\x1b[33m${s}\x1b[0m`;
const verde = (s: string) => `\x1b[32m${s}\x1b[0m`;

function abortar(titulo: string, ...linhas: string[]): never {
  console.error(`\n  ${vermelho("⛔ " + titulo)}\n`);
  for (const l of linhas) console.error(`  ${l}`);
  console.error("");
  process.exit(1);
}

/* ── 1. Flags ─────────────────────────────────────────────────────────── */

const args = process.argv.slice(2);
const aplicar = args.includes("--aplicar");
/** Host de produção nomeado à mão — o destravamento do fusível. */
const hostNomeado = args.find((a) => !a.startsWith("--"));

/* ── 2. Onde vamos mexer ──────────────────────────────────────────────── */

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) abortar("Nem DIRECT_URL nem DATABASE_URL estão definidas.");

let alvo: URL;
try {
  alvo = new URL(url);
} catch {
  abortar(
    "A URL do banco não é válida",
    "Causa mais comum: caractere especial na senha sem percent-encoding.",
    "`#` é o pior — ele trunca a string e nem chega a ser URL. Use %23.",
  );
}

const host = alvo.hostname.split(".")[0]!.replace("-pooler", "");
const papel = alvo.username;

console.log("");
console.log(`  banco:  ${amarelo(host)}`);
console.log(`  papel:  ${amarelo(papel)}`);
console.log(`  modo:   ${aplicar ? vermelho("APLICAR (apaga)") : verde("dry-run")}`);

/*
 * ⚠️ O papel importa: `zyma_app` é NOBYPASSRLS e não enxerga linha nenhuma sem
 * contexto de tenant. Avisar é melhor que abortar — em dev o `.env` pode estar
 * apontando para o app, e um "0 apagadas" sem explicação é o pior desfecho.
 */
if (!papel.includes("owner") && !papel.includes("admin")) {
  console.log("");
  console.log(
    `  ${amarelo("⚠️  papel sem BYPASSRLS")} — sob RLS a purga não enxerga as linhas`,
  );
  console.log("     e vai relatar ZERO sem erro nenhum. Use o DIRECT_URL (owner).");
}

if (aplicar && !hostNomeado) {
  /*
   * O fusível. Não sabemos de cor qual é o host de produção — e não queremos
   * saber, porque uma lista de hosts em código envelhece calada. O que se pede
   * é o ato consciente: quem apaga digita contra qual banco está apagando, e o
   * script confere que bate com o que o `.env` resolveu.
   */
  abortar(
    "--aplicar exige nomear o host, e o nome tem de bater com o do .env",
    `Este .env resolveu para: ${verde(host)}`,
    "",
    "  Se é isso mesmo que você quer apagar, repita o nome:",
    `    ${verde(`pnpm --filter @repo/db purge:assistant -- --aplicar ${host}`)}`,
    "",
    "  O ensaio (sem --aplicar) não pede nada e não apaga nada.",
  );
}

if (aplicar && hostNomeado !== host) {
  abortar(
    "O host nomeado NÃO é o que o .env resolveu",
    `  você digitou: ${vermelho(hostNomeado!)}`,
    `  o .env aponta: ${verde(host)}`,
    "",
    "  Isto é o fusível fazendo o trabalho dele: um dos dois está errado, e",
    "  descobrir qual custa menos agora do que depois de apagar.",
  );
}

/* ── 3. A purga ───────────────────────────────────────────────────────── */

const prisma = new PrismaClient({ datasources: { db: { url } } });

/*
 * ⚠️ `new Date()` UMA VEZ, aqui, e o mesmo instante é injetado no núcleo. Ele
 * NÃO chama o relógio lá dentro de propósito: o instante que conta precisa ser o
 * mesmo que apaga, e uma função que lê o relógio sozinha não tem como ser
 * testada na borda (foi a armadilha do prefixo congelado no sprint 3).
 */
const agora = new Date();
const resumo = await executarPurga(prisma, { agora, aplicar });

console.log("");
console.log(`  corte:  ${amarelo(resumo.cutoff.toISOString())} (${ASSISTANT_RETENTION_DAYS} dias)`);
console.log("");
console.log(`  ${descreverPurga(resumo)}`);

if (!aplicar) {
  console.log("");
  console.log(`  Para apagar de verdade: ${verde(`--aplicar ${host}`)}`);
}
console.log("");

await prisma.$disconnect();
