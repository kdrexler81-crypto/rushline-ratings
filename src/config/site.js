// src/config/site.js
// Centralized canonical URL and RushLine Ratings brand configuration.

const DEFAULT_SITE_URL = 'https://www.rushlineratings.com';

export const SITE_URL = (import.meta.env?.VITE_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');
export const SITE_DISPLAY_DOMAIN = SITE_URL.replace(/^https?:\/\//, '');

export const BRAND_NAME = 'RushLine Ratings';
export const BRAND_ATTRIBUTION = 'Powered by DNA Athletics';
export const SCORE_LABEL = 'RushLine Score';
export const SUPPORT_EMAIL = 'support@rushlineratings.com';
export const SOCIAL_HANDLE = '@rushline_ratings';

export function getCanonicalUrl(pathname = '/') {
  const cleanPath = String(pathname || '/').startsWith('/') ? String(pathname || '/') : `/${pathname}`;
  return cleanPath === '/' ? `${SITE_URL}/` : `${SITE_URL}${cleanPath}`;
}

export function getPlayerProfileUrl(playerId) {
  if (!playerId) return SITE_URL;
  return `${SITE_URL}/player/${encodeURIComponent(String(playerId).trim())}`;
}

export function getCloudFunctionUrl(functionName) {
  if (import.meta.env?.VITE_USE_EMULATOR === 'true') {
    return `http://127.0.0.1:5001/demo-dna-test/us-central1/${functionName}`;
  }
  const projectId = (import.meta.env?.VITE_FIREBASE_PROJECT_ID || 'dna-ranking-app').trim();
  return `https://us-central1-${projectId}.cloudfunctions.net/${functionName}`;
}
