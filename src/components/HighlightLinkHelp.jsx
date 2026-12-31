// src/components/HighlightLinkHelp.jsx
// Collapsible tutorial directly above highlight video URL inputs in ProfilePage and AdminPanel.
// Closed by default for clean 390x844 mobile layouts; strictly Inter + Navy/White/Cyan palette.

import React, { useState } from 'react';
import { HelpCircle, ChevronDown, ChevronUp } from 'lucide-react';

const PLATFORM_GUIDES = [
  {
    id: 'youtube',
    label: 'YouTube',
    body: (
      <>
        Paste any standard video link (
        <code className="font-mono text-[11px] bg-white border border-slate-200 rounded px-1 py-0.5 text-[#0A192F]">
          youtube.com/watch?v=...
        </code>{' '}
        or{' '}
        <code className="font-mono text-[11px] bg-white border border-slate-200 rounded px-1 py-0.5 text-[#0A192F]">
          youtu.be/...
        </code>
        ). Make sure the video is set to{' '}
        <strong className="text-[#0A192F]">Public</strong> or{' '}
        <strong className="text-[#0A192F]">Unlisted</strong> (private videos won&apos;t play).
      </>
    ),
  },
  {
    id: 'hudl',
    label: 'Hudl',
    body: (
      <>
        On Hudl.com (desktop), hover over your name &rarr;{' '}
        <strong className="text-[#0A192F]">Your Highlights</strong> &rarr; open your reel &rarr;
        click <strong className="text-[#0A192F]">Share</strong> &rarr;{' '}
        <code className="font-mono text-[11px] bg-white border border-slate-200 rounded px-1 py-0.5 text-[#0A192F]">
          &lt; &gt; EMBED
        </code>{' '}
        (or paste the reel&apos;s video page URL). Video must be set to{' '}
        <strong className="text-[#0A192F]">Public</strong>—full games cannot be embedded.
      </>
    ),
  },
  {
    id: 'google_drive',
    label: 'Google Drive',
    body: (
      <>
        Paste your file share link (
        <code className="font-mono text-[11px] bg-white border border-slate-200 rounded px-1 py-0.5 text-[#0A192F]">
          drive.google.com/file/d/.../view
        </code>{' '}
        or{' '}
        <code className="font-mono text-[11px] bg-white border border-slate-200 rounded px-1 py-0.5 text-[#0A192F]">
          /preview
        </code>
        ). Set sharing to{' '}
        <strong className="text-[#0A192F]">Anyone with the link &rarr; Viewer</strong> so coaches
        don&apos;t see an access request screen.
      </>
    ),
  },
  {
    id: 'instagram',
    label: 'Instagram',
    body: (
      <>
        Paste a public <strong className="text-[#0A192F]">Reel</strong> link (
        <code className="font-mono text-[11px] bg-white border border-slate-200 rounded px-1 py-0.5 text-[#0A192F]">
          instagram.com/reel/...
        </code>{' '}
        or{' '}
        <code className="font-mono text-[11px] bg-white border border-slate-200 rounded px-1 py-0.5 text-[#0A192F]">
          /p/...
        </code>
        ). Story Highlights and private accounts open as external links.
      </>
    ),
  },
  {
    id: 'fieldlevel',
    label: 'FieldLevel',
    body: (
      <>
        Paste your public profile or video link from FieldLevel. FieldLevel links open in a new tab
        instead of playing inline.
      </>
    ),
  },
];

export const HighlightLinkHelp = ({ className = '' }) => {
  const [open, setOpen] = useState(false);
  const [activePlatform, setActivePlatform] = useState('youtube');

  const currentGuide =
    PLATFORM_GUIDES.find((g) => g.id === activePlatform) || PLATFORM_GUIDES[0];

  return (
    <div className={`w-full min-w-0 ${className}`}>
      <button
        type="button"
        data-testid="highlight-link-help-toggle"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#007A99] hover:text-[#0A192F] transition-colors py-1 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] rounded"
      >
        <HelpCircle size={14} className="shrink-0" aria-hidden="true" />
        <span>How do I find the right highlight link?</span>
        {open ? (
          <ChevronUp size={14} className="shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown size={14} className="shrink-0" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div
          data-testid="highlight-link-help-panel"
          className="mt-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 sm:p-4 space-y-3"
        >
          <div
            role="tablist"
            aria-label="Highlight platform instructions"
            className="flex flex-wrap items-center gap-1.5"
          >
            {PLATFORM_GUIDES.map((guide) => {
              const isActive = guide.id === activePlatform;
              return (
                <button
                  key={guide.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`highlight-help-tab-${guide.id}`}
                  onClick={() => setActivePlatform(guide.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#0A192F] text-[#00E5FF] shadow-2xs'
                      : 'bg-white text-[#475569] border border-slate-200 hover:border-[#0A192F] hover:text-[#0A192F]'
                  }`}
                >
                  {guide.label}
                </button>
              );
            })}
          </div>

          <p className="text-xs sm:text-[13px] text-[#334155] leading-relaxed font-medium">
            {currentGuide.body}
          </p>

          <p className="text-[11px] font-semibold text-slate-500 border-t border-slate-200/80 pt-2">
            Tip: You can paste either a regular link or a raw{' '}
            <code className="font-mono text-[#0A192F]">&lt;iframe ...&gt;</code> embed code from
            YouTube, Hudl, Google Drive, or Instagram.
          </p>
        </div>
      )}
    </div>
  );
};
