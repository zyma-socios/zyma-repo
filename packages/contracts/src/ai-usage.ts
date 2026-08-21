import { z } from "zod";
import { mesNoFusoDoNegocio } from "./fuso";

/**
 * Consumo de IA MEDIDO — vocabulário e aritmética (SPEC-ASSISTENTE-IA, D110/D111).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE ESTE ARQUIVO É, E O QUE ELE NÃO É
 *
 * Ele é o lado MEDIDO da frase que o `company-cost.ts` já cravou: *"a DIFERENÇA
 * entre eles é que diz se a estimativa ainda serve"*. Até aqui só existia o
 * ESTIMADO — uma constante multiplicada por consultas — e o lado medido era um
 * `console.info` com `tokens=?` (`adapters/prompt.ts`). Sem número real, o teto
 * de gasto não pode existir e ninguém sabe se R$ 0,85 por consulta é perto ou
 * fantasia.
 *
 * Ele NÃO é o lugar da gravação. Aqui não há Prisma, não há rede e não há
 * relógio implícito: toda função é pura, recebe o instante e a lista de preços
 * de quem chama, e é testável de mesa. Quem persiste é `apps/web/lib/ai-usage.ts`
 * através do `UsageSinkPort` (`packages/core/src/ports/usage-sink.ts`).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O CUSTO É CARIMBADO NA ESCRITA, E NUNCA RECALCULADO (D110)
 *
 * `costMicros` é gravado com o preço VIGENTE no instante da chamada e não muda
 * mais. Editar `AiModelPrice` depois não reescreve o passado — chamada de julho
 * continua custando o preço de julho. É a mesma disciplina do livro-caixa da
 * empresa, e pela mesma razão: relatório que muda sozinho quando alguém edita
 * uma tabela é pior que relatório nenhum.
 *
 * A consequência prática é que a aritmética abaixo roda UMA vez por chamada, no
 * momento da escrita. Não existe caminho de "recalcular o mês" — se ele
 * existisse, a garantia acima seria só uma intenção.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ NENHUMA FUNÇÃO DAQUI LANÇA, E ISSO É DECISÃO, NÃO DESCUIDO
 *
 * Elas rodam DEPOIS de uma chamada ao provedor que já aconteceu e já custou
 * dinheiro. Falta de preço, token zerado ou instante inválido devolvem uma
 * linha honesta (custo 0, `priceRuleId` nulo) em vez de exceção: perder a
 * medição por causa do derivado seria trocar o dado pelo cálculo dele.
 */

/* ── O vocabulário ────────────────────────────────────────────────────── */

/**
 * De onde veio o gasto.
 *
 * ⚠️ É o MESMO vocabulário dos `kind` do `UsageCounter`, de propósito. Dois
 * nomes para a mesma coisa fariam a franquia e o custo medido falarem de
 * populações diferentes sem ninguém notar — e é justamente cruzar os dois que
 * responde "quanto custa a consulta que a clínica não paga a mais para fazer".
 */
/**
 * O vocabulário de POR QUE a chamada de IA aconteceu.
 *
 * ⚠️ `whatsapp_intent` é a leitura da resposta do paciente ao lembrete
 * (`deepseek-intent`). Ele entrou no sprint 3 da `SPEC-ASSISTENTE-IA` por
 * decisão do dono no fechamento do sprint 2, e a razão está no modo de falha:
 * **enquanto o adapter não reportasse consumo, o total medido era PISO, não
 * custo.** Hoje piso = total só porque a `DEEPSEEK_API_KEY` está desligada; no
 * dia em que ela ligasse, nada quebraria, nenhum alerta dispararia, e o número
 * que a D110 promete como base factual passaria a ser menor que a fatura.
 */
export const AI_USAGE_KINDS = ["scribe", "ai_import", "assistant", "whatsapp_intent"] as const;
export const AiUsageKindSchema = z.enum(AI_USAGE_KINDS);
export type AiUsageKind = z.infer<typeof AiUsageKindSchema>;

/** Os provedores que este produto chama hoje. `stub` inclusive — ele mede zero, e zero medido é diferente de não medido. */
export const AI_PROVIDERS = ["anthropic", "gemini", "deepseek", "stub"] as const;
export const AiProviderSchema = z.enum(AI_PROVIDERS);
export type AiProvider = z.infer<typeof AiProviderSchema>;

/**
 * Como a cotação do dólar entrou na linha de preço (D111).
 *
 * Sem este campo, uma cotação BUSCADA no PTAX e uma DIGITADA por alguém são a
 * mesma linha na tela — e a diferença entre as duas é exatamente a
 * auditabilidade do número.
 */
export const UsdToBrlSourceSchema = z.enum(["ptax", "manual"]);
export type UsdToBrlSource = z.infer<typeof UsdToBrlSourceSchema>;

/* ── Os números ───────────────────────────────────────────────────────── */

/**
 * Contagem de tokens: inteiro, nunca negativo.
 *
 * O teto existe para barrar o zero a mais digitado num seed ou num mock; a
 * maior chamada plausível do produto é ordens de grandeza menor.
 */
const ContagemDeTokensSchema = z
  .number()
  .int("token é contagem inteira")
  .min(0, "token não é negativo")
  .max(50_000_000, "contagem de tokens acima do plausível — confira se não sobrou um zero");

/** Micros de real por MILHÃO de tokens. Inteiro não negativo — cache de leitura de graça é 0, não `null`. */
const MicrosPorMTokSchema = z
  .number()
  .int("o preço é em micros — sem decimal")
  .min(0, "preço não é negativo")
  .max(1_000_000_000, "preço acima do teto (R$ 1.000 por milhão de tokens) — confira a conversão");

/* ── A linha de preço (AiModelPrice) ──────────────────────────────────── */

/**
 * O preço de um modelo a partir de um instante (D111).
 *
 * Preço de LLM muda por anúncio de fornecedor, não por ciclo de deploy — por
 * isso é DADO no banco e não constante em código. E com `effectiveFrom` a série
 * histórica sobrevive: a chamada de julho continua custando o preço de julho.
 */
export const AiModelPriceSchema = z.object({
  id: z.string().min(1),
  provider: z.string().min(1),
  model: z.string().min(1),
  inputMicrosPerMTok: MicrosPorMTokSchema,
  outputMicrosPerMTok: MicrosPorMTokSchema,
  cacheWriteMicrosPerMTok: MicrosPorMTokSchema,
  cacheReadMicrosPerMTok: MicrosPorMTokSchema,
  currency: z.string().min(1).default("BRL"),
  /**
   * A cotação usada para converter o preço em dólar do fornecedor.
   *
   * `null` quando o preço já foi informado em real. SNAPSHOT: nunca rebuscada
   * depois (D111) — um relatório de julho que muda de número em setembro porque
   * o dólar mudou é a mesma doença do custo recalculado.
   *
   * ⚠️ No Prisma isto é `Decimal`. A conversão para `number` acontece no
   * repositório, na leitura; o contrato fala em número porque a tela e a
   * aritmética falam.
   */
  usdToBrl: z.number().positive().nullable(),
  /** De que DIA é a cotação. PTAX só sai em dia útil, então nem sempre é a data do cadastro — e a tela é obrigada a dizer qual é. */
  usdToBrlDate: z.date().nullable(),
  usdToBrlSource: UsdToBrlSourceSchema.nullable(),
  effectiveFrom: z.date(),
  createdByAdminId: z.string().min(1),
  createdAt: z.date(),
});
export type AiModelPrice = z.infer<typeof AiModelPriceSchema>;

/**
 * O que a ARITMÉTICA precisa de um preço — e só isso.
 *
 * A cotação, o autor e o `createdAt` são auditoria da linha, não entram na
 * conta. Manter o tipo estreito é o que permite testar de mesa sem montar uma
 * linha de banco inteira, e é o mesmo motivo de `regraVigenteEm` (company-cost)
 * ser genérica sobre o mínimo que ela lê.
 */
export interface PrecoDeModelo {
  readonly id: string;
  readonly provider: string;
  readonly model: string;
  readonly inputMicrosPerMTok: number;
  readonly outputMicrosPerMTok: number;
  readonly cacheWriteMicrosPerMTok: number;
  readonly cacheReadMicrosPerMTok: number;
  readonly effectiveFrom: Date;
}

/* ── A linha de consumo (AiCallUsage) ─────────────────────────────────── */

/**
 * Uma linha de consumo pronta para gravar — APPEND-ONLY, uma por CHAMADA ao
 * provedor (não por turno, D120).
 *
 * O laço de ferramenta do assistente faz várias chamadas por pergunta, e é
 * justamente isso que precisa ficar visível: agregar por turno esconderia a
 * conta que mais cresce.
 */
export const NovoConsumoDeIaSchema = z.object({
  /** `null` em chamada que não é de clínica. Nulo em vez de string vazia — vazio mentiria dizendo que há tenant. */
  tenantId: z.string().min(1).nullable(),
  kind: AiUsageKindSchema,
  provider: z.string().min(1),
  /** O id EXATO enviado ao provedor. `gemini-2.5-flash` e `gemini-2.5-pro` custam diferente. */
  model: z.string().min(1),
  /** `draftId`, `importedRecordId` ou `messageId` — é o que casa esta linha com o `AiUsageEvent` da franquia. */
  refId: z.string().min(1).nullable(),
  /**
   * ⚠️ `outputTokens` é o TOTAL COBRADO COMO SAÍDA — nos dois provedores, por
   * caminhos OPOSTOS. Ver `TokensDaChamada` logo abaixo, onde a assimetria está
   * escrita por extenso.
   */
  inputTokens: ContagemDeTokensSchema,
  outputTokens: ContagemDeTokensSchema,
  cacheWriteTokens: ContagemDeTokensSchema,
  cacheReadTokens: ContagemDeTokensSchema,
  /**
   * Quantos dos `outputTokens` foram RACIOCÍNIO (B388).
   *
   * ⚠️ SUBCONJUNTO, NÃO PARCELA: já está dentro de `outputTokens` e **não entra
   * no custo**. Obrigatório aqui (como os outros quatro) porque a coluna é
   * `NOT NULL DEFAULT 0` e porque campo de contagem opcional na LINHA convida ao
   * `undefined` que vira `NaN` três funções adiante.
   */
  thinkingTokens: ContagemDeTokensSchema,
  /** Custo em MILIONÉSIMOS de real, já carimbado (D110). Micros e não centavos porque uma mensagem barata custa menos de um centavo. */
  costMicros: z.number().int().min(0),
  /** O preço que produziu o custo. `null` = não havia preço cadastrado; sem este campo ninguém audita o número. */
  priceRuleId: z.string().min(1).nullable(),
  /** `"2026-08"`, no fuso do negócio — o mesmo recorte do `UsageCounter`. */
  period: z.string().regex(/^\d{4}-\d{2}$/, "use AAAA-MM"),
});
export type NovoConsumoDeIa = z.infer<typeof NovoConsumoDeIaSchema>;

/** A linha como ela volta do banco. */
export const AiCallUsageSchema = NovoConsumoDeIaSchema.extend({
  id: z.string().min(1),
  createdAt: z.date(),
});
export type AiCallUsage = z.infer<typeof AiCallUsageSchema>;

/**
 * Os tokens de uma chamada.
 *
 * ⚠️ Os dois de cache são OPCIONAIS porque a maioria dos provedores simplesmente
 * não os reporta — ausente é 0, e 0 aqui é a verdade ("não houve cache"), não um
 * furo. Os acceptance criteria da 2.2 abreviam estes campos como `cacheWrite` e
 * `cacheRead`; o nome completo é o do `data_models`, para a linha do banco e o
 * argumento da conta não divergirem de nome no meio do caminho.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ `outputTokens` É O TOTAL COBRADO COMO SAÍDA — E OS PROVEDORES CHEGAM NELE
 * POR CAMINHOS OPOSTOS (B388)
 *
 * Esta é a linha que precisa sobreviver a quem "uniformizar" os adapters daqui a
 * seis meses:
 *
 *   · **Anthropic** — `output_tokens` já é o total inclusivo e autoritativo para
 *     cobrança; o raciocínio está DENTRO dele. Nada a somar, nada a subtrair.
 *   · **Gemini** — `candidatesTokenCount` **exclui** o raciocínio, que vem em
 *     `thoughtsTokenCount`. O total cobrado é a SOMA dos dois.
 *
 * O adapter é quem faz essa tradução, cada um do seu jeito. Quem chega aqui só
 * vê o resultado: um número que significa a mesma coisa nos dois.
 */
export interface TokensDaChamada {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheWriteTokens?: number;
  readonly cacheReadTokens?: number;
  /**
   * Quantos dos `outputTokens` foram raciocínio do modelo.
   *
   * ⚠️ OPCIONAL, como os de cache, e pela mesma razão: modelo que não pensa não
   * reporta o campo, e ausente é 0. ⚠️ **NÃO É PARCELA DE CUSTO** — `custoEmMicros`
   * não o lê de propósito (decisão do dono, B388): ele já foi cobrado dentro de
   * `outputTokens`, e somá-lo cobraria o pensamento duas vezes.
   *
   * Invariante mantida pelos adapters: `thinkingTokens <= outputTokens`.
   */
  readonly thinkingTokens?: number;
}

/* ── A aritmética ─────────────────────────────────────────────────────── */

/** Micros por milhão de tokens ⇒ micros por token. Divisor escrito uma vez. */
const TOKENS_POR_MTOK = 1_000_000;

/**
 * Todo número que entra na conta passa por aqui.
 *
 * ⚠️ É ESTA FUNÇÃO QUE IMPEDE O `NaN`. `undefined * 1_500_000` é `NaN`, `NaN`
 * contamina a soma inteira, e `NaN` gravado como custo do mês não dá erro em
 * lugar nenhum: ele só faz o total do painel sumir. Ausente, infinito, negativo
 * e fracionário viram 0 ou inteiro truncado ANTES de multiplicar — depois já é
 * tarde.
 */
function contagemUtil(valor: number | undefined | null): number {
  if (valor === undefined || valor === null) return 0;
  if (!Number.isFinite(valor) || valor <= 0) return 0;
  return Math.trunc(valor);
}

/**
 * O teto de `ContagemDeTokensSchema`, exportado porque quem MONTA a linha
 * precisa respeitá-lo antes de quem a VALIDA reprová-la (B395).
 */
export const TETO_DE_CONTAGEM_DE_TOKENS = 50_000_000;

/**
 * `thinkingTokens` fora de faixa vira AUSENTE — a linha sobrevive (B395).
 *
 * ☠️ A INVERSÃO DE PROPORCIONALIDADE QUE ISTO CONSERTA: `thinkingTokens` é um
 * campo **informativo** que, por decisão do dono (B388, letra B), **não entra no
 * cálculo de custo**. Mesmo assim ele era capaz de invalidar o registro INTEIRO:
 * acima do teto do Zod, o `parse` do sink lançava e se perdiam provider, modelo,
 * os quatro contadores E o custo — tudo, por causa de um número que não
 * participa da conta. O acessório derrubava o principal.
 *
 * É a MESMA regra que o parágrafo do preço logo abaixo já defende, e por isso
 * este conserto não inventa doutrina nova: *"a linha existir sem custo é
 * recuperável; a linha não existir não é recuperável por ninguém"*. Aqui:
 * a linha existir sem a decomposição do raciocínio é recuperável — a fatura do
 * provedor ainda pode ser conferida contra os tokens gravados.
 *
 * ⚠️ E O PREÇO DESTA ESCOLHA, declarado em vez de escondido: o `0` da coluna
 * ganha uma TERCEIRA leitura. Ele já significava *"não pensou"* e *"não medido"*
 * (linha anterior à migration — B396); agora significa também *"veio um número
 * implausível e foi descartado"*. Por isso o descarte **não pode ser silencioso**:
 * quem monta a linha avisa por log, usando `raciocinioForaDeFaixa` — e é esse log
 * a única forma de distinguir o terceiro caso dos outros dois.
 */
function contagemInformativa(valor: number | undefined | null): number {
  const util = contagemUtil(valor);
  return util > TETO_DE_CONTAGEM_DE_TOKENS ? 0 : util;
}

/**
 * O valor de raciocínio informado é implausível a ponto de ser descartado?
 *
 * Existe para quem TEM logger poder avisar — `montarConsumoDeChamada` é pura e
 * não registra nada. Sem esta pergunta, o descarte da B395 seria silencioso, e
 * um zero a mais na tabela seria indistinguível de um modelo que não pensa.
 */
export function raciocinioForaDeFaixa(valor: number | undefined | null): boolean {
  return contagemUtil(valor) > TETO_DE_CONTAGEM_DE_TOKENS;
}

/**
 * O custo de uma chamada, em MICROS de real.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * A REGRA DE ARREDONDAMENTO, DECLARADA — porque ela precisa ser determinística
 *
 * Os quatro componentes são somados em NUMERADOR INTEIRO (`tokens × micros por
 * milhão`, que é produto de dois inteiros) e a divisão por 1.000.000 acontece
 * UMA vez, no fim, com **meio para cima** (`Math.round`, e todos os valores
 * aqui são não negativos, então não há assimetria de sinal).
 *
 * A alternativa — arredondar cada componente e somar — foi rejeitada porque
 * descarta sistematicamente as frações: quatro componentes de 0,3 micro dão 1
 * micro na conta certa e ZERO na conta por componente. Numa mensagem barata do
 * assistente os quatro componentes são todos frações, e o mês inteiro somaria
 * zero enquanto a fatura do provedor não somaria.
 *
 * A ordem da soma não muda o resultado: são inteiros, e a divisão é única.
 *
 * ⚠️ PRECISÃO: o numerador é `tokens × preço`; com os tetos dos schemas acima
 * (5×10⁷ tokens × 10⁹ micros) ele ainda cabe folgado em `Number.MAX_SAFE_INTEGER`
 * para qualquer chamada plausível. Os tetos existem para manter essa afirmação
 * verdadeira — quem afrouxá-los precisa refazer esta conta.
 *
 * ⚠️ `costMicros` é `Int` no Postgres (teto ≈ R$ 2.147 por LINHA). Uma chamada
 * única não chega perto disso — seriam mais de cem milhões de tokens de saída —,
 * e a SOMA do mês é feita em SQL, não neste tipo. Está escrito para quem um dia
 * quiser gravar agregado aqui: não grave.
 *
 * `preco === null` ⇒ **0**, nunca exceção (AC-2.2.3): a falta de preço não pode
 * apagar a medição dos tokens, que é o dado; o custo é o derivado.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ SÃO QUATRO COMPONENTES, E `thinkingTokens` NÃO É O QUINTO (B388)
 *
 * A ausência dele aqui é DELIBERADA e é a decisão do dono, não esquecimento —
 * escrita neste ponto porque é aqui que alguém, vendo um campo de token que não
 * aparece na soma, vai querer "consertar".
 *
 * `thinkingTokens` é um SUBCONJUNTO de `outputTokens`, não um irmão dele: os dois
 * adapters entregam `outputTokens` já contendo o raciocínio (no Gemini por soma
 * explícita, na Anthropic porque a API já entrega assim). Acrescentar um quinto
 * termo aqui cobraria o pensamento DUAS VEZES, e o erro sairia para cima — que é
 * a única direção que ninguém investiga, porque a fatura do provedor viria menor
 * que o painel e todo mundo comemora.
 */
export function custoEmMicros(tokens: TokensDaChamada, preco: PrecoDeModelo | null): number {
  if (preco === null) return 0;

  const numerador =
    contagemUtil(tokens.inputTokens) * contagemUtil(preco.inputMicrosPerMTok) +
    contagemUtil(tokens.outputTokens) * contagemUtil(preco.outputMicrosPerMTok) +
    contagemUtil(tokens.cacheWriteTokens) * contagemUtil(preco.cacheWriteMicrosPerMTok) +
    contagemUtil(tokens.cacheReadTokens) * contagemUtil(preco.cacheReadMicrosPerMTok);

  return Math.round(numerador / TOKENS_POR_MTOK);
}

/**
 * O preço que vale para um `provider`+`model` num INSTANTE.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O CRITÉRIO É `<=`, E A BORDA TEM TESTE (AC-2.2.2)
 *
 * Vale o de MAIOR `effectiveFrom` **menor ou igual** ao instante da chamada.
 * "Menor" e "menor ou igual" escolhem preços diferentes exatamente uma vez por
 * vigência — na chamada que cai no mesmo milissegundo do início do preço novo —,
 * e é o tipo de erro que ninguém encontra depois, porque some no ruído.
 *
 * ⚠️ O FILTRO POR `provider`+`model` FAZ PARTE DA ESCOLHA, não é conveniência
 * de quem chama. Um preço de `gemini-2.5-pro` carimbando uma chamada de
 * `flash` produz um número plausível e errado — a pior classe de defeito num
 * painel de custo.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ O DESEMPATE DE `effectiveFrom` IGUAL — declarado, e não confiado ao banco
 *
 * Vence o de MAIOR `id` em ordem lexicográfica, que é a mesma convenção do
 * `regraVigenteEm` em `company-cost.ts`. Sem regra declarada, o custo do mês
 * mudaria conforme a ordem em que o banco devolveu as linhas.
 *
 * O `@@unique([provider, model, effectiveFrom])` torna o empate impossível para
 * o mesmo par — mas esta função recebe uma LISTA, não o banco, e o
 * `company-cost.ts` guarda o registro do que acontece quando um comentário
 * promete garantia de índice: a frase era falsa e o desempate decidia entre
 * 120¢ e 999¢ por ordem alfabética sem ninguém saber (B300). Aqui a garantia
 * existe E o desempate é determinístico — defesa em profundidade, não confiança.
 *
 * `null` quando não há preço nenhum vigente. `null` é "não cadastrado"; quem
 * transformar isso em custo faz na função de cima, e faz explicitamente.
 */
export function precoVigenteEm<T extends PrecoDeModelo>(
  precos: readonly T[],
  alvo: { provider: string; model: string; em: Date },
): T | null {
  const instante = alvo.em.getTime();
  /* `Invalid Date` compara falso com tudo e devolveria silenciosamente o
     primeiro da lista se o filtro abaixo fosse escrito de outro jeito. */
  if (!Number.isFinite(instante)) return null;

  const vigentes = precos.filter(
    (p) =>
      p.provider === alvo.provider &&
      p.model === alvo.model &&
      Number.isFinite(p.effectiveFrom.getTime()) &&
      p.effectiveFrom.getTime() <= instante,
  );
  if (vigentes.length === 0) return null;

  const maisRecente = vigentes.reduce((a, b) =>
    b.effectiveFrom.getTime() > a.effectiveFrom.getTime() ? b : a,
  ).effectiveFrom.getTime();

  const empatados = vigentes.filter((p) => p.effectiveFrom.getTime() === maisRecente);
  return [...empatados].sort((a, b) => b.id.localeCompare(a.id))[0] ?? null;
}

/** O que se sabe de uma chamada que JÁ aconteceu. */
export interface ChamadaMedida extends TokensDaChamada {
  readonly tenantId?: string | null;
  readonly kind: AiUsageKind;
  readonly provider: string;
  readonly model: string;
  readonly refId?: string | null;
  /** O instante da chamada — é ele que escolhe o preço e o período. */
  readonly em: Date;
}

/**
 * A linha de consumo pronta para o sink, com o custo já CARIMBADO.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ ESTA FUNÇÃO NÃO LANÇA, E NÃO DEIXA DE MONTAR A LINHA (AC-2.2.3)
 *
 * Sem preço cadastrado: `costMicros = 0`, `priceRuleId = null` e os TOKENS
 * PRESERVADOS. A linha existir sem custo é recuperável — dá para conferir a
 * fatura do provedor e cadastrar o preço depois, sabendo exatamente quantos
 * tokens houve. A linha não existir não é recuperável por ninguém.
 *
 * E `priceRuleId = null` é o que torna esse caso VISÍVEL: é a diferença entre
 * "custou zero" e "não sabíamos o preço", que somadas dariam o mesmo total no
 * painel e significam coisas opostas.
 *
 * ⚠️ INSTANTE INVÁLIDO cai para o agora. É erro de programação de quem chama,
 * mas a linha é escrita segundos depois da chamada real: o desvio é de segundos
 * e a alternativa seria descartar a medição por causa de um `Date` malformado.
 */
export function montarConsumoDeChamada(
  chamada: ChamadaMedida,
  precos: readonly PrecoDeModelo[],
): NovoConsumoDeIa {
  /* `instanceof` antes de `getTime`: quem chama pode estar do outro lado de uma
     borda `unknown`, e um `em` que não é `Date` estouraria aqui — na função que
     existe justamente para não estourar. */
  const informado = chamada.em instanceof Date ? chamada.em.getTime() : Number.NaN;
  const em = Number.isFinite(informado) ? chamada.em : new Date();
  const preco = precoVigenteEm(precos, {
    provider: chamada.provider,
    model: chamada.model,
    em,
  });

  return {
    tenantId: chamada.tenantId ?? null,
    kind: chamada.kind,
    provider: chamada.provider,
    model: chamada.model,
    refId: chamada.refId ?? null,
    inputTokens: contagemUtil(chamada.inputTokens),
    outputTokens: contagemUtil(chamada.outputTokens),
    cacheWriteTokens: contagemUtil(chamada.cacheWriteTokens),
    cacheReadTokens: contagemUtil(chamada.cacheReadTokens),
    /* ⚠️ `contagemInformativa`, e NÃO `contagemUtil` como os quatro de cima —
       a diferença é a B395. Este campo não entra em `custoEmMicros` (B388: é
       subconjunto de `outputTokens`, não parcela), então ele não pode ter poder
       de veto sobre a linha: acima do teto do schema ele vira 0 em vez de fazer
       o `parse` do sink lançar e levar a medição inteira junto. Quem trocar por
       `contagemUtil` "para uniformizar" devolve ao acessório o poder de derrubar
       o principal. */
    thinkingTokens: contagemInformativa(chamada.thinkingTokens),
    costMicros: custoEmMicros(chamada, preco),
    priceRuleId: preco?.id ?? null,
    period: mesNoFusoDoNegocio(em),
  };
}

/**
 * Micros → reais, para a TELA. Não use para somar: a soma é feita em micros, no
 * banco, e só o total vira real. Converter antes de somar é como se perde
 * centavo por arredondamento repetido.
 */
export function microsEmReais(micros: number): number {
  return contagemUtil(micros) / 1_000_000;
}
