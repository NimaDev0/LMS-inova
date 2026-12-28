import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva("ui-button", {
  variants: {
    variant: {
      default: "ui-action bg-primary text-primary-foreground hover:brightness-105",
      gradient: "ui-action bg-brand-gradient text-white hover:brightness-105",
      secondary: "bg-secondary text-secondary-foreground hover:bg-accent hover:text-accent-foreground",
      outline: "border border-border-strong bg-card text-foreground shadow-soft hover:border-primary/50 hover:bg-accent hover:text-primary",
      ghost: "text-foreground hover:bg-accent hover:text-accent-foreground",
      destructive: "bg-destructive text-destructive-foreground shadow-soft hover:brightness-105",
      link: "text-primary underline-offset-4 hover:underline",
    },
    size: {
      default: "min-h-control px-4 py-2 text-sm",
      sm: "min-h-control-sm px-3 py-1.5 text-xs",
      lg: "min-h-control-lg rounded-xl px-6 py-2.5 text-base",
      icon: "size-control shrink-0",
      iconSm: "size-control-sm shrink-0",
    },
  },
  defaultVariants: { variant: "default", size: "default" },
});

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, loading, asChild = false, children, disabled, ...props },
    ref
  ) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        disabled={disabled || loading}
        {...props}
      >
        {asChild ? (
          children
        ) : (
          <>
            {loading ? <Loader2 className="size-4 animate-spin" /> : null}
            {children}
          </>
        )}
      </Comp>
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
