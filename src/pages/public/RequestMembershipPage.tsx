import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Check, CheckCircle2, Compass, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';
import { PageHead } from '@/components/common/PageHead';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/constants/routes';
import {
  MEMBERSHIP_TIERS,
  getGuestMembership,
  saveGuestMembership,
  type MembershipTier,
} from '@/constants/membership';
import { getGuestSession } from '@/services/api/auth.api';

const membershipSchema = z.object({
  fullName: z.string().min(2, 'Please enter your full name.'),
  email: z.string().email('Please enter a valid email address.'),
  phone: z
    .string()
    .min(7, 'Please enter a valid phone number.')
    .regex(/^[+0-9][0-9\s\-()]{6,19}$/, 'Please enter a valid phone number.'),
  preferredRegion: z.string().min(2, 'Please select a preferred region.'),
  tier: z.enum(['Seasonal Retreat', 'Private Estate', 'Founding Member']),
  notes: z.string().optional(),
});

type MembershipFormValues = z.infer<typeof membershipSchema>;

const CORE_HIGHLIGHTS = [
  {
    icon: Sparkles,
    title: 'Direct Booking Savings',
    description: 'Guaranteed 5%–15% member rates on every stay, combinable with 5+ night stay offers.',
  },
  {
    icon: Compass,
    title: 'Dedicated Private Concierge',
    description: 'Pre-arrival provisioning, private chefs, helicopter pads, and bespoke local itineraries.',
  },
  {
    icon: ShieldCheck,
    title: 'Transparent Annual Cost',
    description: 'Flat annual membership with zero hidden admin fees — only billed after approval.',
  },
];

export function RequestMembershipPage() {
  const [guestSession, setGuestSession] = useState(() => getGuestSession());
  const existingMembership = getGuestMembership(guestSession?.user.email);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [submittedName, setSubmittedName] = useState<string>('');
  const [submittedTier, setSubmittedTier] = useState<MembershipTier>(MEMBERSHIP_TIERS[1]);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<MembershipFormValues>({
    resolver: zodResolver(membershipSchema),
    defaultValues: {
      fullName: guestSession?.user.full_name ?? '',
      email: guestSession?.user.email ?? '',
      phone: guestSession?.user.mobile ?? '',
      preferredRegion: existingMembership?.preferredRegion ?? 'Cotswolds',
      tier: existingMembership?.tierId ?? 'Private Estate',
    },
  });

  useEffect(() => {
    const syncSession = () => {
      const next = getGuestSession();
      setGuestSession(next);
      if (next) {
        setValue('fullName', next.user.full_name);
        setValue('email', next.user.email);
        if (next.user.mobile) setValue('phone', next.user.mobile);
      }
    };
    window.addEventListener('aureva-guest-session-changed', syncSession);
    return () => window.removeEventListener('aureva-guest-session-changed', syncSession);
  }, [setValue]);

  const selectedTierId = watch('tier');
  const selectedTier =
    MEMBERSHIP_TIERS.find((t) => t.id === selectedTierId) ?? MEMBERSHIP_TIERS[1];

  const onSubmit = async (values: MembershipFormValues) => {
    const ref = `MEM-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const chosen = MEMBERSHIP_TIERS.find((t) => t.id === values.tier) ?? MEMBERSHIP_TIERS[1];
    saveGuestMembership(values.email, {
      tierId: chosen.id,
      annualFee: chosen.annualFee,
      preferredRegion: values.preferredRegion,
      reference: ref,
      status: 'Pending Review',
      requestedAt: new Date().toISOString(),
    });
    setSubmittedName(values.fullName);
    setSubmittedTier(chosen);
    setSubmittedRef(ref);
  };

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
            curated concierge support. Choose the plan that matches how often you travel.
          </p>

          {guestSession && (
            <div className="mt-5 inline-flex flex-wrap items-center gap-2.5 rounded-full border border-[#D5B77A]/60 bg-[#FAF6EE] px-4 py-2 text-xs text-[#241B13]">
              <UserCheck className="h-4 w-4 text-[#9A5A17]" aria-hidden="true" />
              <span>
                Signed in as <strong className="font-semibold">{guestSession.user.full_name}</strong> (
                {guestSession.user.email}) — your account details are pre-filled below.
              </span>
            </div>
          )}
        </div>

        {/* Membership Tiers & Clear Pricing */}
        <div className="mt-10 grid gap-6 lg:grid-cols-3">
          {MEMBERSHIP_TIERS.map((tier) => {
            const isSelected = tier.id === selectedTierId;
            const selectTier = () => setValue('tier', tier.id, { shouldValidate: true });
            return (
              <div
                key={tier.id}
                role="button"
                tabIndex={0}
                onClick={selectTier}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectTier();
                  }
                }}
                aria-pressed={isSelected}
                className={`relative flex cursor-pointer flex-col justify-between rounded-2xl border p-6 text-left transition-all ${
                  isSelected
                    ? 'border-[#18271D] bg-white shadow-[0_20px_45px_-16px_rgba(24,39,29,0.2)] ring-1 ring-[#18271D]'
                    : 'border-[#E7E3DA] bg-white hover:border-[#D5B77A]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${
                        tier.featured
                          ? 'bg-[#18271D] text-[#FBE8AC]'
                          : 'bg-[#FAF6EE] text-[#9A5A17]'
                      }`}
                    >
                      {tier.badge}
                    </span>
                    {isSelected && (
                      <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#18271D]">
                        Selected
                      </span>
                    )}
                  </div>

                  <h2 className="mt-4 font-editorial text-2xl text-[#171916]">{tier.id}</h2>

                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-editorial text-3xl font-semibold text-[#171916]">
                      {tier.annualFee}
                    </span>
                    <span className="text-xs font-medium text-[#5B4632]">/ year</span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-[#9A5A17]">{tier.joiningNote}</p>

                  <p className="mt-3 text-xs leading-relaxed text-[#49372B]">{tier.summary}</p>

                  <ul className="mt-5 space-y-2.5 border-t border-[#EAE0D0] pt-5">
                    {tier.benefits.map((benefit) => (
                      <li key={benefit} className="flex items-start gap-2.5 text-xs leading-relaxed text-[#241B13]">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#9A5A17]" aria-hidden="true" />
                        <span>{benefit}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <span
                  className={`mt-6 block w-full px-4 py-2.5 text-center text-xs font-semibold uppercase tracking-[0.12em] transition-colors ${
                    isSelected
                      ? 'bg-[#18271D] text-[#F5F0E7]'
                      : 'border border-[#DCC8AD] bg-[#FAF6EE] text-[#241B13] hover:border-[#18271D] hover:bg-[#18271D] hover:text-[#F5F0E7]'
                  }`}
                >
                  {isSelected ? 'Selected Plan' : `Choose ${tier.id}`}
                </span>
              </div>
            );
          })}
        </div>

        {/* Highlights + Application Form */}
        <div className="mt-12 grid gap-10 lg:grid-cols-12 lg:items-start">
          <div className="space-y-4 lg:col-span-5">
            <h2 className="font-editorial text-2xl text-[#171916]">Why Members Join</h2>
            {CORE_HIGHLIGHTS.map((b) => {
              const Icon = b.icon;
              return (
                <div key={b.title} className="flex gap-3.5 rounded-xl border border-[#EAE0D0] bg-white p-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FAF6EE] text-[#9A5A17]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#241B13]">{b.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#5B4632]">{b.description}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-[#E7E3DA] bg-white p-8 shadow-[0_18px_45px_-18px_rgba(36,27,19,0.12)]">
              {submittedRef ? (
                <div className="py-8 text-center">
                  <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-700" aria-hidden="true" />
                  <h2 className="mt-4 font-editorial text-3xl text-[#171916]">Membership Request Received</h2>
                  <p className="mt-2 text-sm text-[#49372B]">
                    Thank you, <strong className="font-semibold text-[#171916]">{submittedName}</strong>. Your{' '}
                    <strong className="font-semibold text-[#171916]">
                      {submittedTier.id} ({submittedTier.annualFee} / year)
                    </strong>{' '}
                    request is with our membership committee. We will respond within 48 hours.
                  </p>
                  <p className="mt-4 inline-block rounded-lg border border-[#D5B77A]/60 bg-[#FAF6EE] px-4 py-2 font-mono text-xs font-semibold text-[#5B4632]">
                    Reference: {submittedRef}
                  </p>
                  <div className="mt-8 flex flex-wrap justify-center gap-3">
                    {guestSession && (
                      <Link
                        to={ROUTES.guest.profile}
                        className="inline-flex items-center justify-center bg-[#18271D] px-6 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#F5F0E7] hover:bg-[#24382B]"
                      >
                        View My Profile
                      </Link>
                    )}
                    <Link
                      to={ROUTES.villas}
                      className="inline-flex items-center justify-center border border-[#DCC8AD] bg-[#FAF6EE] px-6 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#241B13] hover:bg-[#F4D9A0]/40"
                    >
                      Explore Villas
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setSubmittedRef(null);
                        reset({
                          fullName: guestSession?.user.full_name ?? '',
                          email: guestSession?.user.email ?? '',
                          phone: guestSession?.user.mobile ?? '',
                          preferredRegion: 'Cotswolds',
                          tier: selectedTier.id,
                        });
                      }}
                      className="inline-flex items-center justify-center border border-[#DCC8AD] px-6 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#241B13] hover:bg-[#FAF6EE]"
                    >
                      New Request
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <h2 className="font-editorial text-2xl text-[#171916]">Complete Membership Request</h2>
                  <p className="mt-1 text-xs text-[#5B4632]">
                    {guestSession
                      ? 'Confirm your phone number, preferred region, and plan below.'
                      : 'Enter your details below and our private client team will be in touch.'}
                  </p>

                  <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
                    <Input
                      label="Full Name"
                      type="text"
                      autoComplete="name"
                      error={errors.fullName?.message}
                      {...register('fullName')}
                    />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Input
                        label="Email"
                        type="email"
                        autoComplete="email"
                        error={errors.email?.message}
                        {...register('email')}
                      />
                      <Input
                        label="Phone Number"
                        type="tel"
                        autoComplete="tel"
                        placeholder="+44 7700 900077"
                        error={errors.phone?.message}
                        {...register('phone')}
                      />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="block text-xs font-medium uppercase tracking-[0.08em] text-[#343832]">
                        Preferred Region
                        <select
                          {...register('preferredRegion')}
                          className="mt-1.5 w-full rounded-none border border-[#D8D3C8] bg-white px-3 py-2.5 text-sm text-[#171916] focus:border-[#18271D] focus:outline-none"
                        >
                          <option value="Cotswolds">Cotswolds</option>
                          <option value="Cornwall">Cornwall</option>
                          <option value="Lake District">Lake District</option>
                          <option value="Scottish Highlands">Scottish Highlands</option>
                          <option value="London & Surrey">London &amp; Surrey</option>
                        </select>
                      </label>
                      <label className="block text-xs font-medium uppercase tracking-[0.08em] text-[#343832]">
                        Selected Tier
                        <select
                          {...register('tier')}
                          className="mt-1.5 w-full rounded-none border border-[#D8D3C8] bg-white px-3 py-2.5 text-sm text-[#171916] focus:border-[#18271D] focus:outline-none"
                        >
                          {MEMBERSHIP_TIERS.map((tier) => (
                            <option key={tier.id} value={tier.id}>
                              {tier.id} ({tier.annualFee}/yr)
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label className="block text-xs font-medium uppercase tracking-[0.08em] text-[#343832]">
                      Notes &amp; Travel Preferences (Optional)
                      <textarea
                        rows={3}
                        placeholder="Preferred travel seasons, party size, or special requirements..."
                        {...register('notes')}
                        className="mt-1.5 w-full rounded-none border border-[#D8D3C8] bg-white px-3 py-2.5 text-sm text-[#171916] placeholder:text-[#858B78] focus:border-[#18271D] focus:outline-none"
                      />
                    </label>

                    <div className="rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] p-4">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium text-[#241B13]">{selectedTier.id} Membership</span>
                        <span className="font-editorial text-lg font-semibold text-[#171916]">
                          {selectedTier.annualFee} <span className="text-xs font-normal text-[#5B4632]">/ year</span>
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#5B4632]">
                        {selectedTier.joiningNote}. No payment is taken today — billed only once your application is
                        approved.
                      </p>
                    </div>

                    <Button type="submit" variant="primary" size="lg" className="w-full" isLoading={isSubmitting}>
                      Request {selectedTier.id} Membership
                    </Button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
