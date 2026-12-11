// spec/dispute.md, "The audit log is append-only"; spec/dispute.md, "Release and settlement record the close date"
// What Bombadil checks on every state it reaches while it clicks, types, scrolls and reloads the page (SPEC.md,
// "Exploring the page"): its default properties, and that the page never shows a dispute's audit log shrinking or a
// closed dispute reopening.
import { always, next, now } from "@antithesishq/bombadil";
import { extract } from "@antithesishq/bombadil/browser";
export * from "@antithesishq/bombadil/browser/defaults";

const shown = extract(({ document }) => ({
  id: document.querySelector('[data-testid="dispute-id"]')?.textContent ?? null,
  entries: document.querySelectorAll('[data-testid="audit-log"] li').length,
  stage: document.querySelector('[data-testid="stage"]')?.textContent ?? null,
}));

/** While the page shows the same dispute, its audit log never has fewer entries than it had. */
export const auditLogNeverShrinks = always(now(() => {
  const before = shown.current;
  return next(() => {
    const after = shown.current;
    return after.id !== before.id || after.stage === null || before.stage === null || after.entries >= before.entries;
  });
}));

/** While the page shows the same dispute, once it is closed it stays closed. */
export const closedStaysClosed = always(now(() => {
  const before = shown.current;
  return next(() => {
    const after = shown.current;
    return after.id !== before.id || before.stage !== "closed" || after.stage === null || after.stage === "closed";
  });
}));
