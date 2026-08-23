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

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonProps) {
  const Component = asChild ? Slot : "button";
  return (
    <Component
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export function Input({
  className,
  type,
  ...props
}: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      className={cn("slopmissle-input", className)}
      {...props}
    />
  );
}

export function Label({ className, ...props }: React.ComponentProps<"label">) {
  return <label className={cn("slopmissle-label", className)} {...props} />;
}

export function Card({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("slopmissle-card", className)} {...props} />;
}

export function FormCard({
  className,
  ...props
}: React.ComponentProps<"form">) {
  return (
    <form
      className={cn("slopmissle-card slopmissle-form-card", className)}
      {...props}
    />
  );
}

export function CardTitle({
  className,
  ...props
}: React.ComponentProps<"h2">) {
  return <h2 className={cn("slopmissle-card-title", className)} {...props} />;
}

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
