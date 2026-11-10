import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

/** Junta classes ignorando vazios. */
export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

const buttonBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-sm py-2.5 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60";
const variants = {
  primary: "px-5 bg-accent text-on-accent hover:bg-accent-strong",
  secondary: "px-5 border border-ink text-ink hover:bg-surface",
  quiet: "px-0 text-ink underline underline-offset-4 hover:text-accent",
  danger: "px-5 bg-danger text-on-accent hover:opacity-90",
} as const;

type Variant = keyof typeof variants;

export function Button({ variant = "primary", className, ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type="button" className={cx(buttonBase, variants[variant], className)} {...props} />;
}

export function ButtonLink({ variant = "primary", className, ...props }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={cx(buttonBase, variants[variant], "no-underline", className)} {...props} />;
}

export function TextLink({ className, ...props }: ComponentProps<typeof Link>) {
  return <Link className={cx("underline underline-offset-4 hover:text-accent", className)} {...props} />;
}

/** Manchete da página, em Fraunces. */
export function Headline({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h1 className={cx("font-display text-4xl font-semibold leading-[1.08] tracking-tight md:text-5xl", className)}>{children}</h1>
  );
}

export function SectionTitle({ children, className, as: Tag = "h2" }: { children: ReactNode; className?: string; as?: "h2" | "h3" }) {
  return <Tag className={cx("font-display text-2xl font-semibold", className)}>{children}</Tag>;
}

export function Kicker({ children }: { children: ReactNode }) {
  return <p className="font-mono text-xs text-muted">{children}</p>;
}

type FieldProps = ComponentProps<"input"> & { label: string; hint?: string; error?: string | null };

export function Field({ label, hint, error, id, className, ...props }: FieldProps) {
  const fieldId = id ?? props.name;
  const describedBy = [hint ? `${fieldId}-hint` : null, error ? `${fieldId}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="font-semibold">
        {label}
      </label>
      <input
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cx(
          "min-h-11 rounded-sm border bg-surface px-3 py-2 text-ink outline-none focus-visible:border-evidence",
          error ? "border-danger" : "border-rule",
          className,
        )}
        {...props}
      />
      {hint && !error ? (
        <p id={`${fieldId}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${fieldId}-error`} className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const noticeTone = {
  warn: "border-warn bg-warn-soft",
  danger: "border-danger bg-danger-soft",
  ok: "border-ok bg-surface",
  info: "border-rule bg-surface",
} as const;

export function Notice({ tone = "info", title, children }: { tone?: keyof typeof noticeTone; title?: string; children?: ReactNode }) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cx("border-l-2 px-4 py-3", noticeTone[tone])}>
      {title ? <p className="font-semibold">{title}</p> : null}
      {children ? <div className="text-[15px]">{children}</div> : null}
    </div>
  );
}

/** Filete separador; duplo para abrir uma evidência. */
export function Rule({ double = false }: { double?: boolean }) {
  return <hr className={cx("border-0", double ? "border-t-[3px] border-double border-rule" : "border-t border-rule")} />;
}
