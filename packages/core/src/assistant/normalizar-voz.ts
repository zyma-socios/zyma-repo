/**
 * NORMALIZAÇÃO DA SAÍDA — o travessão, no servidor (AC-4.4.1 / AC-4.4.2).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO EXISTE, DEPOIS DE O SPRINT INTEIRO DIZER QUE PROMPT NÃO É TRAVA
 *
 * O `voz.md` foi endurecido contra o travessão e o número caiu de 4 para 0 numa
 * rodada. Depois voltou a 1, depois a 2, com o **mesmo** arquivo. Endurecer o
 * prompt REDUZIU e não ELIMINOU — que é a definição de não ser trava, e é a
 * mesma doutrina que a B409 aplicou aos horários.
 *
 * O `evaluator` nomeou a contradição na 2ª rodada: *"a única coisa que sustenta
 * cinco critérios 🔴 de voz é o `voz.md`"*, e este sprint aplicou a doutrina
 * oposta em todo lugar menos ali. O dono arbitrou em 22/08/2026: **o travessão
 * vira trava de servidor.**
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE SÓ O TRAVESSÃO, E NÃO OS OUTROS TRÊS VERMELHOS
 *
 * Porque este é o único **meaning-preserving**. Trocar `—` por vírgula não muda
 * o que a frase diz; é pontuação. Os outros três não são:
 *
 *   • **AC-4.4.4 (jargão)** — remover *"o parâmetro profissionalId veio null"*
 *     muda o que a frase afirma. Virou a **B410**, com conserto próprio.
 *   • **AC-4.4.6 (2 frases)** — cortar uma frase corta conteúdo.
 *   • **AC-4.4.10 (recusa)** — é julgamento sobre a resposta, não string.
 *
 * É a mesma linha que a D138 traçou nos horários: quando consertar exige
 * ADIVINHAR o que ela quis dizer, avisa-se em vez de reescrever.
 */

/** Travessão e meia-risca. O hífen comum fica de fora: é pontuação legítima. */
const TRACOS = /[—–]/;

/**
 * Onde, no texto, moram os trechos que vieram do DADO DA CLÍNICA.
 *
 * ☠️ ELES SÃO INTOCÁVEIS, e o motivo é concreto: um paciente cadastrado como
 * `"Ana — Maria Souza"` teria o nome corrompido para `"Ana, Maria Souza"` pela
 * normalização. O produto reescrevendo o nome de uma pessoa é pior que o
 * travessão que ele conserta.
 *
 * É o mesmo recorte que o detector das canárias faz com `prosaDela` — lá para
 * não reprovar a voz por causa do cadastro do cliente; aqui para não estragar
 * o cadastro do cliente por causa da voz.
 */
function faixasDeDado(texto: string, trechosDeDado: readonly string[]): [number, number][] {
  const faixas: [number, number][] = [];
  for (const trecho of trechosDeDado) {
    const t = trecho.trim();
    /* Trecho curto casaria em qualquer lugar e protegeria o texto inteiro. */
    if (t.length < 3 || !TRACOS.test(t)) continue;
    let i = texto.indexOf(t);
    while (i !== -1) {
      faixas.push([i, i + t.length]);
      i = texto.indexOf(t, i + t.length);
    }
  }
  return faixas;
}

/**
 * Troca o travessão da PROSA por vírgula, preservando o que veio do dado.
 *
 * ⚠️ **A vírgula, e não o ponto.** As três saídas que o `voz.md` ensina são
 * ponto, vírgula e parênteses — e só a vírgula é aplicável sem ler a frase: o
 * ponto exigiria maiúscula na palavra seguinte e quebraria no travessão usado
 * no meio de uma oração; os parênteses exigiriam saber que aquilo é um aparte.
 * A vírgula é gramatical em praticamente todo lugar onde o travessão separa, e
 * **nunca muda o significado**.
 *
 * ⚠️ **Traço em começo de linha NÃO é tocado.** Ali ele é marcador de lista, e
 * trocá-lo por vírgula produziria `", item"`. O detector continua acusando esse
 * caso — é outro problema (lista feita com travessão), e ele fica visível em
 * vez de virar uma linha estranha.
 */
export function normalizarTravessao(
  texto: string,
  trechosDeDado: readonly string[] = [],
): string {
  if (!TRACOS.test(texto)) return texto;

  const faixas = faixasDeDado(texto, trechosDeDado);
  const protegido = (i: number) => faixas.some(([de, ate]) => i >= de && i < ate);

  let saida = "";
  let i = 0;
  while (i < texto.length) {
    const c = texto[i]!;
    if (!TRACOS.test(c) || protegido(i)) {
      saida += c;
      i += 1;
      continue;
    }

    /* Começo de linha (só espaço antes) é marcador de lista: não se mexe. */
    const antes = saida.replace(/[^\n]*$/, (l) => l).match(/([^\n]*)$/)?.[1] ?? "";
    if (antes.trim() === "") {
      saida += c;
      i += 1;
      continue;
    }

    /* Come o espaço que sobrou antes, e o que vier depois do traço. */
    saida = saida.replace(/\s+$/, "");
    saida += ",";
    i += 1;
    while (i < texto.length && /[ \t]/.test(texto[i]!)) i += 1;
    if (i < texto.length && texto[i] !== "\n") saida += " ";
  }
  return saida;
}

/**
 * Os valores de texto que vieram do dado, para `normalizarTravessao` proteger.
 *
 * ⚠️ Só strings com traço interessam — o resto seria peso morto na varredura.
 */
export function trechosComTraco(dadoBruto: string): string[] {
  if (!TRACOS.test(dadoBruto)) return [];
  let arvore: unknown;
  try {
    arvore = JSON.parse(dadoBruto);
  } catch {
    return [];
  }
  const achados: string[] = [];
  const andar = (v: unknown) => {
    if (typeof v === "string") {
      if (TRACOS.test(v)) achados.push(v);
    } else if (Array.isArray(v)) {
      for (const x of v) andar(x);
    } else if (v && typeof v === "object") {
      for (const x of Object.values(v)) andar(x);
    }
  };
  andar(arvore);
  return achados;
}
