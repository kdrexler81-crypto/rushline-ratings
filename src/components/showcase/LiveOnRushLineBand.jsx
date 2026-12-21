// src/components/showcase/LiveOnRushLineBand.jsx
import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ExternalLink, Activity } from 'lucide-react';
import { safeHttpUrl } from '../../utils/safeUrl';
import { formatNewsDate } from '../../utils/newsWire';
import { isAthleteVerified, isPreviewEntryVerified } from '../../config/verification';
import { AthleteAvatar } from '../AthleteAvatar';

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
  isAuthenticated = false,
  athletesLoading = false,
  newsItems = [],
  newsLoading = false,
  onSelectPlayer,
}) => {
  const navigate = useNavigate();

  const topFourAthletes = (Array.isArray(featuredAthletes) ? featuredAthletes : []).slice(0, 4);
  const topThreeNews = (Array.isArray(newsItems) ? newsItems : []).slice(0, 3);

  const handleOpenProfile = (athlete) => {
    if (!athlete?.id) return;
    if (typeof onSelectPlayer === 'function') {
      onSelectPlayer(athlete);
      return;
    }
    navigate(`/player/${athlete.id}`);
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
          {/* LEFT / TOP: FEATURED ATHLETES (2x2 GRID) */}
          <div className="lg:col-span-7 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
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

            {athletesLoading ? (
              <div aria-hidden="true" className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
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
                {topFourAthletes.map((athlete) => {
                  const verified = isAuthenticated
                    ? isAthleteVerified(athlete)
                    : isPreviewEntryVerified(athlete);
                  const displayName = athlete.name || athlete.displayName || 'RushLine Prospect';
                  const displayPos = athlete.primaryPos || athlete.position || 'ATH';
                  const photoSrc = athlete.photoUrl || athlete.avatar || athlete.photo || '';
                  const gradShort = String(athlete.gradYear || '').slice(-2);
                  const rawScore = athlete.dnaScore ?? athlete.overallRating;
                  const scoreDisplay =
                    rawScore !== undefined && rawScore !== null && rawScore !== ''
                      ? Number(rawScore).toFixed(1)
                      : '—';

                  return (
                    <button
                      key={athlete.id}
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

                      <div className="shrink-0 text-right bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-3 py-1.5">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                          Score
                        </span>
                        <span className="block text-xl font-bold text-[#007A99] font-metric tabular-nums leading-tight">
                          {scoreDisplay}
                        </span>
                      </div>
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
                topThreeNews.map((news) => {
                  const category = normalizeCompactNewsCategory(news.category);
                  const dateLabel = formatNewsDate(news);
                  const articleUrl = safeHttpUrl(news.link || news.sourceUrl || news.source_url);

                  return (
                    <article
                      key={news.id}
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
