import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import vibelang from "vibelang-vite";
import { vibestackVite } from "vibestack/vite";
import { defineConfig } from "vite";

// What the Worker of deploy/worker.ts imports through src/dispute.vibe. Listed so that Vite bundles them before the
// first request; found only then, they are bundled while that request runs, and it fails.
const workerDeps = [
  "effect",
  "effect/Effect",
  "effect/Layer",
  "effect/Ref",
  "effect/References",
  "effect/Schema",
  "effect/SubscriptionRef",
  "effect/persistence/KeyValueStore",
  "vibelang-runtime/internal",
];

const frameHeaders = { "x-frame-options": "DENY", "content-security-policy": "frame-ancestors 'none'" };

export default defineConfig({
  server: { headers: frameHeaders },
  preview: { headers: frameHeaders },
  plugins: [vibelang(), react(), tailwindcss(), ...vibestackVite()],
  ssr: { optimizeDeps: { include: workerDeps } },
  // The page is index.html at the root; web/ holds static prototypes that are not part of the build. The app screens in src/screens/ are restyled one by one by tickets 36-41.
  build: { outDir: "dist", emptyOutDir: true },
});
