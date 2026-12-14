import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "danger";

const buttonClasses: Record<ButtonVariant, string> = {
  primary:
    "inline-flex min-h-12 items-center justify-center rounded-btn border border-transparent bg-ink px-5 py-3 text-[15px] font-semibold text-white hover:bg-night-2 disabled:opacity-40",
  secondary: "rounded border px-3 py-1 disabled:opacity-40",
  danger:
    "inline-flex min-h-12 items-center justify-center rounded-btn border border-respondent-line bg-white px-5 py-3 text-[15px] font-semibold text-respondent hover:bg-respondent-bg disabled:opacity-40",
};

export function Button({
  variant = "secondary",
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { readonly variant?: ButtonVariant }) {
  return (
    <button type={type} className={`${buttonClasses[variant]} ${className}`.trim()} {...rest}>
      {children}
    </button>
  );
}

export function Card({
  as = "div",
  className = "",
  children,
  ...rest
}: {
  readonly as?: "div" | "article" | "li";
  readonly className?: string;
  readonly children?: ReactNode;
} & HTMLAttributes<HTMLElement>) {
  const cls = `rounded-card border border-line bg-card shadow-card ${className}`.trim();
  if (as === "article")
    return (
      <article className={cls} {...rest}>
        {children}
      </article>
    );
  if (as === "li")
    return (
      <li className={cls} {...rest}>
        {children}
      </li>
    );
  return (
    <div className={cls} {...rest}>
      {children}
    </div>
  );
}

export function Section({
  label,
  title,
  id,
  className = "",
  children,
  ...rest
}: {
  readonly label: string;
  readonly title?: ReactNode;
  readonly id?: string;
  readonly className?: string;
  readonly children?: ReactNode;
} & HTMLAttributes<HTMLElement>) {
  return (
    <section aria-label={label} id={id} className={className} {...rest}>
      {title !== undefined && <h2 className="text-lg font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

export function Field({
  htmlFor,
  label,
  className = "",
  children,
}: {
  readonly htmlFor?: string;
  readonly label: ReactNode;
  readonly className?: string;
  readonly children?: ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className={`flex flex-col gap-1.5 text-[13px] font-semibold text-ink ${className}`.trim()}>
      {label}
      {children}
    </label>
  );
}

export type BadgeVariant = "default" | "ok" | "warn" | "claimant" | "respondent" | "night";

const badgeClasses: Record<BadgeVariant, string> = {
  default: "border border-line bg-card text-ink-2",
  ok: "border border-transparent bg-ok-bg font-semibold text-ok",
  warn: "border border-transparent bg-warn-bg px-2.5 py-1 text-xs font-semibold text-warn",
  claimant: "border border-transparent bg-claimant-bg font-semibold text-claimant",
  respondent: "border border-respondent-line bg-card font-semibold text-respondent",
  night: "border border-ink bg-ink text-white",
};

export function Badge({
  variant = "default",
  className = "",
  children,
  ...rest
}: HTMLAttributes<HTMLSpanElement> & { readonly variant?: BadgeVariant }) {
  const base = variant === "warn" ? "inline-flex items-center gap-2 rounded-full" : "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[13px]";
  return (
    <span className={`${base} ${badgeClasses[variant]} ${className}`.trim()} {...rest}>
      {children}
    </span>
  );
}

export function PartyDot({ party }: { readonly party: "claimant" | "respondent" | "neutral" }) {
  const bg = party === "claimant" ? "bg-claimant-hi" : party === "respondent" ? "bg-respondent" : "bg-ok";
  return <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${bg}`} />;
}

export function Eyebrow({
  className = "",
  children,
  ...rest
}: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={`text-eyebrow font-semibold uppercase tracking-[0.08em] text-muted ${className}`.trim()} {...rest}>
      {children}
    </span>
  );
}
