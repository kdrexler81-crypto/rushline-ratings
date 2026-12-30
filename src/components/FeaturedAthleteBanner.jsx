// src/components/FeaturedAthleteBanner.jsx
import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, ArrowRight, Trophy, GraduationCap, MapPin } from 'lucide-react';
import { isAthleteVerified, getVerifiedEventAttribution } from '../config/verification';
import {
  getResolvedRushLineScore,
  formatResolvedRushLineScore,
} from '../utils/ratingBenchmarks';
import {
  resolvePublicScoreVisibility,
  getHiddenPublicScoreLabel,
} from '../utils/scoreVisibility';
import { VerificationBadge } from './VerificationBadge';
import { AthleteAvatar } from './AthleteAvatar';

export const FeaturedAthleteBanner = ({ players = [], onSelect, canBypassPublicScore = false }) => {
  const navigate = useNavigate();

  // Pull ALL visible athletes tagged as featured (sorted by highest RushLine Score)
  const featuredPlayers = useMemo(() => {
    return players
      .filter((p) => p.isHidden !== true && Boolean(p.isFeatured || p.featured))
      .sort((a, b) => (getResolvedRushLineScore(b) ?? 0) - (getResolvedRushLineScore(a) ?? 0));
  }, [players]);

  if (featuredPlayers.length === 0) return null;

  const isMultiple = featuredPlayers.length > 1;

  return (
    <section className="max-w-[1600px] mx-auto px-4 sm:px-6 pt-10 sm:pt-12 pb-6">
      {/* Section Header */}
      <div className="mb-6">
        <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#007A99] flex items-center gap-1.5">
          <Sparkles size={14} /> {isMultiple ? 'Players of the Week' : 'Player of the Week'}
        </span>
        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-[#0A192F] font-display uppercase mt-1.5">
          {isMultiple ? 'Featured Athletes' : 'Featured Athlete'}
        </h2>
      </div>

      {/* Vertical Portrait Tile Grid (Always stays vertical, up to 4 across on desktop) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 md:gap-8">
        {featuredPlayers.map((player) => (
          <div
            key={player.id}
            onClick={() => (onSelect ? onSelect(player) : navigate(`/player/${player.id}`))}
            className="cursor-pointer group bg-white border border-slate-200/80 hover:border-[#007A99]/60 hover:shadow-xl rounded-2xl overflow-hidden transition-all duration-300 flex flex-col shadow-xs"
          >
            {/* Large Prominent Portrait Photo */}
            <div className="relative aspect-[4/5] w-full bg-[#0A192F] overflow-hidden">
              <AthleteAvatar
                src={player.avatar || player.photo || player.photoUrl}
                alt={player.name}
                surface="dark"
                sizeClass="w-full h-full"
                shapeClass="rounded-none"
                paddingClass="p-12"
                className="border-0 group-hover:scale-105 transition-transform duration-500"
              />

              {/* Subtle Bottom Gradient for Prominent Name Readability */}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/25 to-transparent" />

              {/* Top-Left: Verified Shield Badge (Verified Only) or Athlete Submitted Pill */}
              <div className="absolute top-2 left-2 z-10">
                {isAthleteVerified(player) ? (
                  <img
                    data-testid="featured-verified-badge"
                    src="/images/brand/verified-badge.webp"
                    alt="RushLine Verified"
                    title={
                      getVerifiedEventAttribution(player)
                        ? `RushLine Verified — ${getVerifiedEventAttribution(player)}`
                        : 'RushLine Verified'
                    }
                    width={644}
                    height={768}
                    loading="eager"
                    className="h-[60px] sm:h-[72px] w-auto object-contain select-none drop-shadow-md"
                  />
                ) : (
                  <VerificationBadge player={player} size="sm" />
                )}
              </div>

              {/* Top-Right: Compact RushLine Score Pill (respects resolvePublicScoreVisibility) */}
              {(() => {
                const effScore = getResolvedRushLineScore(player) ?? 0;
                const showScore =
                  canBypassPublicScore || resolvePublicScoreVisibility(player, effScore);
                if (!showScore) {
                  return (
                    <div className="absolute top-3 right-3 bg-white/95 backdrop-blur-md rounded-xl px-2.5 py-1.5 text-center shadow-sm border border-white max-w-[140px]">
                      <span className="block text-[9px] font-extrabold uppercase tracking-wider text-[#0A192F] leading-tight">
                        {isAthleteVerified(player) ? 'Baseline Recorded' : getHiddenPublicScoreLabel(player)}
                      </span>
                    </div>
                  );
                }
                return (
                  <div className="absolute top-3 right-3 bg-white/95 backdrop-blur-md rounded-xl px-2.5 py-1.5 text-center shadow-sm border border-white">
                    <span className="block text-[8px] font-extrabold uppercase tracking-wider text-slate-500 leading-none">
                      RushLine Score
                    </span>
                    <span className="text-lg font-extrabold text-[#007A99] font-metric leading-tight">
                      {formatResolvedRushLineScore(player, '—')}
                    </span>
                  </div>
                );
              })()}

              {/* Bottom Overlay: Large Prominent Name + Position/Class/State */}
              <div className="absolute bottom-0 inset-x-0 p-4 sm:p-5">
                <h3 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-none font-display drop-shadow-xs group-hover:text-[#00E5FF] transition-colors">
                  {player.name}
                </h3>

                <div className="flex flex-wrap items-center gap-1.5 mt-2.5 text-[11px] font-bold text-slate-200">
                  <span className="inline-flex items-center gap-1 bg-white/15 backdrop-blur-md px-2 py-0.5 rounded-md border border-white/15">
                    <Trophy size={10} className="text-[#00E5FF]" />
                    {player.primaryPos || 'ATH'}
                    {player.secondaryPos ? ` / ${player.secondaryPos}` : ''}
                  </span>
                  <span className="inline-flex items-center gap-1 bg-white/15 backdrop-blur-md px-2 py-0.5 rounded-md border border-white/15 font-metric">
                    <GraduationCap size={10} className="text-slate-300" />
                    &apos;{String(player.gradYear || '').slice(-2) || 'N/A'}
                  </span>
                  <span className="inline-flex items-center gap-1 bg-white/15 backdrop-blur-md px-2 py-0.5 rounded-md border border-white/15">
                    <MapPin size={10} className="text-emerald-300" />
                    {player.state || 'NJ'}
                  </span>
                </div>
              </div>
            </div>

            {/* Clean Bottom Footer: Spotlight Blurb + View Profile */}
            <div className="p-5 sm:p-6 bg-white flex flex-col justify-between gap-4 flex-1">
              <p className="text-sm font-medium text-[#475569] line-clamp-2 leading-relaxed">
                {player.featuredBlurb || player.spotlightNote || 'RushLine Verified Flag Football Prospect'}
              </p>

              <div className="pt-3 border-t border-slate-200/80 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#0A192F] group-hover:text-[#007A99] transition-colors">
                  View Profile
                </span>
                <ArrowRight
                  size={15}
                  className="text-slate-400 group-hover:text-[#007A99] group-hover:translate-x-0.5 transition-all"
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};