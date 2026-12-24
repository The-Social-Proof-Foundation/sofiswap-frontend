'use client';

import { ArrowUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export type AmountUnit = 'token' | 'usd';

const usdFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** Keeps digits and one decimal point, and at most `maxDecimals` digits after it. */
export function sanitizeAmountInput(raw: string, maxDecimals = 18): string {
  let s = raw.replace(/[^0-9.]/g, '');
  const i = s.indexOf('.');
  if (i !== -1) s = `${s.slice(0, i + 1)}${s.slice(i + 1).replace(/\./g, '').slice(0, maxDecimals)}`;
  if (s.startsWith('.')) s = `0${s}`;
  return s;
}

/** `value` rounded down to `decimals` places, as plain digits (never more than the coin supports). */
export function floorToDecimals(value: number, decimals: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  const factor = 10 ** decimals;
  const floored = Math.floor(value * factor + 1e-6) / factor;
  return floored.toLocaleString('en-US', { maximumFractionDigits: decimals, useGrouping: false });
}

/** Shrinks the headline as the number grows, so long amounts still fit on one line. */
function sizeClass(length: number) {
  if (length <= 7) return 'text-5xl';
  if (length <= 10) return 'text-4xl';
  if (length <= 13) return 'text-3xl';
  return 'text-2xl';
}

/**
 * The large amount field from the MySocial "Enter an Amount" dialog: the number, then its other
 * unit underneath with a swap button. `value` is what the person typed, in `unit`.
 */
export function TradeAmountEntry({
  value,
  onValueChange,
  unit,
  onUnitChange,
  symbol,
  priceUsd,
  disabled,
  error,
  autoFocus,
  id,
  decimals = 9,
}: {
  value: string;
  onValueChange: (value: string) => void;
  unit: AmountUnit;
  onUnitChange: (unit: AmountUnit) => void;
  symbol: string;
  priceUsd: number | null;
  disabled?: boolean;
  error?: string | null;
  autoFocus?: boolean;
  id?: string;
  /** Decimal places the coin supports (ETH and BTC: 8). */
  decimals?: number;
}) {
  const typed = Number(value) || 0;
  const canSwap = priceUsd != null && priceUsd > 0;
  const other =
    unit === 'token'
      ? canSwap
        ? usdFormat.format(typed * priceUsd)
        : null
      : canSwap
        ? `${floorToDecimals(typed / priceUsd, decimals)} ${symbol}`
        : null;
  const [whole, fraction] = value.split('.');

  return (
    <div className="py-2">
      <label htmlFor={id} className="sr-only">
        Amount in {unit === 'usd' ? 'US dollars' : symbol}
      </label>
      <div className={cn('relative flex items-start font-semibold leading-none tabular-nums', sizeClass(value.length))}>
        {/* A raised, smaller currency sign, as on a balance: "$" sits at the top of the digits. */}
        {unit === 'usd' && (
          <span className={cn('mr-0.5 mt-[0.08em] text-[0.55em] leading-none', value ? 'text-foreground' : 'text-muted-foreground')}>
            $
          </span>
        )}
        <div className="relative min-w-0 flex-1">
          {/* Painted copy: whole part bright, decimals muted, like the MySocial entry. */}
          <span aria-hidden className="pointer-events-none absolute inset-0 whitespace-pre">
            <span className="text-foreground">{whole}</span>
            {fraction != null && <span className="font-normal text-muted-foreground">.{fraction}</span>}
          </span>
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            autoFocus={autoFocus}
            value={value}
            placeholder="0.00"
            disabled={disabled}
            onChange={(e) => onValueChange(sanitizeAmountInput(e.target.value, unit === 'usd' ? 2 : decimals))}
            className="w-full bg-transparent text-transparent caret-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>
      </div>
      <button
        type="button"
        disabled={!canSwap || disabled}
        onClick={() => {
          if (!canSwap) return;
          const next: AmountUnit = unit === 'token' ? 'usd' : 'token';
          if (typed > 0) {
            const converted = next === 'usd' ? typed * priceUsd : typed / priceUsd;
            onValueChange(next === 'usd' ? converted.toFixed(2) : floorToDecimals(converted, decimals));
          }
          onUnitChange(next);
        }}
        aria-label={unit === 'token' ? 'Enter amount in US dollars' : `Enter amount in ${symbol}`}
        className="mt-3 inline-flex items-center gap-1.5 rounded-md text-base text-muted-foreground tabular-nums transition-colors hover:text-foreground disabled:cursor-default disabled:hover:text-muted-foreground"
      >
        {other ?? (unit === 'token' ? '$—' : `— ${symbol}`)}
        {canSwap && <ArrowUpDown className="h-4 w-4 shrink-0" aria-hidden />}
      </button>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
  );
}
