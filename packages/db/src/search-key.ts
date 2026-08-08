/**
 * Normalização da chave de busca de `organization` (D58, Feature 7.1).
 *
 * Vive em módulo PRÓPRIO — sem `server-only`, sem Prisma, sem import de nada —
 * porque é a única parte disto que dá para provar por teste de unidade. Quem
 * quiser saber o que a busca faz com um acento lê e roda ESTE arquivo, não uma
 * extensão de cliente acoplada a um banco.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE A NORMALIZAÇÃO MORA AQUI, E NÃO NO BANCO (D58)
 *
 * O caminho óbvio seria `unaccent` + índice de expressão no Postgres. Ele está
 * fechado por três coisas, nesta ordem de peso:
 *
 * 1. `mode: "insensitive"` do Prisma é case-insensitive, NUNCA
 *    accent-insensitive: `ILIKE '%clinica%'` não alcança "Clínica". Medido no
 *    banco de dev com 22 clínicas: "clinica" achava 11, "clínica" achava 10 —
 *    conjuntos DIFERENTES, e nenhum dos dois completo (B48).
 * 2. Normalizar só o TERMO não resolve: a comparação acontece no banco, contra
 *    o dado como ele está gravado. Os DOIS lados precisam estar normalizados —
 *    daí a coluna derivada.
 * 3. `apps/admin/scripts/check-admin-access.mjs` barra SQL cru no admin, com
 *    exceção só para o `SELECT 1` do health. `unaccent` exigiria abrir essa
 *    exceção, e enfraquecer o guard para melhorar uma busca é mau negócio.
 */

/**
 * Marcas de acentuação separadas pela decomposição NFD.
 *
 * `normalize("NFD")` quebra "í" em "i" + combining acute; a classe apaga a
 * segunda metade e sobra o "i". Vale para cedilha ("ç" → "c") e til ("ã" → "a")
 * pelo mesmo caminho, sem tabela de-para para manter.
 */
const MARCAS_DE_ACENTO = /\p{Diacritic}/gu;

/**
 * Texto comparável: sem acento, em minúsculas e com espaço colapsado.
 *
 * O colapso de espaço não é enfeite — "Clínica  Aurora" (dois espaços, erro de
 * digitação no cadastro) e "Clínica Aurora" precisam gerar a MESMA chave, senão
 * quem busca o nome certo não acha o registro torto.
 *
 * ⚠️ `NFD` é uma PAREDE, não estilo — não troque por `NFKD` para "melhorar a
 * busca". `NFD` é decomposição canônica; `NFKD` é de compatibilidade, e sob ela
 * `％` (U+FF05, por-cento de largura completa) vira `%`. Como esta função roda
 * ANTES do `escapeLikeWildcards` (o escape é do admin, que compara), o `％`
 * digitado por um usuário passaria a chegar ao banco como curinga JÁ escapado
 * tarde demais — e `?q=％` voltaria a devolver a base inteira, que é exatamente
 * o defeito que o sprint 1 corrigiu. Medido no gate `verificar-seguranca:piso`
 * do sprint 7: com `NFD`, `％` devolve zero linhas.
 */
export function normalizeText(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(MARCAS_DE_ACENTO, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Só os dígitos — é assim que o CNPJ entra na chave, sem pontuação nenhuma. */
export function onlyDigits(valor: string): string {
  return valor.replace(/\D/g, "");
}

/**
 * O que a chave de busca de uma organização consome. Aceita `null`/`undefined`
 * em qualquer campo porque é exatamente assim que as linhas existem: `cnpj` é
 * opcional no schema e nasce nulo em toda clínica criada pelo onboarding antes
 * de alguém preencher o cadastro.
 */
export interface OrganizationSearchParts {
  name?: string | null;
  slug?: string | null;
  cnpj?: string | null;
}

/**
 * Monta a `searchKey`: nome e slug normalizados, CNPJ reduzido a dígitos, unidos
 * por espaço.
 *
 * ⚠️ CADA PARTE TEM TRATAMENTO PRÓPRIO, e a ordem importa. Aplicar o filtro de
 * dígitos na string inteira apagaria o nome — "clinica aurora 11222333000155"
 * viraria "11222333000155" e a busca por texto pararia de funcionar por
 * completo. O `onlyDigits` só toca o CNPJ.
 *
 * Campo ausente simplesmente não entra: nada de string "null" nem espaço duplo
 * no meio da chave (o que faria um `contains` por "aurora  " falhar sem razão
 * visível).
 */
export function buildSearchKey(parts: OrganizationSearchParts): string {
  return [
    parts.name ? normalizeText(parts.name) : "",
    parts.slug ? normalizeText(parts.slug) : "",
    parts.cnpj ? onlyDigits(parts.cnpj) : "",
  ]
    .filter((parte) => parte.length > 0)
    .join(" ");
}

/**
 * A `searchKey` de um CHAMADO DE SUPORTE: o assunto normalizado, e só ele
 * (SPEC-ADMIN-OPERACAO sprint 3, feature 3.2).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE UMA SEGUNDA COLUNA, E NÃO REUSO DA DE `organization`
 *
 * O sprint 7 resolveu o B48 para o NOME DA CLÍNICA. A fila do admin busca por
 * ASSUNTO DO CHAMADO — outra tabela, outro texto. Comparar `subject` cru com o
 * termo já passado por `searchTermVariants` traria o bug de volta inteiro:
 * "manutenção" não acha "manutencao", porque `ILIKE` é case-insensitive e NUNCA
 * accent-insensitive. O que se herda do sprint 7 é o MÉTODO, não a coluna.
 *
 * ⚠️ SÓ O ASSUNTO ENTRA. O corpo das mensagens fica de fora, e não por
 * performance: ele pode conter dado de paciente digitado apesar do aviso da
 * tela, e varrê-lo com `contains` espalharia esse conteúdo por mais um caminho
 * (plano de query, log lento do banco, futuro índice de texto). É a mesma regra
 * que o `ListSupportTicketsSchema` já declara para o lado do web.
 *
 * Sem `onlyDigits` e sem partes múltiplas: o assunto é texto livre de 3 a 120
 * caracteres, e reduzir dígitos aqui apagaria "erro 500 na agenda".
 */
export function buildTicketSearchKey(subject?: string | null): string {
  return subject ? normalizeText(subject) : "";
}

/**
 * Um termo é "CNPJ digitado" quando só tem dígitos e a pontuação de CNPJ.
 *
 * É o que separa `00.000.000/0001-00` de `Clínica 24h`: os dois contêm dígito,
 * mas só o primeiro é uma tentativa de achar um CNPJ.
 */
function looksLikeCnpj(termo: string): boolean {
  return /^[\d./\-\s]+$/.test(termo) && /\d/.test(termo);
}

/**
 * As formas com que um termo do usuário é comparado contra `searchKey`.
 *
 * Devolve uma ou duas: a normalizada sempre, e a só-dígitos quando o termo tem
 * cara de CNPJ. É o que faz `00.000.000/0001-00` e `00000000000100` acharem a
 * MESMA clínica — a chave guarda só dígitos, então o termo pontuado precisa da
 * segunda forma para casar.
 *
 * A variante de dígitos é condicionada de propósito. Se ela entrasse para
 * qualquer termo com número, buscar "Clínica 24h" passaria a comparar também
 * por "24" — e traria toda clínica com 24 em qualquer lugar da chave. Corrigir
 * o CNPJ não pode custar uma busca por nome mais burra.
 *
 * Lista vazia = o termo é só espaço. Quem chama trata isso como AUSÊNCIA de
 * busca, não como busca por vazio (`contains: ""` casaria com a base inteira).
 *
 * ⚠️ ARBITRAGEM — a SPEC se contradiz aqui, e o critério venceu o texto.
 * O caso alternativo da 7.2 manda tratar "só pontuação" como ausência de busca;
 * o acceptance criterion da mesma feature manda `?q=%` devolver ZERO. `%` é
 * pontuação: se ela virasse ausência de busca, `?q=%` devolveria a base
 * inteira — exatamente o que o critério proíbe, e exatamente o defeito que o
 * `escapeLikeWildcards` do sprint 1 corrigiu.
 *
 * Então só espaço em branco vira ausência. Pontuação sem letra nem dígito
 * ("...", "%", "---") continua sendo uma busca de verdade, que simplesmente não
 * acha nada — e a tela diz "nenhum cliente encontrado com a busca ...", que é
 * mais honesto do que devolver 22 linhas para quem digitou três pontos.
 *
 * A pontuação também NÃO pode ser removida do termo: o slug tem hífen
 * (`qa-clinica-acucena-7`), e um termo higienizado deixaria de achá-lo.
 */
export function searchTermVariants(termo: string): string[] {
  const normalizado = normalizeText(termo);
  if (normalizado.length === 0) return [];

  const variantes = [normalizado];
  if (looksLikeCnpj(termo)) {
    const digitos = onlyDigits(termo);
    if (digitos.length > 0 && digitos !== normalizado) variantes.push(digitos);
  }
  return variantes;
}
