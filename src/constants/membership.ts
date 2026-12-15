export type MembershipTierId = 'Seasonal Retreat' | 'Private Estate' | 'Founding Member';

export interface MembershipTier {
  id: MembershipTierId;
  badge: string;
  annualFee: string;
  feeGbp: number;
  joiningNote: string;
  summary: string;
  featured?: boolean;
  benefits: string[];
}

export const MEMBERSHIP_TIERS: [MembershipTier, MembershipTier, ...MembershipTier[]] = [
  {
    id: 'Seasonal Retreat',
    badge: 'Essential',
    annualFee: '£1,800',
    feeGbp: 1800,
    joiningNote: 'No joining fee · Billed annually',
    summary: 'Ideal for guests planning 1–2 UK countryside or coastal escapes each year.',
    benefits: [
      '5% member savings on all AUREVA estates year-round',
      '48-hour early access to new seasonal villa releases',
      'Complimentary 2:00 PM late checkout (subject to availability)',
      'Direct concierge desk support (08:00 – 21:00 GMT)',
    ],
  },
  {
    id: 'Private Estate',
    badge: 'Most Popular',
    annualFee: '£4,500',
    feeGbp: 4500,
    joiningNote: 'No joining fee · Includes £1,000 stay credit',
    summary: 'Designed for families and frequent hosts seeking priority dates and bespoke dining.',
    featured: true,
    benefits: [
      'Member savings: 5% under 5 nights, 10% on 5+ nights + £1,000 annual stay credit',
      '14-day priority booking window before public release',
      'Complimentary welcome cellar pairing & 1 private chef dinner per stay',
      '24/7 dedicated concierge & complimentary local chauffeur transfers',
    ],
  },
  {
    id: 'Founding Member',
    badge: 'Flagship',
    annualFee: '£9,500',
    feeGbp: 9500,
    joiningNote: 'No joining fee · Includes £3,000 stay credit',
    summary: 'Full private-estate access with peak-season guarantees and turnkey hospitality.',
    benefits: [
      'Member savings: 5% under 5 nights, 10% at 5–9 nights, 15% at 10+ nights + £3,000 annual stay credit',
      '30-day exclusive access to peak summer, Easter & festive dates',
      'Complimentary daily housekeeping, private chef & airport transfers',
      'Guaranteed 12:00 PM early check-in and 4:00 PM late checkout',
    ],
  },
];

/**
 * Single-offer rule (never stacked) — mirrored by the server pricing engine:
 * non-members get the 2% direct saving only; active members get their tier
 * saving, which rises with stay length on the higher plans.
 */
export function discountPctFor(tierId: MembershipTierId | null | undefined, nights: number): number {
  if (!tierId) return 2;
  if (tierId === 'Private Estate') return nights >= 5 ? 10 : 5;
  if (tierId === 'Founding Member') {
    if (nights >= 10) return 15;
    if (nights >= 5) return 10;
    return 5;
  }
  return 5;
}

export function discountLabelFor(tierId: MembershipTierId | null | undefined, nights: number): string {
  if (!tierId) return 'Direct booking savings (2%)';
  if (tierId === 'Private Estate') {
    return nights >= 5
      ? 'Member savings — Private Estate, 5+ nights (10%)'
      : 'Member savings — Private Estate (5%)';
  }
  if (tierId === 'Founding Member') {
    if (nights >= 10) return 'Member savings — Founding Member, 10+ nights (15%)';
    if (nights >= 5) return 'Member savings — Founding Member, 5+ nights (10%)';
    return 'Member savings — Founding Member (5%)';
  }
  return 'Member savings — Seasonal Retreat (5%)';
}

export interface BookingPricing {
  nights: number;
  nightlyRateGbp: number;
  cleaningFeeGbp: number;
  minimumNights: number;
  maxGuests: number;
  accommodationGbp: number;
  conciergeFeeGbp: number;
  discountPct: number;
  discountLabel: string;
  discountKind: string;
  discountAmountGbp: number;
  subtotalGbp: number;
  totalGbp: number;
  membershipTierId: MembershipTierId | null;
}

/** Local mirror of the server pricing engine (fallback until the quote loads). */
export function computeBookingPricingLocal(input: {
  nightlyRateGbp: number;
  cleaningFeeGbp: number;
  minimumNights: number;
  maxGuests: number;
  nights: number;
  tierId: MembershipTierId | null;
}): BookingPricing {
  const accommodationGbp = input.nightlyRateGbp * input.nights;
  const conciergeFeeGbp = 0;
  const discountPct = discountPctFor(input.tierId, input.nights);
  const discountAmountGbp = Math.round((accommodationGbp * discountPct) / 100);
  const subtotalGbp = accommodationGbp + input.cleaningFeeGbp;
  return {
    nights: input.nights,
    nightlyRateGbp: input.nightlyRateGbp,
    cleaningFeeGbp: input.cleaningFeeGbp,
    minimumNights: input.minimumNights,
    maxGuests: input.maxGuests,
    accommodationGbp,
    conciergeFeeGbp,
    discountPct,
    discountLabel: discountLabelFor(input.tierId, input.nights),
    discountKind: input.tierId ? 'member' : 'direct',
    discountAmountGbp,
    subtotalGbp,
    totalGbp: subtotalGbp - discountAmountGbp,
    membershipTierId: input.tierId ?? null,
  };
}

export type MembershipStatus = 'Pending Review' | 'Active' | 'Expired' | 'Cancelled' | 'Inactive';

/** Server membership record (`/api/guest/membership`), mapped for the UI. */
export interface GuestMembershipRecord {
  id: string;
  tierId: MembershipTierId;
  annualFeeGbp: number;
  status: MembershipStatus;
  reference: string;
  periodStart: string | null;
  periodEnd: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface ApiMembershipRow {
  id: string;
  tier_id: MembershipTierId;
  annual_fee_gbp: number;
  status: MembershipStatus;
  reference: string;
  period_start: string | null;
  period_end: string | null;
  paid_at: string | null;
  created_at: string;
}

export function membershipFromApi(row: ApiMembershipRow | null | undefined): GuestMembershipRecord | null {
  if (!row) return null;
  return {
    id: row.id,
    tierId: row.tier_id,
    annualFeeGbp: Number(row.annual_fee_gbp || 0),
    status: row.status,
    reference: row.reference,
    periodStart: row.period_start ?? null,
    periodEnd: row.period_end ?? null,
    paidAt: row.paid_at ?? null,
    createdAt: row.created_at,
  };
}
