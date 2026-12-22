// src/utils/eventsHub.js
// Pure helpers for the unified /events Hub (Camps, Combines & Showcases, and Tournaments),
// 3-Tier EventCard visual resolution, filtering, and link health checks.

import { safeHttpUrl } from './safeUrl.js';

export const EVENT_CATEGORY_PILLS = [
  { slug: 'all', label: 'All' },
  { slug: 'college_id_camp', label: 'College ID Camps' },
  { slug: 'combine_showcase', label: 'Combines & Showcases' },
  { slug: 'tournament', label: 'Tournaments' },
];

export const CATEGORY_META = {
  college_id_camp: {
    slug: 'college_id_camp',
    label: 'College ID Camp',
    pillClasses: 'bg-sky-50 text-[#007A99] border-sky-200',
    tier3Gradient: 'linear-gradient(135deg, #0A192F 0%, #132F4C 60%, #0C2540 100%)',
    tier3Accent: '#00E5FF',
    tier3Badge: 'College ID Camp',
  },
  combine_showcase: {
    slug: 'combine_showcase',
    label: 'Combine & Showcase',
    pillClasses: 'bg-slate-100 text-[#0A192F] border-slate-300',
    tier3Gradient: 'linear-gradient(135deg, #06101F 0%, #0A192F 55%, #103252 100%)',
    tier3Accent: '#00E5FF',
    tier3Badge: 'Combine & Showcase',
  },
  tournament: {
    slug: 'tournament',
    label: 'Tournament',
    pillClasses: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    tier3Gradient: 'linear-gradient(135deg, #0A192F 0%, #0F2942 58%, #0E3A4A 100%)',
    tier3Accent: '#38BDF8',
    tier3Badge: 'Tournament',
  },
};

export const EVENT_REGIONS = {
  Northeast: ['NJ', 'NY', 'PA', 'CT', 'MA', 'DE', 'MD', 'RI', 'VT', 'NH', 'ME', 'DC'],
  Southeast: ['FL', 'GA', 'NC', 'SC', 'VA', 'WV', 'AL', 'MS', 'TN', 'KY', 'LA'],
  Midwest: ['OH', 'MI', 'IN', 'IL', 'WI', 'MN', 'IA', 'MO', 'KS', 'NE', 'ND', 'SD'],
  Southwest: ['TX', 'OK', 'AR', 'AZ', 'NM'],
  West: ['CA', 'NV', 'OR', 'WA', 'UT', 'CO', 'ID', 'MT', 'WY', 'AK', 'HI'],
};

export const DATE_RANGE_OPTIONS = [
  { value: 'all', label: 'All Upcoming Dates' },
  { value: '30d', label: 'Next 30 Days' },
  { value: '90d', label: 'Next 90 Days' },
  { value: '6m', label: 'Next 6 Months' },
];

export const FORMAT_FILTER_OPTIONS = [
  { value: 'All', label: 'All Formats' },
  { value: '5v5', label: '5v5' },
  { value: '7v7', label: '7v7' },
];

export const EVENT_DIVISION_OPTIONS = [
  'DNA Clinic',
  'NCAA DI',
  'NCAA DII',
  'NCAA DIII',
  'NAIA',
  'NJCAA',
  'Open / Club',
  'Showcase',
];

export const EVENT_STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'needs_review', label: 'Needs Review (Link Updating)' },
  { value: 'archived', label: 'Archived (Hidden)' },
];

const COLLEGIATE_PALETTE = [
  '#0A192F',
  '#132F4C',
  '#1E3A5F',
  '#0F3D5E',
  '#1B365D',
  '#23395B',
  '#16324F',
  '#0B2545',
];

export function getRegionForState(stateCode) {
  if (!stateCode) return 'Other';
  const clean = String(stateCode).trim().toUpperCase();
  for (const [region, states] of Object.entries(EVENT_REGIONS)) {
    if (states.includes(clean)) return region;
  }
  return 'Other';
}

export function inferCategorySlug(event = {}) {
  const rawSlug = String(event.categorySlug || event.category || '')
    .trim()
    .toLowerCase();

  if (rawSlug === 'college_id_camp' || rawSlug === 'college_camp' || rawSlug === 'camp') {
    return 'college_id_camp';
  }
  if (
    rawSlug === 'combine_showcase' ||
    rawSlug === 'combine' ||
    rawSlug === 'showcase' ||
    rawSlug === 'dna_clinic'
  ) {
    return 'combine_showcase';
  }
  if (rawSlug === 'tournament' || rawSlug === 'tournaments') {
    return 'tournament';
  }

  const hay = `${event.title || ''} ${event.division || ''} ${event.type || ''}`.toLowerCase();
  if (/\b(tournament|classic|championship|cup|invitational|bowl|jamboree)\b/.test(hay)) {
    return 'tournament';
  }
  if (
    event.isDnaFeatured ||
    event.isRushLineVerified ||
    /\b(dna clinic|combine|showcase|verification clinic|rushline)\b/.test(hay)
  ) {
    return 'combine_showcase';
  }
  return 'college_id_camp';
}

export function normalizeEventFormat(event = {}) {
  const raw = String(event.format || '').trim().toLowerCase();
  if (raw.includes('5v5') && raw.includes('7v7')) return '5v5 / 7v7';
  if (raw.includes('5v5') || raw === '5') return '5v5';
  if (raw.includes('7v7') || raw === '7') return '7v7';

  const hay = `${event.title || ''} ${event.description || ''}`.toLowerCase();
  if (/\b5\s*v\s*5\b/.test(hay)) return '5v5';
  if (/\b7\s*v\s*7\b/.test(hay)) return '7v7';
  return '7v7';
}

export function isEventRushLineVerified(event = {}) {
  return Boolean(event.isRushLineVerified === true || event.isDnaFeatured === true);
}

const OFFICIAL_RUSHLINE_PATTERN = /(dna\s*flag|dna\s*athletics|rushline)/i;

/**
 * Returns true for official DNA Flag / DNA Athletics / RushLine hosted events:
 * explicit `isDnaEvent` / `isRushlineHosted` flags OR case-insensitive match on
 * `organizer`, `host`, `source`, or `title`.
 */
export function isOfficialRushlineEvent(event = {}) {
  if (!event || typeof event !== 'object') return false;
  if (event.isDnaEvent === true || event.isRushlineHosted === true) return true;
  const fields = [event.organizer, event.host, event.source, event.title];
  return fields.some(
    (val) => typeof val === 'string' && OFFICIAL_RUSHLINE_PATTERN.test(val)
  );
}

/**
 * Default sort comparator for upcoming events:
 * pins official DNA/RushLine events first, then RushLine Verified events, then soonest date.
 */
export function compareEventsOfficialFirst(a = {}, b = {}) {
  const aOfficial = isOfficialRushlineEvent(a);
  const bOfficial = isOfficialRushlineEvent(b);
  if (aOfficial !== bOfficial) {
    return aOfficial ? -1 : 1;
  }
  const aVerified = isEventRushLineVerified(a);
  const bVerified = isEventRushLineVerified(b);
  if (aVerified !== bVerified) {
    return aVerified ? -1 : 1;
  }
  return String(a.date || '').localeCompare(String(b.date || ''));
}

/**
 * Returns true for DNA Clinic / DNA Flag-owned events (featured/verified clinics,
 * admin-created events, or events hosted/titled by DNA Flag / DNA Athletics / RushLine).
 */
export function isDnaOwnedEvent(event = {}) {
  if (!event || typeof event !== 'object') return false;
  if (event.isDnaFeatured === true || event.isRushLineVerified === true) return true;
  if (String(event.source || '').trim().toLowerCase() === 'admin_manual') return true;
  const hay = `${event.title || ''} ${event.host || ''} ${event.division || ''} ${
    event.category || ''
  }`.toLowerCase();
  return /\b(dna clinic|dna flag|dna athletics|rushline)\b/.test(hay);
}

/**
 * Converts a Firestore event record into pre-populated form values for Admin editing.
 */
export function eventToFormValues(event = {}) {
  const statusRaw = String(event.status || '').trim().toLowerCase();
  const status =
    statusRaw === 'needs_review' || statusRaw === 'archived' ? statusRaw : 'active';
  const bannerUrl = String(event.bannerUrl || event.uploadedBannerUrl || '').trim();
  const logoUrl = String(event.logoUrl || event.uploadedLogoUrl || '').trim();
  const ogImageUrl = String(event.ogImageUrl || '').trim();

  return {
    title: String(event.title || '').trim(),
    categorySlug: inferCategorySlug(event),
    host: String(event.host || '').trim(),
    collegeId: String(event.collegeId || '').trim(),
    date: String(event.date || '').trim(),
    endDate: String(event.endDate || '').trim(),
    city: String(event.city || '').trim(),
    state: String(event.state || '').trim().toUpperCase().slice(0, 2),
    format: normalizeEventFormat(event),
    division: String(event.division || 'DNA Clinic').trim() || 'DNA Clinic',
    grades: String(event.grades || 'Grades 3-12').trim(),
    cost: String(event.cost || '').trim(),
    registrationUrl: String(event.registrationUrl || '').trim(),
    status,
    isVerified: isEventRushLineVerified(event),
    bannerUrl,
    logoUrl,
    ogImageUrl,
    mediaKind: logoUrl && !bannerUrl ? 'logo' : 'banner',
    contactEmail: '',
  };
}

/**
 * Builds the sanitized Firestore update payload for an existing event document.
 * Explicitly clears emptied optional fields so `updateDoc` updates the doc in-place cleanly.
 */
export function buildAdminEventUpdatePayload(
  form = {},
  { uploadedMediaUrl = '', mediaKind = 'banner' } = {}
) {
  const rawRegUrl = String(form.registrationUrl || '').trim();
  const safeRegUrl = rawRegUrl ? safeHttpUrl(rawRegUrl) : '';
  if (rawRegUrl && !safeRegUrl) {
    return { error: 'Please enter a valid https:// Registration URL.' };
  }

  const rawBanner = String(form.bannerUrl || '').trim();
  const rawLogo = String(form.logoUrl || '').trim();
  const rawOg = String(form.ogImageUrl || '').trim();

  const safeBanner = rawBanner ? safeHttpUrl(rawBanner) : '';
  const safeLogo = rawLogo ? safeHttpUrl(rawLogo) : '';
  const safeOg = rawOg ? safeHttpUrl(rawOg) : '';

  if (rawBanner && !safeBanner) {
    return { error: 'Please enter a valid https:// Banner Image URL.' };
  }
  if (rawLogo && !safeLogo) {
    return { error: 'Please enter a valid https:// Logo Image URL.' };
  }
  if (rawOg && !safeOg) {
    return { error: 'Please enter a valid https:// OG Preview Image URL.' };
  }

  const finalBannerUrl =
    uploadedMediaUrl && mediaKind === 'banner' ? uploadedMediaUrl : safeBanner;
  const finalLogoUrl =
    uploadedMediaUrl && mediaKind === 'logo' ? uploadedMediaUrl : safeLogo;

  const statusRaw = String(form.status || 'active').trim().toLowerCase();
  const normalizedStatus =
    statusRaw === 'needs_review' || statusRaw === 'archived' ? statusRaw : 'active';
  const verified = Boolean(form.isVerified);

  return {
    payload: {
      title: String(form.title || '').trim().slice(0, 200),
      categorySlug: inferCategorySlug({ categorySlug: form.categorySlug }),
      host: (String(form.host || '').trim() || 'DNA Flag Football').slice(0, 200),
      collegeId: String(form.collegeId || '').trim().slice(0, 128),
      date: String(form.date || '').trim().slice(0, 30),
      endDate: String(form.endDate || '').trim().slice(0, 30),
      city: String(form.city || '').trim().slice(0, 100),
      state: String(form.state || '').trim().toUpperCase().slice(0, 2),
      format: normalizeEventFormat({ format: form.format }),
      division: (String(form.division || '').trim() || 'DNA Clinic').slice(0, 50),
      grades: (String(form.grades || '').trim() || 'Grades 3-12').slice(0, 100),
      cost: (String(form.cost || '').trim() || 'See Link').slice(0, 100),
      registrationUrl: (safeRegUrl || '').slice(0, 500),
      status: normalizedStatus,
      isDnaFeatured: verified,
      isRushLineVerified: verified,
      bannerUrl: (finalBannerUrl || '').slice(0, 1000),
      logoUrl: (finalLogoUrl || '').slice(0, 1000),
      ogImageUrl: (safeOg || '').slice(0, 1000),
      updatedAt: Date.now(),
    },
  };
}

export function isEventRegistrationHealthy(event = {}) {
  if (!event || typeof event !== 'object') return false;
  if (String(event.status || '').toLowerCase() === 'needs_review') return false;
  return Boolean(safeHttpUrl(event.registrationUrl));
}

export function parseEventDateParts(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') {
    return { monthShort: 'TBA', day: '--', year: '', full: 'Date TBA' };
  }
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    return { monthShort: 'TBA', day: '--', year: '', full: dateStr };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(year, month - 1, day);
  if (Number.isNaN(dt.getTime())) {
    return { monthShort: 'TBA', day: '--', year: '', full: dateStr };
  }
  return {
    monthShort: dt.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
    day: String(day),
    year: String(year),
    full: dt.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
  };
}

export function getSchoolPrimaryColor(college = {}, fallbackColor = '') {
  const candidate = college?.primaryColor || college?.color || fallbackColor || '';
  if (typeof candidate === 'string' && /^#[0-9a-fA-F]{6}$/.test(candidate.trim())) {
    return candidate.trim();
  }
  const seed = String(college?.name || college?.id || 'rushline');
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return COLLEGIATE_PALETTE[hash % COLLEGIATE_PALETTE.length];
}

/**
 * Matches a college from the national school directory by explicit collegeId (or exact normalized host name).
 */
export function resolveMatchedCollege(event = {}, colleges = []) {
  if (!event || !Array.isArray(colleges) || colleges.length === 0) return null;

  if (typeof event.collegeId === 'string' && event.collegeId.trim()) {
    const targetId = event.collegeId.trim();
    const byId = colleges.find((c) => String(c.id) === targetId);
    if (byId) return byId;
  }

  const hostLower = String(event.host || '').trim().toLowerCase();
  if (hostLower.length >= 4) {
    const byExactName = colleges.find(
      (c) => String(c.name || '').trim().toLowerCase() === hostLower
    );
    if (byExactName) return byExactName;
  }

  return null;
}

/**
 * Resolves the 3-Tier visual hierarchy for EventCard:
 * - tier1: Matched college (logo + primary color) OR director-uploaded 16:9 banner / logo
 * - tier2: Validated ogImageUrl
 * - tier3: Programmatic midnight-navy / electric-cyan CSS header color-coded by categorySlug
 */
export function resolveEventVisualTier(event = {}, colleges = []) {
  const categorySlug = inferCategorySlug(event);
  const categoryMeta = CATEGORY_META[categorySlug] || CATEGORY_META.college_id_camp;

  const bannerUrl = safeHttpUrl(event.bannerUrl || event.uploadedBannerUrl || '');
  const logoUrl = safeHttpUrl(event.logoUrl || event.uploadedLogoUrl || '');
  const matchedCollege = resolveMatchedCollege(event, colleges);

  if (bannerUrl) {
    return {
      tier: 'tier1',
      mode: 'uploaded_banner',
      bannerUrl,
      logoUrl,
      matchedCollege,
      primaryColor: getSchoolPrimaryColor(matchedCollege, event.primaryColor),
      categorySlug,
      categoryMeta,
    };
  }

  if (matchedCollege || logoUrl) {
    return {
      tier: 'tier1',
      mode: matchedCollege ? 'college_brand' : 'uploaded_logo',
      bannerUrl: null,
      logoUrl,
      matchedCollege,
      primaryColor: getSchoolPrimaryColor(matchedCollege, event.primaryColor),
      categorySlug,
      categoryMeta,
    };
  }

  const ogImageUrl = safeHttpUrl(event.ogImageUrl || '');
  if (ogImageUrl) {
    return {
      tier: 'tier2',
      mode: 'og_image',
      ogImageUrl,
      bannerUrl: null,
      logoUrl: null,
      matchedCollege: null,
      primaryColor: '#0A192F',
      categorySlug,
      categoryMeta,
    };
  }

  return {
    tier: 'tier3',
    mode: 'programmatic',
    bannerUrl: null,
    logoUrl: null,
    ogImageUrl: null,
    matchedCollege: null,
    primaryColor: '#0A192F',
    categorySlug,
    categoryMeta,
  };
}

export function matchesDateRange(dateStr, dateRange, todayStr) {
  if (!dateRange || dateRange === 'all' || !dateStr) return true;
  const start = new Date(`${todayStr}T00:00:00Z`);
  const target = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(target.getTime())) return true;

  const diffDays = (target.getTime() - start.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDays < 0) return false;
  if (dateRange === '30d') return diffDays <= 30;
  if (dateRange === '90d') return diffDays <= 90;
  if (dateRange === '6m') return diffDays <= 183;
  return true;
}

export function normalizeEventRecord(raw = {}) {
  const categorySlug = inferCategorySlug(raw);
  const format = normalizeEventFormat(raw);
  return {
    ...raw,
    categorySlug,
    format,
    state: String(raw.state || '').trim().toUpperCase().slice(0, 2),
    isRushLineVerified: isEventRushLineVerified(raw),
  };
}
