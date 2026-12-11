# AI providers: what may run on customer data

A provider may see customer data only once its data terms are confirmed
(zero retention, no training; ticket 28) and its requests are set to
process in the US only (design doc §11). Until then it runs only on the
ready-made demo disputes, which hold no customer data. Confirming the terms
is a person's act, the operator's; the platform cannot do it.

## Story: Switch a provider on for customer data

> As the operator, I want a provider to stay off for uploads and real
> disputes until its data terms are confirmed and its processing is US-only,
> so that no customer document reaches a provider on terms we never checked.

### The operator records a provider's confirmed terms and US-only processing

```quint
import submissions.* from "./submissions"
import models.* from "./models"
type Status = { termsConfirmed: bool, usOnly: bool, uploadsOn: bool, realOn: bool }
type Providers = { claude: Status, gemini: Status }
pure val off: Status = { termsConfirmed: false, usOnly: false, uploadsOn: false, realOn: false }
pure val initial: Providers = { claude: off, gemini: off }
pure def statusOf(p: Provider, s: Providers): Status = if (p == Claude) s.claude else s.gemini
pure def withStatus(p: Provider, s: Providers, t: Status): Providers = if (p == Claude) { ...s, claude: t } else { ...s, gemini: t }
pure def cleared(t: Status): bool = t.termsConfirmed and t.usOnly
pure def canConfirmTerms(s: Providers, by: Actor): bool = by == Operator
pure def confirmTerms(s: Providers, by: Actor, p: Provider): Providers = withStatus(p, s, { ...statusOf(p, s), termsConfirmed: true })
pure def canSetUsOnly(s: Providers, by: Actor): bool = by == Operator
pure def setUsOnly(s: Providers, by: Actor, p: Provider): Providers = withStatus(p, s, { ...statusOf(p, s), usOnly: true })
```

### Uploads stay off for a provider until its data terms are confirmed and processing is US-only

Ticket 04: a visitor's own documents are customer data, even in demo mode.

```quint
pure def canSwitchUploadsOn(s: Providers, by: Actor, p: Provider): bool = by == Operator and cleared(statusOf(p, s))
pure def switchUploadsOn(s: Providers, by: Actor, p: Provider): Providers = withStatus(p, s, { ...statusOf(p, s), uploadsOn: true })
pure def uploadsCleared(t: Status): bool = t.uploadsOn implies cleared(t)
pure def alwaysUploadsOnlyWhenCleared(s: Providers): bool = uploadsCleared(s.claude) and uploadsCleared(s.gemini)
pure def sometimesUploadsOn(s: Providers): bool = s.claude.uploadsOn or s.gemini.uploadsOn
```

### A provider stays off for real disputes until its data terms are confirmed

Ticket 15 says this of Gemini; it holds of Claude too (ticket 28).

```quint
pure def canSwitchRealOn(s: Providers, by: Actor, p: Provider): bool = by == Operator and cleared(statusOf(p, s))
pure def switchRealOn(s: Providers, by: Actor, p: Provider): Providers = withStatus(p, s, { ...statusOf(p, s), realOn: true })
pure def realCleared(t: Status): bool = t.realOn implies cleared(t)
pure def alwaysRealOnlyWhenCleared(s: Providers): bool = realCleared(s.claude) and realCleared(s.gemini)
pure def sometimesGeminiOnForReal(s: Providers): bool = s.gemini.realOn
```

### Switching off is always possible

```quint
pure def canSwitchOff(s: Providers, by: Actor): bool = by == Operator
pure def switchOff(s: Providers, by: Actor, p: Provider): Providers = withStatus(p, s, { ...statusOf(p, s), uploadsOn: false, realOn: false })
```
