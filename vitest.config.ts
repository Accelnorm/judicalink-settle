import { mergeConfig } from "vite";
import { project } from "vibestack/testing/vitest";
import { defineConfig } from "vitest/config";

const base = project({ root: import.meta.dirname });

export default defineConfig(async (env) =>
  mergeConfig(await (typeof base === "function" ? base(env) : base), {
    test: { setupFiles: ["./test/setup.ts"] },
  }),
);
