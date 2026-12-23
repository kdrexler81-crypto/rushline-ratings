// src/components/hubs/HubScreenshotFrame.jsx
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export const HubScreenshotFrame = ({
  testId,
  label,
  badge,
  src,
  alt,
  caption,
  ctaLabel,
  ctaTo,
  onCtaClick,
  width = 1200,
  height = 750,
  fallbackPreview = null,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const showFallback = !src || imgFailed;
  const hasCta = Boolean(ctaLabel && (ctaTo || onCtaClick));

  return (
    <figure
      data-testid={testId}
      className="w-full max-w-full min-w-0 bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden"
    >
      {/* Minimal light-theme frame header */}
      <div className="bg-[#F8FAFC] border-b border-slate-200/80 px-5 py-3 flex items-center justify-between gap-2 min-w-0">
        <span className="text-xs font-bold uppercase tracking-[0.14em] text-[#0A192F] truncate">
          {label}
        </span>
        {badge && (
          <span className="font-metric text-xs font-bold uppercase tracking-wider text-[#475569] bg-white border border-slate-200/80 px-2.5 py-0.5 rounded-md shrink-0">
            {badge}
          </span>
        )}
      </div>

      {/* Screenshot or coded fallback preview */}
      <div className="bg-white w-full overflow-hidden">
        {showFallback ? (
          fallbackPreview ? (
            <div className="p-6 bg-white">{fallbackPreview}</div>
          ) : (
            <div className="aspect-[16/10] w-full bg-[#F8FAFC] flex items-center justify-center p-6 text-center">
              <p className="text-sm font-semibold text-[#475569]">
                Preview image pending ({label})
              </p>
            </div>
          )
        ) : (
          <div className="w-full aspect-[16/10] bg-[#F8FAFC] border-b border-slate-200/80 overflow-hidden">
            <img
              src={src}
              alt={typeof alt === 'string' ? alt : (label || caption || 'RushLine Ratings platform preview')}
              width={width}
              height={height}
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className="block w-full h-full object-cover object-top"
            />
          </div>
        )}
      </div>

      {(caption || hasCta) && (
        <figcaption className="px-5 py-4 bg-white border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {caption && (
            <span className="text-sm text-[#475569] leading-relaxed min-w-0">
              {caption}
            </span>
          )}
          {hasCta && (
            ctaTo ? (
              <Link
                to={ctaTo}
                className="shrink-0 self-start sm:self-center inline-flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] transition-colors whitespace-nowrap"
              >
                {ctaLabel} <ArrowRight size={14} aria-hidden="true" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={onCtaClick}
                className="shrink-0 self-start sm:self-center inline-flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] transition-colors whitespace-nowrap cursor-pointer"
              >
                {ctaLabel} <ArrowRight size={14} aria-hidden="true" />
              </button>
            )
          )}
        </figcaption>
      )}
    </figure>
  );
};
