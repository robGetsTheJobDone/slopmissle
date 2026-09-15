import type { NextConfig } from "next";

const config: NextConfig = {
  // Without this, Next blocks /_next/hmr from 127.0.0.1, hydration never
  // completes, and every button on the page silently does nothing.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  transpilePackages: ["@slopmissle/explain", "@slopmissle/dsl", "@slopmissle/relational", "@slopmissle/sqlite"],
  // The workspace packages use NodeNext `.js` specifiers that resolve to `.ts`
  // sources. Webpack can be told that directly.
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      ".js": [".ts", ".tsx", ".js"],
      ".mjs": [".mts", ".mjs"],
    };
    return webpackConfig;
  },
};

export default config;
