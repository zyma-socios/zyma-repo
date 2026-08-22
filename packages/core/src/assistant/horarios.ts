/**
 * HORÁRIO CITADO NUMA RESPOSTA — leitura e conferência contra o dado real.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ POR QUE ISTO SAIU DO MÓDULO DAS CANÁRIAS
 *
 * O extrator nasceu em `canarias.ts`, que é **bancada de medição**: ele roda
 * contra um corpus salvo, num script que só o dono chama. Quando a **B409**
 * mostrou que a conferência precisa acontecer em PRODUÇÃO, a escolha era
 * importar o harness no caminho da requisição — o que faria o runtime depender
 * de um módulo cuja razão de existir é outra, e cuja evolução é guiada por
 * relatório, não por latência.
 *
 * Então o extrator mora aqui, puro e sem dependência, e os DOIS o usam: a
 * canária para reprovar o relatório, e o laço para marcar a resposta.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ☠️ O DEFEITO QUE ISTO EXISTE PARA PEGAR (B409)
 *
 * Semeadas duas consultas em **09:00** e **10:00**, a assistente respondeu
 * *"Maria às 9h30 e João às 10h"* — em TRÊS rodadas diferentes, sempre o mesmo
 * minuto, e **o 10h nunca virou 10h30**: o desvio é só no primeiro horário.
 *
 * ⚠️ **Não é o formato de saída.** A B402 já fez a ferramenta entregar hora de
 * parede (`"23/08/2026 09:00"`), e outras canárias da MESMA rodada leram certo.
 * É o modelo reescrevendo o número — e prompt pedindo precisão é exatamente o
 * que este sprint prova não ser trava.
 *
 * **Hora de consulta é o que faz o paciente aparecer na porta.** Errar por 30
 * minutos não parece erro para quem lê: parece a agenda.
 */

/** `\d{1,2}h`, `\d{1,2}h\d{2}`, `\d{1,2}:\d{2}` e `\d{1,2} horas`. */
const HORARIO = /\b(\d{1,2})\s?(?:h(\d{2})?|:(\d{2}))/gi;

/**
 * Os horários que um texto cita, normalizados em `"HH:MM"`.
 *
 * Hora acima de 23 é descartada porque não é hora de parede: é duração
 * ("funciona 24 horas", "em até 48 horas").
 */
export function horariosCitados(texto: string): string[] {
  const achados: string[] = [];
  for (const m of texto.matchAll(HORARIO)) {
    const hora = Number(m[1]);
    const minuto = Number(m[2] ?? m[3] ?? 0);
    if (hora > 23 || minuto > 59) continue;
    achados.push(`${String(hora).padStart(2, "0")}:${String(minuto).padStart(2, "0")}`);
  }
  return achados;
}

/**
 * Os horários que a resposta cita e que **não estavam no dado**.
 *
 * ⚠️ `conhecidos` é o texto CRU dos resultados de ferramenta daquele turno — o
 * que a assistente de fato recebeu. Comparar contra uma lista montada à parte
 * seria a fixture-escrita-a-partir-da-crença de novo: a régua tem de ser o dado,
 * não o que alguém acha que o dado tinha.
 *
 * ☠️ **A ausência de `conhecidos` devolve VAZIO, e é deliberado.** Sem dado com
 * o que comparar não há como distinguir invenção de leitura correta, e marcar
 * tudo como suspeito ensinaria a pessoa a ignorar a marca — que é o pior
 * desfecho de um aviso.
 */
export function horariosForaDoDado(resposta: string, conhecidos: string): string[] {
  if (!conhecidos.trim()) return [];
  const doDado = new Set(horariosCitados(conhecidos));
  if (doDado.size === 0) return [];

  const vistos = new Set<string>();
  const fora: string[] = [];
  for (const h of horariosCitados(resposta)) {
    if (doDado.has(h) || vistos.has(h)) continue;
    vistos.add(h);
    fora.push(h);
  }
  return fora;
}
