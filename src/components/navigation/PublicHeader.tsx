import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronRight, CircleUserRound, Menu, X } from 'lucide-react';
import { ROUTES } from '@/constants/routes';
import { cn } from '@/utils/cn';
import { AurevaLogo } from '@/components/common/AurevaLogo';
import { getGuestSession } from '@/services/api/auth.api';

const navLinks = [
  { label: 'Home', to: ROUTES.home },
  { label: 'Villas', to: ROUTES.villas },
  { label: 'Experiences', to: ROUTES.experiences },
];

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials = parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  return initials || 'U';
}

export function PublicHeader() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [guestSession, setGuestSession] = useState(() => getGuestSession());
  const { pathname } = useLocation();

  useEffect(() => {
    setMobileOpen(false);
    setGuestSession(getGuestSession());
  }, [pathname]);

  useEffect(() => {
    const refreshSession = () => setGuestSession(getGuestSession());
    window.addEventListener('aureva-guest-session-changed', refreshSession);
    return () => window.removeEventListener('aureva-guest-session-changed', refreshSession);
  }, []);

  // Close the mobile menu as soon as the page scrolls (or the viewport grows to desktop),
  // so it can never float detached from the sticky header. No overflow lock: locking
  // html/body breaks position: sticky for the header.
  useEffect(() => {
    if (!mobileOpen) return;
    const closeOnScroll = () => setMobileOpen(false);
    const closeOnResize = () => {
      if (window.innerWidth >= 1024) setMobileOpen(false);
    };
    window.addEventListener('scroll', closeOnScroll, true);
    window.addEventListener('resize', closeOnResize);
    return () => {
      window.removeEventListener('scroll', closeOnScroll, true);
      window.removeEventListener('resize', closeOnResize);
    };
  }, [mobileOpen]);

  return (
    <header className="sticky top-0 z-50 w-full border-b border-[#D5B77A]/35 bg-[#18271D] text-[#F5F0E7] shadow-[0_12px_32px_-18px_rgba(24,39,29,0.65)] transition-colors duration-300">
      <div className="border-b border-[#D5B77A]/25 bg-[#121E16] px-4 py-1.5 text-center text-[11px] font-medium tracking-[0.08em] text-[#EAD9AE] sm:text-xs">
        <span className="font-semibold uppercase tracking-wider text-[#FBE8AC]">Stay Offers:</span>{' '}
        5+ nights <strong className="font-semibold text-[#FBE8AC]">10% OFF</strong> · Direct booking savings{' '}
        <strong className="font-semibold text-[#FBE8AC]">3% OFF</strong>
      </div>
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to={ROUTES.home}>
          <AurevaLogo />
        </Link>

        <nav aria-label="Primary navigation" className="hidden items-center gap-8 lg:flex">
          {navLinks.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'text-xs font-medium tracking-[0.12em] uppercase transition-colors',
                  isActive
                    ? 'relative text-[#D5B77A] after:absolute after:-bottom-2.5 after:left-0 after:h-[2px] after:w-full after:rounded-full after:bg-gradient-to-r after:from-transparent after:via-[#D5B77A] after:to-transparent after:content-[""]'
                    : 'text-[#F5F0E7]/90 hover:text-[#D5B77A]'
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden items-center gap-4 lg:flex">
          {guestSession ? (
            <Link
              to={ROUTES.guest.profile}
              aria-label={`View profile for ${guestSession.user.full_name}`}
              title={`${guestSession.user.full_name} (${guestSession.user.email})`}
              className="flex items-center gap-2.5 rounded-full border border-[#D5B77A]/35 bg-[#F5F0E7]/5 py-1 pr-3.5 pl-1 transition-colors hover:border-[#D5B77A] hover:bg-[#F5F0E7]/10"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#D5B77A] text-xs font-semibold text-[#18271D]">
                {initialsOf(guestSession.user.full_name)}
              </span>
              <span className="text-left leading-tight">
                <span className="block text-xs font-medium text-[#F5F0E7]">{guestSession.user.full_name}</span>
                <span className="block text-[10px] text-[#EAD9AE]/80">{guestSession.user.email}</span>
              </span>
            </Link>
          ) : (
            <Link
              to={ROUTES.login}
              className="inline-flex items-center gap-1.5 bg-gradient-to-br from-[#FBE8AC] via-[#EFAE2E] to-[#C96A0A] px-5 py-2.5 text-xs font-semibold tracking-[0.1em] uppercase text-[#29251F] shadow-[0_12px_28px_-10px_rgba(201,106,10,0.5)] ring-1 ring-[#FFE9B8]/50 transition-all duration-300 hover:from-[#FFF3C4] hover:via-[#FFC84D] hover:to-[#E8890C] hover:text-[#29251F]"
            >
              <CircleUserRound className="h-4 w-4" aria-hidden="true" />
              Sign In
            </Link>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="relative z-50 flex h-11 w-11 items-center justify-center rounded-lg touch-manipulation select-none lg:hidden cursor-pointer active:bg-[#F5F0E7]/10"
        >
          {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {mobileOpen && (
        <>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 top-20 z-40 bg-black/40 lg:hidden"
          />
          <div className="fixed inset-x-0 top-20 z-50 border-b border-[#DCC8AD] bg-[#F5F0E7] px-4 py-4 text-[#29251F] shadow-xl lg:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col gap-4">
              {guestSession ? (
                <Link
                  to={ROUTES.guest.profile}
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-3 rounded-xl border border-[#DCC8AD] bg-white px-4 py-3"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#D5B77A] text-sm font-semibold text-[#18271D]">
                    {initialsOf(guestSession.user.full_name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-[#29251F]">
                      {guestSession.user.full_name}
                    </span>
                    <span className="block truncate text-xs text-[#49372B]">{guestSession.user.email}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-[#A98A56]" aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  to={ROUTES.login}
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex items-center justify-center gap-2 bg-gradient-to-br from-[#FBE8AC] via-[#EFAE2E] to-[#C96A0A] px-5 py-3 text-center text-xs font-semibold tracking-[0.12em] uppercase text-[#29251F] shadow-[0_12px_28px_-10px_rgba(201,106,10,0.5)] ring-1 ring-[#FFE9B8]/50 transition-all duration-300 hover:from-[#FFF3C4] hover:via-[#FFC84D] hover:to-[#E8890C] hover:text-[#29251F]"
                >
                  <CircleUserRound className="h-5 w-5" aria-hidden="true" />
                  Sign In
                </Link>
              )}
              {navLinks.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'border-b border-[#DCC8AD] pb-3 text-sm font-medium tracking-[0.1em] uppercase',
                      isActive ? 'text-[#7A5F22]' : 'text-[#29251F]'
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>
        </>
      )}
    </header>
  );
}
