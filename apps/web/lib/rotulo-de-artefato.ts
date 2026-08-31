import { formatClinicTime } from "@/lib/date-format";

/**
 * O RÓTULO DE UM DOCUMENTO EMITIDO — o que desempata dois artefatos iguais.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 O DEFEITO QUE ELE CONSERTA, e por que ele custa dinheiro
 *
 * O `title` de um documento é `` `${DOCUMENT_KIND_LABEL[kind]} de ${paciente}` ``
 * (`lib/actions/documents.ts`), e **nada impede duas receitas do mesmo paciente
 * na mesma consulta** — receita comum e a de controle especial são o caso
 * óbvio. As duas linhas ficam idênticas campo a campo.
 *
 * Medido a 375px pelo gate `conserta-design-ruim` de 29/08/2026: dois itens com
 * o MESMO texto (`Receita de Maria Aparecida dos Santos Oliveira`), a MESMA
 * largura visível (203px sobre 249px necessários), o MESMO checkbox marcado e o
 * MESMO botão. E como truncam no mesmo ponto, rolar o texto não ajuda: **os
 * títulos são iguais na origem**.
 *
 * ⛔ A consequência de marcar a linha errada não é estética: é uma assinatura
 * ICP-Brasil real e cobrada (não existe sandbox na Certillion, R2) sobre um PDF
 * imutável — que não se reescreve (invariante 6), não se apaga (invariante 4) e
 * não tem backfill (D56).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🙋 O DESEMPATE É A HORA DE EMISSÃO, E ELA VAI NA FRENTE — decisão do dono
 *
 * `14:42 · Receita de Maria Aparecida…`. O dado já existe no banco e já viajava
 * até a tela; o que faltava era usá-lo — e usá-lo no lugar que sobrevive.
 *
 * ⛔ **Não desempatar por ordinal** (*"Receita (1)"*, *"Receita (2)"*): o número
 * diz que são dois, não QUAL é qual — e a pergunta que o médico faz na hora de
 * marcar a caixa é a segunda.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ A HORA ESTAVA NO FIM, E O `truncate` COME O FIM PRIMEIRO
 *
 * A primeira versão desta função punha a hora no sufixo. O desempate existia na
 * STRING e **não chegava à tela**: os dois painéis renderizam o rótulo dentro de
 * `min-w-0 truncate`, e o que é cortado é justamente o sufixo.
 *
 * Medido pelo gate `conserta-design-ruim` de 29/08/2026, com a Inter real:
 *
 *   375px  → o rótulo cabe em **198px** e precisa de **310px**
 *   320px  → cabe 143px
 *   1280px → cabe **175px** — o DESKTOP é PIOR que o celular, porque o `aside`
 *            é fixo em `20rem` e a 375px o grid colapsa e o painel toma a
 *            largura inteira
 *
 * Não existe viewport em que ele coubesse. Na tela real: 6 rótulos, 4 deles
 * exibidos idênticos. E `Pedido de exame de <qualquer nome>` nunca mostrava a
 * hora a 375px — o tipo do documento consumia o orçamento sozinho.
 *
 * ✅ Com a hora na FRENTE o custo medido é **0px** de altura e 0 de layout, e o
 * que sobra depois do corte já é distinto. A alternativa (tirar o `truncate` e
 * deixar quebrar) custava até +32px no pior caso — decisão do dono: opção A.
 *
 * ☠️ E a lição que fica: **a trava afirmava sobre a string** (`textContent`), e
 * por isso ficou verde sobre uma tela em que os dois itens apareciam iguais. A
 * trava de hoje corta o rótulo no orçamento visível ANTES de comparar
 * (`test/rotulo-de-artefato.test.tsx`).
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE UMA FUNÇÃO, E NÃO A INTERPOLAÇÃO EM CADA PAINEL
 *
 * Porque a lista aparece em DOIS lugares — o painel de assinatura e o de
 * documentos, na mesma tela — e o gate registrou os dois com o mesmo defeito.
 * Consertar um só repetiria *"consertar a instância não é consertar a classe"*
 * (regra permanente, lastro B433/B434/B435). Duas interpolações divergem na
 * primeira vez que alguém edita uma: **ponteiro, nunca cópia**.
 *
 * ⚠️ A hora sai por `formatClinicTime`, no fuso da clínica (invariante 9). A
 * Vercel roda em UTC, e este produto já carimbou hora errada em documento
 * assinado uma vez (B9); um rótulo com 3 h de diferença desempataria pelo valor
 * errado, que é pior do que não desempatar.
 */
export function rotuloDeArtefato(doc: { title: string; createdAtISO: string }): string {
  return `${formatClinicTime(new Date(doc.createdAtISO))} · ${doc.title}`;
}
