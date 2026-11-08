import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Nenhum erro engolido (BUG-10 do projeto antigo).
      "no-empty": ["error", { allowEmptyCatch: false }],
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "public/duckdb/**",
    "vendor/**",
    "playwright-report/**",
    "test-results/**",
    "coverage/**",
    "scripts/spikes/**",
    "src/app/dev/**",
  ]),
]);

export default eslintConfig;
