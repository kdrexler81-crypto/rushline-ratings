// src/components/Footer.jsx
import React, { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, MapPin, Camera, ArrowRight, CheckCircle2, X, MessageSquare } from 'lucide-react';
import {
  BRAND_ATTRIBUTION,
  SOCIAL_HANDLE,
  SUPPORT_EMAIL,
  getCloudFunctionUrl,
} from '../config/site';
import { ContactModal } from './ContactModal';

const BRIEFING_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const LEGAL_DOCS = {
  privacy: {
    title: 'Privacy Policy',
    body: 'RushLine Ratings (operated by DNA Athletics LLC) respects the privacy of our athletes, parents, and coaches. Athlete profiles only display information submitted by verified evaluation staff or authorized family account holders. We never sell personal contact information to third parties. Families may update or delete their athlete profile at any time from their Family Dashboard or by emailing support@rushlineratings.com.'
  },
  refund: {
    title: 'Refund Policy',
    body: 'RushLine Ratings athlete profiles and directory browsing are free to access. For paid DNA Flag Football clinics, training cohorts, or showcases, refund or credit requests must be submitted prior to the event date by emailing support@rushlineratings.com. Weather cancellations are rescheduled or credited toward a future event.'
  },
  terms: {
    title: 'Terms and Conditions',
    body: 'By using rushlineratings.com, you agree to provide accurate athletic and academic information. Clinic-verified metrics (RushLine Score, laser times, and agility drills) are locked and maintained exclusively by verification staff. College directory listings are updated regularly for informational purposes; families should always confirm scholarship and roster details directly with each institution.'
  }
};

export const Footer = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [submittingBriefing, setSubmittingBriefing] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [briefingError, setBriefingError] = useState('');
  const [contactOpen, setContactOpen] = useState(false);
  const [activeLegal, setActiveLegal] = useState(null); // 'privacy' | 'refund' | 'terms' | null
  const handleCloseContact = useCallback(() => setContactOpen(false), []);

  const handleSubscribe = async (e) => {
    e.preventDefault();
    if (submittingBriefing) return;
    setBriefingError('');

    const cleanEmail = email.trim();
    if (!cleanEmail || cleanEmail.length > 254 || !BRIEFING_EMAIL_REGEX.test(cleanEmail)) {
      setBriefingError('Please enter a valid email address.');
      return;
    }

    setSubmittingBriefing(true);
    try {
      const response = await fetch(getCloudFunctionUrl('subscribeBriefing'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          email: cleanEmail,
          website,
        }),
      });

      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok || !payload?.ok) {
        setBriefingError(
          payload?.error || 'Unable to subscribe right now. Please try again shortly.'
        );
        return;
      }

      setSubscribed(true);
      setEmail('');
      setWebsite('');
    } catch {
      setBriefingError('Unable to subscribe right now. Please try again shortly.');
    } finally {
      setSubmittingBriefing(false);
    }
  };

  return (
    <>
      <footer className="w-full max-w-full overflow-x-clip bg-[#0A192F] text-[#B8C4D0] border-t border-slate-700/60 mt-16 pb-20 md:pb-0 print:hidden">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-16 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Column 1: Brand */}
          <div className="space-y-3">
            <Link
              to="/"
              aria-label="RushLine Ratings Home"
              className="inline-flex flex-col items-start gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] rounded-sm"
            >
              <img
                data-testid="footer-brand-logo"
                src="/images/brand/logo-dark.webp"
                alt="RushLine Ratings"
                width={2116}
                height={549}
                sizes="(max-width: 640px) 200px, 220px"
                loading="lazy"
                decoding="async"
                className="block h-8 sm:h-9 w-auto max-w-[200px] sm:max-w-[220px] object-contain shrink-0"
              />
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#B8C4D0]">
                {BRAND_ATTRIBUTION}
              </span>
            </Link>
            <p className="text-sm text-[#B8C4D0] leading-relaxed pt-1">
              Verified clinic metrics, national prospect rankings, and a live college directory built for women&apos;s flag football.
            </p>
            <p className="flex items-center gap-2 text-sm font-semibold text-[#B8C4D0] pt-1">
              <MapPin size={15} className="text-[#00E5FF]" /> National Rankings • HQ in Northern NJ
            </p>
            <p className="text-xs text-[#B8C4D0] pt-1">
              Local NJ clinics &amp; leagues:{' '}
              <a
                href="https://www.dnaflagfootball.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#00E5FF] hover:underline font-semibold"
              >
                dnaflagfootball.com
              </a>
            </p>
          </div>

          {/* Column 2: Explore & Policies */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-widest text-white font-display">
              Links & Policies
            </h4>
            <ul className="space-y-0.5 sm:space-y-2.5 text-sm font-medium text-[#B8C4D0]">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    navigate('/leaderboard');
                    window.scrollTo(0, 0);
                  }}
                  className="min-h-[44px] inline-flex items-center sm:min-h-0 hover:text-white transition-colors"
                >
                  Prospect Leaderboard
                </button>
              </li>
              <li>
                <button onClick={() => navigate('/colleges')} className="min-h-[44px] inline-flex items-center sm:min-h-0 hover:text-white transition-colors">
                  College Flag Directory
                </button>
              </li>
              <li>
                <button onClick={() => navigate('/events')} className="min-h-[44px] inline-flex items-center sm:min-h-0 hover:text-white transition-colors">
                  Events &amp; Prospect Days
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    navigate('/high-school-flag-football-sanctioning-tracker');
                    window.scrollTo(0, 0);
                  }}
                  className="min-h-[44px] inline-flex items-center sm:min-h-0 hover:text-white transition-colors text-left"
                >
                  HS Sanctioning Tracker
                </button>
              </li>
              <li>
                <button onClick={() => navigate('/for-athletes')} className="min-h-[44px] inline-flex items-center sm:min-h-0 hover:text-white transition-colors">
                  For Athletes
                </button>
              </li>
              <li>
                <button onClick={() => navigate('/for-parents')} className="min-h-[44px] inline-flex items-center sm:min-h-0 hover:text-white transition-colors">
                  For Parents
                </button>
              </li>
              <li>
                <button onClick={() => navigate('/for-recruiters')} className="min-h-[44px] inline-flex items-center sm:min-h-0 hover:text-white transition-colors">
                  For Recruiters
                </button>
              </li>
              <li>
                <button onClick={() => navigate('/guides/recruiting-timeline')} className="min-h-[44px] inline-flex items-center sm:min-h-0 hover:text-white transition-colors">
                  Recruiting Guides
                </button>
              </li>
              <li className="pt-2 border-t border-[#132F4C]">
                <button onClick={() => setActiveLegal('privacy')} className="min-h-[44px] inline-flex items-center sm:min-h-0 hover:text-white transition-colors">
                  Privacy Policy
                </button>
              </li>
              <li>
                <button onClick={() => setActiveLegal('refund')} className="min-h-[44px] inline-flex items-center sm:min-h-0 hover:text-white transition-colors">
                  Refund Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  data-testid="footer-report-issue-btn"
                  onClick={() => window.dispatchEvent(new CustomEvent('rushline:open-report-issue'))}
                  className="min-h-[44px] inline-flex items-center sm:min-h-0 hover:text-white transition-colors cursor-pointer"
                >
                  Report an Issue
                </button>
              </li>
              <li>
                <button onClick={() => setActiveLegal('terms')} className="min-h-[44px] inline-flex items-center sm:min-h-0 hover:text-white transition-colors">
                  Terms and Conditions
                </button>
              </li>
            </ul>
          </div>

          {/* Column 3: Weekly Roundup / Mailing List */}
          <div className="space-y-3.5">
            <h4 className="text-xs font-bold uppercase tracking-widest text-white font-display">
              Weekly Flag Briefing
            </h4>
            <p className="text-sm text-[#B8C4D0] leading-relaxed">
              Weekly women's flag football news, clinic dates, and new college programs. Unsubscribe anytime.
            </p>

            {subscribed ? (
              <div
                data-testid="footer-briefing-success"
                className="flex items-start gap-2 text-xs font-bold text-[#00E5FF] bg-[#132F4C] border border-[#00E5FF]/40 rounded-xl p-3"
              >
                <CheckCircle2 size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
                <span>You&apos;re subscribed to the Weekly Flag Briefing.</span>
              </div>
            ) : (
              <form
                onSubmit={handleSubscribe}
                noValidate
                data-testid="footer-briefing-form"
                className="space-y-2 pt-1"
              >
                {/* Visually hidden honeypot field */}
                <input
                  type="text"
                  name="website"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="sr-only"
                />
                <input
                  type="email"
                  required
                  aria-label="Email address for Weekly Flag Briefing"
                  data-testid="footer-briefing-email"
                  disabled={submittingBriefing}
                  placeholder="Enter your email..."
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (briefingError) setBriefingError('');
                  }}
                  className="w-full bg-[#132F4C] border border-slate-700/60 rounded-xl px-4 py-3 text-base sm:text-sm font-medium text-white placeholder:text-[#B8C4D0]/70 focus:outline-none focus:border-[#00E5FF] disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={submittingBriefing}
                  data-testid="footer-briefing-submit"
                  className="w-full min-h-[44px] py-2.5 rounded-xl text-sm font-bold uppercase tracking-wider text-[#0A192F] bg-[#00E5FF] hover:bg-[#33ECFF] flex items-center justify-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] disabled:opacity-60"
                >
                  {submittingBriefing ? (
                    'Subscribing...'
                  ) : (
                    <>
                      Subscribe <ArrowRight size={13} />
                    </>
                  )}
                </button>
                {briefingError && (
                  <p
                    role="alert"
                    data-testid="footer-briefing-error"
                    className="text-[11px] font-semibold text-rose-300 pt-0.5"
                  >
                    {briefingError}
                  </p>
                )}
              </form>
            )}
          </div>

          {/* Column 4: Contact Info */}
          <div className="space-y-3">
            <h4 className="text-[11px] font-black uppercase tracking-widest text-white">
              Contact Info
            </h4>
            <div className="space-y-2.5 text-xs font-semibold">
              <button
                type="button"
                data-testid="footer-contact-button"
                onClick={() => setContactOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#132F4C] hover:bg-[#007A99] border border-[#00E5FF]/40 text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
              >
                <MessageSquare size={14} className="text-[#00E5FF]" aria-hidden="true" /> Contact Us
              </button>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="flex items-center gap-2 text-[#B8C4D0] hover:text-white transition-colors pt-1"
              >
                <Mail size={14} className="text-[#00E5FF]" /> {SUPPORT_EMAIL}
              </a>
              <a
                href="https://www.instagram.com/rushline_ratings/"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 text-[#B8C4D0] hover:text-white transition-colors"
              >
                <Camera size={14} className="text-[#00E5FF]" /> {SOCIAL_HANDLE}
              </a>
            </div>
          </div>
        </div>

        {/* Bottom Copyright Bar */}
        <div className="border-t border-[#132F4C] py-5 px-4">
          <div className="max-w-[1600px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] font-semibold text-[#B8C4D0]">
            <p>© {new Date().getFullYear()} RushLine Ratings — {BRAND_ATTRIBUTION}. All rights reserved.</p>
            <p>Built for Girls&apos; Flag Football</p>
          </div>
        </div>
      </footer>

      {/* Contact Modal */}
      <ContactModal isOpen={contactOpen} onClose={handleCloseContact} />

      {/* Legal Policy Modal */}
      {activeLegal && LEGAL_DOCS[activeLegal] && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full p-6 sm:p-8 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-xl font-extrabold uppercase tracking-tight text-slate-900 font-display">
                {LEGAL_DOCS[activeLegal].title}
              </h3>
              <button
                type="button"
                onClick={() => setActiveLegal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {LEGAL_DOCS[activeLegal].body}
            </p>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setActiveLegal(null)}
                className="px-5 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-xs font-bold uppercase tracking-wider transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};