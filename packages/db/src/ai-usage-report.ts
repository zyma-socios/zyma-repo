import { mesNoFusoDoNegocio, microsEmReais } from "@repo/contracts";

/**
 * O NÚCLEO PURO DO `ai-usage:report` — tudo que decide, agrupa e formata.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POR QUE ESTE ARQUIVO EXISTE (B380–B383, B396)
 *
 * O relatório vivia inteiro em `scripts/ai-usage-report.mts`, com `PrismaClient`
 * e `process.exit` no escopo do módulo — ou seja, **impossível de importar sem
 * executar**, e por isso sem um único teste. Ele atravessou TRÊS gates assim, e
 * os quatro defeitos que a leva de 20/08 fechou eram todos de DECISÃO pura
 * (qual período, o que dizer de um zero), não de banco.
 *
 * ⚠️ E havia um agravante estrutural: `packages/db/tsconfig.json` inclui
 * `["src", "prisma", "test"]` — **`scripts/` fica de fora**, então
 * `pnpm --filter @repo/db check-types` NUNCA olhou para aquele arquivo. Pôr o
 * núcleo aqui em `src/` não é organização: é o que faz o `tsc` e o `vitest`
 * alcançarem esta lógica pela primeira vez.
 *
 * O script continua sendo a casca: conexão, RLS, e imprimir.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O FIO QUE UNE OS QUATRO BUGS: "R$ 0,00" QUE SE LÊ COMO RESPOSTA
 *
 * Nenhum deles fazia o relatório mostrar um número ERRADO. Os quatro faziam o
 * leitor ler **"R$ 0,00"** onde a resposta honesta era **"não sei"** — período
 * que não foi consultado (B380), período impossível (B381), linhas fora do
 * alcance da RLS (B382), e causa AFIRMADA sem ser conhecida (B383). Zero com
 * cara de resposta encerra a investigação, e é por isso que isto é 🟡 e não 🔵.
 */

/** `2026-08`. O mesmo formato do `period` gravado e do `UsageCounter`. */
export const FORMATO_DE_PERIODO = /^\d{4}-\d{2}$/;

/**
 * O ano mais antigo que faz sentido perguntar. O produto não existia antes; um
 * ano anterior a isto é dedo escorregando, e a resposta certa é reclamar, não
 * devolver zero linhas com ar de conclusão.
 */
export const ANO_MINIMO = 2024;

export type PeriodoResolvido =
  | { ok: true; period: string; origem: "argumento" | "mes-corrente" }
  | { ok: false; erro: string };

/**
 * Decide QUAL período o relatório vai ler — e recusa em vez de chutar.
 *
 * ☠️ B380 — O ARGUMENTO VAZIO ESCAPAVA DAS DUAS GUARDAS.
 *
 * O código era:
 *
 *     if (argumento && !FORMATO.test(argumento)) { erro }
 *     const period = argumento ?? mesNoFusoDoNegocio(new Date());
 *
 * Com `argumento === ""` as duas guardas erram, em sentidos OPOSTOS, e é a
 * combinação que faz o estrago: `""` é **falsy** (então a validação é pulada) e
 * ao mesmo tempo **não é nullish** (então o `??` para nele). Resultado:
 * `period = ""`, a consulta vai ao banco com `period: ""`, volta vazia — e o
 * cabeçalho imprime **"(mês corrente)"**, porque o mesmo `argumento ? … : …`
 * também lê `""` como ausente. O relatório AFIRMA ter consultado o mês corrente
 * sem nunca o ter consultado.
 *
 * ⚠️ E `pnpm ai-usage:report "$MES"` com `MES` vazia **é o modo normal de chamar
 * em cron** — a variável que não expandiu é o caso comum, não o exótico.
 *
 * A escolha aqui é RECUSAR, não cair no mês corrente: string vazia é quase
 * sempre uma variável que não expandiu, e adivinhar a intenção esconderia o
 * defeito de quem chamou. Quem quer o mês corrente **omite** o argumento — e a
 * mensagem de erro diz isso.
 *
 * ☠️ B381 — VALIDAVA A FORMA, NÃO A FAIXA.
 *
 * `/^\d{4}-\d{2}$/` aprova `2026-13` e `9999-99`: quatro dígitos, hífen, dois
 * dígitos. Os dois iam ao banco, voltavam vazios e imprimiam **R$ 0,00 com
 * exit 0** — indistinguível de um mês sem gasto. Mês fora de 01–12 e ano fora
 * da faixa plausível passam a ser ERRO.
 *
 * `agora` entra por parâmetro (e não `new Date()` aqui dentro) porque é o que
 * torna o teto do ano testável sem congelar relógio — e porque o mês corrente
 * tem de sair do MESMO instante que o resto da decisão.
 */
export function resolverPeriodo(argumento: string | undefined, agora: Date): PeriodoResolvido {
  if (argumento === undefined) {
    return { ok: true, period: mesNoFusoDoNegocio(agora), origem: "mes-corrente" };
  }

  if (argumento.trim() === "") {
    return {
      ok: false,
      erro:
        'Período VAZIO. Isto quase sempre é uma variável que não expandiu (ex.: `ai-usage:report "$MES"` com $MES vazia).\n' +
        "Para o mês corrente, OMITA o argumento — o relatório não adivinha, porque adivinhar aqui imprimiria R$ 0,00 de um mês que ninguém consultou.",
    };
  }

  if (!FORMATO_DE_PERIODO.test(argumento)) {
    return { ok: false, erro: `Período inválido: "${argumento}". Use AAAA-MM (ex.: 2026-08).` };
  }

  const [anoTexto, mesTexto] = argumento.split("-") as [string, string];
  const ano = Number(anoTexto);
  const mes = Number(mesTexto);

  if (mes < 1 || mes > 12) {
    return {
      ok: false,
      erro: `Mês inválido em "${argumento}": ${mesTexto} não está entre 01 e 12. Um período impossível voltaria vazio e se leria como "não gastamos nada".`,
    };
  }

  const anoMaximo = agora.getUTCFullYear() + 1;
  if (ano < ANO_MINIMO || ano > anoMaximo) {
    return {
      ok: false,
      erro: `Ano fora da faixa plausível em "${argumento}": ${anoTexto} não está entre ${ANO_MINIMO} e ${anoMaximo}. Um período impossível voltaria vazio e se leria como "não gastamos nada".`,
    };
  }

  return { ok: true, period: argumento, origem: "argumento" };
}

/**
 * A migration que criou a coluna `thinkingTokens` (`20260820140000`), como
 * instante. É a fronteira entre *"não pensou"* e *"não foi medido"*.
 */
export const MEDICAO_DE_RACIOCINIO_COMECOU_EM = new Date("2026-08-20T14:00:00.000Z");

/** O que o relatório precisa de cada linha. */
export interface LinhaLida {
  kind: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  thinkingTokens: number;
  costMicros: number;
  priceRuleId: string | null;
  createdAt: Date;
}

/** Uma linha do relatório: a soma de um grupo (um `kind`, ou um modelo). */
export interface Soma {
  rotulo: string;
  chamadas: number;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  /** Quanto da SAÍDA foi raciocínio. JÁ ESTÁ dentro de `outputTokens` (B388). */
  thinkingTokens: number;
  costMicros: number;
  /** Chamadas sem regra de preço — custo 0 que NÃO significa "de graça" (B383). */
  semPreco: number;
  /**
   * Chamadas anteriores à migration do raciocínio (B396). Nelas o `0` da coluna
   * de raciocínio é **não medido**, e some no agregado se ninguém contar.
   */
  anterioresAMedicaoDeRaciocinio: number;
}

/**
 * Agrupa por uma chave e soma. A ordem de saída é do mais caro para o mais barato.
 *
 * ☠️ B396 — `anterioresAMedicaoDeRaciocinio` existe porque o agregado misturava
 * DUAS populações sem dizer. O cabeçalho dava a regra (*"0 antes de 2026-08-20
 * significa não medido, não 'não pensou'"*) e o relatório **não imprimia data
 * nenhuma**, então quem lia o número não tinha como aplicar a regra que acabara
 * de ler. As duas causas de zero coexistem hoje na mesma tabela: a linha real do
 * entregável de 20/08 tem `thinkingTokens = 0` **legítimo**, porque o
 * `flash-lite` não pensa.
 */
export function somarPor(linhas: LinhaLida[], chave: (l: LinhaLida) => string): Soma[] {
  const mapa = new Map<string, Soma>();
  for (const linha of linhas) {
    const rotulo = chave(linha);
    const atual = mapa.get(rotulo) ?? {
      rotulo,
      chamadas: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      thinkingTokens: 0,
      costMicros: 0,
      semPreco: 0,
      anterioresAMedicaoDeRaciocinio: 0,
    };
    atual.chamadas += 1;
    atual.inputTokens += linha.inputTokens;
    atual.outputTokens += linha.outputTokens;
    atual.cacheWriteTokens += linha.cacheWriteTokens;
    atual.cacheReadTokens += linha.cacheReadTokens;
    atual.thinkingTokens += linha.thinkingTokens;
    atual.costMicros += linha.costMicros;
    if (linha.priceRuleId === null) atual.semPreco += 1;
    if (linha.createdAt < MEDICAO_DE_RACIOCINIO_COMECOU_EM) {
      atual.anterioresAMedicaoDeRaciocinio += 1;
    }
    mapa.set(rotulo, atual);
  }
  return [...mapa.values()].sort((a, b) => b.costMicros - a.costMicros);
}

/**
 * Micros → "R$ 0,0027". QUATRO casas de propósito: uma mensagem barata do
 * assistente custa menos de um centavo, e duas casas transformariam o mês inteiro
 * em R$ 0,00 — que é exatamente a cegueira que esta SPEC existe para fechar.
 */
export function emReais(micros: number): string {
  return microsEmReais(micros).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
}

/**
 * A frase que descreve o ALCANCE desta leitura (B382).
 *
 * ☠️ POR QUE A FRASE ANTIGA ERA CURTA DEMAIS: ela dizia *"linhas de tenant NULO
 * ficam de fora"*, e o buraco é MAIOR que isso. A varredura sob RLS itera sobre
 * as `Organization` que existem AGORA; qualquer linha de `AiCallUsage` cujo
 * `tenantId` não corresponda a uma delas é invisível — e o caminho realista para
 * isso não é o tenant nulo, é **churn**: a clínica saiu, a linha de consumo
 * ficou. Quantificado no gate: no mesmo período, `zyma_app` via **R$ 0,0094** e
 * o owner via **R$ 0,4094** — **97,7% do gasto fora da leitura**.
 *
 * ⚠️ E A PARTE DESCONFORTÁVEL, que é justamente a que precisa estar escrita:
 * **sob RLS não há como CONTAR o que não se enxerga.** Um `count` também passa
 * pela policy. Então este relatório não imprime "N linhas fora" — ele imprime
 * que a diferença EXISTE, que o tamanho dela é **desconhecido desta posição**, e
 * qual comando a mede. Inventar um N seria trocar um zero enganoso por um
 * número enganoso.
 *
 * ⛔ E a saída NÃO é rodar como owner por padrão (decisão do dono, 20/08): isso
 * trocaria honestidade por privilégio, e privilégio em script de rotina foi como
 * este banco foi apagado em agosto.
 */
export function descreverEscopo(entrada: {
  usuario: string;
  bypassrls: boolean;
  organizacoesVarridas: number;
}): string[] {
  if (entrada.bypassrls) {
    return [
      `${entrada.usuario} (BYPASSRLS — base inteira, inclusive tenant nulo e tenant sem Organization)`,
    ];
  }
  return [
    `${entrada.usuario} (sob RLS — ${entrada.organizacoesVarridas} clínica(s) varrida(s))`,
    "⚠️  ESTA LEITURA É PARCIAL, e o tamanho da parte que falta é DESCONHECIDO daqui.",
    "    Ficam de fora as linhas cujo `tenantId` não é uma `Organization` viva —",
    "    tenant NULO e, o caso realista, clínica que saiu (churn) deixando o",
    "    consumo para trás. Sob RLS nem um `count` alcança essas linhas, então",
    "    este número NÃO é o total da Zyma e não deve ser lido como tal.",
    "    Para o total: rode com o `DIRECT_URL` (`neondb_owner` em dev,",
    "    `zyma_admin` em produção). Medido uma vez, no mesmo período: R$ 0,0094",
    "    sob RLS contra R$ 0,4094 como owner — 97,7% fora da leitura.",
  ];
}

/**
 * A explicação do `priceRuleId` nulo (B383).
 *
 * ☠️ O TEXTO ANTIGO AFIRMAVA A CAUSA QUE NÃO CONHECIA: *"não havia preço
 * cadastrado no instante em que ocorreram"*. `priceRuleId = null` tem **duas**
 * origens que a coluna não distingue — não havia preço, **ou** a leitura do
 * preço falhou — e o relatório escolhia uma e a apresentava como fato.
 *
 * O conserto é barato e é o certo: **parar de afirmar**. O que se sabe é que a
 * linha nasceu sem regra de preço; por que, esta leitura não sabe.
 */
export function explicarSemPreco(quantidade: number): string {
  return (
    `⚠️  ${quantidade} chamada(s) com \`priceRuleId\` NULO — a linha nasceu SEM regra de preço.\n` +
    "    ⚠️  O PORQUÊ ESTE RELATÓRIO NÃO SABE, e não vai fingir que sabe: a coluna\n" +
    "    não distingue \"não havia preço cadastrado\" de \"a leitura do preço\n" +
    "    falhou\". As duas gravam NULO e significam coisas diferentes — uma é\n" +
    "    cadastro faltando, a outra é defeito.\n" +
    "    O que se sabe: os TOKENS estão gravados, e o custo saiu 0, que aqui\n" +
    "    significa \"sem preço aplicado\", nunca \"foi de graça\" — as duas coisas\n" +
    "    somariam igual e significam o oposto.\n" +
    "    Cadastrar o preço agora NÃO reescreve o passado (D110): o carimbo é na\n" +
    "    escrita, e o conserto de um mês já fechado é conta à mão."
  );
}
