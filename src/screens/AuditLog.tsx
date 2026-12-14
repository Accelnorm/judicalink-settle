import type { ScreenContext } from "../appContext.ts";
import { describe } from "../helpers.tsx";

export function AuditLogScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute } = context;
  if (dispute === undefined) return null;
  return (
    <>
          <section aria-label="Audit log">
            <h2 className="text-lg font-semibold">Audit log</h2>
            {dispute.log.length === 0 ? (
              <p>Nothing has happened yet.</p>
            ) : (
              <ol className="list-decimal pl-6" data-testid="audit-log">
                {dispute.log.map((entry, index) => (
                  <li key={index}>{describe(entry)}</li>
                ))}
              </ol>
            )}
          </section>
    </>
  );
}
