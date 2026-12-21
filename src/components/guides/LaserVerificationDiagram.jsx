// src/components/guides/LaserVerificationDiagram.jsx
import React from 'react';

export const LaserVerificationDiagram = () => {
  return (
    <div
      data-testid="guide-visual-laser-verification"
      className="w-full max-w-full min-w-0 bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden"
    >
      {/* Header Bar */}
      <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-700">
          Electronic Laser Verification Pipeline
        </span>
        <span className="font-metric text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
          0.01s Electronic Accuracy
        </span>
      </div>

      <div className="p-4 sm:p-6 space-y-5">
        {/* Inline SVG Schematic */}
        <div className="w-full border border-slate-200 rounded-xl bg-slate-50/50 p-2 sm:p-3 overflow-hidden">
          <svg
            viewBox="0 0 760 230"
            role="img"
            aria-label="Schematic of RushLine combine laser timing: Start Line Laser Gate leads into Timing Corridor with a display-only 10m Fly Speed Trap, through the Finish Laser Gate, and into the Audited Database with RushLine Verified Badge"
            className="w-full h-auto block"
          >
            <title>RushLine Combine Electronic Laser Timing Verification Schematic</title>

            <rect x="0" y="0" width="760" height="230" rx="8" fill="#ffffff" />

            {/* Step 1: Start Line Laser Gate */}
            <g>
              <rect x="18" y="34" width="124" height="162" rx="8" fill="#F1F5F9" stroke="#00E5FF" strokeWidth="1.5" />
              <text x="80" y="55" textAnchor="middle" fill="#0A192F" fontSize="9.5" fontWeight="800" fontFamily="Chakra Petch, Barlow Condensed, monospace">
                STEP 01
              </text>
              <text x="80" y="72" textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="800" fontFamily="Inter, sans-serif">
                Start Line
              </text>
              <text x="80" y="86" textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="800" fontFamily="Inter, sans-serif">
                Laser Gate
              </text>

              {/* Gate Posts & Beam */}
              <rect x="44" y="102" width="10" height="20" rx="2" fill="#007A99" />
              <rect x="106" y="102" width="10" height="20" rx="2" fill="#007A99" />
              <line x1="54" y1="112" x2="106" y2="112" stroke="#007A99" strokeWidth="2.5" strokeDasharray="4 2" />
              <circle cx="80" cy="112" r="4" fill="#007A99" />

              <text x="80" y="144" textAnchor="middle" fill="#475569" fontSize="9" fontWeight="600" fontFamily="Inter, sans-serif">
                Auto-triggers on
              </text>
              <text x="80" y="157" textAnchor="middle" fill="#475569" fontSize="9" fontWeight="600" fontFamily="Inter, sans-serif">
                first movement
              </text>
              <text x="80" y="178" textAnchor="middle" fill="#007A99" fontSize="9" fontWeight="700" fontFamily="Chakra Petch, Barlow Condensed, monospace">
                0.00s START
              </text>
            </g>

            {/* Arrow 1 -> 2 */}
            <line x1="146" y1="115" x2="168" y2="115" stroke="#64748b" strokeWidth="2" />
            <polygon points="168,110 177,115 168,120" fill="#64748b" />

            {/* Step 2: Timing Corridor + 10m Fly Speed Trap */}
            <g>
              <rect x="180" y="34" width="222" height="162" rx="8" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.5" />
              <text x="291" y="55" textAnchor="middle" fill="#475569" fontSize="9.5" fontWeight="800" fontFamily="Chakra Petch, Barlow Condensed, monospace">
                STEP 02 • TIMING CORRIDOR
              </text>
              <text x="291" y="72" textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="800" fontFamily="Inter, sans-serif">
                40-Yd / Shuttle / 3-Cone Lane
              </text>

              {/* Lane Track */}
              <rect x="196" y="88" width="190" height="16" rx="4" fill="#e2e8f0" />
              <line x1="204" y1="96" x2="378" y2="96" stroke="#007A99" strokeWidth="2" strokeDasharray="6 4" />

              {/* 10m Fly Speed Trap Callout */}
              <rect x="200" y="114" width="182" height="68" rx="6" fill="#ffffff" stroke="#007A99" strokeWidth="1.5" strokeDasharray="4 3" />
              <text x="291" y="132" textAnchor="middle" fill="#be123c" fontSize="9" fontWeight="800" fontFamily="Chakra Petch, Barlow Condensed, monospace">
                10M FLY SPEED TRAP
              </text>
              <text x="291" y="148" textAnchor="middle" fill="#0f172a" fontSize="10.5" fontWeight="800" fontFamily="Inter, sans-serif">
                Max Speed [Display Only]
              </text>
              <text x="291" y="164" textAnchor="middle" fill="#475569" fontSize="8.8" fontWeight="600" fontFamily="Inter, sans-serif">
                Shown for scouting context;
              </text>
              <text x="291" y="175" textAnchor="middle" fill="#475569" fontSize="8.8" fontWeight="600" fontFamily="Inter, sans-serif">
                excluded from RushLine Score math
              </text>
            </g>

            {/* Arrow 2 -> 3 */}
            <line x1="406" y1="115" x2="428" y2="115" stroke="#64748b" strokeWidth="2" />
            <polygon points="428,110 437,115 428,120" fill="#64748b" />

            {/* Step 3: Finish Laser Gate */}
            <g>
              <rect x="440" y="34" width="124" height="162" rx="8" fill="#F1F5F9" stroke="#00E5FF" strokeWidth="1.5" />
              <text x="502" y="55" textAnchor="middle" fill="#0A192F" fontSize="9.5" fontWeight="800" fontFamily="Chakra Petch, Barlow Condensed, monospace">
                STEP 03
              </text>
              <text x="502" y="72" textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="800" fontFamily="Inter, sans-serif">
                Finish
              </text>
              <text x="502" y="86" textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="800" fontFamily="Inter, sans-serif">
                Laser Gate
              </text>

              {/* Gate Posts & Beam */}
              <rect x="466" y="102" width="10" height="20" rx="2" fill="#007A99" />
              <rect x="528" y="102" width="10" height="20" rx="2" fill="#007A99" />
              <line x1="476" y1="112" x2="528" y2="112" stroke="#007A99" strokeWidth="2.5" strokeDasharray="4 2" />
              <circle cx="502" cy="112" r="4" fill="#059669" />

              <text x="502" y="144" textAnchor="middle" fill="#475569" fontSize="9" fontWeight="600" fontFamily="Inter, sans-serif">
                Instant beam break
              </text>
              <text x="502" y="157" textAnchor="middle" fill="#475569" fontSize="9" fontWeight="600" fontFamily="Inter, sans-serif">
                Zero thumb delay
              </text>
              <text x="502" y="178" textAnchor="middle" fill="#007A99" fontSize="9" fontWeight="700" fontFamily="Chakra Petch, Barlow Condensed, monospace">
                EXACT 0.01s
              </text>
            </g>

            {/* Arrow 3 -> 4 */}
            <line x1="568" y1="115" x2="590" y2="115" stroke="#059669" strokeWidth="2" />
            <polygon points="590,110 599,115 590,120" fill="#059669" />

            {/* Step 4: Audited Database & Verified Badge */}
            <g>
              <rect x="602" y="34" width="140" height="162" rx="8" fill="#ecfdf5" stroke="#6ee7b7" strokeWidth="1.5" />
              <text x="672" y="55" textAnchor="middle" fill="#065f46" fontSize="9.5" fontWeight="800" fontFamily="Chakra Petch, Barlow Condensed, monospace">
                STEP 04
              </text>
              <text x="672" y="72" textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="800" fontFamily="Inter, sans-serif">
                Audited Database
              </text>
              <text x="672" y="86" textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="800" fontFamily="Inter, sans-serif">
                &amp; Verified Badge
              </text>

              {/* Verified Check Emblem */}
              <circle cx="672" cy="114" r="14" fill="#059669" />
              <path d="M 665 114 L 670 119 L 679 109" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

              <text x="672" y="146" textAnchor="middle" fill="#065f46" fontSize="9" fontWeight="700" fontFamily="Inter, sans-serif">
                Staff-locked mark
              </text>
              <text x="672" y="159" textAnchor="middle" fill="#047857" fontSize="9" fontWeight="600" fontFamily="Inter, sans-serif">
                Event timestamped
              </text>
              <text x="672" y="178" textAnchor="middle" fill="#065f46" fontSize="9" fontWeight="800" fontFamily="Chakra Petch, Barlow Condensed, monospace">
                VERIFIED BADGE
              </text>
            </g>
          </svg>
        </div>

        {/* Compact 2-Column Comparison Box */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-metric text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                Laser-Timed Verified
              </span>
              <span className="font-metric text-[10px] font-bold uppercase text-emerald-700 bg-white border border-emerald-200 px-2 py-0.5 rounded">
                National Standard
              </span>
            </div>
            <ul className="space-y-1.5 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
              <li>Electronic start and finish gates measure splits to <span className="font-metric font-bold text-slate-900">0.01s</span> with zero human reaction bias.</li>
              <li>Comparable across states, surfaces, and graduation classes on the national leaderboard.</li>
              <li>Staff-locked in the audited RushLine database and credited with a RushLine Verified badge.</li>
            </ul>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-metric text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                Handheld / Self-Reported
              </span>
              <span className="font-metric text-[10px] font-bold uppercase text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded">
                Adjusted / Unverified
              </span>
            </div>
            <ul className="space-y-1.5 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
              <li>Human thumb reaction routinely makes stopwatch sprints read <span className="font-metric font-bold text-slate-900">0.15s–0.25s</span> faster than true laser times.</li>
              <li>Hand-timed event stations receive a standardized timing adjustment and explicit source tag.</li>
              <li>Self-reported social media or practice times are never given a Verified Badge.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
