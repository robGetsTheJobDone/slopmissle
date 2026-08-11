import { parseRendererTemplatePackage } from "@slopmissle/renderer-template";
export const rendererTemplatePackage = parseRendererTemplatePackage({
  "schemaVersion": 1,
  "id": "expo-native",
  "name": "Expo native semantic primitives",
  "version": "1.0.0",
  "description": "Native semantic template for Expo and React Native primitive catalogs",
  "compatibility": {
    "rendererContract": 1,
    "uiIr": 1,
    "rendererPlan": 1
  },
  "platforms": [
    "native"
  ],
  "requiredHostCapabilities": [
    "accessibility",
    "actions",
    "components",
    "flex-layout",
    "navigation",
    "reactivity",
    "semantic-styling",
    "slots"
  ],
  "dependencies": [
    {
      "name": "expo",
      "versionRange": ">=54 <58",
      "optional": false
    },
    {
      "name": "react-native",
      "versionRange": ">=0.81 <0.87",
      "optional": false
    }
  ],
  "catalog": [
    {
      "component": "container",
      "platforms": [
        "native"
      ]
    },
    {
      "component": "text",
      "platforms": [
        "native"
      ]
    },
    {
      "component": "image",
      "platforms": [
        "native"
      ]
    },
    {
      "component": "control",
      "platforms": [
        "native"
      ]
    },
    {
      "component": "form",
      "platforms": [
        "native"
      ]
    },
    {
      "component": "component",
      "platforms": [
        "native"
      ]
    },
    {
      "component": "slot",
      "platforms": [
        "native"
      ]
    },
    {
      "component": "fragment",
      "platforms": [
        "native"
      ]
    },
    {
      "component": "collection",
      "platforms": [
        "native"
      ]
    }
  ],
  "tokenRequirements": [],
  "styleTemplate": {
    "schemaVersion": 1,
    "id": "semantic-reference",
    "name": "Semantic reference",
    "entries": [
      {
        "selector": {
          "primitive": "container",
          "recipe": "*",
          "variant": "*"
        },
        "component": "container",
        "tokenBindings": {},
        "properties": {}
      },
      {
        "selector": {
          "primitive": "text",
          "recipe": "*",
          "variant": "*"
        },
        "component": "text",
        "tokenBindings": {},
        "properties": {}
      },
      {
        "selector": {
          "primitive": "image",
          "recipe": "*",
          "variant": "*"
        },
        "component": "image",
        "tokenBindings": {},
        "properties": {}
      },
      {
        "selector": {
          "primitive": "control",
          "recipe": "*",
          "variant": "*"
        },
        "component": "control",
        "tokenBindings": {},
        "properties": {}
      },
      {
        "selector": {
          "primitive": "form",
          "recipe": "*",
          "variant": "*"
        },
        "component": "form",
        "tokenBindings": {},
        "properties": {}
      },
      {
        "selector": {
          "primitive": "component",
          "recipe": "*",
          "variant": "*"
        },
        "component": "component",
        "tokenBindings": {},
        "properties": {}
      },
      {
        "selector": {
          "primitive": "slot",
          "recipe": "*",
          "variant": "*"
        },
        "component": "slot",
        "tokenBindings": {},
        "properties": {}
      },
      {
        "selector": {
          "primitive": "fragment",
          "recipe": "*",
          "variant": "*"
        },
        "component": "fragment",
        "tokenBindings": {},
        "properties": {}
      },
      {
        "selector": {
          "primitive": "collection",
          "recipe": "*",
          "variant": "*"
        },
        "component": "collection",
        "tokenBindings": {},
        "properties": {}
      }
    ]
  }
});
export const templateMode = "light";
export const componentCatalog = {};
