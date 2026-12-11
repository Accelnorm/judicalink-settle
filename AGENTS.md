Product request: 1/ AI legal settlement

AI does more research than any lawyer could, so it can build the full defense and the full offense, and then settle. I would love for every contract I write to make AI settlement the first line of defense, before arbitration and before court. That will improve the entire economy, except maybe the number of legal billable hours. Once this AI is developed, I will write into my term sheets with entrepreneurs that the first line of defense in a dispute will be to ask AI to create a fair settlement. (Tim Draper, 2026-12-08)

Three weeks before, Draper had the following idea: "AI mediation: One AI system does the work for both sides of a legal case and comes up with the settlement."

<!-- vibestack:start -->
# Operating procedure for agents

Each application starts at `spec/index.md`: its stories, the rules each story
needs, and their Quint model. `gen/` is derived from it. `vibestack check`
detects; you translate: story -> rule, rule -> Quint, changed Quint -> prose,
counterexample -> rule. After any change to `spec/` or `src/`, run
`vibestack check` and fix the first `✗` it names until it says `next: all green`,
or until all that is left is the user's review items or unproved obligations.

## Working on a task

- Open with the user's goal and the smallest change that meets it, and go on
  without waiting. If the evidence rules the change out, show it and stop.
- Proceed on reversible work. Give your real judgment; "no" is an answer.

## Hard rules

- Never weaken, delete or rename a rule (`always`, `step`, `sometimes`,
  `leadsTo`, `law`) or a test just to make a check pass. When the user's
  request contradicts a rule, change the rule's prose and its Quint together
  and tell the user which rule changed and why.
- Logic belongs in the spec as a `pure def`. Hand-write source code only for
  what touches the outside world or what Quint cannot express.
- Run `vibestack accept` automatically only when the user explicitly asked to
  change a feature or how it works and the new or changed stories and rules
  accurately reflect that request; do not auto-accept changes made beyond or
  separate from the user's request, changes that might not be clear to the
  user, or `vibestack accept unproved` (always the user's call).
- Never edit `gen/`, `.spec-cache/`, `.studio/` or `spec/lock.json`, and add no
  extra Markdown documents: put what you learn in the spec or a test.
- Fix the root cause, not the symptom.

## The stack

This repository targets `specs-only` using Quint model checking and Dafny proofs.
See `SPEC.md` for specification and configuration details.

## Tests

- Cite the story heading each test verifies (e.g. `spec/index.md, "Story: ..."`).
- Prefer real local execution; fake only external services that cost money or
  cannot be reset locally, at the boundary.

## Definition of done

`vibestack check` is green (or only user acceptance remains), and at the end of
the run always read out any new, changed, or removed stories, rules, or
contracts with an explanation — whether you accepted them or not. Run
`vibestack accept` when the user explicitly asked to change a feature or how it
works and the rules accurately reflect their requested change; if changes go
beyond or sit separate from what they asked, or might not be clear to them (or
if unproved obligations need `vibestack accept unproved`), do not auto-accept —
explain the changes and prompt the user to accept to finish. Skills in
`.agents/skills/` (`prove`, `remote`, `branches`) load when their work comes up.
<!-- vibestack:end -->
