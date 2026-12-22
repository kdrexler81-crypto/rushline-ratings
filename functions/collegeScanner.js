// functions/collegeScanner.js
// Shared College Scanner helper called by scheduledCollegeScan (onSchedule),
// scanCollegesNow (admin-only onCall), and triggerCollegeScan (backward-compatible alias).

const dns = require("node:dns").promises;
const { sanitizeExternalHttpUrl, isBlockedIp } = require("./securityHelpers");
const { normalizeSourceUrl } = require("./newsScanner");

const DEFAULT_APP_ID = "1:1017762631786:web:1663a6a926887b6173fa13";
const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
const ARTICLE_FETCH_TIMEOUT_MS = 7000;
const ARTICLE_MAX_BYTES = 512 * 1024;
const ARTICLE_TEXT_MAX_CHARS = 8000;
const ARTICLE_MAX_REDIRECTS = 4;

const AGGREGATOR_BLOCKLIST_DOMAINS = [
  "fieldlevel.com",
  "ncsasports.org",
  "sportsrecruits.com",
];

const NEWS_PROXY_DOMAINS = [
  "news.google.com",
  "google.com",
];

const CANONICAL_DIVISIONS = [
  "NCAA DI",
  "NCAA DII",
  "NCAA DIII",
  "NAIA",
  "NJCAA",
  "3C2A",
  "USCAA",
  "Club",
];

const VALID_COLLEGE_STATUSES = [
  "Active",
  "Announced",
  "Launching 2026-27",
  "Launching 2027-28",
  "Club",
  "Inactive",
];

const US_STATE_CODES = new Set([
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL",
  "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME",
  "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH",
  "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI",
  "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI",
  "WY",
]);

const TRACKED_COLLEGE_FIELDS = ["headCoach", "email", "division", "status"];

const DEFAULT_COLLEGE_RSS_FEEDS = [
  {
    type: "NEW_PROGRAM",
    name: "Collegiate Flag Football",
    url: "https://www.collegiateflagfootball.com/feed/",
  },
  {
    type: "NEW_PROGRAM",
    name: "BreakAway Data",
    url: "https://www.breakawaydata.com/flag-football-updates/feed.xml",
  },
  {
    type: "NEW_PROGRAM",
    name: "Bing News - New Programs",
    url: "https://www.bing.com/news/search?q=%22women%27s+flag+football%22+(%22adds%22+OR+%22launches%22+OR+%22announces%22+OR+%22new+program%22+OR+%22varsity%22)+(college+OR+university+OR+NCAA+OR+NAIA+OR+NJCAA)&format=rss",
  },
  {
    type: "COACH_HIRE",
    name: "Bing News - Coach Hires",
    url: "https://www.bing.com/news/search?q=%22flag+football%22+(%22head+coach%22+OR+%22named+head+coach%22+OR+%22hires%22)+(university+OR+college)&format=rss",
  },
  {
    type: "NEW_PROGRAM",
    name: "Google News - New Programs",
    url: "https://news.google.com/rss/search?q=%22women%27s+flag+football%22+(%22adds%22+OR+%22launches%22+OR+%22announces%22+OR+%22new+program%22+OR+%22varsity%22)&hl=en-US&gl=US&ceid=US:en",
  },
  {
    type: "COACH_HIRE",
    name: "Google News - Coach Hires",
    url: "https://news.google.com/rss/search?q=%22flag+football%22+(%22head+coach%22+OR+%22named+head+coach%22+OR+%22hires%22)+(university+OR+college)&hl=en-US&gl=US&ceid=US:en",
  },
  {
    type: "STATE_SANCTIONING",
    name: "Google News - High School State Sanctioning",
    url: "https://news.google.com/rss/search?q=%22girls+flag+football%22+(%22sanctioned%22+OR+%22sanctioning%22+OR+%22NJSIAA%22+OR+%22NFHS%22+OR+%22state+championship%22)&hl=en-US&gl=US&ceid=US:en",
  },
];

const US_STATE_NAME_TO_SLUG = {
  alabama: { stateSlug: "alabama", stateCode: "AL", stateName: "Alabama" },
  alaska: { stateSlug: "alaska", stateCode: "AK", stateName: "Alaska" },
  arizona: { stateSlug: "arizona", stateCode: "AZ", stateName: "Arizona" },
  arkansas: { stateSlug: "arkansas", stateCode: "AR", stateName: "Arkansas" },
  california: { stateSlug: "california", stateCode: "CA", stateName: "California" },
  colorado: { stateSlug: "colorado", stateCode: "CO", stateName: "Colorado" },
  connecticut: { stateSlug: "connecticut", stateCode: "CT", stateName: "Connecticut" },
  delaware: { stateSlug: "delaware", stateCode: "DE", stateName: "Delaware" },
  florida: { stateSlug: "florida", stateCode: "FL", stateName: "Florida" },
  georgia: { stateSlug: "georgia", stateCode: "GA", stateName: "Georgia" },
  hawaii: { stateSlug: "hawaii", stateCode: "HI", stateName: "Hawaii" },
  idaho: { stateSlug: "idaho", stateCode: "ID", stateName: "Idaho" },
  illinois: { stateSlug: "illinois", stateCode: "IL", stateName: "Illinois" },
  indiana: { stateSlug: "indiana", stateCode: "IN", stateName: "Indiana" },
  iowa: { stateSlug: "iowa", stateCode: "IA", stateName: "Iowa" },
  kansas: { stateSlug: "kansas", stateCode: "KS", stateName: "Kansas" },
  kentucky: { stateSlug: "kentucky", stateCode: "KY", stateName: "Kentucky" },
  louisiana: { stateSlug: "louisiana", stateCode: "LA", stateName: "Louisiana" },
  maine: { stateSlug: "maine", stateCode: "ME", stateName: "Maine" },
  maryland: { stateSlug: "maryland", stateCode: "MD", stateName: "Maryland" },
  massachusetts: { stateSlug: "massachusetts", stateCode: "MA", stateName: "Massachusetts" },
  michigan: { stateSlug: "michigan", stateCode: "MI", stateName: "Michigan" },
  minnesota: { stateSlug: "minnesota", stateCode: "MN", stateName: "Minnesota" },
  mississippi: { stateSlug: "mississippi", stateCode: "MS", stateName: "Mississippi" },
  missouri: { stateSlug: "missouri", stateCode: "MO", stateName: "Missouri" },
  montana: { stateSlug: "montana", stateCode: "MT", stateName: "Montana" },
  nebraska: { stateSlug: "nebraska", stateCode: "NE", stateName: "Nebraska" },
  nevada: { stateSlug: "nevada", stateCode: "NV", stateName: "Nevada" },
  "new hampshire": { stateSlug: "new-hampshire", stateCode: "NH", stateName: "New Hampshire" },
  "new jersey": { stateSlug: "new-jersey", stateCode: "NJ", stateName: "New Jersey" },
  "new mexico": { stateSlug: "new-mexico", stateCode: "NM", stateName: "New Mexico" },
  "new york": { stateSlug: "new-york", stateCode: "NY", stateName: "New York" },
  "north carolina": { stateSlug: "north-carolina", stateCode: "NC", stateName: "North Carolina" },
  "north dakota": { stateSlug: "north-dakota", stateCode: "ND", stateName: "North Dakota" },
  ohio: { stateSlug: "ohio", stateCode: "OH", stateName: "Ohio" },
  oklahoma: { stateSlug: "oklahoma", stateCode: "OK", stateName: "Oklahoma" },
  oregon: { stateSlug: "oregon", stateCode: "OR", stateName: "Oregon" },
  pennsylvania: { stateSlug: "pennsylvania", stateCode: "PA", stateName: "Pennsylvania" },
  "rhode island": { stateSlug: "rhode-island", stateCode: "RI", stateName: "Rhode Island" },
  "south carolina": { stateSlug: "south-carolina", stateCode: "SC", stateName: "South Carolina" },
  "south dakota": { stateSlug: "south-dakota", stateCode: "SD", stateName: "South Dakota" },
  tennessee: { stateSlug: "tennessee", stateCode: "TN", stateName: "Tennessee" },
  texas: { stateSlug: "texas", stateCode: "TX", stateName: "Texas" },
  utah: { stateSlug: "utah", stateCode: "UT", stateName: "Utah" },
  vermont: { stateSlug: "vermont", stateCode: "VT", stateName: "Vermont" },
  virginia: { stateSlug: "virginia", stateCode: "VA", stateName: "Virginia" },
  washington: { stateSlug: "washington", stateCode: "WA", stateName: "Washington" },
  "west virginia": { stateSlug: "west-virginia", stateCode: "WV", stateName: "West Virginia" },
  wisconsin: { stateSlug: "wisconsin", stateCode: "WI", stateName: "Wisconsin" },
  wyoming: { stateSlug: "wyoming", stateCode: "WY", stateName: "Wyoming" },
};

function extractSanctioningProposalFromHeadline(title = "", snippet = "") {
  const combined = `${title || ""} ${snippet || ""}`;
  if (!/\bflag football\b/i.test(combined)) return null;
  if (!/\b(sanction|sanctioned|sanctioning|pilot|state championship|varsity sport|njsiaa|nfhs|hsaa|iaa|saa)\b/i.test(combined)) {
    return null;
  }

  const lower = combined.toLowerCase();
  let matchedState = null;
  for (const [nameKey, meta] of Object.entries(US_STATE_NAME_TO_SLUG)) {
    if (new RegExp(`\\b${nameKey.replace(/\s+/g, "\\s+")}\\b`, "i").test(lower)) {
      matchedState = meta;
      break;
    }
  }
  if (!matchedState) return null;

  const isSanctioned = /\b(officially\s+sanction|votes?\s+to\s+sanction|sanctions\s+girls|approved\s+as\s+a\s+sanctioned|sanctioned\s+varsity)\b/i.test(combined);
  const isPilot = !isSanctioned && /\bpilot\b/i.test(combined);
  const yearMatch = combined.match(/\b(202[4-9]|203\d)\b/);

  return {
    ...matchedState,
    proposedStatus: isSanctioned ? "sanctioned" : isPilot ? "pilot" : "emerging",
    proposedSanctionedYear: isSanctioned && yearMatch ? Number(yearMatch[1]) : null,
  };
}

const COLLEGE_MAX_ITEMS_PER_FEED = 20;

function isAggregatorUrl(rawUrl) {
  const safe = sanitizeExternalHttpUrl(rawUrl || "");
  if (!safe) return false;
  try {
    const host = new URL(safe).hostname.toLowerCase().replace(/^www\./, "");
    return AGGREGATOR_BLOCKLIST_DOMAINS.some(
      (blocked) => host === blocked || host.endsWith(`.${blocked}`)
    );
  } catch {
    return false;
  }
}

function isNewsProxyHost(rawUrl) {
  const safe = sanitizeExternalHttpUrl(rawUrl || "");
  if (!safe) return false;
  try {
    const host = new URL(safe).hostname.toLowerCase().replace(/^www\./, "");
    return NEWS_PROXY_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}

function normalizeSchoolKey(name = "") {
  return String(name || "")
    .toLowerCase()
    .replace(/\bthe\b/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function normalizeDivision(raw = "") {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (CANONICAL_DIVISIONS.includes(s)) return s;
  const upper = s.toUpperCase().replace(/\s+/g, " ");
  if (/NCAA\s*(D\s*III|D3|DIVISION\s*(III|3))/.test(upper)) return "NCAA DIII";
  if (/NCAA\s*(D\s*II|D2|DIVISION\s*(II|2))/.test(upper)) return "NCAA DII";
  if (/NCAA\s*(D\s*I|D1|DIVISION\s*(I|1))/.test(upper)) return "NCAA DI";
  if (/\bNAIA\b/.test(upper)) return "NAIA";
  if (/\bNJCAA\b/.test(upper)) return "NJCAA";
  if (/\b(3C2A|CCCAA)\b/.test(upper)) return "3C2A";
  if (/\bUSCAA\b/.test(upper)) return "USCAA";
  if (/\bCLUB\b/.test(upper)) return "Club";
  return "";
}

function normalizeStateCode(raw = "") {
  const code = String(raw || "").trim().toUpperCase();
  return US_STATE_CODES.has(code) ? code : "";
}

function normalizeStatus(raw = "") {
  const s = String(raw || "").trim();
  if (!s) return "";
  const exact = VALID_COLLEGE_STATUSES.find(
    (st) => st.toLowerCase() === s.toLowerCase()
  );
  return exact || "";
}

function sanitizeEmail(raw = "") {
  const clean = String(raw || "").trim().toLowerCase();
  if (!clean || clean.length > 254) return "";
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(clean)) return "";
  if (/@(example\.com|test\.com|school\.edu|placeholder\.edu)$/i.test(clean)) return "";
  return clean;
}

/**
 * Sanitize an extracted official website URL so a news article's own sourceUrl
 * (or Google News / aggregator link) can NEVER pollute colleges.website.
 */
function sanitizeOfficialWebsiteUrl(candidateUrl = "", articleSourceUrl = "") {
  const safe = sanitizeExternalHttpUrl(candidateUrl || "");
  if (!safe) return "";
  if (isAggregatorUrl(safe) || isNewsProxyHost(safe)) return "";

  const normCandidate = normalizeSourceUrl(safe);
  const normArticle = normalizeSourceUrl(articleSourceUrl || "");
  if (normArticle && normCandidate === normArticle) {
    return "";
  }
  return safe;
}

function isPlaceholderValue(val) {
  if (val === undefined || val === null) return true;
  const s = String(val).trim();
  return !s || /^(tba|tbd|n\/a|none|unknown|needs_manual_check)$/i.test(s);
}

function cleanFieldValue(field, value) {
  if (value === undefined || value === null) return "";
  const trimmed = String(value).trim();
  if (isPlaceholderValue(trimmed)) return "";
  if (field === "email") return sanitizeEmail(trimmed);
  if (field === "division") return normalizeDivision(trimmed) || "";
  if (field === "status") return normalizeStatus(trimmed) || "";
  return trimmed;
}

/**
 * Strip HTML tags/scripts/styles to clean plain text capped at maxChars.
 */
function stripHtmlToPlainText(html = "", maxChars = ARTICLE_TEXT_MAX_CHARS) {
  if (typeof html !== "string" || !html) return "";
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, maxChars);
}

/**
 * Verify a URL resolves only to public IPs (SSRF guard) before fetching article text.
 */
async function assertPublicFetchUrl(rawUrl, dnsLookup = dns.lookup) {
  const safe = sanitizeExternalHttpUrl(rawUrl || "");
  if (!safe) throw new Error("Invalid external URL");
  const parsed = new URL(safe);
  const host = parsed.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("Blocked internal hostname");
  }
  const records = await dnsLookup(host, { all: true });
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error("DNS resolution failed");
  }
  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new Error(`Blocked non-public IP: ${rec.address}`);
    }
  }
  return safe;
}

/**
 * Follow an RSS article URL with a short timeout, SSRF check, and byte cap,
 * returning stripped plain text capped at ~8,000 chars. Returns "" on failure.
 */
async function fetchArticlePlainText(
  rawUrl,
  {
    timeoutMs = ARTICLE_FETCH_TIMEOUT_MS,
    maxChars = ARTICLE_TEXT_MAX_CHARS,
    maxBytes = ARTICLE_MAX_BYTES,
    fetchImpl = globalThis.fetch,
    dnsLookup = dns.lookup,
  } = {}
) {
  if (typeof fetchImpl !== "function") return "";
  let currentUrl;
  try {
    currentUrl = await assertPublicFetchUrl(rawUrl, dnsLookup);
  } catch {
    return "";
  }

  for (let hop = 0; hop <= ARTICLE_MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetchImpl(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; RushLineCollegeScanner/1.0; +https://www.rushlineratings.com)",
          "Accept": "text/html,application/xhtml+xml,text/plain;q=0.8",
        },
      });

      if (resp.status >= 300 && resp.status < 400) {
        const location = resp.headers?.get?.("location");
        if (!location || hop === ARTICLE_MAX_REDIRECTS) {
          return "";
        }
        const resolved = new URL(location, currentUrl).toString();
        currentUrl = await assertPublicFetchUrl(resolved, dnsLookup);
        continue;
      }

      if (!resp.ok) return "";

      const contentType = (resp.headers?.get?.("content-type") || "").toLowerCase();
      if (contentType && !/text\/html|application\/xhtml\+xml|text\/plain/.test(contentType)) {
        return "";
      }

      let rawBody = "";
      if (resp.body && typeof resp.body.getReader === "function") {
        const reader = resp.body.getReader();
        const chunks = [];
        let totalBytes = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            totalBytes += value.byteLength;
            chunks.push(Buffer.from(value));
            if (totalBytes >= maxBytes) {
              try {
                await reader.cancel();
              } catch {
                // ignore
              }
              break;
            }
          }
        }
        rawBody = Buffer.concat(chunks).toString("utf8");
      } else if (typeof resp.text === "function") {
        rawBody = (await resp.text()).slice(0, maxBytes);
      }

      return stripHtmlToPlainText(rawBody, maxChars);
    } catch {
      return "";
    } finally {
      clearTimeout(timer);
    }
  }

  return "";
}

/**
 * Use Gemini to extract structured college program / coaching fields from an article body.
 * Returns sanitized fields object or null if Gemini is unavailable / fails.
 */
async function extractCollegeFieldsWithGemini({
  aiClient,
  title = "",
  contentSnippet = "",
  articleText = "",
  sourceUrl = "",
  feedType = "NEW_PROGRAM",
  model = DEFAULT_GEMINI_MODEL,
  logger = console,
} = {}) {
  if (!aiClient || !aiClient.models || typeof aiClient.models.generateContent !== "function") {
    return null;
  }

  const bodyForPrompt = (articleText && articleText.length >= 80
    ? articleText
    : `${title}\n${stripHtmlToPlainText(contentSnippet || "", 2000)}`
  ).slice(0, ARTICLE_TEXT_MAX_CHARS);

  const prompt = `You are a strict data extractor for a US women's college flag football recruiting directory.
Read the article below and return ONLY a single valid JSON object (no markdown fences, no commentary).

Rules:
- Set "isRelevantCollegeFlag" to true ONLY if this article is about a US college or university women's flag football program (new program launch, varsity addition, conference/division update, or head coach hire).
- Set "isRelevantCollegeFlag" to false for high school girls flag football, NFL/pro football, men's flag football, youth/rec leagues, or general opinion pieces without a specific US college women's flag football program.
- Extract ONLY facts explicitly stated in the article. Use "" for any field not explicitly verified in the text. Never guess emails or phone numbers.
- For "website", return ONLY an official university/athletics URL mentioned in the article (NEVER return the news article URL itself, Google News links, or NCSA/FieldLevel/SportsRecruits).
- Keep "summary" to 1-2 crisp, factual sentences describing the hire or new program.

Return this exact JSON shape:
{
  "isRelevantCollegeFlag": true,
  "schoolName": "",
  "state": "",
  "division": "",
  "conference": "",
  "headCoach": "",
  "email": "",
  "phone": "",
  "website": "",
  "questionnaireUrl": "",
  "status": "",
  "summary": ""
}

Allowed "division" values: "NCAA DI", "NCAA DII", "NCAA DIII", "NAIA", "NJCAA", "3C2A", "USCAA", "Club", or "".
Allowed "status" values: "Active", "Announced", "Launching 2026-27", "Launching 2027-28", "Club", or "".
Allowed "state" values: 2-letter US state abbreviation (e.g., "NJ", "FL") or "".

RSS Discovery Type: ${feedType}
Headline: ${title}
Article Text:
${bodyForPrompt}`;

  try {
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Gemini extraction timed out")), 20000)
    );
    const response = await Promise.race([
      aiClient.models.generateContent({
        model,
        contents: prompt,
      }),
      timeoutPromise,
    ]);

    const rawText = String(response?.text || "").replace(/```json|```/gi, "").trim();
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const parsed = JSON.parse(jsonMatch[0]);
    if (!parsed || typeof parsed !== "object") return null;

    const isRelevantCollegeFlag = parsed.isRelevantCollegeFlag === true;
    return {
      isRelevantCollegeFlag,
      schoolName: isPlaceholderValue(parsed.schoolName)
        ? ""
        : String(parsed.schoolName).trim().slice(0, 150),
      state: normalizeStateCode(parsed.state),
      division: normalizeDivision(parsed.division),
      conference: isPlaceholderValue(parsed.conference)
        ? ""
        : String(parsed.conference).trim().slice(0, 120),
      headCoach: cleanFieldValue("headCoach", parsed.headCoach).slice(0, 120),
      email: sanitizeEmail(parsed.email),
      phone: isPlaceholderValue(parsed.phone)
        ? ""
        : String(parsed.phone).trim().slice(0, 40),
      website: sanitizeOfficialWebsiteUrl(parsed.website, sourceUrl),
      questionnaireUrl: sanitizeOfficialWebsiteUrl(parsed.questionnaireUrl, sourceUrl),
      status: normalizeStatus(parsed.status),
      summary: isPlaceholderValue(parsed.summary)
        ? ""
        : String(parsed.summary).replace(/\s+/g, " ").trim().slice(0, 400),
    };
  } catch (err) {
    if (logger && typeof logger.warn === "function") {
      logger.warn("College scanner Gemini extraction skipped:", err?.message || err);
    }
    return null;
  }
}

/**
 * Compute structured diff for tracked fields (headCoach, email, division, status).
 * Existing live college docs store head coach as `coach` (or `headCoach`).
 * Returns { currentValues, proposedValues, changedFields }.
 */
function computeCollegeDiff(existingCollege, proposedInput = {}) {
  const existing = existingCollege || null;
  const currentValues = {
    headCoach: existing ? cleanFieldValue("headCoach", existing.headCoach || existing.coach || "") : "",
    email: existing ? cleanFieldValue("email", existing.email || "") : "",
    division: existing ? cleanFieldValue("division", existing.division || "") : "",
    status: existing ? cleanFieldValue("status", existing.status || "Active") : "",
  };

  const proposedValues = { ...currentValues };
  const changedFields = [];

  for (const field of TRACKED_COLLEGE_FIELDS) {
    const rawProposed =
      field === "headCoach"
        ? (proposedInput.headCoach !== undefined ? proposedInput.headCoach : proposedInput.coach)
        : proposedInput[field];
    const cleanProposed = cleanFieldValue(field, rawProposed);
    if (!cleanProposed) continue;

    const currentComparable = currentValues[field].toLowerCase();
    const proposedComparable = cleanProposed.toLowerCase();
    if (currentComparable !== proposedComparable) {
      proposedValues[field] = cleanProposed;
      changedFields.push(field);
    }
  }

  return { currentValues, proposedValues, changedFields };
}

/**
 * Match an extracted schoolName or RSS headline against existing live college records.
 */
function findMatchingCollege(headlineOrName = "", existingColleges = [], extractedSchoolName = "") {
  const collegesWithName = [...existingColleges].filter(
    (c) => typeof c?.name === "string" && c.name.trim().length >= 4
  );

  // 1. Prefer exact normalizedSchoolKey match on Gemini-extracted schoolName
  const extractedKey = normalizeSchoolKey(extractedSchoolName);
  if (extractedKey) {
    for (const college of collegesWithName) {
      if (normalizeSchoolKey(college.name) === extractedKey) {
        return college;
      }
    }
  }

  // 2. Fallback to longest-name substring match on extracted schoolName + headline
  const combinedLower = `${extractedSchoolName || ""} ${headlineOrName || ""}`.toLowerCase().trim();
  if (!combinedLower) return null;

  const sorted = collegesWithName
    .filter((c) => c.name.trim().length >= 5)
    .sort((a, b) => b.name.length - a.name.length);

  for (const college of sorted) {
    const nameLower = college.name.trim().toLowerCase();
    if (combinedLower.includes(nameLower)) {
      return college;
    }
  }
  return null;
}

/**
 * Extract best-effort school name, headCoach, division, and status from an RSS headline
 * (used as fallback when Gemini extraction is unavailable).
 */
function extractProposedFieldsFromHeadline(headline = "", feedType = "NEW_PROGRAM") {
  const cleanTitle = String(headline || "").replace(/\s+[-|]\s+[^-|]+$/, "").trim();
  const division = normalizeDivision(cleanTitle);

  let headCoach = "";
  const coachPatterns = [
    /\b(?:[Nn]ames|[Hh]ires|[Tt]abs|[Aa]nnounces)\s+([A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+){1,2})\s+(?:as\s+|the\s+)?(?:inaugural\s+|first\s+|new\s+)?(?:[Ww]omen['’]?s\s+)?(?:[Ff]lag\s+[Ff]ootball\s+)?(?:[Hh]ead\s+)?[Cc]oach\b/,
    /\b([A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+){1,2})\s+(?:named|hired|tabbed)\s+(?:as\s+|the\s+)?(?:inaugural\s+|first\s+|new\s+)?(?:[Ww]omen['’]?s\s+)?(?:[Ff]lag\s+[Ff]ootball\s+)?(?:[Hh]ead\s+)?[Cc]oach\b/,
  ];
  for (const rx of coachPatterns) {
    const m = cleanTitle.match(rx);
    if (m && m[1]) {
      headCoach = m[1].trim();
      break;
    }
  }

  let guessedSchoolName = "";
  const schoolMatch = cleanTitle.match(
    /\b([A-Z][A-Za-z.&'-]+(?:\s+[A-Z][A-Za-z.&'-]+){0,4}\s+(?:University|College|Institute|State))\b/
  );
  if (schoolMatch && schoolMatch[1]) {
    guessedSchoolName = schoolMatch[1].trim();
  }

  const status =
    feedType === "NEW_PROGRAM" && /\b(adds|launches|announces|new program|inaugural|2027|2028)\b/i.test(cleanTitle)
      ? "Announced"
      : "Active";

  return {
    schoolName: guessedSchoolName || cleanTitle.slice(0, 120),
    state: "",
    division,
    conference: "",
    headCoach,
    email: "",
    phone: "",
    website: "",
    questionnaireUrl: "",
    status,
    summary: "",
  };
}

/**
 * Run the shared college scanner:
 * - Reads live colleges & existing collegeScanQueue (all statuses) for dedup
 * - Fetches configured RSS radar feeds
 * - For each new, non-duplicate, non-aggregator item:
 *     1. Fetches plain article text (falling back to title + contentSnippet)
 *     2. Extracts structured fields with Gemini (when aiClient is configured)
 *     3. Skips non-college noise when isRelevantCollegeFlag === false
 *     4. Diffs against live colleges and stages into collegeScanQueue as status: 'pending'
 * - Never writes directly to colleges; never lets a news article URL populate website
 * - Updates scannerMeta/colleges with { lastRunAt, lastRunStatus, newStagedCount, lastRunBy }
 */
async function runCollegeScan({
  db,
  appId = DEFAULT_APP_ID,
  parser,
  aiClient = null,
  articleFetcher = fetchArticlePlainText,
  feeds = DEFAULT_COLLEGE_RSS_FEEDS,
  now = Date.now(),
  lastRunBy = "scheduled",
  logger = console,
} = {}) {
  const cleanLastRunBy =
    typeof lastRunBy === "string" && lastRunBy.trim()
      ? lastRunBy.trim().slice(0, 128)
      : "scheduled";
  if (!db) throw new Error("Firestore db instance is required for runCollegeScan.");
  if (!parser || typeof parser.parseURL !== "function") {
    throw new Error("RSS parser with parseURL() is required for runCollegeScan.");
  }

  const baseDataRef = db
    .collection("artifacts")
    .doc(appId)
    .collection("public")
    .doc("data");
  const collegesCol = baseDataRef.collection("colleges");
  const queueCol = baseDataRef.collection("collegeScanQueue");
  const sanctioningQueueCol = baseDataRef.collection("sanctioningScanQueue");
  const metaRef = baseDataRef.collection("scannerMeta").doc("colleges");

  let scannedCount = 0;
  let newStagedCount = 0;
  let newSanctioningStagedCount = 0;
  let skippedDuplicates = 0;
  let skippedIrrelevant = 0;
  let feedsSucceeded = 0;
  const feedErrors = [];
  let fatalError = null;

  try {
    const [collegesSnap, queueSnap, sanctioningQueueSnap] = await Promise.all([
      collegesCol.get(),
      queueCol.get(),
      sanctioningQueueCol.get(),
    ]);

    const existingColleges = [];
    collegesSnap.forEach((docSnap) => {
      existingColleges.push({ id: docSnap.id, ...(docSnap.data() || {}) });
    });

    // Deduplicate against ALL collegeScanQueue statuses (pending, merged, rejected)
    const existingQueueUrls = new Set();
    const existingQueueTitles = new Set();
    queueSnap.forEach((docSnap) => {
      const d = docSnap.data() || {};
      const normUrl = normalizeSourceUrl(d.normalizedSourceUrl || d.sourceUrl || "");
      if (normUrl) existingQueueUrls.add(normUrl);
      if (typeof d.sourceTitle === "string" && d.sourceTitle.trim()) {
        existingQueueTitles.add(d.sourceTitle.trim().toLowerCase());
      }
    });

    const existingSanctioningUrls = new Set();
    if (sanctioningQueueSnap && typeof sanctioningQueueSnap.forEach === "function") {
      sanctioningQueueSnap.forEach((docSnap) => {
        const d = docSnap.data() || {};
        const normUrl = normalizeSourceUrl(d.normalizedSourceUrl || d.sourceUrl || "");
        if (normUrl) existingSanctioningUrls.add(normUrl);
      });
    }

    for (const feedConfig of feeds) {
      try {
        const feed = await parser.parseURL(feedConfig.url);
        feedsSucceeded++;
        const items = Array.isArray(feed?.items) ? feed.items.slice(0, COLLEGE_MAX_ITEMS_PER_FEED) : [];

        for (const item of items) {
          scannedCount++;
          const cleanTitle = String(item?.title || "").replace(/\s+/g, " ").trim();
          if (!cleanTitle) continue;

          // State Sanctioning human-in-the-loop staging (never writes directly to state_sanctioning)
          if (feedConfig.type === "STATE_SANCTIONING") {
            const safeSanctionUrl = sanitizeExternalHttpUrl(item?.link || "");
            const normSanctionUrl = normalizeSourceUrl(safeSanctionUrl);
            if (!safeSanctionUrl || !normSanctionUrl || isAggregatorUrl(safeSanctionUrl)) continue;
            if (existingSanctioningUrls.has(normSanctionUrl)) {
              skippedDuplicates++;
              continue;
            }
            const snippet = String(item?.contentSnippet || item?.content || "").trim();
            const proposal = extractSanctioningProposalFromHeadline(cleanTitle, snippet);
            if (!proposal) {
              skippedIrrelevant++;
              continue;
            }
            await sanctioningQueueCol.add({
              stateSlug: proposal.stateSlug,
              stateCode: proposal.stateCode,
              stateName: proposal.stateName,
              proposedStatus: proposal.proposedStatus,
              proposedSanctionedYear: proposal.proposedSanctionedYear,
              sourceUrl: safeSanctionUrl,
              normalizedSourceUrl: normSanctionUrl,
              sourceTitle: cleanTitle.slice(0, 300),
              summary: snippet.slice(0, 400),
              status: "pending",
              createdAt: now,
              updatedAt: now,
            });
            existingSanctioningUrls.add(normSanctionUrl);
            newSanctioningStagedCount++;
            continue;
          }

          // Fast pre-filter for clearly high school-only stories
          if (
            /\bhigh school\b|\bhs\b|\bvarsity girls\b/i.test(cleanTitle) &&
            !/\bcollege\b|\buniversity\b|\bncaa\b|\bnaia\b|\bnjcaa\b|\b3c2a\b/i.test(cleanTitle)
          ) {
            skippedIrrelevant++;
            continue;
          }

          const safeSourceUrl = sanitizeExternalHttpUrl(item?.link || "");
          const normSourceUrl = normalizeSourceUrl(safeSourceUrl);
          if (!safeSourceUrl || !normSourceUrl) continue;

          // Aggregator blocklist check
          if (isAggregatorUrl(safeSourceUrl)) {
            continue;
          }

          const titleKey = cleanTitle.toLowerCase();
          if (existingQueueUrls.has(normSourceUrl) || existingQueueTitles.has(titleKey)) {
            skippedDuplicates++;
            continue;
          }

          // Fetch article body text (with graceful fallback to title + contentSnippet)
          const contentSnippet = String(item?.contentSnippet || item?.content || "").trim();
          let articleText = "";
          if (aiClient && typeof articleFetcher === "function") {
            try {
              articleText = (await articleFetcher(safeSourceUrl)) || "";
            } catch {
              articleText = "";
            }
          }

          // Extract structured college fields with Gemini (when aiClient is available)
          const geminiExtracted = aiClient
            ? await extractCollegeFieldsWithGemini({
                aiClient,
                title: cleanTitle,
                contentSnippet,
                articleText,
                sourceUrl: safeSourceUrl,
                feedType: feedConfig.type,
                logger,
              })
            : null;

          // Skip non-college noise explicitly rejected by Gemini
          if (geminiExtracted && geminiExtracted.isRelevantCollegeFlag === false) {
            skippedIrrelevant++;
            continue;
          }

          const headlineFallback = extractProposedFieldsFromHeadline(cleanTitle, feedConfig.type);
          const extracted = geminiExtracted
            ? {
                schoolName: geminiExtracted.schoolName || headlineFallback.schoolName,
                state: geminiExtracted.state || "",
                division: geminiExtracted.division || headlineFallback.division,
                conference: geminiExtracted.conference || "",
                headCoach: geminiExtracted.headCoach || headlineFallback.headCoach,
                email: geminiExtracted.email || "",
                phone: geminiExtracted.phone || "",
                website: sanitizeOfficialWebsiteUrl(geminiExtracted.website, safeSourceUrl),
                questionnaireUrl: sanitizeOfficialWebsiteUrl(geminiExtracted.questionnaireUrl, safeSourceUrl),
                status: geminiExtracted.status || headlineFallback.status,
                summary: geminiExtracted.summary || "",
              }
            : headlineFallback;

          const matchedCollege = findMatchingCollege(
            cleanTitle,
            existingColleges,
            extracted.schoolName
          );
          const diff = computeCollegeDiff(matchedCollege, extracted);

          // Skip no-op updates for already-known colleges when nothing actually changed
          if (matchedCollege && diff.changedFields.length === 0) {
            skippedDuplicates++;
            continue;
          }

          const changeType = matchedCollege ? "field_update" : "new_school";
          const hasStructuredFields = Boolean(
            extracted.schoolName && (extracted.headCoach || extracted.division || extracted.email || extracted.state)
          );
          const validationStatus =
            (matchedCollege && diff.changedFields.length > 0 && (extracted.headCoach || geminiExtracted)) ||
            (geminiExtracted && hasStructuredFields)
              ? "passed"
              : "needs_review";

          const queueDoc = {
            collegeId: matchedCollege ? matchedCollege.id : null,
            schoolName: matchedCollege ? matchedCollege.name : extracted.schoolName,
            state: extracted.state || matchedCollege?.state || "",
            conference: extracted.conference || matchedCollege?.conference || "",
            phone: extracted.phone || "",
            website: extracted.website || "",
            questionnaireUrl: extracted.questionnaireUrl || "",
            summary: extracted.summary || "",
            changeType,
            discoveryType: feedConfig.type,
            currentValues: diff.currentValues,
            proposedValues: diff.proposedValues,
            changedFields: diff.changedFields,
            sourceUrl: safeSourceUrl,
            normalizedSourceUrl: normSourceUrl,
            sourceTitle: cleanTitle,
            validationStatus,
            status: "pending",
            createdAt: now,
            updatedAt: now,
          };

          await queueCol.add(queueDoc);
          existingQueueUrls.add(normSourceUrl);
          existingQueueTitles.add(titleKey);
          newStagedCount++;
        }
      } catch (err) {
        const label = feedConfig.name || feedConfig.type || feedConfig.url;
        const msg = `${label}: ${err?.message || "RSS fetch failed"}`;
        feedErrors.push(msg);
        if (logger && typeof logger.warn === "function") {
          logger.warn("College scanner RSS error:", msg);
        }
      }
    }
  } catch (err) {
    fatalError = err?.message || "Unexpected college scanner error";
    if (logger && typeof logger.error === "function") {
      logger.error("College scanner fatal error:", err);
    }
    throw err;
  } finally {
    const lastRunStatus = fatalError
      ? "error"
      : feedsSucceeded === 0 && feedErrors.length > 0
        ? "error"
        : feedErrors.length > 0
          ? "partial"
          : "success";

    const lastRunError = fatalError
      ? fatalError
      : lastRunStatus === "error" && feedErrors.length > 0
        ? feedErrors.join(" | ")
        : "";

    const metaPayload = {
      lastRunAt: now,
      lastRunStatus,
      lastRunError,
      lastRunBy: cleanLastRunBy,
      newStagedCount,
      scannedCount,
      skippedDuplicates,
      skippedIrrelevant,
      warnings: feedErrors.slice(0, 5),
      updatedAt: now,
    };

    try {
      await metaRef.set(metaPayload, { merge: true });
    } catch (metaErr) {
      if (logger && typeof logger.error === "function") {
        logger.error("Failed to write scannerMeta/colleges:", metaErr);
      }
    }
  }

  const lastRunStatus =
    feedsSucceeded === 0 && feedErrors.length > 0
      ? "error"
      : feedErrors.length > 0
        ? "partial"
        : "success";
  const lastRunError =
    lastRunStatus === "error" && feedErrors.length > 0 ? feedErrors.join(" | ") : "";

  return {
    success: lastRunStatus !== "error",
    newStagedCount,
    newSanctioningStagedCount,
    skippedDuplicates,
    skippedIrrelevant,
    scannedCount,
    lastRunAt: now,
    lastRunStatus,
    lastRunError,
    lastRunBy: cleanLastRunBy,
    warnings: feedErrors.slice(0, 5),
  };
}

module.exports = {
  DEFAULT_APP_ID,
  DEFAULT_GEMINI_MODEL,
  AGGREGATOR_BLOCKLIST_DOMAINS,
  CANONICAL_DIVISIONS,
  VALID_COLLEGE_STATUSES,
  TRACKED_COLLEGE_FIELDS,
  DEFAULT_COLLEGE_RSS_FEEDS,
  isAggregatorUrl,
  normalizeSchoolKey,
  normalizeDivision,
  normalizeStateCode,
  normalizeStatus,
  sanitizeEmail,
  sanitizeOfficialWebsiteUrl,
  stripHtmlToPlainText,
  fetchArticlePlainText,
  extractCollegeFieldsWithGemini,
  computeCollegeDiff,
  findMatchingCollege,
  extractProposedFieldsFromHeadline,
  extractSanctioningProposalFromHeadline,
  runCollegeScan,
};
