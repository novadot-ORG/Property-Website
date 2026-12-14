import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, MapPin, Search, Users } from 'lucide-react';
import { ROUTES } from '@/constants/routes';
import { DateInput } from '@/components/ui/DateInput';

const REGIONS = [
  'All',
  'Cotswolds',
  'Cornwall',
  'Scottish Highlands',
  'Lake District',
  'Surrey Hills',
  'Northumberland',
  'London',
];

const labelClassName =
  'mb-1.5 flex items-center gap-1.5 text-[11px] font-medium tracking-[0.12em] uppercase text-[#49372B]';
const fieldClassName =
  'w-full border border-[#DCC8AD] bg-white px-3 py-2.5 text-sm text-[#29251F] focus:border-[#18271D]';
// Theme the shared DateInput field + calendar toggle for this panel only.
const dateFieldClassName =
  '[&_input]:border-[#DCC8AD] [&_input]:bg-white [&_input]:text-[#29251F] [&_input:focus]:border-[#18271D] [&_button]:text-[#B9975B]';

function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function VillaSearchBar() {
  const navigate = useNavigate();
  const [region, setRegion] = useState('All');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [adults, setAdults] = useState('2');
  const [children, setChildren] = useState('0');
  const today = todayIso();

  const handleCheckInChange = (iso: string) => {
    setCheckIn(iso);
    // Keep check-out selectable: clear it if it is no longer after the new check-in.
    if (iso && checkOut && checkOut <= iso) setCheckOut('');
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (region !== 'All') params.set('region', region);
    if (checkIn) params.set('checkIn', checkIn);
    if (checkOut) params.set('checkOut', checkOut);
    if (adults) params.set('adults', adults);
    if (children) params.set('children', children);
    const total = (Number(adults) || 0) + (Number(children) || 0);
    if (total > 0) params.set('guests', String(total));

    const query = params.toString();
    navigate(query ? `${ROUTES.villas}?${query}` : ROUTES.villas);
  };

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Search private villas"
      className="grid grid-cols-1 gap-5 border border-[#DCC8AD] bg-[#F5F0E7] p-5 shadow-[0_24px_55px_-24px_rgba(24,39,29,0.35)] md:grid-cols-2 lg:grid-cols-12 lg:items-stretch lg:gap-0 lg:p-0"
    >
      <div className="lg:col-span-3 lg:px-5 lg:py-5">
        <label htmlFor="search-region" className={labelClassName}>
          <MapPin className="h-3.5 w-3.5 text-[#B9975B]" aria-hidden="true" />
          Destination
        </label>
        <select
          id="search-region"
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          className={fieldClassName}
        >
          {REGIONS.map((r) => (
            <option key={r} value={r}>
              {r === 'All' ? 'All UK Regions' : r}
            </option>
          ))}
        </select>
      </div>

      <div className="lg:col-span-2 lg:border-l lg:border-[#DCC8AD] lg:px-5 lg:py-5">
        <label htmlFor="search-checkin" className={labelClassName}>
          <Calendar className="h-3.5 w-3.5 text-[#B9975B]" aria-hidden="true" />
          Check In
        </label>
        <div className={dateFieldClassName}>
          <DateInput id="search-checkin" value={checkIn} min={today} onChange={handleCheckInChange} />
        </div>
      </div>

      <div className="lg:col-span-2 lg:border-l lg:border-[#DCC8AD] lg:px-5 lg:py-5">
        <label htmlFor="search-checkout" className={labelClassName}>
          <Calendar className="h-3.5 w-3.5 text-[#B9975B]" aria-hidden="true" />
          Check Out
        </label>
        <div className={dateFieldClassName}>
          <DateInput
            id="search-checkout"
            value={checkOut}
            min={checkIn || today}
            onChange={setCheckOut}
          />
        </div>
      </div>

      <div className="lg:col-span-3 lg:border-l lg:border-[#DCC8AD] lg:px-5 lg:py-5">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="search-adults" className={labelClassName}>
              <Users className="h-3.5 w-3.5 text-[#B9975B]" aria-hidden="true" />
              Adults
            </label>
            <select
              id="search-adults"
              value={adults}
              onChange={(e) => setAdults(e.target.value)}
              className="w-full border border-[#DCC8AD] bg-white px-2.5 py-2.5 text-sm text-[#29251F] focus:border-[#18271D]"
            >
              <option value="">Select Adults</option>
              {[1, 2, 4, 6, 8, 10, 12, 14].map((count) => (
                <option key={count} value={String(count)}>
                  {count} {count === 1 ? 'Adult' : 'Adults'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="search-children"
              className="mb-1.5 block text-[11px] font-medium tracking-[0.12em] uppercase text-[#49372B]"
            >
              Children
            </label>
            <select
              id="search-children"
              value={children}
              onChange={(e) => setChildren(e.target.value)}
              className="w-full border border-[#DCC8AD] bg-white px-2.5 py-2.5 text-sm text-[#29251F] focus:border-[#18271D]"
            >
              {[0, 1, 2, 3, 4, 5, 6].map((count) => (
                <option key={count} value={String(count)}>
                  {count} {count === 1 ? 'Child' : 'Children'}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="md:col-span-2 lg:col-span-2 lg:border-l lg:border-[#DCC8AD]">
        <button
          type="submit"
          className="inline-flex h-full w-full items-center justify-center gap-2 bg-[#18271D] px-6 py-3 text-sm font-medium tracking-[0.06em] uppercase text-[#F5F0E7] transition-colors hover:bg-[#2A4633]"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
          <span>Search</span>
        </button>
      </div>
    </form>
  );
}
