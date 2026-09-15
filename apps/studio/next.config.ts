import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@slopmissle/explain", "@slopmissle/dsl"],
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
