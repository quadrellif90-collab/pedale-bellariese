import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
  resolve: {
    alias: [
      // I moduli server usano l'alias "@/..." di tsconfig: in vitest lo si risolve qui.
      { find: /^@\/(.*)/, replacement: fileURLToPath(new URL("./src/$1", import.meta.url)) },
      // "server-only" esiste per il bundler di Next: nel test runner è un modulo vuoto.
      { find: "server-only", replacement: fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)) },
    ],
  },
});
