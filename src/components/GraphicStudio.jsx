// src/components/GraphicStudio.jsx
import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Download, Upload, Sparkles, Palette, User, Building, QrCode,
  Sliders, Type, Layers, Scissors, ChevronLeft, ChevronRight,
  Check, Loader2, RotateCcw, Image as ImageIcon
} from 'lucide-react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { useApp } from '../context/AppContext';
import { getPlayerProfileUrl, SITE_DISPLAY_DOMAIN } from '../config/site';
import { VERIFIED_BADGE_LABEL } from '../config/verification';

const STEPS = [
  { num: 1, label: 'Details', icon: User },
  { num: 2, label: 'Photo', icon: ImageIcon },
  { num: 3, label: 'Cutout', icon: Scissors },
  { num: 4, label: 'Logo + QR', icon: QrCode },
  { num: 5, label: 'Colors', icon: Palette },
  { num: 6, label: 'Background', icon: Layers },
  { num: 7, label: 'Headline', icon: Type },
  { num: 8, label: 'Polish', icon: Sliders },
];

const TEMPLATES = [
  { id: 'committed', label: 'Committed', kicker: '100% COMMITTED TO', headline: 'COMMITTED' },
  { id: 'offer', label: 'Offer', kicker: 'BLESSED TO RECEIVE AN OFFER FROM', headline: 'OFFERED' },
  { id: 'top_schools', label: 'Top Schools', kicker: 'OFFICIAL RECRUITING UPDATE', headline: 'TOP SCHOOLS' },
  { id: 'profile_pic', label: 'Profile Card', kicker: 'RUSHLINE VERIFIED ATHLETE', headline: 'OFFICIAL PROFILE' },
];

const BACKGROUNDS = [
  { id: 'stadium', label: 'Stadium Spotlight' },
  { id: 'turf', label: 'Turf & Yard Lines' },
  { id: 'slash', label: 'Diagonal Slash' },
  { id: 'grid', label: 'Pro Halftone Grid' },
  { id: 'carbon', label: 'Carbon Dark' },
  { id: 'light_lab', label: 'Clean Light Lab' },
];

const COLOR_PRESETS = [
  { name: 'RushLine Navy', primary: '#0A192F', secondary: '#00E5FF' },
  { name: 'Turf Cyan', primary: '#132F4C', secondary: '#00E5FF' },
  { name: 'Crimson', primary: '#b91c1c', secondary: '#facc15' },
  { name: 'Navy Gold', primary: '#1e3a8a', secondary: '#eab308' },
  { name: 'Forest', primary: '#15803d', secondary: '#ffffff' },
  { name: 'Orange Black', primary: '#ea580c', secondary: '#f8fafc' },
  { name: 'Electric Ice', primary: '#007A99', secondary: '#ffffff' },
  { name: 'Stealth', primary: '#0A192F', secondary: '#B8C4D0' },
];

export const GraphicStudio = ({ player = {}, colleges = [] }) => {
  const canvasRef = useRef(null);
  const [step, setStep] = useState(1);
  const { app } = useApp();
  // Step 1: Athlete Details
  const [athleteName, setAthleteName] = useState(player?.name || '');
  const [positionText, setPositionText] = useState(
    [player?.primaryPos, player?.secondaryPos].filter(Boolean).join(' / ') || 'ATH'
  );
  const [gradYear, setGradYear] = useState(player?.gradYear ? String(player.gradYear) : '');
  const [stateCode, setStateCode] = useState((player?.state || 'NJ').toUpperCase());
  const [schoolName, setSchoolName] = useState('');
  const [showDnaScore, setShowDnaScore] = useState(true);

  // Step 2 & 3: Photo & AI Background Removal
  const [photoMode, setPhotoMode] = useState(player?.avatar ? 'profile' : 'upload');
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState(null);
  const [cutoutPhotoUrl, setCutoutPhotoUrl] = useState(null);
  const [useCutout, setUseCutout] = useState(false);
  const [removingBg, setRemovingBg] = useState(false);
  const [bgRemoveError, setBgRemoveError] = useState('');
  const [loadedImg, setLoadedImg] = useState(null);
  const [photoCorsWarning, setPhotoCorsWarning] = useState(false);

  // Step 4: School/Team Logo + QR Code
  const [logoUrl, setLogoUrl] = useState(null);
  const [loadedLogo, setLoadedLogo] = useState(null);
  const [showQr, setShowQr] = useState(true);
  const [loadedQr, setLoadedQr] = useState(null);

  // Step 5 & 6: Colors & Background
  const [primaryColor, setPrimaryColor] = useState('#0A192F');
  const [secondaryColor, setSecondaryColor] = useState('#00E5FF');
  const [bgStyle, setBgStyle] = useState('stadium');

  // Step 7: Headline Customization
  const [templateId, setTemplateId] = useState('committed');
  const [kickerText, setKickerText] = useState('100% COMMITTED TO');
  const [headlineText, setHeadlineText] = useState('COMMITTED');

  // Step 8: Adjust & Polish
  const [aspect, setAspect] = useState('portrait'); // 'portrait' | 'square' | 'story'
  const [photoScale, setPhotoScale] = useState(1.0);
  const [photoX, setPhotoX] = useState(0);
  const [photoY, setPhotoY] = useState(0);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(105);
  const [fadeStrength, setFadeStrength] = useState(85);

  const profileUrl = getPlayerProfileUrl(player?.id);

  const schoolOptions = useMemo(() => {
    return [...colleges]
      .map((c) => c.name || c.school || '')
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
  }, [colleges]);

  // Load main athlete photo (or AI cutout) with automatic CORS proxy fallback
useEffect(() => {
  let cancelled = false;
  setPhotoCorsWarning(false);

  const activeSrc =
    useCutout && cutoutPhotoUrl
      ? cutoutPhotoUrl
      : photoMode === 'upload'
      ? uploadedPhotoUrl
      : player?.avatar;

  if (!activeSrc) {
    setLoadedImg(null);
    return;
  }

  const loadImg = (src, allowProxyFallback) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) setLoadedImg(img);
    };
    img.onerror = async () => {
      if (cancelled) return;
      if (allowProxyFallback && /^https?:\/\//i.test(src) && app) {
        try {
          const proxyFn = httpsCallable(getFunctions(app), 'fetchImageAsDataUrl');
          const { data } = await proxyFn({ url: src });
          if (!cancelled && data?.dataUrl) {
            loadImg(data.dataUrl, false);
            return;
          }
        } catch (err) {
          console.warn('Image proxy fallback failed:', err);
        }
      }
      setLoadedImg(null);
      if (photoMode === 'profile') setPhotoCorsWarning(true);
    };
    img.src = src;
  };

  loadImg(activeSrc, true);
  return () => { cancelled = true; };
}, [photoMode, uploadedPhotoUrl, cutoutPhotoUrl, useCutout, player?.avatar, app]);

  // Load uploaded school/club logo
  useEffect(() => {
    if (!logoUrl) {
      setLoadedLogo(null);
      return;
    }
    const img = new Image();
    img.onload = () => setLoadedLogo(img);
    img.src = logoUrl;
  }, [logoUrl]);

  // Load scannable QR code for athlete's verified profile
  useEffect(() => {
    if (!showQr) {
      setLoadedQr(null);
      return;
    }
    const qr = new Image();
    qr.crossOrigin = 'anonymous';
    qr.onload = () => setLoadedQr(qr);
    qr.onerror = () => setLoadedQr(null);
    qr.src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=6&data=${encodeURIComponent(profileUrl)}`;
  }, [showQr, profileUrl]);

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setUploadedPhotoUrl(reader.result);
      setCutoutPhotoUrl(null);
      setUseCutout(false);
      setPhotoMode('upload');
    };
    reader.readAsDataURL(file);
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setLogoUrl(reader.result);
    reader.readAsDataURL(file);
  };

  const handleRemoveBackground = async () => {
    const sourceSrc = photoMode === 'upload' ? uploadedPhotoUrl : player?.avatar;
    if (!sourceSrc) {
      setBgRemoveError('Upload or select a photo in Step 2 first.');
      return;
    }
    setRemovingBg(true);
    setBgRemoveError('');
    try {
      let imageInput = sourceSrc;

      // 1. If using a remote profile pic URL, fetch it via your CORS-safe proxy first
      if (/^https?:\/\//i.test(sourceSrc) && app) {
        const proxyFn = httpsCallable(getFunctions(app), 'fetchImageAsDataUrl');
        const { data } = await proxyFn({ url: sourceSrc });
        if (data?.dataUrl) {
          imageInput = data.dataUrl;
        }
      }

      // 2. Convert data URL to a Blob for reliable processing
      if (typeof imageInput === 'string' && imageInput.startsWith('data:')) {
        const res = await fetch(imageInput);
        imageInput = await res.blob();
      }

      const { removeBackground } = await import('@imgly/background-removal');
      const resultBlob = await removeBackground(imageInput);
      const url = URL.createObjectURL(resultBlob);
      setCutoutPhotoUrl(url);
      setUseCutout(true);
    } catch (err) {
      console.error('Background removal error:', err);
      setBgRemoveError(`Background removal failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setRemovingBg(false);
    }
  };

  const applyTemplate = (t) => {
    setTemplateId(t.id);
    setKickerText(t.kicker);
    setHeadlineText(t.headline);
  };

  const resetAdjustments = () => {
    setPhotoScale(1.0);
    setPhotoX(0);
    setPhotoY(0);
    setBrightness(100);
    setContrast(105);
    setFadeStrength(85);
  };

  // --- MAIN HD CANVAS RENDERER ---
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const W = 1080;
    const H = aspect === 'story' ? 1920 : aspect === 'portrait' ? 1350 : 1080;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const isLight = bgStyle === 'light_lab';

    // 1. BACKGROUND LAYER
    if (isLight) {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, '#e2e8f0');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    } else {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#020617');
      g.addColorStop(0.55, '#0f172a');
      g.addColorStop(1, '#020617');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // Background Pattern / Style
    if (bgStyle === 'stadium') {
      const glow1 = ctx.createRadialGradient(W * 0.2, H * 0.15, 20, W * 0.2, H * 0.15, W * 0.85);
      glow1.addColorStop(0, `${primaryColor}66`);
      glow1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow1;
      ctx.fillRect(0, 0, W, H);

      const glow2 = ctx.createRadialGradient(W * 0.85, H * 0.5, 20, W * 0.85, H * 0.5, W * 0.75);
      glow2.addColorStop(0, `${secondaryColor}44`);
      glow2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow2;
      ctx.fillRect(0, 0, W, H);
    } else if (bgStyle === 'turf') {
      ctx.fillStyle = '#064e3b';
      ctx.fillRect(0, 0, W, H);
      const turfGrad = ctx.createLinearGradient(0, 0, 0, H);
      turfGrad.addColorStop(0, 'rgba(2,6,23,0.75)');
      turfGrad.addColorStop(0.5, 'rgba(6,78,59,0.2)');
      turfGrad.addColorStop(1, 'rgba(2,6,23,0.92)');
      ctx.fillStyle = turfGrad;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 4;
      for (let y = 160; y < H; y += 140) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
    } else if (bgStyle === 'slash') {
      ctx.save();
      ctx.fillStyle = `${primaryColor}33`;
      ctx.beginPath();
      ctx.moveTo(W * 0.35, 0);
      ctx.lineTo(W, 0);
      ctx.lineTo(W * 0.65, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = `${secondaryColor}28`;
      ctx.beginPath();
      ctx.moveTo(W * 0.72, 0);
      ctx.lineTo(W * 0.88, 0);
      ctx.lineTo(W * 0.52, H);
      ctx.lineTo(W * 0.36, H);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (bgStyle === 'grid') {
      ctx.fillStyle = `${primaryColor}25`;
      for (let x = 24; x < W; x += 36) {
        for (let y = 24; y < H; y += 36) {
          ctx.beginPath();
          ctx.arc(x, y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (bgStyle === 'light_lab') {
      ctx.strokeStyle = 'rgba(15,23,42,0.05)';
      ctx.lineWidth = 2;
      for (let x = 0; x < W; x += 60) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      }
      for (let y = 0; y < H; y += 60) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }
    }

    // Watermark Giant Headline behind cutout for Pro Look
    if (useCutout && loadedImg && headlineText) {
      ctx.save();
      ctx.fillStyle = isLight ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.05)';
      ctx.font = '800 220px "Barlow Condensed", "Chakra Petch", "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(headlineText.toUpperCase(), W / 2, H * 0.36, W * 0.96);
      ctx.restore();
    }

    // 2. ATHLETE PHOTO LAYER (With Zoom, Pan, Brightness, Contrast)
    if (loadedImg) {
      const imgRatio = loadedImg.width / loadedImg.height;
      const canvasRatio = W / H;
      let baseW, baseH;

      if (useCutout) {
        // Fit cutout nicely inside frame
        baseH = H * 0.78;
        baseW = baseH * imgRatio;
        if (baseW > W * 0.95) {
          baseW = W * 0.95;
          baseH = baseW / imgRatio;
        }
      } else if (imgRatio > canvasRatio) {
        baseH = H;
        baseW = H * imgRatio;
      } else {
        baseW = W;
        baseH = W / imgRatio;
      }

      const drawW = baseW * photoScale;
      const drawH = baseH * photoScale;
      const offsetX = (W - drawW) / 2 + photoX;
      const offsetY = useCutout
        ? H * 0.14 + (baseH - drawH) / 2 + photoY
        : Math.min(0, (H - drawH) * 0.2) + photoY;

      ctx.save();
      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
      ctx.drawImage(loadedImg, offsetX, offsetY, drawW, drawH);
      ctx.filter = 'none';
      ctx.restore();
    }

    // 3. CINEMATIC BOTTOM & TOP FADE FOR READABILITY
    const alpha = Math.max(0, Math.min(1, fadeStrength / 100));
    const fadeColor = isLight ? '255, 255, 255' : '2, 6, 23';

    const bottomFade = ctx.createLinearGradient(0, H * 0.45, 0, H);
    bottomFade.addColorStop(0, `rgba(${fadeColor}, 0)`);
    bottomFade.addColorStop(0.5, `rgba(${fadeColor}, ${alpha * 0.78})`);
    bottomFade.addColorStop(1, `rgba(${fadeColor}, ${Math.min(0.98, alpha + 0.12)})`);
    ctx.fillStyle = bottomFade;
    ctx.fillRect(0, H * 0.45, W, H * 0.55);

    // 4. TOP ACCENT BAR
    const barGrad = ctx.createLinearGradient(0, 0, W, 0);
    barGrad.addColorStop(0, primaryColor);
    barGrad.addColorStop(1, secondaryColor);
    ctx.fillStyle = barGrad;
    ctx.fillRect(0, 0, W, 18);

    // 5. TOP-LEFT: VERIFIED BADGE + OPTIONAL SCHOOL LOGO
    ctx.save();
    const badgeLabel = `RUSHLINE RATINGS • ${VERIFIED_BADGE_LABEL.toUpperCase()}`;
    ctx.font = '800 20px "Inter", system-ui, sans-serif';
    const badgeTextWidth = ctx.measureText(badgeLabel).width;
    const badgePillWidth = Math.ceil(badgeTextWidth + 92);

    ctx.fillStyle = isLight ? 'rgba(11, 22, 44, 0.94)' : 'rgba(11, 22, 44, 0.88)';
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(56, 56, badgePillWidth, 62, 31);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#00E5FF';
    ctx.beginPath();
    ctx.arc(90, 87, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeLabel, 114, 88);
    ctx.restore();

    if (loadedLogo) {
      ctx.save();
      const maxLogo = 135;
      const lr = loadedLogo.width / loadedLogo.height;
      const lw = lr >= 1 ? maxLogo : maxLogo * lr;
      const lh = lr >= 1 ? maxLogo / lr : maxLogo;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.roundRect(56, 138, lw + 28, lh + 28, 22);
      ctx.fill();
      ctx.drawImage(loadedLogo, 70, 152, lw, lh);
      ctx.restore();
    }

    // 6. TOP-RIGHT: RUSHLINE SCORE BADGE
    if (showDnaScore && Number(player?.dnaScore) > 0) {
      ctx.save();
      ctx.fillStyle = isLight ? '#0A192F' : 'rgba(255, 255, 255, 0.96)';
      ctx.beginPath();
      ctx.roundRect(W - 246, 48, 190, 118, 22);
      ctx.fill();

      ctx.fillStyle = isLight ? '#94a3b8' : '#64748b';
      ctx.font = '800 16px "Inter", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('RUSHLINE SCORE', W - 151, 80);

      ctx.fillStyle = secondaryColor;
      ctx.font = '800 54px "Barlow Condensed", "Chakra Petch", "Inter", sans-serif';
      ctx.fillText(String(player.dnaScore), W - 151, 134);
      ctx.restore();
    }

    // 7. BOTTOM-RIGHT: SCANNABLE QR CODE
    const textMaxWidth = showQr && loadedQr ? W - 320 : W - 128;
    if (showQr && loadedQr) {
      ctx.save();
      const qrBoxSize = 186;
      const qrX = W - qrBoxSize - 56;
      const qrY = H - qrBoxSize - 82;

      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.roundRect(qrX, qrY, qrBoxSize, qrBoxSize + 30, 20);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.drawImage(loadedQr, qrX + 14, qrY + 14, qrBoxSize - 28, qrBoxSize - 28);

      ctx.fillStyle = '#0A192F';
      ctx.font = '800 14px "Inter", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SCAN RUSHLINE PROFILE', qrX + qrBoxSize / 2, qrY + qrBoxSize + 15);
      ctx.restore();
    }

    // 8. BOTTOM-LEFT TYPOGRAPHY STACK
    const padX = 64;
    let cursorY = H - 84;
    const textMain = isLight ? '#0f172a' : '#ffffff';
    const textMuted = isLight ? '#475569' : '#cbd5e1';

    // Meta Line
    const metaLine = [
      positionText || 'ATH',
      gradYear ? `CLASS OF ${gradYear}` : '',
      stateCode || '',
    ]
      .filter(Boolean)
      .join('  •  ');

    ctx.fillStyle = textMuted;
    ctx.font = '700 26px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(metaLine, padX, cursorY, textMaxWidth);

    // Athlete Name
    cursorY -= 50;
    ctx.fillStyle = textMain;
    ctx.font = '800 80px "Barlow Condensed", "Chakra Petch", "Inter", sans-serif';
    ctx.fillText((athleteName || 'ATHLETE NAME').toUpperCase(), padX, cursorY, textMaxWidth);

    // Accent Divider
    cursorY -= 96;
    ctx.fillStyle = primaryColor;
    ctx.fillRect(padX, cursorY, 140, 10);

    // School / Team Name
    const displaySchool =
      schoolName || (templateId === 'profile_pic' ? player?.dnaTeam || 'RUSHLINE RATINGS' : '');
    if (displaySchool) {
      cursorY -= 30;
      ctx.fillStyle = textMain;
      ctx.font = '800 58px "Barlow Condensed", "Chakra Petch", "Inter", sans-serif';
      ctx.fillText(displaySchool.toUpperCase(), padX, cursorY, textMaxWidth);
    }

    // Main Headline
    if (headlineText) {
      cursorY -= 72;
      ctx.fillStyle = primaryColor;
      ctx.font = '800 116px "Barlow Condensed", "Chakra Petch", "Inter", sans-serif';
      ctx.fillText(headlineText.toUpperCase(), padX, cursorY, textMaxWidth);
    }

    // Kicker Line
    if (kickerText) {
      cursorY -= 104;
      ctx.fillStyle = textMuted;
      ctx.font = '800 25px "Inter", system-ui, sans-serif';
      ctx.fillText(kickerText.toUpperCase(), padX, cursorY, textMaxWidth);
    }

    // Footer URL
    ctx.fillStyle = isLight ? 'rgba(15,23,42,0.45)' : 'rgba(255,255,255,0.48)';
    ctx.font = '700 19px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${SITE_DISPLAY_DOMAIN.replace(/^www\./, '')}  •  POWERED BY DNA ATHLETICS`, padX, H - 34);
  }, [
    aspect, bgStyle, primaryColor, secondaryColor, loadedImg, loadedLogo, loadedQr,
    useCutout, photoScale, photoX, photoY, brightness, contrast, fadeStrength,
    athleteName, positionText, gradYear, stateCode, schoolName, showDnaScore,
    showQr, templateId, kickerText, headlineText, player
  ]);

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const link = document.createElement('a');
      const safeName = (athleteName || 'athlete').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      link.download = `dna-${templateId}-${safeName}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch {
      setPhotoCorsWarning(true);
    }
  };

  return (
    <div className="w-full max-w-full overflow-hidden bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-8 shadow-sm">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-6 mb-6 border-b border-slate-100">
        <div className="min-w-0 flex-1">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#007A99]">
            <Sparkles size={13} className="shrink-0" /> 8-Step Pro Graphic Studio
          </span>
          <h2 className="text-xl sm:text-3xl font-extrabold uppercase tracking-tight text-slate-900 font-display mt-0.5 break-words">
            Build Pro Commitment, Offer &amp; Profile Graphics
          </h2>
        </div>

        <button
          type="button"
          onClick={handleDownload}
          className="px-5 py-3 rounded-xl text-xs font-extrabold uppercase tracking-wider text-white flex items-center gap-2 hover:opacity-95 transition-opacity shadow-sm shrink-0"
          style={{ background: 'linear-gradient(135deg, #0A192F 0%, #132F4C 100%)' }}
        >
          <Download size={15} /> Download HD PNG
        </button>
      </div>

      {/* 8-STEP PROGRESS BAR */}
      <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 mb-8 w-full max-w-full">
        {STEPS.map((s) => {
          const Icon = s.icon;
          const isActive = step === s.num;
          const isDone = step > s.num;
          return (
            <button
              key={s.num}
              type="button"
              onClick={() => setStep(s.num)}
              className={`min-w-0 overflow-hidden px-1.5 py-2 sm:p-2.5 rounded-xl border text-center transition-all flex flex-col items-center gap-1 ${
                isActive
                  ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                  : isDone
                  ? 'bg-slate-100 text-[#007A99] border-[#B8C4D0] hover:bg-slate-100'
                  : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Icon size={14} className="shrink-0" />
              <span className="w-full truncate text-[9px] sm:text-[10px] font-extrabold uppercase tracking-tight sm:tracking-wider leading-none">
                {s.num}. {s.label}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT: ACTIVE STEP CONTROLS */}
        <div className="lg:col-span-5 min-w-0 w-full max-w-full overflow-hidden bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5">
          {/* STEP 1: DETAILS */}
          {step === 1 && (
            <div className="space-y-4">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
                Step 1: Add Your Details
              </h3>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Athlete Name</label>
                <input type="text" value={athleteName} onChange={(e) => setAthleteName(e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold" />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Position</label>
                  <input type="text" value={positionText} onChange={(e) => setPositionText(e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Class</label>
                  <input type="text" placeholder="2028" value={gradYear} onChange={(e) => setGradYear(e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">State</label>
                  <input type="text" maxLength={2} value={stateCode} onChange={(e) => setStateCode(e.target.value.toUpperCase())} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold uppercase" />
                </div>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1 mb-1">
                  <Building size={11} /> College / Team Name
                </label>
                <input
                  type="text"
                  list="dna-studio-colleges"
                  placeholder="Search 320+ colleges or type team..."
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold"
                />
                <datalist id="dna-studio-colleges">
                  {schoolOptions.map((n) => <option key={n} value={n} />)}
                </datalist>
              </div>
              <label className="flex items-center gap-2.5 cursor-pointer text-xs font-bold text-slate-700 pt-1">
                <input type="checkbox" checked={showDnaScore} onChange={(e) => setShowDnaScore(e.target.checked)} className="w-4 h-4 rounded border-slate-300 text-[#007A99]" />
                Stamp RushLine Verified Score Badge ({player?.dnaScore || '0.0'})
              </label>
            </div>
          )}

          {/* STEP 2: ADD PHOTO */}
          {step === 2 && (
            <div className="space-y-4">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
                Step 2: Add Your Photo
              </h3>
              <p className="text-xs text-slate-500">
                Use your existing profile picture or upload a crisp action shot from your phone or computer.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => { setPhotoMode('profile'); setUseCutout(false); }}
                  disabled={!player?.avatar}
                  className={`py-3 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 ${
                    photoMode === 'profile' ? 'bg-slate-100 text-[#007A99] border-[#007A99]' : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  <User size={15} /> Profile Pic
                </button>
                <label className="cursor-pointer py-3 px-3 rounded-xl text-xs font-bold border bg-slate-900 hover:bg-[#132F4C] text-white border-slate-900 flex items-center justify-center gap-1.5 transition-all">
                  <Upload size={15} /> Upload Photo
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                </label>
              </div>
              {photoCorsWarning && (
                <p className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                  Remote profile photo blocked by browser CORS—click <strong>Upload Photo</strong> to select the image from your device for 1-click export.
                </p>
              )}
            </div>
          )}

          {/* STEP 3: REMOVE BACKGROUND */}
          {step === 3 && (
            <div className="space-y-4">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
                Step 3: Remove the Background
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Cut out the athlete automatically so your custom stadium or turf background pops behind her.
              </p>
              <button
                type="button"
                onClick={handleRemoveBackground}
                disabled={removingBg}
                className="w-full py-3.5 px-4 rounded-xl text-xs font-extrabold uppercase tracking-wider text-white bg-slate-900 hover:bg-[#132F4C] disabled:bg-slate-400 flex items-center justify-center gap-2 transition-colors"
              >
                {removingBg ? (
                  <><Loader2 size={15} className="animate-spin" /> Removing Background (10–20s first time)...</>
                ) : (
                  <><Scissors size={15} /> Auto-Remove Background (AI)</>
                )}
              </button>

              {cutoutPhotoUrl && (
                <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <span className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                    <Check size={14} /> Cutout Ready
                  </span>
                  <button
                    type="button"
                    onClick={() => setUseCutout((prev) => !prev)}
                    className="text-[11px] font-bold text-emerald-700 underline"
                  >
                    {useCutout ? 'Show Original Photo' : 'Use Cutout'}
                  </button>
                </div>
              )}

              {bgRemoveError && (
                <p className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                  {bgRemoveError}
                </p>
              )}
            </div>
          )}

          {/* STEP 4: LOGO + QR */}
          {step === 4 && (
            <div className="space-y-4">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
                Step 4: Add Your Logo + QR
              </h3>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-2">
                  College or Team Logo (PNG / JPG)
                </label>
                <div className="flex items-center gap-2.5">
                  <label className="flex-1 cursor-pointer py-3 px-4 rounded-xl text-xs font-bold border bg-white hover:bg-slate-100 text-slate-800 border-slate-200 flex items-center justify-center gap-2 transition-colors">
                    <Upload size={14} className="text-[#007A99]" /> {logoUrl ? 'Change Logo' : 'Upload School / Club Logo'}
                    <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                  </label>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoUrl(null)}
                      className="px-3 py-3 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold border border-rose-200"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <label className="flex items-center justify-between cursor-pointer">
                  <div>
                    <span className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                      <QrCode size={14} className="text-[#007A99]" /> Scannable DNA Profile QR Code
                    </span>
                    <span className="text-[11px] text-slate-500 block mt-0.5">
                      Coaches scan to open her verified metrics &amp; film.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={showQr}
                    onChange={(e) => setShowQr(e.target.checked)}
                    className="w-5 h-5 rounded border-slate-300 text-[#007A99]"
                  />
                </label>
              </div>
            </div>
          )}

          {/* STEP 5: COLORS */}
          {step === 5 && (
            <div className="space-y-4">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
                Step 5: Choose Your Colors
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {COLOR_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => { setPrimaryColor(p.primary); setSecondaryColor(p.secondary); }}
                    className="flex items-center gap-2.5 bg-white border border-slate-200 hover:border-slate-400 rounded-xl p-2.5 text-left transition-colors"
                  >
                    <span className="flex -space-x-1.5 shrink-0">
                      <span className="w-5 h-5 rounded-full border border-white shadow-2xs" style={{ backgroundColor: p.primary }} />
                      <span className="w-5 h-5 rounded-full border border-white shadow-2xs" style={{ backgroundColor: p.secondary }} />
                    </span>
                    <span className="text-xs font-bold text-slate-800 truncate">{p.name}</span>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Primary Color</label>
                  <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="w-full h-10 rounded-lg cursor-pointer bg-white border border-slate-200 p-1" />
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Secondary Color</label>
                  <input type="color" value={secondaryColor} onChange={(e) => setSecondaryColor(e.target.value)} className="w-full h-10 rounded-lg cursor-pointer bg-white border border-slate-200 p-1" />
                </div>
              </div>
            </div>
          )}

          {/* STEP 6: BACKGROUND */}
          {step === 6 && (
            <div className="space-y-4">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
                Step 6: Pick Your Background
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                {BACKGROUNDS.map((bg) => (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => setBgStyle(bg.id)}
                    className={`py-3 px-3 rounded-xl text-xs font-extrabold uppercase tracking-wider border transition-all ${
                      bgStyle === bg.id
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {bg.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* STEP 7: HEADLINE */}
          {step === 7 && (
            <div className="space-y-4">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
                Step 7: Customize Your Headline
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => applyTemplate(t)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-extrabold uppercase tracking-wider border transition-all ${
                      templateId === t.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Top Kicker Text</label>
                <input type="text" value={kickerText} onChange={(e) => setKickerText(e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold" />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">Big Headline</label>
                <input type="text" value={headlineText} onChange={(e) => setHeadlineText(e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-extrabold uppercase" />
              </div>
            </div>
          )}

          {/* STEP 8: ADJUST & POLISH */}
          {step === 8 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
                  Step 8: Adjust &amp; Polish
                </h3>
                <button type="button" onClick={resetAdjustments} className="text-[11px] font-bold text-[#007A99] flex items-center gap-1 hover:underline">
                  <RotateCcw size={12} /> Reset
                </button>
              </div>

              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1.5">Format Size</label>
                <div className="grid grid-cols-3 gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
                  {[
                    { id: 'portrait', label: 'IG 4:5' },
                    { id: 'square', label: 'Square 1:1' },
                    { id: 'story', label: 'Story 9:16' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setAspect(f.id)}
                      className={`py-2 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-colors ${
                        aspect === f.id ? 'bg-slate-900 text-white' : 'text-slate-600'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <div>
                  <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
                    <span>Photo Zoom</span><span>{Math.round(photoScale * 100)}%</span>
                  </div>
                  <input type="range" min="0.6" max="2.0" step="0.05" value={photoScale} onChange={(e) => setPhotoScale(Number(e.target.value))} className="w-full accent-[#007A99]" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
                      <span>Move Left/Right</span><span>{photoX}</span>
                    </div>
                    <input type="range" min="-300" max="300" step="10" value={photoX} onChange={(e) => setPhotoX(Number(e.target.value))} className="w-full accent-[#007A99]" />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
                      <span>Move Up/Down</span><span>{photoY}</span>
                    </div>
                    <input type="range" min="-300" max="300" step="10" value={photoY} onChange={(e) => setPhotoY(Number(e.target.value))} className="w-full accent-[#007A99]" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
                      <span>Brightness</span><span>{brightness}%</span>
                    </div>
                    <input type="range" min="70" max="135" step="5" value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="w-full accent-[#007A99]" />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
                      <span>Contrast</span><span>{contrast}%</span>
                    </div>
                    <input type="range" min="80" max="140" step="5" value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-full accent-[#007A99]" />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
                    <span>Bottom Readability Fade</span><span>{fadeStrength}%</span>
                  </div>
                  <input type="range" min="0" max="100" step="5" value={fadeStrength} onChange={(e) => setFadeStrength(Number(e.target.value))} className="w-full accent-[#007A99]" />
                </div>
              </div>
            </div>
          )}

          {/* STEP NAVIGATION FOOTER */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              disabled={step === 1}
              className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 disabled:opacity-40 flex items-center gap-1"
            >
              <ChevronLeft size={14} /> Back
            </button>

            {step < 8 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(8, s + 1))}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-[#132F4C] text-white text-xs font-extrabold uppercase tracking-wider flex items-center gap-1 transition-colors"
              >
                Next Step <ChevronRight size={14} />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleDownload}
                className="px-5 py-2.5 rounded-xl text-white text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 shadow-sm"
                style={{ background: 'linear-gradient(135deg, #0A192F 0%, #132F4C 100%)' }}
              >
                <Download size={14} /> Download PNG
              </button>
            )}
          </div>
        </div>

        {/* RIGHT: STICKY LIVE HD PREVIEW */}
        <div className="lg:col-span-7 min-w-0 w-full flex flex-col items-center lg:sticky lg:top-24">
          <div className="w-full max-w-[440px] bg-slate-950 rounded-2xl overflow-hidden shadow-xl border border-slate-200">
            <canvas ref={canvasRef} className="w-full h-auto block" />
          </div>
          <p className="text-[11px] font-semibold text-slate-400 mt-3">
            Live HD Preview • Exports at {aspect === 'story' ? '1080×1920' : aspect === 'portrait' ? '1080×1350' : '1080×1080'} PNG
          </p>
        </div>
      </div>
    </div>
  );
};