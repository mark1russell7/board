import { defineConfig } from "tsdown";

// The build for npm: an ES module for each entry and its declarations in dist. The dependencies stay external.
export default defineConfig({
  entry: { index: "src/index.ts", catalog: "src/catalog.ts", facts: "src/facts.ts", shapes: "src/shapes.ts", systems: "src/systems.ts" },
  format: "esm",
  platform: "neutral",
  dts: true,
  outDir: "dist",
  clean: true,
});
