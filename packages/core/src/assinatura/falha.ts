import {
  SignatureAuthExpiredError,
  SignatureDocumentRejectedError,
  SignatureInFlightError,
} from "../errors";

/**
 * CLASSIFICAÇÃO DA FALHA DE ASSINATURA — a peça de que o LOTE da 4.3 depende.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO É UM CÓDIGO E NÃO UMA FRASE
 *
 * Regra permanente do `AGENTS.md`: *casar frase não é casar classe, e o texto é
 * de PRODUTO*. Lastro por ID, duas vezes — a **B421/D158** (que decidia por
 * regex sobre "Schema is too complex.") e o achado C1 do sprint 2 do ICP (o
 * `router.refresh()` procurava `conecte o certificado` e a frase literal da
 * SPEC era outra, com o número medido IDÊNTICO ao de antes do conserto).
 *
 * A origem devolve um CÓDIGO; o consumidor decide por ele.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 🔴 A PROPRIEDADE QUE O CÓDIGO CARREGA: o RAIO da falha
 *
 * Não é "que erro foi". É **até onde ele alcança** — e é essa a pergunta que o
 * lote precisa responder a cada item:
 *
 *   `sessao_morta`   → a SESSÃO do certificado não serve mais. Alcança tudo:
 *                      nada do que vier depois vai funcionar, e a tela precisa
 *                      ser recarregada porque ela ainda anuncia "Conectado até".
 *   `item_recusado`  → a falha é DAQUELE artefato e de mais nada. A sessão está
 *                      viva, o certificado está válido, e o próximo item tem
 *                      chance real de passar. Duas coisas caem aqui, e por
 *                      razões diferentes: o DOCUMENTO recusado pelo provedor
 *                      (711/712/713) e o item que **outra execução já está
 *                      assinando** (a trava do ato cobrado, F2 do sprint 4).
 *   `undefined`      → não se sabe o raio. **Trata-se como global** (o lote
 *                      aborta), porque a assimetria manda: parar cedo custa
 *                      cliques; seguir custa assinaturas reais de estado
 *                      desconhecido, e na Certillion não existe sandbox (R2).
 *                      É o mesmo raciocínio da D75 e da D76.
 *
 * ⛔ **A ausência de código NÃO é "continua"** — é justamente o contrário. Quem
 * inverter esse default transforma toda falha nova em lote que segue adiante
 * gastando crédito, e nada acende.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠️ POR QUE `instanceof` E NÃO O `code` DA `DomainError`
 *
 * `SignatureDocumentRejectedError` existe como CLASSE PRÓPRIA justamente para
 * ser distinguível assim — está escrito no docblock dela, em `errors.ts`: *"se
 * ela deixar de ser uma classe própria, a regra 'segue o lote' some sem nada
 * acender"*. Ler `error.code` faria a distinção depender de uma string, que é
 * a mesma fragilidade que esta função existe para evitar.
 *
 * ⚠️ E o `instanceof` tem um furo conhecido neste repositório, declarado aqui
 * porque ele já mordeu: `vi.resetModules()` produz DUAS cópias da classe e todo
 * `instanceof` passa a cair no ramo default. Bancada que dubla o erro precisa
 * importar a classe do MESMO grafo de módulos que o código sob teste.
 */
export type SignatureFailureCode = "sessao_morta" | "item_recusado";

/**
 * O raio da falha — `undefined` quando não se sabe (e não se sabe é GLOBAL).
 *
 * @param error O erro que subiu do adapter ou da nossa orquestração.
 * @returns O código, ou `undefined` para "raio desconhecido".
 */
export function classificarFalhaDeAssinatura(
  error: unknown,
): SignatureFailureCode | undefined {
  if (error instanceof SignatureAuthExpiredError) return "sessao_morta";
  if (error instanceof SignatureDocumentRejectedError) return "item_recusado";
  /* A trava do ato cobrado: aquele artefato está sendo assinado por outra
     execução AGORA. Nada além dele foi afetado — os outros itens do lote
     seguem, exatamente como já seguiam quando a trava do prontuário recusava. */
  if (error instanceof SignatureInFlightError) return "item_recusado";
  return undefined;
}

/**
 * O lote pode seguir para o próximo artefato depois desta falha?
 *
 * 🔴 A regra da 4.3 em UMA função, e ela é a mesma para os dois consumidores (a
 * action, que produz o código, e o painel, que orquestra) — duas cópias de uma
 * regra de dinheiro divergem no primeiro erro novo.
 *
 * ⛔ Escrita por INCLUSÃO, nunca por exclusão. "Aborta em 249, 400, 301, 212,
 * 218, 223, 600, 604, 605, 620" é lista de estados mortos, e lista fechada
 * envelhece sem avisar (regra permanente, sprint 2 do ICP: `status =
 * 'EXPIRADA'` deixava `'REVOGADA'` passar). A pergunta certa não é *"qual erro
 * aborta?"* — é *"esta falha é comprovadamente só daquele artefato?"*. Só um
 * `sim` explícito segue.
 */
export function loteSegueApos(codigo: SignatureFailureCode | undefined): boolean {
  return codigo === "item_recusado";
}
