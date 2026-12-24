'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Loader2, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatUsd } from '@/components/trade/spt-token-overview';
import { SlidingSegmentTabs, type SlidingSegmentItem } from '@/components/ui/sliding-segment-tabs';
import { baseUnitsToDisplay, feeFromBps, parseDisplayAmountToBaseUnits } from '@/lib/spt/amounts';
import { tradeSptSwapSegmentShellClass, tradeSptTallCardReserveClass } from '@/lib/trade-shell-styles';
import type { SptGasEstimate } from '@/lib/tx/social-proof-token';
import { cn } from '@/lib/utils';

type Mode = 'reserve' | 'withdraw';
const modeItems: SlidingSegmentItem[] = [
  { value: 'reserve', label: 'Reserve', triggerClassName: 'text-sm' },
  { value: 'withdraw', label: 'Withdraw', triggerClassName: 'text-sm' },
];
const PRESETS = [25, 50, 75, 100] as const;

export function SptReservationCard({
  walletAvailable, reservationAvailable, reservationLimit, feeBps, isAuthenticated, isBusy,
  onReserve, onWithdraw, estimateGas, receiveLabel, mysoUsd, className,
}: {
  walletAvailable: bigint;
  reservationAvailable: bigint;
  reservationLimit: bigint;
  feeBps: bigint;
  isAuthenticated: boolean;
  isBusy: boolean;
  onReserve: (amount: string) => Promise<boolean>;
  onWithdraw: (amount: string) => Promise<boolean>;
  /** Dry-runs the transaction for its network gas; null when it can't be priced. */
  estimateGas?: (mode: Mode, amount: bigint) => Promise<SptGasEstimate | null>;
  /** Who the reservation is for: `@username`, or `post`. */
  receiveLabel?: string | null;
  /** USD price of one MySo; the total's USD value is hidden without it. */
  mysoUsd?: number | null;
  className?: string;
}) {
  const [mode, setMode] = useState<Mode>('reserve');
  const [draft, setDraft] = useState('');
  const [preset, setPreset] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const confirmTimer = useRef(0);
  const amount = parseDisplayAmountToBaseUnits(draft);
  const principal = amount ?? BigInt(0);
  const fee = feeFromBps(principal, feeBps);
  const walletMax = walletAvailable * BigInt(10_000) / (BigInt(10_000) + feeBps);
  const remaining = reservationLimit > reservationAvailable ? reservationLimit - reservationAvailable : BigInt(0);
  const maximum = mode === 'withdraw' ? reservationAvailable : walletMax < remaining ? walletMax : remaining;
  const error = !draft ? null : amount == null ? 'Enter a MySo amount with up to 9 decimal places.'
    : principal <= BigInt(0) ? 'Enter an amount greater than zero.'
    : principal > maximum ? mode === 'withdraw' ? 'Amount exceeds your reservation.' : 'Amount exceeds your available balance or reservation limit.'
    : null;
  const total = mode === 'reserve' ? principal + fee : principal - fee;
  const valid = amount != null && principal > BigInt(0) && !error && total > BigInt(0);

  // Debounced gas dry run for the amount being entered.
  const [gas, setGas] = useState<{ key: string; estimate: SptGasEstimate | null } | null>(null);
  const gasKey = valid ? `${mode}:${principal}` : '';
  const estimateRef = useRef(estimateGas);
  estimateRef.current = estimateGas;
  useEffect(() => {
    const estimate = estimateRef.current;
    if (!gasKey || !estimate) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void estimate(mode, principal).then((estimate) => {
        if (!cancelled) setGas({ key: gasKey, estimate });
      });
    }, 400);
    return () => { cancelled = true; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- gasKey encodes mode + principal
  }, [gasKey]);
  const gasEstimate = gas && gas.key === gasKey ? gas.estimate : undefined;
  const gasPending = Boolean(gasKey && estimateGas) && gas?.key !== gasKey;
  const gasCost = gasEstimate?.gas ?? BigInt(0);
  const totalWithGas = mode === 'reserve' ? total + gasCost : total - gasCost;
  const shownTotal = totalWithGas > BigInt(0) ? totalWithGas : BigInt(0);
  return (
    <div className={cn(tradeSptTallCardReserveClass, className)}>
      <SlidingSegmentTabs
        value={mode}
        onValueChange={(value) => {
          if (isBusy) return;
          setMode(value as Mode);
          setDraft('');
          setPreset(null);
          setConfirm(null);
        }}
        listClassName={cn(tradeSptSwapSegmentShellClass, 'h-10 w-full grid-cols-2')}
        aria-label="Reservation action"
        items={modeItems}
      />
      <div className="space-y-2">
        <label htmlFor="spt-reservation-amount" className="block text-xs tabular-nums text-muted-foreground">
          {mode === 'reserve' ? 'Available' : 'Reserved'}: <span className="text-foreground">{baseUnitsToDisplay(maximum, 9)}</span> MySo
        </label>
        <div
          className={cn(
            'flex items-center gap-2 rounded-xl border bg-background/40 px-3 py-2.5 transition-colors focus-within:border-ring',
            error ? 'border-destructive/60' : 'border-trade-shell'
          )}
        >
          <input id="spt-reservation-amount" type="text" inputMode="decimal" autoComplete="off" placeholder="0"
            value={draft} disabled={isBusy} maxLength={32}
            onChange={(event) => { setDraft(event.target.value); setPreset(null); }}
            aria-invalid={Boolean(error)} aria-describedby="spt-reservation-feedback"
            className="min-w-0 flex-1 bg-transparent text-2xl font-medium tabular-nums outline-none placeholder:text-muted-foreground/60" />
          <span className="text-sm text-muted-foreground">MySo</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Amount presets">
          {PRESETS.map((percent) => (
            <button type="button" key={percent} disabled={isBusy || maximum <= BigInt(0)} aria-pressed={preset === percent}
              onClick={() => {
                setDraft(baseUnitsToDisplay(maximum * BigInt(percent) / BigInt(100), 9));
                setPreset(percent);
              }}
              className={cn(
                'relative h-7 rounded-lg border border-trade-shell bg-background/30 text-[11px] font-medium transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                preset === percent ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
              )}>
              {preset === percent ? (
                <motion.span
                  layoutId="spt-reservation-preset"
                  className="absolute inset-0 rounded-[7px] bg-background shadow-sm dark:bg-zinc-800/95"
                  transition={{ type: 'spring', stiffness: 520, damping: 40 }}
                  aria-hidden
                />
              ) : null}
              <span className="relative">{percent === 100 ? 'Max' : `${percent}%`}</span>
            </button>
          ))}
        </div>
        <p id="spt-reservation-feedback" aria-live="polite" className={cn('text-xs text-destructive', !error && 'sr-only')}>
          {error}
        </p>
      </div>
      <dl className="rounded-xl [&>div+div]:border-t [&>div+div]:border-[color:var(--trade-shell-border)] border border-trade-shell bg-background/30 px-3 text-xs [&>div]:py-2.5">
        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Reservation fee ({Number(feeBps) / 100}%)</dt><dd className="tabular-nums">{baseUnitsToDisplay(fee, 9)} <span className="text-muted-foreground">MySo</span></dd></div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Network gas</dt>
          <dd className="tabular-nums">
            {gasPending ? <Loader2 className="inline h-3 w-3 animate-spin text-muted-foreground" aria-label="Estimating gas" />
              : gasEstimate?.sponsored ? <span className="text-muted-foreground">Sponsored</span>
              : gasEstimate ? <>{baseUnitsToDisplay(gasEstimate.gas, 9)} <span className="text-muted-foreground">MySo</span></>
              : <span className="text-muted-foreground">—</span>}
          </dd>
        </div>
        {mode === 'reserve' ? (
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Receive</dt>
            <dd className="tabular-nums">{baseUnitsToDisplay(principal, 9)} <span className="text-muted-foreground">{receiveLabel ? `${receiveLabel} reserved` : 'MySo reserved'}</span></dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-3"><dt>{mode === 'reserve' ? 'Total' : 'You get back'}</dt><dd className="text-right font-semibold tabular-nums">
            {baseUnitsToDisplay(shownTotal, 9)} <span className="font-normal text-muted-foreground">MySo</span>
            {mysoUsd != null ? (
              <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">{formatUsd(Number(shownTotal) / 1e9 * mysoUsd)}</span>
            ) : null}
          </dd></div>
      </dl>
      {confirm ? (
        <p role="status" className="rounded-xl border border-primary/25 bg-primary/10 px-3 py-2 text-xs font-medium text-foreground">
          {confirm}
        </p>
      ) : null}
      <Button type="button" disabled={isBusy || !isAuthenticated || !valid} className="h-12 w-full rounded-2xl font-semibold"
        onClick={() => {
          if (!valid || isBusy) return;
          const action = mode;
          const display = draft;
          void (action === 'reserve' ? onReserve(display) : onWithdraw(display)).then((success) => {
            if (!success) return;
            setDraft('');
            setPreset(null);
            setConfirm(
              action === 'reserve'
                ? `Reserved ${display} MySo on-chain.`
                : `Withdrew ${display} MySo on-chain.`
            );
            window.clearTimeout(confirmTimer.current);
            confirmTimer.current = window.setTimeout(() => setConfirm(null), 6_000);
          });
        }}>
        {isBusy ? <Loader2 className="h-5 w-5 animate-spin" aria-label="Submitting" />
          : !isAuthenticated ? 'Sign in to continue'
          : mode === 'reserve' ? <><Lock className="mr-1.5 h-3.5 w-3.5 [&>rect]:fill-current" strokeWidth={2.5} aria-hidden />Reserve</>
          : 'Withdraw'}
      </Button>
      <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
        Reservation fees apply when adding or withdrawing funds. After launch, your reservation becomes SPT.
      </p>
    </div>
  );
}
