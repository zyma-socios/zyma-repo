"use client";

import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields, organizationClient } from "better-auth/client/plugins";
import { ac, roles } from "./permissions";
import type { Auth } from "./auth";

/**
 * Cliente Better Auth (browser). O `ac`/`roles` DEVE bater exatamente com o
 * servidor (lib/auth.ts), senão as checagens de permissão divergem.
 * inferAdditionalFields tipa os campos extras do user (crm,
 * acceptedTermsVersion) no signUp — import de `Auth` é type-only (zero
 * runtime do servidor no bundle).
 */
export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_APP_URL,
  plugins: [organizationClient({ ac, roles }), inferAdditionalFields<Auth>()],
});

export const {
  signIn,
  signUp,
  signOut,
  useSession,
  organization,
  useActiveOrganization,
} = authClient;
