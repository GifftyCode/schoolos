import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.ts";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      globals: false,
      setupFiles: ["./src/test/setup.ts"],
      css: false,
      testTimeout: 30_000, // axe over the whole gallery is slow in jsdom
      include: ["src/**/*.test.{ts,tsx}"],
    },
  })
);
