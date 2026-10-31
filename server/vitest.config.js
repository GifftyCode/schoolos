import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./tests/globalSetup.js"],
    setupFiles: ["./tests/setup.js"],
    // Tests share one in-memory replica set and wipe it between tests.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000, // first run downloads a mongod binary
    coverage: { provider: "v8", include: ["controllers/**", "utils/**", "middleware/**", "services/**"] },
  },
});
