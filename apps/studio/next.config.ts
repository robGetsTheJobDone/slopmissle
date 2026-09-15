import type { NextConfig } from "next";

const config: NextConfig = {
  // Only the copy projection is imported at runtime, and it is pure TypeScript
  // with type-only imports, so nothing pulls the compiler into the bundle.
  transpilePackages: ["@slopmissle/explain"],
};

export default config;
