import * as React from "react";
import { cn } from "@/lib/util/cn";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("surface", className)} {...props} />;
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex items-start justify-between gap-4 border-b border-line px-5 py-4", className)} {...props} />;
}

export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-5 py-4", className)} {...props} />;
}

type BadgeTone = "neutral" | "ember" | "forest" | "success" | "warning" | "danger";

const badgeTones: Record<BadgeTone, string> = {
  neutral: "border-line-strong bg-panel-raised text-content-muted",
  ember: "border-ember/40 bg-ember/10 text-[#EBA79F]",
  forest: "border-forest-bright/50 bg-forest/30 text-forest-pale",
  success: "border-signal-success/40 bg-signal-success/10 text-[#8FD0AE]",
  warning: "border-signal-warning/40 bg-signal-warning/10 text-[#E3CE7C]",
  danger: "border-signal-danger/40 bg-signal-danger/10 text-[#F0A9A3]",
};

export function Badge({
  tone = "neutral",
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-2xs font-medium uppercase tracking-[0.08em]",
        badgeTones[tone],
        className,
      )}
      {...props}
    />
  );
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className,
}: {
  label: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block text-[13px] font-medium text-content">
        {label}
      </label>
      {children}
      {hint && !error ? <p className="text-xs text-content-faint">{hint}</p> : null}
      {error ? (
        <p role="alert" className="text-xs text-[#F0A9A3]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const controlBase =
  "w-full rounded-lg border border-line bg-panel-sunken px-3 py-2 text-sm text-content placeholder:text-content-faint transition-colors focus:border-line-strong focus:outline-none focus:ring-1 focus:ring-ember/60 disabled:opacity-60";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={cn(controlBase, "h-9.5", className)} {...props} />;
  },
);

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return <textarea ref={ref} className={cn(controlBase, "min-h-24 resize-y leading-6", className)} {...props} />;
  },
);

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...props }, ref) {
    return (
      <select ref={ref} className={cn(controlBase, "h-9.5 appearance-none pr-8", className)} {...props}>
        {children}
      </select>
    );
  },
);

export function Progress({
  value,
  className,
  label,
}: {
  value: number;
  className?: string;
  label?: string;
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-panel-sunken", className)}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? "Progress"}
    >
      <div
        className="h-full rounded-full bg-ember transition-[width] duration-500 ease-smooth"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line px-6 py-12 text-center", className)}>
      {icon ? <div className="text-content-faint">{icon}</div> : null}
      <div className="space-y-1">
        <p className="text-sm font-medium text-content">{title}</p>
        <p className="mx-auto max-w-sm text-[13px] leading-5 text-content-muted">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton h-4 w-full", className)} />;
}

export function SectionTitle({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-[15px] font-semibold text-content">{title}</h2>
        {description ? <p className="mt-0.5 text-[13px] text-content-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="surface px-4 py-3">
      <p className="label">{label}</p>
      <p className="mt-1.5 font-display text-xl font-semibold tabular-nums text-content">{value}</p>
      {hint ? <p className="mt-0.5 text-2xs text-content-faint">{hint}</p> : null}
    </div>
  );
}
