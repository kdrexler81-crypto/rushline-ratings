// functions/accountDeletionHelpers.js
// Server-side helper for `notifyAdminAccountDeletion` v2 callable.
// Sends a one-time Resend notification to admins when a user self-deletes so
// deletion can be propagated to MailerLite and Jotform exports without storing
// deleted minor PII in Firestore.

const { HttpsError } = require("firebase-functions/v2/https");
const {
  escapeHtml,
  sanitizeEmailSubject,
  validateEmailInput,
} = require("./securityHelpers");

const DEFAULT_ADMIN_ALERT_EMAIL = "info@dnaflagfootball.com";
const ALLOWED_DELETION_ROLES = ["athlete", "parent", "scout", "unknown"];
const ALLOWED_DELETION_SCOPES = ["full_account", "profile_only"];

function normalizeDeletionRole(rawRole) {
  const clean = typeof rawRole === "string" ? rawRole.trim().toLowerCase() : "";
  if (clean === "recruiter") return "scout";
  return ALLOWED_DELETION_ROLES.includes(clean) ? clean : "unknown";
}

function normalizeDeletionScope(rawScope) {
  const clean = typeof rawScope === "string" ? rawScope.trim().toLowerCase() : "";
  return ALLOWED_DELETION_SCOPES.includes(clean) ? clean : "full_account";
}

function buildAdminDeletionAlertEmailPayload({
  to,
  accountEmail,
  role,
  scope,
  wasVerified,
  timestampIso,
}) {
  const recipient = validateEmailInput(to) || DEFAULT_ADMIN_ALERT_EMAIL;
  const cleanRole = normalizeDeletionRole(role);
  const cleanScope = normalizeDeletionScope(scope);
  const scopeLabel = cleanScope === "profile_only" ? "Profile Only" : "Full Account";
  const verifiedLabel = wasVerified === true ? "Yes" : "No";
  const cleanAccountEmail =
    typeof accountEmail === "string" && accountEmail.trim()
      ? accountEmail.trim().toLowerCase().slice(0, 254)
      : "(unavailable)";
  const cleanTimestamp =
    typeof timestampIso === "string" && timestampIso.trim()
      ? timestampIso.trim().slice(0, 64)
      : new Date().toISOString();

  const subject = sanitizeEmailSubject(
    `[RushLine] Self-Deletion Alert — ${scopeLabel} (${cleanRole})`
  );

  const safeEmail = escapeHtml(cleanAccountEmail);
  const safeRole = escapeHtml(cleanRole);
  const safeScope = escapeHtml(scopeLabel);
  const safeVerified = escapeHtml(verifiedLabel);
  const safeTimestamp = escapeHtml(cleanTimestamp);

  const html = `<!doctype html>
<html lang="en">
  <body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0A192F;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 560px; background-color: #FFFFFF; border: 1px solid #cbd5e1; border-radius: 16px; overflow: hidden;">
            <tr>
              <td style="background-color: #0A192F; padding: 20px 26px; border-bottom: 3px solid #00E5FF;">
                <p style="margin: 0 0 4px 0; font-size: 11px; font-weight: 700; letter-spacing: 0.12em; color: #00E5FF; text-transform: uppercase;">RushLine Admin Alert</p>
                <h1 style="margin: 0; font-size: 19px; line-height: 1.3; font-weight: 700; color: #FFFFFF;">User Self-Deletion Parity Notice</h1>
              </td>
            </tr>
            <tr>
              <td style="padding: 24px 26px; background-color: #FFFFFF;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin: 0 0 18px 0; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #f8fafc;">
                  <tr>
                    <td style="padding: 14px 18px; font-size: 13px; line-height: 1.7; color: #0A192F;">
                      <div><strong>Account Email:</strong> ${safeEmail}</div>
                      <div><strong>Role:</strong> ${safeRole}</div>
                      <div><strong>Deletion Scope:</strong> ${safeScope}</div>
                      <div><strong>Verified Status:</strong> ${safeVerified}</div>
                      <div><strong>Timestamp (UTC):</strong> ${safeTimestamp}</div>
                    </td>
                  </tr>
                </table>
                <p style="margin: 0; font-size: 13px; line-height: 1.6; color: #334155;">
                  <strong>Action needed:</strong> Remove this email from MailerLite and Jotform exports if present.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    "RushLine Self-Deletion Parity Notice",
    "",
    `Account Email: ${cleanAccountEmail}`,
    `Role: ${cleanRole}`,
    `Deletion Scope: ${scopeLabel}`,
    `Verified Status: ${verifiedLabel}`,
    `Timestamp (UTC): ${cleanTimestamp}`,
    "",
    "Action needed: Remove this email from MailerLite and Jotform exports if present.",
  ].join("\n");

  return {
    from: "RushLine Ratings <noreply@rushlineratings.com>",
    to: [recipient],
    reply_to: "support@rushlineratings.com",
    subject,
    html,
    text,
  };
}

/**
 * Execute `notifyAdminAccountDeletion`:
 * - Strictly requires `request.auth != null`
 * - Derives `uid` and `email` strictly from verified Firebase Auth token (never client payload)
 * - Writes ZERO PII to Firestore
 * - Fails gracefully (`{ notified: false }`) if Resend is unconfigured or errors
 */
async function executeNotifyAdminAccountDeletion({
  request,
  resendApiKey = "",
  adminAlertEmail = process.env.ADMIN_ALERT_EMAIL || DEFAULT_ADMIN_ALERT_EMAIL,
  fetchFn = fetch,
  nowFn = Date.now,
  logger = null,
} = {}) {
  if (!request?.auth?.uid) {
    throw new HttpsError("unauthenticated", "Authentication required.");
  }

  const data = request.data && typeof request.data === "object" ? request.data : {};
  const tokenEmail =
    typeof request.auth.token?.email === "string"
      ? request.auth.token.email.trim().toLowerCase()
      : "";
  const role = normalizeDeletionRole(data.role);
  const scope = normalizeDeletionScope(data.scope);
  const wasVerified = data.wasVerified === true;
  const timestampIso = new Date(nowFn()).toISOString();

  const cleanKey = typeof resendApiKey === "string" ? resendApiKey.trim() : "";
  if (!cleanKey) {
    logger?.warn?.("notifyAdminAccountDeletion skipped: RESEND_API_KEY not configured", {
      role,
      scope,
    });
    return { notified: false };
  }

  const payload = buildAdminDeletionAlertEmailPayload({
    to: adminAlertEmail,
    accountEmail: tokenEmail,
    role,
    scope,
    wasVerified,
    timestampIso,
  });

  try {
    const upstream = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cleanKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });

    if (!upstream?.ok) {
      logger?.warn?.("notifyAdminAccountDeletion Resend delivery returned non-2xx", {
        status: upstream?.status || 0,
        role,
        scope,
      });
      return { notified: false };
    }

    logger?.info?.("notifyAdminAccountDeletion sent", { role, scope });
    return { notified: true };
  } catch (err) {
    logger?.warn?.("notifyAdminAccountDeletion Resend delivery failed", {
      name: err?.name || "Error",
      role,
      scope,
    });
    return { notified: false };
  }
}

module.exports = {
  DEFAULT_ADMIN_ALERT_EMAIL,
  ALLOWED_DELETION_ROLES,
  ALLOWED_DELETION_SCOPES,
  normalizeDeletionRole,
  normalizeDeletionScope,
  buildAdminDeletionAlertEmailPayload,
  executeNotifyAdminAccountDeletion,
};
