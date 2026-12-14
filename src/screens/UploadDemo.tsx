import type { ScreenContext } from "../appContext.ts";
import { NOTICE_TEXT, PRIVILEGE_WARNING_TEXT } from "../uploads.ts";
import { Badge, Button, Section } from "../components.tsx";

const darkFieldLabel = "flex flex-col gap-1.5 text-[13px] font-semibold text-white";
const darkInput = "rounded-btn border border-night-line bg-night-2 px-3 py-2 font-normal text-white placeholder:text-soft focus-visible:outline-white";

export function UploadDemoScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute, demoRun, busy, files, setFiles, amountText, setAmountText, language, setLanguage, uploader, setUploader, noticeSeen, setNoticeSeen, privilegeSeen, setPrivilegeSeen, uploadsOn, uploadSwitchText, uploadOwn } = context;
  return (
    <>
      {(dispute === undefined || dispute.phase === "Draft") && demoRun === undefined && (
        <Section label="Upload your own dispute" className="flex flex-col gap-3" title="Upload your own dispute — demo">
          <div className="flex flex-col gap-5 rounded-card bg-ink p-6 text-white shadow-card sm:p-8">
            <p>
              <Badge variant="warn" data-testid="upload-demo-stamp">Demo, not a proposal</Badge>
            </p>
            <h3 className="font-display text-s leading-[1.15]">Or try your own documents</h3>
            <p data-testid="upload-switch" className="text-soft">{uploadSwitchText}</p>
            <p data-testid="upload-notice" className="text-soft">{NOTICE_TEXT}</p>
            <p data-testid="privilege-warning" className="text-soft">{PRIVILEGE_WARNING_TEXT}</p>
            <p className="text-soft">
              PDF and common document uploads are stored encrypted, separately for this demo dispute, and deleted automatically within 7 days.
              Documents in other languages are accepted: the AI translates them, and the original stays the authoritative text and is shown as
              such. The run that follows is the same advocate-and-neutral run as a ready-made dispute, stamped demo, not a proposal.
            </p>
            <div className="flex flex-wrap items-end gap-4">
              <label htmlFor="upload-amount" className={darkFieldLabel}>Amount in dispute<input
                  id="upload-amount"
                  type="number"
                  min="0"
                  className={darkInput}
                  value={amountText}
                  onChange={(e) => setAmountText(e.target.value)}
                />
              </label>
              <label htmlFor="upload-language" className={darkFieldLabel}>Document language<input
                  id="upload-language"
                  type="text"
                  placeholder="en, Spanish, Portuguese\u2026"
                  className={darkInput}
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                />
              </label>
              <label htmlFor="upload-owner" className={darkFieldLabel}>Uploading as<select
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
              <label htmlFor="upload-files" className={darkFieldLabel}>Contract and documents<input
                  id="upload-files"
                  type="file"
                  multiple
                  accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.docx"
                  className="block w-full text-sm font-normal text-soft focus-visible:outline-white"
                  onChange={(e) => setFiles([...(e.target.files ?? [])])}
                />
              </label>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              aria-pressed={noticeSeen}
              onClick={() => setNoticeSeen(!noticeSeen)}
            >
              I have read the notice above
            </Button>
            <Button
              type="button"
              aria-pressed={privilegeSeen}
              onClick={() => setPrivilegeSeen(!privilegeSeen)}
            >
              I have read the privilege warning above
            </Button>
          </div>
          <Button variant="primary" className="self-start"
            type="button"
            disabled={busy || !uploadsOn || !noticeSeen || !privilegeSeen || files.length === 0}
            onClick={() => void uploadOwn()}
          >
            Upload and run the demo
          </Button>
          {files.length > 0 && (
            <p>
              Selected: {files.map((file) => file.name).join(", ")}
            </p>
          )}
        </Section>
      )}
    </>
  );
}
