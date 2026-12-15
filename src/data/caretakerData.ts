import { VILLAS_DATA } from '@/data/villas';

export interface CaretakerStockItem {
  id: string;
  name: string;
  category: 'Clothes & Linen' | 'Guest Amenities' | 'Cleaning Supplies';
  available: number;
  required: number;
  backup: number;
  inLaundry?: number;
  laundrySentTime?: string;
  laundryReturnEta?: string;
  unit: string;
}

export interface CaretakerChecklistItem {
  id: string;
  task: string;
  done: boolean;
  time: string;
}

export interface CaretakerVillaData {
  id: string;
  name: string;
  location: string;
  earnedCommissionGbp: number;
  onTimeRatePct: number;
  checklist: CaretakerChecklistItem[];
  stock: CaretakerStockItem[];
  notesLog: Array<{ time: string; text: string }>;
}

export interface CaretakerProfile {
  id: string;
  email: string;
  password: string;
  name: string;
  commissionRatePct: number;
  assignedVillas: CaretakerVillaData[];
}

export const CARETAKER_PROFILES: CaretakerProfile[] = [
  {
    id: 'CTK-01',
    email: 'arthur@aureva.co.uk',
    password: 'Caretaker123!',
    name: 'Arthur Pendelton',
    commissionRatePct: 4.5,
    assignedVillas: [
      {
        id: 'VILLA-01',
        name: 'Ashbourne Manor',
        location: 'Burford, Oxfordshire',
        earnedCommissionGbp: 1280,
        onTimeRatePct: 98,
        checklist: [
          { id: 'v1-chk-1', task: 'Morning shift check-in & perimeter walk', done: true, time: '08:00 AM' },
          { id: 'v1-chk-2', task: 'Verify Master Bedroom & Guest Suites linen', done: true, time: '08:30 AM' },
          { id: 'v1-chk-3', task: 'Issue cleaning products to Room Cleaner', done: false, time: 'Pending' },
          { id: 'v1-chk-4', task: 'Dispatch dirty laundry batch & check backup clothes', done: false, time: 'Pending' },
          { id: 'v1-chk-5', task: 'Verify shampoo, brush, paste & soap counts', done: false, time: 'Pending' },
        ],
        stock: [
          { id: 'v1-st-1', name: 'Bath Towels', category: 'Clothes & Linen', available: 16, required: 20, backup: 8, inLaundry: 6, laundrySentTime: '09:30 AM', laundryReturnEta: '01:30 PM (4 hrs)', unit: 'pcs' },
          { id: 'v1-st-2', name: 'Bedsheets (King)', category: 'Clothes & Linen', available: 12, required: 12, backup: 6, inLaundry: 4, laundrySentTime: '10:00 AM', laundryReturnEta: 'Tomorrow 10:00 AM (1 day)', unit: 'sets' },
          { id: 'v1-st-3', name: 'Guest Essentials (Shampoo, Brush, Paste & Soap)', category: 'Guest Amenities', available: 8, required: 12, backup: 4, unit: 'kits' },
          { id: 'v1-st-7', name: 'Floor Cleaner & Disinfectant', category: 'Cleaning Supplies', available: 3, required: 6, backup: 2, unit: 'bottles' },
          { id: 'v1-st-8', name: 'Laundry Detergent', category: 'Cleaning Supplies', available: 5, required: 5, backup: 3, unit: 'packs' },
        ],
        notesLog: [
          { time: '08:02 AM', text: 'Ashbourne Manor: Checked in on time. Inspected ground-floor suites and laundry.' },
        ],
      },
      {
        id: 'VILLA-11',
        name: 'Cotswold Water Mill',
        location: 'Bibury, Gloucestershire',
        earnedCommissionGbp: 760,
        onTimeRatePct: 95,
        checklist: [
          { id: 'v11-chk-1', task: 'Inspect mill-stream terrace & guest entrance', done: true, time: '09:15 AM' },
          { id: 'v11-chk-2', task: 'Restock ensuite shampoo, brush & paste', done: false, time: 'Pending' },
          { id: 'v11-chk-3', task: 'Collect dirty bedsheets for laundry run', done: false, time: 'Pending' },
        ],
        stock: [
          { id: 'v11-st-1', name: 'Bath Towels', category: 'Clothes & Linen', available: 12, required: 12, backup: 5, unit: 'pcs' },
          { id: 'v11-st-2', name: 'Bedsheets (King)', category: 'Clothes & Linen', available: 6, required: 8, backup: 2, unit: 'sets' },
          { id: 'v11-st-3', name: 'Guest Essentials (Shampoo, Brush, Paste & Soap)', category: 'Guest Amenities', available: 6, required: 8, backup: 2, unit: 'kits' },
          { id: 'v11-st-5', name: 'Floor Cleaner & Disinfectant', category: 'Cleaning Supplies', available: 4, required: 4, backup: 2, unit: 'bottles' },
        ],
        notesLog: [
          { time: '09:15 AM', text: 'Cotswold Water Mill: Mill-stream patio cleared; 2 bedsheet sets needed from backup.' },
        ],
      },
    ],
  },
  {
    id: 'CTK-02',
    email: 'clara@aureva.co.uk',
    password: 'Caretaker123!',
    name: 'Clara Higgins',
    commissionRatePct: 4.5,
    assignedVillas: [
      {
        id: 'VILLA-02',
        name: 'Penryn Cliff House',
        location: 'St Mawes, Cornwall',
        earnedCommissionGbp: 1040,
        onTimeRatePct: 96,
        checklist: [
          { id: 'v2-chk-1', task: 'Morning shift check-in & coastal terrace check', done: true, time: '08:05 AM' },
          { id: 'v2-chk-2', task: 'Issue cleaning products to Room Cleaner', done: false, time: 'Pending' },
          { id: 'v2-chk-3', task: 'Verify shampoo, brush, paste & soap counts', done: false, time: 'Pending' },
        ],
        stock: [
          { id: 'v2-st-1', name: 'Bath Towels', category: 'Clothes & Linen', available: 14, required: 16, backup: 6, inLaundry: 5, laundrySentTime: '08:45 AM', laundryReturnEta: '02:45 PM (6 hrs)', unit: 'pcs' },
          { id: 'v2-st-2', name: 'Bedsheets (King)', category: 'Clothes & Linen', available: 10, required: 10, backup: 4, inLaundry: 3, laundrySentTime: '11:00 AM', laundryReturnEta: 'Tomorrow 11:00 AM (1 day)', unit: 'sets' },
          { id: 'v2-st-3', name: 'Guest Essentials (Shampoo, Brush, Paste & Soap)', category: 'Guest Amenities', available: 9, required: 10, backup: 4, unit: 'kits' },
          { id: 'v2-st-7', name: 'Floor Cleaner & Disinfectant', category: 'Cleaning Supplies', available: 4, required: 6, backup: 2, unit: 'bottles' },
        ],
        notesLog: [
          { time: '08:05 AM', text: 'Penryn Cliff House: Coastal sauna & terrace inspected; 2 bath towels requested.' },
        ],
      },
      {
        id: 'VILLA-10',
        name: 'St Ives Horizon Villa',
        location: 'Carbis Bay, Cornwall',
        earnedCommissionGbp: 890,
        onTimeRatePct: 99,
        checklist: [
          { id: 'v10-chk-1', task: 'Check ocean-view balconies & glass doors', done: true, time: '10:00 AM' },
          { id: 'v10-chk-2', task: 'Prepare welcome amenity kits for 4 guests', done: true, time: '10:25 AM' },
          { id: 'v10-chk-3', task: 'Verify backup pool towels & bathrobes', done: false, time: 'Pending' },
          { id: 'v10-chk-4', task: 'Issue floor cleaner & cloths to Room Cleaner', done: false, time: 'Pending' },
        ],
        stock: [
          { id: 'v10-st-1', name: 'Bath Towels', category: 'Clothes & Linen', available: 12, required: 12, backup: 6, unit: 'pcs' },
          { id: 'v10-st-2', name: 'Pool Towels', category: 'Clothes & Linen', available: 5, required: 8, backup: 2, unit: 'pcs' },
          { id: 'v10-st-3', name: 'Guest Essentials (Shampoo, Brush, Paste & Soap)', category: 'Guest Amenities', available: 8, required: 8, backup: 4, unit: 'kits' },
          { id: 'v10-st-6', name: 'Floor Cleaner & Disinfectant', category: 'Cleaning Supplies', available: 5, required: 5, backup: 2, unit: 'bottles' },
        ],
        notesLog: [
          { time: '10:00 AM', text: 'St Ives Horizon Villa: Welcome kits staged; 3 pool towels needed before 4 PM.' },
        ],
      },
    ],
  },
];

const STORAGE_KEY = 'aureva_caretaker_state_v3';

export function loadCaretakerProfiles(): CaretakerProfile[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(CARETAKER_PROFILES);
    return JSON.parse(raw) as CaretakerProfile[];
  } catch {
    return structuredClone(CARETAKER_PROFILES);
  }
}

export function saveCaretakerProfiles(profiles: CaretakerProfile[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
  } catch {
    // ignore storage quota errors
  }
}

export function assignedVillasForEmail(email?: string | null): CaretakerVillaData[] {
  const match = email?.trim().toLowerCase().match(/^ops([1-9])@aureva\.co\.uk$/);
  if (!match) return CARETAKER_PROFILES[0]?.assignedVillas ?? [];
  const idx = Number(match[1]) - 1;
  const pair = VILLAS_DATA.slice(idx * 2, idx * 2 + 2);
  const template = CARETAKER_PROFILES[0]!.assignedVillas[0]!;
  return pair.map((v, i) => ({
    ...structuredClone(template),
    id: `VILLA-${String(idx * 2 + i + 1).padStart(2, '0')}`,
    name: v.name,
    location: v.location,
  }));
}
