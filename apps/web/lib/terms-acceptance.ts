import "server-only";
import { cache } from "react";
import { prisma } from "@repo/db";
import { TERMS_VERSION } from "@/lib/legal-terms";

/**
 * O usuário já aceitou a VERSÃO CORRENTE dos termos? Cache por request (o
 * layout do app consulta a cada render). Query leve por índice
 * [userId, version]; se um dia pesar, promover para coluna no user.
 */
export const hasAcceptedCurrentTerms = cache(
  async (userId: string): Promise<boolean> => {
    const row = await prisma.termsAcceptance.findFirst({
      where: { userId, version: TERMS_VERSION },
      select: { id: true },
    });
    return !!row;
  },
);
