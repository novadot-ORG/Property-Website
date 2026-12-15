import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2, ShieldCheck, Sparkles, Compass } from 'lucide-react';
import { PageHead } from '@/components/common/PageHead';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/constants/routes';

const membershipSchema = z.object({
  fullName: z.string().min(2, 'Please enter your full name.'),
  email: z.string().email('Please enter a valid email address.'),
  phone: z
    .string()
    .min(7, 'Please enter a valid phone number.')
    .regex(/^[+0-9][0-9\s\-()]{6,19}$/, 'Please enter a valid phone number.'),
  preferredRegion: z.string().min(2, 'Please select a preferred region.'),
  tier: z.enum(['Founding Member', 'Private Estate', 'Seasonal Retreat']),
  notes: z.string().optional(),
});

type MembershipFormValues = z.infer<typeof membershipSchema>;

const BENEFITS = [
  {
    icon: Sparkles,
    title: 'Priority Villa Access',
    description: 'Early-release booking windows across all 18 AUREVA estates before public availability.',
  },
  {
    icon: Compass,
    title: 'Dedicated Concierge',
    description: '24/7 private travel, chef, chauffeur, and bespoke itinerary curation.',
  },
  {
    icon: ShieldCheck,
    title: 'Member-Only Privileges',
    description: 'Complimentary late checkout, welcome cellar pairing, and preferred seasonal rates.',
  },
];

export function RequestMembershipPage() {
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [submittedName, setSubmittedName] = useState<string>('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<MembershipFormValues>({
    resolver: zodResolver(membershipSchema),
    defaultValues: {
      preferredRegion: 'Cotswolds',
      tier: 'Private Estate',
    },
  });

  const onSubmit = async (values: MembershipFormValues) => {
    const ref = `MEM-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    setSubmittedName(values.fullName);
    setSubmittedRef(ref);
  };

  return (
    <>
      <PageHead
        title="Request Membership — AUREVA"
        description="Apply for private membership with AUREVA Luxury Villas."
      />

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9A5A17]">
              Private Membership
            </p>
            <h1 className="mt-3 font-editorial text-4xl leading-tight text-[#171916] sm:text-5xl">
              Request AUREVA Membership
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-[#49372B]">
              Membership is by invitation or application, granting private access to our curated portfolio of
              countryside estates, coastal sanctuaries, and highland retreats.
            </p>

            <div className="mt-8 space-y-5">
              {BENEFITS.map((b) => {
                const Icon = b.icon;
                return (
                  <div key={b.title} className="flex gap-3.5 rounded-xl border border-[#EAE0D0] bg-white p-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FAF6EE] text-[#9A5A17]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-[#241B13]">{b.title}</h2>
                      <p className="mt-1 text-xs leading-relaxed text-[#5B4632]">{b.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-[#E7E3DA] bg-white p-8 shadow-[0_18px_45px_-18px_rgba(36,27,19,0.12)]">
              {submittedRef ? (
                <div className="py-8 text-center">
                  <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-700" aria-hidden="true" />
                  <h2 className="mt-4 font-editorial text-3xl text-[#171916]">Application Received</h2>
                  <p className="mt-2 text-sm text-[#49372B]">
                    Thank you, <strong className="font-semibold text-[#171916]">{submittedName}</strong>. Our
                    membership committee will review your request and respond within 48 hours.
                  </p>
                  <p className="mt-4 inline-block rounded-lg border border-[#D5B77A]/60 bg-[#FAF6EE] px-4 py-2 font-mono text-xs font-semibold text-[#5B4632]">
                    Reference: {submittedRef}
                  </p>
                  <div className="mt-8 flex justify-center gap-3">
                    <Link
                      to={ROUTES.villas}
                      className="inline-flex items-center justify-center bg-[#18271D] px-6 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#F5F0E7] hover:bg-[#24382B]"
                    >
                      Explore Villas
                    </Link>
                    <button
                      type="button"
                      onClick={() => setSubmittedRef(null)}
                      className="inline-flex items-center justify-center border border-[#DCC8AD] px-6 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#241B13] hover:bg-[#FAF6EE]"
                    >
                      New Request
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <h2 className="font-editorial text-2xl text-[#171916]">Membership Application</h2>
                  <p className="mt-1 text-xs text-[#5B4632]">
                    Complete your details below and our private client team will be in touch.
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
                        Membership Tier
                        <select
                          {...register('tier')}
                          className="mt-1.5 w-full rounded-none border border-[#D8D3C8] bg-white px-3 py-2.5 text-sm text-[#171916] focus:border-[#18271D] focus:outline-none"
                        >
                          <option value="Founding Member">Founding Member</option>
                          <option value="Private Estate">Private Estate</option>
                          <option value="Seasonal Retreat">Seasonal Retreat</option>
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
                    <Button type="submit" variant="primary" size="lg" className="w-full" isLoading={isSubmitting}>
                      Submit Membership Request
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
