import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupportCategory } from "@repo/contracts";
import { withTenant } from "../src/index";
import { buildTicketSearchKey, searchTermVariants } from "../src/search-key";

/**
 * A coluna `SupportTicket.searchKey` contra o banco de verdade (sprint 3 do
 * painel admin, feature 3.2). Irmã de `organization-search-key.test.ts`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE SÓ ESTE ARQUIVO PODE PROVAR
 *
 * `search-key.test.ts` prova a REGRA (o que "Manutenção" vira). Aqui se prova o
 * que nenhum teste puro alcança: que a regra é APLICADA em toda escrita, pela
 * extensão do Prisma Client, e que a coluna gravada realmente faz "manutenção" e
 * "manutencao" devolverem o mesmo conjunto — que é o critério do sprint.
 *
 * O modo de falhar aqui é silencioso: se a extensão deixar de disparar num
 * caminho de escrita, nada quebra, nada loga, e o chamado simplesmente para de
 * aparecer na busca do painel — e o operador conclui que ele não existe.
 *
 * ⚠️ TUDO PASSA POR `withTenant`, e não pelo cliente base como no teste irmão de
 * `organization`. A diferença é o RLS: `organization` não tem policy, mas
 * `SupportTicket` tem RLS **FORCE** — e FORCE vale inclusive para o dono da
 * tabela. Escrever pelo cliente base devolve `42501 new row violates row-level
 * security policy`, e LER devolve zero linhas em silêncio, que é pior. A
 * extensão sobrevive à transação: `withTenant` faz `prisma.$transaction`, e o
 * cliente de transação carrega as extensões do cliente que o abriu.
 *
 * ⚠️ Este arquivo também cobre o `updateMany`, que a extensão de `organization`
 * NÃO cobre. A diferença é estrutural: a chave do ticket vem de UM campo, então
 * um update em lote que escreve o assunto escreve o mesmo assunto em todas as
 * linhas — a chave é calculável sem ler linha nenhuma.
 *
 * RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */

const SFX = randomUUID().slice(0, 8);
const TENANT = randomUUID();
const AUTOR = `zt-user-${SFX}`;

async function abrirChamado(
  subject: string,
  // Tipado, e não `= "PROBLEMA"` cru: o default inferido como `string` não
  // satisfaz o enum `SupportCategory` do Prisma e reprovava o `check-types` do
  // pacote — que o turbo nunca chegou a rodar aqui porque o `db:generate` do
  // Windows morre antes (EPERM no rename do engine).
  category: SupportCategory = "PROBLEMA",
): Promise<string> {
  return withTenant(TENANT, async (tx) => {
    const t = await tx.supportTicket.create({
      data: { tenantId: TENANT, openedByUserId: AUTOR, category, subject },
      select: { id: true },
    });
    return t.id;
  });
}

async function lerChave(id: string): Promise<string | null> {
  return withTenant(TENANT, async (tx) => {
    const t = await tx.supportTicket.findUnique({
      where: { id },
      select: { searchKey: true },
    });
    return t?.searchKey ?? null;
  });
}

describe.skipIf(!process.env.RUN_DB_TESTS)("SupportTicket.searchKey", () => {
  afterAll(async () => {
    // Tudo mora num tenant descartável, criado só para este arquivo. Nenhuma
    // linha real é tocada — e `SupportMessage` cairia por cascade se houvesse.
    await withTenant(TENANT, (tx) =>
      tx.supportTicket.deleteMany({ where: { tenantId: TENANT } }),
    );
  });

  describe("a extensão do Prisma Client preenche em toda escrita", () => {
    it("create deriva a chave do assunto", async () => {
      const id = await abrirChamado("Erro na MANUTENÇÃO do agendamento");
      expect(await lerChave(id)).toBe("erro na manutencao do agendamento");
    });

    it("editar o assunto refaz a chave", async () => {
      const id = await abrirChamado("Assunto Velho");
      await withTenant(TENANT, (tx) =>
        tx.supportTicket.update({
          where: { id },
          data: { subject: "Assunto Novo com Acentuação" },
        }),
      );
      expect(await lerChave(id)).toBe("assunto novo com acentuacao");
    });

    it("aceita a forma `{ set: ... }` do Prisma, não só o valor cru", async () => {
      const id = await abrirChamado("Antes");
      await withTenant(TENANT, (tx) =>
        tx.supportTicket.update({ where: { id }, data: { subject: { set: "Depois" } } }),
      );
      expect(await lerChave(id)).toBe("depois");
    });

    it("RESPONDER não mexe na chave", async () => {
      /*
       * O caminho quente: `recordAdminSupportReply` grava `status` e
       * `lastMessageAt`, nunca `subject`. A chave tem que passar intacta — e sem
       * o round-trip que a extensão de `organization` paga para mesclar campos.
       */
      const id = await abrirChamado("Chamado Intacto");
      const antes = await lerChave(id);
      await withTenant(TENANT, (tx) =>
        tx.supportTicket.update({
          where: { id },
          data: { status: "RESPONDIDO", lastMessageAt: new Date() },
        }),
      );
      expect(await lerChave(id)).toBe(antes);
    });

    it("updateMany TAMBÉM preenche — o buraco que o `organization` herdou está fechado aqui", async () => {
      const a = await abrirChamado("Lote Um");
      const b = await abrirChamado("Lote Dois");
      await withTenant(TENANT, (tx) =>
        tx.supportTicket.updateMany({
          where: { id: { in: [a, b] } },
          data: { subject: "Assunto Padronizado É Único" },
        }),
      );
      expect(await lerChave(a)).toBe("assunto padronizado e unico");
      expect(await lerChave(b)).toBe("assunto padronizado e unico");
    });

    it("createMany preenche cada linha", async () => {
      await withTenant(TENANT, (tx) =>
        tx.supportTicket.createMany({
          data: [
            {
              tenantId: TENANT,
              openedByUserId: AUTOR,
              category: "DUVIDA",
              subject: "Créditos de IA",
            },
            {
              tenantId: TENANT,
              openedByUserId: AUTOR,
              category: "DUVIDA",
              subject: "Fatura Não Chegou",
            },
          ],
        }),
      );
      const linhas = await withTenant(TENANT, (tx) =>
        tx.supportTicket.findMany({
          where: { tenantId: TENANT, category: "DUVIDA" },
          select: { subject: true, searchKey: true },
        }),
      );
      expect(linhas.length).toBe(2);
      for (const l of linhas) {
        expect(l.searchKey).toBe(buildTicketSearchKey(l.subject));
      }
    });
  });

  describe("o backfill da migration concorda com o normalizador", () => {
    it("o UPDATE em SQL produz o MESMO que o TypeScript", async () => {
      /*
       * A migration tem a SEGUNDA cópia da regra fora do TypeScript
       * (`translate()` no lugar do NFD, porque `unaccent` está fora pela D58).
       * Duas cópias divergem em silêncio — este teste é o que impede.
       *
       * A linha é inserida por SQL CRU, de propósito: assim ela nasce SEM passar
       * pela extensão, exatamente como as linhas que já existiam quando a
       * migration rodou. Depois se aplica a MESMA expressão do backfill e se
       * compara com o que o TypeScript produz.
       */
      const id = randomUUID();
      const assunto = "MANUTENÇÃO da Agenda — Ção, Ãa,  espaço  duplo";
      await withTenant(TENANT, (tx) => tx.$executeRaw`
        INSERT INTO "SupportTicket" ("id","tenantId","openedByUserId","category","subject","updatedAt")
        VALUES (${id}, ${TENANT}, ${AUTOR}, 'PROBLEMA'::"SupportCategory", ${assunto}, now())
      `);

      // Sem a extensão, a coluna nasce nula — a prova de que o SQL cru escapou
      // dela, e de que o ramo "chave nula" da busca tem razão de existir.
      expect(await lerChave(id)).toBeNull();

      await withTenant(TENANT, (tx) => tx.$executeRaw`
        UPDATE "SupportTicket"
        SET "searchKey" = coalesce(
          btrim(
            regexp_replace(
              translate(
                lower("subject"),
                'áàâãäéèêëíìîïóòôõöúùûüçñ',
                'aaaaaeeeeiiiiooooouuuucn'
              ),
              '\\s+', ' ', 'g'
            )
          ),
          ''
        )
        WHERE "id" = ${id}
      `);

      expect(await lerChave(id)).toBe(buildTicketSearchKey(assunto));
    });
  });

  describe("a busca contra a coluna — o B48 que NÃO se repetiu no assunto", () => {
    let comAcento: string;
    let semAcento: string;

    beforeAll(async () => {
      comAcento = await abrirChamado(`Manutenção do relógio ZT ${SFX}`);
      semAcento = await abrirChamado(`Manutencao do relogio ZT ${SFX}`);
    });

    /** Reproduz a comparação que `readSupportTickets` monta contra a coluna. */
    async function buscar(termo: string): Promise<string[]> {
      const variantes = searchTermVariants(termo);
      if (variantes.length === 0) return [];
      const rows = await withTenant(TENANT, (tx) =>
        tx.supportTicket.findMany({
          where: {
            AND: [
              { id: { in: [comAcento, semAcento] } },
              { OR: variantes.map((v) => ({ searchKey: { contains: v } })) },
            ],
          },
          select: { id: true },
          orderBy: [{ id: "asc" }],
        }),
      );
      return rows.map((r) => r.id);
    }

    it("'manutenção' e 'manutencao' devolvem o MESMO conjunto", async () => {
      const sem = await buscar(`manutencao do relogio zt ${SFX}`);
      const com = await buscar(`manutenção do relógio zt ${SFX}`);
      expect(sem).toEqual([comAcento, semAcento].sort());
      expect(com).toEqual(sem);
    });

    it("busca vazia de resultado não devolve a base — o curinga é escapado antes", async () => {
      expect(await buscar("assunto que ninguém escreveu")).toEqual([]);
    });
  });
});
