// src/components/AthleteAvatar.jsx
import React, { useState, useEffect } from 'react';

export const MONOGRAM_LIGHT_SRC = '/images/brand/rl-monogram-light.webp';
export const MONOGRAM_DARK_SRC = '/images/brand/rl-monogram-dark.webp';

const isLegacyPlaceholderUrl = (url) =>
  typeof url === 'string' && /api\.dicebear\.com|ui-avatars\.com/i.test(url);

export const AthleteAvatar = ({
  src,
  alt = '',
  name = '',
  sizeClass = 'w-10 h-10',
  surface = 'light',
  shapeClass = 'rounded-full',
  paddingClass = 'p-1',
  className = '',
  loading = 'lazy',
  onClick,
  keepAltOnFallback = false,
  ...rest
}) => {
  const cleanSrc =
    typeof src === 'string' && src.trim() && !isLegacyPlaceholderUrl(src)
      ? src.trim()
      : '';
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [cleanSrc]);

  const useMonogram = !cleanSrc || failed;
  const monogramSrc = surface === 'dark' ? MONOGRAM_DARK_SRC : MONOGRAM_LIGHT_SRC;
  const isExplicitlyDecorative =
    rest['aria-hidden'] === true || rest['aria-hidden'] === 'true';
  const isDecorativeMonogram = useMonogram && !keepAltOnFallback;
  const isDecorative = isExplicitlyDecorative || isDecorativeMonogram;
  const resolvedAlt = isDecorative
    ? ''
    : useMonogram
      ? (alt || name || 'RushLine Ratings athlete profile placeholder')
      : (alt || name || 'Athlete profile photo');
  const resolvedAriaHidden = isDecorative ? 'true' : rest['aria-hidden'];

  if (useMonogram) {
    const surfaceClasses =
      surface === 'dark'
        ? 'bg-[#0A192F] border border-slate-700/80'
        : 'bg-white border border-slate-200/80';

    return (
      <img
        src={monogramSrc}
        alt={resolvedAlt}
        data-avatar-fallback="monogram"
        onClick={onClick}
        className={`${sizeClass} ${shapeClass} object-contain ${surfaceClasses} ${paddingClass} shrink-0 ${className}`.trim()}
        loading={loading}
        {...rest}
        aria-hidden={resolvedAriaHidden}
      />
    );
  }

  return (
    <img
      src={cleanSrc}
      alt={resolvedAlt}
      onClick={onClick}
      onError={() => setFailed(true)}
      className={`${sizeClass} ${shapeClass} object-cover object-top bg-slate-100 border border-slate-200/80 shrink-0 ${className}`.trim()}
      loading={loading}
      {...rest}
      aria-hidden={resolvedAriaHidden}
    />
  );
};
