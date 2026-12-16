import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Check, CheckCircle2, Crown, Lock, ShieldCheck } from 'lucide-react';
import { PageHead } from '@/components/common/PageHead';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ROUTES } from '@/constants/routes';
import {
  MEMBERSHIP_TIERS,
  type GuestMembershipRecord,
  type MembershipTierId,
} from '@/constants/membership';
import {
  checkoutGuestMembership,
  clearGuestSession,
  getGuestMembership,
  getGuestSession,
} from '@/services/api/auth.api';
import { formatCurrencyGbp } from '@/utils/format';
import { formatDateDdMmYyyy } from '@/utils/date';

function tierFromParam(value: string | null): MembershipTierId {
  return MEMBERSHIP_TIERS.some((t) => t.id === value) ? (value as MembershipTierId) : 'Private Estate';
}

function detectBrand(digits: string): string {
  if (digits.startsWith('4')) return 'Visa';
  if (/^5[1-5]/.test(digits) || /^2[2-7]/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'American Express';
  return 'Card';
}

function passesLuhn(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = Number(digits[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return digits.length > 0 && sum % 10 === 0;
}

function formatCardNumber(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiry(value: string, prevValue: string): string {
  // Allow clean backspace when deleting the slash
  if (prevValue.endsWith('/') && value === prevValue.slice(0, -1)) {
    return value;
  }
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length === 0) return '';

  if (digits.length === 1) {
    const first = Number(digits[0]);
    if (first >= 2) return `0${first}/`;
    return digits;
  }

  let month = Number(digits.slice(0, 2));
  if (month === 0) month = 1;
  if (month > 12) month = 12;
  const mm = String(month).padStart(2, '0');
  const yy = digits.slice(2, 4);

  if (digits.length === 2 && value.length > prevValue.length) {
    return `${mm}/`;
  }
  return yy ? `${mm}/${yy}` : mm;
}

export function MembershipCheckoutPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [tierId, setTierId] = useState<MembershipTierId>(() => tierFromParam(searchParams.get('tier')));
  const [session, setSession] = useState(() => getGuestSession());
  const [currentMembership, setCurrentMembership] = useState<GuestMembershipRecord | null>(null);
  const [membershipLoaded, setMembershipLoaded] = useState(false);
  const [paidMembership, setPaidMembership] = useState<GuestMembershipRecord | null>(null);
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvc, setCvc] = useState('');
  const [nameOnCard, setNameOnCard] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const tier = useMemo(
    () => MEMBERSHIP_TIERS.find((t) => t.id === tierId) ?? MEMBERSHIP_TIERS[1]!,
    [tierId]
  );

  useEffect(() => {
    const refresh = () => setSession(getGuestSession());
    window.addEventListener('aureva-guest-session-changed', refresh);
    return () => window.removeEventListener('aureva-guest-session-changed', refresh);
  }, []);

  // Signed-out guests sign in first, then return to this exact checkout.
  useEffect(() => {
    if (!session) {
      const redirect = `${ROUTES.membershipCheckout}?tier=${encodeURIComponent(tierId)}`;
      navigate(`${ROUTES.login}?redirect=${encodeURIComponent(redirect)}`, { replace: true });
    }
  }, [navigate, session, tierId]);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    getGuestMembership(session.token)
      .then((res) => {
        if (!cancelled) setCurrentMembership(res.membership);
      })
      .catch(() => {
        if (!cancelled) setCurrentMembership(null);
      })
      .finally(() => {
        if (!cancelled) setMembershipLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  if (!session) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center text-sm text-[#5B4632]">
        <PageHead title="Membership Checkout — AUREVA" description="Pay your AUREVA membership annual fee." noIndex />
        Redirecting you to sign in…
      </div>
    );
  }

  const alreadyOnTier = membershipLoaded && currentMembership?.status === 'Active' && currentMembership.tierId === tierId;

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayError(null);
    const digits = cardNumber.replace(/\D/g, '');
    const nextErrors: Record<string, string> = {};
    if (!nameOnCard.trim() || !/^[a-zA-Z\s]+$/.test(nameOnCard.trim())) {
      nextErrors.nameOnCard = 'Please enter the name on the card (letters only).';
    }
    if (digits.length < 15 || !passesLuhn(digits)) {
      nextErrors.cardNumber = 'Please enter a valid card number. Demo card: 4242 4242 4242 4242.';
    }
    const expiryMatch = expiry.trim().match(/^(\d{2})\/(\d{2})$/);
    if (!expiryMatch) {
      nextErrors.expiry = 'Use MM/YY format.';
    } else {
      const month = Number(expiryMatch[1]);
      const year2 = Number(expiryMatch[2]);
      const year = 2000 + year2;
      const expiryDate = new Date(year, month, 0, 23, 59, 59);
      if (month < 1 || month > 12) {
        nextErrors.expiry = 'Month must be between 01 and 12.';
      } else if (year2 < 27 || year2 > 35) {
        nextErrors.expiry = 'Year must be between 27 and 35.';
      } else if (expiryDate < new Date()) {
        nextErrors.expiry = 'This card expiry date is in the past.';
      }
    }
    if (!/^\d{3,4}$/.test(cvc.trim())) nextErrors.cvc = 'Enter the 3–4 digit security code.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    if (digits.endsWith('0002')) {
      setPayError('Your card was declined (simulated). Please try the demo card 4242 4242 4242 4242.');
      return;
    }

    setSubmitting(true);
    try {
      const membership = await checkoutGuestMembership(session.token, {
        tierId,
        cardLast4: digits.slice(-4),
        cardBrand: detectBrand(digits),
      });
      setPaidMembership(membership);
      setCurrentMembership(membership);
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      if (status === 401) {
        clearGuestSession();
        const redirect = `${ROUTES.membershipCheckout}?tier=${encodeURIComponent(tierId)}`;
        navigate(`${ROUTES.login}?redirect=${encodeURIComponent(redirect)}`, { replace: true });
        return;
      }
      setPayError(
        err instanceof Error
          ? err.message
          : 'Payment could not be completed. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHead
        title="Membership Checkout — AUREVA"
        description="Pay your AUREVA Private Membership annual fee and activate member savings."
        noIndex
      />
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9A5A17]">
          Private Membership · Checkout
        </p>
        <h1 className="mt-3 font-editorial text-4xl leading-tight text-[#171916] sm:text-5xl">
          Membership Checkout
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#49372B]">
          One simulated payment activates your membership immediately — no approval wait. Member savings apply
          from your next booking, and only one offer applies at a time.
        </p>

        {paidMembership ? (
          <div className="mt-10 rounded-2xl border border-emerald-300 bg-white p-6 shadow-[0_18px_45px_-18px_rgba(36,27,19,0.12)] sm:p-8">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <p className="font-editorial text-2xl text-[#171916]">
                  {paidMembership.tierId} Membership Active
                </p>
                <p className="mt-0.5 text-sm text-[#5B4632]">
                  Reference:{' '}
                  <span className="font-mono font-semibold text-[#241B13]">{paidMembership.reference}</span>
                  {paidMembership.paidAt && (
                    <>
                      {' '}· Paid {formatDateDdMmYyyy(paidMembership.paidAt)} (
                      {formatCurrencyGbp(paidMembership.annualFeeGbp)})
                    </>
                  )}
                  {paidMembership.periodEnd && (
                    <> · Valid until {formatDateDdMmYyyy(paidMembership.periodEnd)}</>
                  )}
                </p>
              </div>
              <span className="rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
                Active
              </span>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-[#343832]">
              Your member savings are now applied automatically when you book while signed in. Only one offer
              applies per booking — your tier saving (which rises with stay length on Private Estate and
              Founding Member) replaces the standard 2% direct-booking saving.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to={ROUTES.guest.profile}
                className="inline-flex items-center justify-center bg-[#18271D] px-6 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#F5F0E7] hover:bg-[#24382B]"
              >
                View My Profile
              </Link>
              <Link
                to={ROUTES.villas}
                className="inline-flex items-center justify-center border border-[#DCC8AD] bg-[#FAF6EE] px-6 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#241B13] hover:border-[#18271D]"
              >
                Browse Villas &amp; Book
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-10 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            <form
              onSubmit={handlePay}
              noValidate
              className="rounded-2xl border border-[#E7E3DA] bg-white p-6 shadow-[0_18px_45px_-18px_rgba(36,27,19,0.12)] sm:p-8"
            >
              <h2 className="flex items-center gap-2 font-editorial text-2xl text-[#171916]">
                <Lock className="h-5 w-5 text-[#9A5A17]" aria-hidden="true" />
                Payment Details
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#5B4632]">
                Simulated checkout for this demonstration — no real charge is made. Use demo card{' '}
                <span className="font-mono font-semibold text-[#241B13]">4242 4242 4242 4242</span>, any future
                expiry and any 3-digit CVC. Only the last 4 digits are recorded.
              </p>

              {payError && (
                <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                  {payError}
                </div>
              )}

              <div className="mt-5 space-y-4">
                <Input
                  id="card-name"
                  name="nameOnCard"
                  label="Name on Card"
                  autoComplete="cc-name"
                  value={nameOnCard}
                  onChange={(e) => setNameOnCard(e.target.value.replace(/[^a-zA-Z\s]/g, ''))}
                  error={errors.nameOnCard}
                />
                <Input
                  id="card-number"
                  name="cardNumber"
                  label="Card Number"
                  autoComplete="cc-number"
                  inputMode="numeric"
                  placeholder="4242 4242 4242 4242"
                  value={cardNumber}
                  onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                  error={errors.cardNumber}
                  hint={cardNumber.replace(/\D/g, '').length >= 4 ? `Detected: ${detectBrand(cardNumber.replace(/\D/g, ''))}` : undefined}
                />
                <div className="grid grid-cols-2 gap-4">
                  <Input
                    id="card-expiry"
                    name="expiry"
                    label="Expiry (MM/YY)"
                    autoComplete="cc-exp"
                    inputMode="numeric"
                    maxLength={5}
                    placeholder="12/28"
                    value={expiry}
                    onChange={(e) => setExpiry((prev) => formatExpiry(e.target.value, prev))}
                    error={errors.expiry}
                  />
                  <Input
                    id="card-cvc"
                    name="cvc"
                    label="Security Code"
                    autoComplete="cc-csc"
                    inputMode="numeric"
                    placeholder="123"
                    value={cvc}
                    onChange={(e) => setCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    error={errors.cvc}
                  />
                </div>
              </div>

              <Button type="submit" variant="primary" size="lg" className="mt-6 w-full" isLoading={submitting} disabled={alreadyOnTier}>
                {alreadyOnTier
                  ? 'This Membership Is Already Active'
                  : `Pay ${formatCurrencyGbp(tier.feeGbp)} & Activate ${tier.id}`}
              </Button>
              <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-[#858B78]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#C6A46A]" aria-hidden="true" />
                Billed annually · No joining fee · Cancel anytime from your profile request
              </p>
              <p className="mt-2 text-center">
                <Link to={ROUTES.membership} className="text-xs font-medium text-[#171916] underline">
                  Back to membership tiers
                </Link>
              </p>
            </form>

            <aside className="h-fit rounded-2xl border border-[#18271D] bg-[#18271D] p-6 text-[#F5F0E7] shadow-[0_18px_45px_-18px_rgba(24,39,29,0.35)] sm:p-8">
              <div className="flex items-center gap-2">
                <Crown className="h-5 w-5 text-[#FBE8AC]" aria-hidden="true" />
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FBE8AC]">
                  Order Summary
                </p>
              </div>

              <label className="mt-5 block text-[11px] font-medium uppercase tracking-wider text-[#F5F0E7]/80">
                Membership Tier
                <select
                  value={tierId}
                  onChange={(e) => setTierId(e.target.value as MembershipTierId)}
                  className="mt-1.5 w-full border border-[#D5B77A]/40 bg-[#121E16] px-3 py-2.5 text-sm text-white focus:border-[#D5B77A] focus:outline-none"
                >
                  {MEMBERSHIP_TIERS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.id} — {option.annualFee} / year
                    </option>
                  ))}
                </select>
              </label>

              {currentMembership?.status === 'Active' && (
                <p className="mt-3 text-xs leading-relaxed text-[#FBE8AC]">
                  You currently have the {currentMembership.tierId} membership (
                  {formatCurrencyGbp(currentMembership.annualFeeGbp)} / year).
                  {currentMembership.tierId !== tierId
                    ? ' Paying now switches you to the selected tier immediately.'
                    : ' It is already active.'}
                </p>
              )}

              <div className="mt-4 flex items-baseline gap-2">
                <span className="font-editorial text-3xl font-semibold text-white">
                  {formatCurrencyGbp(tier.feeGbp)}
                </span>
                <span className="text-xs text-[#F5F0E7]/75">/ year</span>
              </div>
              <p className="mt-1 text-xs font-medium text-[#FBE8AC]">{tier.joiningNote}</p>
              <p className="mt-3 text-xs leading-relaxed text-[#F5F0E7]/80">{tier.summary}</p>

              <ul className="mt-5 space-y-2.5 border-t border-white/15 pt-5">
                {tier.benefits.map((benefit) => (
                  <li key={benefit} className="flex items-start gap-2.5 text-xs leading-relaxed text-[#F5F0E7]">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#FBE8AC]" aria-hidden="true" />
                    <span>{benefit}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 space-y-1.5 border-t border-white/15 pt-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#F5F0E7]/80">{tier.id} annual fee</span>
                  <span>{formatCurrencyGbp(tier.feeGbp)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#F5F0E7]/80">Joining fee</span>
                  <span>£0</span>
                </div>
                <div className="flex items-baseline justify-between border-t border-white/15 pt-2 font-medium text-white">
                  <span>Due today</span>
                  <span className="font-sans text-xl font-semibold tabular-nums">{formatCurrencyGbp(tier.feeGbp)}</span>
                </div>
              </div>
            </aside>
          </div>
        )}
      </section>
    </>
  );
}
