import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Crown } from 'lucide-react';
import { PageHead } from '@/components/common/PageHead';
import { ROUTES } from '@/constants/routes';
import {
  MEMBERSHIP_TIERS,
  type GuestMembershipRecord,
  type MembershipTierId,
} from '@/constants/membership';
import { getGuestMembership, getGuestSession } from '@/services/api/auth.api';
import { formatCurrencyGbp } from '@/utils/format';
import { formatDateDdMmYyyy } from '@/utils/date';

function tierFromParam(value: string | null): MembershipTierId | null {
  return MEMBERSHIP_TIERS.some((t) => t.id === value) ? (value as MembershipTierId) : null;
}

export function RequestMembershipPage() {
  const [searchParams] = useSearchParams();
  const [guestSession, setGuestSession] = useState(() => getGuestSession());
  const [existingMembership, setExistingMembership] = useState<GuestMembershipRecord | null>(null);
  const [selectedTierId, setSelectedTierId] = useState<MembershipTierId>(
    () => tierFromParam(searchParams.get('tier')) ?? 'Private Estate'
  );

  useEffect(() => {
    const syncSession = () => setGuestSession(getGuestSession());
    window.addEventListener('aureva-guest-session-changed', syncSession);
    return () => window.removeEventListener('aureva-guest-session-changed', syncSession);
  }, []);

  useEffect(() => {
    if (!guestSession) {
      setExistingMembership(null);
      return;
    }
    let cancelled = false;
    getGuestMembership(guestSession.token)
      .then((res) => {
        if (cancelled) return;
        setExistingMembership(res.membership);
        if (res.membership && !tierFromParam(searchParams.get('tier'))) {
          setSelectedTierId(res.membership.tierId);
        }
      })
      .catch(() => {
        if (!cancelled) setExistingMembership(null);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guestSession?.token]);

  const selectedTier =
    MEMBERSHIP_TIERS.find((t) => t.id === selectedTierId) ?? MEMBERSHIP_TIERS[1]!;
  const checkoutPath = `${ROUTES.membershipCheckout}?tier=${encodeURIComponent(selectedTier.id)}`;

  return (
    <>
      <PageHead
        title="Membership Benefits & Pricing — AUREVA"
        description="Compare AUREVA Private Membership tiers, annual fees, and exclusive villa benefits."
      />

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9A5A17]">
            Private Membership · Benefits &amp; Pricing
          </p>
          <h1 className="mt-3 font-editorial text-4xl leading-tight text-[#171916] sm:text-5xl">
            AUREVA Membership Tiers
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[#49372B]">
            Every tier includes priority access across all 18 private UK estates, direct booking savings, and
            curated concierge support. Choose the plan that matches how often you travel. Membership activates
            immediately on payment, and only one offer applies per booking — offers are never stacked.
          </p>

          {existingMembership && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#18271D] bg-[#18271D] px-5 py-4 text-[#F5F0E7] shadow-sm">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#D5B77A]/20 text-[#FBE8AC]">
                  <Crown className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FBE8AC]">
                      Your Current Membership
                    </p>
                    <span className="rounded-full border border-[#D5B77A]/60 bg-[#FAF6EE]/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#FBE8AC]">
                      {existingMembership.status}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-medium text-white">
                    You are in the <strong className="text-[#FBE8AC]">{existingMembership.tierId}</strong> membership (
                    {formatCurrencyGbp(existingMembership.annualFeeGbp)} / year)
                  </p>
                  <p className="mt-0.5 text-xs text-[#F5F0E7]/75">
                    Reference: <span className="font-mono text-[#FBE8AC]">{existingMembership.reference}</span>
                    {existingMembership.periodEnd && (
                      <> · Valid until {formatDateDdMmYyyy(existingMembership.periodEnd)}</>
                    )}
                  </p>
                </div>
              </div>
              <Link
                to={ROUTES.guest.profile}
                className="inline-flex items-center justify-center border border-[#D5B77A]/70 bg-[#FAF6EE] px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#18271D] transition-colors hover:bg-[#FBE8AC]"
              >
                View My Profile
              </Link>
            </div>
          )}
        </div>

        {/* Membership Tiers & Clear Pricing */}
        <div className="mt-10 grid gap-6 lg:grid-cols-3">
          {MEMBERSHIP_TIERS.map((tier) => {
            const isSelected = tier.id === selectedTierId;
            const isCurrentPlan =
              existingMembership?.status === 'Active' && existingMembership?.tierId === tier.id;
            return (
              <button
                key={tier.id}
                type="button"
                onClick={() => setSelectedTierId(tier.id)}
                aria-pressed={isSelected}
                className={`relative flex cursor-pointer flex-col justify-between rounded-2xl border p-6 text-left transition-all ${
                  isSelected
                    ? 'border-[#18271D] bg-white shadow-[0_20px_45px_-16px_rgba(24,39,29,0.2)] ring-1 ring-[#18271D]'
                    : isCurrentPlan
                      ? 'border-[#D5B77A] bg-white ring-1 ring-[#D5B77A]/60'
                      : 'border-[#E7E3DA] bg-white hover:border-[#D5B77A]'
                }`}
              >
                <span className="block">
                  <span className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${
                        tier.featured
                          ? 'bg-[#18271D] text-[#FBE8AC]'
                          : 'bg-[#FAF6EE] text-[#9A5A17]'
                      }`}
                    >
                      {tier.badge}
                    </span>
                    {isCurrentPlan ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#18271D] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#FBE8AC]">
                        <Crown className="h-3 w-3" aria-hidden="true" />
                        Current Plan
                      </span>
                    ) : isSelected ? (
                      <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#18271D]">
                        Selected
                      </span>
                    ) : null}
                  </span>

                  <span className="mt-4 block font-editorial text-2xl text-[#171916]">{tier.id}</span>

                  <span className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-editorial text-3xl font-semibold text-[#171916]">
                      {tier.annualFee}
                    </span>
                    <span className="text-xs font-medium text-[#5B4632]">/ year</span>
                  </span>
                  <span className="mt-1 block text-xs font-medium text-[#9A5A17]">{tier.joiningNote}</span>

                  <span className="mt-3 block text-xs leading-relaxed text-[#49372B]">{tier.summary}</span>

                  <span className="mt-5 block space-y-2.5 border-t border-[#EAE0D0] pt-5">
                    {tier.benefits.map((benefit) => (
                      <span key={benefit} className="flex items-start gap-2.5 text-xs leading-relaxed text-[#241B13]">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#9A5A17]" aria-hidden="true" />
                        <span>{benefit}</span>
                      </span>
                    ))}
                  </span>
                </span>

                <span
                  className={`mt-6 block w-full px-4 py-2.5 text-center text-xs font-semibold uppercase tracking-[0.12em] transition-colors ${
                    isSelected
                      ? 'bg-[#18271D] text-[#F5F0E7]'
                      : 'border border-[#DCC8AD] bg-[#FAF6EE] text-[#241B13] hover:border-[#18271D] hover:bg-[#18271D] hover:text-[#F5F0E7]'
                  }`}
                >
                  {isCurrentPlan && isSelected
                    ? 'Your Current Plan'
                    : isSelected
                      ? 'Selected Plan'
                      : existingMembership
                        ? `Switch to ${tier.id}`
                        : `Choose ${tier.id}`}
                </span>
              </button>
            );
          })}
        </div>

        {/* Compact Action Bar */}
        <div className="mt-8 rounded-2xl border border-[#E7E3DA] bg-white p-6 shadow-[0_18px_45px_-18px_rgba(36,27,19,0.12)]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-editorial text-2xl text-[#171916]">
                {selectedTier.id} — {selectedTier.annualFee}{' '}
                <span className="text-sm font-normal text-[#5B4632]">/ year</span>
              </p>
              <p className="mt-0.5 text-xs text-[#5B4632]">
                {selectedTier.joiningNote}. Pay at checkout to activate instantly — no approval wait.
              </p>
            </div>

            {existingMembership?.status === 'Active' && existingMembership.tierId === selectedTier.id ? (
              <Link
                to={ROUTES.guest.profile}
                className="inline-flex items-center justify-center bg-[#18271D] px-6 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#F5F0E7] hover:bg-[#24382B]"
              >
                Current Membership Plan
              </Link>
            ) : (
              <Link
                to={checkoutPath}
                className="inline-flex items-center justify-center bg-[#18271D] px-6 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#F5F0E7] hover:bg-[#24382B]"
              >
                {guestSession
                  ? existingMembership
                    ? `Continue to Checkout — Switch to ${selectedTier.id}`
                    : `Continue to Checkout — ${selectedTier.id}`
                  : `Sign In to Continue to ${selectedTier.id} Checkout`}
              </Link>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
