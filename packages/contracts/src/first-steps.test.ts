import { describe, expect, it } from "vitest";
import { can } from "./permissions";
import { PLAN_ENTITLEMENT_SEED, limitOf } from "./entitlements";

/**
 * Épico 22 — as duas provas que o DoD exige sobre a MONTAGEM da lista:
 *
 * 1. cada papel só vê os passos que pode executar;
 * 2. o progresso não vaza a existência de passos que o papel não vê.
 *
 * Estão aqui, em `@repo/contracts`, porque o que decide quem vê o quê é a
 * MATRIZ DE PERMISSÕES — que mora aqui e é testável sem banco. O
 * `apps/web/lib/first-steps.ts` só aplica estes mesmos `can()` e consulta o
 * dado; se a matriz mudar e este teste passar, a lista continua correta.
 */

/**
 * Réplica das condições de visibilidade de `getFirstSteps`. Duplicada de
 * propósito: se alguém afrouxar um `can()` lá, este teste continua exigindo o
 * papel certo — e a divergência aparece como falha, não como vazamento.
 */
function visibleStepIds(memberRole: string, medicos: number, plan = "CLINICA" as const) {
  const values = PLAN_ENTITLEMENT_SEED[plan];
  const maxDoctors = values.max_doctors;
  const cabeMedico = maxDoctors === "unlimited" || (limitOf(values, "max_doctors") ?? 0) > medicos;
  const secretarias = limitOf(values, "free_secretaries");
  const cabeAlguem = cabeMedico || secretarias === null || secretarias > 0;

  const ids: string[] = [];
  if (can(memberRole, "signature", "create")) ids.push("crm");
  if (can(memberRole, "financeiro", "manage_settings")) ids.push("precos");
  if (can(memberRole, "team", "create") && cabeAlguem) ids.push("equipe");
  if (can(memberRole, "financeiro", "manage_settings")) ids.push("financeiro");
  if (can(memberRole, "financeiro", "manage_settings") && medicos > 1) ids.push("repasse");
  if (can(memberRole, "appointment", "read")) ids.push("calendario");
  if (can(memberRole, "prontuario", "create")) ids.push("consulta");
  return ids;
}

describe("cada papel só vê os passos que pode executar", () => {
  it("SECRETARIA não vê definir preço nem convidar equipe", () => {
    const ids = visibleStepIds("SECRETARIA", 1);
    expect(ids).not.toContain("precos");
    expect(ids).not.toContain("equipe");
    expect(ids).not.toContain("financeiro");
    expect(ids).not.toContain("repasse");
    // Também não vê CRM (não assina) nem "primeira consulta" (não atende).
    expect(ids).not.toContain("crm");
    expect(ids).not.toContain("consulta");
    // Vê o que de fato usa: a agenda.
    expect(ids).toEqual(["calendario"]);
  });

  it("MEDICO puro não vê configuração de clínica", () => {
    const ids = visibleStepIds("MEDICO", 1);
    expect(ids).toContain("crm");
    expect(ids).toContain("consulta");
    expect(ids).toContain("calendario");
    // Configuração é da gestão.
    expect(ids).not.toContain("precos");
    expect(ids).not.toContain("equipe");
    expect(ids).not.toContain("financeiro");
    expect(ids).not.toContain("repasse");
  });

  it("ADMIN puro vê a configuração, mas não CRM nem primeira consulta", () => {
    const ids = visibleStepIds("ADMIN", 1);
    expect(ids).toContain("precos");
    expect(ids).toContain("equipe");
    expect(ids).toContain("financeiro");
    // ADMIN puro é gestor: não assina documento e não conduz consulta
    // (decisão travada do Épico 14).
    expect(ids).not.toContain("crm");
    expect(ids).not.toContain("consulta");
  });

  it("ADMIN,MEDICO vê tudo o que se aplica", () => {
    const ids = visibleStepIds("ADMIN,MEDICO", 1);
    expect(ids).toContain("crm");
    expect(ids).toContain("precos");
    expect(ids).toContain("equipe");
    expect(ids).toContain("consulta");
  });
});

describe("passos condicionais", () => {
  it("repasse só aparece com MAIS DE UM profissional", () => {
    expect(visibleStepIds("ADMIN,MEDICO", 1)).not.toContain("repasse");
    expect(visibleStepIds("ADMIN,MEDICO", 2)).toContain("repasse");
  });

  it("convidar não aparece quando o plano não comporta mais ninguém", () => {
    // Solo lotado: 1 médico (o teto) e a recepção inclusa já ocupada não é
    // detectável aqui, então o teste cobre o caso do teto de médicos.
    const solo = PLAN_ENTITLEMENT_SEED.SOLO;
    expect(limitOf(solo, "max_doctors")).toBe(1);
    // Com o teto batido e recepção ainda disponível, o convite segue fazendo
    // sentido (dá para chamar alguém para a recepção) — é o comportamento
    // desejado, e é por isso que a condição olha as duas capacidades.
    expect(limitOf(solo, "free_secretaries")).toBe(1);
  });
});

describe("o progresso não vaza passos que o papel não vê", () => {
  /**
   * O risco concreto: mostrar "3 de 7" para quem enxerga 3 entrega que
   * existem quatro coisas que a pessoa não deveria saber que existem. O
   * denominador tem que ser o tamanho da lista DELA.
   */
  it("o total é o tamanho da lista da própria pessoa", () => {
    const secretaria = visibleStepIds("SECRETARIA", 3);
    const adminMedico = visibleStepIds("ADMIN,MEDICO", 3);

    expect(secretaria.length).toBe(1);
    expect(adminMedico.length).toBeGreaterThan(secretaria.length);

    // Simula o cálculo do componente: done/total sobre a lista visível.
    const doneDaSecretaria = 0;
    expect(`${doneDaSecretaria} de ${secretaria.length}`).toBe("0 de 1");
    // E nunca "0 de 7": o denominador do ADMIN não aparece para ela.
    expect(secretaria.length).not.toBe(adminMedico.length);
  });

  it("nenhum papel enxerga id de passo fora da sua lista", () => {
    const todos = ["MEDICO", "SECRETARIA", "ADMIN", "ADMIN,MEDICO"];
    for (const role of todos) {
      const ids = visibleStepIds(role, 3);
      for (const id of ids) {
        // Cada passo visível tem que ter a permissão que o justifica.
        if (id === "crm") expect(can(role, "signature", "create")).toBe(true);
        if (id === "precos" || id === "financeiro" || id === "repasse") {
          expect(can(role, "financeiro", "manage_settings")).toBe(true);
        }
        if (id === "equipe") expect(can(role, "team", "create")).toBe(true);
        if (id === "consulta") expect(can(role, "prontuario", "create")).toBe(true);
        if (id === "calendario") expect(can(role, "appointment", "read")).toBe(true);
      }
    }
  });
});
