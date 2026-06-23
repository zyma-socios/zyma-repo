import { config } from "@repo/eslint-config/node";

/** @type {import("eslint").Linter.Config[]} */
export default [
  ...config,
  {
    ignores: ["src/generated/**", "prisma/migrations/**"],
  },
];
