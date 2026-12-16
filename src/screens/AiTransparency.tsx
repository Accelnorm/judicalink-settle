import { useState } from "react";
import type { PromptSetCatalog, PromptSetRecord } from "../promptRegistry.ts";
import { promptSetAsOf } from "../promptRegistry.ts";
import { isIsoDate } from "../clauseContent.ts";
import { Badge, Button, Card, Eyebrow, Field, Section, controlClass, panel } from "../components.tsx";

export interface AiTransparencyScreenProps {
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

function PlannedCard({
  eyebrow,
  title,
  description,
  detail,
}: {
  readonly eyebrow: string;
  readonly title: string;
  readonly description: string;
  readonly detail: string;
}) {
  return (
    <article className="flex flex-col justify-between gap-3 rounded-card border border-dashed border-line-2 bg-card/80 p-6">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{eyebrow}</span>
          <Badge variant="default" className="text-[11px]">
            Planned · Coming soon
          </Badge>
        </div>
        <h3 className="font-display text-[22px] leading-tight font-normal text-ink">{title}</h3>
        <p className="text-sm leading-relaxed text-ink-2">{description}</p>
      </div>
      <p className="border-t border-line pt-3 text-xs leading-relaxed text-muted">{detail}</p>
    </article>
  );
}

export function AiTransparencyScreen({ catalog, selectedVersion, asOf, onNavigate }: AiTransparencyScreenProps) {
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

  const navLink = (path: string) => (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(path);
  };

  return (
    <div className="flex flex-col gap-10">
      {/* Page header */}
      <Section label="AI Transparency" className="flex flex-col gap-4" title="AI Transparency & Verifiability" titleLevel={1}>
        <div className="flex max-w-[780px] flex-col gap-3">
          <Eyebrow>Open AI process · Inspectable by both sides</Eyebrow>
          <p className="text-lede leading-relaxed text-ink-2">
            Counsel and parties should never have to treat an AI settlement conference as a black box. This page documents
            what runs during every AI conference today—including exportable run receipts and version-hashed prompt
            templates—and the cryptographic verifiability controls planned next.
          </p>
        </div>

        <nav aria-label="On this page" className="flex flex-wrap items-center gap-2 pt-1 text-xs font-medium">
          <a href="#run-receipts" className="rounded-full border border-line bg-card px-3 py-1.5 text-ink no-underline hover:border-claimant hover:text-claimant">
            1. AI Run Receipts (Live)
          </a>
          <a href="#prompt-templates" className="rounded-full border border-line bg-card px-3 py-1.5 text-ink no-underline hover:border-claimant hover:text-claimant">
            2. Versioned Prompt Templates (Live)
          </a>
          <a href="#verifiability" className="rounded-full border border-line bg-card px-3 py-1.5 text-ink no-underline hover:border-claimant hover:text-claimant">
            3. Independent AI Verifiability (Planned)
          </a>
          <a href="#disclosures" className="rounded-full border border-line bg-card px-3 py-1.5 text-ink no-underline hover:border-claimant hover:text-claimant">
            4. Quality &amp; Provider Disclosures (Planned)
          </a>
        </nav>
      </Section>

      {/* Section 1: AI Run Receipts (Live) */}
      <section id="run-receipts" aria-label="AI Run Receipts" className="flex flex-col gap-4 scroll-mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Eyebrow>Part 1 · Available today</Eyebrow>
            <h2 className="mt-1 font-display text-[28px] leading-tight font-normal text-ink">Inspectable AI Run Receipts</h2>
          </div>
          <Badge variant="ok">Live on every proposal</Badge>
        </div>
        <Card className="flex flex-col gap-5 p-6 sm:p-7">
          <p className="max-w-[760px] text-sm leading-relaxed text-ink-2">
            Every settlement proposal—both in sample walkthroughs and live disputes—ships with an expandable, exportable{" "}
            <strong className="text-ink">AI Run Receipt (.json)</strong>. Both parties can inspect exactly what entered the
            merits step without exposing anyone&apos;s confidential submissions or private settlement limits.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-line bg-paper/70 p-4">
              <div className="text-xs font-semibold text-ink">Model &amp; region</div>
              <p className="mt-1 text-xs leading-relaxed text-ink-2">
                Exact model provider, version string, US-only processing flag, and data-terms confirmation status.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-paper/70 p-4">
              <div className="text-xs font-semibold text-ink">Shared-record digests</div>
              <p className="mt-1 text-xs leading-relaxed text-ink-2">
                SHA-256 hash of every shared document fed into merits—proving private limits and confidential notes stayed out.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-paper/70 p-4">
              <div className="text-xs font-semibold text-ink">Verbatim prompts &amp; symmetry</div>
              <p className="mt-1 text-xs leading-relaxed text-ink-2">
                Full merits prompts with SHA-256 hashes, pinned template version, and automated symmetry check across both sides.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-paper/70 p-4">
              <div className="text-xs font-semibold text-ink">Citations &amp; leak-check retries</div>
              <p className="mt-1 text-xs leading-relaxed text-ink-2">
                Verified vs. flagged legal citations, leak-check status, and whether any regeneration occurred before delivery.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href="/walkthrough"
              onClick={navLink("/walkthrough")}
              className="text-sm font-semibold text-claimant underline underline-offset-4 hover:text-ink"
            >
              Inspect a live AI Run Receipt in the walkthrough →
            </a>
          </div>
        </Card>
      </section>

      {/* Section 2: Versioned Prompt Templates (Live) */}
      <section id="prompt-templates" aria-label="AI Prompt Templates" className="flex flex-col gap-5 scroll-mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Eyebrow>Part 2 · Available today</Eyebrow>
            <h2 className="mt-1 font-display text-[28px] leading-tight font-normal text-ink">Versioned AI Prompt Templates</h2>
          </div>
          <Badge variant="ok">SHA-256 pinned</Badge>
        </div>

        <p className="max-w-[780px] text-sm leading-relaxed text-ink-2">
          Every advocate, neutral evaluation, and deal-terms run executes verbatim templates from this registry. Published
          versions never change, remain permanently citable at <code className="text-xs">/prompts/v&lt;n&gt;</code>, and
          are pinned by SHA-256 hash inside each AI Run Receipt.
        </p>

        <Card className="flex flex-col gap-5 p-6 sm:p-7">
          <div className="grid gap-5 md:grid-cols-2">
            <Field htmlFor="prompts-version-select" label="Select a template version">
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
              <Field htmlFor="prompts-as-of-date" label="Or look up templates in force on a date">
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
                onClick={navLink(canonicalPath)}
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
              inputsNote="Run once for the Claimant and once for the Respondent with the identical template. For merits, confidential material is always “none”; private settlement limits never enter any prompt."
              sha256={active.advocateSha256}
              template={active.advocateTemplate}
              testId="prompt-template-advocate"
            />
            <TemplateCard
              step="Step 02 · Merits Evaluation"
              title="Neutral merits prompt template"
              inputsNote="Receives only the shared record and both advocates’ merits briefs. Confidential submissions and private settlement limits are excluded."
              sha256={active.neutralSha256}
              template={active.neutralTemplate}
              testId="prompt-template-neutral"
            />
            <TemplateCard
              step="Step 03 · Deal Terms"
              title="Deal-terms prompt template"
              inputsNote="Receives the already-fixed merits figure and each side’s deal-terms brief. The merits number cannot change here, and the output is leak-checked before delivery."
              sha256={active.dealTermsSha256}
              template={active.dealTermsTemplate}
              testId="prompt-template-deal-terms"
            />
          </div>
        ) : null}

        {versions.length > 0 && (
          <Card className="overflow-hidden">
            <div className="border-b border-line px-5 py-3 text-xs font-semibold uppercase tracking-[0.06em] text-muted">
              Published template versions
            </div>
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
        )}
      </section>

      {/* Section 3: Independent AI Verifiability (Placeholder / Planned) */}
      <section id="verifiability" aria-label="Independent AI Verifiability" className="flex flex-col gap-4 scroll-mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Eyebrow>Part 3 · Roadmap</Eyebrow>
            <h2 className="mt-1 font-display text-[28px] leading-tight font-normal text-ink">Independent AI Verifiability</h2>
          </div>
          <Badge variant="default">Coming soon</Badge>
        </div>
        <p className="max-w-[780px] text-sm leading-relaxed text-ink-2">
          Today&apos;s receipts and versioned templates let counsel inspect what our platform recorded. The next milestone
          removes the need to trust our servers at all—giving both sides cryptographic proof of every external model call.
        </p>
        <div className="grid gap-4 md:grid-cols-3" data-testid="ai-verifiability-placeholder">
          <PlannedCard
            eyebrow="Cryptographic proof of inference"
            title="Verifiable TLS (zkTLS) & TEE attestation"
            description="Generate cryptographic proofs of the exact HTTPS request sent to and response received from the AI provider—or run the orchestration inside an attested confidential-computing enclave."
            detail="Lets opposing counsel verify that the published template and shared record were genuinely sent to the stated model with no silent edits or hidden reruns."
          />
          <PlannedCard
            eyebrow="Tamper-evident run history"
            title="Hash-chained & RFC 3161 timestamped run logs"
            description="Chain every AI Run Receipt hash into an append-only log anchored to two independent RFC 3161 timestamp authorities at execution time."
            detail="Extends the same dual-TSA timestamping already built for cost-penalty seals to every AI merits run."
          />
          <PlannedCard
            eyebrow="Self-service audit"
            title="Browser-based Receipt Verifier"
            description="Drop any exported AI Run Receipt (.json) into a client-side verification tool to recompute shared-document digests, template hashes, prompt symmetry, and proposal hashes locally."
            detail="Zero uploads required—verification runs entirely in your browser."
          />
        </div>
      </section>

      {/* Section 4: Planned Transparency & Quality Disclosures (Placeholder) */}
      <section id="disclosures" aria-label="Planned AI Disclosures" className="flex flex-col gap-4 scroll-mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Eyebrow>Part 4 · Roadmap</Eyebrow>
            <h2 className="mt-1 font-display text-[28px] leading-tight font-normal text-ink">Quality, Symmetry &amp; Data-Terms Disclosures</h2>
          </div>
          <Badge variant="default">Coming soon</Badge>
        </div>
        <div className="grid gap-4 md:grid-cols-3" data-testid="ai-disclosures-placeholder">
          <PlannedCard
            eyebrow="Benchmarking"
            title="50-case blind evaluation report"
            description="Published aggregate scores from licensed attorneys and retired judges grading citation accuracy, advocate symmetry, and reasoning quality across 50 representative commercial disputes."
            detail="Required to pass before real production filings open."
          />
          <PlannedCard
            eyebrow="Data privacy"
            title="Signed zero-retention & US-only attestations"
            description="Published verification of executed zero-data-retention and US-only inference agreements with each supported AI provider, including any excluded API features."
            detail="Confirms dispute records are never retained by model providers or used for training."
          />
          <PlannedCard
            eyebrow="High-value disputes"
            title="Two-model cross-check disclosures"
            description="Summary methodology and escalation thresholds for disputes over $1M where a second independent model cross-checks the merits evaluation before human review."
            detail="Documents how divergence between models triggers mandatory reviewer attention."
          />
        </div>
      </section>

      {/* Related links */}
      <div className="flex flex-wrap items-center gap-4 border-t border-line pt-4 text-sm text-ink-2">
        <span>Related verification &amp; rules:</span>
        <a href="/verification" onClick={navLink("/verification")} className="font-semibold text-claimant underline underline-offset-4 hover:text-ink">
          Formal Verification (VibeStack) →
        </a>
        <a href="/rules" onClick={navLink("/rules")} className="font-semibold text-claimant underline underline-offset-4 hover:text-ink">
          Platform Rules →
        </a>
        <a href="/walkthrough" onClick={navLink("/walkthrough")} className="font-semibold text-claimant underline underline-offset-4 hover:text-ink">
          Interactive walkthrough →
        </a>
      </div>
    </div>
  );
}
