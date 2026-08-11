import {
  extendRendererStyleTemplate,
  semanticRendererStyleTemplate,
} from "@slopmissle/renderer";
import { createRendererTemplatePackage } from "@slopmissle/renderer-template";

const styleTemplate = extendRendererStyleTemplate(
  semanticRendererStyleTemplate,
  {
    id: "ant-design.styles",
    name: "Ant Design semantic styles",
    entries: [{
      selector: {
        primitive: "control",
        recipe: "control",
        variant: "primary",
      },
      component: "Button",
      resolvedVariant: "primary",
      tokenBindings: {
        "control.background": "control.background",
        "control.foreground": "control.foreground",
        "control.radius": "control.radius",
        "control.spacing": "control.spacing",
      },
      properties: { htmlType: "button" },
    }],
  },
);

export const antDesignRendererTemplatePackage = createRendererTemplatePackage({
  schemaVersion: 1,
  id: "ant-design",
  name: "Ant Design",
  version: "1.0.0",
  description: "Example DOM catalog package mapping semantic recipes to Ant Design component keys",
  compatibility: { rendererContract: 1, uiIr: 1, rendererPlan: 1 },
  platforms: ["dom"],
  requiredHostCapabilities: ["accessibility", "actions", "semantic-styling"],
  dependencies: [{ name: "antd", optional: false }],
  catalog: [
    ...["container", "text", "image", "control", "form", "component", "slot", "fragment", "collection"].map(
      (component) => ({ component, platforms: ["dom"] }),
    ),
    {
      component: "Button",
      description: "Primary Ant Design action control",
      platforms: ["dom"],
    },
  ],
  tokenRequirements: [
    { role: "control.background", category: "color" },
    { role: "control.foreground", category: "color" },
    { role: "control.radius", category: "radius" },
    { role: "control.spacing", category: "spacing" },
  ],
  styleTemplate,
});
