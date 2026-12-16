import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type { ScreenContext } from "../appContext.ts";
import { Badge, Button, Card, Eyebrow, Field, PartyDot, Section, controlClass } from "../components.tsx";
import { GOVERNING_LAWS, SANDBOX_TEMPLATES, parseSandboxInput, type GoverningLaw, type SandboxTemplate } from "../sandbox.ts";

const DEFAULT_TEMPLATE = SANDBOX_TEMPLATES[0]!;

export function LiveDemoSandboxScreen({ context }: { readonly context: ScreenContext }) {
  const { busy, sandboxStatus, openSandboxDemo } = context;

  const [activeTemplateId, setActiveTemplateId] = useState<string>(DEFAULT_TEMPLATE.id);
  const [title, setTitle] = useState<string>(DEFAULT_TEMPLATE.title);
  const [amountText, setAmountText] = useState<string>(String(DEFAULT_TEMPLATE.amount));
  const [governingLaw, setGoverningLaw] = useState<GoverningLaw>(DEFAULT_TEMPLATE.governingLaw);
  const [claimant, setClaimant] = useState<string>(DEFAULT_TEMPLATE.claimant);
  const [respondent, setRespondent] = useState<string>(DEFAULT_TEMPLATE.respondent);
  const [claimantFacts, setClaimantFacts] = useState<string>(DEFAULT_TEMPLATE.claimantFacts);
  const [respondentFacts, setRespondentFacts] = useState<string>(DEFAULT_TEMPLATE.respondentFacts);
  const [contractExcerpt, setContractExcerpt] = useState<string>(DEFAULT_TEMPLATE.contractExcerpt);
  const [excerptFileName, setExcerptFileName] = useState<string | undefined>(undefined);
  const [acknowledged, setAcknowledged] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const applyTemplate = (template: SandboxTemplate) => {
    setActiveTemplateId(template.id);
    setTitle(template.title);
    setAmountText(String(template.amount));
    setGoverningLaw(template.governingLaw);
    setClaimant(template.claimant);
    setRespondent(template.respondent);
    setClaimantFacts(template.claimantFacts);
    setRespondentFacts(template.respondentFacts);
    setContractExcerpt(template.contractExcerpt);
    setExcerptFileName(undefined);
    setFormError(undefined);
  };

  const applyBlank = () => {
    setActiveTemplateId("blank");
    setTitle("");
    setAmountText("50000");
    setGoverningLaw("Delaware");
    setClaimant("");
    setRespondent("");
    setClaimantFacts("");
    setRespondentFacts("");
    setContractExcerpt("");
    setExcerptFileName(undefined);
    setFormError(undefined);
  };

  const handleExcerptFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file === undefined) return;
    try {
      const text = await file.text();
      setContractExcerpt(text.slice(0, 4000));
      setExcerptFileName(file.name);
      setFormError(undefined);
    } catch {
      setFormError("Could not read that file. Please select a plain text (.txt) or Markdown (.md) file.");
    } finally {
      event.target.value = "";
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(undefined);
    if (!acknowledged) {
      setFormError("Please confirm the non-binding sandbox notice before starting a run.");
      return;
    }

    const parsedAmount = Number(amountText.replace(/[$,\s]/g, ""));
    const evidence: { readonly title: string; readonly owner: "Claimant" | "Respondent"; readonly text: string }[] = [
      { title: `${claimant.trim() || "Claimant"}'s position and key facts`, owner: "Claimant", text: claimantFacts },
      { title: `${respondent.trim() || "Respondent"}'s position and key facts`, owner: "Respondent", text: respondentFacts },
    ];
    if (contractExcerpt.trim() !== "") {
      evidence.push({
        title: excerptFileName ? `Shared record excerpt (${excerptFileName})` : "Contract clause / shared record excerpt",
        owner: "Claimant",
        text: contractExcerpt,
      });
    }

    const input = {
      title,
      amount: Number.isFinite(parsedAmount) ? Math.round(parsedAmount) : NaN,
      governingLaw,
      claimant,
      respondent,
      evidence,
    };

    const checked = parseSandboxInput(input);
    if (!checked.ok) {
      setFormError(checked.error);
      return;
    }

    await openSandboxDemo(input);
  };

  const statusPill = (() => {
    if (sandboxStatus === undefined) {
      return (
        <Badge variant="default" data-testid="sandbox-status-pill">
          Checking AI &amp; citation providers…
        </Badge>
      );
    }
    if (sandboxStatus.liveModel && sandboxStatus.liveCitations) {
      return (
        <Badge variant="ok" data-testid="sandbox-status-pill">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-ok" />
          Live AI ({sandboxStatus.modelName}) · {sandboxStatus.citationsProvider}
        </Badge>
      );
    }
    if (sandboxStatus.liveModel) {
      return (
        <Badge variant="ok" data-testid="sandbox-status-pill">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-ok" />
          Live AI ({sandboxStatus.modelName}) · {sandboxStatus.citationsProvider}
        </Badge>
      );
    }
    return (
      <Badge variant="default" data-testid="sandbox-status-pill">
        Offline simulation mode · {sandboxStatus.citationsProvider}
      </Badge>
    );
  })();

  return (
    <Section label="Live AI sandbox" className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Eyebrow>Live AI sandbox · no sign-up</Eyebrow>
          <Badge variant="warn">Sandbox · non-binding · not legal advice</Badge>
          {statusPill}
        </div>
        <h1 className="font-display text-m leading-[1.06] sm:text-l">
          Test a commercial dispute live.
        </h1>
        <p className="max-w-[680px] text-lede leading-[1.5] text-ink-2">
          Enter your own hypothetical facts and contract language—or start from a template below. Two symmetric AI advocates argue each side under your chosen governing law, every legal authority is checked before display, and a neutral step drafts a reasoned settlement figure.
        </p>
      </div>

      {/* Starter templates */}
      <div className="flex flex-col gap-2.5">
        <Eyebrow>Starter templates</Eyebrow>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="group" aria-label="Starter dispute templates">
          {SANDBOX_TEMPLATES.map((template) => {
            const active = activeTemplateId === template.id;
            return (
              <button
                key={template.id}
                type="button"
                disabled={busy}
                onClick={() => applyTemplate(template)}
                className={
                  active
                    ? "flex cursor-pointer flex-col gap-1 rounded-card border-2 border-ink bg-card p-4 text-left shadow-card"
                    : "flex cursor-pointer flex-col gap-1 rounded-card border border-line bg-card p-4 text-left shadow-card transition-colors hover:border-line-2 hover:bg-[#f8f9fb] disabled:opacity-50"
                }
              >
                <span className="text-sm font-semibold text-ink">{template.label}</span>
                <span className="text-xs leading-[1.45] text-ink-2">{template.summary}</span>
              </button>
            );
          })}
          <button
            type="button"
            disabled={busy}
            onClick={applyBlank}
            className={
              activeTemplateId === "blank"
                ? "flex cursor-pointer flex-col gap-1 rounded-card border-2 border-ink bg-card p-4 text-left shadow-card"
                : "flex cursor-pointer flex-col gap-1 rounded-card border border-dashed border-line-2 bg-card p-4 text-left shadow-card transition-colors hover:border-ink hover:bg-[#f8f9fb] disabled:opacity-50"
            }
          >
            <span className="text-sm font-semibold text-ink">Blank custom dispute</span>
            <span className="text-xs leading-[1.45] text-ink-2">Clear all fields and draft a dispute from scratch.</span>
          </button>
        </div>
      </div>

      {/* Form */}
      <Card className="p-6 sm:p-8">
        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-6" noValidate>
          <div className="grid gap-4 sm:grid-cols-6">
            <Field htmlFor="sandbox-title" label="Dispute title" className="sm:col-span-3">
              <input
                id="sandbox-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Software License Milestone Dispute"
                maxLength={140}
                className={controlClass}
                required
              />
            </Field>
            <Field htmlFor="sandbox-amount" label="Amount in dispute ($)" className="sm:col-span-1">
              <input
                id="sandbox-amount"
                type="number"
                min={1000}
                max={10000000}
                step={1000}
                value={amountText}
                onChange={(event) => setAmountText(event.target.value)}
                placeholder="100000"
                className={controlClass}
                required
              />
            </Field>
            <Field htmlFor="sandbox-law" label="Governing law" className="sm:col-span-2">
              <select
                id="sandbox-law"
                value={governingLaw}
                onChange={(event) => setGoverningLaw(event.target.value as GoverningLaw)}
                className={controlClass}
              >
                {GOVERNING_LAWS.map((law) => (
                  <option key={law} value={law}>
                    {law}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              htmlFor="sandbox-claimant"
              label={
                <span className="inline-flex items-center gap-1.5">
                  <PartyDot party="claimant" />
                  Claimant name
                </span>
              }
            >
              <input
                id="sandbox-claimant"
                type="text"
                value={claimant}
                onChange={(event) => setClaimant(event.target.value)}
                placeholder="e.g. Northstar Seed Fund LP"
                maxLength={80}
                className={controlClass}
                required
              />
            </Field>
            <Field
              htmlFor="sandbox-respondent"
              label={
                <span className="inline-flex items-center gap-1.5">
                  <PartyDot party="respondent" />
                  Respondent name
                </span>
              }
            >
              <input
                id="sandbox-respondent"
                type="text"
                value={respondent}
                onChange={(event) => setRespondent(event.target.value)}
                placeholder="e.g. Helios Autonomy Inc."
                maxLength={80}
                className={controlClass}
                required
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              htmlFor="sandbox-claimant-facts"
              label={
                <span className="inline-flex items-center gap-1.5">
                  <PartyDot party="claimant" />
                  Claimant&apos;s position &amp; key facts
                </span>
              }
            >
              <textarea
                id="sandbox-claimant-facts"
                rows={5}
                value={claimantFacts}
                onChange={(event) => setClaimantFacts(event.target.value)}
                placeholder="Summarize what the claimant alleges, the breach or shortfall, and the relief sought."
                maxLength={4000}
                className={controlClass}
                required
              />
            </Field>
            <Field
              htmlFor="sandbox-respondent-facts"
              label={
                <span className="inline-flex items-center gap-1.5">
                  <PartyDot party="respondent" />
                  Respondent&apos;s position &amp; key facts
                </span>
              }
            >
              <textarea
                id="sandbox-respondent-facts"
                rows={5}
                value={respondentFacts}
                onChange={(event) => setRespondentFacts(event.target.value)}
                placeholder="Summarize the respondent's defenses, contractual limits, or offsets."
                maxLength={4000}
                className={controlClass}
                required
              />
            </Field>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="sandbox-excerpt" className="text-[13px] font-semibold text-ink">
                Contract clause / shared record excerpt <span className="font-normal text-muted">(optional)</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,text/plain,text/markdown"
                  onChange={(event) => void handleExcerptFile(event)}
                  className="hidden"
                  aria-label="Load excerpt from text or Markdown file"
                />
                <Button
                  variant="secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-8 px-3 py-1.5 text-xs"
                >
                  Load .txt / .md excerpt
                </Button>
                {excerptFileName !== undefined && (
                  <span className="text-xs text-muted">Loaded: {excerptFileName}</span>
                )}
              </div>
            </div>
            <textarea
              id="sandbox-excerpt"
              rows={4}
              value={contractExcerpt}
              onChange={(event) => {
                setContractExcerpt(event.target.value);
                if (excerptFileName !== undefined) setExcerptFileName(undefined);
              }}
              placeholder="Paste the controlling clause, SLA language, or invoice terms seen by both sides."
              maxLength={4000}
              className={controlClass}
            />
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-btn border border-line bg-paper px-4 py-3 text-sm text-ink-2">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => {
                setAcknowledged(event.target.checked);
                if (event.target.checked) setFormError(undefined);
              }}
              className="mt-1 h-4 w-4 shrink-0 accent-ink"
              data-testid="sandbox-acknowledge"
            />
            <span>
              This is a non-binding sandbox run, not legal advice — I will not paste privileged or confidential client data.
            </span>
          </label>

          {formError !== undefined && (
            <p role="alert" data-testid="sandbox-error" className="rounded-btn border border-respondent-line bg-white px-4 py-3 text-sm text-[#9c430a]">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
            <p className="text-xs text-muted">
              Runs two symmetric advocates and one neutral evaluation step on the shared record above.
            </p>
            <Button variant="primary" type="submit" disabled={busy} data-testid="sandbox-submit">
              {busy ? "Running settlement conference…" : "Run live settlement conference"}
            </Button>
          </div>
        </form>
      </Card>
    </Section>
  );
}
