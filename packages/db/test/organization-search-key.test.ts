import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/index";
import { buildSearchKey, searchTermVariants } from "../src/search-key";

/**
 * A coluna `organization.searchKey` contra o banco de verdade (sprint 7, 7.1).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * O QUE SÓ ESTE ARQUIVO PODE PROVAR
 *
 * `search-key.test.ts` prova a REGRA (o que "Clínica" vira). Aqui se prova o
 * que nenhum teste puro alcança: que a regra é APLICADA em toda escrita, pela
 * extensão do Prisma Client, e que a coluna gravada realmente faz "clinica" e
 * "clínica" devolverem o mesmo conjunto — que é o B48.
 *
 * A distinção importa porque o modo de falhar aqui é silencioso: se a extensão
 * deixar de disparar num caminho de escrita, nada quebra, nada loga, e a
 * clínica simplesmente para de aparecer na busca do painel.
 *
 * RUN_DB_TESTS=1 pnpm --filter @repo/db test
 */

const SFX = randomUUID().slice(0, 8);
const criadas: string[] = [];

/** Id no formato que o Better Auth gera (string opaca, não cuid do Prisma). */
function novoId(): string {
  const id = randomUUID().replace(/-/g, "");
  criadas.push(id);
  return id;
}

async function lerChave(id: string): Promise<string | null> {
  const org = await prisma.organization.findUnique({
    where: { id },
    select: { searchKey: true },
  });
  return org?.searchKey ?? null;
}

describe.skipIf(!process.env.RUN_DB_TESTS)("organization.searchKey", () => {
  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { id: { in: criadas } } });
    await prisma.$disconnect();
  });

  describe("a extensão do Prisma Client preenche em toda escrita", () => {
    it("create preenche a chave com as três partes", async () => {
      const id = novoId();
      await prisma.organization.create({
        data: {
          id,
          name: "Clínica Áurea ZT",
          slug: `zt-aurea-${SFX}`,
          cnpj: "11.222.333/0001-91",
        },
      });
      expect(await lerChave(id)).toBe(
        `clinica aurea zt zt-aurea-${SFX} 11222333000191`,
      );
    });

    it("create no formato do prismaAdapter do Better Auth também preenche", async () => {
      /*
       * O plugin `organization` do Better Auth escreve pelo `prismaAdapter(prisma)`
       * — o MESMO cliente exportado daqui (ver `apps/web/lib/auth.ts`, e o teste
       * `apps/web/test/auth-prisma-compartilhado.test.ts`, que trava essa
       * ligação). O que o adapter emite é um create UNCHECKED: id e createdAt
       * explícitos, nenhuma relação, campos adicionais (`cnpj`) no mesmo nível.
       * É essa forma que se reproduz aqui.
       */
      const id = novoId();
      await prisma.organization.create({
        data: {
          id,
          name: "Clínica Betânia ZT",
          slug: `zt-betania-${SFX}`,
          createdAt: new Date(),
          cnpj: "11.222.333/0001-92",
          logo: null,
          metadata: null,
        },
      });
      expect(await lerChave(id)).toBe(
        `clinica betania zt zt-betania-${SFX} 11222333000192`,
      );
    });

    it("EDITAR o nome refaz a chave, preservando slug e CNPJ", async () => {
      // Chave que só nasce na criação mente a partir da primeira edição — e
      // renomear clínica é operação normal, não exceção.
      const id = novoId();
      await prisma.organization.create({
        data: {
          id,
          name: "Nome Velho ZT",
          slug: `zt-renome-${SFX}`,
          cnpj: "11.222.333/0001-93",
        },
      });
      await prisma.organization.update({
        where: { id },
        data: { name: "Clínica Nome Novo ZT" },
      });
      expect(await lerChave(id)).toBe(
        `clinica nome novo zt zt-renome-${SFX} 11222333000193`,
      );
    });

    it("aceita a forma `{ set: ... }` do Prisma, não só o valor cru", async () => {
      // Better Auth escreve `{ name: "x" }`; código escrito à mão às vezes usa
      // `{ name: { set: "x" } }`. Ler só uma das formas faria a chave parar de
      // se refazer dependendo de QUEM escreveu.
      const id = novoId();
      await prisma.organization.create({
        data: { id, name: "Antes ZT", slug: `zt-set-${SFX}`, cnpj: null },
      });
      await prisma.organization.update({
        where: { id },
        data: { name: { set: "Depois ZT" } },
      });
      expect(await lerChave(id)).toBe(`depois zt zt-set-${SFX}`);
    });

    it("update que não toca name/slug/cnpj NÃO mexe na chave", async () => {
      // É o caminho do `onboarding.ts`, que grava `metadata` e `ownerUserId`.
      const id = novoId();
      await prisma.organization.create({
        data: { id, name: "Clínica Intacta ZT", slug: `zt-intacta-${SFX}`, cnpj: null },
      });
      const antes = await lerChave(id);
      await prisma.organization.update({
        where: { id },
        data: { metadata: JSON.stringify({ perfil: "CONSULTORIO" }) },
      });
      expect(await lerChave(id)).toBe(antes);
    });

    it("apagar o CNPJ (null) refaz a chave sem ele", async () => {
      const id = novoId();
      await prisma.organization.create({
        data: {
          id,
          name: "Clínica Sem CNPJ ZT",
          slug: `zt-sem-cnpj-${SFX}`,
          cnpj: "11.222.333/0001-94",
        },
      });
      await prisma.organization.update({ where: { id }, data: { cnpj: null } });
      const chave = await lerChave(id);
      expect(chave).toBe(`clinica sem cnpj zt zt-sem-cnpj-${SFX}`);
      expect(chave).not.toContain("null");
    });

    it("upsert preenche nos dois ramos", async () => {
      const id = novoId();
      // Ramo create.
      await prisma.organization.upsert({
        where: { id },
        create: { id, name: "Clínica Upsert ZT", slug: `zt-upsert-${SFX}`, cnpj: null },
        update: { name: "não usado" },
      });
      expect(await lerChave(id)).toBe(`clinica upsert zt zt-upsert-${SFX}`);

      // Ramo update, agora que a linha existe.
      await prisma.organization.upsert({
        where: { id },
        create: { id, name: "não usado", slug: `zt-upsert-2-${SFX}` },
        update: { name: "Clínica Upsert Atualizada ZT" },
      });
      expect(await lerChave(id)).toBe(
        `clinica upsert atualizada zt zt-upsert-${SFX}`,
      );
    });

    it("createMany preenche cada linha", async () => {
      const a = novoId();
      const b = novoId();
      await prisma.organization.createMany({
        data: [
          { id: a, name: "Clínica Lote Um ZT", slug: `zt-lote-1-${SFX}`, cnpj: null },
          { id: b, name: "Clínica Lote Dois ZT", slug: `zt-lote-2-${SFX}`, cnpj: null },
        ],
      });
      expect(await lerChave(a)).toBe(`clinica lote um zt zt-lote-1-${SFX}`);
      expect(await lerChave(b)).toBe(`clinica lote dois zt zt-lote-2-${SFX}`);
    });
  });

  describe("o backfill da migration concorda com o normalizador", () => {
    /**
     * O RECORTE DO BACKFILL — e por que ele não pode ser "todas as linhas".
     *
     * Estes dois testes afirmam sobre a base INTEIRA, e isso os tornava
     * INTERMITENTES: os arquivos de teste rodam em paralelo, e vários irmãos
     * (`rls.isolation`, `seats.plan-change`, `sharelink.rls`…) criam
     * organização por SQL CRU — que escapa da extensão do Prisma Client e nasce
     * com `searchKey` nula, de propósito, porque aqueles testes não são sobre
     * busca. Se uma dessas linhas existir na janela em que ESTA asserção roda,
     * ela reprova; some antes, passa. Medido: mesma árvore, duas rodadas
     * seguidas, 128/130 e depois 130/130.
     *
     * A âncora certa não é o relógio (um `beforeAll` daqui já começa com irmãos
     * em voo) — é o `finished_at` da PRÓPRIA migration, no `_prisma_migrations`.
     * O que o backfill prometeu foi cuidar das linhas que existiam quando ele
     * rodou; linha criada depois é responsabilidade da extensão, e é o que os
     * testes do bloco de cima provam.
     */
    let backfilledEm: Date | null = null;

    beforeAll(async () => {
      const linhas = await prisma.$queryRaw<{ finished_at: Date | null }[]>`
        SELECT finished_at FROM _prisma_migrations
        WHERE migration_name = '20260807000000_organization_search_key'
      `;
      backfilledEm = linhas[0]?.finished_at ?? null;
    });

    it("nenhuma linha ANTERIOR ao backfill ficou com searchKey nula", async () => {
      if (!backfilledEm) return; // banco descartável antes desta migration
      const nulas = await prisma.organization.count({
        where: { searchKey: null, createdAt: { lte: backfilledEm } },
      });
      expect(nulas).toBe(0);
    });

    it("o UPDATE em SQL produz o MESMO que o TypeScript, linha a linha", async () => {
      /*
       * A migration tem a única cópia da regra fora do TypeScript (`translate()`
       * no lugar do NFD, porque `unaccent` está fora pela D58). Duas cópias
       * divergem em silêncio — este teste é o que impede.
       */
      if (!backfilledEm) return;
      const linhas = await prisma.organization.findMany({
        where: { createdAt: { lte: backfilledEm } },
        select: { id: true, name: true, slug: true, cnpj: true, searchKey: true },
      });
      expect(linhas.length).toBeGreaterThan(0);
      const divergentes = linhas
        .filter((l) => l.searchKey !== buildSearchKey(l))
        .map((l) => ({ id: l.id, gravado: l.searchKey, esperado: buildSearchKey(l) }));
      expect(divergentes).toEqual([]);
    });
  });

  describe("a busca contra a coluna — o B48, medido no banco", () => {
    let comAcento: string;
    let semAcento: string;

    beforeAll(async () => {
      comAcento = novoId();
      semAcento = novoId();
      await prisma.organization.create({
        data: {
          id: comAcento,
          name: `Clínica Órion ZT ${SFX}`,
          slug: `zt-orion-${SFX}`,
          cnpj: "11.222.333/0001-95",
        },
      });
      await prisma.organization.create({
        data: {
          id: semAcento,
          name: `Clinica Orion ZT ${SFX}`,
          slug: `zt-orion-sem-${SFX}`,
          cnpj: null,
        },
      });
    });

    /** Reproduz a comparação que `readOrganizations` monta contra a coluna. */
    async function buscar(termo: string): Promise<string[]> {
      const variantes = searchTermVariants(termo);
      if (variantes.length === 0) return [];
      const orgs = await prisma.organization.findMany({
        where: {
          AND: [
            { id: { in: criadas } },
            { OR: variantes.map((v) => ({ searchKey: { contains: v } })) },
          ],
        },
        select: { id: true },
        orderBy: [{ id: "asc" }],
      });
      return orgs.map((o) => o.id);
    }

    it("'clinica orion' e 'clínica órion' devolvem o MESMO conjunto", async () => {
      const sem = await buscar(`clinica orion zt ${SFX}`);
      const com = await buscar(`clínica órion zt ${SFX}`);
      expect(sem).toEqual([comAcento, semAcento].sort());
      expect(com).toEqual(sem);
    });

    it("CNPJ com e sem pontuação devolvem o MESMO conjunto", async () => {
      const pontuado = await buscar("11.222.333/0001-95");
      const cru = await buscar("11222333000195");
      expect(pontuado).toEqual([comAcento]);
      expect(cru).toEqual(pontuado);
    });
  });
});
