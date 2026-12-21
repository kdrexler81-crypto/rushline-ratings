// src/config/constants.js
// Single source of truth for platform fallback constants & formatting helpers.

export const DEFAULT_COLLEGE_COUNT = 378;
export const COLLEGE_COUNT_STORAGE_KEY = 'rushline_college_count_v1';

export function normalizeCollegeCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_COLLEGE_COUNT;
}

export function formatCollegeCount(count, { plus = true } = {}) {
  const n = normalizeCollegeCount(count);
  return plus ? `${n}+` : String(n);
}
