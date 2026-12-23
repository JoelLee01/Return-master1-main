'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface CompletedDateCalendarProps {
  label: React.ReactNode;
  className?: string;
  currentDate: string;
  availableDates: string[];
  open: boolean;
  align?: 'left' | 'right';
  onOpenChange: (open: boolean) => void;
  onSelectDate: (dateKey: string) => void;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function parseKoDate(value: string) {
  const match = value.match(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/);
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function toDateKey(year: number, month: number, day: number) {
  return new Date(year, month - 1, day).toLocaleDateString('ko-KR');
}

export function CompletedDateCalendar({
  label,
  className = '',
  currentDate,
  availableDates,
  open,
  align = 'right',
  onOpenChange,
  onSelectDate,
}: CompletedDateCalendarProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const parsedCurrent = parseKoDate(currentDate);
  const [viewYear, setViewYear] = useState(parsedCurrent?.year ?? new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(parsedCurrent?.month ?? new Date().getMonth() + 1);
  const [panelPos, setPanelPos] = useState<{ top: number; left: number } | null>(null);
  const datesWithReturns = useMemo(() => new Set(availableDates), [availableDates]);

  useEffect(() => {
    if (!open) {
      setPanelPos(null);
      return;
    }

    const updatePosition = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = 320;
      const height = panelRef.current?.offsetHeight || 330;
      const rawLeft = align === 'left' ? rect.left : rect.right - width;
      const left = Math.min(Math.max(8, rawLeft), window.innerWidth - width - 8);
      const below = rect.bottom + 8;
      const top = below + height > window.innerHeight - 8
        ? Math.max(8, rect.top - height - 8)
        : below;
      setPanelPos((prev) => (prev && prev.top === top && prev.left === left ? prev : { top, left }));
    };

    updatePosition();
    const frame = window.requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const parsed = parseKoDate(currentDate);
    if (!parsed) return;
    setViewYear(parsed.year);
    setViewMonth(parsed.month);
  }, [open, currentDate]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      onOpenChange(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onOpenChange(false);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onOpenChange]);

  const cells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth - 1, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
    const items: Array<{ day: number; dateKey: string } | null> = [];
    for (let i = 0; i < firstWeekday; i += 1) items.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      items.push({ day, dateKey: toDateKey(viewYear, viewMonth, day) });
    }
    return items;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth - 1 + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth() + 1);
  };

  return (
    <div ref={rootRef} className="relative inline-flex">
      <button
        ref={buttonRef}
        type="button"
        className={`cursor-pointer rounded-lg hover:bg-slate-100 ${className}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="입고완료 날짜 달력 열기"
        onClick={() => onOpenChange(!open)}
      >
        {label}
      </button>
      {open && panelPos && createPortal(
        <div
          ref={panelRef}
          role="dialog"
          aria-label="입고완료 날짜 선택"
          className="fixed z-50 w-80 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-lg"
          style={{ top: panelPos.top, left: panelPos.left }}
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              className="flex h-8 w-8 items-center justify-center rounded-full text-xl hover:bg-slate-100"
              aria-label="이전 달"
              onClick={() => shiftMonth(-1)}
            >
              ‹
            </button>
            <div className="text-sm font-semibold text-slate-800">
              {viewYear}년 {viewMonth}월
            </div>
            <button
              type="button"
              className="flex h-8 w-8 items-center justify-center rounded-full text-xl hover:bg-slate-100"
              aria-label="다음 달"
              onClick={() => shiftMonth(1)}
            >
              ›
            </button>
          </div>
          <div className="mb-1 grid grid-cols-7 text-center text-xs text-slate-500">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1">{day}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-1">
            {cells.map((cell, index) => {
              if (!cell) return <div key={`empty-${index}`} />;
              const hasReturns = datesWithReturns.has(cell.dateKey);
              const selected = cell.dateKey === currentDate;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  disabled={!hasReturns}
                  aria-label={hasReturns ? `${cell.dateKey} 입고완료 목록 보기` : `${cell.dateKey} 입고완료 반품 없음`}
                  className={`relative mx-auto flex h-9 w-9 items-center justify-center rounded-full text-sm ${
                    selected
                      ? 'bg-slate-800 font-semibold text-white'
                      : hasReturns
                        ? 'font-medium text-slate-800 hover:bg-slate-100'
                        : 'cursor-default text-slate-300'
                  } ${hasReturns ? 'ring-2 ring-emerald-500 ring-offset-1' : ''}`}
                  onClick={() => {
                    if (!hasReturns) return;
                    onSelectDate(cell.dateKey);
                    onOpenChange(false);
                  }}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
          <p className="mt-2 whitespace-nowrap text-center text-xs text-slate-500">동그라미가 있는 날짜에 입고완료 반품이 있습니다.</p>
        </div>,
        document.body
      )}
    </div>
  );
}
