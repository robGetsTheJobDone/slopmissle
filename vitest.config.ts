import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, ".stryker-tmp/**"],
    coverage: {
      provider: "v8",
      all: true,
      include: [
        "packages/*/src/**/*.{ts,tsx}",
        "apps/*/src/**/*.{ts,tsx}",
      ],
      exclude: [
        // Langium owns these generated files. The grammar and generator-facing
        // behavior are covered through the hand-written DSL boundary instead.
        "packages/dsl/src/generated/**",
        // Independently reviewed platform shells: each file is only a side-effect
        // call or upstream re-export over an injected runtime that is covered at
        // 100%, while the production VS Code and grammar-graph builds smoke the
        // actual host wiring.
        "apps/grammar-graph/src/compiler-worker-entry.ts",
        "apps/grammar-graph/src/monaco-platform.ts",
        "apps/vscode/src/extension.ts",
        "apps/vscode/src/server.ts",
      ],
      reporter: ["text", "json", "json-summary", "lcov", "html"],
      reportsDirectory: "coverage",
      clean: true,
    },
  },
});
