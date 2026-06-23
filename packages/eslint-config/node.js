import globals from "globals";
import { config as baseConfig } from "./base.js";

/**
 * Shared ESLint config for Node/TypeScript library packages (no React).
 *
 * @type {import("eslint").Linter.Config[]}
 */
export const config = [
  ...baseConfig,
  {
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
];
