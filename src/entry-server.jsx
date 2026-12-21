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
import { CampCalendar } from './pages/CampCalendar.jsx';
import { ForAthletesPage } from './pages/ForAthletesPage.jsx';
import { ForParentsPage } from './pages/ForParentsPage.jsx';
import { ForRecruitersPage } from './pages/ForRecruitersPage.jsx';
import { RecruitingTimelineGuide } from './pages/guides/RecruitingTimelineGuide.jsx';
import { FilmGuide } from './pages/guides/FilmGuide.jsx';
import { EligibilityGuide } from './pages/guides/EligibilityGuide.jsx';
import { VerificationStandardsGuide } from './pages/guides/VerificationStandardsGuide.jsx';
import { PRERENDER_ROUTES, getSeoForPath } from './config/seo.js';
import { DEFAULT_COLLEGE_COUNT, normalizeCollegeCount } from './config/constants.js';
import { setSsrCollegeCount } from './hooks/useCollegeCount.js';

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
          <Route path="/events" element={<CampCalendar />} />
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

  return {
    html,
    seo: getSeoForPath(url, collegeCount),
    collegeCount,
  };
}

export { PRERENDER_ROUTES, DEFAULT_COLLEGE_COUNT };
