import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import security from "eslint-plugin-security";
import tseslint from "typescript-eslint";

const noComments = {
  meta: {
    type: "suggestion",
    schema: [],
    messages: { forbidden: "Comments are not allowed. Rename or extract code so it explains itself." },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (/^\s*(eslint|@ts-)/.test(comment.value)) continue;
          context.report({ loc: comment.loc, messageId: "forbidden" });
        }
      },
    };
  },
};

const commentRules = {
  plugins: { local: { rules: { "no-comments": noComments } } },
  rules: { "local/no-comments": "error" },
};

export default defineConfig(
  { ignores: ["**/node_modules", "**/dist", "coverage", ".opencode", ".agents", ".claude", "**/expo-env.d.ts", "app/android", "app/ios", "app/.expo"] },
  {
    files: ["**/*.{js,mjs,cjs}"],
    extends: [js.configs.recommended],
    ...commentRules,
    rules: { ...commentRules.rules, "no-console": "error", eqeqeq: "error", "no-eval": "error" },
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
      security.configs.recommended,
    ],
    languageOptions: { parserOptions: { projectService: true } },
    plugins: { local: { rules: { "no-comments": noComments } } },
    rules: {
      "local/no-comments": "error",
      "no-console": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/ban-ts-comment": "error",
      eqeqeq: "error",
      "no-eval": "error",
    },
  },
  {
    files: ["servidor/src/*/dominio/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: ["**/aplicacion/**", "**/infraestructura/**", "fastify", "node:*"] },
      ],
    },
  },
  {
    files: ["servidor/src/*/{dominio,aplicacion,infraestructura}/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: ["../../*/dominio/**", "../../*/aplicacion/**", "../../*/infraestructura/**"] },
      ],
    },
  },
);
