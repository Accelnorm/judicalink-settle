import { useState } from "react";
import type { PlatformRulesCatalog, PublishedRulesText } from "../api.ts";
import { DRAFT_MARKER, isIsoDate, rulesVersionAsOf } from "../clauseContent.ts";
import { Badge, Button, Card, Eyebrow, Field, Section, controlClass, panel } from "../components.tsx";

export interface RulesScreenProps {
  readonly catalog: PlatformRulesCatalog | undefined;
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

export function RulesScreen({ catalog, selectedVersion, asOf, onNavigate }: RulesScreenProps) {
  const [copiedNote, setCopiedNote] = useState<string | undefined>(undefined);
  const [dateInput, setDateInput] = useState<string>(asOf ?? "");

  const versions = catalog?.versions ?? [];
  const inForceVersion = catalog?.inForceVersion;

  let active: PublishedRulesText | undefined;
  let lookupStatus: { readonly kind: "ok" | "not-found" | "invalid-date"; readonly message: string } | undefined;

  if (selectedVersion !== undefined) {
    active = versions.find((item) => item.version === selectedVersion);
    if (catalog !== undefined && active === undefined) {
      lookupStatus = {
        kind: "not-found",
        message: `Platform Rules version ${selectedVersion} has not been published.`,
      };
    }
  } else if (asOf !== undefined) {
    if (!isIsoDate(asOf)) {
      lookupStatus = {
        kind: "invalid-date",
        message: `"${asOf}" is not a valid date. Enter a date in YYYY-MM-DD format.`,
      };
    } else {
      active = rulesVersionAsOf(versions, asOf);
      if (catalog !== undefined) {
        if (active !== undefined) {
          lookupStatus = {
            kind: "ok",
            message: `As of ${formatIsoDate(asOf)}, Platform Rules version ${active.version} (effective ${formatIsoDate(active.effectiveDate)}) was in force.`,
          };
        } else {
          const earliest = versions[0];
          lookupStatus = {
            kind: "not-found",
            message:
              earliest !== undefined
                ? `No Platform Rules version was in force on ${formatIsoDate(asOf)}. The earliest published version is version ${earliest.version} (effective ${formatIsoDate(earliest.effectiveDate)}).`
                : `No Platform Rules version was in force on ${formatIsoDate(asOf)}.`,
          };
        }
      }
    }
  } else if (inForceVersion !== undefined) {
    active = versions.find((item) => item.version === inForceVersion) ?? versions[versions.length - 1];
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const canonicalPath = active !== undefined ? `/rules/v${active.version}` : "/rules";
  const canonicalUrl = `${origin}${canonicalPath}`;
  const citationText =
    active !== undefined
      ? `The Judicalink Platform Rules, Version ${active.version}${active.effectiveDate !== undefined ? ` (effective ${active.effectiveDate})` : ""}, ${canonicalUrl}`
      : "";

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedNote(`${label} copied.`);
    } catch {
      setCopiedNote("Copying was blocked in this browser — select the link and copy it manually.");
    }
  };

  const blocks = active?.text !== undefined ? active.text.split(/\n\n+/).map((block) => block.trim()).filter(Boolean) : [];
  const [docHeading, ...docParagraphs] = blocks;

  return (
    <Section label="The Judicalink Platform Rules" className="flex flex-col gap-6" title="The Judicalink Platform Rules" titleLevel={1}>
      <div className="flex max-w-[780px] flex-col gap-3">
        <Eyebrow>Governing rules &amp; version archive</Eyebrow>
        <p className="text-base leading-relaxed text-ink-2">
          Disputes lock the version in force on filing day. Published versions never change.
        </p>
      </div>

      <Card className="flex flex-col gap-5 p-6 sm:p-7">
        <div className="grid gap-5 md:grid-cols-2">
          <Field htmlFor="rules-version-select" label="Version">
            <select
              id="rules-version-select"
              data-testid="rules-version-select"
              className={controlClass}
              value={active !== undefined ? String(active.version) : ""}
              onChange={(event) => {
                const picked = Number(event.target.value);
                if (Number.isSafeInteger(picked) && picked > 0) {
                  setCopiedNote(undefined);
                  setDateInput("");
                  onNavigate(`/rules/v${picked}`);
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
                onNavigate("/rules");
              } else {
                onNavigate(`/rules?asOf=${encodeURIComponent(trimmed)}`);
              }
            }}
          >
            <Field htmlFor="rules-as-of-date" label="In force on date">
              <input
                id="rules-as-of-date"
                data-testid="rules-as-of-date"
                type="date"
                className={controlClass}
                value={dateInput}
                onChange={(event) => {
                  const next = event.target.value;
                  setDateInput(next);
                  setCopiedNote(undefined);
                  if (next === "") {
                    onNavigate("/rules");
                  } else if (isIsoDate(next)) {
                    onNavigate(`/rules?asOf=${encodeURIComponent(next)}`);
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
                  onNavigate("/rules");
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
            data-testid="rules-lookup-status"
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
              {active.textHash !== undefined && (
                <span className="text-xs text-muted">
                  Hash <code className="break-all">{active.textHash}</code>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="primary" onClick={() => void copyText(citationText, "Citation and link")}>
                Copy citation &amp; link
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
              data-testid="rules-permalink"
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
            <a href={`/api/rules?version=${active.version}`} className="font-mono underline underline-offset-4">
              /api/rules?version={active.version}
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
          <p className="text-ink-2">Loading Platform Rules…</p>
        </div>
      ) : active?.text !== undefined ? (
        <article
          data-testid="platform-rules-text"
          aria-label={`The Judicalink Platform Rules, Version ${active.version}`}
          className="flex flex-col gap-5 rounded-card border border-line bg-card px-[22px] py-8 font-doc text-[17px] leading-[1.75] shadow-[0_12px_32px_rgba(15,18,34,0.08)] sm:px-[52px] sm:py-12"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div>
              <p className="font-sans text-xs font-semibold uppercase tracking-[0.08em] text-muted">
                Version {active.version} · Effective {formatIsoDate(active.effectiveDate)}
              </p>
              {docHeading !== undefined && (
                <h2 className="mt-1 font-display text-[30px] leading-[1.15] font-normal text-ink">{docHeading}</h2>
              )}
            </div>
            {active.text.includes(DRAFT_MARKER) && (
              <Badge variant="warn" className="font-sans px-3 py-1.5 tracking-[0.06em] uppercase">
                Draft · legal review pending
              </Badge>
            )}
          </div>
          {docParagraphs.map((paragraph, index) => (
            <p key={index} className="text-ink">
              {paragraph}
            </p>
          ))}
        </article>
      ) : null}

      {versions.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="font-display text-[26px] leading-tight font-normal">Published versions</h2>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line" data-testid="rules-version-list">
              {[...versions].reverse().map((item) => {
                const isCurrent = item.version === inForceVersion;
                const isSelected = item.version === active?.version;
                return (
                  <li key={item.version} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
                    <div className="flex flex-wrap items-center gap-3">
                      <a
                        href={`/rules/v${item.version}`}
                        className={`font-semibold underline-offset-4 hover:underline ${isSelected ? "text-claimant underline" : "text-ink"}`}
                        onClick={(event) => {
                          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                          event.preventDefault();
                          setDateInput("");
                          setCopiedNote(undefined);
                          onNavigate(`/rules/v${item.version}`);
                        }}
                      >
                        Version {item.version}
                      </a>
                      <span className="text-ink-2">Effective {formatIsoDate(item.effectiveDate)}</span>
                      {isCurrent && <Badge variant="claimant">In force</Badge>}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
                      {item.textHash !== undefined && <span>Hash <code>{item.textHash}</code></span>}
                      <a href={`/api/rules?version=${item.version}`} className="underline underline-offset-4">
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
          href="/ai-transparency"
          className="font-semibold text-claimant underline underline-offset-4 hover:text-ink"
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onNavigate("/ai-transparency");
          }}
        >
          AI Transparency &amp; Prompt Templates →
        </a>
        <a
          href="/clause"
          className="font-semibold text-claimant underline underline-offset-4 hover:text-ink"
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onNavigate("/clause");
          }}
        >
          Clause builder →
        </a>
      </div>
    </Section>
  );
}
