import type { ApplicationTargetContributor } from "@slopmissle/app-generator";
import { uiCapabilitySchema } from "@slopmissle/ui";

/**
 * Declares Expo renderer compatibility only.
 *
 * Executable application composition belongs to the generated bootstrap.
 * This package contributes renderer metadata and package requirements only.
 */
export function expoApplicationTarget(): ApplicationTargetContributor {
  return {
    id: "expo-native",
    role: "renderer",
    provides: ["renderer:native", "renderer:react"],
    requires: ["template:expo-native", "client:application"],
    uiCapabilities: [...uiCapabilitySchema.options],
    applicationHostCapabilities: ["identity"],
    emit: (context) => ({
      dependencies: {
        "@slopmissle/expo": "workspace:*",
        "@slopmissle/renderer": "workspace:*",
        "@slopmissle/runtime": "workspace:*",
        "@slopmissle/ui": "workspace:*",
        "@react-native-community/datetimepicker": "9.1.0",
        ...(context.ui.capabilities.includes("asset-upload")
          ? { "expo-image-picker": "~57.0.5" }
          : {}),
        expo: "^57.0.10",
        react: "^19.2.3",
        "react-native": "^0.86.2",
        "react-native-web": "^0.21.2",
      },
      scripts: {
        mobile: "expo start",
        "mobile:web": "expo start --web",
        "build:mobile:web": "expo export --platform web",
      },
      structuredFiles: [
        {
          kind: "json",
          path: "app.json",
          value: {
            expo: {
              name: context.applicationName,
              slug: context.applicationName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "slopmissle",
              version: "1.0.0",
              orientation: "portrait",
              userInterfaceStyle: "automatic",
              web: { bundler: "metro" },
            },
          },
        },
        { kind: "import", path: "index.js", module: "./src/application.generated.js" },
        { kind: "commonjs-proxy", path: "metro.config.cjs", module: "@slopmissle/expo/metro-config" },
      ],
      bootstrap: {
        applicationHost: {
          module: "@slopmissle/expo/application-host",
          exportName: "startExpoApplication",
          style: { kind: "module", module: "./shell-styles.generated.js" },
          apiUrlEnvironment: "EXPO_PUBLIC_API_URL",
        },
      },
    }),
  };
}
