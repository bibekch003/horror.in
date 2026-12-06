"use client";

import * as React from "react";
import { cn } from "@/lib/util/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary:
    "bg-ember text-white hover:bg-ember-bright active:bg-ember-deep disabled:bg-ember/40 shadow-[0_1px_0_0_rgba(255,255,255,0.08)_inset]",
  secondary: "bg-panel-raised text-content border border-line hover:border-line-strong hover:bg-[#1B1E23]",
  ghost: "text-content-muted hover:text-content hover:bg-panel-raised",
  danger: "bg-signal-danger/15 text-[#F0A9A3] border border-signal-danger/40 hover:bg-signal-danger/25",
  outline: "border border-line-strong text-content hover:bg-panel-raised",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5 rounded-lg",
  md: "h-9.5 px-4 text-sm gap-2 rounded-lg",
  lg: "h-11 px-5 text-[15px] gap-2 rounded-xl",
  icon: "h-9 w-9 rounded-lg",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "secondary", size = "md", loading = false, children, disabled, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-colors duration-150 ease-smooth",
        "disabled:cursor-not-allowed disabled:opacity-60",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {loading ? (
        <span
          aria-hidden
          className="mr-1.5 h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-current border-t-transparent"
        />
      ) : null}
      {children}
    </button>
  );
});
