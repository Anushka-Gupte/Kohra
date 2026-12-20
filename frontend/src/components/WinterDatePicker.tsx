import { Calendar, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage, type Language } from '../i18n/LanguageContext';
import StarBorder from './StarBorder';

interface Props {
  value: string; // YYYY-MM-DD
  onChange: (nextIso: string) => void;
  ariaLabel?: string;
  className?: string;
}

const WEEKDAYS_EN = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const WEEKDAYS_HI = ['सो', 'मं', 'बु', 'गु', 'शु', 'श', 'र'];
const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const MONTHS_HI = [
  'जनवरी',
  'फ़रवरी',
  'मार्च',
  'अप्रैल',
  'मई',
  'जून',
  'जुलाई',
  'अगस्त',
  'सितंबर',
  'अक्टूबर',
  'नवंबर',
  'दिसंबर',
];
const MONTHS_SHORT_HI = ['जन', 'फर', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुल', 'अग', 'सित', 'अक्टू', 'नव', 'दिस'];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function toIso(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad(monthIndex + 1)}-${pad(day)}`;
}

function parseIso(iso: string): { year: number; month: number; day: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (m) {
    return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

function todayIso(): string {
  const now = new Date();
  return toIso(now.getFullYear(), now.getMonth(), now.getDate());
}

function formatTriggerDate(iso: string, lang: Language): string {
  const { year, month, day } = parseIso(iso);
  const shortMonth =
    lang === 'hi' ? (MONTHS_SHORT_HI[month] ?? '') : (MONTHS_EN[month]?.slice(0, 3) ?? '');
  return `${pad(day)} ${shortMonth} ${year}`;
}

interface DayCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

function buildMonthGrid(year: number, month: number): DayCell[] {
  const firstDay = new Date(year, month, 1);
  // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthDays = new Date(year, month, 0).getDate();
  const prevYear = month === 0 ? year - 1 : year;
  const prevMonth = month === 0 ? 11 : month - 1;
  const nextYear = month === 11 ? year + 1 : year;
  const nextMonth = month === 11 ? 0 : month + 1;

  const cells: DayCell[] = [];

  for (let i = startOffset - 1; i >= 0; i--) {
    const d = prevMonthDays - i;
    cells.push({ iso: toIso(prevYear, prevMonth, d), day: d, inCurrentMonth: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ iso: toIso(year, month, d), day: d, inCurrentMonth: true });
  }

  const totalCells = cells.length <= 35 ? 35 : 42;
  let nextDay = 1;
  while (cells.length < totalCells) {
    cells.push({ iso: toIso(nextYear, nextMonth, nextDay), day: nextDay, inCurrentMonth: false });
    nextDay++;
  }

  return cells;
}

export function WinterDatePicker({ value, onChange, ariaLabel = 'Select date', className = '' }: Props) {
  const { lang, isHi, t } = useLanguage();
  const weekdays = isHi ? WEEKDAYS_HI : WEEKDAYS_EN;
  const months = isHi ? MONTHS_HI : MONTHS_EN;
  const [open, setOpen] = useState(false);
  const parsed = useMemo(() => parseIso(value), [value]);
  const [draftIso, setDraftIso] = useState(value);
  const [viewYear, setViewYear] = useState(parsed.year);
  const [viewMonth, setViewMonth] = useState(parsed.month);
  const [pos, setPos] = useState<{ top: number; left: number; opensUp: boolean }>({
    top: 0,
    left: 0,
    opensUp: false,
  });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const today = useMemo(() => todayIso(), []);
  const grid = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const handleOpenToggle = () => {
    if (!open) {
      const p = parseIso(value);
      setDraftIso(value);
      setViewYear(p.year);
      setViewMonth(p.month);
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popW = 312;
      const popH = 356;
      const spaceBelow = window.innerHeight - rect.bottom;
      const opensUp = spaceBelow < popH + 16 && rect.top > popH + 16;
      const top = opensUp ? rect.top - popH - 8 : rect.bottom + 8;
      const clampedLeft = Math.max(
        12,
        Math.min(rect.left, window.innerWidth - popW - 12)
      );
      setPos({ top, left: clampedLeft, opensUp });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const shiftYear = (delta: number) => {
    setViewYear((y) => y + delta);
  };

  const handleSelectCell = (cell: DayCell) => {
    setDraftIso(cell.iso);
    if (!cell.inCurrentMonth) {
      const p = parseIso(cell.iso);
      setViewYear(p.year);
      setViewMonth(p.month);
    }
  };

  const handleApply = () => {
    onChange(draftIso);
    setOpen(false);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={handleOpenToggle}
        className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-sm font-medium text-slate-900 transition ${
          open
            ? 'border-sky-400 bg-[#F4F9FF] ring-2 ring-sky-200/70'
            : 'border-slate-200 bg-white hover:border-sky-300 hover:bg-[#F8FBFF]'
        } ${className}`}
      >
        <Calendar className="h-4 w-4 shrink-0 text-sky-600" />
        <span className="truncate">{formatTriggerDate(value, lang)}</span>
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={popoverRef}
                role="dialog"
                aria-label={ariaLabel}
                initial={{ opacity: 0, y: pos.opensUp ? 6 : -6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: pos.opensUp ? 4 : -4, scale: 0.97 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  position: 'fixed',
                  top: pos.top,
                  left: pos.left,
                  width: 312,
                  zIndex: 60,
                }}
                className="rounded-[22px] border border-[#4A749C]/35 bg-gradient-to-b from-[#FAFDFF]/98 via-[#F2F8FE]/96 to-[#E7F2FD]/96 p-4 shadow-[0_22px_50px_-16px_rgba(14,116,144,0.24),0_6px_18px_-6px_rgba(15,23,42,0.12)] ring-1 ring-inset ring-white backdrop-blur-xl"
              >
                {/* Header Navigation: « ‹ Month Year › » */}
                <div className="mb-3.5 flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => shiftYear(-1)}
                      aria-label="Previous year"
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#4A749C]/25 bg-white/90 text-sky-900 shadow-sm transition hover:border-sky-400 hover:bg-[#E0F2FE]"
                    >
                      <ChevronsLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => shiftMonth(-1)}
                      aria-label="Previous month"
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#4A749C]/25 bg-white/90 text-sky-900 shadow-sm transition hover:border-sky-400 hover:bg-[#E0F2FE]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <span className="select-none text-sm font-bold tracking-tight text-[#0C4A6E]">
                    {months[viewMonth]} {viewYear}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => shiftMonth(1)}
                      aria-label="Next month"
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#4A749C]/25 bg-white/90 text-sky-900 shadow-sm transition hover:border-sky-400 hover:bg-[#E0F2FE]"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => shiftYear(1)}
                      aria-label="Next year"
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#4A749C]/25 bg-white/90 text-sky-900 shadow-sm transition hover:border-sky-400 hover:bg-[#E0F2FE]"
                    >
                      <ChevronsRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Monday-first Weekday Labels */}
                <div className="mb-1.5 grid grid-cols-7 text-center">
                  {weekdays.map((wd) => (
                    <span
                      key={wd}
                      className="py-1 text-[11px] font-semibold tracking-wide text-[#4A749C]"
                    >
                      {wd}
                    </span>
                  ))}
                </div>

                {/* Day Cells Grid */}
                <div className="grid grid-cols-7 gap-y-1 text-center">
                  {grid.map((cell) => {
                    const isSelected = cell.iso === draftIso;
                    const isToday = cell.iso === today;

                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        onClick={() => handleSelectCell(cell)}
                        className={`mx-auto flex h-9 w-9 items-center justify-center rounded-xl text-sm font-medium tabular-nums transition ${
                          isSelected
                            ? 'bg-gradient-to-br from-[#0284C7] to-[#1D4ED8] font-bold text-white shadow-[0_6px_14px_-4px_rgba(2,132,199,0.55)] ring-1 ring-sky-300/60'
                            : isToday
                              ? 'bg-white/95 font-bold text-sky-800 shadow-sm ring-1 ring-sky-300/90 hover:bg-[#E0F2FE]'
                              : cell.inCurrentMonth
                                ? 'text-slate-800 hover:bg-white/85 hover:text-sky-950 hover:ring-1 hover:ring-sky-200/80'
                                : 'text-[#94B0CA] hover:bg-white/60 hover:text-sky-800'
                        }`}
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>

                {/* Cancel / Apply Footer Buttons */}
                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="rounded-xl border border-[#4A749C]/30 bg-white/85 py-2.5 text-sm font-semibold text-sky-950 shadow-sm transition hover:border-sky-300 hover:bg-white"
                  >
                    {t('Cancel', 'रद्द करें')}
                  </button>
                  <StarBorder
                    type="button"
                    theme="dark"
                    color="#E0F2FE"
                    trailColor="#38BDF8"
                    backgroundColor="#1D4ED8"
                    textColor="#FFFFFF"
                    borderColor="rgba(191, 219, 254, 0.4)"
                    radius={12}
                    thickness={1.4}
                    duration={3.8}
                    glow={0.6}
                    hover="lap"
                    clickPulse={true}
                    onClick={handleApply}
                    className="w-full py-2.5 text-sm font-semibold"
                  >
                    {t('Apply', 'चुनें')}
                  </StarBorder>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
