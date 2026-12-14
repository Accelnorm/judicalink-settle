// spec/dispute.md, "Story: File a dispute"; spec/dispute.md, "Filing needs a verified email and an acknowledged notice"; spec/dispute.md, "Story: Serve the respondent and let them join"; spec/dispute.md, "The respondent joins only after acknowledging the notice and paying their share"; spec/dispute.md, "Story: Pay the fee up front"; spec/dispute.md, "No AI run starts on an unpaid real dispute"; spec/dispute.md, "Story: Go ahead without the respondent"; spec/dispute.md, "Going ahead without the respondent needs a clause and proof of service on record"; spec/dispute.md, "A non-participation proposal carries its label and binds nobody in Mode B"; spec/submissions.md, "Story: Submit material in three tiers"; spec/models.md, "Story: Both sides get the same advocate"; spec/dispute.md, "Story: Run the advocates and the neutral step"; spec/dispute.md, "Story: Human review before delivery"; spec/dispute.md, "When review is required, no proposal is delivered until a reviewer approves it"; spec/dispute.md, "Story: Rounds, deadlines and release"; spec/dispute.md, "At the deadline the dispute is released unless every party signed the same version"; spec/dispute.md, "Written notice of failure releases the dispute"; spec/dispute.md, "Story: Accept and sign the same version"; spec/dispute.md, "A Mode B result binds only when every party signed the same version"; spec/dispute.md, "Story: Mode D award"; spec/dispute.md, "No Mode D award without a named arbitrator's adoption"; spec/dispute.md, "A demo dispute never reaches a signing or binding state"; spec/dispute.md, "Only eligible v1 dispute types between US parties can be filed"; spec/clause.md, "Story: Tick the options of a clause"
import type { MouseEvent } from "react";
import type { ScreenContext } from "../appContext.ts";
import { Eyebrow, Section, panel } from "../components.tsx";

const primaryLink =
  "inline-flex min-h-12 items-center justify-center rounded-btn border border-transparent bg-ink px-5 py-3 text-[15px] font-semibold text-white no-underline hover:bg-night-2";
const secondaryLink =
  "inline-flex min-h-12 items-center justify-center rounded-btn border border-line-2 bg-white px-5 py-3 text-[15px] font-semibold text-ink no-underline hover:bg-paper";

export function HomeScreen({ context }: { readonly context: ScreenContext }) {
  const { navigate } = context;
  const go =
    (path: string) =>
    (event: MouseEvent<HTMLAnchorElement>): void => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(path);
    };
  return (
    <>
      <section aria-label="Home" className={panel}>
        <Eyebrow>AI settlement as a first step</Eyebrow>
        <h1 className="font-display text-[40px] leading-[1.05] font-normal tracking-[-0.01em] sm:text-[52px]">Judicalink Settle</h1>
        <p className="max-w-[720px] text-[17px] leading-relaxed text-ink-2">
          Judicalink Settle is a way to try to settle a contract dispute with AI help first, before arbitration or court. Both sides&apos; cases
          are built in the same way.
        </p>
        <div className="flex flex-wrap gap-3">
          <a href="/demo" onClick={go("/demo")} className={primaryLink}>
            Try a demo
          </a>
          <a href="/clause" onClick={go("/clause")} className={secondaryLink}>
            Build a clause for your contract
          </a>
          <a href="/file" onClick={go("/file")} className={secondaryLink}>
            File a dispute
          </a>
        </div>
      </section>

      <Section label="Words used on this page" className={panel} title="Words used on this page">
        <dl className="grid gap-5 sm:grid-cols-2">
          <div>
            <dt className="font-semibold">Claimant</dt>
            <dd className="mt-1 text-ink-2">The side that files the dispute.</dd>
          </div>
          <div>
            <dt className="font-semibold">Respondent</dt>
            <dd className="mt-1 text-ink-2">The other side. The dispute is filed against it, and it is served notice so it can join.</dd>
          </div>
          <div>
            <dt className="font-semibold">Binding</dt>
            <dd className="mt-1 text-ink-2">Legally committed to the outcome.</dd>
          </div>
          <div>
            <dt className="font-semibold">Mode B</dt>
            <dd className="mt-1 text-ink-2">The proposal route: the platform proposes a settlement, and it binds only when every party signs the same version.</dd>
          </div>
          <div>
            <dt className="font-semibold">Mode D</dt>
            <dd className="mt-1 text-ink-2">The award route: a named arbitrator adopts an award. An award is the arbitrator&apos;s decision.</dd>
          </div>
          <div>
            <dt className="font-semibold">Arbitrator</dt>
            <dd className="mt-1 text-ink-2">In Mode D, the named human who adopts and signs the award.</dd>
          </div>
        </dl>
      </Section>

      <Section label="How a dispute runs" className={panel} title="How a dispute runs">
        <ol className="flex list-decimal flex-col gap-4 pl-6 text-ink-2 marker:font-semibold marker:text-ink">
          <li>
            <strong className="text-ink">File the dispute.</strong> The claimant files under a clause in the contract, or invites the other side
            to agree to the process.
          </li>
          <li>
            <strong className="text-ink">Join and pay.</strong> The respondent is served notice. It joins after acknowledging the notice and
            paying its share. The claimant also pays its share, and no AI run starts on a real dispute until the required shares are paid.
          </li>
          <li>
            <strong className="text-ink">Submit each side&apos;s case.</strong> Each side submits its documents and arguments. Some material goes
            on the shared record, and some can be confidential to the neutral step.
          </li>
          <li>
            <strong className="text-ink">Build both cases and propose a settlement.</strong> An advocate builds each side&apos;s case in the same
            way, and the neutral step drafts a proposal.
          </li>
          <li>
            <strong className="text-ink">Review by a person where required.</strong> Where the rules require human review, no proposal is
            delivered until a reviewer approves it. In Mode D, a draft is not delivered that way: it waits for the arbitrator to adopt it.
          </li>
          <li>
            <strong className="text-ink">Sign, or the step ends.</strong> In Mode B, every party must sign the same version for it to settle. If
            the deadline passes, or a party gives written notice that the step has failed, the dispute is released and each party is free to go
            to arbitration or court. Mode D ends differently, as explained below.
          </li>
        </ol>
        <p className="text-sm leading-relaxed text-ink-2">
          If the respondent does not join in a clause dispute, the step can go ahead without them after proper notice and the joining deadline.
          A Mode B proposal in that case binds nobody.
        </p>
      </Section>

      <Section label="What binds, and what does not" className={panel} title="What binds, and what does not">
        <ul className="flex list-disc flex-col gap-3 pl-6 text-ink-2">
          <li>
            <strong className="text-ink">Mode B:</strong> a proposal binds only when every party signs the same version. One signature alone does
            not bind it.
          </li>
          <li>
            <strong className="text-ink">Mode D:</strong> the parties do not make the outcome binding by signing the proposal. A named human
            arbitrator reviews the AI-drafted award, adopts it as their own, and signs it.
          </li>
          <li>
            <strong className="text-ink">Demo:</strong> a demo never binds anyone.
          </li>
        </ul>
      </Section>

      <Section label="Who this is for" className={panel} title="Who this is for">
        <ul className="flex list-disc flex-col gap-3 pl-6 text-ink-2">
          <li>Parties to a contract who are now in a dispute under it.</li>
          <li>People drafting a contract who want AI settlement as the first step if a dispute comes up.</li>
        </ul>
        <p className="text-sm leading-relaxed text-ink-2">Only eligible dispute types between US parties can be filed here.</p>
      </Section>

      <Section label="What this is not" className={panel} title="What this is not">
        <ul className="flex list-disc flex-col gap-3 pl-6 text-ink-2">
          <li>Judicalink Settle is not legal advice, and it does not represent either side.</li>
          <li>The clause wording offered here is a draft until a lawyer approves it.</li>
        </ul>
      </Section>
    </>
  );
}
