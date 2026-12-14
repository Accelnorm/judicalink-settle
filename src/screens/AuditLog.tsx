import type { ScreenContext } from "../appContext.ts";
import { Section } from "../components.tsx";
import { describe } from "../helpers.tsx";

export function AuditLogScreen({ context }: { readonly context: ScreenContext }) {
  const { dispute } = context;
  if (dispute === undefined) return null;
  return (
    <>
          <Section label="Audit log" title="Audit log">
            {dispute.log.length === 0 ? (
              <p>Nothing has happened yet.</p>
            ) : (
              <ol className="list-decimal pl-6" data-testid="audit-log">
                {dispute.log.map((entry, index) => (
                  <li key={index}>{describe(entry)}</li>
                ))}
              </ol>
            )}
          </Section>
    </>
  );
}
