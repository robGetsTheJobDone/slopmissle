// Generated template data. Do not edit.
export const rendererTemplatePackageDocument = {
  "schemaVersion": 1,
  "id": "shadcn",
  "name": "shadcn",
  "version": "1.0.0",
  "description": "DOM template package mapping semantic recipes to shadcn component keys and assets",
  "compatibility": {
    "rendererContract": 1,
    "uiIr": 1,
    "rendererPlan": 1
  },
  "platforms": [
    "dom"
  ],
  "requiredHostCapabilities": [
    "accessibility",
    "actions",
    "semantic-styling"
  ],
  "dependencies": [
    {
      "name": "@radix-ui/react-slot",
      "optional": false
    },
    {
      "name": "class-variance-authority",
      "optional": false
    },
    {
      "name": "clsx",
      "optional": false
    },
    {
      "name": "tailwind-merge",
      "optional": false
    }
  ],
  "catalog": [
    {
      "component": "container",
      "platforms": [
        "dom"
      ]
    },
    {
      "component": "text",
      "platforms": [
        "dom"
      ]
    },
    {
      "component": "image",
      "platforms": [
        "dom"
      ]
    },
    {
      "component": "control",
      "platforms": [
        "dom"
      ]
    },
    {
      "component": "form",
      "platforms": [
        "dom"
      ]
    },
    {
      "component": "component",
      "platforms": [
        "dom"
      ]
    },
    {
      "component": "slot",
      "platforms": [
        "dom"
      ]
    },
    {
      "component": "fragment",
      "platforms": [
        "dom"
      ]
    },
    {
      "component": "collection",
      "platforms": [
        "dom"
      ]
    },
    {
      "component": "Button",
      "description": "shadcn Button source component",
      "platforms": [
        "dom"
      ]
    },
    {
      "component": "Input",
      "description": "shadcn Input source component",
      "platforms": [
        "dom"
      ]
    },
    {
      "component": "Label",
      "description": "shadcn Label source component",
      "platforms": [
        "dom"
      ]
    },
    {
      "component": "Card",
      "description": "shadcn Card source component",
      "platforms": [
        "dom"
      ]
    },
    {
      "component": "CardTitle",
      "description": "shadcn CardTitle source component",
      "platforms": [
        "dom"
      ]
    },
    {
      "component": "FormCard",
      "description": "shadcn FormCard source component",
      "platforms": [
        "dom"
      ]
    }
  ],
  "tokenRequirements": [
    {
      "role": "control.background",
      "category": "color"
    },
    {
      "role": "control.foreground",
      "category": "color"
    },
    {
      "role": "control.radius",
      "category": "radius"
    },
    {
      "role": "control.spacing",
      "category": "spacing"
    }
  ],
  "styleTemplate": {
    "schemaVersion": 1,
    "id": "shadcn.styles",
    "name": "shadcn semantic styles",
    "entries": [
      {
        "selector": {
          "primitive": "control",
          "recipe": "control",
          "variant": "primary"
        },
        "component": "Button",
        "resolvedVariant": "default",
        "tokenBindings": {
          "control.background": "control.background",
          "control.foreground": "control.foreground",
          "control.radius": "control.radius",
          "control.spacing": "control.spacing"
        },
        "properties": {
          "variant": "default",
          "size": "default"
        }
      },
      {
        "selector": {
          "primitive": "control",
          "recipe": "control",
          "variant": "secondary"
        },
        "component": "Button",
        "resolvedVariant": "outline",
        "tokenBindings": {},
        "properties": {
          "variant": "outline",
          "size": "sm"
        }
      },
      {
        "selector": {
          "primitive": "container",
          "recipe": "layout",
          "variant": "card"
        },
        "component": "Card",
        "tokenBindings": {},
        "properties": {}
      },
      {
        "selector": {
          "primitive": "form",
          "recipe": "control",
          "variant": "card"
        },
        "component": "FormCard",
        "tokenBindings": {},
        "properties": {}
      },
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
};
export const templateMode = "light";
