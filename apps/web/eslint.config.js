import { nextJsConfig } from "@repo/eslint-config/next-js";

/** @type {import("eslint").Linter.Config[]} */
export default [
  ...nextJsConfig,
  {
    /*
     * `scripts/` é NODE, não navegador. O preset do Next assume o cliente, e sem
     * isto um `process.env` num script de bancada vira `no-undef` — erro que
     * descreve o ambiente errado.
     *
     * ⚠️ Declarado à mão em vez de `...globals.node`: o pacote `globals` NÃO é
     * dependência do `apps/web`, e acrescentá-lo seria uma dependência nova para
     * nomear uma variável. O que estes scripts usam é `process`.
     */
    files: ["scripts/**/*.{mjs,mts}"],
    languageOptions: { globals: { process: "readonly" } },
  },
  {
    /*
     * Fuso horário no SERVIDOR (B9). A Vercel roda em UTC — datas formatadas ou
     * janeladas no fuso do processo saem 3h deslocadas (carimbo de PDF no dia
     * errado, "consultas de hoje" em janela UTC, "Bom dia" às 21h). Em app/** e
     * lib/** (código de servidor) use os helpers de @/lib/date-format, que fixam
     * o fuso da clínica. components/** fica de fora: no cliente o fuso do
     * navegador é aceitável.
     *
     * `toLocaleString` NÃO é proibido de propósito: é usado para MOEDA
     * (number.toLocaleString), não só datas.
     */
    files: ["app/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.property.name='toLocaleDateString']",
          message: "Fuso (B9): use formatClinicDate/… de @/lib/date-format em vez de toLocaleDateString.",
        },
        {
          selector: "CallExpression[callee.property.name='toLocaleTimeString']",
          message: "Fuso (B9): use formatClinicTime/… de @/lib/date-format em vez de toLocaleTimeString.",
        },
      ],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "date-fns",
              importNames: [
                "format",
                "startOfDay",
                "endOfDay",
                "startOfWeek",
                "endOfWeek",
                "startOfMonth",
                "endOfMonth",
                "startOfYear",
                "endOfYear",
              ],
              message:
                "Fuso (B9): use @/lib/date-format / @repo/core (zonedDayRangeAt, zonedWeekRange, zonedMonthRange, formatClinic*). O format/startOf*/endOf* do date-fns usam o fuso do processo (UTC na Vercel).",
            },
          ],
        },
      ],
    },
  },
];
