import { useEffect, useState } from 'react';

export interface VillaShowcaseVideoProps {
  villaName: string;
  images: string[];
}

const SPACE_LABELS = [
  'Exterior & Grounds',
  'Living Room',
  'Kitchen & Dining',
  'Bedroom Suite',
  'Bathroom',
];

export function VillaShowcaseVideo({ villaName, images }: VillaShowcaseVideoProps) {
  const slides = images.slice(0, 5);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);

  useEffect(() => {
    if (!isPlaying || slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [isPlaying, slides.length]);

  if (slides.length === 0) return null;

  const togglePlayback = () => setIsPlaying((prev) => !prev);

  return (
    <section className="mt-6">
      <div
        role="button"
        tabIndex={0}
        onClick={togglePlayback}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            togglePlayback();
          }
        }}
        aria-pressed={!isPlaying}
        aria-label={isPlaying ? 'Pause showcase slideshow' : 'Resume showcase slideshow'}
        className="relative h-[280px] w-full cursor-pointer overflow-hidden rounded-2xl border border-[#EAE0D0] bg-[#241B13] shadow-[0_18px_45px_-12px_rgba(36,27,19,0.25)] sm:h-[360px] lg:h-[420px]"
      >
        {slides.map((src, idx) => {
          const isActive = idx === activeIndex;
          return (
            <img
              key={`${src}-${idx}`}
              src={src}
              alt={`${villaName} — ${SPACE_LABELS[idx] ?? `Space ${idx + 1}`}`}
              className={`absolute inset-0 h-full w-full object-cover transition-all duration-[1800ms] ease-out ${
                isActive ? 'opacity-100 scale-105' : 'opacity-0 scale-100'
              }`}
            />
          );
        })}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#241B13]/75 via-transparent to-[#241B13]/20" />

        <div className="absolute right-5 bottom-5 left-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[10px] font-medium tracking-[0.2em] uppercase text-[#F4D9A0]">
              Now Showing · 0{activeIndex + 1} / 0{slides.length}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {slides.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIndex(idx);
                }}
                aria-label={`Jump to ${SPACE_LABELS[idx] ?? `Space ${idx + 1}`}`}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx === activeIndex ? 'w-8 bg-[#F4D9A0]' : 'w-3 bg-[#FAF6EE]/40 hover:bg-[#FAF6EE]/70'
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
