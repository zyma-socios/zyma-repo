import { PrismaClient } from "@prisma/client";
import {
  buildSearchKey,
  buildTicketSearchKey,
  type OrganizationSearchParts,
} from "./search-key";

/**
 * Cliente Prisma singleton (base, NÃO escopado por tenant).
 *
 * Use-o diretamente apenas para:
 *  - a camada de auth (Better Auth) — tabelas sem RLS;
 *  - operações administrativas/sistema.
 *
 * Para QUALQUER dado de domínio, use `forTenant(tenantId)` / `withTenant()`
 * (ver tenant.ts) — só assim o `app.current_tenant` do RLS é setado. Uma query
 * de domínio feita por este cliente base, sem contexto de tenant, é fail-closed
 * (RLS retorna zero linhas).
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const clienteBase =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

/* ── Extensão: searchKey de organization (D58, sprint 7) ──────────────────── */

/** Os três campos de onde a `searchKey` é derivada. */
const CAMPOS_DA_CHAVE = ["name", "slug", "cnpj"] as const;

type DadosDeEscrita = Record<string, unknown>;

/**
 * O valor que uma escrita do Prisma está de fato gravando num campo.
 *
 * O Prisma aceita duas formas para o mesmo campo — `{ name: "x" }` e
 * `{ name: { set: "x" } }` — e o Better Auth usa a primeira enquanto código
 * escrito à mão às vezes usa a segunda. Ler só uma delas faria a chave parar de
 * se refazer dependendo de QUEM escreveu, que é o tipo de defeito que só
 * aparece meses depois.
 *
 * `undefined` = o campo não está sendo escrito (distinto de `null`, que é
 * "apagar o valor" e precisa refazer a chave sem ele).
 */
function valorEscrito(valor: unknown): string | null | undefined {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  if (typeof valor === "string") return valor;
  if (typeof valor === "object" && "set" in valor) {
    const set = (valor as { set?: unknown }).set;
    if (typeof set === "string") return set;
    if (set === null) return null;
  }
  return undefined;
}

/** A escrita mexe em algum campo de onde a chave é derivada? */
function tocaAChave(data: DadosDeEscrita): boolean {
  return CAMPOS_DA_CHAVE.some((campo) => valorEscrito(data[campo]) !== undefined);
}

/** Partes de uma escrita COMPLETA (create), onde não há nada a mesclar. */
function partesDe(data: DadosDeEscrita): OrganizationSearchParts {
  return {
    name: valorEscrito(data.name) ?? null,
    slug: valorEscrito(data.slug) ?? null,
    cnpj: valorEscrito(data.cnpj) ?? null,
  };
}

/**
 * Chave para uma escrita PARCIAL (update), ou `null` quando não há o que refazer.
 *
 * Um `update` que só mexe em `metadata` não pode zerar a chave, e um update que
 * troca SÓ o nome precisa do slug e do CNPJ que já estão gravados — daí a
 * leitura. Ela custa um round-trip, e só acontece quando a escrita mexe em
 * name/slug/cnpj: o caminho comum (`onboarding.ts`, que grava `metadata` e
 * `ownerUserId`) não paga nada.
 *
 * ⚠️ A leitura usa o cliente NÃO estendido e, dentro de uma transação
 * interativa, roda fora dela — enxerga o estado anterior ao `BEGIN`. Só afeta os
 * campos que a própria escrita NÃO está mudando (os que ela muda vêm de `data`
 * e vencem na mesclagem), então o pior caso é uma transação que altere o nome em
 * dois `update` separados: o segundo lê o nome pré-transação e o sobrescreve com
 * o valor certo mesmo assim. Nenhum caminho de escrita de hoje faz isso.
 */
async function chaveDeUpdate(where: unknown, data: DadosDeEscrita): Promise<string | null> {
  if (!tocaAChave(data)) return null;

  const atual = await clienteBase.organization.findUnique({
    where: where as { id: string },
    select: { name: true, slug: true, cnpj: true },
  });

  const partes: OrganizationSearchParts = { ...(atual ?? {}) };
  for (const campo of CAMPOS_DA_CHAVE) {
    const valor = valorEscrito(data[campo]);
    if (valor !== undefined) partes[campo] = valor;
  }
  return buildSearchKey(partes);
}

/**
 * A chave que uma escrita de `SupportTicket` deve gravar — ou `undefined` quando
 * ela não mexe no assunto e não há o que refazer.
 *
 * `null` no assunto (que o schema não permite, mas o tipo de `valorEscrito`
 * admite) vira chave vazia, e não a string "null" no meio da coluna.
 */
function chaveDeAssuntoEscrito(data: DadosDeEscrita): string | undefined {
  const assunto = valorEscrito(data.subject);
  if (assunto === undefined) return undefined;
  return buildTicketSearchKey(assunto);
}

/**
 * Preenche `organization.searchKey` em TODO caminho de escrita (D58).
 *
 * Por que extensão de cliente e não hook do Better Auth: o plugin `organization`
 * escreve pelo `prismaAdapter(prisma)` — o MESMO cliente que
 * `apps/web/lib/actions/onboarding.ts` e os seeds usam. Uma extensão aqui cobre
 * os três de uma vez, inclusive o caminho que alguém escrever no futuro sem
 * saber que a coluna existe. É a garantia que um trigger daria, em TypeScript e
 * versionada no repo.
 *
 * ⚠️ NÃO cobre `organization.updateMany`: a chave de `organization` é derivada
 * de TRÊS campos, então refazê-la num update em lote exigiria ler cada linha
 * afetada para mesclar os campos que a escrita não tocou — e o Prisma não
 * devolve quais linhas são. Hoje nenhum caminho usa `organization.updateMany`
 * (conferido no sprint 7); quem for usar precisa recalcular a chave por conta
 * própria — ou trocar por N `update`, que a extensão cobre.
 *
 * O `supportTicket` abaixo NÃO herda esse buraco, e a diferença é estrutural,
 * não esforço extra: a chave dele vem de UM campo só (`subject`), então um
 * `updateMany` que escreve o assunto escreve o MESMO assunto em todas as linhas
 * do recorte — a chave é calculável sem ler linha nenhuma. Ver o bloco de lá.
 */
const clienteComSearchKey = clienteBase.$extends({
  name: "organization-search-key",
  query: {
    organization: {
      async create({ args, query }) {
        args.data = { ...args.data, searchKey: buildSearchKey(partesDe(args.data)) };
        return query(args);
      },
      async createMany({ args, query }) {
        const linhas = Array.isArray(args.data) ? args.data : [args.data];
        args.data = linhas.map((linha) => ({
          ...linha,
          searchKey: buildSearchKey(partesDe(linha)),
        }));
        return query(args);
      },
      async update({ args, query }) {
        const chave = await chaveDeUpdate(args.where, args.data);
        if (chave !== null) args.data = { ...args.data, searchKey: chave };
        return query(args);
      },
      async upsert({ args, query }) {
        args.create = {
          ...args.create,
          searchKey: buildSearchKey(partesDe(args.create)),
        };
        const chave = await chaveDeUpdate(args.where, args.update);
        if (chave !== null) args.update = { ...args.update, searchKey: chave };
        return query(args);
      },
    },

    /*
     * ── searchKey de SupportTicket (SPEC-ADMIN-OPERACAO sprint 3) ──────────
     *
     * MESMO método do `organization` acima, aplicado ao ASSUNTO do chamado. O
     * sprint 7 resolveu o acento do B48 para o nome da clínica e SÓ para ele; a
     * fila do admin busca por assunto, e comparar `subject` cru traria o defeito
     * de volta ("manutenção" não acha "manutencao").
     *
     * Extensão, e não trigger nem coluna gerada, pela razão da D58: a regra fica
     * em TypeScript, versionada e testável sem banco (`search-key.ts`).
     *
     * ⚠️ O `update` do caminho quente NÃO paga nada: responder um chamado grava
     * `status` e `lastMessageAt`, nunca `subject`, então `chaveDoAssunto` devolve
     * `undefined` e a escrita passa intacta. Não há leitura extra como no
     * `organization` — aqui não existe o que mesclar.
     */
    supportTicket: {
      async create({ args, query }) {
        args.data = { ...args.data, searchKey: chaveDeAssuntoEscrito(args.data) ?? "" };
        return query(args);
      },
      async createMany({ args, query }) {
        const linhas = Array.isArray(args.data) ? args.data : [args.data];
        args.data = linhas.map((linha) => ({
          ...linha,
          searchKey: chaveDeAssuntoEscrito(linha) ?? "",
        }));
        return query(args);
      },
      async update({ args, query }) {
        const chave = chaveDeAssuntoEscrito(args.data);
        if (chave !== undefined) args.data = { ...args.data, searchKey: chave };
        return query(args);
      },
      /*
       * O BURACO DO `updateMany`, FECHADO — e só dá para fechar porque a chave
       * vem de um campo só.
       *
       * `updateMany` escreve o MESMO valor em todo o recorte: se ele grava
       * `subject`, todas as linhas afetadas passam a ter aquele assunto, e a
       * chave sai dele sem precisar saber quais linhas são. No `organization` a
       * chave depende de três campos, e os que a escrita não toca teriam que vir
       * de cada linha — por isso lá o buraco continua.
       *
       * Nenhum caminho de hoje usa `supportTicket.updateMany`. Está coberto assim
       * mesmo: o primeiro que aparecer não vai deixar chamados invisíveis na
       * busca do painel sem nada denunciar.
       */
      async updateMany({ args, query }) {
        const chave = chaveDeAssuntoEscrito(args.data as DadosDeEscrita);
        if (chave !== undefined) {
          args.data = { ...(args.data as DadosDeEscrita), searchKey: chave };
        }
        return query(args);
      },
      async upsert({ args, query }) {
        args.create = {
          ...args.create,
          searchKey: chaveDeAssuntoEscrito(args.create) ?? "",
        };
        const chave = chaveDeAssuntoEscrito(args.update);
        if (chave !== undefined) args.update = { ...args.update, searchKey: chave };
        return query(args);
      },
    },
  },
});

/**
 * O tipo continua sendo `PrismaClient`, e o cast é deliberado.
 *
 * `$extends` devolve um tipo estrutural próprio, e este módulo é importado pelo
 * monorepo inteiro — `tenant.ts` (que faz `prisma.$extends` de novo e tipa o
 * callback de transação como `Prisma.TransactionClient`), o `prismaAdapter` do
 * Better Auth, os repositórios, os seeds e os testes. Deixar o tipo derivado
 * vazar daqui trocaria uma coluna preenchida por uma refatoração de tipagem em
 * cinco pacotes, que é a alternativa que a SPEC registrou como RECUO.
 *
 * O que o cast esconde, dito por extenso: um cliente estendido não tem `$use`
 * nem `$on` (a API de middleware/eventos, que o `PrismaClient` declara).
 * Nenhum arquivo deste repo os usa — se alguém passar a usar, o TypeScript vai
 * aceitar e o runtime vai reclamar. A superfície que o resto do código consome
 * (delegates de modelo, `$transaction`, `$queryRaw`, `$executeRaw`, `$extends`)
 * é idêntica.
 */
export const prisma: PrismaClient = clienteComSearchKey as unknown as PrismaClient;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = clienteBase;
}
