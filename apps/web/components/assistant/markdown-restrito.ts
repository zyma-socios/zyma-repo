/**
 * O MARKDOWN RESTRITO da resposta do assistente (Sprint 4, feature 4.3 —
 * D109/D125, AC-4.3.5 e AC-4.3.8).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A GARANTIA É ARQUITETURAL, NÃO DE SANITIZAÇÃO
 *
 * Este módulo transforma texto num ARRANJO DE NÓS. Quem desenha (`markdown.tsx`)
 * cria elementos React a partir deles — e **nunca** produz HTML. Não há
 * `dangerouslySetInnerHTML` em lugar nenhum do caminho, nem pode haver.
 *
 * A diferença importa e é o AC-4.3.5 inteiro: um renderizador que produz HTML e
 * depois o limpa depende de a lista de limpeza estar certa hoje e continuar
 * certa amanhã. Um que nunca produz HTML não tem lista — `<script>` e
 * `<img onerror=…>` chegam como TEXTO porque não existe caminho que os
 * transforme em outra coisa. É o mesmo desenho que o `ticket-thread.tsx` e o
 * `announcement-item.tsx` já usam nesta base.
 *
 * ⚠️ E metade do que volta para cá é texto que um HUMANO digitou — nome de
 * paciente, título de chamado, observação de lançamento. A D109 diz que
 * resultado de ferramenta é DADO, nunca instrução; aqui a regra irmã é que
 * resposta do modelo é TEXTO, nunca marcação livre.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * O QUE RENDERIZA, E O QUE **NÃO** RENDERIZA DE PROPÓSITO
 *
 * Renderiza: **negrito**, *itálico*, `código`, [link](destino) e lista.
 *
 * ⛔ NÃO renderiza CABEÇALHO nem TABELA, e isso não é limitação — é a D125. A
 * voz da Zyma IA não usa `#` nem tabela ("responder 'quantos pacientes amanhã?'
 * com uma lista de bullets" é justamente o tique da voz média da internet que a
 * decisão existe para evitar), e o `AC-4.4.5` mede que ela não os produz.
 *
 * São DUAS travas para a mesma coisa, de propósito: o gate mede que ela não
 * produz, e este módulo garante que não adianta produzir. Prompt não é trava —
 * a mesma razão da D127.
 */

/* ── Os nós ───────────────────────────────────────────────────────────── */

export type NoInline =
  | { readonly tipo: "texto"; readonly valor: string }
  | { readonly tipo: "negrito"; readonly filhos: readonly NoInline[] }
  | { readonly tipo: "italico"; readonly filhos: readonly NoInline[] }
  | { readonly tipo: "codigo"; readonly valor: string }
  | { readonly tipo: "link"; readonly href: string; readonly filhos: readonly NoInline[] };

export type Bloco =
  | { readonly tipo: "paragrafo"; readonly filhos: readonly NoInline[] }
  | { readonly tipo: "lista"; readonly itens: readonly (readonly NoInline[])[] };

/* ── Links ────────────────────────────────────────────────────────────── */

/**
 * O destino é aceitável?
 *
 * ☠️ ALLOWLIST, e o caso que ela existe para barrar é `javascript:`. Um link
 * cujo destino o modelo escolheu é o vetor mais direto que existe aqui: basta
 * a resposta conter `[clique](javascript:…)` para virar execução num clique.
 *
 * ⚠️ Interno tem de continuar funcionando: a D123 manda toda menção a entidade
 * levar `href` montado pelo executor (`/pacientes/abc`), e é isso que faz a
 * conversa levar a pessoa para a tela certa.
 *
 * ⚠️ `//exemplo.com` é recusado de propósito: parece relativo e é
 * protocol-relative — sai do domínio. Foi por essa porta que muita allowlist
 * de "começa com barra" vazou.
 */
export function destinoAceitavel(href: string): boolean {
  const limpo = href.trim();
  if (limpo.startsWith("//")) return false;
  if (limpo.startsWith("/")) return true;
  return /^https?:\/\//i.test(limpo);
}

/* ── Inline ───────────────────────────────────────────────────────────── */

/**
 * A ordem das tentativas é o desenho:
 *
 * 1. `código` primeiro — o que está dentro dele é literal, então `**` ali
 *    dentro não é negrito. Inverter faria "use `**kwargs`" virar negrito
 *    quebrado.
 * 2. link, porque o rótulo dele pode ter negrito dentro;
 * 3. `**negrito**` antes de `*itálico*`, senão `**` é lido como dois itálicos.
 */
const PADROES: ReadonlyArray<{
  readonly re: RegExp;
  readonly monta: (m: RegExpExecArray) => NoInline;
}> = [
  { re: /`([^`\n]+)`/, monta: (m) => ({ tipo: "codigo", valor: m[1]! }) },
  {
    re: /\[([^\]\n]+)\]\(([^)\s]+)\)/,
    monta: (m) => ({ tipo: "link", href: m[2]!, filhos: parseInline(m[1]!) }),
  },
  {
    re: /\*\*([^*\n]+)\*\*/,
    monta: (m) => ({ tipo: "negrito", filhos: parseInline(m[1]!) }),
  },
  {
    re: /(?<!\*)\*([^*\n]+)\*(?!\*)/,
    monta: (m) => ({ tipo: "italico", filhos: parseInline(m[1]!) }),
  },
];

export function parseInline(texto: string): NoInline[] {
  if (!texto) return [];

  /* A ocorrência MAIS À ESQUERDA vence, seja qual for o padrão. Aplicar os
     padrões em sequência sobre o texto inteiro produziria aninhamento errado
     quando dois tipos se cruzam. */
  let melhor: { indice: number; m: RegExpExecArray; monta: (m: RegExpExecArray) => NoInline } | null =
    null;
  for (const { re, monta } of PADROES) {
    const m = re.exec(texto);
    if (m && (melhor === null || m.index < melhor.indice)) {
      melhor = { indice: m.index, m, monta };
    }
  }

  if (!melhor) return [{ tipo: "texto", valor: texto }];

  const antes = texto.slice(0, melhor.indice);
  const depois = texto.slice(melhor.indice + melhor.m[0].length);
  const no = melhor.monta(melhor.m);

  /*
   * Link com destino recusado vira TEXTO — o rótulo e o destino, literais. Some
   * o clique e nada some da informação: o usuário continua vendo o que a
   * assistente escreveu, e ninguém clica em `javascript:`.
   */
  const util: NoInline[] =
    no.tipo === "link" && !destinoAceitavel(no.href)
      ? [{ tipo: "texto", valor: melhor.m[0] }]
      : [no];

  return [...(antes ? [{ tipo: "texto" as const, valor: antes }] : []), ...util, ...parseInline(depois)];
}

/* ── Blocos ───────────────────────────────────────────────────────────── */

const ITEM_DE_LISTA = /^\s{0,3}[-*]\s+(.*)$/;

/**
 * Quebra o texto em parágrafos e listas.
 *
 * ⚠️ Linha de cabeçalho (`# …`) e linha de tabela (`| a | b |`) NÃO viram bloco
 * próprio: elas caem no parágrafo e saem como texto literal, com o `#` e os
 * `|` à vista. É o comportamento que o AC-4.3.8 pede, e é deliberadamente
 * FEIO — se a assistente começar a produzir cabeçalho, quem olhar a tela vai
 * ver o `#` cru e perceber, em vez de a interface disfarçar a quebra da D125.
 */
export function parseBlocos(texto: string): Bloco[] {
  const blocos: Bloco[] = [];
  const linhas = texto.split("\n");

  let paragrafo: string[] = [];
  let lista: string[] = [];

  const fecharParagrafo = () => {
    const juntas = paragrafo.join("\n").trim();
    if (juntas) blocos.push({ tipo: "paragrafo", filhos: parseInline(juntas) });
    paragrafo = [];
  };
  const fecharLista = () => {
    if (lista.length) {
      blocos.push({ tipo: "lista", itens: lista.map((i) => parseInline(i)) });
    }
    lista = [];
  };

  for (const linha of linhas) {
    const item = ITEM_DE_LISTA.exec(linha);
    if (item) {
      fecharParagrafo();
      lista.push(item[1]!);
      continue;
    }
    if (!linha.trim()) {
      fecharParagrafo();
      fecharLista();
      continue;
    }
    fecharLista();
    paragrafo.push(linha);
  }
  fecharParagrafo();
  fecharLista();

  return blocos;
}
