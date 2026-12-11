# AMIGA Voice AI — POC

Isolated proof of concept for one real WhatsApp Business voice call to the account owner. This directory does not import, modify, or deploy any AMIGA production repository or WhatsApp bridge.

## Hard safety boundary

- The repository contains only a SHA-256 fingerprint of the one approved destination, not the phone number itself.
- The approved destination is injected as a private runtime secret and must match that fingerprint.
- The API ignores arbitrary destinations and requires the approved number again as confirm_target.
- Calls require an admin bearer token and POC_CALL_ENABLED=true.
- Only one call can be active at a time.
- A hard connected-call timer hangs up after 90 seconds by default and can only be configured from 15 to 180 seconds.
- Secrets are accepted only through server environment variables and are never logged.
- The default deployment configuration keeps calling disabled.

## Architecture

OpenAI GPT-Live 1.1 establishes an outbound encrypted SIP call through Meta WhatsApp Business Calling:

controller -> OpenAI Live sideband and GPT-Live -> SIP TLS plus SDES-SRTP -> wa.meta.vc -> WhatsApp -> account owner

The sideband records ringing, answer, first audio, input transcript, close, usage, latency, and a structured summary. Meta lifecycle webhooks can be verified with the app secret. Meta Call Analytics remains the source of truth for the actual WhatsApp call cost.

## Required external setup

1. A WhatsApp Business Platform Cloud API number with Calling enabled. It cannot be a number still registered in the consumer or WhatsApp Business app.
2. Meta SIP Calling enabled for that number, using SDES-SRTP. Generate a Meta SIP password; the SIP username is the business phone number.
3. The account owner must grant Business Calling permission in the WhatsApp client. A business-initiated call must not be attempted before this permission exists.
4. A valid Meta payment method is required for production business-initiated calls. Do not add one without the account owner's explicit approval.
5. An OpenAI API key with access to gpt-live-1.1.

Meta Calling sandbox access is limited to eligible Tech Partners. Public test numbers can be checked in the Meta Get Started flow and calling must be explicitly enabled for them.

## Run

Copy .env.example to .env in a private runtime and populate the secrets. Keep POC_CALL_ENABLED=false until all external prerequisites and the account owner's permission are verified.

Install and test:

~~~sh
npm install
npm test
npm start
~~~

Health check:

~~~sh
curl http://localhost:3000/health
~~~

Start the single approved call only after enabling the gate:

~~~sh
curl -X POST http://localhost:3000/admin/calls \
  -H "Authorization: Bearer $POC_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"confirm_target\":\"$POC_ALLOWED_TARGET_E164\"}"
~~~

A successful session creation is not proof that the call connected. Treat the POC as successful only when the stored evidence shows transport.answered, assistant output audio, account-owner input transcript, and session.closed.

## Evidence and cost

GET /admin/calls/:id returns the evidence timeline, transcript fragments, session usage, and summary. GPT-Live active voice is calculated from final usage at the published rate of USD 0.05 per minute. Meta cost is intentionally null until the WABA Call Analytics COST metric is collected.

## Deployment

render.yaml defines an isolated Frankfurt free service but leaves all secrets unset and calling disabled. Deployment should happen only after the Meta app/number, SIP credentials, OpenAI key, and WhatsApp call permission are ready.
