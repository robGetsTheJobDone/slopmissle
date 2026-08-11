import type { ApplicationTargetContributor } from "@slopmissle/app-generator";
import { uiCapabilitySchema } from "@slopmissle/ui";

/** Declares React DOM renderer compatibility and bootstrap requirements. */
export function reactDomApplicationTarget(): ApplicationTargetContributor {
  return {
    id: "react-dom",
    role: "renderer",
    provides: ["renderer:dom", "renderer:react"],
    requires: ["template:react-dom", "client:application"],
    uiCapabilities: [...uiCapabilitySchema.options],
    applicationHostCapabilities: ["identity"],
    emit: () => ({
      dependencies: {
        "@slopmissle/react-dom": "workspace:*",
        "@slopmissle/renderer": "workspace:*",
        "@slopmissle/runtime": "workspace:*",
        "@slopmissle/ui": "workspace:*",
        react: "^19.2.8",
        "react-dom": "^19.2.8",
      },
      devDependencies: { vite: "^7.3.6" },
      scripts: { build: "vite build" },
      structuredFiles: [
        {
          kind: "document",
          path: "index.html",
          rootId: "root",
          module: "/src/application.generated.ts",
        },
        {
          kind: "module-reexport",
          path: "vite.config.ts",
          module: "@slopmissle/react-dom/vite-config",
          exportName: "default",
        },
      ],
      bootstrap: {
        applicationHost: {
          module: "@slopmissle/react-dom/application-host",
          exportName: "startReactDomApplication",
          style: { kind: "side-effect", modules: ["./styles.css"] },
        },
      },
    }),
  };
}
