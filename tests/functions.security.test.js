import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { describe, it, expect, vi } from 'vitest';

import {
  calculateDNAScore as calculateClientDNAScore,
  calculateMaxSpeedMph as calculateClientMaxSpeedMph,
} from '../src/utils/dnaScore.js';
import {
  parseArgs as parseBackfillUidArgs,
  processAppId as processBackfillUidApp,
} from '../scripts/backfill-player-uids.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const {
  DNA_SCORE_VERSION,
  calculateDNAScore: calculateServerDNAScore,
  calculateMaxSpeedMph: calculateServerMaxSpeedMph,
} = require('../functions/dnaScoreServer.js');
const {
  PARENT_INVITE_TTL_MS,
  PROFILE_CLAIM_NEUTRAL_MESSAGE,
  sha256Hex: sha256ClaimHex,
  executeCheckUnclaimedProfileByEmail,
  executeClaimVerifiedProfileByEmail,
  executeCreateParentInvite,
  executeAcceptParentInvite,
  executeRequestProfileClaim,
  executeAdminListPendingClaims,
  executeAdminResolveProfileClaim,
  purgePendingClaimsForAccount,
  revokePendingParentInvitesForAccount,
  executeRevokePendingParentInvites,
} = require('../functions/profileClaimHelpers.js');
const {
  DEFAULT_ADMIN_ALERT_EMAIL,
  executeNotifyAdminAccountDeletion,
} = require('../functions/accountDeletionHelpers.js');
const {
  CLINIC_CODE_ALPHABET,
  CLINIC_IMPORT_MAX_ROWS,
  sha256Hex,
  hashClinicCode,
  normalizeClinicAccessCode,
  generateClinicAccessCode,
  prepareClinicImportBatch,
  toEpochMillis,
  isStrictPlayerRecordOwner,
  detectMetricAnomalies,
  sanitizeVerifiedMetricsMap,
  buildSanitizedPlayerAuditMeta,
  buildMergeConfirmationEmailPayload,
} = require('../functions/clinicVerificationHelpers.js');
const {
  CLINIC_DISPATCH_MAX_ROWS,
  CLINIC_DISPATCH_CONCURRENCY,
  RESEND_RATE_LIMIT_DELAY_MS,
  RESEND_MAX_429_ATTEMPTS,
  RESEND_RETRY_BASE_DELAY_MS,
  buildDispatchTrackingDocId,
  redactSensitiveText,
  validateDispatchRow,
  buildClinicAccessCodeEmailPayload,
  sendClinicAccessCodeViaResend,
  dispatchClinicAccessCodesBatch,
  executeDispatchClinicAccessCodesRequest,
} = require('../functions/clinicDispatchHelpers.js');
const {
  PROD_ALLOWED_ORIGINS,
  EMULATOR_ALLOWED_ORIGINS,
  ALLOWED_ORIGINS,
  getAllowedOrigins,
  assertApprovedMessageForRead,
  assertSafeId,
  isCallerAdmin,
  assertAdmin,
  getVerifiedAuthEmail,
  isVerifiedEmailMatch,
  isPlayerOwner,
  resolvePlayerPii,
  safeStringEqual,
  safeCodeEquals,
  sanitizeOptionalString,
  escapeHtml,
  sanitizeEmailSubject,
  assertNotRateLimited,
  recordRateLimitFailure,
  enforceRateLimit,
  isBlockedIp,
  isHostnameAllowed,
  assertSafeExternalUrl,
  safeFetch,
  sanitizeExternalHttpUrl,
  assertAllowedImageProxyUrl,
  CONTACT_ROLES,
  validatePublicFormHeaders,
  hashClientIp,
  parseJsonBody,
  validateBriefingPayload,
  validateContactPayload,
  buildContactEmailPayload,
  generateServerAccessCode,
  validateSelfSignupPayload,
  buildWelcomeEmailPayload,
} = require('../functions/securityHelpers.js');
const {
  MAX_INLINE_DATA_URL_CHARS,
  PREVIEW_TOP_LEVEL_KEYS,
  PREVIEW_ENTRY_KEYS,
  isAthleteVerified,
  hasPreviewRelevantChange,
  sanitizePhotoUrl,
  buildLeaderboardPreview,
  syncLeaderboardPreviewForApp,
} = require('../functions/leaderboardPreview.js');
const functionsExports = require('../functions/index.js');

const PUBLIC_DNS = async () => [{ address: '93.184.216.34', family: 4 }];

const makeStreamResponse = ({ status = 200, headers = {}, chunks = [new Uint8Array([1, 2, 3])] }) => {
  const headerMap = new Map(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
  );
  let idx = 0;
  let canceled = false;
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: {
      get: (name) => headerMap.get(name.toLowerCase()) ?? null,
    },
    body: {
      getReader: () => ({
        read: async () => {
          if (canceled || idx >= chunks.length) return { done: true, value: undefined };
          return { done: false, value: chunks[idx++] };
        },
        cancel: async () => {
          canceled = true;
        },
        releaseLock: () => {},
      }),
      cancel: async () => {
        canceled = true;
      },
    },
  };
};

describe('Pass 1 Functions Hardening -- Exports & Dead Code Removal', () => {
  it('does NOT export removed dead or scheduled functions (lookupCollegeInfo, calculateDNAScore, scanCollegeUpdates, scanFlagCamps)', () => {
    expect(functionsExports.lookupCollegeInfo).toBeUndefined();
    expect(functionsExports.calculateDNAScore).toBeUndefined();
    expect(functionsExports.scanCollegeUpdates).toBeUndefined();
    expect(functionsExports.scanFlagCamps).toBeUndefined();
  });

  it('continues to export all active v2 functions including Step 2.9 news & college scanners', () => {
    const expectedActive = [
      'importExternalProfile',
      'linkFamilyAccount',
      'sendMessage',
      'moderateMessage',
      'markMessageRead',
      'scheduledNewsScan',
      'scanNewsNow',
      'scheduledCollegeScan',
      'scanCollegesNow',
      'triggerCollegeScan',
      'batchFindCollegeDomains',
      'fetchImageAsDataUrl',
      'triggerCampScan',
      'enrichMissingColleges',
      'importSeasonStats',
      'adminDeleteUser',
    ];
    for (const fnName of expectedActive) {
      expect(typeof functionsExports[fnName]).toBe('function');
    }
  });
});

describe('assertSafeId', () => {
  it('accepts valid Firestore document IDs and appIds', () => {
    expect(assertSafeId('demo-dna-app', 'appId')).toBe('demo-dna-app');
    expect(assertSafeId('1:1017762631786:web:1663a6a926887b6173fa13', 'appId')).toBe(
      '1:1017762631786:web:1663a6a926887b6173fa13'
    );
  });

  it('rejects non-strings, empty/whitespace, >128 chars, slashes, backslashes, and dot-dot traversal', () => {
    const invalidInputs = [
      null,
      undefined,
      123,
      '',
      '   ',
      'a'.repeat(129),
      'demo/evil',
      'demo\\evil',
      '../admins',
      'player..1',
    ];
    for (const bad of invalidInputs) {
      expect(() => assertSafeId(bad, 'appId')).toThrow(/Invalid appId/);
    }
  });
});

describe('assertAdmin', () => {
  const makeMockDb = (adminPaths = new Set()) => ({
    doc: (p) => ({
      get: async () => ({ exists: adminPaths.has(p) }),
    }),
  });

  it('throws unauthenticated when request.auth is missing', async () => {
    await expect(assertAdmin({ auth: null }, makeMockDb(), 'demo-dna-app')).rejects.toMatchObject({
      code: 'unauthenticated',
    });
  });

  it('throws invalid-argument on unsafe appId', async () => {
    await expect(
      assertAdmin({ auth: { uid: 'u1', token: { admin: true } } }, makeMockDb(), 'bad/appId')
    ).rejects.toMatchObject({ code: 'invalid-argument' });
  });

  it('rejects unallowlisted user even with @dnaflagfootball.com email', async () => {
    await expect(
      assertAdmin(
        { auth: { uid: 'uid-fake', token: { email: 'fakeadmin@dnaflagfootball.com' } } },
        makeMockDb(),
        'demo-dna-app'
      )
    ).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('authorizes custom claim admin === true or Firestore admins/{uid} allowlist doc', async () => {
    await expect(
      assertAdmin(
        { auth: { uid: 'uid-claim', token: { admin: true } } },
        makeMockDb(),
        'demo-dna-app'
      )
    ).resolves.toEqual({ uid: 'uid-claim', appId: 'demo-dna-app' });

    const allowlistDb = makeMockDb(new Set(['artifacts/demo-dna-app/public/data/admins/uid-doc']));
    await expect(
      assertAdmin(
        { auth: { uid: 'uid-doc', token: { email: 'coach@example.com' } } },
        allowlistDb,
        'demo-dna-app'
      )
    ).resolves.toEqual({ uid: 'uid-doc', appId: 'demo-dna-app' });
  });
});

describe('isBlockedIp', () => {
  it('blocks loopback, link-local/metadata, RFC1918, CGNAT, unspecified, unique-local IPv6, and IPv4-mapped IPv6', () => {
    const blocked = [
      '127.0.0.1',
      '127.255.255.254',
      '169.254.169.254',
      '10.0.0.1',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '100.64.0.1',
      '0.0.0.0',
      '::',
      '::1',
      'fe80::1',
      'fc00::1',
      'fd12:3456::1',
      '::ffff:169.254.169.254',
      '::ffff:127.0.0.1',
      '::ffff:10.0.0.1',
      '::ffff:a9fe:a9fe',
      'not-an-ip',
    ];
    for (const ip of blocked) {
      expect(isBlockedIp(ip), `Expected ${ip} to be blocked`).toBe(true);
    }
  });

  it('allows public IPv4 and IPv6 addresses', () => {
    expect(isBlockedIp('93.184.216.34')).toBe(false);
    expect(isBlockedIp('142.250.190.78')).toBe(false);
    expect(isBlockedIp('2606:2800:220:1:248:1893:25c8:1946')).toBe(false);
    expect(isBlockedIp('::ffff:93.184.216.34')).toBe(false);
  });
});

describe('assertSafeExternalUrl', () => {
  const hudlAllowlist = ['.hudl.com', 'firebasestorage.googleapis.com'];

  it('accepts valid allowlisted HTTPS URLs resolving to public IPs', async () => {
    const u1 = await assertSafeExternalUrl(
      'https://www.hudl.com/video/3/12345/abcdef',
      hudlAllowlist,
      PUBLIC_DNS
    );
    expect(u1.hostname).toBe('www.hudl.com');

    const u2 = await assertSafeExternalUrl(
      'https://firebasestorage.googleapis.com/v0/b/dna/o/avatar.jpg',
      hudlAllowlist,
      PUBLIC_DNS
    );
    expect(u2.hostname).toBe('firebasestorage.googleapis.com');
  });

  it('rejects SSRF URL bypasses, non-HTTPS, credentials, and non-443 ports', async () => {
    const maliciousUrls = [
      'http://169.254.169.254/latest/meta-data/?hudl.com',
      'https://evil.com/hudl.com',
      'https://hudl.com.evil.com/video/1',
      'http://localhost:8080/hudl.com',
      'http://www.hudl.com/video/1',
      'https://user:pass@www.hudl.com/video/1',
      'https://www.hudl.com:8443/video/1',
    ];
    for (const badUrl of maliciousUrls) {
      await expect(
        assertSafeExternalUrl(badUrl, hudlAllowlist, PUBLIC_DNS),
        `Expected ${badUrl} to be rejected`
      ).rejects.toMatchObject({ code: 'invalid-argument' });
    }
  });

  it('rejects allowlisted hostnames whose DNS resolves to blocked/private IPs', async () => {
    const blockedDnsIps = [
      '169.254.169.254',
      '127.0.0.1',
      '10.0.0.1',
      '172.16.0.1',
      '192.168.1.1',
      '::1',
      '::ffff:169.254.169.254',
    ];

    for (const ip of blockedDnsIps) {
      const evilLookup = async () => [{ address: ip, family: ip.includes(':') ? 6 : 4 }];
      await expect(
        assertSafeExternalUrl('https://www.hudl.com/video/1', hudlAllowlist, evilLookup),
        `Expected DNS -> ${ip} to be rejected`
      ).rejects.toMatchObject({ code: 'invalid-argument' });
    }
  });
});

describe('safeFetch', () => {
  const imageHosts = ['firebasestorage.googleapis.com'];
  const imageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

  it('rejects redirect-based SSRF to metadata IP or unallowlisted host', async () => {
    for (const location of [
      'http://169.254.169.254/latest/meta-data/',
      'https://evil.com/payload.jpg',
    ]) {
      const fetchMock = vi.fn().mockResolvedValueOnce(
        makeStreamResponse({ status: 302, headers: { location } })
      );

      await expect(
        safeFetch('https://firebasestorage.googleapis.com/v0/b/test/o/a.jpg', {
          allowedHosts: imageHosts,
          maxBytes: 1024 * 1024,
          allowedContentTypes: imageTypes,
          fetchFn: fetchMock,
          lookupFn: PUBLIC_DNS,
        })
      ).rejects.toMatchObject({ code: 'invalid-argument' });

      // Must NOT follow the malicious redirect hop
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  });

  it('rejects disallowed MIME types (image/svg+xml and text/html)', async () => {
    for (const badType of ['image/svg+xml', 'text/html; charset=utf-8']) {
      const fetchMock = vi.fn().mockResolvedValueOnce(
        makeStreamResponse({
          status: 200,
          headers: { 'content-type': badType },
          chunks: [new TextEncoder().encode('<svg><script>alert(1)</script></svg>')],
        })
      );

      await expect(
        safeFetch('https://firebasestorage.googleapis.com/v0/b/test/o/a.svg', {
          allowedHosts: imageHosts,
          maxBytes: 1024 * 1024,
          allowedContentTypes: imageTypes,
          fetchFn: fetchMock,
          lookupFn: PUBLIC_DNS,
        })
      ).rejects.toMatchObject({ code: 'invalid-argument' });
    }
  });

  it('aborts and rejects streamed responses exceeding maxBytes (even without Content-Length)', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      makeStreamResponse({
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
        chunks: [new Uint8Array(600), new Uint8Array(600)], // 1200 > 1000
      })
    );

    await expect(
      safeFetch('https://firebasestorage.googleapis.com/v0/b/test/o/big.jpg', {
        allowedHosts: imageHosts,
        maxBytes: 1000,
        allowedContentTypes: imageTypes,
        fetchFn: fetchMock,
        lookupFn: PUBLIC_DNS,
      })
    ).rejects.toMatchObject({ code: 'invalid-argument' });
  });

  it('returns buffered bytes for valid allowlisted HTTPS image within maxBytes', async () => {
    const payload = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const fetchMock = vi.fn().mockResolvedValueOnce(
      makeStreamResponse({
        status: 200,
        headers: { 'content-type': 'image/jpeg; charset=binary' },
        chunks: [payload],
      })
    );

    const result = await safeFetch('https://firebasestorage.googleapis.com/v0/b/test/o/ok.jpg', {
      allowedHosts: imageHosts,
      maxBytes: 1000,
      allowedContentTypes: imageTypes,
      fetchFn: fetchMock,
      lookupFn: PUBLIC_DNS,
    });

    expect(result.contentType).toBe('image/jpeg');
    expect(result.buffer.equals(Buffer.from(payload))).toBe(true);
  });

  it('isHostnameAllowed returns false safely when allowedHosts is null or not an array', () => {
    expect(isHostnameAllowed('www.hudl.com', null)).toBe(false);
    expect(isHostnameAllowed('www.hudl.com', undefined)).toBe(false);
    expect(isHostnameAllowed('www.hudl.com', '.hudl.com')).toBe(false);
  });

  it('rejects non-HTML content types when allowedContentTypes is restricted to HTML', async () => {
    for (const nonHtmlType of ['application/json', 'application/pdf', 'image/png', 'text/plain']) {
      const fetchMock = vi.fn().mockResolvedValueOnce(
        makeStreamResponse({
          status: 200,
          headers: { 'content-type': nonHtmlType },
          chunks: [new TextEncoder().encode('non-html payload')],
        })
      );

      await expect(
        safeFetch('https://www.hudl.com/profile/12345', {
          allowedHosts: ['.hudl.com'],
          maxBytes: 2 * 1024 * 1024,
          allowedContentTypes: ['text/html', 'application/xhtml+xml'],
          fetchFn: fetchMock,
          lookupFn: PUBLIC_DNS,
        })
      ).rejects.toMatchObject({ code: 'invalid-argument' });
    }
  });
});

describe('Pass 2 Security Helpers', () => {
  it('getVerifiedAuthEmail returns lowercase email only when email_verified === true', () => {
    expect(getVerifiedAuthEmail({ auth: null })).toBeNull();
    expect(
      getVerifiedAuthEmail({
        auth: { uid: 'u1', token: { email: 'Player@Test.com', email_verified: false } },
      })
    ).toBeNull();
    expect(
      getVerifiedAuthEmail({
        auth: { uid: 'u1', token: { email: '  Player@Test.com  ', email_verified: true } },
      })
    ).toBe('player@test.com');
  });

  it('isPlayerOwner matches UID or verified email and rejects unverified emails', () => {
    const player = {
      athleteUid: 'uid-ath',
      athleteEmail: 'ath@test.com',
      guardianUid: 'uid-par',
      guardianEmail: 'par@test.com',
    };

    expect(
      isPlayerOwner({ auth: { uid: 'uid-ath', token: { email_verified: false } } }, player)
    ).toEqual({ isAthlete: true, isParent: false, isOwner: true });

    expect(
      isPlayerOwner(
        { auth: { uid: 'uid-other', token: { email: 'par@test.com', email_verified: false } } },
        player
      )
    ).toEqual({ isAthlete: false, isParent: false, isOwner: false });

    expect(
      isPlayerOwner(
        { auth: { uid: 'uid-other', token: { email: 'PAR@TEST.COM', email_verified: true } } },
        player
      )
    ).toEqual({ isAthlete: false, isParent: true, isOwner: true });
  });

  it('safeStringEqual compares strings safely and rejects mismatches/non-strings', () => {
    expect(safeStringEqual('A1B2C3', 'A1B2C3')).toBe(true);
    expect(safeStringEqual('A1B2C3', 'A1B2C4')).toBe(false);
    expect(safeStringEqual('A1B2C3', 'A1B2')).toBe(false);
    expect(safeStringEqual('A1B2C3', null)).toBe(false);
    expect(safeStringEqual(123456, '123456')).toBe(false);
  });

  it('sanitizeOptionalString trims valid strings and rejects non-strings or oversized values', () => {
    expect(sanitizeOptionalString(undefined, 'phone', 40)).toBe('');
    expect(sanitizeOptionalString(null, 'phone', 40)).toBe('');
    expect(sanitizeOptionalString('  555-1234  ', 'phone', 40)).toBe('555-1234');
    expect(() => sanitizeOptionalString(12345, 'phone', 40)).toThrow(/Invalid phone/);
    expect(() => sanitizeOptionalString('x'.repeat(41), 'phone', 40)).toThrow(/Invalid phone/);
  });

  it('escapeHtml neutralizes HTML tags, event handlers, quotes, ampersands, and null/undefined', () => {
    expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(escapeHtml('<img src=x onerror=alert(1)>')).toBe(
      '&lt;img src=x onerror=alert(1)&gt;'
    );
    expect(escapeHtml('<script>alert("x")</script> & \'y\'')).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;'
    );
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
  });

  it('sanitizeEmailSubject strips CR/LF header injection chars and caps length at 200', () => {
    expect(sanitizeEmailSubject('Hello\r\nBcc: evil@attacker.com\nX-Test: 1')).toBe(
      'HelloBcc: evil@attacker.comX-Test: 1'
    );
    expect(sanitizeEmailSubject('A'.repeat(250))).toHaveLength(200);
    expect(sanitizeEmailSubject(null)).toBe('');
    expect(sanitizeEmailSubject(undefined)).toBe('');
  });

  it('isVerifiedEmailMatch requires email_verified === true and case-insensitive match', () => {
    expect(
      isVerifiedEmailMatch(
        { auth: { uid: 'u1', token: { email: 'parent@test.com', email_verified: false } } },
        'parent@test.com'
      )
    ).toBe(false);
    expect(
      isVerifiedEmailMatch(
        { auth: { uid: 'u1', token: { email: 'parent@test.com' } } },
        'parent@test.com'
      )
    ).toBe(false);
    expect(
      isVerifiedEmailMatch(
        { auth: { uid: 'u1', token: { email: '  Parent@Test.com ', email_verified: true } } },
        'parent@test.com'
      )
    ).toBe(true);
    expect(
      isVerifiedEmailMatch(
        { auth: { uid: 'u1', token: { email: 'parent@test.com', email_verified: true } } },
        'other@test.com'
      )
    ).toBe(false);
    expect(
      isVerifiedEmailMatch(
        { auth: { uid: 'u1', token: { email: 'parent@test.com', email_verified: true } } },
        ''
      )
    ).toBe(false);
    expect(isVerifiedEmailMatch({ auth: null }, 'parent@test.com')).toBe(false);
  });

  it('safeCodeEquals trims and compares valid codes in constant time while rejecting mismatches/empty/different sizes', () => {
    expect(safeCodeEquals('DNA123', 'DNA123')).toBe(true);
    expect(safeCodeEquals('  DNA123  ', 'DNA123')).toBe(true);
    expect(safeCodeEquals('DNA123', 'DNA124')).toBe(false);
    expect(safeCodeEquals('DNA123', 'DNA12')).toBe(false);
    expect(safeCodeEquals('', '')).toBe(false);
    expect(safeCodeEquals('   ', '   ')).toBe(false);
    expect(safeCodeEquals(null, 'DNA123')).toBe(false);
    expect(safeCodeEquals('DNA123', undefined)).toBe(false);
  });

  it('assertNotRateLimited & recordRateLimitFailure enforce 5 failed attempts per 15-minute window and prune expired entries', async () => {
    const store = new Map();
    const mockDb = {
      doc: (path) => ({
        path,
        get: async () => ({
          exists: store.has(path),
          data: () => store.get(path),
        }),
      }),
      runTransaction: async (fn) => {
        const tx = {
          get: async (ref) => ({
            exists: store.has(ref.path),
            data: () => store.get(ref.path),
          }),
          set: (ref, val) => {
            store.set(ref.path, val);
          },
        };
        return fn(tx);
      },
    };

    const windowMs = 15 * 60 * 1000;
    const baseTime = 1_700_000_000_000;

    // 5 failures within window -> 6th check throws resource-exhausted
    for (let i = 0; i < 5; i++) {
      await expect(
        assertNotRateLimited(mockDb, 'linkFamily_u1', {
          maxAttempts: 5,
          windowMs,
          now: baseTime + i * 1000,
        })
      ).resolves.toBeUndefined();
      await recordRateLimitFailure(mockDb, 'linkFamily_u1', {
        windowMs,
        now: baseTime + i * 1000,
        uid: 'u1',
      });
    }

    await expect(
      assertNotRateLimited(mockDb, 'linkFamily_u1', {
        maxAttempts: 5,
        windowMs,
        now: baseTime + 10_000,
      })
    ).rejects.toMatchObject({ code: 'resource-exhausted' });

    // After 15 minutes pass, window resets cleanly
    await expect(
      assertNotRateLimited(mockDb, 'linkFamily_u1', {
        maxAttempts: 5,
        windowMs,
        now: baseTime + windowMs + 10_000,
      })
    ).resolves.toBeUndefined();
  });

  it('isCallerAdmin returns true only for admin claim or admins/{uid} doc', async () => {
    const mockDb = {
      doc: (p) => ({
        get: async () => ({ exists: p === 'artifacts/demo-dna-app/public/data/admins/uid-admin' }),
      }),
    };
    expect(
      await isCallerAdmin(
        { auth: { uid: 'uid-fake', token: { email: 'fake@dnaflagfootball.com' } } },
        mockDb,
        'demo-dna-app'
      )
    ).toBe(false);
    expect(
      await isCallerAdmin({ auth: { uid: 'uid-admin', token: {} } }, mockDb, 'demo-dna-app')
    ).toBe(true);
    expect(
      await isCallerAdmin({ auth: { uid: 'uid-claim', token: { admin: true } } }, mockDb, 'demo-dna-app')
    ).toBe(true);
  });

  it('enforceRateLimit prunes expired timestamps, enforces maxRequests, and rejects unsafe IDs', async () => {
    const store = new Map();
    const mockDb = {
      doc: (path) => ({ path }),
      runTransaction: async (fn) => {
        const tx = {
          get: async (ref) => ({
            exists: store.has(ref.path),
            data: () => store.get(ref.path),
          }),
          set: (ref, val) => {
            store.set(ref.path, val);
          },
        };
        return fn(tx);
      },
    };

    const baseTime = 1_700_000_000_000;
    // Pre-populate 1 expired timestamp + 1 recent timestamp
    store.set('_rateLimits/sendMessage_u1', {
      timestamps: [baseTime - 70 * 60 * 1000, baseTime - 5 * 60 * 1000],
    });

    // Limit 2: expired entry pruned, so 2nd active call succeeds
    await expect(
      enforceRateLimit(mockDb, 'sendMessage_u1', {
        maxRequests: 2,
        windowMs: 60 * 60 * 1000,
        now: baseTime,
        uid: 'u1',
      })
    ).resolves.toBeUndefined();

    // 3rd call within window MUST throw resource-exhausted
    await expect(
      enforceRateLimit(mockDb, 'sendMessage_u1', {
        maxRequests: 2,
        windowMs: 60 * 60 * 1000,
        now: baseTime + 1000,
        uid: 'u1',
      })
    ).rejects.toMatchObject({ code: 'resource-exhausted' });

    // Unsafe docId rejected
    await expect(
      enforceRateLimit(mockDb, '../escape', { maxRequests: 5, now: baseTime })
    ).rejects.toMatchObject({ code: 'invalid-argument' });
  });

  it('resolvePlayerPii prefers private playerPii and only falls back to public player doc when playerPii is missing', () => {
    expect(
      resolvePlayerPii(
        {
          athleteUid: 'uid-ath',
          guardianUid: 'uid-par',
          accessCode: 'LEGACY',
          athleteEmail: 'old@test.com',
          guardianEmail: 'oldpar@test.com',
        },
        {
          accessCode: '  PRIV99  ',
          athleteEmail: 'priv.ath@test.com',
          guardianEmail: 'priv.par@test.com',
          guardianName: 'Pat Private',
        }
      )
    ).toEqual({
      accessCode: 'PRIV99',
      athleteEmail: 'priv.ath@test.com',
      guardianEmail: 'priv.par@test.com',
      guardianName: 'Pat Private',
      athleteUid: 'uid-ath',
      guardianUid: 'uid-par',
    });

    expect(
      resolvePlayerPii(
        { accessCode: 'LEGACY', guardianEmail: 'legacy@test.com' },
        { guardianEmail: 'priv@test.com' }
      )
    ).toMatchObject({
      accessCode: '',
      guardianEmail: 'priv@test.com',
    });

    expect(
      resolvePlayerPii(
        {
          accessCode: 'ROLL01',
          athleteEmail: 'roll.ath@test.com',
          guardianEmail: 'roll.par@test.com',
          guardianName: 'Rollout Parent',
          athleteUid: 'uid-r1',
        },
        null
      )
    ).toEqual({
      accessCode: 'ROLL01',
      athleteEmail: 'roll.ath@test.com',
      guardianEmail: 'roll.par@test.com',
      guardianName: 'Rollout Parent',
      athleteUid: 'uid-r1',
      guardianUid: null,
    });
  });
});

describe('Pass 4 Cloud Functions Security Helpers', () => {
  it('assertAllowedImageProxyUrl restricts proxy URLs strictly to dna-ranking-app storage buckets', () => {
    expect(
      assertAllowedImageProxyUrl(
        'https://firebasestorage.googleapis.com/v0/b/dna-ranking-app.appspot.com/o/avatars%2Fplayer.jpg?alt=media'
      ).hostname
    ).toBe('firebasestorage.googleapis.com');

    expect(
      assertAllowedImageProxyUrl(
        'https://firebasestorage.googleapis.com/v0/b/dna-ranking-app.firebasestorage.app/o/avatars%2Fplayer.jpg?alt=media'
      ).hostname
    ).toBe('firebasestorage.googleapis.com');

    expect(
      assertAllowedImageProxyUrl('https://storage.googleapis.com/dna-ranking-app/avatars/player.jpg')
        .hostname
    ).toBe('storage.googleapis.com');

    const rejected = [
      'https://storage.googleapis.com/other-bucket/img.png',
      'https://firebasestorage.googleapis.com/v0/b/other-bucket/o/img.png',
      'https://evil.com/dna-ranking-app/img.png',
      'http://storage.googleapis.com/dna-ranking-app/img.png',
      'javascript:alert(1)',
    ];
    for (const bad of rejected) {
      expect(() => assertAllowedImageProxyUrl(bad), `Expected ${bad} to be rejected`).toThrow();
    }
  });

  it('sanitizeExternalHttpUrl allows http/https links and discards non-HTTP(S) links', () => {
    expect(sanitizeExternalHttpUrl('https://news.google.com/articles/123')).toBe(
      'https://news.google.com/articles/123'
    );
    expect(sanitizeExternalHttpUrl('http://example.com/camp')).toBe('http://example.com/camp');
    expect(sanitizeExternalHttpUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeExternalHttpUrl('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(sanitizeExternalHttpUrl('vbscript:msgbox(1)')).toBe('');
    expect(sanitizeExternalHttpUrl('not-a-url')).toBe('');
    expect(sanitizeExternalHttpUrl(null)).toBe('');
  });
});

describe('Pass 4.1 Pre-Deploy Hardening -- markMessageRead Approval Gate & Explicit CORS Allowlist', () => {
  it('assertApprovedMessageForRead allows approved messages and rejects pending, rejected, draft, or missing status', () => {
    expect(() => assertApprovedMessageForRead({ status: 'approved' })).not.toThrow();

    for (const invalidMsg of [
      { status: 'pending' },
      { status: 'rejected' },
      { status: 'draft' },
      { status: '' },
      {},
      null,
      undefined,
    ]) {
      expect(
        () => assertApprovedMessageForRead(invalidMsg),
        `Expected ${JSON.stringify(invalidMsg)} to be rejected`
      ).toThrow(/Only approved messages can be marked as read/);
    }
  });

  it('getAllowedOrigins enforces strict production origins and gates localhost origins to emulator mode only', () => {
    const prodOrigins = getAllowedOrigins({ isEmulator: false });
    expect(prodOrigins).toEqual(PROD_ALLOWED_ORIGINS);
    expect(prodOrigins).toContain('https://www.rushlineratings.com');
    expect(prodOrigins).toContain('https://rushlineratings.com');
    expect(prodOrigins).toContain('https://www.dnaflagratings.com');
    expect(prodOrigins).toContain('https://dnaflagratings.com');
    expect(prodOrigins).not.toContain('http://localhost:5173');
    expect(prodOrigins).not.toContain('https://evil.example.com');

    const emulatorOrigins = getAllowedOrigins({ isEmulator: true });
    for (const origin of [...PROD_ALLOWED_ORIGINS, ...EMULATOR_ALLOWED_ORIGINS]) {
      expect(emulatorOrigins).toContain(origin);
    }
    expect(emulatorOrigins).not.toContain('https://evil.example.com');
    expect(Array.isArray(ALLOWED_ORIGINS)).toBe(true);
  });

  it('functions/index.js contains zero wildcard cors: true options and configures explicit allowlists on callables', () => {
    const functionsSource = readFileSync(
      path.resolve(__dirname, '../functions/index.js'),
      'utf8'
    );
    expect(functionsSource).not.toMatch(/cors\s*:\s*true\b/);

    const activeCallables = [
      'importExternalProfile',
      'linkFamilyAccount',
      'sendMessage',
      'moderateMessage',
      'markMessageRead',
      'scanNewsNow',
      'scanCollegesNow',
      'triggerCollegeScan',
      'batchFindCollegeDomains',
      'fetchImageAsDataUrl',
      'triggerCampScan',
      'enrichMissingColleges',
      'importSeasonStats',
      'adminDeleteUser',
      'backfillLeaderboardPreview',
      'registerSelfSignupProfile',
      'sendWelcomeEmail',
    ];
    for (const fnName of activeCallables) {
      const corsOpt = functionsExports[fnName]?.__endpoint?.callableTrigger
        ? functionsExports[fnName]?.__endpoint?.cors
        : functionsExports[fnName]?.__endpoint?.cors;
      expect(corsOpt, `Expected ${fnName} not to use wildcard cors: true`).not.toBe(true);
    }
  });
});

describe('Public Leaderboard Preview Sanitizer & Cloud Function Security', () => {
  it('exports syncPublicLeaderboardPreview trigger, backfillLeaderboardPreview callable, and Step 2.9 scheduled scanners', () => {
    expect(typeof functionsExports.syncPublicLeaderboardPreview).toBe('function');
    expect(typeof functionsExports.backfillLeaderboardPreview).toBe('function');
    expect(typeof functionsExports.scheduledNewsScan).toBe('function');
    expect(typeof functionsExports.scanNewsNow).toBe('function');
    expect(typeof functionsExports.scheduledCollegeScan).toBe('function');
    expect(typeof functionsExports.scanCollegesNow).toBe('function');

    // Verify scheduledNewsScan schedule configuration
    const newsSchedule = functionsExports.scheduledNewsScan?.__endpoint?.scheduleTrigger;
    expect(newsSchedule?.schedule).toBe('0 6 * * *');
    expect(newsSchedule?.timeZone).toBe('America/New_York');
  });

  it('builds strictly allow-listed verified Top Performers (6.0+, showPublicScore !== false, <= 25), accurate counts, and strips all PII & combine splits', () => {
    const rawPlayers = [
      {
        id: 'p-hidden',
        name: 'Hidden Prospect',
        gradYear: 2027,
        primaryPos: 'QB',
        state: 'NJ',
        dnaScore: 9.9,
        isVerified: true,
        isHidden: true,
      },
      {
        id: 'p-unverified-tie',
        name: 'Avery Unverified Tie',
        gradYear: 2028,
        primaryPos: 'WR',
        state: 'fl',
        dnaScore: 9.1,
        isVerified: false,
        athleteEmail: 'avery@secret.com',
        guardianEmail: 'parent@secret.com',
        accessCode: 'SECRET123',
        scoutNotes: 'Private scout note',
        metrics: { sprint: '4.81s', shuttle: '4.21s', lDrill: '7.01s', mph: '19.1 mph' },
      },
      {
        id: 'p-verified-tie',
        name: 'Zoe Verified Tie',
        gradYear: 2027,
        primaryPos: 'QB',
        state: 'nj',
        avatar: 'https://cdn.example.com/zoe.jpg',
        dnaScore: 9.1,
        isVerified: true,
        verifiedEvent: 'Nov 2026 Combine',
        spotlightHonor: {
          label: 'Player of the Week',
          reason: 'Fastest verified shuttle in NJ',
          awardedAt: '2026-12-19',
          guardianEmail: 'zoe.parent@secret.com',
          accessCode: 'ZOE999',
        },
        athleteEmail: 'zoe@secret.com',
        guardianEmail: 'zoe.parent@secret.com',
        athletePhone: '555-0100',
        guardianPhone: '555-0101',
        familyAddress: { address: '123 Main St' },
        accessCode: 'ZOE999',
        scoutNotes: 'Confidential evaluation note',
        playerPii: { ssn: 'never' },
        metrics: { sprint: '4.88s', shuttle: '4.30s', lDrill: '7.12s', mph: '18.5 mph', catching: '95%' },
        combineHistory: [{ date: '2026-11-01', dnaScore: 9.1, metrics: { sprint: '4.88s' } }],
        speedVerifications: { sprint: 'laser', shuttle: 'laser' },
      },
      {
        id: 'p-top',
        name: 'Maya Top',
        gradYear: 2026,
        primaryPos: 'DB',
        state: 'TX',
        avatar: 'javascript:alert(1)',
        dnaScore: 9.5,
        isVerified: true,
        combineEvent: { location: 'Dallas Combine', date: '2026-11-15' },
        metrics: { sprint: '4.72s' },
      },
      { id: 'p-4', name: 'Chloe Four', gradYear: 2028, primaryPos: 'WR', state: 'CA', dnaScore: 8.8, isVerified: true },
      { id: 'p-5', name: 'Sienna Five', gradYear: 2029, primaryPos: 'ATH', state: 'NY', dnaScore: 8.5, isVerified: false },
      { id: 'p-6', name: 'Verified Six', gradYear: 2029, primaryPos: 'LB', state: 'PA', dnaScore: 8.4, isVerified: true },
      { id: 'p-7', name: 'Unverified Seven', gradYear: 2030, primaryPos: 'WR', state: 'OH', dnaScore: 7.9, isVerified: false },
      { id: 'p-below-6', name: 'Baseline Five Four', gradYear: 2029, primaryPos: 'WR', state: 'NJ', dnaScore: 5.4, isVerified: true },
      { id: 'p-opted-out', name: 'Private Score High', gradYear: 2028, primaryPos: 'QB', state: 'FL', dnaScore: 9.4, isVerified: true, showPublicScore: false },
    ];

    const preview = buildLeaderboardPreview(rawPlayers, { now: new Date('2026-12-13T12:00:00.000Z') });

    // Top-level strict allow-list
    expect(Object.keys(preview).sort()).toEqual([...PREVIEW_TOP_LEVEL_KEYS].sort());
    expect(preview.totalActive).toBe(9); // excludes hidden athlete
    expect(preview.verifiedCount).toBe(6); // Maya, Zoe, Chloe, Verified Six, Baseline Five Four, Private Score High (excludes Hidden)
    expect(preview.gradYears).toEqual([2026, 2027, 2028, 2029, 2030]);
    expect(preview.updatedAt).toBe('2026-12-13T12:00:00.000Z');
    // Only verified >= 6.0 with public score ON enter topPerformers / topFive
    expect(preview.topPerformers).toHaveLength(4);
    expect(preview.topFive).toHaveLength(4);

    // Sorting: Maya (9.5) -> Zoe Verified (9.1) -> Chloe (8.8) -> Verified Six (8.4)
    expect(preview.topPerformers.map((e) => e.playerId)).toEqual([
      'p-top',
      'p-verified-tie',
      'p-4',
      'p-6',
    ]);
    expect(preview.topPerformers.map((e) => e.rank)).toEqual([1, 2, 3, 4]);

    // Unsafe javascript: photoUrl stripped to null; verifiedEvent preserved
    expect(preview.topPerformers[0].photoUrl).toBeNull();
    expect(preview.topPerformers[1].photoUrl).toBe('https://cdn.example.com/zoe.jpg');
    expect(preview.topPerformers[1].verifiedEvent).toBe('Nov 2026 Combine');
    // spotlightHonor strictly allow-lists { label, reason, awardedAt } and strips injected PII keys
    expect(preview.topPerformers[1].spotlightHonor).toEqual({
      label: 'Player of the Week',
      reason: 'Fastest verified shuttle in NJ',
      awardedAt: '2026-12-19',
    });
    expect(Object.keys(preview.topPerformers[1].spotlightHonor).sort()).toEqual([
      'awardedAt',
      'label',
      'reason',
    ]);
    expect(preview.topPerformers[0].spotlightHonor).toBeNull();

    // Strict allow-list keys per entry & zero PII / combine-split / unverified / < 6.0 / showPublicScore:false leaks
    const forbiddenKeys = [
      'athleteEmail',
      'guardianEmail',
      'accessCode',
      'scoutNotes',
      'playerPii',
      'athletePhone',
      'guardianPhone',
      'familyAddress',
      'metrics',
      'sprint',
      'shuttle',
      'lDrill',
      'mph',
      'broad',
      'catching',
      'throwing',
      'flag',
      'combineHistory',
      'speedVerifications',
    ];
    for (const entry of preview.topPerformers) {
      expect(Object.keys(entry).sort()).toEqual([...PREVIEW_ENTRY_KEYS].sort());
      for (const badKey of forbiddenKeys) {
        expect(entry).not.toHaveProperty(badKey);
      }
    }

    const serialized = JSON.stringify(preview);
    expect(serialized).not.toContain('Avery Unverified Tie');
    expect(serialized).not.toContain('Sienna Five');
    expect(serialized).not.toContain('Unverified Seven');
    expect(serialized).not.toContain('Baseline Five Four');
    expect(serialized).not.toContain('Private Score High');
    expect(serialized).not.toContain('Hidden Prospect');
    expect(serialized).not.toContain('zoe@secret.com');
    expect(serialized).not.toContain('ZOE999');
    expect(serialized).not.toContain('Confidential evaluation note');
    expect(serialized).not.toContain('4.88s');
  });

  it('syncPublicLeaderboardPreview / buildLeaderboardPreview includes verified >= 6.0, excludes < 6.0, excludes showPublicScore: false, and caps strictly at Top 25', () => {
    const rawPlayers = [];
    // Seed 30 verified athletes with scores 9.9 down to 7.0 (all >= 6.0)
    for (let i = 0; i < 30; i += 1) {
      rawPlayers.push({
        id: `verified-top-${String(i + 1).padStart(2, '0')}`,
        name: `Top Athlete ${String(i + 1).padStart(2, '0')}`,
        gradYear: 2028,
        primaryPos: 'WR',
        state: 'NJ',
        isVerified: true,
        isHidden: false,
        dnaScore: Number((9.9 - i * 0.1).toFixed(1)),
      });
    }
    // Add edge-case athletes: exact 6.0 verified, 5.9 verified (even with showPublicScore: true), 9.95 verified with showPublicScore: false, 9.95 unverified
    rawPlayers.push(
      { id: 'exact-6', name: 'Exact Six', gradYear: 2028, primaryPos: 'DB', state: 'FL', isVerified: true, dnaScore: 6.0 },
      { id: 'below-6-optin', name: 'Below Six OptIn', gradYear: 2028, primaryPos: 'DB', state: 'FL', isVerified: true, dnaScore: 5.9, showPublicScore: true },
      { id: 'hidden-score-elite', name: 'Hidden Score Elite', gradYear: 2027, primaryPos: 'QB', state: 'TX', isVerified: true, dnaScore: 9.95, showPublicScore: false },
      { id: 'unverified-elite', name: 'Unverified Elite', gradYear: 2027, primaryPos: 'QB', state: 'TX', isVerified: false, dnaScore: 9.95 }
    );

    const preview = buildLeaderboardPreview(rawPlayers);

    // Strictly capped at Top 25 (with topFive holding top 5)
    expect(preview.topPerformers).toHaveLength(25);
    expect(preview.topFive).toHaveLength(5);
    expect(preview.topPerformers[0].playerId).toBe('verified-top-01');
    expect(preview.topPerformers[24].playerId).toBe('verified-top-25');
    expect(preview.topPerformers[24].rank).toBe(25);

    const serialized = JSON.stringify(preview);
    expect(serialized).not.toContain('verified-top-26');
    expect(serialized).not.toContain('Below Six OptIn');
    expect(serialized).not.toContain('Hidden Score Elite');
    expect(serialized).not.toContain('Unverified Elite');

    // Verify exact 6.0 verified athlete IS included when fewer than 25 higher-ranked athletes exist
    const smallPreview = buildLeaderboardPreview([
      { id: 'exact-6', name: 'Exact Six', gradYear: 2028, primaryPos: 'DB', state: 'FL', isVerified: true, dnaScore: 6.0 },
      { id: 'below-6', name: 'Below Six', gradYear: 2028, primaryPos: 'DB', state: 'FL', isVerified: true, dnaScore: 5.9 },
      { id: 'opted-out', name: 'Opted Out', gradYear: 2028, primaryPos: 'QB', state: 'NJ', isVerified: true, dnaScore: 8.8, showPublicScore: false },
    ]);
    expect(smallPreview.topPerformers.map((e) => e.playerId)).toEqual(['exact-6']);
    expect(smallPreview.topFive.map((e) => e.playerId)).toEqual(['exact-6']);
  });

  it('isAthleteVerified strictly requires boolean isVerified === true', () => {
    expect(isAthleteVerified({ isVerified: true })).toBe(true);
    expect(isAthleteVerified({ isVerified: false })).toBe(false);
    expect(isAthleteVerified({ isVerified: 'true' })).toBe(false);
    expect(isAthleteVerified({ combineHistory: [{ date: '2026-10-01' }] })).toBe(false);
    expect(isAthleteVerified(null)).toBe(false);
  });

  it('syncLeaderboardPreviewForApp rejects path-traversal appIds', async () => {
    const fakeDb = { collection: vi.fn(), doc: vi.fn() };
    await expect(syncLeaderboardPreviewForApp(fakeDb, '../evil')).rejects.toThrow(/Invalid appId/);
    await expect(syncLeaderboardPreviewForApp(fakeDb, 'app/sub')).rejects.toThrow(/Invalid appId/);
    expect(fakeDb.collection).not.toHaveBeenCalled();
  });

  it('sanitizePhotoUrl allows https: only and caps inline data:image/ payloads at 65,000 chars', () => {
    expect(sanitizePhotoUrl('https://cdn.example.com/photo.jpg')).toBe('https://cdn.example.com/photo.jpg');
    expect(sanitizePhotoUrl('http://cdn.example.com/photo.jpg')).toBeNull();
    expect(sanitizePhotoUrl('javascript:alert(1)')).toBeNull();

    const prefix = 'data:image/jpeg;base64,';
    const smallDataUrl = prefix + 'A'.repeat(100);
    const exactLimitDataUrl = prefix + 'A'.repeat(MAX_INLINE_DATA_URL_CHARS - prefix.length);
    const oversizedDataUrl = prefix + 'A'.repeat(MAX_INLINE_DATA_URL_CHARS - prefix.length + 1);

    expect(sanitizePhotoUrl(smallDataUrl)).toBe(smallDataUrl);
    expect(sanitizePhotoUrl(exactLimitDataUrl)).toBe(exactLimitDataUrl);
    expect(sanitizePhotoUrl(oversizedDataUrl)).toBeNull();
  });

  it('hasPreviewRelevantChange returns false for non-preview writes (views, gpa, hudlLink) and true for preview fields', () => {
    const base = {
      name: 'Taylor Test',
      gradYear: 2028,
      primaryPos: 'QB',
      state: 'NJ',
      dnaScore: 8.6,
      isVerified: true,
      verifiedEvent: 'Oct 2026 Combine',
      isHidden: false,
      views: 10,
      gpa: '3.80',
      hudlLink: 'https://www.hudl.com/video/1',
    };

    expect(
      hasPreviewRelevantChange(base, {
        ...base,
        views: 11,
        recentViews: [{ coach: 'Coach A', school: 'Keiser', time: 123 }],
        gpa: '3.95',
        hudlLink: 'https://www.hudl.com/video/2',
        updatedAt: Date.now(),
      })
    ).toBe(false);

    expect(hasPreviewRelevantChange(base, { ...base, dnaScore: 8.8 })).toBe(true);
    expect(hasPreviewRelevantChange(base, { ...base, isVerified: false })).toBe(true);
    expect(hasPreviewRelevantChange(base, { ...base, isHidden: true })).toBe(true);
    expect(hasPreviewRelevantChange(base, { ...base, showPublicScore: false })).toBe(true);
    expect(hasPreviewRelevantChange(base, { ...base, name: 'Taylor Updated' })).toBe(true);
    expect(hasPreviewRelevantChange(base, { ...base, avatar: 'https://cdn.example.com/new.jpg' })).toBe(true);
    expect(
      hasPreviewRelevantChange(base, {
        ...base,
        spotlightHonor: { label: 'Weekly Spotlight', reason: 'Top 40-yd dash', awardedAt: '2026-12-20' },
      })
    ).toBe(true);
    expect(
      hasPreviewRelevantChange(base, {
        ...base,
        verifiedMetrics: { sprint: '5.10s', shuttle: '4.60s' },
      })
    ).toBe(true);
  });

  it('buildLeaderboardPreview resolves non-zero overallRating for verified athletes with nested combineHistory/metrics or verifiedMetrics fallback', () => {
    const preview = buildLeaderboardPreview([
      {
        id: 'ver-nested',
        name: 'Nested Score Verified',
        gradYear: 2028,
        primaryPos: 'WR',
        state: 'NJ',
        isVerified: true,
        dnaScore: 0,
        combineHistory: [{ date: '2026-11-10', metrics: { dnaScore: 8.9, sprint: '5.10s' } }],
      },
      {
        id: 'ver-metrics-only',
        name: 'Metrics Only Verified',
        gradYear: 2028,
        grade: 10,
        primaryPos: 'ATH',
        state: 'FL',
        isVerified: true,
        dnaScore: null,
        verifiedMetrics: {
          sprint: '5.44s',
          shuttle: '4.84s',
          lDrill: '7.74s',
          flag: '76%',
          catching: '91%',
        },
      },
    ]);

    expect(preview.topFive).toHaveLength(2);
    expect(preview.topFive[0]).toMatchObject({
      playerId: 'ver-nested',
      overallRating: 8.9,
      isVerified: true,
    });
    expect(preview.topFive[1]).toMatchObject({
      playerId: 'ver-metrics-only',
      overallRating: 8.0,
      isVerified: true,
    });
  });
});

describe('Public Footer Endpoints -- subscribeBriefing & sendContactEmail Hardening', () => {
  it('exports subscribeBriefing and sendContactEmail onRequest endpoints without wildcard cors: true', () => {
    expect(typeof functionsExports.subscribeBriefing).toBe('function');
    expect(typeof functionsExports.sendContactEmail).toBe('function');
    expect(functionsExports.subscribeBriefing?.__endpoint?.cors).not.toBe(true);
    expect(functionsExports.sendContactEmail?.__endpoint?.cors).not.toBe(true);
  });

  it('hashClientIp extracts rightmost x-forwarded-for IP so spoofed leftmost values cannot bypass rate limits', () => {
    const spoofed = hashClientIp({
      headers: { 'x-forwarded-for': '198.51.100.99, 203.0.113.10' },
    });
    const spoofedArray = hashClientIp({
      headers: { 'x-forwarded-for': ['198.51.100.99', ' 203.0.113.10 , '] },
    });
    const realIp = hashClientIp({ headers: { 'x-forwarded-for': '203.0.113.10' } });
    const fakeLeftIp = hashClientIp({ headers: { 'x-forwarded-for': '198.51.100.99' } });
    const socketFallback = hashClientIp({ ip: '198.51.100.22' });

    expect(spoofed).toBe(realIp);
    expect(spoofedArray).toBe(realIp);
    expect(spoofed).not.toBe(fakeLeftIp);
    expect(realIp).toHaveLength(32);
    expect(realIp).not.toContain('203.0.113.10');
    expect(socketFallback).not.toBe(realIp);
  });

  it('validatePublicFormHeaders enforces allowlisted origins and JSON Content-Type', () => {
    const origins = ['https://www.rushlineratings.com', /^https:\/\/preview-[a-z0-9-]+\.rushlineratings\.com$/];

    expect(
      validatePublicFormHeaders(
        {
          headers: {
            origin: 'https://www.rushlineratings.com',
            'content-type': 'application/json; charset=utf-8',
          },
        },
        origins
      )
    ).toEqual({ ok: true });

    expect(
      validatePublicFormHeaders(
        {
          headers: {
            origin: 'https://preview-pr12.rushlineratings.com',
            'content-type': 'APPLICATION/JSON; charset=utf-8',
          },
        },
        origins
      )
    ).toEqual({ ok: true });

    expect(
      validatePublicFormHeaders(
        {
          headers: {
            origin: 'https://evil.example.com',
            'content-type': 'application/json',
          },
        },
        origins
      )
    ).toMatchObject({ status: 403, error: 'Forbidden origin.' });

    expect(
      validatePublicFormHeaders(
        {
          headers: {
            origin: 'https://www.rushlineratings.com',
            'content-type': 'text/plain',
          },
        },
        origins
      )
    ).toMatchObject({ status: 415, error: 'Content-Type must be application/json.' });

    expect(
      validatePublicFormHeaders(
        {
          headers: {
            origin: 'https://www.rushlineratings.com',
          },
        },
        origins
      )
    ).toMatchObject({ status: 415, error: 'Content-Type must be application/json.' });

    expect(
      validatePublicFormHeaders(
        {
          headers: {
            'content-type': 'application/json',
          },
        },
        origins
      )
    ).toEqual({ ok: true });
  });

  it('parseJsonBody parses plain objects and JSON strings safely, rejecting arrays and malformed JSON', () => {
    expect(parseJsonBody({ body: { email: 'a@b.com' } })).toEqual({ email: 'a@b.com' });
    expect(parseJsonBody({ body: '{"email":"a@b.com"}' })).toEqual({ email: 'a@b.com' });
    expect(parseJsonBody({ body: '[1,2,3]' })).toBeNull();
    expect(parseJsonBody({ body: '{bad-json' })).toBeNull();
  });

  it('validateBriefingPayload handles honeypot, normalizes valid email, and rejects invalid/CR-LF/oversized emails', () => {
    expect(validateBriefingPayload({ email: 'bot@spam.com', website: 'https://spam.example' })).toEqual({
      honeypot: true,
    });
    expect(validateBriefingPayload({ email: '  Parent@Example.COM  ', website: '' })).toEqual({
      honeypot: false,
      email: 'parent@example.com',
    });

    for (const bad of [
      '',
      'not-an-email',
      'a@b',
      'user@example.com\r\nBcc: evil@example.com',
      `${'a'.repeat(245)}@example.com`,
      null,
    ]) {
      const res = validateBriefingPayload({ email: bad, website: '' });
      expect(res.honeypot).toBe(false);
      expect(typeof res.error).toBe('string');
    }
  });

  it('validateContactPayload enforces honeypot, name CR/LF stripping, role allowlist, and message bounds (10-2000)', () => {
    expect(
      validateContactPayload({
        name: 'Bot',
        email: 'bot@example.com',
        role: 'Parent',
        message: 'Spam message payload here',
        website: 'http://bot.invalid',
      })
    ).toEqual({ honeypot: true });

    const ok = validateContactPayload({
      name: '  Coach\r\nJordan  ',
      email: '  Coach@School.EDU ',
      role: 'College Coach',
      message: '  Interested in attending the upcoming NJ clinic.  ',
      website: '',
    });
    expect(ok).toEqual({
      honeypot: false,
      data: {
        name: 'Coach Jordan',
        email: 'coach@school.edu',
        role: 'College Coach',
        message: 'Interested in attending the upcoming NJ clinic.',
      },
    });

    expect(CONTACT_ROLES).toEqual([
      'Athlete',
      'Parent',
      'College Coach',
      'Event / Clinic Organizer',
      'General Inquiry',
    ]);

    expect(
      validateContactPayload({
        name: 'A'.repeat(101),
        email: 'ok@example.com',
        role: 'Parent',
        message: 'Valid message length here.',
      }).error
    ).toBeTruthy();

    expect(
      validateContactPayload({
        name: 'Valid Name',
        email: 'ok@example.com',
        role: 'Unknown Role',
        message: 'Valid message length here.',
      }).error
    ).toBeTruthy();

    expect(
      validateContactPayload({
        name: 'Valid Name',
        email: 'ok@example.com',
        role: 'Athlete',
        message: 'Too short',
      }).error
    ).toBeTruthy();

    expect(
      validateContactPayload({
        name: 'Valid Name',
        email: 'ok@example.com',
        role: 'Athlete',
        message: 'M'.repeat(2001),
      }).error
    ).toBeTruthy();
  });

  it('buildContactEmailPayload builds plain-text Resend payload with sanitized headers and zero HTML', () => {
    const payload = buildContactEmailPayload({
      name: 'Taylor Parent',
      email: 'taylor@example.com',
      role: 'Parent',
      message: 'Question about clinic registration & profile verification.',
      now: new Date('2026-12-16T18:00:00.000Z'),
    });

    expect(payload.from).toBe('RushLine Ratings <noreply@rushlineratings.com>');
    expect(payload.to).toEqual(['support@rushlineratings.com']);
    expect(payload.reply_to).toBe('taylor@example.com');
    expect(payload.subject).toBe('[RushLine Contact - Parent] Taylor Parent');
    expect(payload.html).toBeUndefined();
    expect(payload.text).toContain('Name: Taylor Parent');
    expect(payload.text).toContain('Email: taylor@example.com');
    expect(payload.text).toContain('Role / Topic: Parent');
    expect(payload.text).toContain('Timestamp (UTC): 2026-12-16T18:00:00.000Z');
    expect(payload.text).toContain('Question about clinic registration & profile verification.');
  });

  it('exports registerSelfSignupProfile and sendWelcomeEmail callables without wildcard cors: true', () => {
    expect(typeof functionsExports.registerSelfSignupProfile).toBe('function');
    expect(typeof functionsExports.sendWelcomeEmail).toBe('function');
    expect(functionsExports.registerSelfSignupProfile?.__endpoint?.cors).not.toBe(true);
    expect(functionsExports.sendWelcomeEmail?.__endpoint?.cors).not.toBe(true);
  });

  it('generateServerAccessCode produces 10-char unambiguous uppercase codes', () => {
    const code = generateServerAccessCode();
    expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/);
  });

  it('validateSelfSignupPayload validates Athlete and Parent inputs and rejects unsafe/invalid fields', () => {
    const athleteOk = validateSelfSignupPayload({
      appId: 'demo-dna-app',
      role: 'athlete',
      fullName: '  Maya\r\nRodriguez  ',
      gradYear: '2028',
      primaryPos: 'qb',
      state: 'nj',
      city: 'Morristown',
      highSchoolOrClub: 'DNA Flag',
      phone: '555-123-4567',
      guardianEmail: 'Parent@Example.COM',
    });
    expect(athleteOk).toMatchObject({
      appId: 'demo-dna-app',
      role: 'athlete',
      fullName: 'Maya Rodriguez',
      athleteName: 'Maya Rodriguez',
      gradYear: 2028,
      primaryPos: 'QB',
      state: 'NJ',
      city: 'Morristown',
      externalClub: 'DNA Flag',
      phone: '555-123-4567',
      guardianEmail: 'parent@example.com',
    });

    const parentOk = validateSelfSignupPayload({
      appId: 'demo-dna-app',
      role: 'parent',
      fullName: 'Jordan Smith',
      athleteName: 'Taylor Smith',
      gradYear: 2029,
      primaryPos: 'WR',
      state: 'FL',
    });
    expect(parentOk.athleteName).toBe('Taylor Smith');
    expect(parentOk.fullName).toBe('Jordan Smith');

    expect(() =>
      validateSelfSignupPayload({
        appId: '../evil',
        role: 'athlete',
        fullName: 'Maya',
        gradYear: 2028,
        primaryPos: 'QB',
        state: 'NJ',
      })
    ).toThrow(/Invalid appId/);

    expect(() =>
      validateSelfSignupPayload({
        appId: 'demo-dna-app',
        role: 'admin',
        fullName: 'Maya',
        gradYear: 2028,
        primaryPos: 'QB',
        state: 'NJ',
      })
    ).toThrow(/Invalid role/);

    expect(() =>
      validateSelfSignupPayload({
        appId: 'demo-dna-app',
        role: 'athlete',
        fullName: 'Maya',
        gradYear: 2010,
        primaryPos: 'QB',
        state: 'NJ',
      })
    ).toThrow(/graduation year/i);

    expect(() =>
      validateSelfSignupPayload({
        appId: 'demo-dna-app',
        role: 'athlete',
        fullName: 'Maya',
        gradYear: 2028,
        primaryPos: 'QB',
        state: 'New Jersey',
      })
    ).toThrow(/2-letter state/i);

    expect(() =>
      validateSelfSignupPayload({
        appId: 'demo-dna-app',
        role: 'athlete',
        fullName: 'Maya',
        gradYear: 2028,
        primaryPos: 'QB',
        state: 'NJ',
        guardianEmail: 'bad-email',
      })
    ).toThrow(/parent\/guardian email/i);
  });

  it('buildWelcomeEmailPayload builds escaped role-tailored Resend payloads with RushLine sender & support reply-to', () => {
    const athleteMail = buildWelcomeEmailPayload({
      role: 'athlete',
      name: '<script>alert(1)</script> Maya',
      email: 'Maya@Example.com',
    });
    expect(athleteMail.from).toBe('RushLine Ratings <noreply@rushlineratings.com>');
    expect(athleteMail.to).toEqual(['maya@example.com']);
    expect(athleteMail.reply_to).toBe('support@rushlineratings.com');
    expect(athleteMail.html).not.toContain('<script>');
    expect(athleteMail.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; Maya');
    expect(athleteMail.html).toContain('https://www.rushlineratings.com/athlete');
    expect(athleteMail.html).toContain('https://www.rushlineratings.com/colleges');
    expect(athleteMail.text).toContain('support@rushlineratings.com');

    const parentMail = buildWelcomeEmailPayload({
      role: 'parent',
      name: 'Jordan Parent',
      email: 'parent@example.com',
    });
    expect(parentMail.html).toContain('https://www.rushlineratings.com/parent');
    expect(parentMail.html).toContain('https://www.rushlineratings.com/guides/recruiting-timeline');

    const recruiterMail = buildWelcomeEmailPayload({
      role: 'recruiter',
      name: 'Coach Miller',
      email: 'coach@university.edu',
    });
    expect(recruiterMail.html).toContain('https://www.rushlineratings.com/scout');
    expect(recruiterMail.html).toContain('support@rushlineratings.com');
  });
});

describe('Clinic Access Code Linking & Admin Merge Callables -- Security & Scoring Parity', () => {
  it('exports linkClinicAccessCode and adminMergeAthleteRecords with enforceAppCheck, maxInstances: 10, explicit CORS allowlist, and zero onSchedule functions', () => {
    expect(typeof functionsExports.linkClinicAccessCode).toBe('function');
    expect(typeof functionsExports.adminMergeAthleteRecords).toBe('function');

    const linkEndpoint = functionsExports.linkClinicAccessCode?.__endpoint;
    const mergeEndpoint = functionsExports.adminMergeAthleteRecords?.__endpoint;

    expect(linkEndpoint?.callableTrigger).toBeDefined();
    expect(mergeEndpoint?.callableTrigger).toBeDefined();
    expect(linkEndpoint?.maxInstances).toBe(10);
    expect(mergeEndpoint?.maxInstances).toBe(10);
    expect(linkEndpoint?.cors).not.toBe(true);
    expect(mergeEndpoint?.cors).not.toBe(true);

    // Inspect functions/index.js contract directly to verify enforceAppCheck: true & secret declarations
    const indexSrc = readFileSync(path.resolve(__dirname, '../functions/index.js'), 'utf8');
    expect(indexSrc).toMatch(/exports\.linkClinicAccessCode\s*=\s*onCall\s*\(\s*\{[\s\S]*?enforceAppCheck:\s*true[\s\S]*?cors:\s*ALLOWED_ORIGINS[\s\S]*?maxInstances:\s*10[\s\S]*?secrets:\s*\[clinicCodePepper\]/);
    expect(indexSrc).toMatch(/exports\.adminMergeAthleteRecords\s*=\s*onCall\s*\(\s*\{[\s\S]*?enforceAppCheck:\s*true[\s\S]*?cors:\s*ALLOWED_ORIGINS[\s\S]*?maxInstances:\s*10[\s\S]*?secrets:\s*\[resendApiKey\]/);
    expect(indexSrc).not.toMatch(/guardian-email-mismatch/);
    expect(linkEndpoint?.scheduleTrigger).toBeUndefined();
    expect(mergeEndpoint?.scheduleTrigger).toBeUndefined();
  });

  it('maintains 100% mathematical parity between functions/dnaScoreServer.js and src/utils/dnaScore.js across positions, MS scaling, Max Speed display-only, and blank inputs', () => {
    expect(DNA_SCORE_VERSION).toBe('2.2');

    const sampleMetrics = [
      { shuttle: 4.84, threeCone: 7.74, forty: 5.44, vertical: 22.0, broad: 85.0, flagPull: 76, catching: 91, throwing: 79, mph: 19.5 },
      { shuttle: 5.25, threeCone: 8.32, forty: 5.95, vertical: 16.5, broad: 74.0, flagPull: 56, catching: 79, throwing: 64, mph: 14.2 },
      { shuttle: 4.65, threeCone: 7.45, forty: 5.20, vertical: 24.0, broad: 88.5, flagPull: 85, catching: 95, throwing: 86 },
      { shuttle: 5.09, forty: 5.79, threeCone: '', vertical: null, broad: '', flagPull: null, catching: undefined },
      { shuttle: '', threeCone: '', forty: '', vertical: '', broad: '', flagPull: '', catching: '' },
    ];

    for (const pos of ['WR', 'DB', 'LB', 'RUSHER', 'QB', 'ATH']) {
      for (const grade of [6, 7, 8, 10, 12]) {
        for (const timing of ['laser', 'hand']) {
          for (const metrics of sampleMetrics) {
            const clientRes = calculateClientDNAScore(metrics, pos, timing, grade);
            const serverRes = calculateServerDNAScore(metrics, pos, timing, grade);
            expect(serverRes).toEqual(clientRes);
          }
        }
      }
    }

    // Strict client/server parity with jumps included and unverified flags set (zero jump penalty; +0.20s timed runs only)
    const unverifiedJumpOpts = {
      metrics: { forty: 5.44, shuttle: 4.84, threeCone: 7.74, vertical: 22.0, broad: 85.0 },
      position: 'WR',
      grade: 10,
      timingMethod: 'hand',
      isHandTimed: true,
      isUnverified: true,
      speedVerifications: {
        sprint: 'stopwatch',
        shuttle: 'stopwatch',
        lDrill: 'stopwatch',
        vertical: 'unverified',
        broad: 'unverified',
      },
    };
    const clientUnverifiedJumps = calculateClientDNAScore(unverifiedJumpOpts);
    const serverUnverifiedJumps = calculateServerDNAScore(unverifiedJumpOpts);
    expect(serverUnverifiedJumps).toEqual(clientUnverifiedJumps);
    expect(serverUnverifiedJumps.subScores.vertical).toBe(8.0);
    expect(serverUnverifiedJumps.subScores.broad).toBe(8.0);
    expect(serverUnverifiedJumps.score).toBe(7.1);

    const jumpsOnlyVerifiedClient = calculateClientDNAScore({ vertical: 22.0, broad: 85.0 }, 'ATH', 'laser', 10);
    const jumpsOnlyUnverifiedServer = calculateServerDNAScore({
      metrics: { vertical: 22.0, broad: 85.0 },
      position: 'ATH',
      grade: 10,
      timingMethod: 'unverified',
      isUnverified: true,
      speedVerifications: { vertical: 'unverified', broad: 'unverified' },
    });
    expect(jumpsOnlyUnverifiedServer.score).toBe(jumpsOnlyVerifiedClient.score);
    expect(jumpsOnlyUnverifiedServer.subScores).toEqual(jumpsOnlyVerifiedClient.subScores);

    // Max Speed (10m fly) remains strictly display-only on server
    const base = { shuttle: 4.97, threeCone: 7.92, forty: 5.62, flagPull: 69, catching: 87 };
    const slow = calculateServerDNAScore({ ...base, mph: 12.0, fly10m: 1.9 }, 'WR', 'laser', 10);
    const fast = calculateServerDNAScore({ ...base, mph: 22.0, fly10m: 1.0 }, 'WR', 'laser', 10);
    expect(fast.score).toBe(slow.score);
    expect(calculateServerMaxSpeedMph(1.25)).toBe(calculateClientMaxSpeedMph(1.25));
    expect(calculateServerMaxSpeedMph('')).toBeNull();
  });

  it('validates & hashes clinic access codes cleanly with uniform invalid-argument errors', () => {
    expect(normalizeClinicAccessCode('  dna-2026-ab12  ')).toBe('DNA-2026-AB12');

    for (const bad of ['', 'SHORT', 'A'.repeat(25), 'BAD/PATH1', 'CODE WITH SPACE', null, 12345678]) {
      expect(() => normalizeClinicAccessCode(bad)).toThrow('Invalid or expired code.');
    }

    const h1 = hashClinicCode('DNA-2026-AB12', 'pepper-secret');
    const h2 = hashClinicCode('DNA-2026-AB12', 'pepper-secret');
    const h3 = hashClinicCode('DNA-2026-AB12', 'different-pepper');
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
    expect(h1).not.toBe(h3);
    expect(() => hashClinicCode('DNA-2026-AB12', '')).toThrow(/temporarily unavailable/i);
  });

  it('enforces strict player ownership (IDOR guard), timestamp parsing, and silent anomaly detection', () => {
    expect(isStrictPlayerRecordOwner('uid-1', { ownerUid: 'uid-1' })).toBe(true);
    expect(isStrictPlayerRecordOwner('uid-2', { ownerUid: 'uid-1' })).toBe(false);
    expect(
      isStrictPlayerRecordOwner('uid-2', {
        ownerUid: 'uid-1',
        athleteUid: 'uid-2',
        guardianUid: 'uid-3',
      })
    ).toBe(false);
    expect(isStrictPlayerRecordOwner('uid-1', { athleteUid: 'uid-1' })).toBe(true);
    expect(isStrictPlayerRecordOwner('uid-1', { guardianUid: 'uid-1' })).toBe(true);
    expect(isStrictPlayerRecordOwner('uid-2', { athleteUid: 'uid-1', guardianUid: 'uid-3' })).toBe(false);

    expect(toEpochMillis(1700000000000)).toBe(1700000000000);
    expect(toEpochMillis({ toMillis: () => 1700000005000 })).toBe(1700000005000);
    expect(toEpochMillis(null)).toBeNull();

    // Normal close self-reported vs clinic-verified -> no anomaly
    const normal = detectMetricAnomalies({
      selfReportedMetrics: { sprint: '5.60s', shuttle: '5.05s', lDrill: '8.00s' },
      verifiedMetrics: { sprint: '5.68s', shuttle: '5.10s', lDrill: '8.08s' },
    });
    expect(normal.isAnomaly).toBe(false);

    // Extreme self-reported outlier vs laser-verified -> flagged for admin review
    const outlier = detectMetricAnomalies({
      selfReportedMetrics: { sprint: '4.10s', shuttle: '4.00s' },
      verifiedMetrics: { sprint: '5.80s', shuttle: '5.20s' },
    });
    expect(outlier.isAnomaly).toBe(true);
    expect(outlier.flaggedMetrics).toContain('forty');
    expect(outlier.flaggedMetrics).toContain('shuttle');
  });

  it('strips all raw minor PII from auditLogs metadata and builds plainspoken light-theme Resend merge confirmation emails', () => {
    const sanitizedMetrics = sanitizeVerifiedMetricsMap({
      sprint: '5.32s',
      mph: '18.1 mph',
      guardianEmail: 'secret@parent.com',
      accessCode: 'SECRET123',
    });
    expect(sanitizedMetrics).toEqual({ sprint: '5.32s', mph: '18.1 mph' });

    const auditMeta = buildSanitizedPlayerAuditMeta({
      isVerified: true,
      isHidden: false,
      dnaScore: 8.4,
      dnaScoreVersion: '2.1',
      ownerUid: 'uid-1',
      athleteEmail: 'minor@test.com',
      guardianEmail: 'parent@test.com',
      guardianPhone: '555-9999',
      familyAddress: { address: '123 Main St' },
      accessCode: 'DNA99999',
    });
    expect(auditMeta.isVerified).toBe(true);
    expect(auditMeta.dnaScore).toBe(8.4);
    expect(auditMeta.hasOwnerUid).toBe(true);
    expect(JSON.stringify(auditMeta)).not.toContain('minor@test.com');
    expect(JSON.stringify(auditMeta)).not.toContain('parent@test.com');
    expect(JSON.stringify(auditMeta)).not.toContain('555-9999');
    expect(JSON.stringify(auditMeta)).not.toContain('123 Main St');
    expect(JSON.stringify(auditMeta)).not.toContain('DNA99999');

    const mail = buildMergeConfirmationEmailPayload({
      email: 'Parent@Example.COM',
      athleteName: '<b>Maya</b> Test',
      targetPlayerId: 'player-canonical-1',
    });
    expect(mail.from).toBe('RushLine Ratings <noreply@rushlineratings.com>');
    expect(mail.to).toEqual(['parent@example.com']);
    expect(mail.reply_to).toBe('support@rushlineratings.com');
    expect(mail.html).toContain('background-color: #ffffff');
    expect(mail.html).not.toContain('<b>Maya</b>');
    expect(mail.html).toContain('&lt;b&gt;Maya&lt;/b&gt; Test');
    expect(mail.html).toContain('https://www.rushlineratings.com/athlete/player-canonical-1');
    expect(mail.text).toContain('support@rushlineratings.com');
    expect(sha256Hex('parent@example.com')).toHaveLength(64);
  });

  it('exports adminImportClinicCodes with enforceAppCheck: true, cors: ALLOWED_ORIGINS, maxInstances: 10, and secrets: [clinicCodePepper]', () => {
    expect(typeof functionsExports.adminImportClinicCodes).toBe('function');

    const importEndpoint = functionsExports.adminImportClinicCodes?.__endpoint;
    expect(importEndpoint?.callableTrigger).toBeDefined();
    expect(importEndpoint?.maxInstances).toBe(10);
    expect(importEndpoint?.cors).not.toBe(true);

    const indexSrc = readFileSync(path.resolve(__dirname, '../functions/index.js'), 'utf8');
    expect(indexSrc).toMatch(
      /exports\.adminImportClinicCodes\s*=\s*onCall\s*\(\s*\{[\s\S]*?enforceAppCheck:\s*true[\s\S]*?cors:\s*ALLOWED_ORIGINS[\s\S]*?maxInstances:\s*10[\s\S]*?secrets:\s*\[clinicCodePepper\]/
    );
    expect(indexSrc).toMatch(/exports\.adminImportClinicCodes[\s\S]*?await assertAdmin\(request, db, data\.appId\)/);
  });

  it('rejects non-admins and email-domain shortcuts in assertAdmin (zero domain-based bypasses)', async () => {
    const emptyDb = {
      doc: () => ({ get: async () => ({ exists: false }) }),
    };

    for (const email of [
      'athlete@gmail.com',
      'fakeadmin@dnaflagfootball.com',
      'spoof@rushlineratings.com',
    ]) {
      await expect(
        assertAdmin(
          { auth: { uid: 'uid-non-admin', token: { email, email_verified: true } } },
          emptyDb,
          'demo-dna-app'
        )
      ).rejects.toMatchObject({ code: 'permission-denied' });
    }
  });

  it('enforces the 250-row batch cap, generates RL-XXXX-XXXX lookalike-free codes, skips invalid rows, and keeps zero plaintext codes or emails in auditLogs and clinicCodes', () => {
    expect(CLINIC_IMPORT_MAX_ROWS).toBe(250);

    // Reject empty and > 250 rows
    expect(() =>
      prepareClinicImportBatch({
        rows: [],
        clinicCohortId: 'feb-2027-tryouts',
        pepper: 'test-pepper',
        actorUid: 'uid-admin-1',
      })
    ).toThrow(/At least one CSV row/);

    const oversized = Array.from({ length: 251 }, (_, i) => ({
      athlete_name: `Athlete ${i}`,
      guardian_email: `parent${i}@example.com`,
    }));
    expect(() =>
      prepareClinicImportBatch({
        rows: oversized,
        clinicCohortId: 'feb-2027-tryouts',
        pepper: 'test-pepper',
        actorUid: 'uid-admin-1',
      })
    ).toThrow(/maximum 250 rows/i);

    // Code generator uses 12-char RL-XXXX-XXXX with lookalike-free alphabet
    const sampleCode = generateClinicAccessCode();
    expect(sampleCode).toMatch(/^RL-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
    expect(sampleCode).toHaveLength(12);
    expect(CLINIC_CODE_ALPHABET).not.toMatch(/[ILO01]/);

    // Prepare mixed valid + invalid batch
    const now = 1770000000000;
    const plan = prepareClinicImportBatch({
      rows: [
        {
          athlete_name: 'Maya Prospect',
          guardian_email: 'Parent.Maya@Example.COM',
          primary_pos: 'qb',
          grad_year: '2028',
          forty: '5.35s',
          shuttle: '4.80s',
          l_drill: 'N/A',
          catching: '',
          mph: '18.2 mph',
        },
        {
          athlete_name: '',
          guardian_email: 'missingname@example.com',
        },
        {
          athlete_name: 'Bad Email Kid',
          guardian_email: 'not-an-email',
        },
      ],
      clinicCohortId: 'feb-2027-tryouts',
      expiresDays: 365, // should clamp to 180
      pepper: 'test-pepper-secret',
      actorUid: 'uid-admin-1',
      now,
    });

    expect(plan.clinicCohortId).toBe('feb-2027-tryouts');
    expect(plan.expiresDays).toBe(180);
    expect(plan.codeWrites).toHaveLength(1);
    expect(plan.skippedRows).toHaveLength(2);
    expect(plan.mailerliteRows).toHaveLength(1);

    const mlRow = plan.mailerliteRows[0];
    expect(mlRow.email).toBe('parent.maya@example.com');
    expect(mlRow.athlete_name).toBe('Maya Prospect');
    expect(mlRow.clinic_cohort_id).toBe('feb-2027-tryouts');
    expect(mlRow.clinic_access_code).toMatch(/^RL-[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    // Verify clinicCodes doc stores only hashes + sanitized laser metrics (no plaintext code or raw email)
    const write = plan.codeWrites[0];
    expect(write.codeHash).toBe(hashClinicCode(mlRow.clinic_access_code, 'test-pepper-secret'));
    expect(write.docData.status).toBe('unused');
    expect(write.docData.primaryPos).toBe('QB');
    expect(write.docData.gradYear).toBe(2028);
    expect(write.docData.expectedGuardianEmailHash).toBe(sha256Hex('parent.maya@example.com'));
    expect(write.docData.speedVerifications).toEqual({
      sprint: 'laser',
      shuttle: 'laser',
      lDrill: 'laser',
    });
    expect(write.docData.verifiedMetrics).toEqual({
      sprint: '5.35s',
      forty: '5.35s',
      shuttle: '4.80s',
      mph: '18.2 mph',
    });
    expect(write.docData.expiresAt).toBe(now + 180 * 24 * 60 * 60 * 1000);

    const serializedCodeDoc = JSON.stringify(write.docData);
    expect(serializedCodeDoc).not.toContain(mlRow.clinic_access_code);
    expect(serializedCodeDoc).not.toContain('parent.maya@example.com');

    // Verify auditLogs summary contains zero plaintext codes, raw emails, or athlete names
    expect(plan.auditLog).toEqual({
      action: 'adminImportClinicCodes',
      actorUid: 'uid-admin-1',
      clinicCohortId: 'feb-2027-tryouts',
      createdCount: 1,
      skippedCount: 2,
      createdAt: now,
    });
    const serializedAudit = JSON.stringify(plan.auditLog);
    expect(serializedAudit).not.toContain(mlRow.clinic_access_code);
    expect(serializedAudit).not.toContain('parent.maya@example.com');
    expect(serializedAudit).not.toContain('Maya Prospect');
  });

  it('strictly parses metric units, fails closed on intra-batch code collision, and enforces slug format on clinicCohortId', () => {
    // 1. Strict metric string regex rejects malformed strings while accepting valid numeric + unit strings
    expect(
      sanitizeVerifiedMetricsMap({
        sprint: '5.35s',
        mph: '18.2 mph',
        catching: '85%',
        shuttle: '1st',
        lDrill: 'N/A 2',
        forty: '5.2 - 5.4',
      })
    ).toEqual({
      sprint: '5.35s',
      mph: '18.2 mph',
      catching: '85%',
    });

    // 2. Fail closed with internal HttpsError on intra-batch collision (deterministic RNG returning 0)
    expect(() =>
      prepareClinicImportBatch({
        rows: [
          { athlete_name: 'Athlete One', guardian_email: 'one@example.com' },
          { athlete_name: 'Athlete Two', guardian_email: 'two@example.com' },
        ],
        clinicCohortId: 'feb-2027-tryouts',
        pepper: 'test-pepper',
        actorUid: 'uid-admin-1',
        randomIntFn: () => 0,
      })
    ).toThrow(expect.objectContaining({ code: 'internal' }));

    // 3. Enforce strict slug format on clinicCohortId (rejects spaces and special characters)
    for (const badCohort of ['feb 2027!', 'feb 2027', '-leading-dash', 'cohort/2027', 'cohort"quote']) {
      expect(() =>
        prepareClinicImportBatch({
          rows: [{ athlete_name: 'Athlete One', guardian_email: 'one@example.com' }],
          clinicCohortId: badCohort,
          pepper: 'test-pepper',
          actorUid: 'uid-admin-1',
        })
      ).toThrow(expect.objectContaining({ code: 'invalid-argument' }));
    }
  });

  it('linkFamilyAccount atomically syncs athleteUid/guardianUid/guardianUids + updatedAt onto public players doc without PII and preserves transactional rate limiting', () => {
    const indexSrc = readFileSync(path.resolve(__dirname, '../functions/index.js'), 'utf8');
    const match = indexSrc.match(/exports\.linkFamilyAccount\s*=\s*onCall\([\s\S]*?^}\);/m);
    expect(match).not.toBeNull();
    const linkSrc = match[0];

    expect(linkSrc).toContain('db.runTransaction(async (tx)');
    expect(linkSrc).toContain('tx.get(rateLimitRef)');
    expect(linkSrc).toContain('tx.get(athleteRateLimitRef)');
    expect(linkSrc).toContain('const publicUpdates = { updatedAt: now };');
    expect(linkSrc).toContain('FieldValue.arrayUnion');
    expect(linkSrc).toContain('if (!existingGuardianUid)');
    expect(linkSrc).toContain('publicUpdates.guardianUid = uid;');
    expect(linkSrc).toContain('publicUpdates.athleteUid = uid;');
    expect(linkSrc).toContain('tx.update(playerRef, publicUpdates);');
    expect(linkSrc).toContain('tx.set(userDocRef, {');
    expect(linkSrc).toContain('linkedAthleteId: cleanAthleteId,');
    expect(linkSrc).toContain('linkedAt: now,');
    // Must NEVER write PII email/phone/address onto publicUpdates
    expect(linkSrc).not.toMatch(/publicUpdates\.(athleteEmail|guardianEmail|parentEmail|email|athletePhone|guardianPhone|guardianName|familyAddress|accessCode)\b/);
  });

  it('backfill-player-uids.js defaults to dry-run, syncs missing athleteUid and multi-parent guardianUids without PII, skips NOT_FOUND and athlete CONFLICT, and batches <= 400 ops on --apply', async () => {
    expect(parseBackfillUidArgs([])).toMatchObject({ dryRun: false, apply: false });
    expect(parseBackfillUidArgs(['--dry-run'])).toMatchObject({ dryRun: true, apply: false });
    expect(parseBackfillUidArgs(['--apply'])).toMatchObject({ dryRun: false, apply: true });
    expect(() => parseBackfillUidArgs(['--dry-run', '--apply'])).toThrow(/Cannot pass both/);

    const appId = 'demo-dna-app';
    const base = `artifacts/${appId}/public/data`;

    const buildMockDb = () => {
      const store = new Map([
        [
          `${base}/players/5ise2sCUuHcqqEHnrSCg`,
          { name: 'Half Linked Athlete', gradYear: 2028 },
        ],
        [
          `${base}/players/player-synced`,
          { name: 'Already Synced', athleteUid: 'uid-synced', guardianUid: 'uid-parent-1' },
        ],
        [
          `${base}/players/player-conflict`,
          { name: 'Conflict Player', athleteUid: 'uid-original-owner' },
        ],
      ]);

      const collections = new Map([
        [
          `${base}/athletes`,
          [
            {
              id: '1I1PQuyzE2Vr219cZrsVbLnlnvP2',
              data: {
                uid: '1I1PQuyzE2Vr219cZrsVbLnlnvP2',
                linkedAthleteId: '5ise2sCUuHcqqEHnrSCg',
                role: 'athlete',
                email: 'secret.minor@example.com',
                phone: '555-0100',
              },
            },
            {
              id: 'uid-synced',
              data: { uid: 'uid-synced', linkedAthleteId: 'player-synced', role: 'athlete' },
            },
            {
              id: 'uid-missing-player',
              data: { uid: 'uid-missing-player', linkedAthleteId: 'player-does-not-exist', role: 'athlete' },
            },
            {
              id: 'uid-intruder',
              data: { uid: 'uid-intruder', linkedAthleteId: 'player-conflict', role: 'athlete' },
            },
          ],
        ],
        [
          `${base}/parents`,
          [
            {
              id: 'uid-parent-new',
              data: {
                uid: 'uid-parent-new',
                linkedAthleteId: '5ise2sCUuHcqqEHnrSCg',
                role: 'parent',
                email: 'secret.parent@example.com',
              },
            },
            {
              id: 'uid-parent-second',
              data: {
                uid: 'uid-parent-second',
                linkedAthleteId: 'player-synced',
                role: 'parent',
                email: 'secret.parent2@example.com',
              },
            },
          ],
        ],
        [`${base}/families`, []],
      ]);

      const committedBatches = [];

      const applyPatchToDoc = (current, patch) => {
        const next = { ...current };
        for (const [k, v] of Object.entries(patch)) {
          if (v && typeof v === 'object' && Array.isArray(v.elements)) {
            const existingArr = Array.isArray(next[k]) ? [...next[k]] : [];
            for (const el of v.elements) {
              if (!existingArr.includes(el)) existingArr.push(el);
            }
            next[k] = existingArr;
          } else {
            next[k] = v;
          }
        }
        return next;
      };

      const db = {
        collection: (colPath) => ({
          get: async () => ({
            docs: (collections.get(colPath) || []).map((entry) => ({
              id: entry.id,
              data: () => entry.data,
            })),
          }),
          doc: (docId) => {
            const fullPath = `${colPath}/${docId}`;
            return {
              path: fullPath,
              get: async () => ({
                exists: store.has(fullPath),
                ref: { path: fullPath },
                data: () => store.get(fullPath),
              }),
            };
          },
        }),
        batch: () => {
          const ops = [];
          return {
            update: (ref, patch) => {
              ops.push({ path: ref.path, patch });
            },
            commit: async () => {
              committedBatches.push(ops);
              for (const op of ops) {
                store.set(op.path, applyPatchToDoc(store.get(op.path) || {}, op.patch));
              }
            },
          };
        },
      };

      return { db, store, committedBatches };
    };

    // 1. Dry-run performs ZERO writes
    const dryEnv = buildMockDb();
    const drySummary = await processBackfillUidApp(dryEnv.db, appId, { apply: false });
    expect(drySummary).toMatchObject({
      scanned: 6,
      alreadySynced: 1,
      toUpdate: 3,
      updated: 0,
      notFound: 1,
      conflicts: 1,
      batchesCommitted: 0,
    });
    expect(dryEnv.committedBatches).toHaveLength(0);
    expect(dryEnv.store.get(`${base}/players/5ise2sCUuHcqqEHnrSCg`)).not.toHaveProperty('athleteUid');

    // 2. Apply mode commits minimal non-PII patches, preserves existing guardianUid while adding second parent to guardianUids, and never overwrites athlete CONFLICT
    const applyEnv = buildMockDb();
    const applySummary = await processBackfillUidApp(applyEnv.db, appId, { apply: true });
    expect(applySummary).toMatchObject({
      scanned: 6,
      alreadySynced: 1,
      toUpdate: 0,
      updated: 3,
      playerDocsUpdated: 2,
      notFound: 1,
      conflicts: 1,
      batchesCommitted: 1,
    });

    const patchedPlayer = applyEnv.store.get(`${base}/players/5ise2sCUuHcqqEHnrSCg`);
    expect(patchedPlayer.athleteUid).toBe('1I1PQuyzE2Vr219cZrsVbLnlnvP2');
    expect(patchedPlayer.guardianUid).toBe('uid-parent-new');
    expect(patchedPlayer.guardianUids).toEqual(['uid-parent-new']);
    expect(typeof patchedPlayer.updatedAt).toBe('number');
    expect(patchedPlayer).not.toHaveProperty('email');
    expect(patchedPlayer).not.toHaveProperty('athleteEmail');
    expect(patchedPlayer).not.toHaveProperty('guardianEmail');
    expect(patchedPlayer).not.toHaveProperty('phone');

    // Multi-parent player preserves first guardianUid and unions both parents into guardianUids
    const multiParentPlayer = applyEnv.store.get(`${base}/players/player-synced`);
    expect(multiParentPlayer.guardianUid).toBe('uid-parent-1');
    expect(multiParentPlayer.guardianUids).toEqual(['uid-parent-1', 'uid-parent-second']);

    // Conflict player MUST retain original athleteUid untouched
    expect(applyEnv.store.get(`${base}/players/player-conflict`).athleteUid).toBe('uid-original-owner');
  });
});

describe('Admin Clinic Access Code Dispatch (dispatchClinicAccessCodes) -- Security, Validation & Resilience', () => {
  it('exports dispatchClinicAccessCodes with enforceAppCheck: true, cors: ALLOWED_ORIGINS, maxInstances: 10, Resend + MailerLite secrets, and no schedule trigger', () => {
    expect(typeof functionsExports.dispatchClinicAccessCodes).toBe('function');

    const endpoint = functionsExports.dispatchClinicAccessCodes?.__endpoint;
    expect(endpoint?.callableTrigger).toBeDefined();
    expect(endpoint?.scheduleTrigger).toBeUndefined();
    expect(endpoint?.maxInstances).toBe(10);
    expect(endpoint?.cors).not.toBe(true);

    const indexSrc = readFileSync(path.resolve(__dirname, '../functions/index.js'), 'utf8');
    expect(indexSrc).toMatch(
      /exports\.dispatchClinicAccessCodes\s*=\s*onCall\s*\(\s*\{[\s\S]*?enforceAppCheck:\s*true[\s\S]*?cors:\s*ALLOWED_ORIGINS[\s\S]*?maxInstances:\s*10[\s\S]*?secrets:\s*\[resendApiKey,\s*mailerliteApiKey,\s*mailerliteClinicGroupId\]/
    );
  });

  it('rejects unauthenticated callers, non-admins, and email-domain shortcuts while authorizing admin claim or admins/{uid} allowlist', async () => {
    const fetchSpy = vi.fn();
    const emptyDb = {
      doc: () => ({ get: async () => ({ exists: false }) }),
      collection: () => ({ add: vi.fn() }),
    };

    const sampleRow = {
      athleteName: 'Maya Prospect',
      parentEmail: 'parent@example.com',
      athleteEmail: 'maya@example.com',
      accessCode: 'RL-ABCD-2345',
      clinicDate: '2027-04-10',
    };

    // Unauthenticated caller rejected
    await expect(
      executeDispatchClinicAccessCodesRequest({
        request: { auth: null, data: { appId: 'demo-dna-app', rows: [sampleRow] } },
        db: emptyDb,
        resendApiKey: 're_test_key',
        fetchFn: fetchSpy,
      })
    ).rejects.toMatchObject({ code: 'unauthenticated' });

    // Non-admin callers (including email-domain shortcut attempts) rejected
    for (const email of [
      'parent@example.com',
      'fakeadmin@dnaflagfootball.com',
      'spoof@rushlineratings.com',
    ]) {
      await expect(
        executeDispatchClinicAccessCodesRequest({
          request: {
            auth: { uid: 'uid-regular', token: { email, email_verified: true } },
            data: { appId: 'demo-dna-app', rows: [sampleRow] },
          },
          db: emptyDb,
          resendApiKey: 're_test_key',
          fetchFn: fetchSpy,
        })
      ).rejects.toMatchObject({ code: 'permission-denied' });
    }
    expect(fetchSpy).not.toHaveBeenCalled();

    // Admin via Firestore admins/{uid} allowlist succeeds and writes PII-free auditLog
    const auditLogs = [];
    const allowlistDb = {
      doc: (p) => ({
        get: async () => ({
          exists: p === 'artifacts/demo-dna-app/public/data/admins/uid-admin-doc',
        }),
      }),
      collection: () => ({
        add: async (entry) => {
          auditLogs.push(entry);
          return { id: 'audit-1' };
        },
      }),
    };
    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ data: { status: 'active' } }),
    });

    const result = await executeDispatchClinicAccessCodesRequest({
      request: {
        auth: { uid: 'uid-admin-doc', token: { email: 'coach@example.com' } },
        data: { appId: 'demo-dna-app', clinicCohortId: 'spring-2027', rows: [sampleRow] },
      },
      db: allowlistDb,
      resendApiKey: 're_test_key',
      mailerliteApiKey: 'ml_test_key',
      mailerliteClinicGroupId: 'group-clinic-1',
      fetchFn: okFetch,
    });

    expect(result.success).toBe(true);
    expect(result.totals).toMatchObject({
      totalRows: 1,
      sentCount: 1,
      failedCount: 0,
      parentSentCount: 1,
      athleteSentCount: 1,
      mailerLiteSyncedCount: 1,
    });
    expect(auditLogs).toHaveLength(1);
    const serializedAudit = JSON.stringify(auditLogs[0]);
    expect(serializedAudit).not.toContain('RL-ABCD-2345');
    expect(serializedAudit).not.toContain('parent@example.com');
    expect(serializedAudit).not.toContain('maya@example.com');
    expect(serializedAudit).not.toContain('Maya Prospect');
  });

  it('enforces the 200-row batch cap (rejecting empty and >200 batches)', async () => {
    expect(CLINIC_DISPATCH_MAX_ROWS).toBe(200);

    await expect(
      dispatchClinicAccessCodesBatch({
        rows: [],
        resendApiKey: 're_test_key',
        fetchFn: vi.fn(),
      })
    ).rejects.toMatchObject({ code: 'invalid-argument' });

    const oversized = Array.from({ length: 201 }, (_, i) => ({
      athleteName: `Athlete ${i}`,
      parentEmail: `parent${i}@example.com`,
      accessCode: 'RL-ABCD-2345',
    }));

    await expect(
      dispatchClinicAccessCodesBatch({
        rows: oversized,
        resendApiKey: 're_test_key',
        fetchFn: vi.fn(),
      })
    ).rejects.toMatchObject({ code: 'invalid-argument' });
  });

  it('validates email formats and RL-XXXX-XXXX code format, handles sendToAthletes toggle, and builds clean RushLine Resend payloads', async () => {
    expect(
      validateDispatchRow({
        athleteName: 'Bad Parent Email',
        parentEmail: 'not-an-email',
        accessCode: 'RL-ABCD-2345',
      }).valid
    ).toBe(false);

    expect(
      validateDispatchRow({
        athleteName: 'Bad Athlete Email',
        parentEmail: 'parent@example.com',
        athleteEmail: 'bad-athlete-email',
        accessCode: 'RL-ABCD-2345',
      }).valid
    ).toBe(false);

    for (const badCode of ['', 'BADCODE', 'RL-123-4567', 'RL-1234-56789', 'DNA-1234-5678']) {
      const check = validateDispatchRow({
        athleteName: 'Bad Code Kid',
        parentEmail: 'parent@example.com',
        accessCode: badCode,
      });
      expect(check.valid).toBe(false);
      if (badCode) {
        expect(check.error).not.toContain(badCode);
      }
    }

    // Verify coach-to-parent email template styling, escaping, code, and 3-step instructions
    const emailPayload = buildClinicAccessCodeEmailPayload({
      to: 'Parent@Example.COM',
      athleteName: '<script>x</script> Jordan Rivera',
      accessCode: 'rl-9x4k-2m8p',
      clinicDate: '2027-04-10',
      recipientRole: 'parent',
    });
    expect(emailPayload.from).toBe('RushLine Ratings <noreply@rushlineratings.com>');
    expect(emailPayload.to).toEqual(['parent@example.com']);
    expect(emailPayload.reply_to).toBe('support@rushlineratings.com');
    expect(emailPayload.html).toContain('#0A192F');
    expect(emailPayload.html).toContain('#FFFFFF');
    expect(emailPayload.html).toContain('#00E5FF');
    expect(emailPayload.html).toContain('Inter');
    expect(emailPayload.html).toContain('RL-9X4K-2M8P');
    expect(emailPayload.html).toContain('rushlineratings.com');
    expect(emailPayload.html).toContain('Family Dashboard');
    expect(emailPayload.html).not.toContain('<script>');
    expect(emailPayload.html).toContain('&lt;script&gt;x&lt;/script&gt; Jordan Rivera');
    expect(emailPayload.text).toContain('RL-9X4K-2M8P');
    expect(emailPayload.text).toContain('Family Dashboard');

    // Batch with mixed invalid rows, identical athleteEmail, and sendToAthletes: false
    const sentRecipients = [];
    const mockFetch = vi.fn().mockImplementation(async (url, opts) => {
      if (String(url).includes('api.resend.com')) {
        const body = JSON.parse(opts.body);
        sentRecipients.push(...body.to);
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ data: { status: 'active' } }),
      };
    });

    const batchRes = await dispatchClinicAccessCodesBatch({
      rows: [
        {
          rowIndex: 0,
          athleteName: 'Invalid Email Row',
          parentEmail: 'invalid-email',
          accessCode: 'RL-ABCD-2345',
        },
        {
          rowIndex: 1,
          athleteName: 'Invalid Code Row',
          parentEmail: 'parent1@example.com',
          accessCode: 'NOT-A-VALID-CODE',
        },
        {
          rowIndex: 2,
          athleteName: 'Same Email Row',
          parentEmail: 'same@example.com',
          athleteEmail: 'SAME@example.com',
          accessCode: 'RL-ABCD-2345',
        },
        {
          rowIndex: 3,
          athleteName: 'Distinct Athlete Row',
          parentEmail: 'parent3@example.com',
          athleteEmail: 'athlete3@example.com',
          accessCode: 'RL-WXYZ-6789',
        },
      ],
      sendToAthletes: false,
      resendApiKey: 're_test_key',
      mailerliteApiKey: 'ml_test_key',
      mailerliteClinicGroupId: 'group-1',
      fetchFn: mockFetch,
    });

    expect(batchRes.results[0]).toMatchObject({
      rowIndex: 0,
      parentSent: false,
      athleteSent: false,
      mailerLiteSynced: false,
    });
    expect(batchRes.results[1]).toMatchObject({
      rowIndex: 1,
      parentSent: false,
      athleteSent: false,
      mailerLiteSynced: false,
    });
    expect(batchRes.results[2]).toMatchObject({
      rowIndex: 2,
      parentSent: true,
      athleteSent: false,
      mailerLiteSynced: true,
      error: null,
    });
    expect(batchRes.results[3]).toMatchObject({
      rowIndex: 3,
      parentSent: true,
      athleteSent: false,
      mailerLiteSynced: true,
      error: null,
    });
    expect(sentRecipients).toEqual(['same@example.com', 'parent3@example.com']);
  });

  it('preserves Resend delivery success when MailerLite fails or subscriber previously unsubscribed', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url, opts) => {
      if (String(url).includes('api.resend.com')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'email_123' }) };
      }
      if (String(url).includes('connect.mailerlite.com')) {
        const body = JSON.parse(opts.body);
        if (body.email === 'unsub.parent@example.com') {
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({ data: { status: 'unsubscribed' } }),
          };
        }
        if (body.email === 'unsub422.parent@example.com') {
          return {
            ok: false,
            status: 422,
            text: async () => JSON.stringify({ message: 'Subscriber is unsubscribed' }),
          };
        }
        // Network/500 failure
        throw new Error('MailerLite upstream timeout');
      }
      return { ok: false, status: 500, text: async () => '' };
    });

    const res = await dispatchClinicAccessCodesBatch({
      rows: [
        {
          rowIndex: 0,
          athleteName: 'Unsubscribed Status Kid',
          parentEmail: 'unsub.parent@example.com',
          accessCode: 'RL-AAAA-2222',
        },
        {
          rowIndex: 1,
          athleteName: 'Unsubscribed 422 Kid',
          parentEmail: 'unsub422.parent@example.com',
          accessCode: 'RL-BBBB-3333',
        },
        {
          rowIndex: 2,
          athleteName: 'Network Outage Kid',
          parentEmail: 'outage.parent@example.com',
          accessCode: 'RL-CCCC-4444',
        },
      ],
      sendToAthletes: true,
      resendApiKey: 're_test_key',
      mailerliteApiKey: 'ml_test_key',
      mailerliteClinicGroupId: 'group-clinic-1',
      fetchFn: fetchMock,
    });

    expect(res.summary).toEqual({
      sent: 3,
      skipped: 0,
      failed: 0,
    });
    expect(res.totals).toEqual({
      totalRows: 3,
      sentCount: 3,
      skippedCount: 0,
      failedCount: 0,
      parentSentCount: 3,
      athleteSentCount: 0,
      mailerLiteSyncedCount: 0,
    });
    for (const rowResult of res.results) {
      expect(rowResult.parentSent).toBe(true);
      expect(rowResult.mailerLiteSynced).toBe(false);
      expect(rowResult.error).toBeNull();
    }
  });

  it('never leaks plaintext RL-XXXX-XXXX access codes or minor emails in returned errors or logs', async () => {
    const secretCode = 'RL-9X4K-2M8P';
    const parentEmail = 'parent.secret@example.com';
    const minorEmail = 'minor.secret@example.com';

    // Simulate Resend failing with an upstream response/error echoing the code and emails
    const leakingFetch = vi.fn().mockImplementation(async (url) => {
      if (String(url).includes('api.resend.com')) {
        return {
          ok: false,
          status: 422,
          text: async () =>
            `Upstream rejected code ${secretCode} for ${parentEmail} and ${minorEmail}`,
        };
      }
      return { ok: false, status: 500, text: async () => 'fail' };
    });

    const loggedPayloads = [];
    const mockLogger = {
      info: (...args) => loggedPayloads.push(args),
      warn: (...args) => loggedPayloads.push(args),
      error: (...args) => loggedPayloads.push(args),
    };
    const mockDb = {
      doc: () => ({ get: async () => ({ exists: true }) }),
      collection: () => ({ add: async () => ({ id: 'a1' }) }),
    };

    const result = await executeDispatchClinicAccessCodesRequest({
      request: {
        auth: { uid: 'uid-admin', token: { admin: true } },
        data: {
          appId: 'demo-dna-app',
          rows: [
            {
              rowIndex: 0,
              athleteName: 'Secret Athlete',
              parentEmail,
              athleteEmail: minorEmail,
              accessCode: secretCode,
              clinicDate: '2027-04-10',
            },
          ],
        },
      },
      db: mockDb,
      resendApiKey: 're_test_key',
      mailerliteApiKey: 'ml_test_key',
      mailerliteClinicGroupId: 'group-1',
      fetchFn: leakingFetch,
      logger: mockLogger,
    });

    expect(result.results[0].parentSent).toBe(false);
    expect(result.results[0].error).toBeTruthy();

    const serializedResult = JSON.stringify(result);
    const serializedLogs = JSON.stringify(loggedPayloads);
    expect(serializedResult).not.toContain(secretCode);
    expect(serializedResult).not.toContain(parentEmail);
    expect(serializedResult).not.toContain(minorEmail);
    expect(serializedLogs).not.toContain(secretCode);
    expect(serializedLogs).not.toContain(parentEmail);
    expect(serializedLogs).not.toContain(minorEmail);

    // Direct redaction helper check
    expect(
      redactSensitiveText(`Failed sending ${secretCode} to ${minorEmail}`)
    ).toBe('Failed sending [REDACTED_CODE] to [REDACTED_EMAIL]');
  });

  it('supports optional Parent Email across prepareClinicImportBatch and dispatchClinicAccessCodesBatch (athlete-only, parent-only, missing both, mixed-case/whitespace)', async () => {
    const now = 1770000000000;

    // 1. prepareClinicImportBatch: generates unique codes for athlete-only & parent-only rows, normalizes mixed-case/whitespace, rejects missing both
    const importPlan = prepareClinicImportBatch({
      rows: [
        {
          athlete_name: 'Athlete Only Kid',
          guardian_email: '   ',
          athlete_email: '  Athlete.Only@Example.COM  ',
          primary_pos: 'WR',
          grad_year: '2028',
          forty: '5.44s',
        },
        {
          athlete_name: 'Parent Only Kid',
          guardian_email: '  Parent.Only@Example.COM  ',
          athlete_email: '',
          primary_pos: 'QB',
          grad_year: '2029',
          forty: '5.20s',
        },
        {
          athlete_name: 'Missing Both Kid',
          guardian_email: '   ',
          athlete_email: '   ',
          primary_pos: 'ATH',
        },
        {
          athlete_name: 'Bad Parent Email Kid',
          guardian_email: 'not-an-email',
          athlete_email: 'valid.athlete@example.com',
          primary_pos: 'WR',
        },
      ],
      clinicCohortId: 'spring-2027-combine',
      pepper: 'test-pepper-secret',
      actorUid: 'uid-admin-1',
      now,
    });

    expect(importPlan.codeWrites).toHaveLength(2);
    expect(importPlan.skippedRows).toHaveLength(2);
    expect(importPlan.skippedRows[0]).toMatchObject({
      rowNumber: 3,
      reason: 'Missing both athlete_email and guardian_email.',
    });
    expect(importPlan.skippedRows[1]).toMatchObject({
      rowNumber: 4,
      reason: 'Invalid guardian_email.',
    });

    // Non-empty invalid parentEmail is also rejected by validateDispatchRow even when athleteEmail is valid
    expect(
      validateDispatchRow({
        athleteName: 'Bad Parent Email Kid',
        parentEmail: 'not-an-email',
        athleteEmail: 'valid.athlete@example.com',
        accessCode: 'RL-AAAA-2222',
      })
    ).toMatchObject({
      valid: false,
      error: 'Invalid parent email format.',
    });

    // Athlete-only row gets unique code + expectedGuardianEmailHash: null + parentLinkPending: true
    const athleteOnlyCode = importPlan.mailerliteRows[0].clinic_access_code;
    const parentOnlyCode = importPlan.mailerliteRows[1].clinic_access_code;
    expect(athleteOnlyCode).toMatch(/^RL-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(parentOnlyCode).toMatch(/^RL-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(athleteOnlyCode).not.toBe(parentOnlyCode);

    expect(importPlan.codeWrites[0].docData.expectedGuardianEmailHash).toBeNull();
    expect(importPlan.codeWrites[0].docData.expectedAthleteEmailHash).toBe(
      sha256Hex('athlete.only@example.com')
    );
    expect(importPlan.codeWrites[0].docData.parentLinkPending).toBe(true);
    expect(importPlan.mailerliteRows[0].email).toBe('athlete.only@example.com');
    expect(importPlan.mailerliteRows[0].parent_email).toBe('');
    expect(importPlan.mailerliteRows[0].athlete_email).toBe('athlete.only@example.com');

    expect(importPlan.codeWrites[1].docData.expectedGuardianEmailHash).toBe(
      sha256Hex('parent.only@example.com')
    );
    expect(importPlan.codeWrites[1].docData.parentLinkPending).toBe(false);
    expect(importPlan.mailerliteRows[1].email).toBe('parent.only@example.com');

    // 2. dispatchClinicAccessCodesBatch: sends Resend & syncs MailerLite to athleteEmail only when parentEmail is blank (even if sendToAthletes: false), sends parentEmail only when athleteEmail is blank, rejects missing both
    const resendRecipients = [];
    const mailerLiteEmails = [];
    const mockFetch = vi.fn().mockImplementation(async (url, opts) => {
      const body = JSON.parse(opts.body);
      if (String(url).includes('api.resend.com')) {
        resendRecipients.push(...body.to);
        return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'em_ok' }) };
      }
      if (String(url).includes('connect.mailerlite.com')) {
        mailerLiteEmails.push(body.email);
        return { ok: true, status: 200, text: async () => JSON.stringify({ data: { status: 'active' } }) };
      }
      return { ok: false, status: 500, text: async () => '' };
    });

    const dispatchRes = await dispatchClinicAccessCodesBatch({
      rows: [
        {
          rowIndex: 0,
          athleteName: 'Athlete Only Kid',
          parentEmail: '   ',
          athleteEmail: '  Athlete.Only@Example.COM  ',
          accessCode: athleteOnlyCode,
          clinicDate: '2027-04-10',
        },
        {
          rowIndex: 1,
          athleteName: 'Parent Only Kid',
          parentEmail: '  Parent.Only@Example.COM  ',
          athleteEmail: '',
          accessCode: parentOnlyCode,
          clinicDate: '2027-04-10',
        },
        {
          rowIndex: 2,
          athleteName: 'Missing Both Kid',
          parentEmail: '',
          athleteEmail: '   ',
          accessCode: 'RL-AAAA-2222',
          clinicDate: '2027-04-10',
        },
      ],
      sendToAthletes: false,
      resendApiKey: 're_test_key',
      mailerliteApiKey: 'ml_test_key',
      mailerliteClinicGroupId: 'group-clinic-1',
      fetchFn: mockFetch,
    });

    expect(dispatchRes.results[0]).toMatchObject({
      rowIndex: 0,
      parentSent: false,
      athleteSent: true,
      skipped: false,
      mailerLiteSynced: true,
      error: null,
    });
    expect(dispatchRes.results[1]).toMatchObject({
      rowIndex: 1,
      parentSent: true,
      athleteSent: false,
      skipped: false,
      mailerLiteSynced: true,
      error: null,
    });
    expect(dispatchRes.results[2]).toMatchObject({
      rowIndex: 2,
      parentSent: false,
      athleteSent: false,
      skipped: false,
      mailerLiteSynced: false,
      error: 'Missing both parent email and athlete email.',
    });
    expect(dispatchRes.summary).toEqual({
      sent: 2,
      skipped: 0,
      failed: 1,
    });
    expect(dispatchRes.totals).toEqual({
      totalRows: 3,
      sentCount: 2,
      skippedCount: 0,
      failedCount: 1,
      parentSentCount: 1,
      athleteSentCount: 1,
      mailerLiteSyncedCount: 2,
    });
    expect(resendRecipients.sort()).toEqual([
      'athlete.only@example.com',
      'parent.only@example.com',
    ]);
    expect(mailerLiteEmails.sort()).toEqual([
      'athlete.only@example.com',
      'parent.only@example.com',
    ]);

    // 3. Non-blocking MailerLite failure on athlete-only row must NOT throw or fail Resend delivery
    const mlFailFetch = vi.fn().mockImplementation(async (url) => {
      if (String(url).includes('api.resend.com')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'em_ok' }) };
      }
      throw new Error('MailerLite timeout');
    });

    const mlFailRes = await dispatchClinicAccessCodesBatch({
      rows: [
        {
          rowIndex: 0,
          athleteName: 'Athlete Only ML Fail',
          parentEmail: '',
          athleteEmail: '  Athlete.MlFail@Example.COM  ',
          accessCode: athleteOnlyCode,
        },
      ],
      resendApiKey: 're_test_key',
      mailerliteApiKey: 'ml_test_key',
      mailerliteClinicGroupId: 'group-clinic-1',
      fetchFn: mlFailFetch,
    });

    expect(mlFailRes.results[0]).toMatchObject({
      rowIndex: 0,
      parentSent: false,
      athleteSent: true,
      skipped: false,
      mailerLiteSynced: false,
      error: null,
    });
    expect(mlFailRes.summary).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(mlFailRes.totals.sentCount).toBe(1);
    expect(mlFailRes.totals.failedCount).toBe(0);
  });

  it('sends Resend emails strictly sequentially with ~600ms pacing (< 2 req/s) and retries HTTP 429 with exponential backoff up to 3 attempts', async () => {
    expect(CLINIC_DISPATCH_CONCURRENCY).toBe(1);
    expect(RESEND_RATE_LIMIT_DELAY_MS).toBe(600);
    expect(RESEND_MAX_429_ATTEMPTS).toBe(3);
    expect(RESEND_RETRY_BASE_DELAY_MS).toBe(1000);

    // 1. Sequential pacing check: zero concurrent Resend calls and 600ms delay between consecutive sends
    let inFlightResend = 0;
    let maxInFlightResend = 0;
    const pacingSleeps = [];
    const sendOrder = [];

    const sequentialFetch = vi.fn().mockImplementation(async (url, opts) => {
      if (String(url).includes('api.resend.com')) {
        inFlightResend += 1;
        maxInFlightResend = Math.max(maxInFlightResend, inFlightResend);
        const body = JSON.parse(opts.body);
        sendOrder.push(body.to[0]);
        await Promise.resolve();
        inFlightResend -= 1;
        return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'em_ok' }) };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ data: { status: 'active' } }) };
    });

    const seqRes = await dispatchClinicAccessCodesBatch({
      rows: [
        {
          rowIndex: 0,
          athleteName: 'Seq One',
          parentEmail: 'p1@example.com',
          athleteEmail: 'a1@example.com',
          accessCode: 'RL-AAAA-2222',
        },
        {
          rowIndex: 1,
          athleteName: 'Seq Two',
          parentEmail: 'p2@example.com',
          accessCode: 'RL-BBBB-3333',
        },
      ],
      sendToAthletes: true,
      resendApiKey: 're_test_key',
      fetchFn: sequentialFetch,
      sleepFn: async (ms) => {
        pacingSleeps.push(ms);
      },
    });

    expect(maxInFlightResend).toBe(1);
    expect(sendOrder).toEqual(['p1@example.com', 'a1@example.com', 'p2@example.com']);
    expect(pacingSleeps).toEqual([600, 600]);
    expect(seqRes.summary).toEqual({ sent: 2, skipped: 0, failed: 0 });

    // 2. Exponential backoff on HTTP 429: succeeds on 3rd attempt with [1000, 2000] delays
    const backoffSleeps = [];
    let attemptCount = 0;
    const retry429SuccessFetch = vi.fn().mockImplementation(async () => {
      attemptCount += 1;
      if (attemptCount < 3) {
        return { ok: false, status: 429, headers: { get: () => null }, text: async () => 'rate limited' };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'em_retry_ok' }) };
    });

    const payload = buildClinicAccessCodeEmailPayload({
      to: 'retry@example.com',
      athleteName: 'Retry Athlete',
      accessCode: 'RL-CCCC-4444',
    });

    const retryOk = await sendClinicAccessCodeViaResend({
      payload,
      resendApiKey: 're_test_key',
      fetchFn: retry429SuccessFetch,
      sleepFn: async (ms) => {
        backoffSleeps.push(ms);
      },
    });
    expect(retryOk).toEqual({ ok: true, status: 200, attempts: 3, error: null });
    expect(backoffSleeps).toEqual([1000, 2000]);

    // 3. Exhausts 3 attempts on persistent HTTP 429 and returns clean error
    const exhaustedSleeps = [];
    const always429Fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: { get: () => null },
      text: async () => 'rate limited',
    });
    const retryFail = await sendClinicAccessCodeViaResend({
      payload,
      resendApiKey: 're_test_key',
      fetchFn: always429Fetch,
      sleepFn: async (ms) => {
        exhaustedSleeps.push(ms);
      },
    });
    expect(retryFail).toEqual({
      ok: false,
      status: 429,
      attempts: 3,
      error: 'Email delivery failed (provider HTTP 429).',
    });
    expect(always429Fetch).toHaveBeenCalledTimes(3);
    expect(exhaustedSleeps).toEqual([1000, 2000]);

    // 4. Non-429 HTTP errors (e.g. 422) fail immediately with zero retries
    const non429Sleeps = [];
    const err422Fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      headers: { get: () => null },
      text: async () => 'bad recipient',
    });
    const fail422 = await sendClinicAccessCodeViaResend({
      payload,
      resendApiKey: 're_test_key',
      fetchFn: err422Fetch,
      sleepFn: async (ms) => {
        non429Sleeps.push(ms);
      },
    });
    expect(fail422).toEqual({
      ok: false,
      status: 422,
      attempts: 1,
      error: 'Email delivery failed (provider HTTP 422).',
    });
    expect(err422Fetch).toHaveBeenCalledTimes(1);
    expect(non429Sleeps).toEqual([]);
  });

  it('tracks accessCodeSentAt and sentEmails in Firestore so re-running a CSV skips already-delivered addresses and returns { sent, skipped, failed } summary', async () => {
    const store = new Map();
    const auditWrites = [];

    const mockDb = {
      doc: (docPath) => ({
        get: async () => {
          if (docPath.includes('/admins/')) {
            return { exists: true, data: () => ({ role: 'admin' }) };
          }
          const val = store.get(docPath);
          return { exists: val !== undefined, data: () => val };
        },
        set: async (data, opts) => {
          const prev = opts?.merge ? store.get(docPath) || {} : {};
          store.set(docPath, { ...prev, ...data });
        },
      }),
      collection: () => ({
        add: async (entry) => {
          auditWrites.push(entry);
          return { id: `audit-${auditWrites.length}` };
        },
      }),
    };

    const cohortRows = [
      {
        rowIndex: 0,
        playerId: 'player-alpha',
        athleteName: 'Alpha Athlete',
        parentEmail: 'parent.alpha@example.com',
        accessCode: 'RL-AAAA-2222',
        clinicDate: '2027-04-10',
      },
      {
        rowIndex: 1,
        playerId: 'player-beta',
        athleteName: 'Beta Athlete',
        parentEmail: 'parent.beta@example.com',
        accessCode: 'RL-BBBB-3333',
        clinicDate: '2027-04-10',
      },
      {
        rowIndex: 2,
        playerId: 'player-sibling',
        athleteName: 'Alpha Sibling',
        parentEmail: 'parent.alpha@example.com', // Same parent email as Row 0, distinct athlete!
        accessCode: 'RL-CCCC-4444',
        clinicDate: '2027-04-10',
      },
      {
        rowIndex: 3,
        playerId: 'player-athlete-only',
        athleteName: 'Solo Athlete',
        parentEmail: '',
        athleteEmail: '  Solo.Athlete@Example.COM  ',
        accessCode: 'RL-DDDD-5555',
        clinicDate: '2027-04-10',
      },
    ];

    // Run 1: Row 0, Row 2, and Row 3 (athlete-only) succeed; Row 1 fails with HTTP 422
    const run1Sent = [];
    const run1MailerLite = [];
    const run1Fetch = vi.fn().mockImplementation(async (url, opts) => {
      const body = JSON.parse(opts.body);
      if (String(url).includes('api.resend.com')) {
        if (body.to[0] === 'parent.beta@example.com') {
          return { ok: false, status: 422, headers: { get: () => null }, text: async () => 'fail' };
        }
        run1Sent.push({ to: body.to[0], subject: body.subject });
        return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'em_ok' }) };
      }
      if (String(url).includes('connect.mailerlite.com')) {
        run1MailerLite.push(body.email);
        return { ok: true, status: 200, text: async () => JSON.stringify({ data: { status: 'active' } }) };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ data: { status: 'active' } }) };
    });

    const run1 = await executeDispatchClinicAccessCodesRequest({
      request: {
        auth: { uid: 'uid-admin', token: { admin: true } },
        data: {
          appId: 'demo-dna-app',
          clinicCohortId: 'spring-2027-combine',
          rows: cohortRows,
        },
      },
      db: mockDb,
      resendApiKey: 're_test_key',
      mailerliteApiKey: 'ml_test_key',
      mailerliteClinicGroupId: 'group-clinic-1',
      fetchFn: run1Fetch,
      sleepFn: async () => {},
      nowFn: () => 1770000001000,
    });

    // Both siblings sharing parent.alpha@example.com + athlete-only row received their respective codes
    expect(run1Sent).toHaveLength(3);
    expect(run1Sent[2].to).toBe('solo.athlete@example.com');
    expect(run1MailerLite).toContain('solo.athlete@example.com');
    expect(run1.summary).toEqual({ sent: 3, skipped: 0, failed: 1 });
    expect(run1.results[0]).toMatchObject({ parentSent: true, skipped: false, accessCodeSentAt: 1770000001000, error: null });
    expect(run1.results[1]).toMatchObject({ parentSent: false, skipped: false, error: 'Email delivery failed (provider HTTP 422).' });
    expect(run1.results[2]).toMatchObject({ parentSent: true, skipped: false, accessCodeSentAt: 1770000001000, error: null });
    expect(run1.results[3]).toMatchObject({
      parentSent: false,
      athleteSent: true,
      skipped: false,
      mailerLiteSynced: true,
      accessCodeSentAt: 1770000001000,
      error: null,
    });

    // Verify private tracking doc stores sentEmails & accessCodeSentAt, and public player doc stores ONLY accessCodeSentAt (zero PII)
    const alphaTrackingId = buildDispatchTrackingDocId({
      clinicCohortId: 'spring-2027-combine',
      playerId: 'player-alpha',
      athleteName: 'Alpha Athlete',
    });
    const alphaTracking = store.get(`artifacts/demo-dna-app/private/data/clinicDispatchTracking/${alphaTrackingId}`);
    expect(alphaTracking).toMatchObject({
      clinicCohortId: 'spring-2027-combine',
      playerId: 'player-alpha',
      accessCodeSentAt: 1770000001000,
      sentEmails: ['parent.alpha@example.com'],
    });
    const alphaPublicPlayer = store.get('artifacts/demo-dna-app/public/data/players/player-alpha');
    expect(alphaPublicPlayer.accessCodeSentAt).toBe(1770000001000);
    expect(JSON.stringify(alphaPublicPlayer)).not.toContain('parent.alpha@example.com');

    const soloTrackingId = buildDispatchTrackingDocId({
      clinicCohortId: 'spring-2027-combine',
      playerId: 'player-athlete-only',
      athleteName: 'Solo Athlete',
    });
    const soloTracking = store.get(`artifacts/demo-dna-app/private/data/clinicDispatchTracking/${soloTrackingId}`);
    expect(soloTracking).toMatchObject({
      clinicCohortId: 'spring-2027-combine',
      playerId: 'player-athlete-only',
      accessCodeSentAt: 1770000001000,
      sentEmails: ['solo.athlete@example.com'],
    });
    const soloPublicPlayer = store.get('artifacts/demo-dna-app/public/data/players/player-athlete-only');
    expect(soloPublicPlayer.accessCodeSentAt).toBe(1770000001000);
    expect(JSON.stringify(soloPublicPlayer)).not.toContain('solo.athlete@example.com');

    // Run 2 (re-running the SAME CSV): Row 0, Row 2, and Row 3 (athlete-only) are skipped; ONLY Row 1 is sent
    const run2Sent = [];
    const run2Sleeps = [];
    const run2Fetch = vi.fn().mockImplementation(async (url, opts) => {
      const body = JSON.parse(opts.body);
      if (String(url).includes('api.resend.com')) {
        run2Sent.push(body.to[0]);
        return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'em_ok_2' }) };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ data: { status: 'active' } }) };
    });

    const run2 = await executeDispatchClinicAccessCodesRequest({
      request: {
        auth: { uid: 'uid-admin', token: { admin: true } },
        data: {
          appId: 'demo-dna-app',
          clinicCohortId: 'spring-2027-combine',
          rows: cohortRows,
        },
      },
      db: mockDb,
      resendApiKey: 're_test_key',
      fetchFn: run2Fetch,
      sleepFn: async (ms) => {
        run2Sleeps.push(ms);
      },
      nowFn: () => 1770000005000,
    });

    expect(run2Sent).toEqual(['parent.beta@example.com']);
    expect(run2Sleeps).toEqual([]); // Only 1 Resend request made -> zero unnecessary pacing delays
    expect(run2.summary).toEqual({ sent: 1, skipped: 3, failed: 0 });
    expect(run2.results[0]).toMatchObject({ parentSent: false, skipped: true, parentSkipped: true, accessCodeSentAt: 1770000001000, error: null });
    expect(run2.results[1]).toMatchObject({ parentSent: true, skipped: false, accessCodeSentAt: 1770000005000, error: null });
    expect(run2.results[2]).toMatchObject({ parentSent: false, skipped: true, parentSkipped: true, accessCodeSentAt: 1770000001000, error: null });
    expect(run2.results[3]).toMatchObject({ parentSent: false, athleteSent: false, skipped: true, athleteSkipped: true, accessCodeSentAt: 1770000001000, error: null });
    expect(auditWrites[1]).toMatchObject({
      action: 'dispatchClinicAccessCodes',
      sentCount: 1,
      skippedCount: 3,
      failedCount: 0,
    });
  });
});

// ============================================================================
// PASS 1: PROFILE AUTO-CLAIM & ATHLETE-TO-PARENT INVITE LINKING (FLOWS 1 & 2)
// ============================================================================
function createInMemoryFirestore(initialDocs = {}) {
  const store = new Map(Object.entries(initialDocs).map(([k, v]) => [k, structuredClone(v)]));
  let autoIdCounter = 0;

  const makeSnap = (docPath, ref) => {
    const val = store.get(docPath);
    const id = docPath.split('/').pop();
    return {
      id,
      ref,
      exists: val !== undefined,
      data: () => (val !== undefined ? structuredClone(val) : undefined),
    };
  };

  const makeDocRef = (docPath) => {
    const ref = {
      path: docPath,
      id: docPath.split('/').pop(),
      get: async () => makeSnap(docPath, ref),
      set: async (data, opts) => {
        const prev = opts?.merge ? store.get(docPath) || {} : {};
        store.set(docPath, structuredClone({ ...prev, ...data }));
      },
      update: async (data) => {
        const prev = store.get(docPath);
        if (prev === undefined) throw new Error(`Doc not found: ${docPath}`);
        store.set(docPath, structuredClone({ ...prev, ...data }));
      },
      delete: async () => {
        store.delete(docPath);
      },
    };
    return ref;
  };

  const makeQuery = (colPath, filters = []) => {
    const runQuery = () => {
      const prefix = `${colPath}/`;
      const docs = [];
      for (const [docPath, val] of store.entries()) {
        if (!docPath.startsWith(prefix)) continue;
        const remainder = docPath.slice(prefix.length);
        if (remainder.includes('/')) continue;
        const matched = filters.every(([field, op, expected]) => {
          if (op === '==') return val?.[field] === expected;
          if (op === 'array-contains') return Array.isArray(val?.[field]) && val[field].includes(expected);
          return false;
        });
        if (matched) {
          const ref = makeDocRef(docPath);
          docs.push(makeSnap(docPath, ref));
        }
      }
      return { docs, empty: docs.length === 0, size: docs.length };
    };
    return {
      __isQuery: true,
      where: (field, op, expected) => makeQuery(colPath, [...filters, [field, op, expected]]),
      get: async () => runQuery(),
      _run: runQuery,
    };
  };

  const db = {
    _store: store,
    doc: (docPath) => makeDocRef(docPath),
    collection: (colPath) => ({
      doc: (id) => {
        const docId = id || `auto_${++autoIdCounter}`;
        return makeDocRef(`${colPath}/${docId}`);
      },
      where: (field, op, expected) => makeQuery(colPath, [[field, op, expected]]),
      get: async () => makeQuery(colPath, []).get(),
    }),
    runTransaction: async (fn) => {
      const pendingWrites = [];
      let wrote = false;
      const tx = {
        get: async (target) => {
          if (wrote) {
            throw new Error('Firestore transaction invariant violated: read after write');
          }
          if (target?.__isQuery) return target._run();
          return makeSnap(target.path, target);
        },
        set: (ref, data, opts) => {
          wrote = true;
          pendingWrites.push(() => ref.set(data, opts));
        },
        update: (ref, data) => {
          wrote = true;
          pendingWrites.push(() => ref.update(data));
        },
        delete: (ref) => {
          wrote = true;
          pendingWrites.push(() => ref.delete());
        },
      };
      const result = await fn(tx);
      for (const applyWrite of pendingWrites) {
        await applyWrite();
      }
      return result;
    },
  };
  return db;
}

describe('Pass 1 -- Profile Auto-Claim & Athlete-to-Parent Invite Linking (Flows 1 & 2)', () => {
  const APP_ID = 'demo-dna-app';

  it('exports all Pass 1 v2 callables with App Check enabled and no wildcard cors: true', () => {
    const names = [
      'checkUnclaimedProfileByEmail',
      'claimVerifiedProfileByEmail',
      'createParentInvite',
      'acceptParentInvite',
      'revokePendingParentInvites',
    ];
    for (const fnName of names) {
      expect(typeof functionsExports[fnName], `Expected ${fnName} to be exported`).toBe('function');
      expect(functionsExports[fnName]?.__endpoint?.cors).not.toBe(true);
    }
  });

  it('rejects unauthenticated and unverified-email callers on all 4 Pass 1 callables', async () => {
    const db = createInMemoryFirestore();
    const unauthReq = { auth: null, data: { appId: APP_ID, playerId: 'p1', parentEmail: 'mom@example.com', token: 'abc' } };
    const unverifiedReq = {
      auth: { uid: 'uid-ath-1', token: { email: 'ath@example.com', email_verified: false } },
      data: { appId: APP_ID, playerId: 'p1', parentEmail: 'mom@example.com', token: 'abc' },
    };

    for (const fn of [
      executeCheckUnclaimedProfileByEmail,
      executeClaimVerifiedProfileByEmail,
      executeCreateParentInvite,
      executeAcceptParentInvite,
    ]) {
      await expect(fn({ request: unauthReq, db })).rejects.toThrow(/sign in/i);
      await expect(fn({ request: unverifiedReq, db })).rejects.toThrow(/verify your email/i);
    }
  });

  it('Flow 1: checkUnclaimedProfileByEmail returns PII-free summary and claimVerifiedProfileByEmail upgrades a free-signup profile without creating duplicate players docs', async () => {
    const db = createInMemoryFirestore({
      // Verified clinic profile (unclaimed)
      [`artifacts/${APP_ID}/public/data/players/clinic-p1`]: {
        name: 'Maya Clinic',
        gradYear: 2028,
        primaryPos: 'WR',
        dnaScore: 8.6,
        isVerified: true,
        isHidden: false,
        metrics: { sprint: '5.02s', shuttle: '4.48s' },
        verifiedMetrics: { sprint: '5.02s', shuttle: '4.48s' },
        athleteUid: null,
        ownerUid: null,
      },
      [`artifacts/${APP_ID}/private/data/playerPii/clinic-p1`]: {
        athleteEmail: 'maya.clinic@example.com',
        parentEmail: null,
        guardianEmail: null,
      },
      // Existing free-signup unverified profile owned by the same user
      [`artifacts/${APP_ID}/public/data/players/free-p1`]: {
        name: 'Maya Clinic',
        gradYear: 2028,
        primaryPos: 'WR',
        dnaScore: 6.7,
        isVerified: false,
        athleteUid: 'uid-maya',
        ownerUid: 'uid-maya',
        gpa: '3.95',
        hudlLink: 'https://www.hudl.com/video/3/123456',
        bio: 'Varsity WR captain',
        targetSchools: ['Keiser University'],
        selfReportedMetrics: { sprint: 5.44 },
      },
      [`artifacts/${APP_ID}/private/data/playerPii/free-p1`]: {
        athleteUid: 'uid-maya',
        athleteEmail: 'maya.clinic@example.com',
      },
      [`artifacts/${APP_ID}/public/data/athletes/uid-maya`]: {
        uid: 'uid-maya',
        role: 'athlete',
        linkedAthleteId: 'free-p1',
      },
      [`artifacts/${APP_ID}/public/data/families/uid-maya`]: {
        uid: 'uid-maya',
        role: 'athlete',
        linkedAthleteId: 'free-p1',
      },
      // Pending parent invite attached to free-p1 should be repointed to clinic-p1
      [`artifacts/${APP_ID}/public/data/profileInvites/pending-inv-hash`]: {
        playerId: 'free-p1',
        athleteUid: 'uid-maya',
        targetParentEmail: 'mom.maya@example.com',
        status: 'pending',
        expiresAt: 1800000000000,
      },
    });

    const verifiedReq = {
      auth: { uid: 'uid-maya', token: { email: 'Maya.Clinic@Example.COM', email_verified: true } },
      data: { appId: APP_ID },
    };

    const checkRes = await executeCheckUnclaimedProfileByEmail({ request: verifiedReq, db });
    expect(checkRes).toEqual({
      found: true,
      alreadyVerified: false,
      playerId: 'clinic-p1',
      matchRole: 'athlete',
      athleteName: 'Maya Clinic',
      gradYear: 2028,
      primaryPos: 'WR',
      dnaScore: 8.6,
    });
    expect(JSON.stringify(checkRes)).not.toContain('maya.clinic@example.com');

    const claimRes = await executeClaimVerifiedProfileByEmail({
      request: { ...verifiedReq, data: { appId: APP_ID, playerId: 'clinic-p1' } },
      db,
      nowFn: () => 1775000000000,
    });
    expect(claimRes).toMatchObject({
      success: true,
      playerId: 'clinic-p1',
      matchRole: 'athlete',
      upgradedFromFreeProfileId: 'free-p1',
      isVerified: true,
    });

    // Zero duplicate players docs: free-p1 deleted, clinic-p1 upgraded
    expect(db._store.has(`artifacts/${APP_ID}/public/data/players/free-p1`)).toBe(false);
    expect(db._store.has(`artifacts/${APP_ID}/private/data/playerPii/free-p1`)).toBe(false);

    const upgraded = db._store.get(`artifacts/${APP_ID}/public/data/players/clinic-p1`);
    expect(upgraded).toMatchObject({
      athleteUid: 'uid-maya',
      ownerUid: 'uid-maya',
      isVerified: true,
      dnaScore: 8.6, // Verified score preserved (NOT overwritten by free 6.7)
      gpa: '3.95', // Free-signup GPA backfilled
      hudlLink: 'https://www.hudl.com/video/3/123456',
      bio: 'Varsity WR captain',
      targetSchools: ['Keiser University'],
    });
    expect(JSON.stringify(upgraded)).not.toContain('maya.clinic@example.com');

    // Role docs & pending parent invites repointed to clinic-p1
    expect(db._store.get(`artifacts/${APP_ID}/public/data/athletes/uid-maya`).linkedAthleteId).toBe('clinic-p1');
    expect(db._store.get(`artifacts/${APP_ID}/public/data/families/uid-maya`).linkedAthleteId).toBe('clinic-p1');
    expect(db._store.get(`artifacts/${APP_ID}/public/data/profileInvites/pending-inv-hash`).playerId).toBe('clinic-p1');

    // Subsequent check reports alreadyVerified: true and found: false
    const recheck = await executeCheckUnclaimedProfileByEmail({ request: verifiedReq, db });
    expect(recheck).toEqual({ found: false, alreadyVerified: true });
  });

  it('Flow 2: createParentInvite enforces ownership, blocks self-invite, enforces 3-per-24h rate limit, and stores only hashed secrets', async () => {
    const db = createInMemoryFirestore({
      [`artifacts/${APP_ID}/public/data/players/ath-p1`]: {
        name: 'Jordan QB',
        athleteUid: 'uid-jordan',
        ownerUid: 'uid-jordan',
        gradYear: 2028,
        primaryPos: 'QB',
      },
    });

    const sentEmails = [];
    const mockFetch = vi.fn().mockImplementation(async (_url, opts) => {
      sentEmails.push(JSON.parse(opts.body));
      return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'em_inv' }) };
    });

    // 1. Non-owner rejected with permission-denied
    await expect(
      executeCreateParentInvite({
        request: {
          auth: { uid: 'uid-stranger', token: { email: 'stranger@example.com', email_verified: true } },
          data: { appId: APP_ID, playerId: 'ath-p1', parentEmail: 'parent@example.com' },
        },
        db,
        fetchFn: mockFetch,
      })
    ).rejects.toThrow(/owning athlete/i);

    // 2. Self-invite blocked
    await expect(
      executeCreateParentInvite({
        request: {
          auth: { uid: 'uid-jordan', token: { email: 'jordan@example.com', email_verified: true } },
          data: { appId: APP_ID, playerId: 'ath-p1', parentEmail: '  JORDAN@Example.COM ' },
        },
        db,
        fetchFn: mockFetch,
      })
    ).rejects.toThrow(/not your own/i);

    // 3. 3 invites succeed within 24h; 4th is rate-limited
    let now = 1775000000000;
    for (let i = 1; i <= 3; i += 1) {
      const res = await executeCreateParentInvite({
        request: {
          auth: { uid: 'uid-jordan', token: { email: 'jordan@example.com', email_verified: true } },
          data: { appId: APP_ID, playerId: 'ath-p1', parentEmail: `parent${i}@example.com` },
        },
        db,
        resendApiKey: 're_test_key',
        appOrigin: 'https://www.rushlineratings.com',
        fetchFn: mockFetch,
        nowFn: () => now + i * 1000,
      });
      expect(res.success).toBe(true);
      expect(res.emailSent).toBe(true);
      expect(res.expiresAt).toBe(now + i * 1000 + PARENT_INVITE_TTL_MS);
    }

    // 4th attempt inside 24h window MUST fail with resource-exhausted
    await expect(
      executeCreateParentInvite({
        request: {
          auth: { uid: 'uid-jordan', token: { email: 'jordan@example.com', email_verified: true } },
          data: { appId: APP_ID, playerId: 'ath-p1', parentEmail: 'parent4@example.com' },
        },
        db,
        resendApiKey: 're_test_key',
        fetchFn: mockFetch,
        nowFn: () => now + 60_000,
      })
    ).rejects.toThrow(/3 parent invites in 24 hours/i);

    // Inspect Resend payload & verify plaintext token/code are NOT stored anywhere in Firestore
    expect(sentEmails).toHaveLength(3);
    const firstEmailText = sentEmails[0].text;
    const tokenMatch = firstEmailText.match(/\/claim\?token=([A-Za-z0-9_-]+)/);
    const codeMatch = firstEmailText.match(/(PR-[A-Z0-9]{4}-[A-Z0-9]{4})/);
    expect(tokenMatch?.[1]).toBeTruthy();
    expect(codeMatch?.[1]).toBeTruthy();

    const allStoredJson = JSON.stringify(Array.from(db._store.entries()));
    expect(allStoredJson).not.toContain(tokenMatch[1]);
    expect(allStoredJson).not.toContain(codeMatch[1]);
    expect(allStoredJson).toContain(sha256ClaimHex(tokenMatch[1]));
    expect(allStoredJson).toContain(sha256ClaimHex(codeMatch[1]));
  });

  it('Flow 2: acceptParentInvite works via magic-link token OR fallbackCode, enforces 72h expiry, single-use replay protection, email match, and brute-force throttling', async () => {
    const baseNow = 1775000000000;
    const db = createInMemoryFirestore({
      [`artifacts/${APP_ID}/public/data/players/ath-link-1`]: {
        name: 'Avery WR',
        athleteUid: 'uid-avery',
        ownerUid: 'uid-avery',
        gradYear: 2028,
        primaryPos: 'WR',
        parentLinkPending: true,
        hasGuardianEmail: false,
      },
      [`artifacts/${APP_ID}/private/data/playerPii/ath-link-1`]: {
        athleteUid: 'uid-avery',
        athleteEmail: 'avery@example.com',
        parentEmail: null,
        guardianEmail: null,
      },
    });

    const emails = [];
    const mockFetch = vi.fn().mockImplementation(async (_u, opts) => {
      emails.push(JSON.parse(opts.body));
      return { ok: true, status: 200, text: async () => '{}' };
    });

    // Create invite #1 (for magic link test) & invite #2 (for fallback code test) & invite #3 (for expiry test)
    await executeCreateParentInvite({
      request: {
        auth: { uid: 'uid-avery', token: { email: 'avery@example.com', email_verified: true } },
        data: { appId: APP_ID, playerId: 'ath-link-1', parentEmail: 'mom1@example.com' },
      },
      db,
      resendApiKey: 're_test',
      fetchFn: mockFetch,
      nowFn: () => baseNow,
    });
    await executeCreateParentInvite({
      request: {
        auth: { uid: 'uid-avery', token: { email: 'avery@example.com', email_verified: true } },
        data: { appId: APP_ID, playerId: 'ath-link-1', parentEmail: 'dad2@example.com' },
      },
      db,
      resendApiKey: 're_test',
      fetchFn: mockFetch,
      nowFn: () => baseNow + 1000,
    });
    await executeCreateParentInvite({
      request: {
        auth: { uid: 'uid-avery', token: { email: 'avery@example.com', email_verified: true } },
        data: { appId: APP_ID, playerId: 'ath-link-1', parentEmail: 'expired.parent@example.com' },
      },
      db,
      resendApiKey: 're_test',
      fetchFn: mockFetch,
      nowFn: () => baseNow + 2000,
    });

    const token1 = emails[0].text.match(/\/claim\?token=([A-Za-z0-9_-]+)/)[1];
    const code2 = emails[1].text.match(/(PR-[A-Z0-9]{4}-[A-Z0-9]{4})/)[1];
    const token3 = emails[2].text.match(/\/claim\?token=([A-Za-z0-9_-]+)/)[1];

    // 1. Mismatched parent email rejected (forwarded link hijack blocked)
    await expect(
      executeAcceptParentInvite({
        request: {
          auth: { uid: 'uid-hijack', token: { email: 'attacker@example.com', email_verified: true } },
          data: { appId: APP_ID, token: token1 },
        },
        db,
        nowFn: () => baseNow + 5000,
      })
    ).rejects.toThrow(/different parent email/i);

    // 2. Valid magic-link token succeeds for matching verified parent email
    const accept1 = await executeAcceptParentInvite({
      request: {
        auth: { uid: 'uid-mom1', token: { email: 'MOM1@example.com', email_verified: true } },
        data: { appId: APP_ID, token: token1 },
      },
      db,
      nowFn: () => baseNow + 6000,
    });
    expect(accept1).toEqual({
      success: true,
      playerId: 'ath-link-1',
      athleteName: 'Avery WR',
      role: 'parent',
      upgradedFromFreeProfileId: null,
    });

    const playerAfter1 = db._store.get(`artifacts/${APP_ID}/public/data/players/ath-link-1`);
    expect(playerAfter1).toMatchObject({
      guardianUid: 'uid-mom1',
      guardianUids: ['uid-mom1'],
      hasGuardianEmail: true,
      parentLinkPending: false,
    });
    expect(JSON.stringify(playerAfter1)).not.toContain('mom1@example.com');
    expect(db._store.get(`artifacts/${APP_ID}/private/data/playerPii/ath-link-1`)).toMatchObject({
      guardianUid: 'uid-mom1',
      guardianEmail: 'mom1@example.com',
      parentEmail: 'mom1@example.com',
    });
    expect(db._store.get(`artifacts/${APP_ID}/public/data/parents/uid-mom1`)).toMatchObject({
      linkedAthleteId: 'ath-link-1',
      role: 'parent',
    });

    // 3. Replay of already-claimed invite MUST fail
    await expect(
      executeAcceptParentInvite({
        request: {
          auth: { uid: 'uid-mom1', token: { email: 'mom1@example.com', email_verified: true } },
          data: { appId: APP_ID, token: token1 },
        },
        db,
        nowFn: () => baseNow + 7000,
      })
    ).rejects.toThrow(/already been claimed/i);

    // 4. Valid fallbackCode succeeds (with lowercase + whitespace normalization) for second parent
    const accept2 = await executeAcceptParentInvite({
      request: {
        auth: { uid: 'uid-dad2', token: { email: 'dad2@example.com', email_verified: true } },
        data: { appId: APP_ID, fallbackCode: `  ${code2.toLowerCase()}  ` },
      },
      db,
      nowFn: () => baseNow + 8000,
    });
    expect(accept2).toEqual({
      success: true,
      playerId: 'ath-link-1',
      athleteName: 'Avery WR',
      role: 'parent',
      upgradedFromFreeProfileId: null,
    });
    expect(db._store.get(`artifacts/${APP_ID}/public/data/players/ath-link-1`).guardianUids).toEqual(
      expect.arrayContaining(['uid-mom1', 'uid-dad2'])
    );

    // 5. Expired invite (>72h) rejected
    await expect(
      executeAcceptParentInvite({
        request: {
          auth: { uid: 'uid-exp', token: { email: 'expired.parent@example.com', email_verified: true } },
          data: { appId: APP_ID, token: token3 },
        },
        db,
        nowFn: () => baseNow + 2000 + PARENT_INVITE_TTL_MS + 1000,
      })
    ).rejects.toThrow(/expired/i);

    // 6. Per-UID failed-attempt throttling on fallbackCode brute-force (5 failures -> 6th blocked)
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(
        executeAcceptParentInvite({
          request: {
            auth: { uid: 'uid-bruteforce', token: { email: 'brute@example.com', email_verified: true } },
            data: { appId: APP_ID, fallbackCode: `PR-FAKE-000${attempt}` },
          },
          db,
          nowFn: () => baseNow + 10_000 + attempt * 1000,
        })
      ).rejects.toThrow(/Invalid invite link or backup code/i);
    }
    await expect(
      executeAcceptParentInvite({
        request: {
          auth: { uid: 'uid-bruteforce', token: { email: 'brute@example.com', email_verified: true } },
          data: { appId: APP_ID, fallbackCode: 'PR-FAKE-9999' },
        },
        db,
        nowFn: () => baseNow + 20_000,
      })
    ).rejects.toThrow(/Too many failed backup code attempts/i);
  });

  it('Deletion parity: revokes/deletes pending profileInvites when an athlete deletes their profile or account', async () => {
    const db = createInMemoryFirestore({
      [`artifacts/${APP_ID}/public/data/players/ath-del-1`]: {
        name: 'Delete Me',
        athleteUid: 'uid-del-ath',
        ownerUid: 'uid-del-ath',
      },
      [`artifacts/${APP_ID}/public/data/profileInvites/inv-pending-1`]: {
        playerId: 'ath-del-1',
        athleteUid: 'uid-del-ath',
        targetParentEmail: 'mom.del@example.com',
        status: 'pending',
        expiresAt: 1800000000000,
      },
      [`artifacts/${APP_ID}/public/data/profileInvites/inv-claimed-keep`]: {
        playerId: 'ath-del-1',
        athleteUid: 'uid-del-ath',
        targetParentEmail: 'dad.del@example.com',
        status: 'claimed',
        expiresAt: 1800000000000,
      },
    });

    const res = await executeRevokePendingParentInvites({
      request: {
        auth: { uid: 'uid-del-ath' },
        data: { appId: APP_ID, playerId: 'ath-del-1' },
      },
      db,
    });
    expect(res).toEqual({ success: true, revokedCount: 1, purgedClaimsCount: 0 });
    expect(db._store.has(`artifacts/${APP_ID}/public/data/profileInvites/inv-pending-1`)).toBe(false);
    expect(db._store.has(`artifacts/${APP_ID}/public/data/profileInvites/inv-claimed-keep`)).toBe(true);

    // Direct helper cleanup also returns 0 when nothing remains pending
    const second = await revokePendingParentInvitesForAccount({
      db,
      appId: APP_ID,
      athleteUid: 'uid-del-ath',
      playerId: 'ath-del-1',
    });
    expect(second).toEqual({ revokedCount: 0, purgedClaimsCount: 0 });
  });
});

// ============================================================================
// PASS 2 (FLOW 3): PUBLIC PROFILE CLAIM REQUESTS & ADMIN APPROVAL QUEUE
// ============================================================================
describe('Pass 2 (Flow 3) -- Public Profile Claim Requests, Admin Review Queue & Upgrade Parity', () => {
  const APP_ID = 'demo-dna-app';

  it('exports Pass 2 v2 callables with no wildcard cors: true', () => {
    for (const fnName of [
      'requestProfileClaim',
      'adminListPendingClaims',
      'adminResolveProfileClaim',
      'acceptProfileInvite',
    ]) {
      expect(typeof functionsExports[fnName], `Expected ${fnName} to be exported`).toBe('function');
      expect(functionsExports[fnName]?.__endpoint?.cors).not.toBe(true);
    }
  });

  it('requestProfileClaim returns the exact same neutral response for matched email, unmatched email, and already-claimed profile (zero enumeration), auto-invites on match, deduplicates unmatched pendingClaims, and enforces rate limits', async () => {
    const db = createInMemoryFirestore({
      [`artifacts/${APP_ID}/public/data/players/unclaimed-p1`]: {
        name: 'Sofia Clinic',
        gradYear: 2028,
        primaryPos: 'WR',
        dnaScore: 8.9,
        isVerified: true,
        isHidden: false,
      },
      [`artifacts/${APP_ID}/private/data/playerPii/unclaimed-p1`]: {
        athleteEmail: 'sofia.clinic@example.com',
        parentEmail: 'mom.sofia@example.com',
      },
      [`artifacts/${APP_ID}/public/data/players/claimed-p2`]: {
        name: 'Already Claimed',
        gradYear: 2027,
        primaryPos: 'QB',
        dnaScore: 9.0,
        isVerified: true,
        isHidden: false,
        athleteUid: 'uid-existing-owner',
      },
      [`artifacts/${APP_ID}/private/data/playerPii/claimed-p2`]: {
        athleteEmail: 'already@example.com',
      },
    });

    const sentEmails = [];
    const mockFetch = vi.fn().mockImplementation(async (_url, opts) => {
      sentEmails.push(JSON.parse(opts.body));
      return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'em_p2' }) };
    });

    const expectedNeutral = { ok: true, message: PROFILE_CLAIM_NEUTRAL_MESSAGE };

    // 1. Branch A (matched clinic email) -> neutral response, creates profileInvites + Resend, ZERO pendingClaims
    const branchA = await executeRequestProfileClaim({
      request: {
        auth: null,
        rawRequest: { headers: { 'x-forwarded-for': '203.0.113.10' } },
        data: {
          appId: APP_ID,
          playerId: 'unclaimed-p1',
          requesterName: 'Sofia Clinic',
          requesterEmail: '  SOFIA.CLINIC@Example.COM ',
          requestedRole: 'athlete',
          note: 'Nov 29 clinic',
        },
      },
      db,
      resendApiKey: 're_test_key',
      fetchFn: mockFetch,
      nowFn: () => 1776000000000,
    });
    expect(branchA).toEqual(expectedNeutral);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toEqual(['sofia.clinic@example.com']);

    const invitesAfterA = Array.from(db._store.entries()).filter(([k]) =>
      k.includes('/profileInvites/')
    );
    const claimsAfterA = Array.from(db._store.entries()).filter(([k]) =>
      k.includes('/pendingClaims/')
    );
    expect(invitesAfterA).toHaveLength(1);
    expect(invitesAfterA[0][1]).toMatchObject({
      playerId: 'unclaimed-p1',
      targetEmail: 'sofia.clinic@example.com',
      targetRole: 'athlete',
      inviteType: 'profile_claim',
      status: 'pending',
    });
    expect(claimsAfterA).toHaveLength(0);

    // 2. Branch B (unmatched email) -> EXACT same neutral response, creates pendingClaims doc
    const branchB1 = await executeRequestProfileClaim({
      request: {
        auth: { uid: 'uid-requester-b' },
        rawRequest: { headers: { 'x-forwarded-for': '203.0.113.11' } },
        data: {
          appId: APP_ID,
          playerId: 'unclaimed-p1',
          requesterName: 'Sofia New Email',
          requesterEmail: 'sofia.new@example.com',
          requestedRole: 'athlete',
          note: 'Attended Turkey Bowl clinic',
        },
      },
      db,
      resendApiKey: 're_test_key',
      fetchFn: mockFetch,
      nowFn: () => 1776000005000,
    });
    expect(branchB1).toEqual(expectedNeutral);
    expect(sentEmails).toHaveLength(1); // No Resend triggered for unmatched email

    // Repeat request for same (playerId, email) MUST deduplicate (still only 1 pendingClaims doc)
    const branchB2 = await executeRequestProfileClaim({
      request: {
        auth: { uid: 'uid-requester-b' },
        rawRequest: { headers: { 'x-forwarded-for': '203.0.113.11' } },
        data: {
          appId: APP_ID,
          playerId: 'unclaimed-p1',
          requesterName: 'Sofia New Email',
          requesterEmail: 'SOFIA.NEW@example.com',
          requestedRole: 'athlete',
          note: 'Updated note',
        },
      },
      db,
      resendApiKey: 're_test_key',
      fetchFn: mockFetch,
      nowFn: () => 1776000010000,
    });
    expect(branchB2).toEqual(expectedNeutral);
    const claimsAfterB = Array.from(db._store.entries()).filter(([k]) =>
      k.includes('/pendingClaims/')
    );
    expect(claimsAfterB).toHaveLength(1);
    expect(claimsAfterB[0][1]).toMatchObject({
      playerId: 'unclaimed-p1',
      athleteDisplayName: 'Sofia Clinic',
      requesterEmail: 'sofia.new@example.com',
      requestedRole: 'athlete',
      status: 'pending',
      createdByUid: 'uid-requester-b',
      note: 'Updated note',
    });

    // 3. Already-claimed profile -> EXACT same neutral response, zero new invites or pendingClaims
    const alreadyClaimedRes = await executeRequestProfileClaim({
      request: {
        auth: null,
        rawRequest: { headers: { 'x-forwarded-for': '203.0.113.12' } },
        data: {
          appId: APP_ID,
          playerId: 'claimed-p2',
          requesterName: 'Impersonator',
          requesterEmail: 'already@example.com',
          requestedRole: 'athlete',
        },
      },
      db,
      resendApiKey: 're_test_key',
      fetchFn: mockFetch,
      nowFn: () => 1776000020000,
    });
    expect(alreadyClaimedRes).toEqual(expectedNeutral);
    expect(sentEmails).toHaveLength(1);
    expect(
      Array.from(db._store.entries()).filter(([k]) => k.includes('/pendingClaims/'))
    ).toHaveLength(1);

    // 4. Rate limit enforcement (5 requests / hour per IP -> 6th fails with resource-exhausted)
    for (let i = 0; i < 5; i += 1) {
      await executeRequestProfileClaim({
        request: {
          auth: null,
          rawRequest: { headers: { 'x-forwarded-for': '198.51.100.77' } },
          data: {
            appId: APP_ID,
            playerId: 'claimed-p2',
            requesterName: `Spammer ${i}`,
            requesterEmail: `spam${i}@example.com`,
            requestedRole: 'athlete',
          },
        },
        db,
        fetchFn: mockFetch,
        nowFn: () => 1776000100000 + i * 1000,
      });
    }
    await expect(
      executeRequestProfileClaim({
        request: {
          auth: null,
          rawRequest: { headers: { 'x-forwarded-for': '198.51.100.77' } },
          data: {
            appId: APP_ID,
            playerId: 'claimed-p2',
            requesterName: 'Spammer 6',
            requesterEmail: 'spam6@example.com',
            requestedRole: 'athlete',
          },
        },
        db,
        fetchFn: mockFetch,
        nowFn: () => 1776000110000,
      })
    ).rejects.toThrow(/Too many claim requests/i);
  });

  it('adminListPendingClaims & adminResolveProfileClaim reject non-admins (including fake admin email shortcuts), approve with single-use 72h invite + Resend, reject cleanly, and acceptProfileInvite upgrades free profile without duplicates', async () => {
    const baseNow = 1776100000000;
    const db = createInMemoryFirestore({
      [`artifacts/${APP_ID}/public/data/admins/uid-real-admin`]: { role: 'admin' },
      [`artifacts/${APP_ID}/public/data/players/clinic-p9`]: {
        name: 'Elena Verified',
        gradYear: 2028,
        primaryPos: 'DB',
        dnaScore: 8.7,
        isVerified: true,
        isHidden: false,
        metrics: { sprint: '4.99s' },
        verifiedMetrics: { sprint: '4.99s' },
      },
      [`artifacts/${APP_ID}/private/data/playerPii/clinic-p9`]: {
        athleteEmail: 'old.clinic@example.com',
        parentEmail: null,
      },
      // Caller already has an unverified free-signup profile that MUST be merged/deleted on accept
      [`artifacts/${APP_ID}/public/data/players/free-elena`]: {
        name: 'Elena Verified',
        gradYear: 2028,
        primaryPos: 'DB',
        isVerified: false,
        athleteUid: 'uid-elena',
        ownerUid: 'uid-elena',
        gpa: '3.98',
        hudlLink: 'https://www.hudl.com/video/3/888888',
      },
      [`artifacts/${APP_ID}/private/data/playerPii/free-elena`]: {
        athleteUid: 'uid-elena',
        athleteEmail: 'elena.new@example.com',
      },
      [`artifacts/${APP_ID}/public/data/athletes/uid-elena`]: {
        uid: 'uid-elena',
        role: 'athlete',
        linkedAthleteId: 'free-elena',
      },
      [`artifacts/${APP_ID}/public/data/families/uid-elena`]: {
        uid: 'uid-elena',
        role: 'athlete',
        linkedAthleteId: 'free-elena',
      },
      [`artifacts/${APP_ID}/private/data/pendingClaims/claim-approve-1`]: {
        playerId: 'clinic-p9',
        athleteDisplayName: 'Elena Verified',
        requesterEmail: 'elena.new@example.com',
        requesterName: 'Elena Verified',
        requestedRole: 'athlete',
        note: 'Changed email since camp',
        status: 'pending',
        createdByUid: 'uid-elena',
        createdAt: baseNow,
        updatedAt: baseNow,
      },
      [`artifacts/${APP_ID}/private/data/pendingClaims/claim-reject-2`]: {
        playerId: 'clinic-p9',
        athleteDisplayName: 'Elena Verified',
        requesterEmail: 'random@example.com',
        requesterName: 'Random Person',
        requestedRole: 'parent',
        note: 'Not related',
        status: 'pending',
        createdByUid: null,
        createdAt: baseNow + 1000,
        updatedAt: baseNow + 1000,
      },
    });

    // 1. Non-admin callers (unauth, athlete, parent, scout, fake admin email shortcut) MUST be rejected
    const badCallers = [
      null,
      { uid: 'uid-elena', token: { email: 'elena.new@example.com', email_verified: true } },
      { uid: 'uid-parent', token: { email: 'parent@example.com', email_verified: true } },
      { uid: 'uid-scout', token: { email: 'coach@college.edu', email_verified: true } },
      { uid: 'uid-fake-admin', token: { email: 'fakeadmin@dnaflagfootball.com', email_verified: true } },
    ];
    for (const auth of badCallers) {
      await expect(
        executeAdminListPendingClaims({ request: { auth, data: { appId: APP_ID } }, db })
      ).rejects.toThrow();
      await expect(
        executeAdminResolveProfileClaim({
          request: {
            auth,
            data: { appId: APP_ID, claimId: 'claim-approve-1', action: 'approve' },
          },
          db,
        })
      ).rejects.toThrow();
    }

    // 2. Real allowlisted Admin lists pending claims
    const adminAuth = { uid: 'uid-real-admin', token: { email: 'admin@test.com', email_verified: true } };
    const listRes = await executeAdminListPendingClaims({
      request: { auth: adminAuth, data: { appId: APP_ID } },
      db,
    });
    expect(listRes.ok).toBe(true);
    expect(listRes.pendingCount).toBe(2);

    // 3. Admin approves claim-approve-1 -> creates single-use 72h profile_claim invite + Resend email
    const sentEmails = [];
    const mockFetch = vi.fn().mockImplementation(async (_u, opts) => {
      sentEmails.push(JSON.parse(opts.body));
      return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'em_app' }) };
    });

    const approveRes = await executeAdminResolveProfileClaim({
      request: {
        auth: adminAuth,
        data: { appId: APP_ID, claimId: 'claim-approve-1', action: 'approve' },
      },
      db,
      resendApiKey: 're_test_key',
      fetchFn: mockFetch,
      nowFn: () => baseNow + 5000,
    });
    expect(approveRes).toEqual({ ok: true, status: 'approved', inviteSent: true });
    expect(sentEmails).toHaveLength(1);
    const magicToken = sentEmails[0].text.match(/\/claim\?token=([A-Za-z0-9_-]+)/)?.[1];
    expect(magicToken).toBeTruthy();

    expect(
      db._store.get(`artifacts/${APP_ID}/private/data/pendingClaims/claim-approve-1`)
    ).toMatchObject({
      status: 'approved',
      resolvedByUid: 'uid-real-admin',
      resolvedAt: baseNow + 5000,
    });

    // 4. Admin rejects claim-reject-2 cleanly
    const rejectRes = await executeAdminResolveProfileClaim({
      request: {
        auth: adminAuth,
        data: {
          appId: APP_ID,
          claimId: 'claim-reject-2',
          action: 'reject',
          rejectionNote: 'Could not verify attendance',
        },
      },
      db,
      nowFn: () => baseNow + 6000,
    });
    expect(rejectRes).toEqual({ ok: true, status: 'rejected', inviteSent: false });
    expect(
      db._store.get(`artifacts/${APP_ID}/private/data/pendingClaims/claim-reject-2`)
    ).toMatchObject({
      status: 'rejected',
      resolvedByUid: 'uid-real-admin',
      rejectionNote: 'Could not verify attendance',
    });

    // 5. Claiming the profile_claim invite enforces email_verified === true & targetEmail match
    await expect(
      executeAcceptParentInvite({
        request: {
          auth: { uid: 'uid-elena', token: { email: 'elena.new@example.com', email_verified: false } },
          data: { appId: APP_ID, token: magicToken },
        },
        db,
        nowFn: () => baseNow + 7000,
      })
    ).rejects.toThrow(/verify your email/i);

    await expect(
      executeAcceptParentInvite({
        request: {
          auth: { uid: 'uid-wrong', token: { email: 'wrong@example.com', email_verified: true } },
          data: { appId: APP_ID, token: magicToken },
        },
        db,
        nowFn: () => baseNow + 7500,
      })
    ).rejects.toThrow(/different email address/i);

    // 6. Verified matching athlete accepts -> atomically upgrades & deletes free-elena (ZERO duplicates!)
    const acceptRes = await executeAcceptParentInvite({
      request: {
        auth: { uid: 'uid-elena', token: { email: 'ELENA.NEW@Example.COM', email_verified: true } },
        data: { appId: APP_ID, token: magicToken },
      },
      db,
      nowFn: () => baseNow + 8000,
    });
    expect(acceptRes).toMatchObject({
      success: true,
      playerId: 'clinic-p9',
      role: 'athlete',
      upgradedFromFreeProfileId: 'free-elena',
    });
    expect(db._store.has(`artifacts/${APP_ID}/public/data/players/free-elena`)).toBe(false);
    expect(db._store.has(`artifacts/${APP_ID}/private/data/playerPii/free-elena`)).toBe(false);
    expect(db._store.get(`artifacts/${APP_ID}/public/data/players/clinic-p9`)).toMatchObject({
      athleteUid: 'uid-elena',
      ownerUid: 'uid-elena',
      isVerified: true,
      dnaScore: 8.7,
      gpa: '3.98',
      hudlLink: 'https://www.hudl.com/video/3/888888',
    });
    expect(db._store.get(`artifacts/${APP_ID}/public/data/athletes/uid-elena`).linkedAthleteId).toBe(
      'clinic-p9'
    );
  });

  it('Deletion parity: cleans up pending pendingClaims when a player or requesting account is deleted', async () => {
    const db = createInMemoryFirestore({
      [`artifacts/${APP_ID}/private/data/pendingClaims/claim-by-player`]: {
        playerId: 'player-del-2',
        createdByUid: 'uid-other',
        status: 'pending',
      },
      [`artifacts/${APP_ID}/private/data/pendingClaims/claim-by-uid`]: {
        playerId: 'player-keep-9',
        createdByUid: 'uid-del-2',
        status: 'pending',
      },
      [`artifacts/${APP_ID}/private/data/pendingClaims/claim-already-resolved`]: {
        playerId: 'player-del-2',
        createdByUid: 'uid-del-2',
        status: 'approved',
      },
    });

    const cleanupRes = await revokePendingParentInvitesForAccount({
      db,
      appId: APP_ID,
      athleteUid: 'uid-del-2',
      playerId: 'player-del-2',
    });
    expect(cleanupRes).toEqual({ revokedCount: 0, purgedClaimsCount: 2 });
    expect(db._store.has(`artifacts/${APP_ID}/private/data/pendingClaims/claim-by-player`)).toBe(false);
    expect(db._store.has(`artifacts/${APP_ID}/private/data/pendingClaims/claim-by-uid`)).toBe(false);
    expect(
      db._store.has(`artifacts/${APP_ID}/private/data/pendingClaims/claim-already-resolved`)
    ).toBe(true);

    const directSecond = await purgePendingClaimsForAccount({
      db,
      appId: APP_ID,
      uid: 'uid-del-2',
      playerId: 'player-del-2',
    });
    expect(directSecond).toEqual({ purgedClaimsCount: 0 });
  });

  it('Standalone requestProfileClaim (playerId: null): validates athlete name & grad year, silently matches hidden/<6.0 clinic email (Branch A, zero pendingClaims), queues deduplicated standalone pendingClaim (Branch B), and returns identical neutral message', async () => {
    const db = createInMemoryFirestore({
      // Hidden / <6.0 verified clinic profile not visible on Top Performers leaderboard
      [`artifacts/${APP_ID}/public/data/players/hidden-clinic-p1`]: {
        name: 'Jordan Hidden',
        gradYear: 2029,
        primaryPos: 'WR',
        dnaScore: 5.5,
        isVerified: true,
        isHidden: true,
      },
      [`artifacts/${APP_ID}/private/data/playerPii/hidden-clinic-p1`]: {
        athleteEmail: 'jordan.clinic@example.com',
        guardianEmail: 'parent.jordan@example.com',
      },
      // Already-claimed verified clinic profile
      [`artifacts/${APP_ID}/public/data/players/claimed-clinic-p2`]: {
        name: 'Taylor Claimed',
        gradYear: 2028,
        primaryPos: 'QB',
        dnaScore: 8.4,
        isVerified: true,
        isHidden: false,
        athleteUid: 'uid-existing-taylor',
      },
      [`artifacts/${APP_ID}/private/data/playerPii/claimed-clinic-p2`]: {
        athleteEmail: 'taylor.claimed@example.com',
      },
    });

    const sentEmails = [];
    const mockFetch = vi.fn().mockImplementation(async (_url, opts) => {
      sentEmails.push(JSON.parse(opts.body));
      return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'em_standalone' }) };
    });

    const expectedNeutral = { ok: true, message: PROFILE_CLAIM_NEUTRAL_MESSAGE };

    // 0. Validation: missing athlete name, oversized athlete name, or invalid grad year rejected
    await expect(
      executeRequestProfileClaim({
        request: {
          auth: null,
          data: {
            appId: APP_ID,
            playerId: null,
            requestedAthleteName: '   ',
            requestedGradYear: '2029',
            requestedRole: 'athlete',
            requesterName: 'Jordan Hidden',
            requesterEmail: 'jordan.clinic@example.com',
          },
        },
        db,
      })
    ).rejects.toThrow(/athlete's full name/i);

    await expect(
      executeRequestProfileClaim({
        request: {
          auth: null,
          data: {
            appId: APP_ID,
            playerId: null,
            requestedAthleteName: 'A'.repeat(121),
            requestedGradYear: '2029',
            requestedRole: 'athlete',
            requesterName: 'Jordan Hidden',
            requesterEmail: 'jordan.clinic@example.com',
          },
        },
        db,
      })
    ).rejects.toThrow(/120 characters/i);

    await expect(
      executeRequestProfileClaim({
        request: {
          auth: null,
          data: {
            appId: APP_ID,
            playerId: null,
            requestedAthleteName: 'Jordan Hidden',
            requestedGradYear: '29',
            requestedRole: 'athlete',
            requesterName: 'Jordan Hidden',
            requesterEmail: 'jordan.clinic@example.com',
          },
        },
        db,
      })
    ).rejects.toThrow(/4-digit graduation year/i);

    // 1. Branch A (Silent Email Match on hidden < 6.0 clinic profile) -> invites immediately, ZERO pendingClaims
    const branchA = await executeRequestProfileClaim({
      request: {
        auth: null,
        rawRequest: { headers: { 'x-forwarded-for': '203.0.113.50' } },
        data: {
          appId: APP_ID,
          playerId: null,
          requestedAthleteName: 'Jordan Hidden',
          requestedGradYear: 2029,
          requesterRole: 'athlete',
          requesterName: 'Jordan Hidden',
          requesterEmail: '  JORDAN.CLINIC@Example.COM ',
          note: 'Attended Nov 29 Roxbury clinic',
        },
      },
      db,
      resendApiKey: 're_test_key',
      fetchFn: mockFetch,
      nowFn: () => 1776200000000,
    });
    expect(branchA).toEqual(expectedNeutral);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toEqual(['jordan.clinic@example.com']);

    const invitesAfterA = Array.from(db._store.entries()).filter(([k]) =>
      k.includes('/profileInvites/')
    );
    const claimsAfterA = Array.from(db._store.entries()).filter(([k]) =>
      k.includes('/pendingClaims/')
    );
    expect(invitesAfterA).toHaveLength(1);
    expect(invitesAfterA[0][1]).toMatchObject({
      playerId: 'hidden-clinic-p1',
      targetEmail: 'jordan.clinic@example.com',
      targetRole: 'athlete',
      inviteType: 'profile_claim',
      status: 'pending',
    });
    expect(claimsAfterA).toHaveLength(0);

    // 2. Branch B (No Email Match) -> creates deduplicated pendingClaims with playerId: null + athlete name/grad year
    const branchB1 = await executeRequestProfileClaim({
      request: {
        auth: { uid: 'uid-standalone-parent' },
        rawRequest: { headers: { 'x-forwarded-for': '203.0.113.51' } },
        data: {
          appId: APP_ID,
          playerId: null,
          requestedAthleteName: 'Jordan Hidden',
          requestedGradYear: '2029',
          requesterRole: 'parent',
          requesterName: 'Pat Hidden',
          requesterEmail: 'different.email@example.com',
          note: 'Used work email at clinic',
        },
      },
      db,
      resendApiKey: 're_test_key',
      fetchFn: mockFetch,
      nowFn: () => 1776200005000,
    });
    expect(branchB1).toEqual(expectedNeutral);
    expect(sentEmails).toHaveLength(1); // No Resend sent on unmatched email

    // Repeat submission for same email + athlete name deduplicates to 1 pendingClaims doc
    const branchB2 = await executeRequestProfileClaim({
      request: {
        auth: { uid: 'uid-standalone-parent' },
        rawRequest: { headers: { 'x-forwarded-for': '203.0.113.51' } },
        data: {
          appId: APP_ID,
          playerId: null,
          requestedAthleteName: '  Jordan Hidden ',
          requestedGradYear: '2029',
          requesterRole: 'parent',
          requesterName: 'Pat Hidden',
          requesterEmail: 'DIFFERENT.EMAIL@example.com',
          note: 'Updated Roxbury clinic note',
        },
      },
      db,
      resendApiKey: 're_test_key',
      fetchFn: mockFetch,
      nowFn: () => 1776200010000,
    });
    expect(branchB2).toEqual(expectedNeutral);

    const claimsAfterB = Array.from(db._store.entries()).filter(([k]) =>
      k.includes('/pendingClaims/')
    );
    expect(claimsAfterB).toHaveLength(1);
    expect(claimsAfterB[0][1]).toMatchObject({
      playerId: null,
      requestedAthleteName: 'Jordan Hidden',
      requestedGradYear: '2029',
      requesterRole: 'parent',
      requestedRole: 'parent',
      requesterName: 'Pat Hidden',
      requesterEmail: 'different.email@example.com',
      note: 'Updated Roxbury clinic note',
      status: 'pending',
    });

    // 3. Already-claimed profile matching email + athlete name -> IDENTICAL neutral response, zero new invites or pendingClaims
    const alreadyClaimed = await executeRequestProfileClaim({
      request: {
        auth: null,
        rawRequest: { headers: { 'x-forwarded-for': '203.0.113.52' } },
        data: {
          appId: APP_ID,
          playerId: null,
          requestedAthleteName: 'Taylor Claimed',
          requestedGradYear: '2028',
          requesterRole: 'athlete',
          requesterName: 'Taylor Claimed',
          requesterEmail: 'taylor.claimed@example.com',
        },
      },
      db,
      resendApiKey: 're_test_key',
      fetchFn: mockFetch,
      nowFn: () => 1776200020000,
    });
    expect(alreadyClaimed).toEqual(expectedNeutral);
    expect(sentEmails).toHaveLength(1);
    expect(
      Array.from(db._store.entries()).filter(([k]) => k.includes('/pendingClaims/'))
    ).toHaveLength(1);
  });

  it('executeAdminResolveProfileClaim approves standalone (playerId: null) claim with admin-selected playerId, rejects approval if playerId missing, and supports clean rejection', async () => {
    const baseNow = 1776300000000;
    const db = createInMemoryFirestore({
      [`artifacts/${APP_ID}/public/data/admins/uid-admin-standalone`]: { role: 'admin' },
      [`artifacts/${APP_ID}/public/data/players/clinic-hidden-55`]: {
        name: 'Casey Roxbury',
        gradYear: 2029,
        primaryPos: 'DB',
        dnaScore: 5.7,
        isVerified: true,
        isHidden: true,
        metrics: { sprint: '5.75s' },
      },
      [`artifacts/${APP_ID}/private/data/playerPii/clinic-hidden-55`]: {
        athleteEmail: 'old.roxbury@example.com',
      },
      [`artifacts/${APP_ID}/private/data/pendingClaims/standalone-claim-1`]: {
        playerId: null,
        athleteDisplayName: 'Casey Roxbury',
        requestedAthleteName: 'Casey Roxbury',
        requestedGradYear: '2029',
        requesterEmail: 'casey.new@example.com',
        requesterName: 'Casey Roxbury',
        requestedRole: 'athlete',
        requesterRole: 'athlete',
        note: 'Attended Nov 29 Roxbury clinic',
        status: 'pending',
        createdByUid: 'uid-casey',
        createdAt: baseNow,
        updatedAt: baseNow,
      },
      [`artifacts/${APP_ID}/private/data/pendingClaims/standalone-claim-reject`]: {
        playerId: null,
        athleteDisplayName: 'Unknown Person',
        requestedAthleteName: 'Unknown Person',
        requestedGradYear: '2028',
        requesterEmail: 'unknown@example.com',
        requesterName: 'Unknown Person',
        requestedRole: 'athlete',
        requesterRole: 'athlete',
        note: '',
        status: 'pending',
        createdByUid: null,
        createdAt: baseNow + 1000,
        updatedAt: baseNow + 1000,
      },
    });

    const adminAuth = {
      uid: 'uid-admin-standalone',
      token: { email: 'admin@test.com', email_verified: true },
    };

    // 1. Listing returns playerId: null plus requestedAthleteName & requestedGradYear
    const listRes = await executeAdminListPendingClaims({
      request: { auth: adminAuth, data: { appId: APP_ID } },
      db,
    });
    expect(listRes.pendingCount).toBe(2);
    const listedStandalone = listRes.pending.find((c) => c.claimId === 'standalone-claim-1');
    expect(listedStandalone).toMatchObject({
      playerId: null,
      requestedAthleteName: 'Casey Roxbury',
      requestedGradYear: '2029',
    });

    // 2. Approving a standalone claim WITHOUT targetPlayerId / playerId MUST fail
    await expect(
      executeAdminResolveProfileClaim({
        request: {
          auth: adminAuth,
          data: { appId: APP_ID, claimId: 'standalone-claim-1', action: 'approve' },
        },
        db,
        nowFn: () => baseNow + 2000,
      })
    ).rejects.toThrow(/select a matching athlete profile/i);

    // 3. Approving with admin-selected playerId succeeds, stores playerId on claim, sends single-use 72h invite
    const sentEmails = [];
    const mockFetch = vi.fn().mockImplementation(async (_u, opts) => {
      sentEmails.push(JSON.parse(opts.body));
      return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'em_st_app' }) };
    });

    const approveRes = await executeAdminResolveProfileClaim({
      request: {
        auth: adminAuth,
        data: {
          appId: APP_ID,
          claimId: 'standalone-claim-1',
          action: 'approve',
          targetPlayerId: 'clinic-hidden-55',
        },
      },
      db,
      resendApiKey: 're_test_key',
      fetchFn: mockFetch,
      nowFn: () => baseNow + 3000,
    });
    expect(approveRes).toEqual({ ok: true, status: 'approved', inviteSent: true });
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toEqual(['casey.new@example.com']);

    expect(
      db._store.get(`artifacts/${APP_ID}/private/data/pendingClaims/standalone-claim-1`)
    ).toMatchObject({
      playerId: 'clinic-hidden-55',
      athleteDisplayName: 'Casey Roxbury',
      status: 'approved',
      resolvedByUid: 'uid-admin-standalone',
    });

    const magicToken = sentEmails[0].text.match(/\/claim\?token=([A-Za-z0-9_-]+)/)?.[1];
    expect(magicToken).toBeTruthy();

    // Accepting the invite links & unhides the verified clinic profile cleanly
    const acceptRes = await executeAcceptParentInvite({
      request: {
        auth: {
          uid: 'uid-casey',
          token: { email: 'casey.new@example.com', email_verified: true },
        },
        data: { appId: APP_ID, token: magicToken },
      },
      db,
      nowFn: () => baseNow + 4000,
    });
    expect(acceptRes).toMatchObject({
      success: true,
      playerId: 'clinic-hidden-55',
      role: 'athlete',
    });
    expect(db._store.get(`artifacts/${APP_ID}/public/data/players/clinic-hidden-55`)).toMatchObject({
      athleteUid: 'uid-casey',
      isVerified: true,
      isHidden: false,
      dnaScore: 5.7,
    });

    // 4. Rejecting a standalone (playerId: null) claim works cleanly with optional rejectionNote
    const rejectRes = await executeAdminResolveProfileClaim({
      request: {
        auth: adminAuth,
        data: {
          appId: APP_ID,
          claimId: 'standalone-claim-reject',
          action: 'reject',
          rejectionNote: 'No clinic record on file',
        },
      },
      db,
      nowFn: () => baseNow + 5000,
    });
    expect(rejectRes).toEqual({ ok: true, status: 'rejected', inviteSent: false });
    expect(
      db._store.get(`artifacts/${APP_ID}/private/data/pendingClaims/standalone-claim-reject`)
    ).toMatchObject({
      playerId: null,
      status: 'rejected',
      rejectionNote: 'No clinic record on file',
    });
  });
});

describe('Admin Self-Deletion Parity Alert (notifyAdminAccountDeletion)', () => {
  it('exports notifyAdminAccountDeletion as a v2 callable with explicit non-wildcard CORS', () => {
    expect(typeof functionsExports.notifyAdminAccountDeletion).toBe('function');
    expect(functionsExports.notifyAdminAccountDeletion?.__endpoint?.cors).not.toBe(true);
  });

  it('rejects unauthenticated calls with unauthenticated error', async () => {
    await expect(
      executeNotifyAdminAccountDeletion({
        request: {
          auth: null,
          data: { role: 'athlete', scope: 'full_account', wasVerified: true },
        },
        resendApiKey: 're_test_key',
      })
    ).rejects.toThrow(/Authentication required/i);
  });

  it('sends Resend admin alert using strictly request.auth.token.email (ignoring spoofed data.email) with validated role, scope, and wasVerified', async () => {
    const sentPayloads = [];
    const mockFetch = vi.fn().mockImplementation(async (url, opts) => {
      expect(url).toBe('https://api.resend.com/emails');
      sentPayloads.push(JSON.parse(opts.body));
      return { ok: true, status: 200 };
    });

    const fixedNow = Date.UTC(2026, 11, 31, 14, 30, 0);
    const res = await executeNotifyAdminAccountDeletion({
      request: {
        auth: {
          uid: 'uid-deleting-athlete',
          token: { email: 'real.athlete@example.com', email_verified: true },
        },
        data: {
          email: 'spoofed.victim@example.com',
          uid: 'uid-spoofed',
          role: 'athlete',
          scope: 'full_account',
          wasVerified: true,
        },
      },
      resendApiKey: 're_test_key',
      adminAlertEmail: DEFAULT_ADMIN_ALERT_EMAIL,
      fetchFn: mockFetch,
      nowFn: () => fixedNow,
    });

    expect(res).toEqual({ notified: true });
    expect(sentPayloads).toHaveLength(1);
    const payload = sentPayloads[0];
    expect(payload.to).toEqual(['info@dnaflagfootball.com']);
    expect(payload.subject).toBe('[RushLine] Self-Deletion Alert — Full Account (athlete)');
    expect(payload.text).toContain('Account Email: real.athlete@example.com');
    expect(payload.text).not.toContain('spoofed.victim@example.com');
    expect(payload.html).toContain('real.athlete@example.com');
    expect(payload.html).not.toContain('spoofed.victim@example.com');
    expect(payload.text).toContain('Role: athlete');
    expect(payload.text).toContain('Deletion Scope: Full Account');
    expect(payload.text).toContain('Verified Status: Yes');
    expect(payload.text).toContain('2026-12-31T14:30:00.000Z');
    expect(payload.text).toContain(
      'Action needed: Remove this email from MailerLite and Jotform exports if present.'
    );

    // Also verify profile_only scope + invalid role fallback to 'unknown' + wasVerified false
    const resProfileOnly = await executeNotifyAdminAccountDeletion({
      request: {
        auth: {
          uid: 'uid-deleting-parent',
          token: { email: 'parent.user@example.com', email_verified: true },
        },
        data: {
          role: 'superadmin_injection\r\nBcc:evil@x.com',
          scope: 'profile_only',
          wasVerified: false,
        },
      },
      resendApiKey: 're_test_key',
      adminAlertEmail: 'ops@rushlineratings.com',
      fetchFn: mockFetch,
      nowFn: () => fixedNow,
    });

    expect(resProfileOnly).toEqual({ notified: true });
    expect(sentPayloads).toHaveLength(2);
    expect(sentPayloads[1].to).toEqual(['ops@rushlineratings.com']);
    expect(sentPayloads[1].subject).toBe('[RushLine] Self-Deletion Alert — Profile Only (unknown)');
    expect(sentPayloads[1].text).toContain('Deletion Scope: Profile Only');
    expect(sentPayloads[1].text).toContain('Verified Status: No');
  });

  it('fails gracefully ({ notified: false }) without throwing when Resend is unconfigured, returns non-2xx, or throws network error', async () => {
    const authReq = {
      auth: {
        uid: 'uid-safe-delete',
        token: { email: 'safe.user@example.com', email_verified: true },
      },
      data: { role: 'scout', scope: 'full_account', wasVerified: false },
    };

    // 1. Missing API key (e.g., local emulator)
    const unconfiguredRes = await executeNotifyAdminAccountDeletion({
      request: authReq,
      resendApiKey: '',
    });
    expect(unconfiguredRes).toEqual({ notified: false });

    // 2. Resend HTTP 500 error
    const non2xxRes = await executeNotifyAdminAccountDeletion({
      request: authReq,
      resendApiKey: 're_test_key',
      fetchFn: vi.fn().mockResolvedValue({ ok: false, status: 500 }),
    });
    expect(non2xxRes).toEqual({ notified: false });

    // 3. Resend network rejection
    const threwRes = await executeNotifyAdminAccountDeletion({
      request: authReq,
      resendApiKey: 're_test_key',
      fetchFn: vi.fn().mockRejectedValue(new Error('ECONNRESET')),
    });
    expect(threwRes).toEqual({ notified: false });
  });
});
