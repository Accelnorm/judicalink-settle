import { Fragment, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "danger";

const buttonClasses: Record<ButtonVariant, string> = {
  primary:
    "inline-flex min-h-12 items-center justify-center rounded-btn border border-transparent bg-ink px-5 py-3 text-[15px] font-semibold text-white hover:bg-night-2 disabled:opacity-40",
  secondary:
    "inline-flex min-h-11 items-center justify-center rounded-btn border border-line-2 bg-white px-4 py-2.5 text-left text-sm font-semibold text-ink hover:bg-paper disabled:opacity-40",
  danger:
    "inline-flex min-h-12 items-center justify-center rounded-btn border border-respondent-line bg-white px-5 py-3 text-[15px] font-semibold text-respondent hover:bg-respondent-bg hover:text-[#9c430a] disabled:opacity-40",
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
  titleLevel = 2,
  id,
  className = "",
  children,
  ...rest
}: {
  readonly label: string;
  readonly title?: ReactNode;
  readonly titleLevel?: 1 | 2;
  readonly id?: string;
  readonly className?: string;
  readonly children?: ReactNode;
} & HTMLAttributes<HTMLElement>) {
  const headingClass = "font-display text-[28px] leading-[1.15] font-normal tracking-[-0.01em] sm:text-[32px]";
  return (
    <section aria-label={label} id={id} className={className} {...rest}>
      {title !== undefined &&
        (titleLevel === 1 ? (
          <h1 className={headingClass}>{title}</h1>
        ) : (
          <h2 className={headingClass}>{title}</h2>
        ))}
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
    <label htmlFor={htmlFor} className={`flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-ink ${className}`.trim()}>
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

/** The one look for text inputs, selects and textareas on light surfaces. */
export const controlClass = "w-full max-w-full min-w-0 rounded-btn border border-line-2 bg-white px-3 py-2.5 text-sm font-normal text-ink";

export type StepState = "done" | "now" | "todo";

/** The prototype's progress tracker: a disc per step, ticked when done, a thick ring for the current one. */
export function Steps({ label, steps }: { readonly label: string; readonly steps: readonly { readonly label: string; readonly state: StepState }[] }) {
  return (
    <div role="list" aria-label={label} className="flex flex-wrap items-center gap-3">
      {steps.map((step, index) => (
        <Fragment key={step.label}>
          {index > 0 && <span aria-hidden="true" className="h-px min-w-4 flex-1 bg-line-2" />}
          <div
            role="listitem"
            aria-current={step.state === "now" ? "step" : undefined}
            className={`flex items-center gap-2.5 text-sm ${step.state === "now" ? "font-semibold text-ink" : step.state === "done" ? "text-ink" : "text-muted"}`}
          >
            {step.state === "done" ? (
              <span aria-hidden="true" className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-ink text-[11px] leading-none text-white">
                {"\u2713"}
              </span>
            ) : step.state === "now" ? (
              <span aria-hidden="true" className="h-[22px] w-[22px] shrink-0 rounded-full border-[6px] border-ink bg-white" />
            ) : (
              <span aria-hidden="true" className="h-[22px] w-[22px] shrink-0 rounded-full border-2 border-line-2 bg-white" />
            )}
            <span>{step.label}</span>
            <span className="sr-only">{step.state === "done" ? " (complete)" : step.state === "now" ? " (current step)" : " (not started)"}</span>
          </div>
        </Fragment>
      ))}
    </div>
  );
}

/** Marks a service this local build only emulates, so it is never mistaken for the real one. */
export function Emulated({ children }: { readonly children: ReactNode }) {
  return (
    <Badge variant="warn" data-emulated="true" className="self-start px-3 py-1.5 text-[13px]">
      Preview mode · simulated {children}
    </Badge>
  );
}

/** A screen's section drawn as one white card, for the screens without a prototype of their own. */
export const panel = "flex flex-col gap-4 rounded-card border border-line bg-card p-6 shadow-card sm:p-8";

export function ForAgentsPlaceholder({ description, testId = "for-agents-placeholder" }: { readonly description: string; readonly testId?: string }) {
  return (
    <Card as="article" data-testid={testId} aria-label="For agents" className="flex flex-col gap-1.5 border-dashed p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-base font-semibold text-ink">For agents</h2>
          <Badge variant="default">Coming soon</Badge>
        </div>
        <p className="text-sm leading-relaxed text-ink-2">{description}</p>
      </div>
    </Card>
  );
}
