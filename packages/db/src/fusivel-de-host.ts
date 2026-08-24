/**
 * O FUSÍVEL DE HOST — a `P8`, decidida pelo dono em 24/08/2026.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O MODO DE FALHA QUE ELE EXISTE PARA IMPEDIR É SILENCIOSO, e é isso que
 * justifica um fusível em script que só LÊ.
 *
 * O `packages/db/.env` tem o bloco de produção comentado logo abaixo do de dev,
 * e descomentá-lo é um ato de UMA LINHA. Rodado contra a base errada, um script
 * de leitura imprime **NÚMERO em vez de erro** — ninguém percebe, e a conclusão
 * sai sobre a base errada.
 *
 * ⚠️ **Imprimir o host não bastava.** Foi o que o gate `verificar-seguranca:full`
 * do sprint 8 tinha decidido (🔵 *"o host na tela resolve"*), e o dono reverteu:
 * imprimir depende de alguém LER a tela; o fusível não depende.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO MORA NO NÚCLEO E NÃO NA CASCA — achado do `evaluator`
 * (rodada 2 do sprint 8).
 *
 * A primeira versão do fusível nasceu copiada **verbatim em três scripts**
 * `.mts`. E `scripts/` está FORA do `include` do tsconfig — que é `**\/*.ts` e
 * **não casa `.mts`** —, então as três cópias ficaram fora do typecheck E fora
 * das suítes. *"check-types 8/8 e testes verdes"* não dizia nada sobre elas.
 *
 * ⚠️ O docblock do `ai-usage-report.mts` já proibia exatamente isso, por
 * escrito: *"toda decisão mora em `../src/…`; lógica nova vai para o núcleo"* —
 * e a razão dele estava datada (quatro defeitos de decisão pura que
 * atravessaram três gates). Eu li aquele parágrafo e pus lógica na casca mesmo
 * assim; a consequência apareceu em minutos, na regressão do mês default.
 *
 * ⛔ **`process.exit` NÃO mora aqui.** Esta função devolve um VEREDITO; quem
 * formata a mensagem e encerra é o script. É o que a torna testável de mesa.
 */

/** O que o fusível decidiu, e por quê. */
export type VeredictoDoHost =
  | { readonly ok: true; readonly host: string }
  | {
      readonly ok: false;
      readonly motivo: "nao_nomeado" | "divergente";
      readonly host: string;
      readonly nomeado: string | null;
    };

/**
 * O host de uma URL de Postgres, sem credencial e sem caminho.
 *
 * ⚠️ **Corta no primeiro `.` OU `/`**, e os dois importam: `@` separa a
 * credencial (que não pode vazar para a tela), o `.` corta o domínio da Neon
 * (`…sa-east-1.aws.neon.tech`) e o `/` protege o caso de uma URL sem domínio.
 *
 * ⚠️ **`ep-x-pooler` e `ep-x` são hosts DIFERENTES por esta régua, e é o certo**:
 * cada script confere a URL que ELE abre, e conferir a outra seria conferir uma
 * conexão que ele não usa. ⛔ Não confunda isso com a proteção real — os dois
 * apontam para o MESMO banco. O que o fusível separa é **dev de produção**.
 */
export function hostDaUrl(url: string): string {
  return url.replace(/^.*@/, "").replace(/[./].*$/, "") || "?";
}

/**
 * O host nomeado bate com o do `.env`?
 *
 * @param url     a URL que o script vai realmente abrir.
 * @param nomeado o que veio em `--aplicar-em`, ou `undefined` se não veio.
 */
export function conferirHost(url: string, nomeado: string | undefined | null): VeredictoDoHost {
  const host = hostDaUrl(url);
  if (!nomeado) return { ok: false, motivo: "nao_nomeado", host, nomeado: null };
  if (nomeado !== host) return { ok: false, motivo: "divergente", host, nomeado };
  return { ok: true, host };
}

/**
 * A mensagem que o script imprime quando o fusível queima.
 *
 * ⚠️ Ela NOMEIA OS DOIS lados na divergência. Uma mensagem que só dissesse "host
 * errado" faria a pessoa conferir o argumento que digitou, que é a metade que
 * ela já conhece — o que ela não sabe é para onde o `.env` está apontando, e é
 * essa a informação que resolve.
 */
export function mensagemDoFusivel(v: Extract<VeredictoDoHost, { ok: false }>): string {
  if (v.motivo === "nao_nomeado") {
    return (
      `\n  ⛔ nomeie o host, e o nome tem de bater com o do .env\n\n` +
      `  Este .env resolveu para: ${v.host}\n\n` +
      `  Esta leitura enxerga o consumo de TODAS as clínicas.\n` +
      `    --aplicar-em ${v.host}\n`
    );
  }
  return (
    `\n  ⛔ o host nomeado NÃO é o do .env\n\n` +
    `  o .env resolveu:  ${v.host}\n` +
    `  você digitou:     ${v.nomeado}\n`
  );
}

/**
 * O valor de uma flag `--nome valor` em `argv`, ou `undefined`.
 *
 * ⚠️ Existe aqui para que o `primeiroArgumentoPosicional` abaixo e os scripts
 * leiam a MESMA régua de o que é flag. Duas leituras diferentes de `argv` no
 * mesmo processo foi exatamente o que produziu a regressão do mês default.
 */
export function valorDaFlag(argv: readonly string[], nome: string): string | undefined {
  const i = argv.indexOf(`--${nome}`);
  return i >= 0 ? argv[i + 1] : undefined;
}

/**
 * O primeiro argumento POSICIONAL — pulando flags e os valores delas.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ ESTA FUNÇÃO EXISTE POR CAUSA DE UMA REGRESSÃO QUE EU CAUSEI, e a linhagem
 * dela é o que a torna obrigatória.
 *
 * O `ai-usage-report.mts` lia o mês de `process.argv[2]` direto. Quando o
 * fusível virou obrigatório, `pnpm ai-usage:report --aplicar-em <host>` — sem
 * mês — passou a ler **`"--aplicar-em"` como período** e morrer com *"Período
 * inválido"*. O docblock continuava prometendo *"sem argumento ele usa o mês
 * corrente"*, um caminho que tinha virado inalcançável.
 *
 * ⚠️ **E o default não é conveniência**: ele existe para o recorte do relatório
 * ser o MESMO da gravação, senão os dois discordam na virada do mês — que é
 * literalmente o defeito da B352, na franquia. A B380 fechou essa classe e a
 * mensagem dela ensina *"para o mês corrente, OMITA o argumento"*.
 *
 * ⛔ Os 5 casos da B380 não pegaram a regressão porque testam `resolverPeriodo`
 * no núcleo: o que quebrou foi a FIAÇÃO na casca. Por isso a leitura de `argv`
 * também desce para cá.
 */
export function primeiroArgumentoPosicional(argv: readonly string[]): string | undefined {
  for (let i = 0; i < argv.length; i += 1) {
    const atual = argv[i]!;
    if (!atual.startsWith("--")) return atual;
    /*
     * Pula o VALOR da flag. ⚠️ `--flag=valor` não consome o próximo, e o
     * repositório usa as duas formas — ler errado aqui devolveria o valor de
     * uma flag como se fosse posicional, que é a mesma classe do defeito acima.
     */
    if (!atual.includes("=")) i += 1;
  }
  return undefined;
}
