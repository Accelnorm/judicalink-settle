#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CODE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${CODE_DIR}"

if [[ -f "${CODE_DIR}/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${CODE_DIR}/.env"
  set +a
fi

status_model="off (missing key)"
if [[ -n "${OPENROUTER_API_KEY:-}" ]]; then
  export LIVE_MODEL_PROVIDER="${LIVE_MODEL_PROVIDER:-openrouter}"
  status_model="ON (${LIVE_MODEL_PROVIDER})"
fi

status_email="off (missing key)"
if [[ -n "${RESEND_API_KEY:-}" ]]; then
  export LIVE_EMAIL_PROVIDER="${LIVE_EMAIL_PROVIDER:-resend}"
  status_email="ON (${LIVE_EMAIL_PROVIDER})"
fi

status_payment="off (missing key)"
if [[ -n "${STRIPE_SECRET_KEY:-}" ]]; then
  export LIVE_PAYMENT_PROVIDER="${LIVE_PAYMENT_PROVIDER:-stripe}"
  status_payment="ON (${LIVE_PAYMENT_PROVIDER})"
fi

status_citations="off (missing key)"
if [[ -n "${COURTLISTENER_API_TOKEN:-}" ]]; then
  export LIVE_CITATIONS_PROVIDER="${LIVE_CITATIONS_PROVIDER:-courtlistener}"
  status_citations="ON (${LIVE_CITATIONS_PROVIDER})"
fi

cat <<EOF
================================================
 JudicaLink Live Dev Providers
 - Models (OpenRouter):       ${status_model}
 - Email (Resend):            ${status_email}
 - Payments (Stripe):         ${status_payment}
 - Citations (CourtListener): ${status_citations}
================================================
EOF

export ALCHEMY_FAST_DISTILLED=1
exec pnpm exec alchemy dev
