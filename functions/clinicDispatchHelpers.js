// functions/clinicDispatchHelpers.js
// Server-side helpers for admin-only clinic access code dispatch via Resend
// with non-blocking MailerLite clinic group synchronization.
//
// Privacy invariants:
// - Never log plaintext RL-XXXX-XXXX access codes or minor/parent emails.
// - Never echo plaintext access codes or emails inside returned error strings or auditLogs.

const { HttpsError } = require("firebase-functions/v2/https");
const {
  assertAdmin,
  escapeHtml,
  sanitizeEmailSubject,
  sanitizeOptionalString,
  validateEmailInput,
} = require("./securityHelpers");

const CLINIC_DISPATCH_MAX_ROWS = 200;
const CLINIC_DISPATCH_CONCURRENCY = 5;
const CLINIC_ACCESS_CODE_REGEX = /^RL-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

const REDACT_CODE_RE = /\bRL-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}\b/gi;
const REDACT_EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

const MAILERLITE_BLOCKED_STATUSES = new Set(["unsubscribed", "bounced", "junk", "unconfirmed"]);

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

  const parentEmail = validateEmailInput(row.parentEmail);
  if (!parentEmail) {
    return {
      valid: false,
      rowIndex: resolvedIndex,
      error: "Invalid or missing parent email format.",
    };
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

  return {
    valid: true,
    rowIndex: resolvedIndex,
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

  const subject = sanitizeEmailSubject(
    `RushLine Clinic Access Code for ${cleanAthleteName}`
  );

  const clinicDateLineHtml = safeClinicDate
    ? `<p style="margin: 0 0 16px 0; font-size: 13px; color: #475569;">Clinic Date: <strong style="color: #0A192F;">${safeClinicDate}</strong></p>`
    : "";

  const clinicDateLineText = cleanClinicDate ? `Clinic Date: ${cleanClinicDate}\n\n` : "";

  const athleteCopyNoteHtml = isAthleteCopy
    ? `<p style="margin: 0 0 18px 0; padding: 12px 14px; background-color: #f8fafc; border-left: 3px solid #00E5FF; border-radius: 6px; font-size: 13px; line-height: 1.5; color: #0A192F;"><strong>Parent Redemption Required:</strong> A parent or guardian must enter this code in the Family Dashboard using the parent email registered for the clinic.</p>`
    : "";

  const athleteCopyNoteText = isAthleteCopy
    ? "Parent Redemption Required: A parent or guardian must enter this code in the Family Dashboard using the parent email registered for the clinic.\n\n"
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
 * Send a single email payload via Resend API. Never returns raw upstream body
 * so plaintext access codes or emails cannot leak into error responses.
 */
async function sendClinicAccessCodeViaResend({ payload, resendApiKey, fetchFn = fetch }) {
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
      return { ok: true, status: upstream.status, error: null };
    }

    return {
      ok: false,
      status: upstream.status,
      error: `Email delivery failed (provider HTTP ${upstream.status}).`,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      error: "Email delivery request failed or timed out.",
    };
  }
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
 * Process a batch of up to 200 clinic rows:
 * - Validates batch size & row formats
 * - Delivers parent (and optional distinct athlete) emails via Resend
 * - Syncs valid emails to MailerLite clinic group non-blockingly
 * - Returns per-row results + aggregate batch totals with zero sensitive leaks
 */
async function dispatchClinicAccessCodesBatch({
  rows,
  sendToAthletes = true,
  resendApiKey,
  mailerliteApiKey = "",
  mailerliteClinicGroupId = "",
  fetchFn = fetch,
  concurrency = CLINIC_DISPATCH_CONCURRENCY,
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

  const results = new Array(rows.length);
  const workerCount = Math.max(1, Math.min(10, Math.min(concurrency, rows.length)));
  let cursor = 0;

  const processSingleRow = async (rawRow, arrayIdx) => {
    const validated = validateDispatchRow(rawRow, arrayIdx);
    if (!validated.valid) {
      return {
        rowIndex: validated.rowIndex,
        parentSent: false,
        athleteSent: false,
        mailerLiteSynced: false,
        error: redactSensitiveText(validated.error),
      };
    }

    const { rowIndex, athleteName, parentEmail, athleteEmail, accessCode, clinicDate } = validated;

    // 1. Primary Resend delivery to parentEmail
    const parentPayload = buildClinicAccessCodeEmailPayload({
      to: parentEmail,
      athleteName,
      accessCode,
      clinicDate,
      recipientRole: "parent",
    });
    const parentRes = await sendClinicAccessCodeViaResend({
      payload: parentPayload,
      resendApiKey: cleanResendKey,
      fetchFn,
    });
    const parentSent = parentRes.ok;

    // 2. Optional Resend copy to distinct valid athleteEmail
    const shouldSendAthlete =
      allowAthleteCopy && Boolean(athleteEmail) && athleteEmail !== parentEmail;
    let athleteSent = false;
    let athleteError = null;

    if (shouldSendAthlete) {
      const athletePayload = buildClinicAccessCodeEmailPayload({
        to: athleteEmail,
        athleteName,
        accessCode,
        clinicDate,
        recipientRole: "athlete",
      });
      const athleteRes = await sendClinicAccessCodeViaResend({
        payload: athletePayload,
        resendApiKey: cleanResendKey,
        fetchFn,
      });
      athleteSent = athleteRes.ok;
      if (!athleteRes.ok) {
        athleteError = athleteRes.error;
      }
    }

    // 3. Secondary, strictly non-blocking MailerLite clinic group sync
    let mailerLiteSynced = false;
    if (cleanMlKey && cleanMlGroupId) {
      const emailsToSync = [parentEmail];
      if (athleteEmail && athleteEmail !== parentEmail) {
        emailsToSync.push(athleteEmail);
      }
      const syncOutcomes = await Promise.all(
        emailsToSync.map((targetEmail) =>
          syncMailerLiteClinicContact({
            email: targetEmail,
            athleteName,
            apiKey: cleanMlKey,
            groupId: cleanMlGroupId,
            fetchFn,
          })
        )
      );
      mailerLiteSynced = syncOutcomes.length > 0 && syncOutcomes.every((res) => res.synced);
    }

    let rowError = null;
    if (!parentSent && athleteError) {
      rowError = "Parent and athlete email delivery failed.";
    } else if (!parentSent) {
      rowError = parentRes.error || "Parent email delivery failed.";
    } else if (athleteError) {
      rowError = "Parent email sent, but athlete copy failed.";
    }

    return {
      rowIndex,
      parentSent,
      athleteSent,
      mailerLiteSynced,
      error: rowError ? redactSensitiveText(rowError) : null,
    };
  };

  const runWorker = async () => {
    while (cursor < rows.length) {
      const currentIdx = cursor;
      cursor += 1;
      results[currentIdx] = await processSingleRow(rows[currentIdx], currentIdx);
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

  let sentCount = 0;
  let failedCount = 0;
  let parentSentCount = 0;
  let athleteSentCount = 0;
  let mailerLiteSyncedCount = 0;

  for (const r of results) {
    if (r.parentSent) parentSentCount += 1;
    if (r.athleteSent) athleteSentCount += 1;
    if (r.mailerLiteSynced) mailerLiteSyncedCount += 1;
    if (r.parentSent && !r.error) {
      sentCount += 1;
    } else {
      failedCount += 1;
    }
  }

  return {
    success: true,
    results,
    totals: {
      totalRows: results.length,
      sentCount,
      failedCount,
      parentSentCount,
      athleteSentCount,
      mailerLiteSyncedCount,
    },
  };
}

/**
 * Full callable handler body for dispatchClinicAccessCodes (admin auth gate +
 * batch dispatch + PII-free audit log + aggregate-only structured logging).
 */
async function executeDispatchClinicAccessCodesRequest({
  request,
  db,
  resendApiKey,
  mailerliteApiKey = "",
  mailerliteClinicGroupId = "",
  fetchFn = fetch,
  logger = null,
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
        failedCount: dispatchResult.totals.failedCount,
        parentSentCount: dispatchResult.totals.parentSentCount,
        athleteSentCount: dispatchResult.totals.athleteSentCount,
        mailerLiteSyncedCount: dispatchResult.totals.mailerLiteSyncedCount,
        createdAt: Date.now(),
      });
    } catch (auditErr) {
      logger?.warn?.("dispatchClinicAccessCodes audit log write skipped", {
        code: auditErr?.code || "unknown",
      });
    }
  }

  logger?.info?.("dispatchClinicAccessCodes completed", {
    totalRows: dispatchResult.totals.totalRows,
    sentCount: dispatchResult.totals.sentCount,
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
  CLINIC_ACCESS_CODE_REGEX,
  redactSensitiveText,
  validateDispatchRow,
  buildClinicAccessCodeEmailPayload,
  sendClinicAccessCodeViaResend,
  syncMailerLiteClinicContact,
  dispatchClinicAccessCodesBatch,
  executeDispatchClinicAccessCodesRequest,
};
