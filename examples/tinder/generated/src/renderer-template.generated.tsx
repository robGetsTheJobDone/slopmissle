import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { parseRendererTemplatePackage } from "@slopmissle/renderer-template";
import {
  rendererTemplatePackageDocument,
  templateMode,
} from "./renderer-template.config.generated.js";

function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

const buttonVariants = cva("slopmissle-button", {
  variants: {
    variant: {
      default: "slopmissle-button-default",
      outline: "slopmissle-button-outline",
      ghost: "slopmissle-button-ghost",
    },
    size: {
      default: "slopmissle-button-default-size",
      sm: "slopmissle-button-sm",
      lg: "slopmissle-button-lg",
      icon: "slopmissle-button-icon",
    },
  },
  defaultVariants: { variant: "default", size: "default" },
});

export interface ButtonProps
  extends React.ComponentProps<"button">,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Component = asChild ? Slot : "button";
    return (
      <Component
        className={cn(buttonVariants({ variant, size }), className)}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.ComponentProps<"input">
>(({ className, type, ...props }, ref) => (
  <input type={type} className={cn("slopmissle-input", className)} ref={ref} {...props} />
));
Input.displayName = "Input";

export const Label = React.forwardRef<
  HTMLLabelElement,
  React.ComponentProps<"label">
>(({ className, ...props }, ref) => (
  <label className={cn("slopmissle-label", className)} ref={ref} {...props} />
));
Label.displayName = "Label";

export const Card = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<"div">
>(({ className, ...props }, ref) => (
  <div className={cn("slopmissle-card", className)} ref={ref} {...props} />
));
Card.displayName = "Card";

export const FormCard = React.forwardRef<
  HTMLFormElement,
  React.ComponentProps<"form">
>(({ className, ...props }, ref) => (
  <form className={cn("slopmissle-card slopmissle-form-card", className)} ref={ref} {...props} />
));
FormCard.displayName = "FormCard";

export const CardTitle = React.forwardRef<
  HTMLHeadingElement,
  React.ComponentProps<"h2">
>(({ className, ...props }, ref) => (
  <h2 className={cn("slopmissle-card-title", className)} ref={ref} {...props} />
));
CardTitle.displayName = "CardTitle";

export const componentCatalog = {
  Button,
  Input,
  Label,
  Card,
  FormCard,
  CardTitle,
};

export const rendererTemplatePackage = parseRendererTemplatePackage(
  rendererTemplatePackageDocument,
);
export { templateMode };
