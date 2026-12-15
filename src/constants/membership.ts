export type MembershipTierId = 'Seasonal Retreat' | 'Private Estate' | 'Founding Member';

export interface MembershipTier {
  id: MembershipTierId;
  badge: string;
  annualFee: string;
  joiningNote: string;
  summary: string;
  featured?: boolean;
  benefits: string[];
}

export const MEMBERSHIP_TIERS: MembershipTier[] = [
  {
    id: 'Seasonal Retreat',
    badge: 'Essential',
    annualFee: '£1,800',
    joiningNote: 'No joining fee · Billed annually',
    summary: 'Ideal for guests planning 1–2 UK countryside or coastal escapes each year.',
    benefits: [
      '5% member savings on all 18 AUREVA estates year-round',
      '48-hour early access to new seasonal villa releases',
      'Complimentary 2:00 PM late checkout (subject to availability)',
      'Direct concierge desk support (08:00 – 21:00 GMT)',
    ],
  },
  {
    id: 'Private Estate',
    badge: 'Most Popular',
    annualFee: '£4,500',
    joiningNote: 'No joining fee · Includes £1,000 stay credit',
    summary: 'Designed for families and frequent hosts seeking priority dates and bespoke dining.',
    featured: true,
    benefits: [
      '10% member savings on all villa bookings + £1,000 annual stay credit',
      '14-day priority booking window before public release',
      'Complimentary welcome cellar pairing & 1 private chef dinner per stay',
      '24/7 dedicated concierge & complimentary local chauffeur transfers',
    ],
  },
  {
    id: 'Founding Member',
    badge: 'Flagship',
    annualFee: '£9,500',
    joiningNote: 'No joining fee · Includes £3,000 stay credit',
    summary: 'Full private-estate access with peak-season guarantees and turnkey hospitality.',
    benefits: [
      '15% member savings on all villa bookings + £3,000 annual stay credit',
      '30-day exclusive access to peak summer, Easter & festive dates',
      'Complimentary daily housekeeping, private chef & airport transfers',
      'Guaranteed 12:00 PM early check-in and 4:00 PM late checkout',
    ],
  },
];

export interface GuestMembershipRecord {
  tierId: MembershipTierId;
  annualFee: string;
  preferredRegion: string;
  reference: string;
  status: 'Pending Review' | 'Active';
  requestedAt: string;
}

const STORAGE_KEY_PREFIX = 'aureva_guest_membership_';

function storageKey(email: string): string {
  return `${STORAGE_KEY_PREFIX}${email.trim().toLowerCase()}`;
}

export function getGuestMembership(email: string | undefined | null): GuestMembershipRecord | null {
  if (!email) return null;
  try {
    const raw = localStorage.getItem(storageKey(email));
    if (!raw) return null;
    return JSON.parse(raw) as GuestMembershipRecord;
  } catch {
    return null;
  }
}

export function saveGuestMembership(email: string, record: GuestMembershipRecord): void {
  try {
    localStorage.setItem(storageKey(email), JSON.stringify(record));
    window.dispatchEvent(new Event('aureva-guest-membership-changed'));
  } catch {
    // ignore storage errors
  }
}
