import type { ScreenContext } from "../appContext.ts";
import { NOTICE_TEXT, PRIVILEGE_WARNING_TEXT } from "../uploads.ts";
import { Badge, Button, Card, Section } from "../components.tsx";

const darkFieldLabel = "flex flex-col gap-1.5 text-[13px] font-semibold text-white";
const darkInput = "rounded-btn border border-night-line bg-night-2 px-3 py-2 font-normal text-white placeholder:text-soft focus-visible:outline-white";

export function UploadDemoScreen({ context }: { readonly context: ScreenContext }) {
  const { busy, files, setFiles, amountText, setAmountText, language, setLanguage, uploader, setUploader, noticeSeen, setNoticeSeen, privilegeSeen, setPrivilegeSeen, uploadsOn, uploadSwitchText, uploadOwn } = context;

  if (!uploadsOn) {
    return (
      <Section label="Upload your own documents" className="flex flex-col gap-3">
        <Card className="flex flex-col gap-2 p-6 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-semibold text-ink">Bring your own documents</h2>
              <Badge variant="default" data-testid="upload-demo-stamp">Coming soon</Badge>
            </div>
            <p className="max-w-[680px] text-sm leading-[1.55] text-ink-2">
              Custom document uploads will open once zero-retention, US-only AI data-processing terms are finalized.
              Uploaded files are encrypted per dispute and deleted automatically within 7 days.
            </p>
            <p data-testid="upload-switch" className="sr-only">{uploadSwitchText}</p>
          </div>
          <p className="shrink-0 text-xs font-medium text-muted">
            Try any of the 3 sample disputes above in the meantime.
          </p>
        </Card>
      </Section>
    );
  }

  return (
    <Section label="Upload your own dispute" className="flex flex-col gap-3" title="Or try your own documents">
      <div className="flex flex-col gap-5 rounded-card bg-ink p-6 text-white shadow-card sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-s leading-[1.15]">Upload your own documents</h3>
          <Badge variant="warn" data-testid="upload-demo-stamp">Sample run · non-binding</Badge>
        </div>
        <p data-testid="upload-switch" className="text-sm text-soft">{uploadSwitchText}</p>
        <div className="flex flex-col gap-2 rounded-btn border border-night-line bg-night-2 p-4 text-sm text-soft">
          <p data-testid="upload-notice">{NOTICE_TEXT}</p>
          <p data-testid="privilege-warning">{PRIVILEGE_WARNING_TEXT}</p>
          <p>
            Uploads are encrypted separately for this sample run and deleted automatically within 7 days.
            Non-English documents are translated for the run while keeping the original authoritative.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <label htmlFor="upload-amount" className={darkFieldLabel}>
            Amount in dispute
            <input
              id="upload-amount"
              type="number"
              min="0"
              className={darkInput}
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
            />
          </label>
          <label htmlFor="upload-language" className={darkFieldLabel}>
            Document language
            <input
              id="upload-language"
              type="text"
              placeholder="en, Spanish, Portuguese…"
              className={darkInput}
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            />
          </label>
          <label htmlFor="upload-owner" className={darkFieldLabel}>
            Uploading as
            <select
              id="upload-owner"
              className={darkInput}
              value={uploader}
              onChange={(e) => setUploader(e.target.value === "Respondent" ? "Respondent" : "Claimant")}
            >
              <option value="Claimant">Claimant</option>
              <option value="Respondent">Respondent</option>
            </select>
          </label>
        </div>
        <div className="rounded-btn border-2 border-dashed border-soft bg-night-2 p-5">
          <label htmlFor="upload-files" className={darkFieldLabel}>
            Contract and documents
            <input
              id="upload-files"
              type="file"
              multiple
              accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.docx"
              className="block w-full text-sm font-normal text-soft focus-visible:outline-white"
              onChange={(e) => setFiles([...(e.target.files ?? [])])}
            />
          </label>
        </div>
        <div className="flex flex-col gap-2.5 text-sm text-soft">
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-claimant"
              checked={noticeSeen}
              onChange={(e) => setNoticeSeen(e.target.checked)}
            />
            <span>I have read the notice above (no legal representation or advice).</span>
          </label>
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-claimant"
              checked={privilegeSeen}
              onChange={(e) => setPrivilegeSeen(e.target.checked)}
            />
            <span>I have read the privilege warning above.</span>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Button
            variant="primary"
            type="button"
            disabled={busy || !uploadsOn || !noticeSeen || !privilegeSeen || files.length === 0}
            onClick={() => void uploadOwn()}
          >
            Upload and run the sample
          </Button>
          {files.length > 0 && (
            <p className="text-sm text-soft">
              Selected: {files.map((file) => file.name).join(", ")}
            </p>
          )}
        </div>
      </div>
    </Section>
  );
}
