// functions/clinicDispatchHelpers.js
// Server-side helpers for admin-only clinic access code dispatch via Resend
// with non-blocking MailerLite clinic group synchronization.
//
// Privacy invariants:
// - Never log plaintext RL-XXXX-XXXX access codes or minor/parent emails.
// - Never echo plaintext access codes or emails inside returned error strings or auditLogs.

const crypto = require("node:crypto");
const { HttpsError } = require("firebase-functions/v2/https");
const {
  assertAdmin,
  escapeHtml,
  sanitizeEmailSubject,
  sanitizeOptionalString,
  validateEmailInput,
} = require("./securityHelpers");

const CLINIC_DISPATCH_MAX_ROWS = 200;
const CLINIC_DISPATCH_CONCURRENCY = 1; // Strictly sequential to stay under Resend's 2 req/sec limit
const RESEND_RATE_LIMIT_DELAY_MS = 600; // ~600ms between consecutive Resend requests (< 2 req/s)
const RESEND_MAX_429_ATTEMPTS = 3; // Up to 3 attempts with exponential backoff on HTTP 429
const RESEND_RETRY_BASE_DELAY_MS = 1000; // 1s -> 2s exponential backoff
const CLINIC_ACCESS_CODE_REGEX = /^RL-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const SAFE_PLAYER_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;

const REDACT_CODE_RE = /\bRL-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}\b/gi;
const REDACT_EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

const MAILERLITE_BLOCKED_STATUSES = new Set(["unsubscribed", "bounced", "junk", "unconfirmed"]);

const defaultSleep = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, Math.max(0, Number(ms) || 0));
  });

function sha256Hex(value) {
  return crypto
    .createHash("sha256")
    .update(String(value ?? ""), "utf8")
    .digest("hex");
}

function buildDispatchTrackingDocId({ clinicCohortId = "", playerId = "", athleteName = "" } = {}) {
  const cohortScope = String(clinicCohortId || "default").trim().toLowerCase() || "default";
  const cleanPlayerId =
    typeof playerId === "string" && SAFE_PLAYER_ID_REGEX.test(playerId.trim())
      ? playerId.trim()
      : "";
  const actorScope = cleanPlayerId
    ? `player:${cleanPlayerId}`
    : `athlete:${String(athleteName || "").trim().toLowerCase()}`;
  return sha256Hex(`${cohortScope}|${actorScope}`);
}

/**
 * Defense-in-depth redaction for any error string or log message so plaintext
 * RL-XXXX-XXXX access codes and email addresses can never leak.
 */
function redactSensitiveText(raw) {
  return String(raw ?? "")
    .replace(REDACT_CODE_RE, "[REDACTED_CODE]")
    .replace(REDACT_EMAIL_RE, "[REDACTED_EMAIL]")
    .trim();
}

/**
 * Validate and normalize a single clinic dispatch row.
 * Never echoes raw access codes or email addresses in error messages.
 */
function validateDispatchRow(row, fallbackIndex = 0) {
  const resolvedIndex =
    row &&
    typeof row === "object" &&
    Number.isInteger(row.rowIndex) &&
    row.rowIndex >= 0
      ? row.rowIndex
      : fallbackIndex;

  if (!row || typeof row !== "object" || Array.isArray(row)) {
    return {
      valid: false,
      rowIndex: resolvedIndex,
      error: "Invalid row payload.",
    };
  }

  const rawName = typeof row.athleteName === "string" ? row.athleteName : "";
  const athleteName = rawName.replace(/[\r\n]+/g, " ").trim().slice(0, 120);
  if (!athleteName) {
    return {
      valid: false,
      rowIndex: resolvedIndex,
      error: "Missing athlete name.",
    };
  }

  let parentEmail = "";
  const rawParentEmail =
    row.parentEmail !== undefined && row.parentEmail !== null
      ? String(row.parentEmail).trim()
      : "";
  if (rawParentEmail !== "") {
    const normalizedParentEmail = validateEmailInput(rawParentEmail);
    if (!normalizedParentEmail) {
      return {
        valid: false,
        rowIndex: resolvedIndex,
        error: "Invalid parent email format.",
      };
    }
    parentEmail = normalizedParentEmail;
  }

  let athleteEmail = "";
  const rawAthleteEmail =
    row.athleteEmail !== undefined && row.athleteEmail !== null
      ? String(row.athleteEmail).trim()
      : "";
  if (rawAthleteEmail !== "") {
    const normalizedAthleteEmail = validateEmailInput(rawAthleteEmail);
    if (!normalizedAthleteEmail) {
      return {
        valid: false,
        rowIndex: resolvedIndex,
        error: "Invalid athlete email format.",
      };
    }
    athleteEmail = normalizedAthleteEmail;
  }

  if (!parentEmail && !athleteEmail) {
    return {
      valid: false,
      rowIndex: resolvedIndex,
      error: "Missing both parent email and athlete email.",
    };
  }

  const rawCode = typeof row.accessCode === "string" ? row.accessCode.trim().toUpperCase() : "";
  if (!CLINIC_ACCESS_CODE_REGEX.test(rawCode)) {
    return {
      valid: false,
      rowIndex: resolvedIndex,
      error: "Invalid access code format. Expected RL-XXXX-XXXX.",
    };
  }

  const rawClinicDate =
    typeof row.clinicDate === "string"
      ? row.clinicDate.replace(/[\r\n]+/g, " ").trim().slice(0, 32)
      : "";

  const playerId =
    typeof row.playerId === "string" && SAFE_PLAYER_ID_REGEX.test(row.playerId.trim())
      ? row.playerId.trim()
      : "";

  return {
    valid: true,
    rowIndex: resolvedIndex,
    playerId,
    athleteName,
    parentEmail,
    athleteEmail,
    accessCode: rawCode,
    clinicDate: rawClinicDate,
  };
}

/**
 * Build a clean, plain-English coach-to-parent transactional email payload for Resend
 * (Midnight Navy #0A192F, Crisp White #FFFFFF, Electric Cyan #00E5FF, Inter font, zero marketing fluff).
 */
function buildClinicAccessCodeEmailPayload({
  to,
  athleteName,
  accessCode,
  clinicDate = "",
  recipientRole = "parent",
}) {
  const normalizedTo = validateEmailInput(to);
  if (!normalizedTo) {
    throw new HttpsError("invalid-argument", "Invalid recipient email address.");
  }

  const normalizedCode = typeof accessCode === "string" ? accessCode.trim().toUpperCase() : "";
  if (!CLINIC_ACCESS_CODE_REGEX.test(normalizedCode)) {
    throw new HttpsError("invalid-argument", "Invalid access code format. Expected RL-XXXX-XXXX.");
  }

  const cleanAthleteName = String(athleteName || "your athlete")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 120);
  const cleanClinicDate = String(clinicDate || "")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 32);

  const safeAthleteName = escapeHtml(cleanAthleteName);
  const safeCode = escapeHtml(normalizedCode);
  const safeClinicDate = escapeHtml(cleanClinicDate);
  const isAthleteCopy = recipientRole === "athlete";
  const isAthleteOnly = recipientRole === "athlete_only";

  const subject = sanitizeEmailSubject(
    `RushLine Clinic Access Code for ${cleanAthleteName}`
  );

  const clinicDateLineHtml = safeClinicDate
    ? `<p style="margin: 0 0 16px 0; font-size: 13px; color: #475569;">Clinic Date: <strong style="color: #0A192F;">${safeClinicDate}</strong></p>`
    : "";

  const clinicDateLineText = cleanClinicDate ? `Clinic Date: ${cleanClinicDate}\n\n` : "";

  const athleteCopyNoteHtml = isAthleteCopy
    ? `<p style="margin: 0 0 18px 0; padding: 12px 14px; background-color: #f8fafc; border-left: 3px solid #00E5FF; border-radius: 6px; font-size: 13px; line-height: 1.5; color: #0A192F;"><strong>Parent Redemption Required:</strong> A parent or guardian must enter this code in the Family Dashboard using the parent email registered for the clinic.</p>`
    : isAthleteOnly
    ? `<p style="margin: 0 0 18px 0; padding: 12px 14px; background-color: #f8fafc; border-left: 3px solid #00E5FF; border-radius: 6px; font-size: 13px; line-height: 1.5; color: #0A192F;"><strong>Parent Link Pending:</strong> No parent email was listed at check-in. Sign in with your athlete account or share this code with your parent/guardian to link your verified results.</p>`
    : "";

  const athleteCopyNoteText = isAthleteCopy
    ? "Parent Redemption Required: A parent or guardian must enter this code in the Family Dashboard using the parent email registered for the clinic.\n\n"
    : isAthleteOnly
    ? "Parent Link Pending: No parent email was listed at check-in. Sign in with your athlete account or share this code with your parent/guardian to link your verified results.\n\n"
    : "";

  const html = `<!doctype html>
<html lang="en">
  <body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0A192F;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 560px; background-color: #FFFFFF; border: 1px solid #cbd5e1; border-radius: 12px; overflow: hidden;">
            <tr>
              <td style="background-color: #0A192F; padding: 22px 28px; border-bottom: 3px solid #00E5FF;">
                <p style="margin: 0 0 4px 0; font-size: 11px; font-weight: 700; letter-spacing: 0.12em; color: #00E5FF; text-transform: uppercase;">RushLine Ratings</p>
                <h1 style="margin: 0; font-size: 20px; line-height: 1.3; font-weight: 700; color: #FFFFFF;">Official Clinic Access Code</h1>
              </td>
            </tr>
            <tr>
              <td style="padding: 26px 28px; background-color: #FFFFFF;">
                <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #0A192F;">Hi there,</p>
                <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #334155;">Official laser-timed clinic results for <strong style="color: #0A192F;">${safeAthleteName}</strong> are ready to link on RushLine Ratings.</p>
                ${clinicDateLineHtml}
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin: 0 0 20px 0; background-color: #0A192F; border-radius: 10px; border: 1px solid #00E5FF;">
                  <tr>
                    <td style="padding: 18px 20px; text-align: center;">
                      <p style="margin: 0 0 6px 0; font-size: 11px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: #00E5FF;">Access Code for ${safeAthleteName}</p>
                      <p style="margin: 0; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 24px; font-weight: 800; letter-spacing: 0.1em; color: #FFFFFF;">${safeCode}</p>
                    </td>
                  </tr>
                </table>
                ${athleteCopyNoteHtml}
                <p style="margin: 0 0 10px 0; font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #0A192F;">How to Redeem (3 Steps)</p>
                <ol style="margin: 0 0 22px 0; padding-left: 20px; font-size: 14px; line-height: 1.7; color: #334155;">
                  <li style="margin-bottom: 6px;">Go to <a href="https://www.rushlineratings.com" style="color: #0A192F; font-weight: 700; text-decoration: underline;">rushlineratings.com</a> and sign in with the parent email used for the clinic (or create a free Parent account with that same email).</li>
                  <li style="margin-bottom: 6px;">Open your <strong style="color: #0A192F;">Family Dashboard</strong>.</li>
                  <li>Enter code <strong style="font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; color: #0A192F;">${safeCode}</strong> to connect ${safeAthleteName}'s verified results.</li>
                </ol>
                <p style="margin: 0 0 22px 0;">
                  <a href="https://www.rushlineratings.com/parent" style="display: inline-block; background-color: #00E5FF; color: #0A192F; text-decoration: none; font-size: 13px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; padding: 12px 22px; border-radius: 8px;">Open Family Dashboard</a>
                </p>
                <p style="margin: 0; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 12px; line-height: 1.6; color: #64748b;">
                  Questions or need help linking your athlete's profile? Reply to this email or contact <a href="mailto:support@rushlineratings.com" style="color: #0A192F; font-weight: 600; text-decoration: none;">support@rushlineratings.com</a>.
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
    "Hi there,",
    "",
    `Official laser-timed clinic results for ${cleanAthleteName} are ready to link on RushLine Ratings.`,
    "",
    `${clinicDateLineText}Access Code: ${normalizedCode}`,
    "",
    `${athleteCopyNoteText}How to Redeem (3 Steps):`,
    "1. Go to https://www.rushlineratings.com and sign in with the parent email used for the clinic (or create a free Parent account with that same email).",
    "2. Open your Family Dashboard (https://www.rushlineratings.com/parent).",
    `3. Enter code ${normalizedCode} to connect ${cleanAthleteName}'s verified results.`,
    "",
    "Questions or need help? Email support@rushlineratings.com.",
    "— RushLine Ratings Coaching Staff",
  ].join("\n");

  return {
    from: "RushLine Ratings <noreply@rushlineratings.com>",
    to: [normalizedTo],
    reply_to: "support@rushlineratings.com",
    subject,
    html,
    text,
  };
}

/**
 * Send a single email payload via Resend API with exponential backoff retries (up to
 * 3 attempts) specifically on HTTP 429 rate-limit responses. Never returns raw upstream
 * body so plaintext access codes or emails cannot leak into error responses.
 */
async function sendClinicAccessCodeViaResend({
  payload,
  resendApiKey,
  fetchFn = fetch,
  maxAttempts = RESEND_MAX_429_ATTEMPTS,
  retryBaseDelayMs = RESEND_RETRY_BASE_DELAY_MS,
  sleepFn = defaultSleep,
}) {
  const attemptsLimit = Math.max(1, Math.min(5, Math.round(Number(maxAttempts) || RESEND_MAX_429_ATTEMPTS)));
  const baseDelay = Math.max(0, Number(retryBaseDelayMs) || 0);

  for (let attempt = 1; attempt <= attemptsLimit; attempt += 1) {
    try {
      const upstream = await fetchFn("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      });

      if (upstream.ok) {
        return { ok: true, status: upstream.status, attempts: attempt, error: null };
      }

      if (upstream.status === 429 && attempt < attemptsLimit) {
        let backoffMs = baseDelay * Math.pow(2, attempt - 1);
        const retryAfterRaw =
          typeof upstream.headers?.get === "function" ? upstream.headers.get("retry-after") : null;
        const retryAfterSec = retryAfterRaw !== null ? Number(retryAfterRaw) : NaN;
        if (Number.isFinite(retryAfterSec) && retryAfterSec > 0) {
          backoffMs = Math.max(backoffMs, Math.min(30000, Math.round(retryAfterSec * 1000)));
        }
        await sleepFn(backoffMs);
        continue;
      }

      return {
        ok: false,
        status: upstream.status,
        attempts: attempt,
        error: `Email delivery failed (provider HTTP ${upstream.status}).`,
      };
    } catch {
      return {
        ok: false,
        status: 0,
        attempts: attempt,
        error: "Email delivery request failed or timed out.",
      };
    }
  }

  return {
    ok: false,
    status: 429,
    attempts: attemptsLimit,
    error: "Email delivery failed (provider HTTP 429).",
  };
}

/**
 * Non-blocking MailerLite upsert into the configured clinic group.
 * Never forces an unsubscribed contact back to active and never throws.
 */
async function syncMailerLiteClinicContact({
  email,
  athleteName,
  apiKey,
  groupId,
  fetchFn = fetch,
}) {
  if (!apiKey || !groupId || !email) {
    return { synced: false };
  }

  try {
    const upstream = await fetchFn("https://connect.mailerlite.com/api/subscribers", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        email,
        fields: {
          name: athleteName,
        },
        groups: [groupId],
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!upstream.ok) {
      return { synced: false };
    }

    if (typeof upstream.text === "function") {
      try {
        const rawBody = await upstream.text();
        if (rawBody) {
          const parsed = JSON.parse(rawBody);
          const status = String(parsed?.data?.status || "").trim().toLowerCase();
          if (status && MAILERLITE_BLOCKED_STATUSES.has(status)) {
            return { synced: false };
          }
        }
      } catch {
        // Non-JSON 2xx response still counts as accepted unless explicitly unsubscribed
      }
    } else if (typeof upstream.json === "function") {
      try {
        const parsed = await upstream.json();
        const status = String(parsed?.data?.status || "").trim().toLowerCase();
        if (status && MAILERLITE_BLOCKED_STATUSES.has(status)) {
          return { synced: false };
        }
      } catch {
        // Ignore parse error on 2xx response
      }
    }

    return { synced: true };
  } catch {
    return { synced: false };
  }
}

/**
 * Process a batch of up to 200 clinic rows sequentially:
 * - Validates batch size & row formats
 * - Checks Firestore delivery tracking (`sentEmails` / `accessCodeSentAt`) to skip already-delivered addresses
 * - Sends Resend emails strictly sequentially with ~600ms pacing (< 2 req/s) + 429 exponential backoff
 * - Persists delivered emails (`sentEmails`, `accessCodeSentAt`) to Firestore
 * - Syncs newly delivered emails to MailerLite clinic group non-blockingly
 * - Returns per-row results + `{ sent, skipped, failed }` summary + totals with zero sensitive leaks
 */
async function dispatchClinicAccessCodesBatch({
  rows,
  sendToAthletes = true,
  resendApiKey,
  mailerliteApiKey = "",
  mailerliteClinicGroupId = "",
  fetchFn = fetch,
  db = null,
  appId = "",
  clinicCohortId = "",
  resendDelayMs = RESEND_RATE_LIMIT_DELAY_MS,
  max429Attempts = RESEND_MAX_429_ATTEMPTS,
  retryBaseDelayMs = RESEND_RETRY_BASE_DELAY_MS,
  sleepFn = defaultSleep,
  nowFn = Date.now,
} = {}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new HttpsError("invalid-argument", "At least one row is required.");
  }
  if (rows.length > CLINIC_DISPATCH_MAX_ROWS) {
    throw new HttpsError(
      "invalid-argument",
      `Batch limit exceeded: maximum ${CLINIC_DISPATCH_MAX_ROWS} rows per dispatch call.`
    );
  }

  const cleanResendKey = typeof resendApiKey === "string" ? resendApiKey.trim() : "";
  if (!cleanResendKey) {
    throw new HttpsError("failed-precondition", "Email delivery service is not configured.");
  }

  const cleanMlKey = typeof mailerliteApiKey === "string" ? mailerliteApiKey.trim() : "";
  const cleanMlGroupId =
    typeof mailerliteClinicGroupId === "string" ? mailerliteClinicGroupId.trim() : "";
  const allowAthleteCopy = sendToAthletes !== false;
  const paceDelay = Math.max(0, Number(resendDelayMs) || 0);
  const canUseTrackingDb = Boolean(db && typeof db.doc === "function" && appId);

  const results = new Array(rows.length);
  const trackingCache = new Map();
  let resendCallCount = 0;

  const paceResendRequest = async () => {
    if (resendCallCount > 0 && paceDelay > 0) {
      await sleepFn(paceDelay);
    }
    resendCallCount += 1;
  };

  const loadTrackingState = async ({ playerId, athleteName }) => {
    const trackingDocId = buildDispatchTrackingDocId({
      clinicCohortId,
      playerId,
      athleteName,
    });
    if (trackingCache.has(trackingDocId)) {
      return trackingCache.get(trackingDocId);
    }

    const state = {
      trackingDocId,
      sentEmails: new Set(),
      accessCodeSentAt: null,
    };

    if (canUseTrackingDb) {
      try {
        const trackingRef = db.doc(
          `artifacts/${appId}/private/data/clinicDispatchTracking/${trackingDocId}`
        );
        if (trackingRef && typeof trackingRef.get === "function") {
          const snap = await trackingRef.get();
          const data = snap?.exists && typeof snap.data === "function" ? snap.data() || {} : {};
          if (Array.isArray(data.sentEmails)) {
            for (const email of data.sentEmails) {
              const norm = String(email || "").trim().toLowerCase();
              if (norm) state.sentEmails.add(norm);
            }
          }
          if (typeof data.accessCodeSentAt === "number" && Number.isFinite(data.accessCodeSentAt)) {
            state.accessCodeSentAt = data.accessCodeSentAt;
          }
        }
      } catch {
        // Non-fatal: continue without skipping if tracking read fails
      }
    }

    trackingCache.set(trackingDocId, state);
    return state;
  };

  const persistTrackingState = async ({ state, playerId, newlySentEmails, sentAt }) => {
    if (!newlySentEmails.length) return;
    for (const email of newlySentEmails) {
      state.sentEmails.add(email);
    }
    state.accessCodeSentAt = sentAt;

    if (!canUseTrackingDb) return;

    try {
      const trackingRef = db.doc(
        `artifacts/${appId}/private/data/clinicDispatchTracking/${state.trackingDocId}`
      );
      if (trackingRef && typeof trackingRef.set === "function") {
        await trackingRef.set(
          {
            clinicCohortId: clinicCohortId || null,
            ...(playerId ? { playerId } : {}),
            accessCodeSentAt: sentAt,
            sentEmails: Array.from(state.sentEmails),
            updatedAt: sentAt,
          },
          { merge: true }
        );
      }
    } catch {
      // Never fail a delivered email because of a tracking write error
    }

    if (playerId) {
      try {
        const playerRef = db.doc(`artifacts/${appId}/public/data/players/${playerId}`);
        if (playerRef && typeof playerRef.set === "function") {
          await playerRef.set(
            {
              accessCodeSentAt: sentAt,
              updatedAt: sentAt,
            },
            { merge: true }
          );
        } else if (playerRef && typeof playerRef.update === "function") {
          await playerRef.update({
            accessCodeSentAt: sentAt,
            updatedAt: sentAt,
          });
        }
      } catch {
        // Non-fatal: player doc may not exist in synthetic/emulator tests
      }
    }
  };

  const processSingleRow = async (rawRow, arrayIdx) => {
    const validated = validateDispatchRow(rawRow, arrayIdx);
    if (!validated.valid) {
      return {
        rowIndex: validated.rowIndex,
        parentSent: false,
        athleteSent: false,
        skipped: false,
        parentSkipped: false,
        athleteSkipped: false,
        mailerLiteSynced: false,
        accessCodeSentAt: null,
        error: redactSensitiveText(validated.error),
      };
    }

    const { rowIndex, playerId, athleteName, parentEmail, athleteEmail, accessCode, clinicDate } =
      validated;

    const trackingState = await loadTrackingState({ playerId, athleteName });

    const shouldTargetAthlete =
      Boolean(athleteEmail) &&
      (!parentEmail || (allowAthleteCopy && athleteEmail !== parentEmail));

    const parentAlreadySent = Boolean(parentEmail) && trackingState.sentEmails.has(parentEmail);
    const athleteAlreadySent =
      shouldTargetAthlete && trackingState.sentEmails.has(athleteEmail);

    // 1. Primary sequential Resend delivery to parentEmail (when provided and not yet delivered)
    let parentSent = false;
    let parentError = null;
    if (parentEmail && !parentAlreadySent) {
      const parentPayload = buildClinicAccessCodeEmailPayload({
        to: parentEmail,
        athleteName,
        accessCode,
        clinicDate,
        recipientRole: "parent",
      });
      await paceResendRequest();
      const parentRes = await sendClinicAccessCodeViaResend({
        payload: parentPayload,
        resendApiKey: cleanResendKey,
        fetchFn,
        maxAttempts: max429Attempts,
        retryBaseDelayMs,
        sleepFn,
      });
      parentSent = parentRes.ok;
      if (!parentRes.ok) {
        parentError = parentRes.error || "Parent email delivery failed.";
      }
    }

    // 2. Sequential Resend delivery to athleteEmail (when targeted and not yet delivered)
    let athleteSent = false;
    let athleteError = null;
    if (shouldTargetAthlete && !athleteAlreadySent) {
      const athletePayload = buildClinicAccessCodeEmailPayload({
        to: athleteEmail,
        athleteName,
        accessCode,
        clinicDate,
        recipientRole: parentEmail ? "athlete" : "athlete_only",
      });
      await paceResendRequest();
      const athleteRes = await sendClinicAccessCodeViaResend({
        payload: athletePayload,
        resendApiKey: cleanResendKey,
        fetchFn,
        maxAttempts: max429Attempts,
        retryBaseDelayMs,
        sleepFn,
      });
      athleteSent = athleteRes.ok;
      if (!athleteRes.ok) {
        athleteError = athleteRes.error;
      }
    }

    // Persist newly delivered emails so re-runs skip already-delivered addresses
    const newlySentEmails = [];
    if (parentSent && parentEmail) newlySentEmails.push(parentEmail);
    if (athleteSent && athleteEmail && athleteEmail !== parentEmail) {
      newlySentEmails.push(athleteEmail);
    }

    let accessCodeSentAt = trackingState.accessCodeSentAt;
    if (newlySentEmails.length > 0) {
      const sentAt = nowFn();
      accessCodeSentAt = sentAt;
      await persistTrackingState({
        state: trackingState,
        playerId,
        newlySentEmails,
        sentAt,
      });
    }

    // Determine whether every intended target for this row was already delivered previously
    const allTargetsAlreadySent =
      (!parentEmail || parentAlreadySent) &&
      (!shouldTargetAthlete || athleteAlreadySent) &&
      (parentAlreadySent || athleteAlreadySent);

    // 3. Secondary, strictly non-blocking MailerLite clinic group sync
    //    (skip when entire row was already delivered previously)
    let mailerLiteSynced = false;
    if (!allTargetsAlreadySent && cleanMlKey && cleanMlGroupId) {
      const emailsToSync = [];
      if (parentEmail && !parentAlreadySent) {
        emailsToSync.push(parentEmail);
      }
      if (athleteEmail && athleteEmail !== parentEmail && !athleteAlreadySent) {
        emailsToSync.push(athleteEmail);
      }
      if (emailsToSync.length > 0) {
        const syncOutcomes = [];
        for (const targetEmail of emailsToSync) {
          syncOutcomes.push(
            await syncMailerLiteClinicContact({
              email: targetEmail,
              athleteName,
              apiKey: cleanMlKey,
              groupId: cleanMlGroupId,
              fetchFn,
            })
          );
        }
        mailerLiteSynced = syncOutcomes.length > 0 && syncOutcomes.every((res) => res.synced);
      }
    }

    let rowError = null;
    if (parentEmail) {
      const parentOk = parentSent || parentAlreadySent;
      if (!parentOk && athleteError) {
        rowError = "Parent and athlete email delivery failed.";
      } else if (!parentOk) {
        rowError = parentError || "Parent email delivery failed.";
      } else if (athleteError) {
        rowError = "Parent email sent, but athlete copy failed.";
      }
    } else if (!athleteSent && !athleteAlreadySent) {
      rowError = athleteError || "Athlete email delivery failed.";
    }

    return {
      rowIndex,
      parentSent,
      athleteSent,
      skipped: allTargetsAlreadySent && !rowError,
      parentSkipped: parentAlreadySent,
      athleteSkipped: athleteAlreadySent,
      mailerLiteSynced,
      accessCodeSentAt,
      error: rowError ? redactSensitiveText(rowError) : null,
    };
  };

  // Strictly sequential loop across all rows (no parallel Promise.all() to Resend)
  for (let i = 0; i < rows.length; i += 1) {
    results[i] = await processSingleRow(rows[i], i);
  }

  let sentCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  let parentSentCount = 0;
  let athleteSentCount = 0;
  let mailerLiteSyncedCount = 0;

  for (const r of results) {
    if (r.parentSent) parentSentCount += 1;
    if (r.athleteSent) athleteSentCount += 1;
    if (r.mailerLiteSynced) mailerLiteSyncedCount += 1;
    if (r.error) {
      failedCount += 1;
    } else if (r.skipped) {
      skippedCount += 1;
    } else if (r.parentSent || r.athleteSent) {
      sentCount += 1;
    } else {
      failedCount += 1;
    }
  }

  return {
    success: true,
    results,
    summary: {
      sent: sentCount,
      skipped: skippedCount,
      failed: failedCount,
    },
    totals: {
      totalRows: results.length,
      sentCount,
      skippedCount,
      failedCount,
      parentSentCount,
      athleteSentCount,
      mailerLiteSyncedCount,
    },
  };
}

/**
 * Full callable handler body for dispatchClinicAccessCodes (admin auth gate +
 * sequential rate-limited batch dispatch + Firestore duplicate tracking +
 * PII-free audit log + aggregate-only structured logging).
 */
async function executeDispatchClinicAccessCodesRequest({
  request,
  db,
  resendApiKey,
  mailerliteApiKey = "",
  mailerliteClinicGroupId = "",
  fetchFn = fetch,
  logger = null,
  resendDelayMs = RESEND_RATE_LIMIT_DELAY_MS,
  max429Attempts = RESEND_MAX_429_ATTEMPTS,
  retryBaseDelayMs = RESEND_RETRY_BASE_DELAY_MS,
  sleepFn = defaultSleep,
  nowFn = Date.now,
} = {}) {
  const data = request?.data || {};
  const { uid: adminUid, appId: cleanAppId } = await assertAdmin(request, db, data.appId);
  const clinicCohortId = sanitizeOptionalString(data.clinicCohortId, "clinicCohortId", 128);

  const dispatchResult = await dispatchClinicAccessCodesBatch({
    rows: data.rows,
    sendToAthletes: data.sendToAthletes !== false,
    resendApiKey,
    mailerliteApiKey,
    mailerliteClinicGroupId,
    fetchFn,
    db,
    appId: cleanAppId,
    clinicCohortId,
    resendDelayMs,
    max429Attempts,
    retryBaseDelayMs,
    sleepFn,
    nowFn,
  });

  // PII-free audit log (zero plaintext codes, zero emails, zero athlete names)
  if (db && typeof db.collection === "function") {
    try {
      await db.collection(`artifacts/${cleanAppId}/public/data/auditLogs`).add({
        action: "dispatchClinicAccessCodes",
        actorUid: adminUid,
        clinicCohortId: clinicCohortId || null,
        totalRows: dispatchResult.totals.totalRows,
        sentCount: dispatchResult.totals.sentCount,
        skippedCount: dispatchResult.totals.skippedCount,
        failedCount: dispatchResult.totals.failedCount,
        parentSentCount: dispatchResult.totals.parentSentCount,
        athleteSentCount: dispatchResult.totals.athleteSentCount,
        mailerLiteSyncedCount: dispatchResult.totals.mailerLiteSyncedCount,
        createdAt: nowFn(),
      });
    } catch (auditErr) {
      logger?.warn?.("dispatchClinicAccessCodes audit log write skipped", {
        code: auditErr?.code || "unknown",
      });
    }
  }

  logger?.info?.("dispatchClinicAccessCodes completed", {
    totalRows: dispatchResult.totals.totalRows,
    sent: dispatchResult.summary.sent,
    skipped: dispatchResult.summary.skipped,
    failed: dispatchResult.summary.failed,
    sentCount: dispatchResult.totals.sentCount,
    skippedCount: dispatchResult.totals.skippedCount,
    failedCount: dispatchResult.totals.failedCount,
    parentSentCount: dispatchResult.totals.parentSentCount,
    athleteSentCount: dispatchResult.totals.athleteSentCount,
    mailerLiteSyncedCount: dispatchResult.totals.mailerLiteSyncedCount,
  });

  return dispatchResult;
}

module.exports = {
  CLINIC_DISPATCH_MAX_ROWS,
  CLINIC_DISPATCH_CONCURRENCY,
  RESEND_RATE_LIMIT_DELAY_MS,
  RESEND_MAX_429_ATTEMPTS,
  RESEND_RETRY_BASE_DELAY_MS,
  CLINIC_ACCESS_CODE_REGEX,
  buildDispatchTrackingDocId,
  redactSensitiveText,
  validateDispatchRow,
  buildClinicAccessCodeEmailPayload,
  sendClinicAccessCodeViaResend,
  syncMailerLiteClinicContact,
  dispatchClinicAccessCodesBatch,
  executeDispatchClinicAccessCodesRequest,
};
