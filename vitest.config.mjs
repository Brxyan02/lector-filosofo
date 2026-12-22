import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["contratos/tests/**/*.test.ts", "servidor/tests/**/*.test.ts", "app/tests/**/*.test.ts"],
  },
});
