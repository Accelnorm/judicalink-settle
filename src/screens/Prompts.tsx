import { useState } from "react";
import type { PromptSetCatalog, PromptSetRecord } from "../promptRegistry.ts";
import { promptSetAsOf } from "../promptRegistry.ts";
import { isIsoDate } from "../clauseContent.ts";
import { Badge, Button, Card, Eyebrow, Field, Section, controlClass, panel } from "../components.tsx";

export interface PromptsScreenProps {
  readonly catalog: PromptSetCatalog | undefined;
  readonly selectedVersion?: number;
  readonly asOf?: string;
  readonly onNavigate: (path: string) => void;
}

const formatIsoDate = (iso: string | undefined): string => {
  if (iso === undefined || !isIsoDate(iso)) return "Date not recorded";
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year ?? 2026, (month ?? 1) - 1, day ?? 1)).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
};

function shortHash(hex: string): string {
  return hex.length > 20 ? `${hex.slice(0, 12)}…${hex.slice(-8)}` : hex;
}

function TemplateCard({
  step,
  title,
  inputsNote,
  sha256,
  template,
  testId,
}: {
  readonly step: string;
  readonly title: string;
  readonly inputsNote: string;
  readonly sha256: string;
  readonly template: string;
  readonly testId: string;
}) {
  return (
    <article
      data-testid={testId}
      className="flex flex-col gap-3 rounded-card border border-line bg-card p-6 shadow-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-claimant">{step}</span>
          <h3 className="mt-0.5 font-display text-[24px] leading-tight font-normal text-ink">{title}</h3>
          <p className="mt-1 text-[13px] text-ink-2">{inputsNote}</p>
        </div>
        <code
          title={sha256}
          className="rounded-md border border-line bg-paper px-2.5 py-1 font-mono text-[11px] text-muted"
        >
          sha256:{shortHash(sha256)}
        </code>
      </div>
      <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl border border-line bg-paper p-4 font-mono text-[13px] leading-relaxed text-ink">
        {template}
      </pre>
    </article>
  );
}

export function PromptsScreen({ catalog, selectedVersion, asOf, onNavigate }: PromptsScreenProps) {
  const [copiedNote, setCopiedNote] = useState<string | undefined>(undefined);
  const [dateInput, setDateInput] = useState<string>(asOf ?? "");

  const versions = catalog?.versions ?? [];
  const inForceVersion = catalog?.inForceVersion;

  let active: PromptSetRecord | undefined;
  let lookupStatus: { readonly kind: "ok" | "not-found" | "invalid-date"; readonly message: string } | undefined;

  if (selectedVersion !== undefined) {
    active = versions.find((item) => item.version === selectedVersion);
    if (catalog !== undefined && active === undefined) {
      lookupStatus = {
        kind: "not-found",
        message: `Prompt Template version ${selectedVersion} has not been published.`,
      };
    }
  } else if (asOf !== undefined) {
    if (!isIsoDate(asOf)) {
      lookupStatus = {
        kind: "invalid-date",
        message: `"${asOf}" is not a valid date. Enter a date in YYYY-MM-DD format.`,
      };
    } else {
      active = promptSetAsOf(versions, asOf);
      if (catalog !== undefined) {
        if (active !== undefined) {
          lookupStatus = {
            kind: "ok",
            message: `As of ${formatIsoDate(asOf)}, Prompt Templates version ${active.version} (effective ${formatIsoDate(active.effectiveDate)}) was in force.`,
          };
        } else {
          const earliest = versions[0];
          lookupStatus = {
            kind: "not-found",
            message:
              earliest !== undefined
                ? `No Prompt Templates version was in force on ${formatIsoDate(asOf)}. The earliest published version is version ${earliest.version} (effective ${formatIsoDate(earliest.effectiveDate)}).`
                : `No Prompt Templates version was in force on ${formatIsoDate(asOf)}.`,
          };
        }
      }
    }
  } else if (inForceVersion !== undefined) {
    active = versions.find((item) => item.version === inForceVersion) ?? versions[versions.length - 1];
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const canonicalPath = active !== undefined ? `/prompts/v${active.version}` : "/prompts";
  const canonicalUrl = `${origin}${canonicalPath}`;
  const citationText =
    active !== undefined
      ? `Judicalink AI Prompt Templates, Version ${active.version} (effective ${active.effectiveDate}, sha256:${active.sha256}), ${canonicalUrl}`
      : "";

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedNote(`${label} copied.`);
    } catch {
      setCopiedNote("Copying was blocked in this browser — select the link and copy it manually.");
    }
  };

  return (
    <Section label="AI Prompt Templates" className="flex flex-col gap-6" title="AI Prompt Templates" titleLevel={1}>
      <div className="flex max-w-[720px] flex-col gap-2">
        <Eyebrow>Versioned prompt registry</Eyebrow>
        <p className="text-base leading-relaxed text-ink-2">
          Every run executes verbatim templates from this registry, permanently versioned and recorded in each AI Run Receipt.
        </p>
      </div>

      <Card className="flex flex-col gap-5 p-6 sm:p-7">
        <div className="grid gap-5 md:grid-cols-2">
          <Field htmlFor="prompts-version-select" label="Version">
            <select
              id="prompts-version-select"
              data-testid="prompts-version-select"
              className={controlClass}
              value={active !== undefined ? String(active.version) : ""}
              onChange={(event) => {
                const picked = Number(event.target.value);
                if (Number.isSafeInteger(picked) && picked > 0) {
                  setCopiedNote(undefined);
                  setDateInput("");
                  onNavigate(`/prompts/v${picked}`);
                }
              }}
            >
              {active === undefined && <option value="">Choose a version…</option>}
              {[...versions].reverse().map((item) => (
                <option key={item.version} value={item.version}>
                  Version {item.version} — effective {formatIsoDate(item.effectiveDate)}
                  {item.version === inForceVersion ? " (In force)" : ""}
                </option>
              ))}
            </select>
          </Field>

          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const trimmed = dateInput.trim();
              setCopiedNote(undefined);
              if (trimmed === "") {
                onNavigate("/prompts");
              } else {
                onNavigate(`/prompts?asOf=${encodeURIComponent(trimmed)}`);
              }
            }}
          >
            <Field htmlFor="prompts-as-of-date" label="In force on date">
              <input
                id="prompts-as-of-date"
                data-testid="prompts-as-of-date"
                type="date"
                className={controlClass}
                value={dateInput}
                onChange={(event) => {
                  const next = event.target.value;
                  setDateInput(next);
                  setCopiedNote(undefined);
                  if (next === "") {
                    onNavigate("/prompts");
                  } else if (isIsoDate(next)) {
                    onNavigate(`/prompts?asOf=${encodeURIComponent(next)}`);
                  }
                }}
              />
            </Field>
            {asOf !== undefined && (
              <Button
                type="button"
                onClick={() => {
                  setDateInput("");
                  setCopiedNote(undefined);
                  onNavigate("/prompts");
                }}
              >
                Show latest
              </Button>
            )}
          </form>
        </div>

        {lookupStatus !== undefined && (
          <p
            role="status"
            data-testid="prompts-lookup-status"
            className={`rounded-xl px-4 py-3 text-sm ${
              lookupStatus.kind === "ok"
                ? "border border-line bg-[#f8f9fb] text-ink"
                : "border border-respondent-line bg-warn-bg text-warn-ink"
            }`}
          >
            {lookupStatus.message}
          </p>
        )}

        {active !== undefined && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
              <Badge variant={active.version === inForceVersion ? "claimant" : "default"}>
                {active.version === inForceVersion ? `Version ${active.version} · In force` : `Version ${active.version} · Archived`}
              </Badge>
              <span>Effective {formatIsoDate(active.effectiveDate)}</span>
              <span className="text-xs text-muted">
                Set SHA-256 <code data-testid="prompts-set-hash" className="break-all">{active.sha256}</code>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="primary" onClick={() => void copyText(citationText, "Citation and hash")}>
                Copy citation &amp; hash
              </Button>
              <Button type="button" onClick={() => void copyText(canonicalUrl, "Permalink")}>
                Copy link
              </Button>
              <Button type="button" onClick={() => window.print()}>
                Print / Save PDF
              </Button>
            </div>
          </div>
        )}

        {active !== undefined && (
          <p className="text-xs text-muted">
            Citable permalink:{" "}
            <a
              href={canonicalPath}
              data-testid="prompts-permalink"
              className="break-all font-mono text-ink underline underline-offset-4"
              onClick={(event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                onNavigate(canonicalPath);
              }}
            >
              {canonicalUrl}
            </a>{" "}
            · Machine-readable API:{" "}
            <a href={`/api/prompts?version=${active.version}`} className="font-mono underline underline-offset-4">
              /api/prompts?version={active.version}
            </a>
          </p>
        )}

        {copiedNote !== undefined && (
          <p role="status" className="text-sm font-medium text-claimant">
            {copiedNote}
          </p>
        )}
      </Card>

      {catalog === undefined ? (
        <div className={panel}>
          <p className="text-ink-2">Loading AI Prompt Templates…</p>
        </div>
      ) : active !== undefined ? (
        <div className="flex flex-col gap-4" data-testid="prompt-templates-list">
          <p className="text-sm text-ink-2">
            <strong className="text-ink">Version {active.version} notes:</strong> {active.summary}
          </p>
          <TemplateCard
            step="Step 01 · Symmetric Advocates"
            title="Advocate prompt template"
            inputsNote="Run identically for Claimant and Respondent over the shared record. Private limits never enter any prompt."
            sha256={active.advocateSha256}
            template={active.advocateTemplate}
            testId="prompt-template-advocate"
          />
          <TemplateCard
            step="Step 02 · Merits Evaluation"
            title="Neutral merits prompt template"
            inputsNote="Uses only the shared record and both advocates’ merits briefs. Confidential files and private limits are excluded."
            sha256={active.neutralSha256}
            template={active.neutralTemplate}
            testId="prompt-template-neutral"
          />
          <TemplateCard
            step="Step 03 · Deal Terms"
            title="Deal-terms prompt template"
            inputsNote="Uses the fixed merits figure and each side’s deal-terms brief. Merits cannot change; output is leak-checked."
            sha256={active.dealTermsSha256}
            template={active.dealTermsTemplate}
            testId="prompt-template-deal-terms"
          />
        </div>
      ) : null}

      {versions.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="font-display text-[26px] leading-tight font-normal">Published versions</h2>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line" data-testid="prompts-version-list">
              {[...versions].reverse().map((item) => {
                const isCurrent = item.version === inForceVersion;
                const isSelected = item.version === active?.version;
                return (
                  <li key={item.version} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
                    <div className="flex flex-wrap items-center gap-3">
                      <a
                        href={`/prompts/v${item.version}`}
                        className={`font-semibold underline-offset-4 hover:underline ${isSelected ? "text-claimant underline" : "text-ink"}`}
                        onClick={(event) => {
                          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                          event.preventDefault();
                          setDateInput("");
                          setCopiedNote(undefined);
                          onNavigate(`/prompts/v${item.version}`);
                        }}
                      >
                        Version {item.version}
                      </a>
                      <span className="text-ink-2">Effective {formatIsoDate(item.effectiveDate)}</span>
                      {isCurrent && <Badge variant="claimant">In force</Badge>}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
                      <span title={item.sha256}>
                        SHA-256 <code>{shortHash(item.sha256)}</code>
                      </span>
                      <a href={`/api/prompts?version=${item.version}`} className="underline underline-offset-4">
                        JSON
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4 border-t border-line pt-4 text-sm text-ink-2">
        <span>Related governance &amp; transparency:</span>
        <a
          href="/rules"
          className="font-semibold text-claimant underline underline-offset-4 hover:text-ink"
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onNavigate("/rules");
          }}
        >
          Platform Rules →
        </a>
        <a
          href="/walkthrough"
          className="font-semibold text-claimant underline underline-offset-4 hover:text-ink"
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onNavigate("/walkthrough");
          }}
        >
          Interactive walkthrough →
        </a>
      </div>
    </Section>
  );
}
