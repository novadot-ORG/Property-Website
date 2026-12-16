import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface TimeInputProps {
  id?: string;
  value: string; // "HH:MM" (24h) or ""
  onChange: (hhmm: string) => void;
  className?: string;
  placeholder?: string;
  align?: 'left' | 'right';
}

const HOURS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
const MINUTES = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];
const PERIODS = ['AM', 'PM'] as const;

function parse24h(value: string): { hour: string; minute: string; period: 'AM' | 'PM' } | null {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return null;
  const [hStr, mStr] = value.split(':');
  const h24 = Number(hStr);
  const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    hour: String(h12).padStart(2, '0'),
    minute: mStr ?? '00',
    period,
  };
}

function to24h(hour: string, minute: string, period: 'AM' | 'PM'): string {
  let h = Number(hour) % 12;
  if (period === 'PM') h += 12;
  return `${String(h).padStart(2, '0')}:${minute}`;
}

export function TimeInput({
  id,
  value,
  onChange,
  className,
  placeholder = '--:-- --',
  align = 'left',
}: TimeInputProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const parsed = parse24h(value);
  const [draftHour, setDraftHour] = useState<string>(parsed?.hour ?? '09');
  const [draftMinute, setDraftMinute] = useState<string>(parsed?.minute ?? '00');
  const [draftPeriod, setDraftPeriod] = useState<'AM' | 'PM'>(parsed?.period ?? 'AM');
  const [picked, setPicked] = useState<{ hour: boolean; minute: boolean; period: boolean }>({
    hour: false,
    minute: false,
    period: false,
  });

  useEffect(() => {
    const p = parse24h(value);
    if (p) {
      setDraftHour(p.hour);
      setDraftMinute(p.minute);
      setDraftPeriod(p.period);
    }
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleOpenToggle = () => {
    if (!open) {
      setPicked({ hour: false, minute: false, period: false });
    }
    setOpen((prev) => !prev);
  };

  const applySelection = (
    nextHour: string,
    nextMinute: string,
    nextPeriod: 'AM' | 'PM',
    nextPicked: { hour: boolean; minute: boolean; period: boolean }
  ) => {
    setDraftHour(nextHour);
    setDraftMinute(nextMinute);
    setDraftPeriod(nextPeriod);
    setPicked(nextPicked);
    onChange(to24h(nextHour, nextMinute, nextPeriod));

    if (nextPicked.hour && nextPicked.minute && nextPicked.period) {
      setOpen(false);
    }
  };

  const displayLabel = parsed ? `${parsed.hour}:${parsed.minute} ${parsed.period}` : placeholder;

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        onClick={handleOpenToggle}
        aria-expanded={open}
        className={cn(
          'flex w-full items-center justify-between text-left focus:outline-none',
          className
        )}
      >
        <span className={parsed ? 'text-[#241B13]' : 'text-[#5B4632]/60'}>{displayLabel}</span>
        <Clock className="h-4 w-4 shrink-0 text-[#5B4632]" aria-hidden="true" />
      </button>

      {open && (
        <div
          className={cn(
            'absolute z-50 mt-2 w-60 rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] p-3 shadow-[0_18px_45px_-12px_rgba(36,27,19,0.25)]',
            align === 'right' ? 'right-0' : 'left-0'
          )}
        >
          <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#9A5A17]">
            <span>Select Hour · Min · AM/PM</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {/* Hours */}
            <div className="max-h-44 overflow-y-auto pr-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              <p className="mb-1 text-center text-[10px] font-semibold uppercase text-[#5B4632]">Hr</p>
              <div className="space-y-1">
                {HOURS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() =>
                      applySelection(h, draftMinute, draftPeriod, { ...picked, hour: true })
                    }
                    className={cn(
                      'w-full rounded-lg py-1 text-xs font-medium transition-colors',
                      draftHour === h && picked.hour
                        ? 'bg-[#241B13] text-[#F4D9A0]'
                        : draftHour === h && parsed
                          ? 'bg-[#EFE7D8] text-[#241B13]'
                          : 'text-[#5B4632] hover:bg-[#FAF6EE]'
                    )}
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>

            {/* Minutes */}
            <div className="max-h-44 overflow-y-auto pr-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              <p className="mb-1 text-center text-[10px] font-semibold uppercase text-[#5B4632]">Min</p>
              <div className="space-y-1">
                {MINUTES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      applySelection(draftHour, m, draftPeriod, { ...picked, minute: true })
                    }
                    className={cn(
                      'w-full rounded-lg py-1 text-xs font-medium transition-colors',
                      draftMinute === m && picked.minute
                        ? 'bg-[#241B13] text-[#F4D9A0]'
                        : draftMinute === m && parsed
                          ? 'bg-[#EFE7D8] text-[#241B13]'
                          : 'text-[#5B4632] hover:bg-[#FAF6EE]'
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {/* AM / PM */}
            <div>
              <p className="mb-1 text-center text-[10px] font-semibold uppercase text-[#5B4632]">Period</p>
              <div className="space-y-1">
                {PERIODS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() =>
                      applySelection(draftHour, draftMinute, p, { ...picked, period: true })
                    }
                    className={cn(
                      'w-full rounded-lg py-1.5 text-xs font-semibold transition-colors',
                      draftPeriod === p && picked.period
                        ? 'bg-[#241B13] text-[#F4D9A0]'
                        : draftPeriod === p && parsed
                          ? 'bg-[#EFE7D8] text-[#241B13]'
                          : 'text-[#5B4632] hover:bg-[#FAF6EE]'
                    )}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
