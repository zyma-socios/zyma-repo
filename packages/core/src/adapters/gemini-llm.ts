import { z } from "zod";
import {
  StructuredProntuarioSchema,
  type LLMStructureRequest,
  type LLMStructureResult,
} from "@repo/contracts";
import type { LLMPort } from "../ports/llm";
import type { AiCallContext, MedidaDaChamada } from "../ports/usage-sink";
import { LLMError } from "../errors";
import { dicaDeStatusDeProvedor } from "./provider-http-hint";
import {
  SCRIBE_IMPORT_PROMPT,
  recordLlmUsage,
  scribeImageInstruction,
  scribeSystemPromptFromMode,
  scribeUserContent,
} from "./prompt";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

/** Subconjunto do schema aceito pelo `generationConfig.responseSchema` do Gemini. */
export interface GeminiSchema {
  type: "OBJECT" | "ARRAY" | "STRING" | "NUMBER" | "INTEGER" | "BOOLEAN";
  description?: string;
  properties?: Record<string, GeminiSchema>;
  required?: string[];
  propertyOrdering?: string[];
  items?: GeminiSchema;
}

/**
 * JSON Schema (derivado do Zod) → schema do Gemini: tipos em MAIÚSCULAS e
 * cópia por whitelist — `$schema`/`additionalProperties` (que o v1beta rejeita
 * com 400) ficam de fora por construção. `propertyOrdering` preserva a ordem
 * canônica das keys do contrato; `required` vazio é omitido (campos opcionais).
 */
export function toGeminiSchema(node: unknown): GeminiSchema {
  const s = node as {
    type?: string;
    description?: string;
    properties?: Record<string, unknown>;
    required?: string[];
    items?: unknown;
  };
  const out: GeminiSchema = {
    type: (s.type ?? "string").toUpperCase() as GeminiSchema["type"],
  };
  if (s.description) out.description = s.description;
  if (s.type === "object" && s.properties) {
    out.properties = Object.fromEntries(
      Object.entries(s.properties).map(([key, value]) => [key, toGeminiSchema(value)]),
    );
    out.propertyOrdering = Object.keys(s.properties);
    if (s.required && s.required.length > 0) out.required = s.required;
  }
  if (s.type === "array" && s.items) out.items = toGeminiSchema(s.items);
  return out;
}

/** Derivado do contrato — renomear campo no schema Zod atualiza aqui sozinho. */
const RESPONSE_SCHEMA = toGeminiSchema(z.toJSONSchema(StructuredProntuarioSchema));

/**
 * `usageMetadata` do Gemini → a medida que vira linha de `AiCallUsage` (D110).
 *
 * ⚠️ DEVOLVE `null` QUANDO NÃO HÁ `usageMetadata`, e é isso que impede a linha
 * fantasma: uma resposta 200 sem contagem (acontece em bloqueio de safety) viraria
 * uma chamada de 0 token no painel — indistinguível de uma chamada barata de
 * verdade. Ausência de medição se representa como ausência de linha.
 *
 * ⚠️ `promptTokenCount` do Gemini INCLUI a parte servida do cache
 * (`cachedContentTokenCount`); `AiCallUsage` separa as duas, porque elas têm
 * preços diferentes na `AiModelPrice`. Por isso a subtração — sem ela o token
 * cacheado seria cobrado como token de entrada cheio. **Hoje este produto não usa
 * `cachedContent` em chamada nenhuma**, então o campo vem ausente e as duas
 * leituras dão o mesmo número; a subtração existe para o dia em que passar a vir.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A SAÍDA É `candidatesTokenCount + thoughtsTokenCount` — E A POLARIDADE É
 * INVERTIDA EM RELAÇÃO À ANTHROPIC (B388)
 *
 * Esta é a linha que não pode ser "uniformizada" com a do `anthropic-llm.ts`:
 *
 *   · **AQUI (Gemini)**: `candidatesTokenCount` **NÃO INCLUI** o raciocínio. Os
 *     tokens de pensamento são COBRADOS e vêm em `thoughtsTokenCount`, campo
 *     próprio. Sem a soma, a linha de consumo nasce com a saída subestimada e o
 *     mês fica menor que a fatura — que era exatamente a B388.
 *   · **LÁ (Anthropic)**: `output_tokens` já é o total inclusivo e autoritativo
 *     para cobrança, com o raciocínio DENTRO dele. Somar `thinking_tokens` lá
 *     contaria o pensamento duas vezes.
 *
 * Ou seja: os dois adapters chegam ao MESMO significado de `outputTokens` (o
 * total cobrado como saída) fazendo coisas OPOSTAS. Quem alinhar o código dos
 * dois "para ficar igual" quebra um dos lados, e o erro é silencioso nos dois
 * sentidos — nada lança, o número só muda.
 *
 * `thinkingTokens` vai junto como INFORMAÇÃO, não como parcela de custo: ele já
 * está contido em `outputTokens` e `custoEmMicros` não o lê (decisão do dono).
 * Invariante: `thinkingTokens <= outputTokens`, e ela tem teste.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ DE ONDE VEM ESTA FORMA — porque foi a falta desta linha que criou a B388
 *
 * **Não há SDK do Gemini neste projeto**: a chamada é `fetch` cru e a forma do
 * `usageMetadata` é declarada À MÃO, aqui embaixo. Não existe `.d.ts` instalado
 * contra o que conferir, então a única defesa é registrar a procedência. A forma
 * original foi escrita de memória — e foi assim que `thoughtsTokenCount` passou
 * despercebido por um sprint inteiro.
 *
 * `thoughtsTokenCount` foi acrescentado a partir de uma MEDIÇÃO na API real, com
 * a chave do projeto, em **2026-08-20**, modelo **`gemini-3.5-flash`**:
 *
 *     {"promptTokenCount":6, "candidatesTokenCount":1,
 *      "thoughtsTokenCount":111, "totalTokenCount":118}
 *
 * 6 + 1 + 111 = 118 — o `totalTokenCount` fecha SÓ com o raciocínio somado, e é
 * essa aritmética que prova que ele está fora do `candidatesTokenCount`.
 *
 * Quem acrescentar campo novo aqui: meça antes, e escreva a medição com data.
 */
function medidaDoGemini(
  model: string,
  em: Date,
  usageMetadata:
    | {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        cachedContentTokenCount?: number;
        thoughtsTokenCount?: number;
      }
    | undefined,
): MedidaDaChamada | null {
  if (!usageMetadata) return null;
  /*
   * ☠️ COAGIR PARA NÚMERO NÃO É PARANOIA — É A ÚNICA DEFESA QUE EXISTE AQUI.
   *
   * Este adapter declara a forma do `usageMetadata` À MÃO, porque não há SDK do
   * Gemini neste projeto: a resposta é `JSON.parse` de `fetch` cru, e o
   * `as { … }` do TypeScript é apagado em runtime. O tipo diz `number`; o que
   * chega é o que o Google mandar.
   *
   * E o mapeamento protobuf→JSON serializa inteiro largo como STRING. Se um
   * desses campos vier `"200"` em vez de `200`, a aritmética abaixo muda de
   * significado sem erro nenhum:
   *
   *   ("200" ?? 0) + (111 ?? 0)  ===  "200111"   ← concatena
   *   ("1000" ?? 0) - (0 ?? 0)   ===  1000       ← coage
   *
   * A assimetria é o que torna isto traiçoeiro: `inputTokens` usa SUBTRAÇÃO e
   * sobrevive; `outputTokens` usa SOMA e vira lixo. E o lixo não explode — vira
   * `"200111"`, que reprova a validação, cai como saída ZERO e grava a linha com
   * `thinkingTokens > outputTokens`: a invariante que este sprint declara ter
   * testada, quebrada, indo para o banco. O erro é sempre PARA BAIXO — mede-se
   * menos do que se paga, que é o defeito que a D110 existe para eliminar.
   *
   * Achado N1 do gate `testar-sistema:falhas` (2ª rodada), provado por execução.
   */
  const num = (v: number | undefined): number | undefined =>
    v === undefined ? undefined : Number(v);
  const cacheRead = num(usageMetadata.cachedContentTokenCount);
  const prompt = num(usageMetadata.promptTokenCount);
  const candidatos = num(usageMetadata.candidatesTokenCount);
  const raciocinio = num(usageMetadata.thoughtsTokenCount);
  /* Basta UM dos dois para haver saída medida: um modelo que pensa e não
     responde (MAX_TOKENS gasto no raciocínio) traz `thoughtsTokenCount` sem
     `candidatesTokenCount`, e essa chamada foi cobrada igual. */
  const temSaida = candidatos !== undefined || raciocinio !== undefined;
  return {
    provider: "gemini",
    model,
    em,
    ...(prompt !== undefined
      ? { inputTokens: Math.max(0, prompt - (cacheRead ?? 0)) }
      : {}),
    ...(temSaida ? { outputTokens: (candidatos ?? 0) + (raciocinio ?? 0) } : {}),
    ...(raciocinio !== undefined ? { thinkingTokens: raciocinio } : {}),
    ...(cacheRead !== undefined ? { cacheReadTokens: cacheRead } : {}),
    /* O Gemini não cobra ESCRITA de cache implícito e não a reporta: 0 aqui é a
       resposta certa, não "desconhecido". */
  };
}

export interface GeminiLLMOptions {
  /** 1..N chaves usadas em round-robin. Lido de GEMINI_API_KEYS (CSV) se omitido. */
  apiKeys?: string[];
  /**
   * ID do modelo. **NÃO há padrão em código** — vem daqui ou da env
   * `GEMINI_MODEL`, e a ausência dos dois é `LLMError` no CONSTRUTOR.
   * A razão inteira está no bloco `☠️ POR QUE NÃO HÁ MODELO PADRÃO`, abaixo.
   */
  model?: string;
  /**
   * QUEM paga esta chamada (D110). Ausente = só o log de sempre.
   *
   * ⚠️ Uma instância serve a UM `refId`. Ver o alerta em `AiCallContext`.
   */
  usage?: AiCallContext | null;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE NÃO HÁ MODELO PADRÃO — leia antes de "consertar" pondo um de volta
 *
 * ⛔ **CONSEQUÊNCIA OPERACIONAL, e ela é DELIBERADA: sem `GEMINI_MODEL` no
 * ambiente, este adapter LANÇA na construção.** Quem for para a Vercel tem de
 * setar `GEMINI_MODEL` no projeto ANTES do deploy. A troca escolhida pelo dono é
 * *falha barulhenta e cedo* em vez de *silenciosa e tarde*: um modelo aposentado
 * só se anuncia como **404 no meio da consulta**, que custa o tempo do médico e
 * queima a transcrição JÁ PAGA (o ASR roda antes do LLM).
 *
 * ☠️ **CORREÇÃO DE 20/08/2026 — "NO ARRANQUE" ERA FALSO, E A FRASE CUSTOU A
 * B394.** Este parágrafo dizia *"em produção, no arranque … antes de qualquer
 * paciente entrar na sala"*. Não é verdade: `buildLLM` roda **POR JOB**, dentro
 * do request do worker. A promessa foi escrita pelo coordenador e propagada ao
 * código, e quem confiou nela deixou a construção depois do débito de franquia
 * e do lease — então um erro de configuração NOSSO consumia a cota do CLIENTE.
 *
 * O que vale hoje, e é o que se pode afirmar: a falha acontece **no primeiro job
 * depois do deploy**, e o worker do scribe constrói o serviço **antes de debitar
 * qualquer coisa** (`apps/web/app/api/worker/scribe/route.ts`, logo depois do
 * parse do job) justamente para que essa falha não custe nada ao cliente.
 * ⚠️ Quem mudar aquela ordem reabre a B394.
 *
 * **O padrão em código já apodreceu DUAS vezes.** Um valor que precisa de
 * manutenção externa para continuar verdadeiro não é padrão, é dívida com
 * data de vencimento que ninguém anotou.
 *
 * ⚠️ **MEDIDO em 20/08/2026 por CHAMADA REAL a `:generateContent` com a chave
 * do projeto — não por documentação.** O método importa: a documentação do
 * Google lista os `2.5` como estáveis, e eles dão 404.
 *
 *   404 no `generateContent`:  `gemini-2.0-flash` · `gemini-2.5-flash` ·
 *                              `gemini-2.5-flash-lite`
 *   respondem:                 `gemini-3.5-flash-lite` · `gemini-3.1-flash-lite` ·
 *                              `gemini-3.5-flash`
 *
 * ☠️ **A ARMADILHA: aparecer no `ListModels` NÃO prova que o modelo aceita
 * `generateContent`.** `gemini-2.5-flash` e `gemini-2.5-flash-lite` aparecem
 * na listagem e devolvem 404 na chamada — medido no mesmo dia. Descobrir
 * candidatos é `GET {ENDPOINT}?key=…`; **confirmar** é uma chamada real.
 *
 * ⚠️ **CORREÇÃO DE UMA AFIRMAÇÃO QUE ESTAVA AQUI E ERA FALSA.** A linha antiga
 * dizia *"gemini-2.5-flash foi aposentado para contas novas sem aviso"* — ao
 * lado de um padrão que era `gemini-2.0-flash`. Ela mandava o próximo
 * investigador para o modelo ERRADO: o `2.5` também dá 404 hoje, mas não era
 * ele que estava no padrão. Comentário que nomeia a peça errada é pior que
 * comentário nenhum, porque fecha a busca.
 *
 * Custo medido no mesmo dia (extração estruturada realista: 82 tokens de
 * entrada, mesmo prompt clínico, os três acertando os 5 campos) — é o que
 * fundamenta a escolha do dono, e é por isso que ela vive em `.env.local` e
 * NÃO aqui:
 *
 *   | modelo                  | saída | raciocínio | total |
 *   | gemini-3.5-flash-lite   |   103 |          0 |   185 |  ← escolhido
 *   | gemini-3.1-flash-lite   |    99 |          0 |   181 |
 *   | gemini-3.5-flash        |    90 |        624 |   796 |
 *
 * O `3.5-flash` custa 4× o total dos `lite` para a MESMA saída — o raciocínio
 * é a diferença inteira, e é ele que a B388 ensinou a medir (`thinkingTokens`).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Adapter Gemini do LLMPort — para TESTE/fallback (Claude é a escolha de
 * produção, CLAUDE.md §4). REST puro via fetch (sem SDK), saída estruturada
 * por responseSchema derivado do contrato, revalidada com Zod na fronteira.
 */
export class GeminiLLMAdapter implements LLMPort {
  private readonly keys: string[];
  private readonly model: string;
  private readonly usage: AiCallContext | null;
  private cursor = 0;

  constructor(options: GeminiLLMOptions = {}) {
    this.usage = options.usage ?? null;
    const raw = options.apiKeys ?? process.env.GEMINI_API_KEYS?.split(",") ?? [];
    this.keys = raw.map((key) => key.trim()).filter((key) => key.length > 0);
    if (this.keys.length === 0) {
      throw new LLMError("GeminiLLMAdapter: nenhuma chave de API (opções ou GEMINI_API_KEYS).");
    }
    /* Sem padrão, e no mesmo espírito do `GEMINI_API_KEYS` acima: falta de
       configuração é erro de ARRANQUE, não 404 no meio da consulta. A razão
       longa e as medições estão no bloco `☠️ POR QUE NÃO HÁ MODELO PADRÃO`
       acima da classe — esta linha é ponteiro, não cópia. */
    const model = (options.model ?? process.env.GEMINI_MODEL ?? "").trim();
    if (model.length === 0) {
      throw new LLMError(
        "GeminiLLMAdapter: modelo não definido. Passe `model` nas opções ou defina a env GEMINI_MODEL " +
          '(ex.: GEMINI_MODEL="gemini-3.5-flash-lite"). Não existe padrão em código de propósito: ' +
          "o padrão anterior apodreceu duas vezes e o sintoma foi 404 no meio da consulta. " +
          "Para descobrir candidatos: GET https://generativelanguage.googleapis.com/v1beta/models?key=SUA_CHAVE. " +
          "⚠️ Aparecer no ListModels NÃO prova que o modelo aceita generateContent — confirme com uma chamada " +
          "real a :generateContent (medido em 20/08/2026: gemini-2.5-flash e gemini-2.5-flash-lite aparecem " +
          "na listagem e devolvem 404 na chamada).",
      );
    }
    this.model = model;
  }

  private nextKey(): string {
    const key = this.keys[this.cursor % this.keys.length]!;
    this.cursor += 1;
    return key;
  }

  async structure(request: LLMStructureRequest): Promise<LLMStructureResult> {
    /* O instante da CHAMADA, não o da gravação: é ele que escolhe o preço
       vigente (AC-2.2.2). Entre um e outro há a latência do provedor — segundos
       na maior parte, dois minutos no timeout —, e uma virada de vigência no
       meio carimbaria a chamada com o preço que ainda não valia quando ela saiu. */
    const em = new Date();
    try {
      // Variante IMAGEM (D43): system = prompt de importação; as mídias vão como
      // `inline_data` (base64) + uma instrução de texto. O Gemini de visão lê
      // imagem e PDF por inline_data — o mesmo caminho para os dois formatos.
      const isImage = request.kind === "imagem";
      const parts =
        request.kind === "imagem"
          ? [
              ...request.images.map((img) => ({
                inline_data: { mime_type: img.mimeType, data: img.data },
              })),
              { text: scribeImageInstruction(request) },
            ]
          : [{ text: scribeUserContent(request) }];
      const system = isImage ? SCRIBE_IMPORT_PROMPT : scribeSystemPromptFromMode(request.mode);

      // Chave no header (não em query string) — não vaza em logs/URLs. Timeout
      // explícito (o worker de import tem maxDuration=300s): um provedor pendurado
      // não pode prender a função inteira antes de a plataforma matar e o QStash
      // reentregar. Na migração de acervo isso multiplica invocações de 300s.
      const res = await fetch(`${ENDPOINT}/${this.model}:generateContent`, {
        method: "POST",
        signal: AbortSignal.timeout(120_000),
        headers: { "Content-Type": "application/json", "x-goog-api-key": this.nextKey() },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: RESPONSE_SCHEMA,
            temperature: 0,
          },
        }),
      });

      if (!res.ok) {
        /*
         * ☠️ O corpo do erro NÃO entra na mensagem, e nem no `cause` (B373).
         *
         * A API do Google ECOA o payload em 400 de schema ("...at
         * contents[0].parts[0].text: <o texto enviado>"), e o payload DESTE
         * adapter é ditado clínico (scribe) ou prontuário importado (importação).
         * Medido por sabotagem no sprint 1 da SPEC-ASSISTENTE-IA: com o corpo
         * embutido, nome de paciente e CPF apareciam na mensagem do erro.
         *
         * O estrago não é o `throw` — é o destino. Esta mensagem virava
         * `ProntuarioDraft.errorMessage` e `ImportedRecord.extractionError`, que
         * moram no lado METADADO da fronteira de autorização clínica: o lado que
         * vai para quem NÃO pode ler conteúdo. E o scrubbing do Sentry não pega,
         * porque é regex e não existe padrão para prosa clínica.
         *
         * O status HTTP é o que diz ONDE olhar.
         *
         * ⚠️ E SÓ O STATUS NÃO BASTAVA. O dono levou `Gemini HTTP 404.` e mais
         * nada, e não conseguiu diagnosticar um erro TRIVIAL de configuração (o
         * modelo padrão tinha sido aposentado). Daí o `dicaDeStatusDeProvedor`:
         * ele acrescenta prováveis causas e como investigar.
         *
         * ⛔ NADA DISSO VEM DO PROVEDOR. A dica é texto NOSSO, constante, e a
         * única coisa que atravessa a fronteira continua sendo o NÚMERO do
         * status. A trava da B373 segue de pé e não foi afrouxada — ver o
         * cabeçalho de `provider-http-hint.ts`.
         */
        throw new LLMError(
          `Gemini HTTP ${res.status}.${dicaDeStatusDeProvedor("gemini", res.status)}`,
        );
      }

      const json = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
        usageMetadata?: {
          totalTokenCount?: number;
          promptTokenCount?: number;
          candidatesTokenCount?: number;
          cachedContentTokenCount?: number;
          /* Tokens de RACIOCÍNIO — cobrados e FORA do `candidatesTokenCount`.
             Ver a procedência medida no docblock de `medidaDoGemini` (B388). */
          thoughtsTokenCount?: number;
        };
      };
      // Tokens por chamada: migração de acervo é o maior consumo do produto.
      await recordLlmUsage({
        provider: "gemini",
        model: this.model,
        kind: request.kind,
        tokens: json.usageMetadata?.totalTokenCount,
        usage: this.usage,
        detalhe: medidaDoGemini(this.model, em, json.usageMetadata),
      });
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      // Sem texto (safety block, MAX_TOKENS): erro explícito — um "{}" passaria
      // no schema todo-opcional e viraria prontuário vazio "válido".
      if (!text) {
        throw new LLMError("Gemini não retornou conteúdo estruturado.");
      }

      return StructuredProntuarioSchema.parse(JSON.parse(text));
    } catch (error) {
      if (error instanceof LLMError) throw error;
      throw new LLMError("Falha ao estruturar a transcrição.", { cause: error });
    }
  }
}
