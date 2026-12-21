// src/components/TutorialModal.jsx
import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Check,
  Sparkles,
  Search,
  LayoutDashboard,
  MessageSquare,
  Settings,
  Building,
  Shield,
  Trophy,
  Video,
  Compass,
  Eye,
  GraduationCap,
  ArrowRight,
  Heart,
  GitCompare,
  Mail,
  ListChecks,
  Send,
  Flag,
} from 'lucide-react';

const displayFont = { fontFamily: "'Barlow Condensed', 'Chakra Petch', 'Inter', sans-serif" };

const SPOTLIGHT_PADDING = 6;
const TOOLTIP_GAP = 16;
const VIEWPORT_MARGIN = 16;
const TOOLTIP_MAX_WIDTH = 400;

const ROLE_CONFIG = {
  scout: {
    label: 'College Scout Guide',
    title: 'Welcome to the Scout Portal',
    accent: '#007A99',
    ringClass: 'ring-[#00E5FF]',
    softBg: 'bg-slate-50',
    softBorder: 'border-slate-200',
    softText: 'text-[#007A99]',
    badgeBg: 'bg-[#132F4C] text-[#00E5FF] border-[#00E5FF]/40',
    HeaderIcon: Building,
    steps: [
      {
        title: 'Database: Filter Verified Prospects',
        description:
          'Search the national prospect database by name, high school, club, state, position, class, GPA, and verified DNA combine metrics. Batch-add prospects to your board, check Coach Refs, or export filtered results to CSV.',
        tip: 'Use the "Has Film" and "Uncommitted Only" quick toggles to narrow down active targets in seconds.',
        target: '[data-tour="scout-search"]',
        tabToActivate: 'database',
        placement: 'bottom',
        Icon: Search,
      },
      {
        title: 'Inbox: Compliance-Approved Messaging',
        description:
          'Message athletes directly from the Database or Interested tabs. All threads route through our parent-moderated Inbox to keep outreach transparent and NCAA/NAIA compliant.',
        tip: 'Watch for double-check icons in your Inbox to confirm when an athlete has read your approved message.',
        target: '[data-tour="scout-messages"]',
        tabToActivate: 'inbox',
        placement: 'bottom',
        Icon: MessageSquare,
      },
      {
        title: 'Board: Drag-and-Drop & Private Notes',
        description:
          'Organize prospects across High Priority, Interested / Watch, and Pass / Archive columns with drag-and-drop. Add private staff notes directly on any athlete card—visible only to your account.',
        tip: 'Use "Export Board to CSV" to download your custom recruiting columns along with your private staff notes.',
        target: '[data-tour="scout-board"]',
        tabToActivate: 'board',
        placement: 'bottom',
        Icon: LayoutDashboard,
      },
      {
        title: 'Interested: Warm Athlete Leads',
        description:
          'See every prospect who has starred your university on their target college list. Message warm leads directly, watch their highlight film, or move them straight onto your recruiting board.',
        tip: 'The badge count updates live whenever new athletes add your school to their target list.',
        target: '[data-tour="scout-interested"]',
        tabToActivate: 'interested',
        placement: 'bottom',
        Icon: Heart,
      },
      {
        title: 'Compare: Side-by-Side Matrix',
        description:
          'Pick up to 4 prospects from the filterable sidebar to compare RushLine Score, GPA, 40-Yd dash, shuttle, L-drill, speed, jumps, skill percentages, and film head-to-head.',
        tip: 'You can update any athlete\'s recruiting board status right inside the comparison matrix.',
        target: '[data-tour="scout-compare"]',
        tabToActivate: 'compare',
        placement: 'bottom',
        Icon: GitCompare,
      },
      {
        title: 'Claim & Set Team Needs',
        description:
          'Activate your school\'s live green Actively Recruiting badge in the College Directory, post specific class and position needs (e.g., 2027 QB), and share a public recruiting or camp note.',
        tip: 'Keeping your position and grad-year needs up to date helps matching prospects discover your program first.',
        target: '[data-tour="scout-needs"]',
        placement: 'bottom',
        Icon: Flag,
      },
      {
        title: 'Account Settings & CSV Backup',
        description:
          'Visit Account Settings (/account) anytime to update your staff title, division, email notification preferences, password, or download a CSV backup of your recruiting data.',
        tip: 'Click the Tips button beside Account Settings whenever you want to replay this guided tour.',
        target: '[data-tour="scout-settings"]',
        placement: 'bottom',
        Icon: Settings,
        showAccountLink: true,
      },
    ],
  },
  parent: {
    label: 'Parent & Guardian Guide',
    title: 'Welcome to Your Family Dashboard',
    accent: '#059669',
    ringClass: 'ring-[#059669]',
    softBg: 'bg-slate-50',
    softBorder: 'border-slate-200',
    softText: 'text-emerald-700',
    badgeBg: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    HeaderIcon: Shield,
    steps: [
      {
        title: "Review Your Athlete's Profile & Bio Link",
        description:
          "Use Copy Profile Link and View Public Profile right here in your header to inspect your athlete's RushLine Verified measurables, academic GPA, and highlight tape links.",
        tip: 'Pin the verified RushLine profile link to college questionnaires and social bios so coaches see official numbers immediately.',
        target: '[data-tour="family-profile"]',
        placement: 'bottom',
        Icon: Video,
      },
      {
        title: 'Recruiting Radar & Roadmap Progress',
        description:
          "Monitor how many verified .edu college programs have viewed your athlete's profile and track their Recruiting Roadmap milestone completion at a glance.",
        tip: 'Check this Recruiting Radar summary regularly to spot new college programs evaluating your athlete.',
        target: '[data-tour="family-colleges"]',
        placement: 'bottom',
        Icon: GraduationCap,
      },
      {
        title: 'Approve Inbound Scout Messages',
        description:
          'Every incoming message from a verified .edu college coach arrives in this queue first. Approve & Forward to deliver it to your athlete, or Reject & Block with one click.',
        tip: 'Nothing reaches your athlete\'s inbox until you review and approve it for NCAA/NAIA compliance.',
        target: '[data-tour="family-messages"]',
        placement: 'bottom',
        Icon: Shield,
      },
      {
        title: 'Approve Athlete Draft Replies',
        description:
          'Whenever your athlete drafts a reply to a college coach from their Locker Room Inbox, it lands here first so you can review and approve it before it is sent.',
        tip: 'You can either Approve & Send to the college coach or Delete Draft if edits are needed.',
        target: '[data-tour="family-drafts"]',
        placement: 'top',
        Icon: Send,
      },
      {
        title: 'Account Settings & Quick Tips',
        description:
          'Open Account Settings (/account) anytime to update your phone number, mailing address, optional secondary guardian email, notification preferences, or password—and click Tips to replay this tour.',
        tip: 'Need to update contact details or privacy settings? Everything is centralized safely in Account Settings.',
        target: '[data-tour="family-settings"]',
        placement: 'bottom',
        Icon: Settings,
        showAccountLink: true,
      },
    ],
  },
  athlete: {
    label: 'Athlete Locker Room Guide',
    title: 'Welcome to Your Locker Room',
    accent: '#007A99',
    ringClass: 'ring-[#007A99]',
    softBg: 'bg-slate-50',
    softBorder: 'border-slate-200',
    softText: 'text-[#007A99]',
    badgeBg: 'bg-[#0A192F]/15 text-[#00E5FF] border-[#00E5FF]/40',
    HeaderIcon: Trophy,
    steps: [
      {
        title: 'My Profile: Film, GPA & Bio Toolkit',
        description:
          'Manage your RushLine Verified combine metrics, academic GPA, highlight film links, and Social Bio Toolkit so college coaches get a complete recruiting snapshot in seconds.',
        tip: 'Put your top 8–10 plays at the very beginning of your Hudl or YouTube highlight reel.',
        target: '[data-tour="athlete-profile"]',
        tabToActivate: 'profile',
        placement: 'bottom',
        Icon: Video,
      },
      {
        title: 'My Inbox: Coach Threads & Replies',
        description:
          'Read parent-approved messages from verified .edu college coaches and draft replies directly in each school thread. Drafts route to your parent/guardian for quick compliance approval.',
        tip: 'Check your Inbox regularly so you respond promptly when college coaches reach out.',
        target: '[data-tour="athlete-inbox"]',
        tabToActivate: 'inbox',
        placement: 'bottom',
        Icon: Mail,
      },
      {
        title: 'Profile Analytics: Coach Radar & Views',
        description:
          'Track 14-day recruiting momentum and see exactly which verified .edu college programs have viewed your profile—then click "Pitch Coach Back" to send a quick follow-up.',
        tip: 'Coaches who view your profile are already showing interest—a short follow-up email goes a long way.',
        target: '[data-tour="athlete-radar"]',
        tabToActivate: 'analytics',
        placement: 'bottom',
        Icon: Eye,
      },
      {
        title: 'Matches & Directory: Target Colleges',
        description:
          'Discover college programs matched to your RushLine Score, GPA, and region, star your target schools, filter by recruiting questionnaires, and send 1-click intro emails to coaches.',
        tip: 'Starring a college notifies their verified coach on the "Interested" warm-leads list in the Scout Portal.',
        target: '[data-tour="athlete-colleges"]',
        tabToActivate: 'directory',
        placement: 'bottom',
        Icon: Compass,
      },
      {
        title: 'Recruiting Roadmap: Step-by-Step Checklist',
        description:
          'Follow your 4-phase recruiting checklist—from combine verification, GPA, and highlight film to NCAA/NAIA registration, coach outreach, and campus visits.',
        tip: 'Several milestones auto-verify from your RushLine profile, and you can check off manual tasks anytime.',
        target: '[data-tour="athlete-roadmap"]',
        tabToActivate: 'checklist',
        placement: 'bottom',
        Icon: ListChecks,
      },
      {
        title: 'Graphic Studio: Custom Recruiting Graphics',
        description:
          'Create pro-style Committed, Offer, Top Schools, and Official Profile graphics with AI photo background removal, college logos, scannable QR codes, and custom team colors.',
        tip: 'Download your finished graphic to share recruiting updates on Instagram and X/Twitter.',
        target: '[data-tour="athlete-graphics"]',
        tabToActivate: 'graphics',
        placement: 'bottom',
        Icon: Sparkles,
      },
      {
        title: 'Account Settings & Public Visibility',
        description:
          'Head to Account Settings (/account) anytime to toggle your Public Profile Visibility, check your guardian compliance email on file, update email notifications, or change your password.',
        tip: 'You can temporarily hide or re-publish your public leaderboard visibility with a single switch.',
        target: '[data-tour="athlete-settings"]',
        placement: 'bottom',
        Icon: Settings,
        showAccountLink: true,
      },
    ],
  },
};

const normalizeRole = (role) => {
  if (role === 'recruiter' || role === 'scout') return 'scout';
  if (role === 'parent') return 'parent';
  return 'athlete';
};

const getVisibleTargetRect = (selector) => {
  if (!selector || typeof document === 'undefined') return null;
  let el;
  try {
    el = document.querySelector(selector);
  } catch {
    return null;
  }
  if (!el) return null;

  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
    return null;
  }

  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;

  return {
    el,
    rect: {
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      bottom: rect.bottom,
      right: rect.right,
    },
  };
};

const TutorialModalContent = ({ role, onClose, onActivateTab }) => {
  const navigate = useNavigate();
  const tooltipRef = useRef(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const [tooltipHeight, setTooltipHeight] = useState(360);

  const config = ROLE_CONFIG[normalizeRole(role)] || ROLE_CONFIG.athlete;
  const steps = config.steps;
  const totalSteps = steps.length;
  const currentStep = steps[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === totalSteps - 1;

  const HeaderIcon = config.HeaderIcon;
  const StepIcon = currentStep.Icon;

  const measure = useCallback(() => {
    setViewport({
      width: window.innerWidth,
      height: window.innerHeight,
    });

    const found = getVisibleTargetRect(currentStep.target);
    setTargetRect(found ? found.rect : null);

    if (tooltipRef.current) {
      const cardRect = tooltipRef.current.getBoundingClientRect();
      if (cardRect.height > 0) {
        setTooltipHeight(cardRect.height);
      }
    }
  }, [currentStep.target]);

  // Activate tab when step specifies one
  useEffect(() => {
    if (currentStep.tabToActivate && typeof onActivateTab === 'function') {
      onActivateTab(currentStep.tabToActivate);
    }
  }, [currentStep.tabToActivate, onActivateTab]);

  // Scroll target into view and continuously measure on scroll/resize
  useEffect(() => {
    let rafId = null;
    const scheduleMeasure = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };

    const initialFound = getVisibleTargetRect(currentStep.target);
    if (initialFound?.el) {
      initialFound.el.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
        inline: 'nearest',
      });
    }

    scheduleMeasure();
    const timer1 = window.setTimeout(scheduleMeasure, 140);
    const timer2 = window.setTimeout(scheduleMeasure, 340);
    const timer3 = window.setTimeout(scheduleMeasure, 580);

    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('scroll', scheduleMeasure, true);

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleMeasure);
      if (initialFound?.el) resizeObserver.observe(initialFound.el);
      if (tooltipRef.current) resizeObserver.observe(tooltipRef.current);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
      window.clearTimeout(timer3);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure, true);
      if (resizeObserver) resizeObserver.disconnect();
    };
  }, [currentStep.target, stepIndex, measure]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' && stepIndex < totalSteps - 1) {
        setStepIndex((prev) => Math.min(totalSteps - 1, prev + 1));
      } else if (e.key === 'ArrowLeft' && stepIndex > 0) {
        setStepIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, stepIndex, totalSteps]);

  const handleGoToAccount = () => {
    onClose();
    navigate('/account');
  };

  // Compute spotlight and floating tooltip positioning
  const hasSpotlight = Boolean(targetRect);
  const spotTop = hasSpotlight ? targetRect.top - SPOTLIGHT_PADDING : 0;
  const spotLeft = hasSpotlight ? targetRect.left - SPOTLIGHT_PADDING : 0;
  const spotWidth = hasSpotlight ? targetRect.width + SPOTLIGHT_PADDING * 2 : 0;
  const spotHeight = hasSpotlight ? targetRect.height + SPOTLIGHT_PADDING * 2 : 0;
  const spotBottom = spotTop + spotHeight;

  const cardWidth = Math.min(TOOLTIP_MAX_WIDTH, Math.max(280, viewport.width - VIEWPORT_MARGIN * 2));

  let tooltipStyle = undefined;
  let arrowSide = null;
  let arrowLeft = cardWidth / 2;

  if (hasSpotlight) {
    const preferred = currentStep.placement || 'bottom';
    const spaceBelow = viewport.height - spotBottom - TOOLTIP_GAP - VIEWPORT_MARGIN;
    const spaceAbove = spotTop - TOOLTIP_GAP - VIEWPORT_MARGIN;

    let resolvedPlacement = preferred;
    if (preferred === 'bottom' && spaceBelow < tooltipHeight && spaceAbove > spaceBelow) {
      resolvedPlacement = 'top';
    } else if (preferred === 'top' && spaceAbove < tooltipHeight && spaceBelow > spaceAbove) {
      resolvedPlacement = 'bottom';
    }

    const rawTop =
      resolvedPlacement === 'bottom'
        ? spotBottom + TOOLTIP_GAP
        : spotTop - TOOLTIP_GAP - tooltipHeight;

    const minTop = VIEWPORT_MARGIN;
    const maxTop = Math.max(VIEWPORT_MARGIN, viewport.height - tooltipHeight - VIEWPORT_MARGIN);
    const clampedTop = Math.min(Math.max(rawTop, minTop), maxTop);

    const targetCenterX = spotLeft + spotWidth / 2;
    const minLeft = VIEWPORT_MARGIN;
    const maxLeft = Math.max(VIEWPORT_MARGIN, viewport.width - cardWidth - VIEWPORT_MARGIN);
    const clampedLeft = Math.min(Math.max(targetCenterX - cardWidth / 2, minLeft), maxLeft);

    arrowLeft = Math.min(Math.max(targetCenterX - clampedLeft, 28), cardWidth - 28);

    // Show directional arrow when tooltip cleanly sits above or below the spotlight
    if (resolvedPlacement === 'bottom' && clampedTop >= spotBottom + 6) {
      arrowSide = 'top';
    } else if (resolvedPlacement === 'top' && clampedTop + tooltipHeight <= spotTop - 6) {
      arrowSide = 'bottom';
    }

    tooltipStyle = {
      position: 'fixed',
      top: `${clampedTop}px`,
      left: `${clampedLeft}px`,
      width: `${cardWidth}px`,
    };
  }

  const cardContent = (
    <div
      ref={tooltipRef}
      style={tooltipStyle}
      className={`relative z-[70] pointer-events-auto transition-all duration-300 ease-out ${
        hasSpotlight ? '' : 'w-full max-w-[400px]'
      }`}
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-modal-title"
    >
      {/* Directional Arrow Pointer */}
      {arrowSide === 'top' && (
        <div
          aria-hidden="true"
          className="absolute -top-[7px] w-3.5 h-3.5 rotate-45 z-10 pointer-events-none"
          style={{
            left: `${arrowLeft - 7}px`,
            backgroundColor: config.accent,
          }}
        />
      )}
      {arrowSide === 'bottom' && (
        <div
          aria-hidden="true"
          className="absolute -bottom-[7px] w-3.5 h-3.5 rotate-45 bg-slate-50 border-r border-b border-slate-200 z-10 pointer-events-none"
          style={{
            left: `${arrowLeft - 7}px`,
          }}
        />
      )}

      {/* Card Surface */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden">
        {/* Compact Dark Role Header */}
        <div className="bg-slate-900 text-white px-5 py-4 relative border-b border-slate-800">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: `${config.accent}29`, color: '#ffffff' }}
              >
                <HeaderIcon size={18} />
              </div>
              <div>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-widest px-2 py-0.5 rounded-full border ${config.badgeBg}`}
                >
                  <Sparkles size={9} /> {config.label}
                </span>
                <h2
                  id="tutorial-modal-title"
                  className="text-base font-extrabold uppercase tracking-tight mt-1 leading-tight"
                  style={displayFont}
                >
                  {config.title}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close guided tour"
              className="text-slate-400 hover:text-white bg-white/10 hover:bg-white/20 p-1.5 rounded-full transition-colors shrink-0"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Active Step Content */}
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
              Step {stepIndex + 1} of {totalSteps}
            </span>
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Tour steps">
              {steps.map((step, idx) => {
                const isActive = idx === stepIndex;
                return (
                  <button
                    key={step.title}
                    type="button"
                    onClick={() => setStepIndex(idx)}
                    aria-label={`Go to step ${idx + 1}: ${step.title}`}
                    className="h-2 rounded-full transition-all cursor-pointer"
                    style={{
                      width: isActive ? '22px' : '8px',
                      backgroundColor: isActive ? config.accent : '#cbd5e1',
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div className="flex items-start gap-3.5">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${config.softBg} ${config.softBorder} ${config.softText}`}
            >
              <StepIcon size={19} />
            </div>
            <div className="space-y-1.5">
              <h3
                className="text-base font-extrabold text-slate-900 uppercase tracking-tight leading-snug"
                style={displayFont}
              >
                {currentStep.title}
              </h3>
              <p className="text-xs sm:text-[13px] text-slate-600 font-medium leading-relaxed">
                {currentStep.description}
              </p>
            </div>
          </div>

          {currentStep.tip && (
            <div className={`rounded-2xl border p-3.5 ${config.softBg} ${config.softBorder}`}>
              <span
                className={`text-[10px] font-black uppercase tracking-widest block mb-1 ${config.softText}`}
              >
                Quick Tip
              </span>
              <p className="text-xs font-semibold text-slate-700 leading-relaxed">
                {currentStep.tip}
              </p>
              {currentStep.showAccountLink && (
                <button
                  type="button"
                  onClick={handleGoToAccount}
                  className={`mt-2.5 inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider hover:underline ${config.softText}`}
                >
                  Open Account Settings <ArrowRight size={13} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions: Skip Tour | Back / Next / Done */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-bold uppercase tracking-wider text-slate-400 hover:text-slate-700 px-2 py-2 transition-colors"
          >
            Skip Tour
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold uppercase tracking-wider flex items-center gap-1 transition-colors"
              >
                <ChevronLeft size={14} /> Back
              </button>
            )}

            {isLast ? (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-white text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 shadow-md hover:opacity-95 transition-opacity"
                style={{ backgroundColor: config.accent }}
              >
                <Check size={14} /> Done
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIndex((prev) => Math.min(totalSteps - 1, prev + 1))}
                className="px-4 py-2 rounded-xl text-white text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5 shadow-md hover:opacity-95 transition-opacity"
                style={{ backgroundColor: config.accent }}
              >
                Next <ChevronRight size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  const tourOverlay = (
    <>
      {/* Click-outside backdrop (NO backdrop-blur; dim only when target is unavailable) */}
      <div
        className={`fixed inset-0 z-[55] transition-colors duration-200 ${
          hasSpotlight ? 'bg-transparent' : 'bg-slate-900/45'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Live Spotlight Cutout Box */}
      {hasSpotlight && (
        <div
          aria-hidden="true"
          className="fixed z-[60] pointer-events-none rounded-2xl transition-all duration-300 ease-out"
          style={{
            top: `${spotTop}px`,
            left: `${spotLeft}px`,
            width: `${spotWidth}px`,
            height: `${spotHeight}px`,
            boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.45)',
          }}
        >
          <div
            className={`absolute inset-0 rounded-2xl ring-4 ${config.ringClass} pointer-events-none`}
            style={{
              filter: `drop-shadow(0 0 10px ${config.accent}88)`,
            }}
          />
        </div>
      )}

      {/* Floating Anchored Tooltip OR Centered Graceful Fallback */}
      {hasSpotlight ? (
        cardContent
      ) : (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 pointer-events-none">
          {cardContent}
        </div>
      )}
    </>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(tourOverlay, document.body);
};

export const TutorialModal = ({ isOpen, onClose, role, onActivateTab }) => {
  if (!isOpen) return null;
  return (
    <TutorialModalContent
      role={role}
      onClose={onClose}
      onActivateTab={onActivateTab}
    />
  );
};
