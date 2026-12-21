// src/components/guides/FilmCameraAngleDiagram.jsx
import React from 'react';

export const FilmCameraAngleDiagram = ({ showCaptions = true } = {}) => {
  return (
    <div
      data-testid="guide-visual-film-camera-angles"
      className="w-full max-w-full min-w-0 bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden"
    >
      {/* Header Bar */}
      <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-700">
          Field Camera Placement Schematic
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-metric text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
            Recommended: Coach-Ready
          </span>
          <span className="font-metric text-[10px] font-bold uppercase tracking-wider text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-md">
            Avoid: Skip-Worthy
          </span>
        </div>
      </div>

      {/* Inline SVG Field Diagram */}
      <div className="p-4 sm:p-6 bg-white">
        <div className="w-full border border-slate-200 rounded-xl bg-slate-50/50 p-2 sm:p-3 overflow-hidden">
          <svg
            viewBox="0 0 760 390"
            role="img"
            aria-label="Flag football field camera placement schematic comparing recommended elevated midfield press box and high end-zone camera angles against ground-level sideline tight zoom and behind-the-bench obstructed views"
            className="w-full h-auto block"
          >
            <title>Flag Football Recruiting Film Camera Angles Diagram</title>

            {/* Outer Canvas */}
            <rect x="0" y="0" width="760" height="390" rx="8" fill="#ffffff" />

            {/* Top Bleachers / Press Box Zone */}
            <rect x="200" y="14" width="360" height="44" rx="6" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.25" />
            <text x="380" y="32" textAnchor="middle" fill="#475569" fontSize="10" fontWeight="700" fontFamily="Chakra Petch, Barlow Condensed, monospace">
              ELEVATED BLEACHERS / PRESS BOX (8–12 FT+ HEIGHT)
            </text>

            {/* Field Perimeter */}
            <rect x="78" y="88" width="564" height="204" rx="4" fill="#f0fdf4" stroke="#64748b" strokeWidth="2" />

            {/* Left End Zone */}
            <rect x="78" y="88" width="66" height="204" fill="#dcfce7" stroke="#94a3b8" strokeWidth="1.5" />
            <text
              x="111"
              y="190"
              textAnchor="middle"
              fill="#166534"
              fontSize="11"
              fontWeight="800"
              fontFamily="Chakra Petch, Barlow Condensed, monospace"
              transform="rotate(-90 111 190)"
            >
              END ZONE
            </text>

            {/* Right End Zone */}
            <rect x="576" y="88" width="66" height="204" fill="#dcfce7" stroke="#94a3b8" strokeWidth="1.5" />
            <text
              x="609"
              y="190"
              textAnchor="middle"
              fill="#166534"
              fontSize="11"
              fontWeight="800"
              fontFamily="Chakra Petch, Barlow Condensed, monospace"
              transform="rotate(90 609 190)"
            >
              END ZONE
            </text>

            {/* Yard Lines */}
            <line x1="216" y1="88" x2="216" y2="292" stroke="#cbd5e1" strokeWidth="1.25" />
            <line x1="288" y1="88" x2="288" y2="292" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="4 4" />
            <line x1="360" y1="88" x2="360" y2="292" stroke="#94a3b8" strokeWidth="1.75" />
            <line x1="432" y1="88" x2="432" y2="292" stroke="#cbd5e1" strokeWidth="1.25" />
            <line x1="504" y1="88" x2="504" y2="292" stroke="#cbd5e1" strokeWidth="1.25" />

            {/* Field Line Labels */}
            <text x="288" y="284" textAnchor="middle" fill="#64748b" fontSize="9.5" fontWeight="700" fontFamily="Chakra Petch, Barlow Condensed, monospace">
              LOS
            </text>
            <text x="360" y="284" textAnchor="middle" fill="#475569" fontSize="9.5" fontWeight="700" fontFamily="Chakra Petch, Barlow Condensed, monospace">
              MIDFIELD
            </text>

            {/* Recommended Cone 1: Elevated Midfield / Press Box */}
            <polygon
              points="380,62 195,270 555,270"
              fill="#007A99"
              fillOpacity="0.11"
              stroke="#007A99"
              strokeWidth="1.5"
              strokeDasharray="6 4"
            />

            {/* Recommended Cone 2: High End-Zone Angle */}
            <polygon
              points="698,190 430,104 430,276"
              fill="#059669"
              fillOpacity="0.11"
              stroke="#059669"
              strokeWidth="1.5"
              strokeDasharray="6 4"
            />

            {/* Avoid Cone 1: Ground-Level Tight Zoom */}
            <polygon
              points="296,320 264,205 328,205"
              fill="#e11d48"
              fillOpacity="0.13"
              stroke="#e11d48"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />

            {/* Avoid Cone 2: Behind-the-Bench Obstructed */}
            <polygon
              points="515,356 475,308 555,308"
              fill="#e11d48"
              fillOpacity="0.12"
              stroke="#e11d48"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />

            {/* Team Bench Obstruction Strip */}
            <rect x="448" y="302" width="136" height="18" rx="4" fill="#fee2e2" stroke="#f43f5e" strokeWidth="1.25" />
            <text x="516" y="314" textAnchor="middle" fill="#9f1239" fontSize="9" fontWeight="700" fontFamily="Chakra Petch, Barlow Condensed, monospace">
              BENCH / SIDELINE PLAYERS
            </text>

            {/* Offensive Players (Blue) + Route Stems */}
            <circle cx="268" cy="190" r="6" fill="#007A99" />
            <text x="268" y="193" textAnchor="middle" fill="#ffffff" fontSize="7.5" fontWeight="800" fontFamily="Inter, sans-serif">QB</text>

            <circle cx="288" cy="126" r="5.5" fill="#007A99" />
            <path d="M 294 126 L 378 126 L 404 150" fill="none" stroke="#007A99" strokeWidth="1.75" strokeDasharray="3 2" />

            <circle cx="288" cy="190" r="5.5" fill="#007A99" />
            <circle cx="288" cy="246" r="5.5" fill="#007A99" />
            <path d="M 294 246 L 368 246 L 392 222" fill="none" stroke="#007A99" strokeWidth="1.75" strokeDasharray="3 2" />

            {/* Defensive Players (Slate/Magenta) */}
            <circle cx="332" cy="190" r="5.5" fill="#007A99" />
            <text x="332" y="179" textAnchor="middle" fill="#9f1239" fontSize="8" fontWeight="700" fontFamily="Chakra Petch, Barlow Condensed, monospace">7-YD RUSH</text>

            <circle cx="388" cy="126" r="5.5" fill="#0f172a" />
            <circle cx="388" cy="246" r="5.5" fill="#0f172a" />
            <circle cx="468" cy="188" r="5.5" fill="#0f172a" />
            <text x="468" y="177" textAnchor="middle" fill="#334155" fontSize="8" fontWeight="700" fontFamily="Chakra Petch, Barlow Condensed, monospace">SAFETY</text>

            {/* CAMERA MARKER 1 (Recommended): Elevated Midfield */}
            <g>
              <rect x="364" y="45" width="32" height="22" rx="5" fill="#007A99" stroke="#ffffff" strokeWidth="2" />
              <circle cx="380" cy="56" r="4.5" fill="#ffffff" />
              <rect x="404" y="40" width="144" height="22" rx="4" fill="#F1F5F9" stroke="#00E5FF" strokeWidth="1" />
              <text x="476" y="54" textAnchor="middle" fill="#0A192F" fontSize="9.5" fontWeight="800" fontFamily="Inter, sans-serif">
                1. ELEVATED MIDFIELD (BEST)
              </text>
            </g>

            {/* CAMERA MARKER 2 (Recommended): High End-Zone */}
            <g>
              <rect x="684" y="179" width="32" height="22" rx="5" fill="#059669" stroke="#ffffff" strokeWidth="2" />
              <circle cx="700" cy="190" r="4.5" fill="#ffffff" />
              <rect x="648" y="210" width="102" height="36" rx="4" fill="#ecfdf5" stroke="#6ee7b7" strokeWidth="1" />
              <text x="699" y="225" textAnchor="middle" fill="#065f46" fontSize="9.5" fontWeight="800" fontFamily="Inter, sans-serif">
                2. HIGH END ZONE
              </text>
              <text x="699" y="238" textAnchor="middle" fill="#047857" fontSize="8.5" fontWeight="600" fontFamily="Inter, sans-serif">
                Spacing &amp; Flag Pulls
              </text>
            </g>

            {/* CAMERA MARKER 3 (Avoid): Ground-Level Tight Zoom */}
            <g>
              <circle cx="296" cy="322" r="11" fill="#e11d48" stroke="#ffffff" strokeWidth="2" />
              <line x1="291" y1="317" x2="301" y2="327" stroke="#ffffff" strokeWidth="2.2" />
              <line x1="301" y1="317" x2="291" y2="327" stroke="#ffffff" strokeWidth="2.2" />
              <rect x="104" y="308" width="176" height="36" rx="4" fill="#fff1f2" stroke="#fda4af" strokeWidth="1" />
              <text x="192" y="323" textAnchor="middle" fill="#9f1239" fontSize="9.5" fontWeight="800" fontFamily="Inter, sans-serif">
                AVOID: GROUND TIGHT ZOOM
              </text>
              <text x="192" y="336" textAnchor="middle" fill="#be123c" fontSize="8.5" fontWeight="600" fontFamily="Inter, sans-serif">
                Cuts off routes &amp; deep safeties
              </text>
            </g>

            {/* CAMERA MARKER 4 (Avoid): Behind-the-Bench Obstructed */}
            <g>
              <circle cx="515" cy="358" r="11" fill="#e11d48" stroke="#ffffff" strokeWidth="2" />
              <line x1="510" y1="353" x2="520" y2="363" stroke="#ffffff" strokeWidth="2.2" />
              <line x1="520" y1="353" x2="510" y2="363" stroke="#ffffff" strokeWidth="2.2" />
              <rect x="536" y="340" width="186" height="36" rx="4" fill="#fff1f2" stroke="#fda4af" strokeWidth="1" />
              <text x="629" y="355" textAnchor="middle" fill="#9f1239" fontSize="9.5" fontWeight="800" fontFamily="Inter, sans-serif">
                AVOID: BEHIND THE BENCH
              </text>
              <text x="629" y="368" textAnchor="middle" fill="#be123c" fontSize="8.5" fontWeight="600" fontFamily="Inter, sans-serif">
                Blocked view of snap &amp; coverage
              </text>
            </g>
          </svg>
        </div>

        {showCaptions ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
            <div className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-4 space-y-2">
              <span className="inline-block font-metric text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 bg-white border border-emerald-200 px-2 py-0.5 rounded">
                Coach-Ready Camera Angles
              </span>
              <ul className="space-y-1.5 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                <li>
                  <strong className="text-slate-900">Elevated Midfield / Press Box:</strong> Shows the QB, 7-yard rusher, full route stems, and deep secondary in one wide landscape frame.
                </li>
                <li>
                  <strong className="text-slate-900">High End-Zone Angle:</strong> Ideal secondary view for evaluating hip transitions, defensive leverage, and open-field flag-pull angles.
                </li>
              </ul>
            </div>

            <div className="bg-rose-50/50 border border-rose-200 rounded-xl p-4 space-y-2">
              <span className="inline-block font-metric text-[10px] font-extrabold uppercase tracking-wider text-rose-800 bg-white border border-rose-200 px-2 py-0.5 rounded">
                Skip-Worthy Camera Angles
              </span>
              <ul className="space-y-1.5 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                <li>
                  <strong className="text-slate-900">Ground-Level Tight Zoom:</strong> Hides defensive coverage shells and route spacing, making it impossible to grade play speed or reads.
                </li>
                <li>
                  <strong className="text-slate-900">Behind-the-Bench Obstructed:</strong> Players walking across the frame block the snap, pre-snap alignment, and finish of the play.
                </li>
              </ul>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-600 leading-relaxed">
            Overhead field schematic showing camera viewing cones across the quarterback, 7-yard rusher, route stems, and deep secondary—see the real-field photo comparison directly below.
          </p>
        )}
      </div>
    </div>
  );
};
