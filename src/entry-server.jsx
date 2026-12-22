// src/entry-server.jsx
import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter, Routes, Route } from 'react-router-dom';
import { AppProvider } from './context/AppContext.jsx';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { Navbar } from './components/Navbar.jsx';
import { Footer } from './components/Footer.jsx';
import { ReportIssueButton } from './components/ReportIssueButton.jsx';
import { SiteAssistant } from './components/SiteAssistant.jsx';
import { PublicHub } from './pages/PublicHub.jsx';
import { AboutPage } from './pages/AboutPage.jsx';
import { CollegeDirectory } from './pages/CollegeDirectory.jsx';
import { CollegeHubPage } from './pages/CollegeHubPage.jsx';
import { CampCalendar } from './pages/CampCalendar.jsx';
import { EventHubPage } from './pages/EventHubPage.jsx';
import { SanctioningTrackerPage } from './pages/SanctioningTrackerPage.jsx';
import { ForAthletesPage } from './pages/ForAthletesPage.jsx';
import { ForParentsPage } from './pages/ForParentsPage.jsx';
import { ForRecruitersPage } from './pages/ForRecruitersPage.jsx';
import { RecruitingTimelineGuide } from './pages/guides/RecruitingTimelineGuide.jsx';
import { FilmGuide } from './pages/guides/FilmGuide.jsx';
import { EligibilityGuide } from './pages/guides/EligibilityGuide.jsx';
import { VerificationStandardsGuide } from './pages/guides/VerificationStandardsGuide.jsx';
import { PRERENDER_ROUTES, getSeoForPath, getDynamicSeoForPath } from './config/seo.js';
import { DEFAULT_COLLEGE_COUNT, normalizeCollegeCount } from './config/constants.js';
import { setSsrCollegeCount } from './hooks/useCollegeCount.js';
import { setSsrColleges } from './hooks/useColleges.js';
import { setSsrEvents } from './hooks/useEvents.js';
import { setSsrStateSanctioning } from './hooks/useStateSanctioning.js';

const bodyFont = { fontFamily: "'Inter', sans-serif" };
const noop = () => {};

function PublicPrerenderShell() {
  return (
    <div
      className="min-h-screen w-full max-w-full overflow-x-clip bg-[#f8fafc] text-slate-900 flex flex-col justify-between"
      style={bodyFont}
    >
      <Navbar
        authRole={null}
        dbStatus="OFFLINE"
        dashboardRoute="/"
        onOpenLogin={noop}
        onLogout={noop}
      />

      <main className="flex-grow w-full max-w-full min-w-0 overflow-x-clip">
        <Routes>
          <Route path="/" element={<PublicHub onSelect={noop} onOpenLogin={noop} />} />
          <Route path="/leaderboard" element={<PublicHub onSelect={noop} onOpenLogin={noop} />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/for-athletes" element={<ForAthletesPage onOpenLogin={noop} />} />
          <Route path="/for-parents" element={<ForParentsPage onOpenLogin={noop} />} />
          <Route path="/for-recruiters" element={<ForRecruitersPage onOpenLogin={noop} />} />
          <Route path="/guides/recruiting-timeline" element={<RecruitingTimelineGuide />} />
          <Route path="/guides/film-guide" element={<FilmGuide />} />
          <Route path="/guides/eligibility" element={<EligibilityGuide />} />
          <Route path="/guides/verification-standards" element={<VerificationStandardsGuide />} />
          <Route path="/colleges" element={<CollegeDirectory />} />
          <Route path="/colleges/division/:divisionSlug" element={<CollegeHubPage mode="division" />} />
          <Route path="/colleges/state/:stateSlug" element={<CollegeHubPage mode="state" />} />
          <Route path="/colleges/conference/:conferenceSlug" element={<CollegeHubPage mode="conference" />} />
          <Route path="/colleges/program/:slug" element={<CollegeHubPage mode="program" />} />
          <Route path="/events" element={<CampCalendar />} />
          <Route path="/events/college-id-camps" element={<EventHubPage mode="category" categorySlugProp="college-id-camps" />} />
          <Route path="/events/combines-showcases" element={<EventHubPage mode="category" categorySlugProp="combines-showcases" />} />
          <Route path="/events/tournaments" element={<EventHubPage mode="category" categorySlugProp="tournaments" />} />
          <Route path="/events/state/:stateSlug" element={<EventHubPage mode="state" />} />
          <Route path="/events/:slug" element={<EventHubPage mode="detail" />} />
          <Route path="/high-school-flag-football-sanctioning-tracker" element={<SanctioningTrackerPage />} />
        </Routes>
      </main>

      <Footer />
      <ReportIssueButton />
      <SiteAssistant userRole="public" />
    </div>
  );
}

export function render(url, options = {}) {
  const collegeCount = normalizeCollegeCount(options.collegeCount ?? DEFAULT_COLLEGE_COUNT);
  setSsrCollegeCount(collegeCount);
  const isDynamicPseoRoute =
    url.startsWith('/colleges/') ||
    url.startsWith('/events/') ||
    url === '/high-school-flag-football-sanctioning-tracker';
  setSsrColleges(isDynamicPseoRoute && Array.isArray(options.colleges) ? options.colleges : null);
  setSsrEvents(isDynamicPseoRoute && Array.isArray(options.events) ? options.events : null);
  setSsrStateSanctioning(
    isDynamicPseoRoute && Array.isArray(options.stateSanctioning) ? options.stateSanctioning : null
  );

  const html = renderToString(
    <React.StrictMode>
      <ErrorBoundary>
        <AppProvider>
          <StaticRouter location={url}>
            <PublicPrerenderShell />
          </StaticRouter>
        </AppProvider>
      </ErrorBoundary>
    </React.StrictMode>
  );

  const seo =
    typeof getDynamicSeoForPath === 'function'
      ? getDynamicSeoForPath(url, {
          collegeCount,
          colleges: options.colleges || [],
          events: options.events || [],
          stateSanctioning: options.stateSanctioning || [],
        })
      : getSeoForPath(url, collegeCount);

  return {
    html,
    seo,
    collegeCount,
  };
}

export { PRERENDER_ROUTES, DEFAULT_COLLEGE_COUNT };
