import type { ScreenContext } from "../appContext.ts";
import { NOTICE_TEXT, PRIVILEGE_WARNING_TEXT } from "../uploads.ts";

export function UploadDemoScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, demoRun, busy, files, setFiles, amountText, setAmountText, language, setLanguage, uploader, setUploader, noticeSeen, setNoticeSeen, privilegeSeen, setPrivilegeSeen, uploadsOn, uploadSwitchText, uploadOwn } = context;
  return (
    <>
      {(dispute === undefined || dispute.phase === "Draft") && demoRun === undefined && (
        <section aria-label="Upload your own dispute" className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Upload your own dispute — demo</h2>
          <p data-testid="upload-switch">{uploadSwitchText}</p>
          <p data-testid="upload-notice">{NOTICE_TEXT}</p>
          <p data-testid="privilege-warning">{PRIVILEGE_WARNING_TEXT}</p>
          <p>
            PDF and common document uploads are stored encrypted, separately for this demo dispute, and deleted automatically within 7 days.
            Documents in other languages are accepted: the AI translates them, and the original stays the authoritative text and is shown as
            such. The run that follows is the same advocate-and-neutral run as a ready-made dispute, stamped demo, not a proposal.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label htmlFor="upload-amount">
              Amount in dispute
              <input
                id="upload-amount"
                type="number"
                min="0"
                className="ml-2 rounded border px-2 py-1"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
              />
            </label>
            <label htmlFor="upload-language">
              Document language
              <input
                id="upload-language"
                type="text"
                placeholder="en, Spanish, Portuguese\u2026"
                className="ml-2 rounded border px-2 py-1"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              />
            </label>
            <label htmlFor="upload-owner">
              Uploading as
              <select
                id="upload-owner"
                className="ml-2 rounded border px-2 py-1"
                value={uploader}
                onChange={(e) => setUploader(e.target.value === "Respondent" ? "Respondent" : "Claimant")}
              >
                <option value="Claimant">Claimant</option>
                <option value="Respondent">Respondent</option>
              </select>
            </label>
            <label htmlFor="upload-files">
              Contract and documents
              <input
                id="upload-files"
                type="file"
                multiple
                accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.docx"
                className="ml-2"
                onChange={(e) => setFiles([...(e.target.files ?? [])])}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={noticeSeen}
              className="rounded border px-3 py-1 disabled:opacity-40"
              onClick={() => setNoticeSeen(!noticeSeen)}
            >
              I have read the notice above
            </button>
            <button
              type="button"
              aria-pressed={privilegeSeen}
              className="rounded border px-3 py-1 disabled:opacity-40"
              onClick={() => setPrivilegeSeen(!privilegeSeen)}
            >
              I have read the privilege warning above
            </button>
          </div>
          <button
            type="button"
            className="self-start rounded border px-3 py-1 disabled:opacity-40"
            disabled={busy || !uploadsOn || !noticeSeen || !privilegeSeen || files.length === 0}
            onClick={() => void uploadOwn()}
          >
            Upload and run the demo
          </button>
          {files.length > 0 && (
            <p>
              Selected: {files.map((file) => file.name).join(", ")}
            </p>
          )}
        </section>
      )}
    </>
  );
}
