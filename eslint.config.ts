import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import { defineConfig } from "eslint/config";

export default defineConfig([
  {
    ignores: [
      "dist/**", "build/**", "release/**", "out/**",
      ".pytest_cache/**", "cache/**",
      "node_modules/**", "python/**", "venv/**", ".venv/**",
      "docs/**", "showcase/**", "assets/**",
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ["src/main/**/*.ts", "src/preload.ts", "scripts/**/*.mjs", "*.config.{js,mjs,ts}"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["src/renderer/**/*.ts"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["src/shared/**/*.ts"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  {
    files: ["src/test/**/*.ts"],
    languageOptions: { globals: globals.node },
  },
]);
