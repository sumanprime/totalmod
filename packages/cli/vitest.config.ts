import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Not test/fixtures or .demo-source: those hold app files, including the demo's own tests.
    include: ["test/*.test.ts"],
  },
});
