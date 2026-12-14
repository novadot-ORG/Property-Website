import { useEffect, useState } from 'react';
import { cn } from '@/utils/cn';

const PARTICLES = [
  { left: '41%', top: '60%', size: 3, delay: 0.2, duration: 2.6 },
  { left: '45%', top: '64%', size: 2, delay: 0.9, duration: 3.1 },
  { left: '48%', top: '59%', size: 4, delay: 0.5, duration: 2.8 },
  { left: '51%', top: '65%', size: 2, delay: 1.4, duration: 2.9 },
  { left: '54%', top: '60%', size: 3, delay: 0.7, duration: 3.0 },
  { left: '57%', top: '64%', size: 2, delay: 1.1, duration: 2.7 },
  { left: '44%', top: '68%', size: 2, delay: 1.7, duration: 3.2 },
  { left: '56%', top: '69%', size: 3, delay: 0.4, duration: 2.9 },
];

/**
 * Branded opening loader shown once on initial app load for ~3 seconds:
 * a gold ring draws around the A monogram, the AUREVA letters shimmer in
 * one by one, then the whole mark fades away to reveal the site.
 */
export function SplashLoader() {
  const [leaving, setLeaving] = useState(false);
  // Play the 3-second opening animation once per browser session only —
  // repeat visits and reloads in the same session go straight to the site.
  const [done, setDone] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('aureva_splash_seen') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (done) return;
    try {
      window.sessionStorage.setItem('aureva_splash_seen', '1');
    } catch {
      // Storage unavailable (e.g. private mode) — animation simply plays again next load.
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fadeAt = reduced ? 350 : 2600;
    const doneAt = reduced ? 500 : 3000;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const fadeTimer = window.setTimeout(() => setLeaving(true), fadeAt);
    const doneTimer = window.setTimeout(() => {
      // Release the scroll lock as the loader finishes (cleanup alone never
      // runs because this component stays mounted and simply returns null).
      document.body.style.overflow = previousOverflow;
      setDone(true);
    }, doneAt);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
      document.body.style.overflow = previousOverflow;
    };
  }, [done]);

  if (done) return null;

  return (
    <div
      role="status"
      aria-label="Loading AUREVA"
      className={cn(
        'fixed inset-0 z-[200] overflow-hidden bg-[#18271D] transition-all duration-500',
        leaving ? 'pointer-events-none scale-[1.04] opacity-0' : 'opacity-100'
      )}
    >
      <div
        aria-hidden="true"
        className="aureva-splash-glow absolute top-1/2 left-1/2 h-80 w-80 rounded-full bg-[#D5B77A]/10 blur-3xl"
      />
      {PARTICLES.map((particle, index) => (
        <span
          key={index}
          aria-hidden="true"
          className="aureva-splash-particle absolute rounded-full bg-[#EAD9AE]"
          style={{
            left: particle.left,
            top: particle.top,
            width: particle.size,
            height: particle.size,
            animationDelay: `${particle.delay}s`,
            animationDuration: `${particle.duration}s`,
          }}
        />
      ))}

      <div className="relative flex h-full flex-col items-center justify-center">
        <div className="relative h-24 w-24">
          <svg
            width="96"
            height="96"
            viewBox="0 0 104 104"
            aria-hidden="true"
            className="absolute inset-0 -rotate-90"
          >
            <circle cx="52" cy="52" r="48" fill="none" stroke="#D5B77A" strokeOpacity="0.18" strokeWidth="1" />
            <circle
              cx="52"
              cy="52"
              r="48"
              fill="none"
              stroke="#D5B77A"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeDasharray="302"
              strokeDashoffset="302"
              className="aureva-splash-ring"
            />
          </svg>
          <span
            aria-hidden="true"
            className="aureva-splash-letter-shimmer absolute inset-0 flex items-center justify-center font-editorial text-5xl"
            style={{ animationDelay: '0.35s, 0s' }}
          >
            A
          </span>
        </div>

        <h1 aria-label="AUREVA" className="mt-7 flex items-baseline gap-[0.24em] font-editorial text-5xl leading-none sm:text-6xl">
          {'AUREVA'.split('').map((letter, index) => (
            <span
              key={index}
              aria-hidden="true"
              className="aureva-splash-letter-shimmer"
              style={{ animationDelay: `${0.25 + index * 0.11}s, 0s` }}
            >
              {letter}
            </span>
          ))}
        </h1>

        <div
          aria-hidden="true"
          className="aureva-splash-fade mt-6 flex items-center gap-3"
          style={{ animationDelay: '1s' }}
        >
          <span className="h-px w-16 bg-gradient-to-r from-transparent to-[#D5B77A]/80" />
          <span className="block h-1.5 w-1.5 rotate-45 bg-[#D5B77A]" />
          <span className="h-px w-16 bg-gradient-to-l from-transparent to-[#D5B77A]/80" />
        </div>

        <p
          className="aureva-splash-fade mt-4 text-[10px] font-medium tracking-[0.52em] uppercase text-[#D5B77A]/80 [text-indent:0.52em]"
          style={{ animationDelay: '1.15s' }}
        >
          Luxury Villas
        </p>

        <div
          aria-hidden="true"
          className="mt-10 h-[2px] w-60 overflow-hidden rounded-full bg-[#F5F0E7]/15"
        >
          <div className="aureva-splash-bar h-full w-full bg-gradient-to-r from-[#B9975B] via-[#D5B77A] to-[#FBE8AC]" />
        </div>

        <p
          className="aureva-splash-fade mt-6 text-[10px] font-medium tracking-[0.38em] uppercase text-[#F5F0E7]/55 [text-indent:0.38em]"
          style={{ animationDelay: '1.3s' }}
        >
          Loading
        </p>
      </div>
    </div>
  );
}
