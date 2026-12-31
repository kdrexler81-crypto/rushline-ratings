// src/components/RatingCardGenerator.jsx
// Zero-dependency HTML5 Canvas 2D renderer outputting a 1080x1350 (4:5 Instagram Feed) PNG
// in RushLine Midnight Navy & Electric Cyan. Renders strictly public-safe fields only.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Share2, X, Check } from 'lucide-react';
import {
  TIER_DEFINITIONS,
  getAgeGradeBand,
  resolveAthleteRatingForDisplay,
  computeNextMilestoneHint,
} from '../utils/ratingBenchmarks';
import { getBestEverMetrics } from '../utils/bestMetrics';
import { getVerifiedEventAttribution } from '../config/verification';
import { normalizeSpotlightHonor } from './SpotlightBadge';

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1350;
const WATERMARK_DOMAIN = 'rushlineratings.com';

const NAVY_DEEP = '#06101F';
const NAVY_BASE = '#0A192F';
const NAVY_SURFACE = '#132F4C';
const CYAN_ELECTRIC = '#00E5FF';
const CYAN_DEEP = '#007A99';
const SILVER = '#B8C4D0';
const WHITE = '#FFFFFF';

function sanitizeCardPhotoUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

function getAthleteInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'RL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Strictly extracts ONLY public-safe fields for the Rating Card canvas.
 * Never reads or forwards playerPii, emails, phone numbers, DOB, or access codes.
 */
export function extractPublicCardData(
  player = {},
  { percentileResult = null, allowDisplaySpeed = true } = {}
) {
  const safePlayer = player && typeof player === 'object' ? player : {};
  const best = getBestEverMetrics(safePlayer);

  const name =
    typeof safePlayer.name === 'string' && safePlayer.name.trim()
      ? safePlayer.name.trim()
      : 'RushLine Athlete';
  const initials = getAthleteInitials(name);
  const photoUrl = sanitizeCardPhotoUrl(
    safePlayer.avatar || safePlayer.photo || safePlayer.photoUrl || ''
  );

  const gradYear =
    safePlayer.gradYear !== null &&
    safePlayer.gradYear !== undefined &&
    String(safePlayer.gradYear).trim() !== ''
      ? String(safePlayer.gradYear).trim()
      : '';

  const posParts = [safePlayer.primaryPos || safePlayer.pos || safePlayer.position, safePlayer.secondaryPos]
    .map((p) => (typeof p === 'string' ? p.trim().toUpperCase() : ''))
    .filter(Boolean);
  const position = posParts.length > 0 ? posParts.join(' / ') : 'ATH';

  const schoolOrClubCandidates = [
    safePlayer.highSchool,
    safePlayer.school,
    safePlayer.dnaTeam && safePlayer.dnaTeam !== 'None' ? safePlayer.dnaTeam : '',
    safePlayer.externalClub,
    safePlayer.thirdPartyClub,
  ]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean);

  const locationPart = [
    typeof safePlayer.city === 'string' ? safePlayer.city.trim() : '',
    typeof safePlayer.state === 'string' ? safePlayer.state.trim().toUpperCase() : '',
  ]
    .filter(Boolean)
    .join(', ');

  const schoolClub = schoolOrClubCandidates[0] || locationPart || '';
  const stateCode =
    typeof safePlayer.state === 'string' ? safePlayer.state.trim().toUpperCase() : '';

  const rating = resolveAthleteRatingForDisplay(safePlayer);
  const hasScore = rating.score !== null && rating.score > 0;
  const numericRawScore = hasScore ? rating.score : null;
  const isBelowSix = Boolean(hasScore && numericRawScore < 6.0);
  const benchmarkScore = rating.benchmarkScore;
  const tierProgress = rating.tierProgress;
  const nextMilestoneHint = isBelowSix
    ? computeNextMilestoneHint(safePlayer, numericRawScore)
    : null;

  const verified = rating.isVerified;
  const ratingSource = rating.source;
  const verificationLabel = rating.badgeLabel;
  const timingNote = rating.timingNote;

  const eventAttribution = verified ? getVerifiedEventAttribution(safePlayer) : '';
  const cohortFallback =
    verified && typeof safePlayer.clinicCohortName === 'string' && safePlayer.clinicCohortName.trim()
      ? safePlayer.clinicCohortName.trim()
      : verified && typeof safePlayer.clinicCohortId === 'string' && safePlayer.clinicCohortId.trim()
      ? safePlayer.clinicCohortId.trim()
      : '';
  const clinicCohort = verified ? eventAttribution || cohortFallback || '' : '';

  const band = getAgeGradeBand(safePlayer);
  const spotlightHonor = normalizeSpotlightHonor(safePlayer.spotlightHonor);

  const rawPercentileVal =
    verified && percentileResult && typeof percentileResult === 'object'
      ? (Number.isFinite(percentileResult.percentileBetterThan)
          ? percentileResult.percentileBetterThan
          : Number.isFinite(percentileResult.percentile)
          ? percentileResult.percentile
          : null)
      : null;

  const hasValidSample =
    percentileResult?.sampleSize === undefined ||
    (Number.isFinite(percentileResult.sampleSize) && percentileResult.sampleSize >= 5);

  const validPercentile =
    verified && rawPercentileVal !== null && hasValidSample
      ? {
          percentileBetterThan: Math.max(0, Math.min(99, Math.round(rawPercentileVal))),
          topPercent: Number.isFinite(percentileResult.topPercent)
            ? Math.max(1, Math.round(percentileResult.topPercent))
            : Math.max(1, 100 - Math.max(0, Math.min(99, Math.round(rawPercentileVal)))),
          cohortLabel:
            typeof percentileResult.cohortLabel === 'string'
              ? percentileResult.cohortLabel.trim()
              : '',
        }
      : null;

  const selfMphVal =
    !verified &&
    safePlayer.selfReportedMetrics &&
    typeof safePlayer.selfReportedMetrics.mph === 'number' &&
    Number.isFinite(safePlayer.selfReportedMetrics.mph) &&
    safePlayer.selfReportedMetrics.mph > 0
      ? `${Number(safePlayer.selfReportedMetrics.mph.toFixed(1))} mph`
      : null;

  // Max Speed is never shown when profile metrics are gated
  const displayMaxSpeed = allowDisplaySpeed ? best.mph || selfMphVal || null : null;

  return {
    name,
    initials,
    photoUrl,
    gradYear,
    position,
    schoolClub,
    stateCode,
    rawScoreDisplay: hasScore ? numericRawScore.toFixed(1) : '—',
    isTenPointScale: hasScore && numericRawScore <= 10,
    isBelowSix,
    nextMilestoneHint,
    hasScore,
    benchmarkScore,
    tierProgress,
    verified,
    ratingSource,
    verificationLabel,
    timingNote,
    clinicCohort,
    divisionLabel: band.isMS ? 'Middle School (6th–8th)' : 'High School (9th–12th)',
    spotlightHonor,
    percentileResult: validPercentile,
    displayMaxSpeed,
  };
}

function drawRoundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function fitFontSize(ctx, text, maxWidth, startSize, minSize, fontFamily, fontWeight = '800') {
  let size = startSize;
  while (size > minSize) {
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function truncateToWidth(ctx, text, maxWidth) {
  if (!text) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let clipped = text;
  while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  return `${clipped.trim()}…`;
}

function drawAvatarCircle(ctx, cx, cy, radius, avatarImg, initials, displayFont) {
  // Subtle electric cyan outer halo
  const halo = ctx.createRadialGradient(cx, cy, radius * 0.75, cx, cy, radius + 16);
  halo.addColorStop(0, 'rgba(0, 229, 255, 0.28)');
  halo.addColorStop(1, 'rgba(0, 229, 255, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 16, 0, Math.PI * 2);
  ctx.fill();

  // Inner circle clip
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 3, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  const innerSize = (radius - 3) * 2;
  const hasLoadedPhoto = Boolean(
    avatarImg && avatarImg.complete && avatarImg.naturalWidth > 0 && avatarImg.naturalHeight > 0
  );

  if (hasLoadedPhoto) {
    const scale = Math.max(innerSize / avatarImg.naturalWidth, innerSize / avatarImg.naturalHeight);
    const drawW = avatarImg.naturalWidth * scale;
    const drawH = avatarImg.naturalHeight * scale;
    const drawX = cx - drawW / 2;
    const drawY = cy - drawH / 2;
    ctx.drawImage(avatarImg, drawX, drawY, drawW, drawH);
  } else {
    const fallbackGrad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    fallbackGrad.addColorStop(0, NAVY_SURFACE);
    fallbackGrad.addColorStop(1, NAVY_DEEP);
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

    ctx.fillStyle = CYAN_ELECTRIC;
    ctx.font = `900 46px ${displayFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials || 'RL', cx, cy + 2);
  }
  ctx.restore();

  // Crisp subtle electric cyan ring around avatar frame
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 1.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.85)';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function renderRatingCardCanvas(canvas, data, avatarImg = null) {
  if (!canvas || !data) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;

  const displayFont = "'Inter', Arial, sans-serif";
  const bodyFont = "'Inter', -apple-system, BlinkMacSystemFont, Arial, sans-serif";
  const metricFont = "'Inter', Arial, sans-serif";

  // 1. Background — Midnight Navy gradient
  const bgGrad = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
  bgGrad.addColorStop(0, NAVY_DEEP);
  bgGrad.addColorStop(0.5, NAVY_BASE);
  bgGrad.addColorStop(1, '#081529');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Subtle Electric Cyan ambient glows
  const topGlow = ctx.createRadialGradient(180, 140, 20, 180, 140, 620);
  topGlow.addColorStop(0, 'rgba(0, 229, 255, 0.16)');
  topGlow.addColorStop(1, 'rgba(0, 229, 255, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const bottomGlow = ctx.createRadialGradient(920, 1180, 20, 920, 1180, 560);
  bottomGlow.addColorStop(0, 'rgba(0, 122, 153, 0.22)');
  bottomGlow.addColorStop(1, 'rgba(0, 122, 153, 0)');
  ctx.fillStyle = bottomGlow;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Subtle field yard-line graphic accents
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.05)';
  ctx.lineWidth = 2;
  for (let y = 120; y < CARD_HEIGHT; y += 135) {
    ctx.beginPath();
    ctx.moveTo(48, y);
    ctx.lineTo(CARD_WIDTH - 48, y);
    ctx.stroke();
  }

  // Outer card frame + top Electric Cyan bar
  ctx.fillStyle = CYAN_ELECTRIC;
  ctx.fillRect(0, 0, CARD_WIDTH, 10);

  drawRoundedRect(ctx, 32, 32, CARD_WIDTH - 64, CARD_HEIGHT - 64, 34);
  ctx.strokeStyle = 'rgba(184, 196, 208, 0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 2. Optional Spotlight Honor Corner Ribbon (top-right corner)
  if (data.spotlightHonor?.label) {
    ctx.save();
    // Clip to outer frame area so corner ribbon looks crisp
    drawRoundedRect(ctx, 32, 32, CARD_WIDTH - 64, CARD_HEIGHT - 64, 34);
    ctx.clip();

    ctx.translate(CARD_WIDTH - 155, 118);
    ctx.rotate(Math.PI / 4);

    ctx.fillStyle = CYAN_ELECTRIC;
    ctx.fillRect(-260, -28, 520, 56);

    ctx.fillStyle = NAVY_BASE;
    ctx.font = `900 22px ${displayFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const ribbonText = truncateToWidth(ctx, `SPOTLIGHT: ${data.spotlightHonor.label.toUpperCase()}`, 330);
    ctx.fillText(ribbonText, 0, 1);
    ctx.restore();
  }

  // 3. Header Brand Row
  const padX = 76;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = WHITE;
  ctx.font = `900 44px ${displayFont}`;
  ctx.fillText('RUSHLINE', padX, 114);
  const rushWidth = ctx.measureText('RUSHLINE').width;

  ctx.fillStyle = CYAN_ELECTRIC;
  ctx.fillText(' RATINGS', padX + rushWidth, 114);

  ctx.fillStyle = SILVER;
  ctx.font = `700 18px ${bodyFont}`;
  ctx.fillText('POWERED BY DNA ATHLETICS  •  OFFICIAL RATING CARD', padX, 146);

  // Verification Status Pill (placed cleanly below spotlight ribbon area on right or aligned left under brand)
  const badgeY = 178;
  const badgeH = 48;
  ctx.font = `800 20px ${bodyFont}`;
  const badgeText = data.verificationLabel.toUpperCase();
  const badgeTextW = ctx.measureText(badgeText).width;
  const iconExtra = data.verified ? 30 : 0;
  const badgeW = badgeTextW + 44 + iconExtra;

  drawRoundedRect(ctx, padX, badgeY, badgeW, badgeH, 24);
  if (data.verified) {
    ctx.fillStyle = NAVY_SURFACE;
    ctx.fill();
    ctx.strokeStyle = CYAN_ELECTRIC;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Crisp vector checkmark circle
    const cx = padX + 28;
    const cy = badgeY + badgeH / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 11, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 229, 255, 0.2)';
    ctx.fill();
    ctx.strokeStyle = CYAN_ELECTRIC;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - 5, cy);
    ctx.lineTo(cx - 1.5, cy + 4);
    ctx.lineTo(cx + 5.5, cy - 4);
    ctx.strokeStyle = CYAN_ELECTRIC;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.fillStyle = CYAN_ELECTRIC;
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, padX + 48, cy + 1);
  } else {
    ctx.fillStyle = 'rgba(19, 47, 76, 0.7)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(184, 196, 208, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = SILVER;
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, padX + 22, badgeY + badgeH / 2 + 1);
  }

  // Division Pill next to Verification Pill
  const divLabel = data.divisionLabel.toUpperCase();
  ctx.font = `700 18px ${bodyFont}`;
  const divW = ctx.measureText(divLabel).width + 36;
  const divX = padX + badgeW + 16;
  if (divX + divW <= CARD_WIDTH - padX) {
    drawRoundedRect(ctx, divX, badgeY, divW, badgeH, 24);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(184, 196, 208, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = SILVER;
    ctx.fillText(divLabel, divX + 18, badgeY + badgeH / 2 + 1);
  }

  // 4. Athlete Identity Block (Circular Profile Photo + Name & Meta)
  const avatarRadius = 66;
  const avatarCx = padX + avatarRadius;
  const avatarCy = 314;
  drawAvatarCircle(ctx, avatarCx, avatarCy, avatarRadius, avatarImg, data.initials, displayFont);

  ctx.textBaseline = 'alphabetic';
  const identityX = padX + avatarRadius * 2 + 28;
  const maxNameWidth = CARD_WIDTH - padX - identityX;
  const nameUpper = data.name.toUpperCase();
  const nameFontSize = fitFontSize(ctx, nameUpper, maxNameWidth, 74, 40, displayFont, '900');
  ctx.font = `900 ${nameFontSize}px ${displayFont}`;
  ctx.fillStyle = WHITE;
  ctx.fillText(truncateToWidth(ctx, nameUpper, maxNameWidth), identityX, 310);

  const metaParts = [
    data.gradYear ? `CLASS OF ${data.gradYear}` : null,
    data.position,
    data.schoolClub ? data.schoolClub.toUpperCase() : null,
  ].filter(Boolean);

  ctx.font = `700 24px ${bodyFont}`;
  ctx.fillStyle = SILVER;
  const metaLine = truncateToWidth(ctx, metaParts.join('  •  '), maxNameWidth);
  ctx.fillText(metaLine, identityX, 354);

  // 5. Center Hero Score & Tier Panel
  const heroX = padX;
  const heroY = 414;
  const heroW = CARD_WIDTH - padX * 2;
  const hasPercentile = Boolean(data.percentileResult);
  const heroH = hasPercentile ? 340 : 282;

  drawRoundedRect(ctx, heroX, heroY, heroW, heroH, 28);
  const heroGrad = ctx.createLinearGradient(heroX, heroY, heroX + heroW, heroY + heroH);
  heroGrad.addColorStop(0, NAVY_SURFACE);
  heroGrad.addColorStop(1, '#0E243D');
  ctx.fillStyle = heroGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Left column inside hero: RushLine Score
  const dividerX = heroX + Math.round(heroW * 0.54);
  ctx.fillStyle = CYAN_ELECTRIC;
  ctx.font = `800 22px ${bodyFont}`;
  ctx.fillText('RUSHLINE SCORE', heroX + 44, heroY + 62);

  ctx.fillStyle = WHITE;
  ctx.font = `900 124px ${metricFont}`;
  ctx.fillText(data.rawScoreDisplay, heroX + 44, heroY + 194);
  const scoreWidth = ctx.measureText(data.rawScoreDisplay).width;

  if (data.isTenPointScale) {
    ctx.fillStyle = SILVER;
    ctx.font = `700 34px ${metricFont}`;
    ctx.fillText('/ 10', heroX + 54 + scoreWidth, heroY + 186);
  }

  if (data.benchmarkScore !== null) {
    ctx.fillStyle = SILVER;
    ctx.font = `700 21px ${bodyFont}`;
    const indexCaption = data.isBelowSix
      ? data.ratingSource === 'self_reported' && data.timingNote
        ? `FOUNDATION STAGE  •  ${data.timingNote.toUpperCase()}`
        : 'FOUNDATION STAGE  •  BASELINE ESTABLISHED'
      : data.ratingSource === 'self_reported' && data.timingNote
      ? `Tier Index: ${data.benchmarkScore.toFixed(1)} / 100  •  ${data.timingNote.toUpperCase()}`
      : `Tier Index: ${data.benchmarkScore.toFixed(1)} / 100`;
    ctx.fillText(truncateToWidth(ctx, indexCaption, dividerX - heroX - 60), heroX + 44, heroY + 236);
  } else {
    ctx.fillStyle = SILVER;
    ctx.font = `600 21px ${bodyFont}`;
    ctx.fillText(
      data.verified ? 'Awaiting Verified Combine Score' : 'Submit Metrics to Generate Score',
      heroX + 44,
      heroY + 236
    );
  }

  // Vertical divider inside hero
  ctx.strokeStyle = 'rgba(184, 196, 208, 0.2)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(dividerX, heroY + 38);
  ctx.lineTo(dividerX, heroY + 244);
  ctx.stroke();

  // Right column inside hero: Current Tier Standing
  const rightColX = dividerX + 42;
  ctx.fillStyle = SILVER;
  ctx.font = `800 20px ${bodyFont}`;
  ctx.fillText('RATING TIER', rightColX, heroY + 62);

  const tierText = data.tierProgress.currentTier.toUpperCase();
  const tierFontSize = fitFontSize(ctx, tierText, heroX + heroW - rightColX - 32, 68, 42, displayFont, '900');
  ctx.font = `900 ${tierFontSize}px ${displayFont}`;
  ctx.fillStyle = data.tierProgress.currentTier === 'Elite' ? CYAN_ELECTRIC : WHITE;
  ctx.fillText(tierText, rightColX, heroY + 144);

  // Next tier caption
  ctx.font = `700 22px ${bodyFont}`;
  ctx.fillStyle = CYAN_ELECTRIC;
  const nextLine = data.isBelowSix
    ? `Next Target: ${data.tierProgress.nextTier || 'Good'} (6.0+)`
    : data.tierProgress.nextTier
    ? `${data.tierProgress.pointsToNext.toFixed(1)} pts to ${data.tierProgress.nextTier}`
    : 'Top Tier Achieved (90+)';
  ctx.fillText(nextLine, rightColX, heroY + 194);

  if (data.isBelowSix && data.nextMilestoneHint) {
    ctx.font = `600 18px ${bodyFont}`;
    ctx.fillStyle = SILVER;
    ctx.fillText(
      truncateToWidth(ctx, data.nextMilestoneHint, heroX + heroW - rightColX - 32),
      rightColX,
      heroY + 234
    );
  } else if (data.spotlightHonor?.reason) {
    ctx.font = `600 18px ${bodyFont}`;
    ctx.fillStyle = SILVER;
    ctx.fillText(
      truncateToWidth(ctx, data.spotlightHonor.reason, heroX + heroW - rightColX - 32),
      rightColX,
      heroY + 234
    );
  }

  // Percentile Callout Strip (ONLY when calculatePercentile returned non-null with sampleSize >= 5)
  if (hasPercentile) {
    const stripY = heroY + 266;
    drawRoundedRect(ctx, heroX + 28, stripY, heroW - 56, 54, 14);
    ctx.fillStyle = 'rgba(0, 229, 255, 0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const pctNum = data.percentileResult.percentileBetterThan;
    const topPct = data.percentileResult.topPercent;
    const pctLine = data.percentileResult.cohortLabel
      ? `TOP ${topPct}%  •  BETTER THAN ${pctNum}% OF ${data.percentileResult.cohortLabel.toUpperCase()} ATHLETES`
      : `TOP ${topPct}%  •  BETTER THAN ${pctNum}% OF ATHLETES`;

    ctx.fillStyle = CYAN_ELECTRIC;
    ctx.font = `800 22px ${bodyFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateToWidth(ctx, pctLine, heroW - 96), heroX + heroW / 2, stripY + 28);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  // 6. Tier Progress Bar Card (Developing -> Good -> Excellent -> Elite)
  const progY = heroY + heroH + 30;
  const progH = 230;
  drawRoundedRect(ctx, heroX, progY, heroW, progH, 26);
  ctx.fillStyle = 'rgba(13, 33, 59, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(184, 196, 208, 0.2)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = WHITE;
  ctx.font = `800 24px ${displayFont}`;
  ctx.fillText('TIER PROGRESSION', heroX + 40, progY + 52);

  ctx.textAlign = 'right';
  ctx.fillStyle = CYAN_ELECTRIC;
  ctx.font = `800 22px ${bodyFont}`;
  const progStatus = data.tierProgress.nextTier
    ? `${data.tierProgress.progressPct}% TOWARD ${data.tierProgress.nextTier.toUpperCase()}`
    : 'ELITE STATUS (90+)';
  ctx.fillText(progStatus, heroX + heroW - 40, progY + 52);
  ctx.textAlign = 'left';

  // 4-segment bar representing Developing -> Good -> Excellent -> Elite
  const trackX = heroX + 40;
  const trackY = progY + 86;
  const trackW = heroW - 80;
  const trackH = 28;
  const segGap = 10;
  const segW = (trackW - segGap * 3) / 4;
  const activeTierIdx = TIER_DEFINITIONS.findIndex((t) => t.name === data.tierProgress.currentTier);

  TIER_DEFINITIONS.forEach((tier, idx) => {
    const sx = trackX + idx * (segW + segGap);

    // Base segment background
    drawRoundedRect(ctx, sx, trackY, segW, trackH, 10);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();

    // Fill completed or in-progress segment
    let fillRatio = 0;
    if (idx < activeTierIdx) {
      fillRatio = 1;
    } else if (idx === activeTierIdx) {
      fillRatio = tier.name === 'Elite' ? 1 : Math.max(0.08, data.tierProgress.progressPct / 100);
    }

    if (fillRatio > 0) {
      const fillW = Math.max(18, segW * fillRatio);
      drawRoundedRect(ctx, sx, trackY, fillW, trackH, 10);
      const segGrad = ctx.createLinearGradient(sx, trackY, sx + fillW, trackY);
      segGrad.addColorStop(0, CYAN_DEEP);
      segGrad.addColorStop(1, CYAN_ELECTRIC);
      ctx.fillStyle = segGrad;
      ctx.fill();
    }

    // Tier label below segment
    const isCurrent = idx === activeTierIdx;
    ctx.textAlign = 'center';
    ctx.fillStyle = isCurrent ? CYAN_ELECTRIC : idx < activeTierIdx ? WHITE : SILVER;
    ctx.font = `${isCurrent ? '900' : '700'} 22px ${displayFont}`;
    ctx.fillText(tier.name.toUpperCase(), sx + segW / 2, trackY + 66);

    const rangeLabel = data.isBelowSix
      ? tier.name === 'Developing'
        ? '< 6.0'
        : tier.name === 'Good'
        ? '6.0–7.4'
        : tier.name === 'Excellent'
        ? '7.5–8.9'
        : '9.0+'
      : tier.name === 'Developing'
      ? '< 60'
      : tier.name === 'Good'
      ? '60–74'
      : tier.name === 'Excellent'
      ? '75–89'
      : '90+';
    ctx.fillStyle = 'rgba(184, 196, 208, 0.78)';
    ctx.font = `600 17px ${metricFont}`;
    ctx.fillText(rangeLabel, sx + segW / 2, trackY + 96);
  });
  ctx.textAlign = 'left';

  // 7. Standalone Max Speed Metric Tile (or Public Credentials Card if unavailable/gated)
  const lowerY = progY + progH + 30;
  const lowerH = 148;
  drawRoundedRect(ctx, heroX, lowerY, heroW, lowerH, 24);
  ctx.fillStyle = 'rgba(6, 16, 31, 0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(184, 196, 208, 0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (data.displayMaxSpeed) {
    ctx.fillStyle = CYAN_ELECTRIC;
    ctx.font = `800 22px ${bodyFont}`;
    ctx.fillText('MAX SPEED', heroX + 44, lowerY + 64);

    ctx.fillStyle = SILVER;
    ctx.font = `700 20px ${bodyFont}`;
    ctx.fillText('10M FLY VELOCITY', heroX + 44, lowerY + 102);

    ctx.textAlign = 'right';
    ctx.fillStyle = WHITE;
    ctx.font = `900 54px ${metricFont}`;
    ctx.fillText(data.displayMaxSpeed.toUpperCase(), heroX + heroW - 44, lowerY + 92);
    ctx.textAlign = 'left';
  } else {
    ctx.fillStyle = CYAN_ELECTRIC;
    ctx.font = `800 20px ${bodyFont}`;
    ctx.fillText(
      data.verified ? 'VERIFIED SCOUTING CREDENTIALS' : 'ATHLETE SUBMITTED PROFILE',
      heroX + 40,
      lowerY + 54
    );

    ctx.fillStyle = SILVER;
    ctx.font = `600 22px ${bodyFont}`;
    const credSummary = [
      `Position: ${data.position}`,
      data.gradYear ? `Class of ${data.gradYear}` : null,
      data.stateCode ? `State: ${data.stateCode}` : null,
    ]
      .filter(Boolean)
      .join('   •   ');
    ctx.fillText(truncateToWidth(ctx, credSummary, heroW - 80), heroX + 40, lowerY + 102);
  }

  // 8. Footer Watermark Bar
  const footerLineY = CARD_HEIGHT - 122;
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, footerLineY);
  ctx.lineTo(CARD_WIDTH - padX, footerLineY);
  ctx.stroke();

  ctx.fillStyle = WHITE;
  ctx.font = `800 28px ${metricFont}`;
  ctx.fillText(WATERMARK_DOMAIN, padX, footerLineY + 52);

  ctx.textAlign = 'right';
  ctx.fillStyle = SILVER;
  ctx.font = `700 22px ${bodyFont}`;
  const footerRight = data.clinicCohort
    ? truncateToWidth(ctx, data.clinicCohort, 480)
    : 'Girls Flag Football National Ratings';
  ctx.fillText(footerRight, CARD_WIDTH - padX, footerLineY + 52);
  ctx.textAlign = 'left';
}

function buildSafeFilename(name) {
  const slug = String(name || 'athlete')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `rushline-rating-card-${slug || 'athlete'}.png`;
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Unable to export PNG image.'));
        },
        'image/png',
        1.0
      );
    } catch (err) {
      reject(err);
    }
  });
}

function useRatingCardCanvas(player, { percentileResult = null, allowDisplaySpeed = true, enabled = true }) {
  const canvasRef = useRef(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [busyAction, setBusyAction] = useState(null);
  const [avatarImage, setAvatarImage] = useState(null);

  const cardData = useMemo(
    () => extractPublicCardData(player, { percentileResult, allowDisplaySpeed }),
    [player, percentileResult, allowDisplaySpeed]
  );

  useEffect(() => {
    if (!enabled || !cardData.photoUrl || typeof Image === 'undefined') {
      setAvatarImage(null);
      return undefined;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled && img.naturalWidth > 0 && img.naturalHeight > 0) {
        setAvatarImage(img);
      } else if (!cancelled) {
        setAvatarImage(null);
      }
    };
    img.onerror = () => {
      if (!cancelled) setAvatarImage(null);
    };
    img.src = cardData.photoUrl;

    return () => {
      cancelled = true;
    };
  }, [enabled, cardData.photoUrl]);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;

    const initialCanvas = canvasRef.current;
    if (initialCanvas) {
      renderRatingCardCanvas(initialCanvas, cardData, avatarImage);
    }

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      Promise.resolve(document.fonts.ready)
        .then(() => {
          if (!cancelled && canvasRef.current) {
            renderRatingCardCanvas(canvasRef.current, cardData, avatarImage);
          }
        })
        .catch(() => {
          // Ignore font-loading errors; initial fallback draw is already rendered
        });
    }

    return () => {
      cancelled = true;
    };
  }, [enabled, cardData, avatarImage]);

  const exportCanvasBlob = async () => {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      try {
        await document.fonts.ready;
      } catch {
        // Proceed with available fonts if document.fonts.ready rejects
      }
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      throw new Error('Rating card canvas is not ready.');
    }

    renderRatingCardCanvas(canvas, cardData, avatarImage);

    try {
      return await canvasToPngBlob(canvas);
    } catch {
      renderRatingCardCanvas(canvas, cardData, null);
      return canvasToPngBlob(canvas);
    }
  };

  const triggerBlobDownload = (blob) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildSafeFilename(cardData.name);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadPng = async () => {
    setBusyAction('download');
    setStatusMessage('');
    try {
      const blob = await exportCanvasBlob();
      triggerBlobDownload(blob);
      setStatusMessage('PNG downloaded (1080×1350).');
    } catch (err) {
      setStatusMessage(err?.message || 'Could not download rating card.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareCard = async () => {
    setBusyAction('share');
    setStatusMessage('');
    try {
      const blob = await exportCanvasBlob();
      const filename = buildSafeFilename(cardData.name);
      const canUseFileShare =
        typeof File === 'function' &&
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function';

      if (canUseFileShare) {
        const file = new File([blob], filename, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              files: [file],
              title: `${cardData.name} — RushLine Rating Card`,
              text: `${cardData.name} | RushLine Score: ${cardData.rawScoreDisplay} (${cardData.tierProgress.currentTier}) • rushlineratings.com`,
            });
            setStatusMessage('Rating card shared.');
            return;
          } catch (shareErr) {
            if (shareErr?.name === 'AbortError') {
              return;
            }
          }
        }
      }

      triggerBlobDownload(blob);
      setStatusMessage('PNG downloaded — ready to share on IG, X, or text.');
    } catch (err) {
      setStatusMessage(err?.message || 'Could not share rating card.');
    } finally {
      setBusyAction(null);
    }
  };

  return {
    canvasRef,
    cardData,
    statusMessage,
    busyAction,
    handleDownloadPng,
    handleShareCard,
  };
}

/**
 * Compact light-mode Share Rating Card widget for FamilyDashboard Overview (lower-left column).
 * Displays a live scaled-down 4:5 Canvas 2D thumbnail preview with Download & Share Card actions.
 */
export const RatingCardThumbnail = ({
  player,
  percentileResult = null,
  allowDisplaySpeed = true,
  onOpenModal,
  className = '',
}) => {
  const {
    canvasRef,
    cardData,
    statusMessage,
    busyAction,
    handleDownloadPng,
    handleShareCard,
  } = useRatingCardCanvas(player, {
    percentileResult,
    allowDisplaySpeed,
    enabled: Boolean(player),
  });

  if (!player) return null;

  return (
    <section
      data-testid="rating-card-thumbnail"
      data-rating-source={cardData.ratingSource}
      data-rating-score={cardData.rawScoreDisplay}
      data-rating-tier={cardData.tierProgress.currentTier}
      data-verification-label={cardData.verificationLabel}
      className={`w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex flex-col justify-between gap-3 ${className}`}
    >
      <div className="space-y-2 pb-2.5 border-b border-slate-100">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0A192F]">
            Share Rating Card
          </h3>
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 font-metric">
            4:5 IG Ready
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span
            data-testid="thumbnail-verification-badge"
            className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full ${
              cardData.verified
                ? 'bg-[#0A192F] text-[#00E5FF] border border-[#00E5FF]/40'
                : 'bg-slate-100 text-slate-700 border border-[#B8C4D0]'
            }`}
          >
            {cardData.verificationLabel}
          </span>
          <span className="text-xs font-bold text-[#0A192F] font-metric tabular-nums">
            <span data-testid="thumbnail-rating-score">{cardData.rawScoreDisplay}</span>
            <span className="text-slate-300 mx-1.5">&middot;</span>
            <span data-testid="thumbnail-rating-tier" className="text-[#007A99]">
              {cardData.tierProgress.currentTier}
            </span>
          </span>
        </div>
      </div>

      {/* Live scaled-down 4:5 Canvas 2D thumbnail preview */}
      <button
        type="button"
        onClick={onOpenModal || handleShareCard}
        aria-label={`Open ${cardData.name} full rating card`}
        className="group relative w-full max-w-[235px] mx-auto aspect-[4/5] rounded-xl overflow-hidden shadow-md border border-slate-200 bg-[#0A192F] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#007A99]"
      >
        <canvas
          ref={canvasRef}
          width={CARD_WIDTH}
          height={CARD_HEIGHT}
          data-testid="rating-card-thumbnail-canvas"
          aria-label={`${cardData.name} rating card thumbnail preview`}
          className="w-full h-full block transition-transform duration-200 group-hover:scale-[1.015]"
        />
      </button>

      <div className="space-y-1.5">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={busyAction !== null}
            data-testid="thumbnail-download-btn"
            className="min-h-[44px] sm:min-h-[38px] bg-[#0A192F] hover:bg-[#132F4C] disabled:opacity-60 text-white text-[11px] font-extrabold uppercase tracking-wider px-3 py-1.5 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
          >
            <Download size={13} />
            {busyAction === 'download' ? 'Saving…' : 'Download'}
          </button>

          <button
            type="button"
            onClick={onOpenModal || handleShareCard}
            disabled={busyAction !== null}
            data-testid="thumbnail-share-btn"
            className="min-h-[44px] sm:min-h-[38px] bg-white hover:bg-slate-100 disabled:opacity-60 text-[#0A192F] border border-[#B8C4D0] text-[11px] font-extrabold uppercase tracking-wider px-3 py-1.5 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
          >
            <Share2 size={13} className="text-[#007A99]" />
            Share Card
          </button>
        </div>

        {statusMessage && (
          <p className="text-[11px] font-semibold text-emerald-700 flex items-center justify-center gap-1 text-center">
            <Check size={12} className="shrink-0" />
            <span>{statusMessage}</span>
          </p>
        )}
      </div>
    </section>
  );
};

export const RatingCardGenerator = ({
  player,
  percentileResult = null,
  allowDisplaySpeed = true,
  isOpen = true,
  onClose,
}) => {
  const {
    canvasRef,
    cardData,
    statusMessage,
    busyAction,
    handleDownloadPng,
    handleShareCard,
  } = useRatingCardCanvas(player, {
    percentileResult,
    allowDisplaySpeed,
    enabled: Boolean(isOpen && player),
  });

  useEffect(() => {
    if (!isOpen || !onClose) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !player) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="RushLine Rating Card Generator"
      data-testid="rating-card-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-xl max-h-[calc(100dvh-1.5rem)] flex flex-col overflow-hidden my-auto">
        {/* Light-Mode Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-white shrink-0">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-extrabold text-[#0A192F] uppercase tracking-tight">
              RushLine Rating Card
            </h3>
            <p className="text-xs text-slate-500 font-medium">
              1080×1350 (4:5 Instagram Feed) • Public-safe fields only
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Rating Card Generator"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Canvas Preview Container (Midnight Navy + Cyan lives strictly inside the canvas) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-50 flex flex-col items-center gap-4">
          <div className="w-full max-w-[260px] sm:max-w-[360px] aspect-[4/5] rounded-xl overflow-hidden shadow-lg border border-slate-200 bg-[#0A192F] shrink-0">
            <canvas
              ref={canvasRef}
              width={CARD_WIDTH}
              height={CARD_HEIGHT}
              data-testid="rating-card-canvas"
              aria-label={`${cardData.name} RushLine Rating Card preview`}
              className="w-full h-full block"
            />
          </div>

          <div className="w-full flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={busyAction !== null}
              data-testid="rating-card-download-btn"
              className="flex-1 min-h-[44px] bg-[#0A192F] hover:bg-[#132F4C] disabled:opacity-60 text-white text-xs font-extrabold uppercase tracking-wider px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              <Download size={15} />
              {busyAction === 'download' ? 'Preparing PNG…' : 'Download PNG'}
            </button>

            <button
              type="button"
              onClick={handleShareCard}
              disabled={busyAction !== null}
              data-testid="rating-card-share-btn"
              className="flex-1 min-h-[44px] bg-white hover:bg-slate-100 disabled:opacity-60 text-[#0A192F] border border-[#B8C4D0] text-xs font-extrabold uppercase tracking-wider px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              <Share2 size={15} className="text-[#007A99]" />
              {busyAction === 'share' ? 'Sharing…' : 'Share'}
            </button>
          </div>

          {statusMessage && (
            <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5 text-center">
              <Check size={14} className="shrink-0" />
              <span>{statusMessage}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
