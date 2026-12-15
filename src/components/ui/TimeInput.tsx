import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface TimeInputProps {
  id: string;
  value: string; // 24h HH:MM or ''
  onChange: (value: string) => void;
  className?: string;
}

type Period = 'AM' | 'PM';

interface ParsedTime {
  hour12: string; // '01'..'12'
  minute: string; // '00'..'59'
  period: Period;
}

const HOURS_12 = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
const PERIODS: Period[] = ['AM', 'PM'];
const POPUP_WIDTH = 224;
const POPUP_HEIGHT = 240;

function parse24h(hhmm: string): ParsedTime | null {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const h24 = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h24) || !Number.isInteger(m) || h24 < 0 || h24 > 23 || m < 0 || m > 59) {
    return null;
  }
  const period: Period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    hour12: String(h12).padStart(2, '0'),
    minute: String(m).padStart(2, '0'),
    period,
  };
}

function to24h(hour12: string, minute: string, period: Period): string {
  let h = Number(hour12) % 12;
  if (period === 'PM') h += 12;
  return `${String(h).padStart(2, '0')}:${minute}`;
}

export function TimeInput({ id, value, onChange, className }: TimeInputProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [picked, setPicked] = useState<{ hour: boolean; minute: boolean; period: boolean }>({
    hour: false,
    minute: false,
    period: false,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  const parsed = parse24h(value);
  const activeHour = parsed?.hour12 ?? '12';
  const activeMinute = parsed?.minute ?? '00';
  const activePeriod: Period = parsed?.period ?? 'PM';

  const openPicker = () => {
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow >= POPUP_HEIGHT + 8
          ? rect.bottom + 4
          : Math.max(8, rect.top - POPUP_HEIGHT - 4);
      const left = Math.min(rect.left, Math.max(8, window.innerWidth - POPUP_WIDTH - 8));
      setCoords({ top, left });
    }
    setPicked({ hour: false, minute: false, period: false });
    setOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleSelectPart = (part: 'hour' | 'minute' | 'period', nextVal: string) => {
    const nextHour = part === 'hour' ? nextVal : activeHour;
    const nextMinute = part === 'minute' ? nextVal : activeMinute;
    const nextPeriod: Period = part === 'period' ? (nextVal as Period) : activePeriod;

    onChange(to24h(nextHour, nextMinute, nextPeriod));

    const nextPicked = { ...picked, [part]: true };
    setPicked(nextPicked);

    if (nextPicked.hour && nextPicked.minute && nextPicked.period) {
      setOpen(false);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        onClick={openPicker}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          'flex w-full cursor-pointer items-center justify-between border border-[#EAE0D0] bg-[#FAF6EE]/40 px-3 py-2 text-left text-sm transition-colors hover:border-[#D5B77A]',
          parsed ? 'text-[#241B13]' : 'text-[#5B4632]/70',
          open && 'border-[#9A5A17] ring-1 ring-[#9A5A17]/30',
          className
        )}
      >
        <span>{parsed ? `${parsed.hour12}:${parsed.minute} ${parsed.period}` : 'HH:MM'}</span>
        <Clock className="h-4 w-4 shrink-0 text-[#5B4632]" aria-hidden="true" />
      </button>

      {open &&
        createPortal(
          <div
            ref={popupRef}
            role="dialog"
            aria-label="Select time"
            style={{ top: coords.top, left: coords.left, width: POPUP_WIDTH, height: POPUP_HEIGHT }}
            className="fixed z-[120] grid grid-cols-3 overflow-hidden rounded-lg border border-[#EAE0D0] bg-white shadow-[0_18px_40px_-12px_rgba(36,27,19,0.28)]"
          >
            {/* Hours */}
            <div className="overflow-y-auto border-r border-[#EAE0D0]/70 p-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              {HOURS_12.map((h) => {
                const selected = parsed?.hour12 === h || (!parsed && h === activeHour);
                return (
                  <button
                    key={h}
                    type="button"
                    onClick={() => handleSelectPart('hour', h)}
                    className={cn(
                      'block w-full rounded px-2 py-1.5 text-center text-xs font-medium transition-colors',
                      selected && (picked.hour || parsed)
                        ? 'bg-[#18271D] text-[#FBE8AC]'
                        : 'text-[#241B13] hover:bg-[#FAF6EE]'
                    )}
                  >
                    {h}
                  </button>
                );
              })}
            </div>

            {/* Minutes */}
            <div className="overflow-y-auto border-r border-[#EAE0D0]/70 p-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              {MINUTES.map((m) => {
                const selected = parsed?.minute === m || (!parsed && m === activeMinute);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleSelectPart('minute', m)}
                    className={cn(
                      'block w-full rounded px-2 py-1.5 text-center text-xs font-medium transition-colors',
                      selected && (picked.minute || parsed)
                        ? 'bg-[#18271D] text-[#FBE8AC]'
                        : 'text-[#241B13] hover:bg-[#FAF6EE]'
                    )}
                  >
                    {m}
                  </button>
                );
              })}
            </div>

            {/* AM / PM */}
            <div className="overflow-y-auto p-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              {PERIODS.map((p) => {
                const selected = parsed?.period === p || (!parsed && p === activePeriod);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handleSelectPart('period', p)}
                    className={cn(
                      'block w-full rounded px-2 py-1.5 text-center text-xs font-medium transition-colors',
                      selected && (picked.period || parsed)
                        ? 'bg-[#18271D] text-[#FBE8AC]'
                        : 'text-[#241B13] hover:bg-[#FAF6EE]'
                    )}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

