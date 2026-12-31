// src/components/Navbar.jsx
import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Menu, X, Trophy, GraduationCap, Home, Shield, Users,
  LogOut, LayoutDashboard, Building, Lock, Calendar, Settings, ChevronDown
} from 'lucide-react';

const FAMILIES_HUB_LINKS = [
  {
    label: 'For Athletes',
    desc: 'Verified combine profiles & 3-step setup',
    path: '/for-athletes',
  },
  {
    label: 'For Parents',
    desc: 'Cost clarity, privacy & recruiting facts',
    path: '/for-parents',
  },
];

const RECRUITING_GUIDE_LINKS = [
  {
    label: '4-Year Recruiting Timeline',
    path: '/guides/recruiting-timeline',
  },
  {
    label: 'Recruiting Film Guide',
    path: '/guides/film-guide',
  },
  {
    label: 'NCAA / NAIA / NJCAA Eligibility',
    path: '/guides/eligibility',
  },
  {
    label: 'Verification Standards',
    path: '/guides/verification-standards',
  },
];

export const Navbar = ({
  authRole,
  dbStatus,
  dashboardRoute,
  onOpenLogin,
  onLogout
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [familiesDropdownOpen, setFamiliesDropdownOpen] = useState(false);
  const [mobileFamiliesOpen, setMobileFamiliesOpen] = useState(false);
  const dropdownRef = useRef(null);
  const prevPathnameRef = useRef(location.pathname);
  const menuOpenedPathRef = useRef(null);

  const openMenu = () => {
    menuOpenedPathRef.current =
      typeof window !== 'undefined' ? window.location.pathname : location.pathname;
    setMenuOpen(true);
  };

  const closeMenu = () => {
    menuOpenedPathRef.current = null;
    setMenuOpen(false);
  };

  // Close menus on actual route change (never clobber a drawer freshly opened on the destination path)
  useEffect(() => {
    if (prevPathnameRef.current !== location.pathname) {
      prevPathnameRef.current = location.pathname;
      setFamiliesDropdownOpen(false);
      if (menuOpenedPathRef.current !== location.pathname) {
        menuOpenedPathRef.current = null;
        setMenuOpen(false);
      }
    }
  }, [location.pathname]);

  // Escape key & outside-click dismissal
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setFamiliesDropdownOpen(false);
        closeMenu();
      }
    };

    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setFamiliesDropdownOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const goTo = (path) => {
    closeMenu();
    setFamiliesDropdownOpen(false);
    navigate(path);
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  };

  const triggerLogin = (mode) => {
    closeMenu();
    setFamiliesDropdownOpen(false);
    onOpenLogin(mode);
  };

  const triggerLogout = () => {
    closeMenu();
    setFamiliesDropdownOpen(false);
    onLogout();
  };

  const isFamiliesActive =
    location.pathname === '/for-athletes' ||
    location.pathname === '/for-parents' ||
    location.pathname.startsWith('/guides/');

  return (
    <>
      {/* Midnight Navy & Electric Cyan Top Banner */}
      <header className="sticky top-0 z-40 w-full max-w-full box-border bg-[#0A192F] text-[#B8C4D0] shadow-md border-b border-[#132F4C] print:hidden">
        <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-6 h-16 sm:h-20 xl:h-24 flex items-center justify-between gap-2 sm:gap-3 lg:gap-4 min-w-0 box-border">
          {/* Left: RushLine Ratings Logo */}
          <Link
            data-testid="navbar-brand-link"
            to="/"
            onClick={() => {
              closeMenu();
              setFamiliesDropdownOpen(false);
            }}
            aria-label="RushLine Ratings Home"
            className="flex items-center shrink-0 border-0 bg-transparent p-0 focus:outline-none"
          >
            <img
              data-testid="navbar-brand-logo"
              src="/images/brand/logo-dark.webp"
              alt="RushLine Ratings"
              sizes="(max-width: 640px) 185px, (max-width: 1280px) 235px, 265px"
              loading="eager"
              fetchPriority="high"
              className="block h-9 sm:h-11 xl:h-14 w-auto max-w-[185px] sm:max-w-[235px] xl:max-w-[265px] object-contain shrink-0"
            />
          </Link>

          {/* Center: Option A 5-Item Desktop Navigation */}
          <nav
            aria-label="Primary Navigation"
            className="hidden xl:flex items-center gap-5 2xl:gap-7 min-w-0 shrink"
          >
            <button
              type="button"
              data-testid="desktop-nav-leaderboard"
              onClick={() => goTo('/leaderboard')}
              className={`text-[13px] 2xl:text-sm font-semibold transition-colors whitespace-nowrap ${
                location.pathname === '/leaderboard'
                  ? 'text-white'
                  : 'text-[#B8C4D0] hover:text-white'
              }`}
            >
              Leaderboard
            </button>

            <button
              type="button"
              onClick={() => goTo('/colleges')}
              className={`text-[13px] 2xl:text-sm font-semibold transition-colors whitespace-nowrap ${
                location.pathname === '/colleges'
                  ? 'text-white'
                  : 'text-[#B8C4D0] hover:text-white'
              }`}
            >
              College Directory
            </button>

            <button
              type="button"
              onClick={() => goTo('/events')}
              className={`text-[13px] 2xl:text-sm font-semibold transition-colors whitespace-nowrap ${
                location.pathname.startsWith('/events')
                  ? 'text-white'
                  : 'text-[#B8C4D0] hover:text-white'
              }`}
            >
              Events
            </button>

            {/* Accessible Families & Athletes Dropdown */}
            <div ref={dropdownRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={familiesDropdownOpen}
                aria-controls="families-athletes-menu"
                onClick={() => setFamiliesDropdownOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 text-[13px] 2xl:text-sm font-semibold transition-colors whitespace-nowrap ${
                  isFamiliesActive || familiesDropdownOpen
                    ? 'text-white'
                    : 'text-[#B8C4D0] hover:text-white'
                }`}
              >
                <span>Families &amp; Athletes</span>
                <ChevronDown
                  size={15}
                  className={`transition-transform duration-150 ${
                    familiesDropdownOpen ? 'rotate-180 text-[#00E5FF]' : 'text-[#B8C4D0]'
                  }`}
                />
              </button>

              {familiesDropdownOpen && (
                <div
                  id="families-athletes-menu"
                  role="menu"
                  aria-label="Families and Athletes menu"
                  className="absolute left-1/2 -translate-x-1/2 top-full mt-4 w-80 bg-white text-[#0A192F] rounded-2xl shadow-2xl border border-[#B8C4D0] p-3 z-50"
                >
                  <div className="space-y-1 pb-2.5 border-b border-[#B8C4D0]/40">
                    <span className="block px-3 pt-1 pb-1 text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#007A99]">
                      Role Hubs
                    </span>
                    {FAMILIES_HUB_LINKS.map((item) => (
                      <Link
                        key={item.path}
                        role="menuitem"
                        to={item.path}
                        onClick={() => setFamiliesDropdownOpen(false)}
                        className="block px-3 py-2.5 rounded-xl hover:bg-slate-50 transition-colors"
                      >
                        <span className="block text-sm font-bold text-[#0A192F]">
                          {item.label}
                        </span>
                        <span className="block text-xs text-slate-600 mt-0.5">
                          {item.desc}
                        </span>
                      </Link>
                    ))}
                  </div>

                  <div className="space-y-0.5 pt-2.5">
                    <span className="block px-3 pt-0.5 pb-1 text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#007A99]">
                      Recruiting Guides
                    </span>
                    {RECRUITING_GUIDE_LINKS.map((guide) => (
                      <Link
                        key={guide.path}
                        role="menuitem"
                        to={guide.path}
                        onClick={() => setFamiliesDropdownOpen(false)}
                        className="block px-3 py-2 rounded-xl hover:bg-slate-50 text-xs font-semibold text-[#0A192F] hover:text-[#007A99] transition-colors"
                      >
                        {guide.label}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => goTo('/for-recruiters')}
              className={`text-[13px] 2xl:text-sm font-semibold transition-colors whitespace-nowrap ${
                location.pathname === '/for-recruiters'
                  ? 'text-white'
                  : 'text-[#B8C4D0] hover:text-white'
              }`}
            >
              For Recruiters
            </button>
          </nav>

          {/* Right: Dashboard + Account Settings (when signed in) + Brand Gradient Menu Button */}
          <div className="flex items-center gap-2 shrink-0">
            {authRole && (
              <>
                <button
                  type="button"
                  onClick={() => goTo(dashboardRoute)}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 lg:px-3.5 py-2 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 text-white text-[11px] font-bold uppercase tracking-wider transition-colors border border-[#00E5FF]/35 shrink-0 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
                >
                  <LayoutDashboard size={14} className="text-[#00E5FF]" /> Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => goTo('/account')}
                  className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#132F4C]/60 hover:bg-[#132F4C] text-[#B8C4D0] hover:text-white text-[11px] font-bold uppercase tracking-wider transition-colors border border-[#B8C4D0]/25 shrink-0 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
                  title="Account Settings"
                >
                  <Settings size={14} /> Account
                </button>
              </>
            )}

            <button
              type="button"
              onClick={openMenu}
              aria-expanded={menuOpen}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#132F4C] hover:bg-[#007A99] border border-[#00E5FF]/60 text-white transition-colors flex items-center gap-1.5 shadow-xs shrink-0 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
              aria-label="Open navigation menu"
            >
              <span className="text-xs font-extrabold uppercase tracking-wider">Menu</span>
              <Menu size={16} className="text-[#00E5FF]" />
            </button>
          </div>
        </div>
      </header>

      {/* Slide-Out Navigation Drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Site navigation">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={closeMenu}
          />

          <div className="relative z-10 w-full max-w-xs bg-[#0A192F] text-white h-dvh shadow-2xl border-l border-[#132F4C] flex flex-col justify-between p-5 sm:p-6 overflow-y-auto box-border">
            <div className="space-y-5">
              <div className="flex items-center justify-between pb-4 border-b border-[#132F4C]">
                <div className="flex items-center gap-2.5">
                  <span className="text-lg font-extrabold tracking-tight uppercase font-display text-white">Navigation</span>
                  {dbStatus === 'LIVE SYNC' && (
                    <span className="w-2 h-2 rounded-full bg-[#00E5FF] animate-pulse" title="Live Sync Active" />
                  )}
                </div>
                <button
                  type="button"
                  onClick={closeMenu}
                  aria-label="Close navigation menu"
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 text-[#B8C4D0] hover:text-white transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              <nav aria-label="Mobile Navigation" className="space-y-1">
                <button
                  type="button"
                  data-testid="mobile-nav-leaderboard"
                  onClick={() => goTo('/leaderboard')}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-[#132F4C] text-sm font-semibold text-[#B8C4D0] hover:text-white transition-colors text-left"
                >
                  <Trophy size={16} className="text-[#00E5FF] shrink-0" /> Leaderboard
                </button>

                <button
                  type="button"
                  onClick={() => goTo('/colleges')}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-[#132F4C] text-sm font-semibold text-[#B8C4D0] hover:text-white transition-colors text-left"
                >
                  <GraduationCap size={16} className="text-[#00E5FF] shrink-0" /> College Directory
                </button>

                <button
                  type="button"
                  onClick={() => goTo('/events')}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-[#132F4C] text-sm font-semibold text-[#B8C4D0] hover:text-white transition-colors text-left"
                >
                  <Calendar size={16} className="text-[#00E5FF] shrink-0" /> Events
                </button>

                {/* Expandable Families & Athletes Accordion */}
                <div className="rounded-xl border border-[#132F4C] bg-[#132F4C]/50 overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={mobileFamiliesOpen}
                    aria-controls="mobile-families-accordion"
                    onClick={() => setMobileFamiliesOpen((prev) => !prev)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 hover:bg-[#132F4C] text-sm font-semibold text-[#B8C4D0] hover:text-white transition-colors text-left"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Users size={16} className="text-[#00E5FF] shrink-0" />
                      <span className="truncate">Families &amp; Athletes</span>
                    </span>
                    <ChevronDown
                      size={16}
                      className={`text-[#00E5FF] shrink-0 transition-transform duration-150 ${
                        mobileFamiliesOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {mobileFamiliesOpen && (
                    <div
                      id="mobile-families-accordion"
                      className="px-3 pb-3 pt-1 space-y-1 border-t border-[#132F4C] bg-[#0A192F]"
                    >
                      {FAMILIES_HUB_LINKS.map((item) => (
                        <button
                          key={item.path}
                          type="button"
                          onClick={() => goTo(item.path)}
                          className="w-full min-h-[44px] text-left px-3 py-2 rounded-lg hover:bg-[#132F4C] text-xs font-bold text-white transition-colors flex items-center"
                        >
                          {item.label}
                        </button>
                      ))}
                      <div className="pt-2 mt-1 border-t border-[#132F4C] space-y-0.5">
                        <span className="block px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#00E5FF]">
                          Recruiting Guides
                        </span>
                        {RECRUITING_GUIDE_LINKS.map((guide) => (
                          <button
                            key={guide.path}
                            type="button"
                            onClick={() => goTo(guide.path)}
                            className="w-full min-h-[44px] text-left px-3 py-2 rounded-lg hover:bg-[#132F4C] text-xs font-semibold text-[#B8C4D0] hover:text-white transition-colors flex items-center"
                          >
                            {guide.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => goTo('/for-recruiters')}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-[#132F4C] text-sm font-semibold text-[#B8C4D0] hover:text-white transition-colors text-left"
                >
                  <Building size={16} className="text-[#00E5FF] shrink-0" /> For Recruiters
                </button>
              </nav>
            </div>

            <div className="pt-6 mt-6 border-t border-[#132F4C] space-y-2.5">
              <span className="block text-[11px] font-bold uppercase tracking-widest text-[#B8C4D0] px-1 mb-2">
                {authRole ? `Signed In (${authRole})` : 'Portal Access'}
              </span>

              {authRole ? (
                <>
                  <button
                    type="button"
                    onClick={() => goTo(dashboardRoute)}
                    className="w-full py-3 px-4 rounded-xl bg-[#132F4C] hover:bg-[#007A99] border border-[#00E5FF]/50 text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                  >
                    <LayoutDashboard size={15} className="text-[#00E5FF]" /> Go to Dashboard
                  </button>
                  <button
                    type="button"
                    onClick={() => goTo('/account')}
                    className="w-full py-3 px-4 rounded-xl bg-[#132F4C]/60 hover:bg-[#132F4C] text-[#B8C4D0] hover:text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                  >
                    <Settings size={15} /> Account Settings
                  </button>
                  <button
                    type="button"
                    onClick={triggerLogout}
                    className="w-full py-3 px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                  >
                    <LogOut size={15} /> Sign Out
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => triggerLogin('athlete_login')}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#132F4C] hover:bg-[#007A99] border border-[#00E5FF]/50 text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                  >
                    <Trophy size={14} className="text-[#00E5FF]" /> Athlete Login
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerLogin('parent_login')}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#132F4C]/70 hover:bg-[#132F4C] text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors border border-[#B8C4D0]/20"
                  >
                    <Shield size={14} className="text-[#00E5FF]" /> Parent Login
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerLogin('recruiter_login')}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#132F4C]/70 hover:bg-[#132F4C] text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors border border-[#B8C4D0]/20"
                  >
                    <Building size={14} className="text-[#00E5FF]" /> College Scout Login
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerLogin('admin')}
                    className="w-full min-h-[44px] py-2 px-4 rounded-xl bg-transparent hover:bg-[#132F4C] text-[#B8C4D0] hover:text-white text-[11px] font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Lock size={13} /> Coach / Admin Login
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
