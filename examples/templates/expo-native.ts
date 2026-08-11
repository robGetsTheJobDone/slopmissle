import { semanticRendererStyleTemplate } from "@slopmissle/renderer";
import { createRendererTemplatePackage } from "@slopmissle/renderer-template";

export const expoNativeRendererTemplatePackage = createRendererTemplatePackage({
  schemaVersion: 1,
  id: "expo-native",
  name: "Expo native semantic primitives",
  version: "1.0.0",
  description: "Native semantic template for Expo and React Native primitive catalogs",
  compatibility: { rendererContract: 1, uiIr: 1, rendererPlan: 1 },
  platforms: ["native"],
  requiredHostCapabilities: [
    "accessibility",
    "actions",
    "components",
    "flex-layout",
    "navigation",
    "reactivity",
    "semantic-styling",
    "slots",
  ],
  dependencies: [
    { name: "expo", versionRange: ">=54 <58", optional: false },
    { name: "react-native", versionRange: ">=0.81 <0.87", optional: false },
  ],
  catalog: [
    ...["container", "text", "image", "control", "form", "component", "slot", "fragment", "collection"].map(
      (component) => ({ component, platforms: ["native"] }),
    ),
  ],
  tokenRequirements: [],
  styleTemplate: semanticRendererStyleTemplate,
});
