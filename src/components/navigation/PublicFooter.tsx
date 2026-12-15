import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BRAND } from '@/constants/brand';
import { ROUTES } from '@/constants/routes';
import { AurevaLogo } from '@/components/common/AurevaLogo';
import { getGuestSession } from '@/services/api/auth.api';

export function PublicFooter() {
  const [guestSession, setGuestSession] = useState(() => getGuestSession());

  useEffect(() => {
    const refreshSession = () => setGuestSession(getGuestSession());
    window.addEventListener('aureva-guest-session-changed', refreshSession);
    return () => window.removeEventListener('aureva-guest-session-changed', refreshSession);
  }, []);
  return (
    <footer className="border-t border-[#D5B77A]/35 bg-[#18271D] text-[#F5F0E7]">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Link to={ROUTES.home} className="inline-block">
              <AurevaLogo />
            </Link>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#F5F0E7]/80">
              18 curated private estates across the United Kingdom.
            </p>
            <p className="mt-3 text-xs text-[#D5B77A]/80">{BRAND.address}</p>
          </div>

          <div className="lg:col-span-2">
            <h3 className="text-xs font-medium tracking-[0.14em] uppercase text-[#D5B77A]">
              Collection
            </h3>
            <ul className="mt-2.5 space-y-1.5 text-sm text-[#F5F0E7]/85">
              <li>
                <Link to={ROUTES.villas} className="hover:text-[#D5B77A] transition-colors">
                  All Residences
                </Link>
              </li>
              <li>
                <Link to={ROUTES.experiences} className="hover:text-[#D5B77A] transition-colors">
                  Curated Experiences
                </Link>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-3">
            <h3 className="text-xs font-medium tracking-[0.14em] uppercase text-[#D5B77A]">
              House &amp; Portals
            </h3>
            <ul className="mt-2.5 space-y-1.5 text-sm text-[#F5F0E7]/85">
              {!guestSession && (
                <li>
                  <Link to={ROUTES.login} className="hover:text-[#D5B77A] transition-colors">
                    Guest Portal Sign In
                  </Link>
                </li>
              )}
              <li>
                <Link to={ROUTES.membership} className="hover:text-[#D5B77A] transition-colors">
                  Request Membership
                </Link>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-3">
            <h3 className="text-xs font-medium tracking-[0.14em] uppercase text-[#D5B77A]">
              Direct Desk
            </h3>
            <ul className="mt-2.5 space-y-1.5 text-sm text-[#F5F0E7]/85">
              <li>{BRAND.email}</li>
              <li>{BRAND.phone}</li>
              <li className="pt-2 text-xs text-[#D5B77A]/80">
                Concierge hours: Monday – Sunday, 08:00 – 21:00 GMT
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-4 border-t border-[#D5B77A]/25 pt-5 text-xs text-[#F5F0E7]/70 sm:flex-row sm:items-center">
          <p>
            © {new Date().getFullYear()} {BRAND.name} Private Villa Collection. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
