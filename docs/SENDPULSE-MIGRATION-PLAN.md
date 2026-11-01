# Migrate transactional email from Resend to SendPulse (SMTP relay)

## Context

All transactional email (welcome/verification, password reset, session match/cancel/reminder, no-show, community mentions, admin mail, internal ops notices) currently goes through Resend. We're switching to SendPulse, using SendPulse's **SMTP relay** (not its REST API), and SendPulse should become the new **default** provider — Resend stays in the codebase as a one-env-var rollback (`EMAIL_PROVIDER=resend`), not removed.

The codebase already has a provider-abstraction layer built for exactly this swap (`docs/REFACTOR-PLAN.md`, Phase 2): all 8 `send*Email.ts` functions and `opsNotify.ts` only ever call `sendEmail()` from `lib/providers/email`, never the vendor SDK directly, and template construction (`lib/email/*Templates.ts`) is fully vendor-agnostic. So this migration is additive: one new adapter + a default-provider flip. No sender or template code changes.

The user asked about using a SendPulse MCP server (`https://mcp.sendpulse.com/mcp`) — it isn't connected in this session (that requires a user-side `claude mcp add`), so it's **not** a blocker for implementation; it's noted below as an optional tool for confirming exact SMTP details before the real-send smoke test. Code is written against SendPulse's documented SMTP relay conventions (`smtp-pulse.com`, ports 2525/587/465), fully env-driven so a wrong default is a config change, not a code change.

## New files

### `lib/sendpulse.ts` — thin SMTP client singleton (mirrors `lib/resend.ts`)

```ts
import nodemailer, { type Transporter } from "nodemailer";

let transporter: Transporter | null = null;

/**
 * SendPulse SMTP relay transporter. Host/port/secure below follow SendPulse's
 * documented SMTP relay (smtp-pulse.com, ports 2525/587/465) — confirm the
 * exact values for your account in the SendPulse dashboard (SMTP tab) before
 * relying on the defaults in production.
 */
export function getSendpulseTransport(): Transporter | null {
  const user = process.env.SENDPULSE_SMTP_USER;
  const password = process.env.SENDPULSE_SMTP_PASSWORD;
  if (!user || !password) return null;

  if (!transporter) {
    const port = Number(process.env.SENDPULSE_SMTP_PORT ?? "2525");
    const secure =
      process.env.SENDPULSE_SMTP_SECURE === "true" ||
      (process.env.SENDPULSE_SMTP_SECURE === undefined && port === 465);

    transporter = nodemailer.createTransport({
      host: process.env.SENDPULSE_SMTP_HOST || "smtp-pulse.com",
      port,
      secure,
      auth: { user, pass: password },
    });
  }
  return transporter;
}

export function getSendpulseFromEmail(): string {
  return process.env.SENDPULSE_FROM_EMAIL || "Refocus <hello@refocus.co.in>";
}

export function isSendpulseConfigured(): boolean {
  return !!process.env.SENDPULSE_SMTP_USER && !!process.env.SENDPULSE_SMTP_PASSWORD;
}
```

- Memoization/`isConfigured()` shape mirrors `lib/resend.ts` exactly for symmetry.
- Port 465 defaults to implicit TLS; 2525/587 default to non-secure (STARTTLS, negotiated by nodemailer) unless `SENDPULSE_SMTP_SECURE` is set explicitly.

### `lib/providers/email/sendpulse.ts` — adapter implementing `EmailProvider`

```ts
import { getSendpulseFromEmail, getSendpulseTransport, isSendpulseConfigured } from "@/lib/sendpulse";
import type { EmailProvider } from "./types";

/**
 * SendPulse adapter (SMTP relay via nodemailer; see lib/sendpulse). SendPulse's
 * SMTP relay has no Resend-style sandbox/test-mode restriction, so sends here
 * never report `sandbox: true` — every rejection (auth, quota, invalid
 * recipient, connection) is a genuine failure, reported as a plain error.
 */
export const sendpulseEmailProvider: EmailProvider = {
  id: "sendpulse",
  isConfigured: isSendpulseConfigured,
  async send({ to, subject, html, text, replyTo }) {
    const transport = getSendpulseTransport();
    if (!transport) {
      return {
        ok: false,
        error: new Error("SENDPULSE_SMTP_USER / SENDPULSE_SMTP_PASSWORD not set"),
        sandbox: false,
      };
    }

    const reply = replyTo?.trim();
    try {
      const info = await transport.sendMail({
        from: getSendpulseFromEmail(),
        to,
        ...(reply ? { replyTo: reply } : {}),
        subject,
        html,
        text,
      });
      if (Array.isArray(info?.rejected) && info.rejected.length > 0 && !info.accepted?.length) {
        return {
          ok: false,
          error: new Error(`rejected by SMTP relay: ${info.rejected.join(", ")}`),
          sandbox: false,
        };
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, error, sandbox: false };
    }
  },
};
```

**Why `sandbox` is always `false`**: Resend's `sandbox: true` exists to soften one specific, recoverable failure ("test API key, can only deliver to your own address") into a `warn` instead of an `error`. SendPulse's SMTP relay has no equivalent known-safe failure class — a rejection is either a transport-level nodemailer throw or an SMTP-level per-recipient rejection, both genuine failures — so `sendEmail()`'s sandbox-warning branch simply never fires for this provider, and everything goes through `console.error`, correctly.

## Modified files

**`lib/providers/email/types.ts`**
```ts
export type EmailProviderId = "resend" | "sendpulse";
export const EMAIL_PROVIDER_IDS: readonly EmailProviderId[] = ["sendpulse", "resend"];
```

**`lib/providers/email/index.ts`** — register the adapter, flip the default:
```ts
import { resendEmailProvider } from "./resend";
import { sendpulseEmailProvider } from "./sendpulse";
// ...
const PROVIDERS: Record<EmailProviderId, EmailProvider> = {
  resend: resendEmailProvider,
  sendpulse: sendpulseEmailProvider,
};

/** EMAIL_PROVIDER env var, default "sendpulse". Set EMAIL_PROVIDER=resend to roll back. */
export function getEmailProvider(): EmailProvider {
  const configured = process.env.EMAIL_PROVIDER?.trim();
  const id = (EMAIL_PROVIDER_IDS as readonly string[]).includes(configured ?? "")
    ? (configured as EmailProviderId)
    : "sendpulse";
  return PROVIDERS[id];
}
```
(`isEmailConfigured`, `SendEmailResult`, `sendEmail` are unchanged — already provider-agnostic.)

**`package.json`**
- `dependencies`: add `"nodemailer": "^7.0.7"` — this version satisfies the optional peer ranges `next-auth` and `@auth/mongodb-adapter` already declare for nodemailer (currently unresolved/not installed), so adding it as a real dependency also clears those peer warnings.
- `devDependencies`: add `"@types/nodemailer": "^8.0.2"` (nodemailer ships without bundled types).
- Run `npm install` after editing.

**`.env.example`** — add a SendPulse block, keep Resend's as the rollback override:
```
# Email provider selection — "sendpulse" (default) or "resend" (rollback override)
# EMAIL_PROVIDER=sendpulse

# SendPulse SMTP relay (default transactional email provider)
# Confirm exact host/port/secure for your account in the SendPulse dashboard (SMTP tab).
SENDPULSE_SMTP_HOST=smtp-pulse.com
SENDPULSE_SMTP_PORT=2525
# SENDPULSE_SMTP_SECURE=false   # "true" for port 465 (implicit TLS); leave unset for 2525/587
SENDPULSE_SMTP_USER=
SENDPULSE_SMTP_PASSWORD=
SENDPULSE_FROM_EMAIL=Refocus <hello@refocus.co.in>

# Resend (rollback override — set EMAIL_PROVIDER=resend to use)
RESEND_API_KEY=re_xxxxxxxx
RESEND_FROM_EMAIL=Refocus <hello@refocus.co.in>
```

## Test changes

### `__tests__/contract/emailProvider.test.ts`

Add a `sendpulse` mock + harness (mocking `@/lib/sendpulse`, same pattern as the existing `@/lib/resend` mock — not mocking `nodemailer` directly, to avoid its CJS/ESM interop noise in mocks):
```ts
const sendpulseSend = vi.fn();
vi.mock("@/lib/sendpulse", () => ({
  getSendpulseTransport: vi.fn(() => ({ sendMail: sendpulseSend })),
  getSendpulseFromEmail: vi.fn(() => "Refocus <hello@refocus.co.in>"),
  isSendpulseConfigured: vi.fn(() => true),
}));
import { isSendpulseConfigured } from "@/lib/sendpulse";
import { sendpulseEmailProvider } from "@/lib/providers/email/sendpulse";

function sendpulseHarness(): EmailAdapterHarness {
  const delivered: Array<Record<string, unknown>> = [];
  let failWith: string | null = null;
  sendpulseSend.mockReset();
  sendpulseSend.mockImplementation(async (msg: Record<string, unknown>) => {
    if (failWith) {
      const message = failWith;
      failWith = null;
      throw new Error(message);
    }
    delivered.push(msg);
    return { messageId: "<e1@smtp-pulse.com>", accepted: [msg.to], rejected: [] };
  });
  return { provider: sendpulseEmailProvider, delivered: () => delivered, failNext: (m) => (failWith = m) };
}

runEmailProviderContract("sendpulse", sendpulseHarness);
```

Add a `sendpulse adapter specifics` block (parallel to the existing `resend adapter specifics`) asserting from-address and the always-`sandbox: false` invariant.

Split the existing `describe("sendEmail", ...)` block into two: one exercising the **default** provider (no `EMAIL_PROVIDER` set → must resolve to `sendpulse`, including for unknown values), and one exercising the **explicit rollback** (`EMAIL_PROVIDER=resend` → must resolve to `resend`, keeping the existing sandbox-warning-vs-error assertions). Both wrap `process.env.EMAIL_PROVIDER` save/restore in `beforeEach`/`afterEach` so tests don't leak env state into each other.

### `__tests__/lib/emailSenders.characterisation.test.ts`

**Pin `process.env.EMAIL_PROVIDER = "resend"` in `beforeEach`** (restored in `afterEach`) rather than switching this suite's mocks to SendPulse/nodemailer.

Why: this suite's job (per its own header comment) is pinning *what users receive* — subject/HTML/text produced by the template builders — which is fully determined before `sendEmail()` ever dispatches to a provider, so it's provider-agnostic by construction. Wire-level SendPulse behavior (configured-check, reply-to, failure mapping, no-sandbox) is already covered by the extended contract test above. Pinning to Resend here also means this suite doubles as regression coverage that the `EMAIL_PROVIDER=resend` rollback path keeps working for all 11 sender/template variants — valuable precisely because it's the rollback path for a cutover. Minimal diff (two lines) vs. a full mock rewrite.

Also extend the file's header comment to note the pin and why, referencing the new contract-test coverage.

**Snapshot file**: expect **zero diff**. Snapshots only capture `{ subject, text }`, produced entirely by template builders untouched by this change. Do not run `vitest run -u` preemptively — if a diff does appear, treat it as a bug to investigate, not something to accept.

## Verification (no real credentials needed)

1. `npx tsc --noEmit` — clean (confirms `@types/nodemailer` resolves, new files satisfy `EmailProvider`).
2. `npx vitest run` — clean:
   - Contract test passes for `fake`, `resend`, and the new `sendpulse` harness.
   - Provider-selection tests confirm new default + `EMAIL_PROVIDER=resend` rollback both resolve correctly.
   - Characterisation suite passes with **zero snapshot diff**.
3. `npm run lint` — clean.

This proves the logic end-to-end against mocks; it does not prove SendPulse's real SMTP relay accepts the actual host/port/credentials.

## Manual step before calling this "done" (needs real credentials — outside this session)

1. Get real SMTP credentials + confirm host/port/secure from the SendPulse dashboard (optionally via the SendPulse MCP server once connected with `claude mcp add`) — the coded defaults (`smtp-pulse.com:2525`) are a starting point, not a guarantee.
2. Set `SENDPULSE_SMTP_USER`, `SENDPULSE_SMTP_PASSWORD`, `SENDPULSE_FROM_EMAIL` in `.env.local`.
3. Run locally (`npm run dev`), trigger a real send (e.g. sign up with your own address to get the welcome/verification email, or use "forgot password"), and confirm: it arrives (check spam), `From` matches, links/images render, and the SendPulse dashboard shows it as sent.
4. Sanity-check the rollback once: temporarily set `EMAIL_PROVIDER=resend`, repeat the real send, confirm it still arrives via Resend, then unset.

## Rollback / safety

This touches account-verification, password-reset, and session-notification sends — deliverability-sensitive, not a routine refactor. "Done safely" = tests green + the manual real-send smoke test passed before any production traffic depends on it.

Rollback is a **single env var** (`EMAIL_PROVIDER=resend`) since `getEmailProvider()` is the only place that reads it — no code revert needed. Keep `RESEND_API_KEY`/`RESEND_FROM_EMAIL` valid in production for a soak period after cutover (don't deactivate the Resend account immediately) so the rollback is actually a one-line flip, not a scramble to restore credentials under pressure. Remove Resend credentials only after SendPulse has proven reliable in production for a while.

## Critical files

- `lib/sendpulse.ts` (new)
- `lib/providers/email/sendpulse.ts` (new)
- `lib/providers/email/index.ts`
- `lib/providers/email/types.ts`
- `__tests__/contract/emailProvider.test.ts`
- `__tests__/lib/emailSenders.characterisation.test.ts`
- `package.json`
- `.env.example`
