// src/pages/guides/EligibilityGuide.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { GuideLayout } from '../../components/GuideLayout';
import { useCollegeCount } from '../../hooks/useCollegeCount';
import { EligibilityAccountPicker } from '../../components/guides/EligibilityAccountPicker';
import { DivisionComparisonMatrix } from '../../components/guides/DivisionComparisonMatrix';
import { RegistrationChecklistCard } from '../../components/guides/RegistrationChecklistCard';
import { ClearinghouseMilestoneStrip } from '../../components/guides/ClearinghouseMilestoneStrip';
import { HubScreenshotFrame } from '../../components/hubs/HubScreenshotFrame';

const SECTIONS = [
  { id: 'landscape-overview', label: 'Girls Flag Status Snapshot' },
  { id: 'account-picker', label: 'Which Account Do You Need?' },
  { id: 'division-comparison', label: 'NCAA vs. NAIA vs. NJCAA Comparison' },
  { id: 'registration-prep', label: 'Registration Checklist & Milestones' },
  { id: 'academic-baselines', label: 'GPA & Scholarship Math' },
  { id: 'practical-traps', label: 'Practical Traps & Pro Tips' },
  { id: 'official-resources', label: 'Official Links & Support' },
];

const GOVERNING_BODIES = [
  {
    org: 'NCAA',
    statusTag: 'Emerging Sport → Championship Vote',
    badgeClass: 'text-[#007A99] bg-slate-100 border-[#B8C4D0]',
    summary:
      'Approved women’s flag football as an Emerging Sport for Women across all three divisions in January 2026 and cleared sponsorship and participation benchmarks in Spring 2026. Over 130+ NCAA schools are expected to compete in 2026–27, with divisions voting on National Collegiate Championship legislation in January 2027 (projected first NCAA Championship in Spring 2028).',
  },
  {
    org: 'NAIA',
    statusTag: 'Full Championship Sport',
    badgeClass: 'text-[#007A99] bg-rose-50 border-rose-200',
    summary:
      'Established full championship sport with straightforward GPA or 2-of-3 academic certification through PlayNAIA and varsity athletic scholarships across sponsoring programs.',
  },
  {
    org: 'NJCAA',
    statusTag: 'Full Championship Starting 2027–28',
    badgeClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    summary:
      'Voted in June 2026 to elevate women’s flag football to full championship sport status beginning in 2027–28, with the final invitational in Spring 2027 and the inaugural NJCAA National Championship in Spring 2028.',
  },
];

const OFFICIAL_LINKS = [
  {
    label: 'NCAA Eligibility Center Registration',
    href: 'https://www.ncaa.org/eligibility-center/register/',
    host: 'ncaa.org',
  },
  {
    label: 'NCAA Eligibility Center FAQs & Resources',
    href: 'https://www.ncaa.org/eligibility-center/questions-and-resources/',
    host: 'ncaa.org',
  },
  {
    label: 'NCAA Division III Initial Eligibility',
    href: 'https://www.ncaa.org/eligibility-center/initial-eligibility-requirements/division-iii/',
    host: 'ncaa.org',
  },
  {
    label: "NCAA Women's Flag Football Hub",
    href: 'https://www.ncaa.org/championships/emerging-sports-for-women/flag-football/',
    host: 'ncaa.org',
  },
  {
    label: 'PlayNAIA Eligibility Center',
    href: 'https://play.mynaia.org/',
    host: 'play.mynaia.org',
  },
  {
    label: "NJCAA Women's Flag Football News",
    href: 'https://www.njcaa.org/championships/sports/flagfball/headlines-featured',
    host: 'njcaa.org',
  },
];

export const EligibilityGuide = () => {
  const { collegeCountLabel } = useCollegeCount();

  return (
    <GuideLayout
      currentSlug="eligibility"
      metaTitle="NCAA, NAIA & NJCAA Eligibility Guide for Girls Flag Football — RushLine Ratings"
      metaDescription="Plain-English comparison of NCAA, NAIA, and NJCAA eligibility accounts, registration checklists, GPA baselines, and official governing-body links for girls flag football."
      eyebrow="Recruiting Guide • Eligibility"
      title="NCAA / NAIA / NJCAA Eligibility Guide"
      lead="Women’s flag football spans NCAA, NAIA, and junior college divisions—each with its own registration account, academic baseline, and scholarship model. Here is the exact playbook for parents and athletes without the legal jargon."
      audience="Parents & Athletes (Grades 9–12)"
      readTime="7 min read"
      sections={SECTIONS}
      hubCta={{
        kicker: 'For Parents',
        breadcrumbLabel: 'For Parents',
        title: 'Get the Full Parent Recruiting Breakdown',
        body: `Review cost clarity, minor privacy protections, and our College Directory of ${collegeCountLabel} women’s flag football programs.`,
        buttonLabel: 'Explore For Parents',
        to: '/for-parents',
        secondaryLabel: `Browse ${collegeCountLabel} Colleges`,
        secondaryTo: '/colleges',
      }}
    >
      {/* SECTION 1: GIRLS FLAG FOOTBALL STATUS SNAPSHOT */}
      <section id="landscape-overview" className="scroll-mt-32 space-y-4">
        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          Girls Flag Football Status Snapshot
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {GOVERNING_BODIES.map((item) => (
            <div
              key={item.org}
              className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-2.5 min-w-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <span
                  className={`font-metric text-xs font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-md border ${item.badgeClass}`}
                >
                  {item.org}
                </span>
                <span className="font-metric text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {item.statusTag}
                </span>
              </div>
              <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                {item.summary}
              </p>
            </div>
          ))}
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          Because the sport is expanding quickly, families will encounter established varsity teams, newly launched varsity programs, and university club teams preparing to transition to varsity. Always confirm a school’s exact varsity status directly with its coaching staff and athletics department—and cross-check schools in the{' '}
          <Link to="/colleges" className="font-bold text-[#007A99] hover:underline">
            RushLine College Directory
          </Link>.
        </p>
      </section>

      {/* SECTION 2: WHICH ACCOUNT DO YOU NEED? */}
      <section id="account-picker" className="scroll-mt-32 space-y-4">
        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          Which Eligibility Account Do You Need?
        </h2>
        <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
          Do not pay for a clearinghouse account until you know which division pathway fits your target list. Start with the right portal below so you avoid unnecessary fees or duplicate accounts.
        </p>
        <EligibilityAccountPicker />
      </section>

      {/* SECTION 3: SIDE-BY-SIDE DIVISION COMPARISON */}
      <section id="division-comparison" className="scroll-mt-32 space-y-4">
        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          Side-by-Side Division &amp; Eligibility Comparison
        </h2>
        <DivisionComparisonMatrix />

        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#007A99]">
              How RushLine Ratings Helps • College Directory
            </span>
            <h3 className="text-lg font-extrabold text-slate-900">
              Filter {collegeCountLabel} Programs by NCAA D1–D3, NAIA, NJCAA &amp; Club Status
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Before paying clearinghouse fees, filter the College Directory by division and varsity vs. club status to see exactly which governing bodies cover your target school list.
            </p>
          </div>
          <HubScreenshotFrame
            testId="guide-visual-eligibility-college-directory"
            label="College Directory — Division Filter"
            badge="NCAA • NAIA • NJCAA"
            src="/images/hubs/feature-college-directory.webp"
            alt="Demo College Directory showing filters for NCAA D1, D2, D3, NAIA, NJCAA, 3C2A, and Club women's flag football programs"
            caption="Demo directory view (fictional schools): verify each program's division and varsity status before registering."
            ctaLabel="Open College Directory"
            ctaTo="/colleges"
          />
        </div>
      </section>

      {/* SECTION 4: REGISTRATION CHECKLIST & 3-STEP MILESTONES */}
      <section id="registration-prep" className="scroll-mt-32 space-y-5">
        <div className="space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            Registration Prep &amp; Clearinghouse Milestones
          </h2>
          <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
            Gather these five items before opening your registration tab, then follow the grade-by-grade timeline from 10th through 12th grade so transcripts and certification clear on schedule.
          </p>
        </div>
        <RegistrationChecklistCard />
        <ClearinghouseMilestoneStrip />
      </section>

      {/* SECTION 5: GPA, CORE COURSES & SCHOLARSHIP MATH */}
      <section id="academic-baselines" className="scroll-mt-32 space-y-3">
        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          GPA, Core Courses &amp; Why Grades Drive Scholarship Dollars
        </h2>
        <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
          Minimum eligibility numbers only get you cleared to play—they do not represent what wins financial packages. In women’s flag football, most varsity programs use equivalency (partial) athletic awards combined with academic merit scholarships.
        </p>
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-3 text-sm text-slate-700">
          <p>
            <strong>The Coach’s Math:</strong> If two receivers run the same verified shuttle time, but Athlete A carries a <span className="font-metric font-bold text-slate-900">3.7 GPA</span> (qualifying for $15,000+ in academic merit aid) and Athlete B carries a <span className="font-metric font-bold text-slate-900">2.4 GPA</span>, Athlete A costs the coach far less athletic scholarship budget to bring onto the roster.
          </p>
          <p>
            <strong>Check Approved Core Courses Early:</strong> For NCAA D1 and D2 eligibility, make sure English, math, natural science, and social science classes appear on your high school’s approved NCAA core-course list by 10th grade.
          </p>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#007A99]">
              How RushLine Ratings Helps • Academic &amp; Eligibility Profile
            </span>
            <h3 className="text-lg font-extrabold text-slate-900">
              Put GPA, Grad Year &amp; Eligibility Status Right in Front of Coaches
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Your Recruiting &amp; Contact tab displays cumulative GPA, graduation year, optional SAT/ACT scores, target divisions, and clearinghouse status to logged-in .edu college coaches—while keeping personal contact info protected behind parent moderation.
            </p>
          </div>
          <HubScreenshotFrame
            testId="guide-visual-eligibility-profile-academics"
            label="Profile Academic & Eligibility Fields"
            badge="GPA & Clearinghouse"
            src="/images/hubs/feature-profile-academics.webp"
            alt="Demo athlete profile Recruiting and Contact tab showing cumulative GPA, graduation year, SAT score, NCAA and PlayNAIA registration status, and protected guardian compliance contact"
            caption="Demo academic profile (fictional athlete): help coaches confirm academic merit fit alongside verified speed."
            ctaLabel="Create Athlete Profile"
            ctaTo="/for-athletes"
          />
        </div>
      </section>

      {/* SECTION 6: PRACTICAL TRAPS & PRO TIPS */}
      <section id="practical-traps" className="scroll-mt-32 space-y-4">
        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          Practical Traps &amp; Pro Tips for Families
        </h2>
        <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
          These three rules trip up families every recruiting cycle—knowing them up front saves wasted fees and last-minute transcript scrambles.
        </p>
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="bg-white border border-slate-200 border-l-4 border-l-[#007A99] rounded-r-xl p-4 space-y-1">
            <h3 className="text-sm font-extrabold text-slate-900">
              Share Your 10-Digit NCAA ID (or NAIA ID)
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              Find your NCAA ID in the top-right corner of your <span className="font-metric font-semibold text-slate-900">eligibilitycenter.org</span> dashboard and include it on your profile and in coach emails. Neither the NCAA nor NAIA begins formal review until a college puts you on its <strong>Institutional Request List (IRL)</strong> (NCAA) or <strong>Short List</strong> (NAIA).
            </p>
          </div>

          <div className="bg-white border border-slate-200 border-l-4 border-l-[#007A99] rounded-r-xl p-4 space-y-1">
            <h3 className="text-sm font-extrabold text-slate-900">
              30-Day Deletion &amp; Refund Rule
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              Unpaid NCAA certification accounts without a fee payment or waiver request are automatically deleted after 30 days, and paid fees are nonrefundable after 30 days. (Free Profile Page accounts are not deleted.)
            </p>
          </div>

          <div className="bg-white border border-slate-200 border-l-4 border-l-emerald-600 rounded-r-xl p-4 space-y-1">
            <h3 className="text-sm font-extrabold text-slate-900">
              Transcripts Must Come from Your School
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              Have your high school counselor upload official transcripts directly through the <strong>High School Portal</strong> (after sophomore year, junior year, and graduation). Student- or parent-emailed transcripts are treated as unofficial.
            </p>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#059669]">
              How RushLine Ratings Helps • Compliance Inbox
            </span>
            <h3 className="text-lg font-extrabold text-slate-900">
              Keep Every College Coach Message Parent-Approved &amp; Logged
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              When verified .edu college staffs reach out to discuss rosters, visits, or eligibility timelines, every message routes through the Two-Way Compliance Inbox for parent review and approval—eliminating unmonitored direct messages.
            </p>
          </div>
          <HubScreenshotFrame
            testId="guide-visual-eligibility-compliance-inbox"
            label="Two-Way Compliance Inbox"
            badge="Parent-Moderated"
            src="/images/hubs/recruiter-compliance-inbox.webp"
            alt="Demo two-way compliance inbox showing active prospect conversations and parent approval notice before message delivery"
            caption="Demo compliance inbox: documented, SafeSport-aligned communication between .edu coaches and families."
            ctaLabel="Review Parent Safety Controls"
            ctaTo="/for-parents"
          />
        </div>
      </section>

      {/* SECTION 7: OFFICIAL PRIMARY LINKS & SUPPORT BOX */}
      <section id="official-resources" className="scroll-mt-32 space-y-4">
        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          Official Primary Links &amp; Support
        </h2>
        <div
          data-testid="guide-official-resources"
          className="w-full max-w-full min-w-0 bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden"
        >
          <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-700">
              Direct Governing-Body Portals
            </span>
            <span className="font-metric text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-white border border-slate-200 px-2.5 py-0.5 rounded-md">
              NCAA • PlayNAIA • NJCAA
            </span>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {OFFICIAL_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group bg-slate-50 hover:bg-slate-100 border border-slate-200 hover:border-[#007A99] rounded-xl p-3.5 flex items-center justify-between gap-3 transition-colors min-w-0"
                >
                  <div className="min-w-0">
                    <span className="block text-xs sm:text-sm font-extrabold text-slate-900 group-hover:text-[#007A99] transition-colors leading-snug">
                      {link.label}
                    </span>
                    <span className="block font-metric text-[11px] text-slate-500 mt-0.5 truncate">
                      {link.host}
                    </span>
                  </div>
                  <ExternalLink
                    size={14}
                    className="text-slate-400 group-hover:text-[#007A99] shrink-0 transition-colors"
                    aria-hidden="true"
                  />
                </a>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-2">
              <p className="font-metric text-xs font-bold text-slate-800">
                NCAA Eligibility Center Domestic Support: 877-262-1492 (Mon–Fri, 9 a.m.–5 p.m. ET)
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Fees, waiver criteria, and division legislation can change each academic year—always confirm current fees and certification rules directly on the official NCAA, PlayNAIA, or NJCAA sites above.
              </p>
            </div>
          </div>
        </div>
      </section>
    </GuideLayout>
  );
};
