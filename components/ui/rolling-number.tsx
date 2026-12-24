'use client';

import { cn } from '@/lib/utils';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** One digit column: a 0–9 strip that slides to the current digit. */
function DigitColumn({ digit }: { digit: number }) {
  return (
    <span className="relative inline-block h-[1em] overflow-hidden leading-none" aria-hidden>
      <span className="invisible">0</span>
      <span
        className="absolute left-0 top-0 flex flex-col transition-transform duration-500 ease-out motion-reduce:transition-none"
        style={{ transform: `translateY(-${digit}em)` }}
      >
        {DIGITS.map((d) => (
          <span key={d} className="h-[1em] leading-none">
            {d}
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * Text whose digits roll to their new value when it changes (live balances, prices).
 * Columns are keyed from the right, so a value gaining a digit keeps the ones and cents in place.
 */
export function RollingNumber({ value, className }: { value: string; className?: string }) {
  const chars = value.split('');
  return (
    <span className={cn('inline-flex items-baseline tabular-nums leading-none', className)}>
      <span className="sr-only">{value}</span>
      {chars.map((char, i) => {
        const key = chars.length - i;
        return /\d/.test(char) ? (
          <DigitColumn key={key} digit={Number(char)} />
        ) : (
          <span key={key} aria-hidden>
            {char}
          </span>
        );
      })}
    </span>
  );
}
