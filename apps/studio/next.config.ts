import type { NextConfig } from "next";
import { resolve } from "node:path";

const config: NextConfig = {
  // Without this, Next blocks /_next/hmr from 127.0.0.1, hydration never
  // completes, and every button on the page silently does nothing.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  transpilePackages: ["@slopmissle/explain", "@slopmissle/dsl", "@slopmissle/relational", "@slopmissle/sqlite", "@slopmissle/ui", "@slopmissle/runtime", "@slopmissle/renderer", "@slopmissle/renderer-template", "@slopmissle/react-dom", "@slopmissle/template-shadcn"],
  // The workspace packages use NodeNext `.js` specifiers that resolve to `.ts`
  // sources. Webpack can be told that directly.
  webpack: (webpackConfig, { isServer, webpack }) => {
    webpackConfig.resolve.extensionAlias = {
      ".js": [".ts", ".tsx", ".js"],
      ".mjs": [".mts", ".mjs"],
    };
    if (!isServer) {
      webpackConfig.plugins.push(new webpack.NormalModuleReplacementPlugin(
        /^node:crypto$/,
        resolve(process.cwd(), "..", "..", "packages", "react-dom", "src", "node-crypto-browser.ts"),
      ));
    }
    return webpackConfig;
  },
};

export default config;
