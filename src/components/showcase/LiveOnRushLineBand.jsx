// src/components/showcase/LiveOnRushLineBand.jsx
import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ExternalLink, Activity, Lock, ChevronRight } from 'lucide-react';
import { safeHttpUrl } from '../../utils/safeUrl';
import { formatNewsDate } from '../../utils/newsWire';
import { isAthleteVerified, isPreviewEntryVerified } from '../../config/verification';
import {
  formatResolvedRushLineScore,
  getResolvedRushLineScore,
} from '../../utils/ratingBenchmarks';
import {
  resolvePublicScoreVisibility,
  getHiddenPublicScoreLabel,
} from '../../utils/scoreVisibility';
import { AthleteAvatar } from '../AthleteAvatar';
import { VerificationBadge } from '../VerificationBadge';

const LOCKED_SPLIT_TOOLTIP = 'Sign up for a free account to view full combine splits';

const getRankColorClass = (index) => {
  if (index === 0) return 'text-[#007A99]';
  if (index === 1) return 'text-[#0A192F]';
  if (index === 2) return 'text-[#132F4C]';
  return 'text-slate-500';
};

export const normalizeCompactNewsCategory = (rawCategory) => {
  const upper = String(rawCategory || '').trim().toUpperCase();
  if (upper === 'GLOBAL') return 'GLOBAL';
  if (upper === 'COLLEGE' || upper === 'RECRUITING') return 'COLLEGE';
  return 'INDUSTRY';
};

const getCompactCategoryStyle = (category) => {
  switch (category) {
    case 'GLOBAL':
      return 'bg-[#0A192F] text-[#00E5FF] border-[#132F4C]';
    case 'COLLEGE':
      return 'bg-[#132F4C] text-white border-[#132F4C]';
    default:
      return 'bg-slate-100 text-[#0A192F] border-slate-300';
  }
};

export const LiveOnRushLineBand = ({
  featuredAthletes = [],
  previewTopFive = [],
  leaderboardPreview = null,
  headerTotalActive = 0,
  headerVerifiedCount = 0,
  gradClassLabel = 'All Classes',
  collegeCountLabel = '378+',
  isAuthenticated = false,
  canBypassPublicScore = false,
  athletesLoading = false,
  newsItems = [],
  newsLoading = false,
  onSelectPlayer,
  onOpenSignup,
  onOpenSignIn,
}) => {
  const navigate = useNavigate();

  const topFourAthletes = (Array.isArray(featuredAthletes) ? featuredAthletes : []).slice(0, 4);
  const topFivePreview = (Array.isArray(previewTopFive) ? previewTopFive : []).slice(0, 5);
  const topThreeNews = (Array.isArray(newsItems) ? newsItems : []).slice(0, 3);

  const handleOpenProfile = (athlete) => {
    const targetId = athlete?.playerId || athlete?.id || athlete?.uid;
    if (!targetId) return;
    if (typeof onSelectPlayer === 'function') {
      onSelectPlayer(athlete);
      return;
    }
    navigate(`/player/${targetId}`);
  };

  return (
    <section
      data-testid="live-on-rushline-band"
      aria-labelledby="live-on-rushline-heading"
      className="w-full bg-[#F8FAFC] border-t border-slate-200/80 py-16 md:py-20"
    >
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
        <div className="mb-8 md:mb-10">
          <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
            Live on RushLine
          </span>
          <h2
            id="live-on-rushline-heading"
            className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-[#0A192F] font-display mt-1.5 leading-tight"
          >
            Live Pulse: Featured Athletes &amp; Verified News
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* LEFT / TOP: FEATURED ATHLETES & COMPACT TOP-5 PULSE */}
          <div className="lg:col-span-7 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <h3 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-[#0A192F] font-display">
                Featured Athletes
              </h3>
              <Link
                to="/leaderboard"
                data-testid="live-pulse-leaderboard-cta"
                className="min-h-[44px] self-start sm:self-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider shadow-sm transition-colors whitespace-nowrap"
              >
                View Full Leaderboard <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>

            {/* LIVE HEADER STATS STRIP */}
            <div
              data-testid="leaderboard-header-stats"
              className="mb-5 flex flex-wrap items-center gap-2.5"
            >
              {athletesLoading ? (
                <div aria-hidden="true" className="flex flex-wrap items-center gap-2.5">
                  <div className="h-8 w-36 rounded-lg bg-slate-200/80 animate-pulse" />
                  <div className="h-8 w-28 rounded-lg bg-slate-200/80 animate-pulse" />
                </div>
              ) : headerTotalActive > 0 ? (
                <>
                  <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/80 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#475569]">
                    <span className="font-metric font-bold text-[#0A192F] tabular-nums">
                      {headerTotalActive}
                    </span>
                    <span>Active Athletes</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/80 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#475569]">
                    <span className="font-metric font-bold text-[#007A99] tabular-nums">
                      {headerVerifiedCount}
                    </span>
                    <span>Verified</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/80 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#475569] font-metric tabular-nums">
                    {gradClassLabel}
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/80 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#475569]">
                    <span className="font-bold text-[#0A192F]">National Rankings</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/80 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#475569]">
                    <span className="font-bold text-[#007A99]">RushLine Verified</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/80 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#475569] font-metric tabular-nums">
                    {collegeCountLabel} College Programs
                  </span>
                </>
              )}
            </div>

            {athletesLoading ? (
              <div aria-hidden="true" className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={`featured-skeleton-${n}`}
                    className="p-5 rounded-2xl bg-white border border-slate-200/80 flex items-center gap-4 animate-pulse"
                  >
                    <div className="w-14 h-14 rounded-full bg-slate-200 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-32 bg-slate-200 rounded" />
                      <div className="h-3 w-24 bg-slate-100 rounded" />
                    </div>
                    <div className="w-12 h-8 bg-slate-200 rounded-lg" />
                  </div>
                ))}
              </div>
            ) : !isAuthenticated && topFivePreview.length > 0 ? (
              /* LOGGED-OUT COMPACT TOP-5 TEASER CARD (ZERO RAW PLAYERS READS, ZERO #6+ DATA IN DOM) */
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
                <div className="divide-y divide-slate-200/80">
                  {topFivePreview.map((entry, idx) => {
                    const rankNum = Number(entry.rank) || idx + 1;
                    const entryKey = entry.playerId || entry.id || `preview-${rankNum}-${idx}`;
                    const displayName = entry.displayName || entry.name || 'RushLine Prospect';
                    const verified = isPreviewEntryVerified(entry, leaderboardPreview);
                    return (
                      <div
                        key={entryKey}
                        data-testid="leaderboard-preview-row"
                        onClick={() => handleOpenProfile(entry)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleOpenProfile(entry);
                          }
                        }}
                        className="px-4 py-3.5 sm:px-5 sm:py-4 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] cursor-pointer transition-colors group"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span
                            className={`w-7 text-center text-sm font-bold font-metric tabular-nums shrink-0 ${getRankColorClass(rankNum - 1)}`}
                          >
                            #{rankNum}
                          </span>
                          <AthleteAvatar
                            src={entry.photoUrl}
                            alt={displayName}
                            sizeClass="w-11 h-11"
                            className="shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-[15px] font-bold text-[#0A192F] truncate group-hover:text-[#007A99] transition-colors">
                              {displayName}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <VerificationBadge
                                isVerified={verified}
                                eventLabel={entry.verifiedEvent || ''}
                                size="sm"
                                variant="shield-compact"
                              />
                              <span className="text-xs font-medium text-[#475569] font-metric tabular-nums truncate">
                                {entry.position || 'ATH'}
                                {entry.gradYear ? ` • '${String(entry.gradYear).slice(-2)}` : ''}
                                {entry.state ? ` • ${entry.state}` : ''}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            data-testid="locked-metric-cell"
                            title={LOCKED_SPLIT_TOOLTIP}
                            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F8FAFC] border border-slate-200/80 text-xs font-semibold text-[#475569] select-none"
                          >
                            <Lock size={11} className="shrink-0" aria-hidden="true" />
                            <span className="font-metric">Splits</span>
                          </span>
                          <div className="text-right bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-3 py-1">
                            <span className="block text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                              Score
                            </span>
                            <span
                              data-testid="leaderboard-row-score"
                              className="block text-lg font-bold text-[#007A99] font-metric tabular-nums leading-tight"
                            >
                              {formatResolvedRushLineScore(entry, '—')}
                            </span>
                          </div>
                          <ChevronRight
                            size={16}
                            className="text-slate-400 group-hover:text-[#007A99] transition-colors shrink-0"
                            aria-hidden="true"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* COMPACT SIGNUP GATE BAR */}
                <div
                  data-testid="leaderboard-signup-gate"
                  className="bg-[#0A192F] text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#132F4C]"
                >
                  <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                    <Lock size={15} className="text-[#00E5FF] shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                    <p className="text-sm font-semibold text-white leading-snug">
                      Create a free account to view all{' '}
                      <span className="font-metric tabular-nums text-[#00E5FF]">{headerTotalActive}</span>{' '}
                      ranked athletes and verified combine splits
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {typeof onOpenSignup === 'function' ? (
                      <button
                        type="button"
                        onClick={onOpenSignup}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap"
                      >
                        Create Free Account
                      </button>
                    ) : (
                      <Link
                        to="/signup?role=athlete"
                        className="min-h-[40px] inline-flex items-center px-4 py-2 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap"
                      >
                        Create Free Account
                      </Link>
                    )}
                    {typeof onOpenSignIn === 'function' && (
                      <button
                        type="button"
                        onClick={onOpenSignIn}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-600/60 text-white text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap"
                      >
                        Sign In
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : topFourAthletes.length === 0 ? (
              <div className="p-8 rounded-2xl bg-white border border-slate-200/80 text-center space-y-3">
                <p className="text-sm font-semibold text-[#475569]">
                  Featured athletes sync live from verified combine rankings.
                </p>
                <Link
                  to="/leaderboard"
                  className="inline-flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F]"
                >
                  Open National Leaderboard <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {topFourAthletes.map((athlete, idx) => {
                  const verified = isAuthenticated
                    ? isAthleteVerified(athlete)
                    : isPreviewEntryVerified(athlete, leaderboardPreview);
                  const displayName = athlete.name || athlete.displayName || 'RushLine Prospect';
                  const displayPos = athlete.primaryPos || athlete.position || 'ATH';
                  const photoSrc = athlete.photoUrl || athlete.avatar || athlete.photo || '';
                  const gradShort = String(athlete.gradYear || '').slice(-2);
                  const effScore = getResolvedRushLineScore(athlete) ?? 0;
                  const showScore =
                    !isAuthenticated ||
                    canBypassPublicScore ||
                    resolvePublicScoreVisibility(athlete, effScore);
                  const scoreDisplay = formatResolvedRushLineScore(athlete, '—');
                  const athleteKey =
                    athlete.id || athlete.playerId || athlete.uid || `featured-${displayName}-${idx}`;

                  return (
                    <button
                      key={athleteKey}
                      type="button"
                      data-testid="live-pulse-featured-card"
                      onClick={() => handleOpenProfile(athlete)}
                      className="text-left p-5 rounded-2xl bg-white border border-slate-200/80 hover:border-[#007A99]/60 hover:shadow-md transition-all flex items-center justify-between gap-3.5 min-w-0 cursor-pointer group"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="relative shrink-0">
                          <AthleteAvatar
                            src={photoSrc}
                            alt={displayName}
                            sizeClass="w-14 h-14"
                          />
                          {verified && (
                            <img
                              src="/images/brand/verified-badge.webp"
                              alt="RushLine Verified"
                              className="w-5 h-6 object-contain absolute -bottom-1 -right-1 drop-shadow"
                              loading="lazy"
                            />
                          )}
                        </div>

                        <div className="min-w-0">
                          <p className="text-base font-bold text-[#0A192F] truncate group-hover:text-[#007A99] transition-colors">
                            {displayName}
                          </p>
                          <p className="text-sm font-medium text-[#475569] truncate mt-0.5">
                            {displayPos}
                            {gradShort ? (
                              <>
                                {' '}• <span className="font-metric tabular-nums">&apos;{gradShort}</span>
                              </>
                            ) : null}
                          </p>
                        </div>
                      </div>

                      {showScore ? (
                        <div className="shrink-0 text-right bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-3 py-1.5">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                            Score
                          </span>
                          <span className="block text-xl font-bold text-[#007A99] font-metric tabular-nums leading-tight">
                            {scoreDisplay}
                          </span>
                        </div>
                      ) : (
                        <div className="shrink-0 text-right bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-2.5 py-1.5 max-w-[130px]">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-[#0A192F] leading-tight">
                            {verified ? 'Baseline Recorded' : getHiddenPublicScoreLabel(athlete)}
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT / BELOW: COMPACT NEWS WIRE (STRICTLY 3 ROWS) */}
          <div className="lg:col-span-5 min-w-0">
            <div className="flex items-center justify-between gap-4 mb-6">
              <h3 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-[#0A192F] font-display">
                Live News Wire
              </h3>
              <Link
                to="/leaderboard#live-news-wire"
                data-testid="live-pulse-all-news-link"
                className="inline-flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] transition-colors whitespace-nowrap"
              >
                See All News <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-200/80 overflow-hidden shadow-2xs">
              {newsLoading ? (
                <div className="p-8 text-center">
                  <div className="animate-spin w-6 h-6 border-2 border-[#007A99] border-t-transparent rounded-full mx-auto mb-2.5" />
                  <p className="text-sm font-medium text-[#475569]">Loading latest updates...</p>
                </div>
              ) : topThreeNews.length === 0 ? (
                <div className="p-8 text-center">
                  <Activity size={24} className="mx-auto text-slate-400 mb-2" aria-hidden="true" />
                  <p className="text-sm font-medium text-[#475569]">No approved news articles yet.</p>
                </div>
              ) : (
                topThreeNews.map((news, idx) => {
                  const category = normalizeCompactNewsCategory(news.category);
                  const dateLabel = formatNewsDate(news);
                  const articleUrl = safeHttpUrl(news.link || news.sourceUrl || news.source_url);
                  const newsKey = news.id || news.sourceUrl || news.link || `news-${idx}`;

                  return (
                    <article
                      key={newsKey}
                      data-testid="news-wire-item"
                      className="p-5 hover:bg-[#F8FAFC] transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2.5 mb-2">
                        <span
                          data-testid="news-wire-category"
                          className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md border ${getCompactCategoryStyle(category)}`}
                        >
                          {category}
                        </span>
                        {dateLabel && (
                          <time
                            data-testid="news-wire-date"
                            className="text-xs font-semibold text-[#475569] font-metric tabular-nums"
                          >
                            {dateLabel}
                          </time>
                        )}
                      </div>

                      {articleUrl ? (
                        <a
                          href={articleUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group flex items-start justify-between gap-2.5 text-[15px] font-bold text-[#0A192F] hover:text-[#007A99] leading-snug transition-colors"
                        >
                          <span className="line-clamp-2 min-w-0">{news.title}</span>
                          <ExternalLink
                            size={14}
                            className="shrink-0 mt-1 text-slate-400 group-hover:text-[#007A99] transition-colors"
                            aria-hidden="true"
                          />
                        </a>
                      ) : (
                        <p className="text-[15px] font-bold text-[#0A192F] leading-snug line-clamp-2">
                          {news.title}
                        </p>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
