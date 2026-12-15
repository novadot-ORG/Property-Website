import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar } from 'lucide-react';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';
import { cn } from '@/utils/cn';

export interface DateInputProps {
  id: string;
  value: string; // ISO YYYY-MM-DD or ''
  onChange: (isoDate: string) => void;
  min?: string; // ISO YYYY-MM-DD — dates before this are disabled
  /** Already-booked stays as inclusive ISO ranges ({ from, to }) whose days cannot be selected. */
  disabledRanges?: Array<{ from: string; to: string }>;
  className?: string;
}

const POPUP_WIDTH = 320;
const POPUP_HEIGHT = 360;

function isoToDisplay(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function parseIso(iso: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined;
  const [y, m, d] = iso.split('-').map(Number);
  if (y === undefined || m === undefined || d === undefined) return undefined;
  return new Date(y, m - 1, d);
}

function toIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function todayIso(): string {
  const now = new Date();
  return toIso(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
}

function digitsToDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  let dd = digits.slice(0, 2);
  if (dd.length === 2) {
    const dayNum = Number(dd);
    if (dayNum > 31) dd = '31';
    else if (dayNum === 0) dd = '01';
  }
  if (digits.length <= 2) return dd;

  let mm = digits.slice(2, 4);
  if (mm.length === 2) {
    const monthNum = Number(mm);
    if (monthNum > 12) mm = '12';
    else if (monthNum === 0) mm = '01';
  }
  if (digits.length <= 4) return `${dd}/${mm}`;

  let yyyy = digits.slice(4, 8);
  if (yyyy.length === 4) {
    const currentYear = new Date().getFullYear();
    const maxYear = currentYear + 3;
    const yearNum = Number(yyyy);
    if (yearNum < currentYear) yyyy = String(currentYear);
    else if (yearNum > maxYear) yyyy = String(maxYear);
  }
  return `${dd}/${mm}/${yyyy}`;
}

function displayToIso(display: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(display);
  if (!match) return null;
  const [, dStr, mStr, yStr] = match;
  const day = Number(dStr);
  const month = Number(mStr);
  const year = Number(yStr);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900) return null;
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return null;
  }
  return `${yStr}-${mStr}-${dStr}`;
}

export function DateInput({ id, value, onChange, min, disabledRanges, className }: DateInputProps) {
  const [text, setText] = useState(() => isoToDisplay(value));
  const [open, setOpen] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [popupPos, setPopupPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const wrapperRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setText(isoToDisplay(value));
  }, [value]);

  const openCalendar = () => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (rect) {
      let top = rect.bottom + 8;
      if (top + POPUP_HEIGHT > window.innerHeight - 8) {
        top = Math.max(8, rect.top - POPUP_HEIGHT - 8);
      }
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - POPUP_WIDTH - 8));
      setPopupPos({ top, left });
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const closeOnScrollOrResize = () => setOpen(false);
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    window.addEventListener('scroll', closeOnScrollOrResize, true);
    window.addEventListener('resize', closeOnScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
      window.removeEventListener('scroll', closeOnScrollOrResize, true);
      window.removeEventListener('resize', closeOnScrollOrResize);
    };
  }, [open]);

  // Nothing before today can ever be selected (min can only push this later).
  const today = todayIso();
  const earliestIso = min && min > today ? min : today;
  const earliestDate = parseIso(earliestIso) ?? new Date();

  const disabledMatchers = useMemo(() => {
    const matchers: Array<Date | { from: Date; to: Date } | { before: Date }> = [];
    const earliest = parseIso(earliestIso);
    if (earliest) matchers.push({ before: earliest });
    for (const range of disabledRanges ?? []) {
      const from = parseIso(range.from);
      const to = parseIso(range.to);
      if (from && to) matchers.push({ from, to });
    }
    return matchers;
  }, [earliestIso, disabledRanges]);

  const isDisabledIso = (iso: string): boolean => {
    if (iso < earliestIso) return true;
    return (disabledRanges ?? []).some((r) => iso >= r.from && iso <= r.to);
  };

  const disabledMessage = (iso: string): string =>
    iso < earliestIso
      ? 'Past dates cannot be selected — please choose today or a future date.'
      : 'This date is already booked — please choose another date.';

  const selectedDate = parseIso(value);
  const initialMonth = selectedDate && selectedDate >= earliestDate ? selectedDate : earliestDate;

  const handleTextChange = (raw: string) => {
    const formatted = digitsToDisplay(raw);
    setText(formatted);
    if (formatted === '') {
      setLocalError(null);
      onChange('');
      return;
    }
    const iso = displayToIso(formatted);
    if (iso) {
      if (isDisabledIso(iso)) {
        setLocalError(disabledMessage(iso));
        return;
      }
      setLocalError(null);
      onChange(iso);
    }
  };

  const handleSelect = (day: Date | undefined) => {
    if (!day) return;
    const iso = toIso(day);
    if (isDisabledIso(iso)) {
      setLocalError(disabledMessage(iso));
      return;
    }
    setLocalError(null);
    onChange(iso);
    setOpen(false);
  };

  return (
    <div className="relative" ref={wrapperRef}>
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          value={text}
          onClick={() => {
            if (!open) openCalendar();
          }}
          onChange={(e) => handleTextChange(e.target.value)}
          placeholder="DD/MM/YYYY"
          aria-label={id === 'booking-checkin' ? 'Check-in date' : 'Check-out date'}
          className={cn(
            'w-full border border-[#EAE0D0] bg-[#FAF6EE]/50 py-2.5 pr-9 pl-3 text-sm text-[#241B13] placeholder:text-[#5B4632]/55 focus:border-[#5B4632]',
            localError && 'border-red-400',
            className
          )}
        />
        <button
          type="button"
          onClick={() => (open ? setOpen(false) : openCalendar())}
          aria-expanded={open}
          aria-label="Open calendar picker"
          className="absolute right-1 flex h-9 w-9 cursor-pointer items-center justify-center text-[#5B4632] hover:text-[#9A5A17]"
        >
          <Calendar className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {localError && (
        <p role="alert" className="mt-1 text-[11px] font-medium text-red-700">
          {localError}
        </p>
      )}
      {open &&
        createPortal(
          <div
            ref={popoverRef}
            className="fixed z-[100] w-[320px] rounded-xl border border-[#EAE0D0] bg-white p-2 shadow-xl"
            style={{ top: popupPos.top, left: popupPos.left, '--rdp-accent-color': '#5B4632' } as React.CSSProperties}
          >
            <DayPicker
              mode="single"
              selected={selectedDate}
              onSelect={handleSelect}
              disabled={disabledMatchers}
              startMonth={earliestDate}
              defaultMonth={initialMonth}
            />
          </div>,
          document.body
        )}
    </div>
  );
}
