'use client';

import { withCurrency } from '@/lib/trade/orderbook-format';

import { ChevronDown } from 'lucide-react';
import { PairLabel, TokenMark } from './token-mark';
import { useMemo, type KeyboardEvent, type ReactNode } from 'react';

import { usePoolOnchainMeta } from '@/hooks/usePoolOnchainMeta';
import { orderbookRuntimeNetwork } from '@/lib/orderbook/config';
import { formatTickerPrice } from '@/lib/orderbook-indexer/ticker';
import { useNetwork } from '@/lib/network-provider';
import {
  pairLabelForPoolKey,
  poolTickerForKey,
  spotAssetSymbolDisplay,
} from '@/lib/trade/trade-pool-catalog';
import { tradeDownTextClass, tradeUpTextClass } from '@/lib/trade-shell-styles';
import { cn } from '@/lib/utils';

function poolHeaderOpenSpotlightKeyDown(
  e: KeyboardEvent<HTMLDivElement>,
  onOpen: ((anchor: HTMLElement) => void) | undefined
) {
  if (!onOpen) return;
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    onOpen(e.currentTarget);
  }
}

function formatSignedPrice(n: number): string {
  const abs = formatTickerPrice(Math.abs(n));
  if (n > 0) return `+${abs}`;
  if (n < 0) return `-${abs}`;
  return abs;
}

function formatCompactQuote(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${(n / 1_000).toFixed(2)}K`;
  return formatTickerPrice(n);
}

function MarketStat({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex shrink-0 flex-col justify-center self-stretch border-trade-shell [&+div]:border-l [&+div]:pl-2 sm:[&+div]:pl-3">
      <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-[11px] sm:text-xs font-medium tabular-nums leading-4 text-foreground">
        {children}
      </div>
    </div>
  );
}

/** For prices of $1 and up, the cents are secondary: muted and a lighter weight. */
function PriceWithCents({ label, large }: { label: string; large: boolean }) {
  const dot = label.lastIndexOf('.');
  if (!large || dot < 0) return <>{label}</>;
  return (
    <>
      {label.slice(0, dot)}
      <span className="font-normal text-muted-foreground">{label.slice(dot)}</span>
    </>
  );
}

export function TradeChartPoolHeader({
  poolName,
  className,
  onPoolPickerOpen,
  lastPrice,
  changePercent,
  quoteVolume,
  bestBid,
  bestAsk,
}: {
  poolName: string;
  className?: string;
  /** Opens the market picker; `anchor` is the pair button, so the list can open right under it. */
  onPoolPickerOpen?: (anchor: HTMLElement) => void;
  lastPrice?: number | null;
  /** 24h change already expressed in percent points (5.37 means +5.37%). */
  changePercent?: number | null;
  quoteVolume?: number | null;
  bestBid?: number | null;
  bestAsk?: number | null;
}) {
  const { currentNetwork } = useNetwork();
  const obNet = orderbookRuntimeNetwork(currentNetwork);
  const poolOnchainMeta = usePoolOnchainMeta({
    poolName,
    obNet,
    enabled: Boolean(poolName.trim() && obNet),
  });

  const { base, quote, pairLabel } = useMemo(() => {
    const tick = poolTickerForKey(currentNetwork, poolName);
    return {
      base: spotAssetSymbolDisplay(tick.base),
      quote: spotAssetSymbolDisplay(tick.quote),
      pairLabel: pairLabelForPoolKey(currentNetwork, poolName),
    };
  }, [currentNetwork, poolName]);

  const priceLabel = lastPrice != null && lastPrice > 0 ? formatTickerPrice(lastPrice, true) : '—';
  const pct = changePercent != null && Number.isFinite(changePercent) ? changePercent : null;
  const dollarChange =
    pct != null && lastPrice != null && lastPrice > 0 && pct !== -100
      ? lastPrice - lastPrice / (1 + pct / 100)
      : null;
  const changeTone = pct == null || pct === 0 ? null : pct > 0 ? 'up' : 'down';

  return (
    <div
      className={cn(
        'pool-summary flex min-h-[56px] items-center gap-3 overflow-x-auto whitespace-nowrap pr-2 max-lg:flex-wrap max-lg:justify-between max-lg:gap-0 max-lg:pr-0 [&>*]:shrink-0',
        className
      )}
    >
      <span className="sr-only">{`${base} and ${quote} pool`}</span>

      <div
        role={onPoolPickerOpen ? 'button' : undefined}
        tabIndex={onPoolPickerOpen ? 0 : undefined}
        onClick={onPoolPickerOpen ? (e) => onPoolPickerOpen(e.currentTarget) : undefined}
        onKeyDown={
          onPoolPickerOpen
            ? (e) => poolHeaderOpenSpotlightKeyDown(e, onPoolPickerOpen)
            : undefined
        }
        aria-label={
          onPoolPickerOpen ? `Open market search. Current market: ${pairLabel}.` : undefined
        }
        className={cn(
          'flex min-w-0 items-center justify-center gap-2 self-stretch max-lg:h-12 max-lg:border-r-0 max-sm:gap-1 max-sm:px-2 border-r border-trade-shell px-3 text-left transition-colors sm:px-4',
          onPoolPickerOpen && [
            'cursor-pointer',
            'hover:bg-foreground/[.07]',
            'focus-visible:outline-none focus-visible:ring-inset focus-visible:ring-2 focus-visible:ring-ring',
          ]
        )}
      >
        <TokenMark symbol={base.toUpperCase()} />
        <span className="text-sm font-medium text-foreground dark:text-white">
          <PairLabel base={base} quote={quote} />
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={2} aria-hidden />
      </div>

      {/* Divided from the stats like the pair button is from the price. */}
      <div className="flex items-center self-stretch text-[18px] max-lg:pr-3 max-sm:text-base font-medium leading-none tabular-nums text-foreground dark:text-white lg:border-r lg:border-trade-shell lg:pr-4">
        <span className="sr-only">Price </span>
        <PriceWithCents label={withCurrency(priceLabel, quote)} large={lastPrice != null && lastPrice >= 1} />
      </div>

      <div className="pool-stats flex w-full flex-wrap items-stretch justify-between gap-x-1.5 gap-y-0 border-t border-trade-shell px-2 sm:gap-x-3 sm:px-3 lg:contents [&>div]:py-2 lg:[&>div]:py-0">
        <MarketStat label="24H Change">
          {pct == null ? (
            '—'
          ) : (
            <span className={cn(changeTone === 'up' && tradeUpTextClass, changeTone === 'down' && tradeDownTextClass)}>
              <span className="hidden sm:inline">{dollarChange == null
                ? '—'
                : dollarChange === 0
                  ? withCurrency('0.00', quote)
                  : withCurrency(formatSignedPrice(dollarChange), quote)}</span>
              <span className={cn(
                'inline-block rounded px-1 text-[10px] font-semibold leading-4 sm:ml-1.5 sm:text-[11px]',
                changeTone === 'up' ? 'bg-emerald-600/10 dark:bg-[#9AE19D]/10'
                  : changeTone === 'down' ? 'bg-red-500/10' : 'bg-muted'
              )}>{`${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`}</span>
            </span>
          )}
        </MarketStat>

        <MarketStat label="24H Volume">
          {quoteVolume != null && Number.isFinite(quoteVolume) && quoteVolume > 0
            ? withCurrency(formatCompactQuote(quoteVolume), quote)
            : '—'}
        </MarketStat>

        <MarketStat label="Bid">
          <span className={tradeUpTextClass}>
            {bestBid != null && bestBid > 0 ? withCurrency(formatTickerPrice(bestBid), quote) : '—'}
          </span>
        </MarketStat>

        <MarketStat label="Ask">
          <span className={tradeDownTextClass}>
            {bestAsk != null && bestAsk > 0 ? withCurrency(formatTickerPrice(bestAsk), quote) : '—'}
          </span>
        </MarketStat>
      </div>

      {poolOnchainMeta.data && !poolOnchainMeta.error ? (
        <dl className="ml-auto hidden grid-cols-[auto_auto] gap-x-2 text-[11px] leading-[15px] tabular-nums text-muted-foreground xl:grid">
          <dt>Tick</dt>
          <dd className="text-right">{poolOnchainMeta.data.bookParams.tickSize.toPrecision(4)}</dd>
          <dt>Min</dt>
          <dd className="text-right">{poolOnchainMeta.data.bookParams.minSize.toPrecision(4)}</dd>
          <dt>Taker</dt>
          <dd className="text-right">{(poolOnchainMeta.data.tradeParams.takerFee * 100).toFixed(3)}%</dd>
        </dl>
      ) : null}
    </div>
  );
}
