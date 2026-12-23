// src/components/guides/FilmCameraAngleExamples.jsx
import React from 'react';

const CAMERA_BANDS = [
  {
    id: 'coach-ready',
    heading: 'COACH-READY CAMERA ANGLES (RECOMMENDED)',
    pillLabel: 'COACH-READY',
    headerClass: 'bg-emerald-600 text-white',
    cardClass: 'border border-emerald-200 rounded-xl p-4 bg-white shadow-xs',
    pillClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    captionClass: 'bg-emerald-50/70 border-l-4 border-emerald-600 px-3.5 py-2.5 text-sm text-slate-700 leading-relaxed rounded-r-lg',
    cards: [
      {
        title: 'Elevated Midfield / Press Box',
        src: '/images/guides/film-angle-midfield.webp',
        alt: 'Elevated midfield press-box landscape camera angle of a girls flag football field showing the quarterback, 7-yard rusher, full route stems, and deep secondary',
        caption:
          'Shows the QB, 7-yard rusher, full route stems, and deep secondary in one wide landscape frame.',
      },
      {
        title: 'High End-Zone Angle',
        src: '/images/guides/film-angle-endzone.webp',
        alt: 'High end-zone landscape camera view looking downfield at offensive alignment, defensive leverage, hip transitions, and open-field flag-pull angles',
        caption:
          'Ideal secondary view for evaluating hip transitions, defensive leverage, and open-field flag-pull angles.',
      },
    ],
  },
  {
    id: 'skip-worthy',
    heading: 'SKIP-WORTHY CAMERA ANGLES (AVOID)',
    pillLabel: 'SKIP-WORTHY',
    headerClass: 'bg-red-600 text-white',
    cardClass: 'border border-red-200 rounded-xl p-4 bg-white shadow-xs',
    pillClass: 'bg-red-50 text-red-700 border border-red-200',
    captionClass: 'bg-red-50/70 border-l-4 border-red-600 px-3.5 py-2.5 text-sm text-slate-700 leading-relaxed rounded-r-lg',
    cards: [
      {
        title: 'Ground-Level Tight Zoom',
        src: '/images/guides/film-angle-tight-zoom.webp',
        alt: 'Ground-level sideline tight zoom camera view cutting off defensive coverage shells and route spacing',
        caption:
          'Hides defensive coverage shells and route spacing, making it impossible to grade play speed or reads.',
      },
      {
        title: 'Behind-the-Bench Obstructed',
        src: '/images/guides/film-angle-bench-obstructed.webp',
        alt: 'Behind-the-bench sideline camera view obstructed by players standing and walking across the frame',
        caption:
          'Players walking across the frame block the snap, pre-snap alignment, and finish of the play.',
      },
    ],
  },
];

export const FilmCameraAngleExamples = () => {
  return (
    <div
      data-testid="guide-visual-camera-examples"
      className="w-full max-w-full min-w-0 space-y-6"
    >
      {CAMERA_BANDS.map((band) => (
        <div key={band.id} className="space-y-4 min-w-0">
          {/* Band Header Bar */}
          <div
            className={`w-full rounded-xl px-4 py-3 ${band.headerClass}`}
          >
            <p className="text-xs sm:text-sm font-extrabold uppercase tracking-[0.12em] leading-snug">
              {band.heading}
            </p>
          </div>

          {/* 2-Column Card Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {band.cards.map((card) => (
              <figure
                key={card.title}
                data-testid="camera-angle-card"
                className={`m-0 flex flex-col gap-3.5 min-w-0 ${band.cardClass}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-extrabold text-slate-900 leading-snug">
                    {card.title}
                  </h3>
                  <span
                    className={`font-metric text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full shrink-0 ${band.pillClass}`}
                  >
                    {band.pillLabel}
                  </span>
                </div>

                <div className="w-full bg-slate-100 rounded-lg overflow-hidden border border-slate-200/80">
                  <img
                    src={card.src}
                    alt={card.alt || card.title || 'Girls flag football camera angle example'}
                    width={800}
                    height={450}
                    loading="lazy"
                    className="w-full aspect-video object-cover rounded-lg block"
                  />
                </div>

                <figcaption className={`flex-1 ${band.captionClass}`}>
                  {card.caption}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};
