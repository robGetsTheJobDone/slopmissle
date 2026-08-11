const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const config = getDefaultConfig(process.cwd());
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === "node:crypto") {
    return context.resolveRequest(
      context,
      path.join(__dirname, "src/node-crypto-native.ts"),
      platform,
    );
  }
  if (moduleName.startsWith(".") && moduleName.endsWith(".js")) {
    try {
      return context.resolveRequest(context, moduleName.slice(0, -3), platform);
    } catch {}
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
