// src/components/InfoTooltip.jsx
// Accessible, mobile-tap-friendly "?" tooltip with viewport-safe positioning.
import React, { useState, useRef, useEffect, useId } from 'react';
import { HelpCircle } from 'lucide-react';

export const RUSHLINE_SCORE_TOOLTIP =
  'Your overall athleticism rating out of 100 based on timed speed and drill scores.';

export const MAX_SPEED_TOOLTIP =
  "Your top sprint speed—shown for coaches to see, doesn't lower your main score.";

export const UNVERIFIED_METRIC_TOOLTIP =
  'Self-reported for now. Add a clinic code anytime to lock in official laser times.';

export const UNTESTED_METRICS_PROMPT =
  'Self-reported metrics ready — attend a camp to get Verified.';

export const InfoTooltip = ({
  text,
  label = 'More info',
  tone = 'light', // 'light' | 'dark'
  align = 'center', // 'left' | 'center' | 'right'
  placement = 'top', // 'top' | 'bottom'
  testId,
  className = '',
}) => {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const open = pinned || hovered;
  const containerRef = useRef(null);
  const tooltipId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setPinned(false);
        setHovered(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setPinned(false);
        setHovered(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!text) return null;

  const alignClasses =
    align === 'left'
      ? 'left-0'
      : align === 'right'
      ? 'right-0'
      : 'left-1/2 -translate-x-1/2';

  const placementClasses =
    placement === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2';

  const triggerClasses =
    tone === 'dark'
      ? 'text-[#00E5FF]/85 hover:text-[#00E5FF] hover:bg-white/10 focus-visible:ring-[#00E5FF]'
      : 'text-[#007A99] hover:text-[#0A192F] hover:bg-slate-200/70 focus-visible:ring-[#00E5FF]';

  return (
    <span
      ref={containerRef}
      className={`relative inline-flex items-center align-middle ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        data-testid={testId}
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (pinned) {
            setPinned(false);
            setHovered(false);
          } else {
            setPinned(true);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.stopPropagation();
          }
        }}
        className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] -my-3 -mx-2.5 sm:m-0 sm:min-w-0 sm:min-h-0 sm:w-5 sm:h-5 rounded-full transition-colors focus:outline-none focus-visible:ring-2 cursor-pointer shrink-0 ${triggerClasses}`}
      >
        <HelpCircle size={13} aria-hidden="true" />
      </button>

      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className={`absolute ${placementClasses} z-50 w-56 max-w-[calc(100vw-2rem)] rounded-xl bg-[#0A192F] text-white border border-[#00E5FF]/40 px-3 py-2.5 text-[11px] font-medium normal-case tracking-normal leading-relaxed text-left shadow-xl pointer-events-auto ${alignClasses}`}
        >
          {text}
        </span>
      )}
    </span>
  );
};
