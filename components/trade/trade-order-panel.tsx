'use client';

import { ArrowRight, ArrowUpDown, LoaderCircle, TrendingDown, TrendingUp } from 'lucide-react';
import { floorToDecimals } from '@/components/trade/trade-amount-entry';
import { orderbookCoinsForSdkNetwork } from '@/lib/orderbook/sdk-surface';
import { editOrderInput, groupOrderInput, seedPriceText } from '@/lib/trade/order-input';
import { Button } from '@/components/ui/button';
import { useNetwork } from '@/lib/network-provider';
import { poolTickerForKey, spotAssetSymbolDisplay } from '@/lib/trade/trade-pool-catalog';
import {
  validateOrderForSubmission,
  orderBaseQuantity,
  type OrderKind,
  type OrderSide,
  type PoolBookConstraints,
} from '@/lib/trade/order-placement-utils';
import { tradeActionClass, tradeDownFillClass, tradeUpFillClass } from '@/lib/trade-shell-styles';
import { cn } from '@/lib/utils';
import { useCallback, useId, useMemo, useState } from 'react';

export type TradeOrderSide = OrderSide;
export type TradeOrderType = OrderKind;

/** Display string for the order summary; preserves trailing "." while typing. */
function formatSummaryDecimal(raw: string): string {
  if (!raw) return '0.00';
  if (raw === '.') return '0.';
  if (raw.endsWith('.')) {
    const head = raw.slice(0, -1);
    const n = Number(head);
    if (!Number.isFinite(n)) return raw;
    return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 12 }).format(n)}.`;
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) return raw;
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 8,
  }).format(n);
}

function parsePositiveNumber(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

const sideToggleClass = cn(
  tradeActionClass,
  'inline-flex h-10 items-center justify-center rounded-md text-[13px] font-semibold tracking-wide',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
  'disabled:pointer-events-none disabled:opacity-50'
);

const restClass = 'bg-muted/40 text-muted-foreground focus-visible:ring-primary';

const buyIdleClass = cn(
  restClass,
  'hover:bg-[#3d6b48]/10 hover:text-[#3d6b48] active:bg-[#3d6b48]/20',
  'dark:hover:bg-[#9AE19D]/10 dark:hover:text-[#9AE19D] dark:active:bg-[#9AE19D]/20'
);

const sellIdleClass = cn(
  restClass,
  'hover:bg-[#c42d2d]/10 hover:text-[#a52323] active:bg-[#c42d2d]/20',
  'dark:hover:bg-[#f07167]/10 dark:hover:text-[#f58b83] dark:active:bg-[#f07167]/20'
);

type OrderInputProps = {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  symbol: string;
  inputLabel: string;
  /** Conversion line under the box ("≈ $7.05"); clickable when it swaps the input unit. */
  conversion?: { label: string; onToggle?: () => void; toggleLabel?: string } | null;
};

function OrderInput({
  id,
  label,
  value,
  onChange,
  symbol,
  inputLabel,
  conversion,
}: OrderInputProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-[#1c2820] dark:text-[#e8ece9]">
        {label}
      </label>
      <div className="flex h-14 items-center gap-2 rounded-lg border border-trade-shell bg-black/5 px-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 dark:bg-black/20">
        <input
          id={id}
          value={groupOrderInput(value)}
          placeholder="0.00"
          inputMode="decimal"
          autoComplete="off"
          aria-label={inputLabel}
          className="min-w-0 flex-1 bg-transparent text-2xl font-semibold tabular-nums tracking-tight text-foreground outline-none placeholder:text-muted-foreground"
          onChange={({ currentTarget: input }) => {
            const edit = editOrderInput(input.value, input.selectionStart ?? input.value.length);
            input.value = edit.display;
            input.setSelectionRange(edit.caret, edit.caret);
            onChange(edit.value);
          }}
        />
        <span className="text-sm font-semibold text-muted-foreground">{symbol}</span>
      </div>
      {conversion ? (
        conversion.onToggle ? (
          <button
            type="button"
            onClick={conversion.onToggle}
            aria-label={conversion.toggleLabel}
            className="inline-flex items-center gap-1 rounded text-xs tabular-nums text-muted-foreground transition-colors hover:text-foreground"
          >
            {conversion.label}
            <ArrowUpDown className="h-3 w-3" aria-hidden />
          </button>
        ) : (
          <p className="text-xs tabular-nums text-muted-foreground">{conversion.label}</p>
        )
      ) : null}
    </div>
  );
}

function TicketRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="truncate text-right font-medium tabular-nums text-foreground">{value}</span>
    </div>
  );
}

export type SubmitOrderInput = {
  side: TradeOrderSide;
  orderType: TradeOrderType;
  amount: number;
  limitPrice?: number;
  /** What the trader typed, in the coin being spent (quote for a buy, base for a sell). */
  spendAmount: number;
};

export type TradeOrderPanelProps = {
  poolName: string;
  side: TradeOrderSide;
  onSideChange?: (side: TradeOrderSide) => void;
  orderType: TradeOrderType;
  /** Live mid price (quote per base); used to default the limit price. */
  midPrice: number | null;
  bestBid: number | null;
  bestAsk: number | null;
  baseBalance: number | null;
  quoteBalance: number | null;
  /** Wallet balances. Market orders can be paid from the wallet directly (a wallet swap). */
  walletBaseBalance?: number | null;
  walletQuoteBalance?: number | null;
  bookParams: PoolBookConstraints | null;
  /** Taker fee as a fraction (e.g. 0.001 = 0.1%). */
  takerFee: number | null;
  isSubmitting: boolean;
  /**
   * Failure from a data source that gates order entry (book, chain params or balances).
   * Shown explicitly so a disabled Buy/Sell button always explains itself.
   */
  dataError?: string | null;
  onRetryData?: () => void;
  onSubmitOrder: (input: SubmitOrderInput) => void;
  className?: string;
};

export function TradeOrderPanel({
  poolName,
  side,
  onSideChange,
  orderType,
  midPrice,
  bestBid,
  bestAsk,
  baseBalance,
  quoteBalance,
  walletBaseBalance = null,
  walletQuoteBalance = null,
  bookParams,
  takerFee,
  isSubmitting,
  dataError,
  onRetryData,
  onSubmitOrder,
  className,
}: TradeOrderPanelProps) {
  const { currentNetwork } = useNetwork();
  const { baseSymbol, quoteSymbol } = useMemo(() => {
    const t = poolTickerForKey(currentNetwork, poolName);
    return {
      baseSymbol: spotAssetSymbolDisplay(t.base),
      quoteSymbol: spotAssetSymbolDisplay(t.quote),
    };
  }, [currentNetwork, poolName]);
  const baseId = useId();
  const amountInputId = `${baseId}-amount`;
  const priceInputId = `${baseId}-price`;

  const [amount, setAmount] = useState('');
  const [limitPrice, setLimitPrice] = useState(() => seedPriceText(midPrice));
  /**
   * True once the trader has edited the price themselves. The book polls every ~2.5s and
   * mid moves on any fill, so re-seeding on every mid change overwrote a typed limit price
   * mid-entry and could submit at the market mid instead of the intended price. Seed on a
   * change of subject (pool/network) or while the field is still untouched — never after.
   */
  const [priceTouched, setPriceTouched] = useState(false);
  const [lastSeededPool, setLastSeededPool] = useState(`${currentNetwork}:${poolName}`);

  const poolIdentity = `${currentNetwork}:${poolName}`;
  if (poolIdentity !== lastSeededPool) {
    setLastSeededPool(poolIdentity);
    setPriceTouched(false);
    setLimitPrice(seedPriceText(midPrice));
  } else if (!priceTouched) {
    const seeded = seedPriceText(midPrice);
    if (seeded !== limitPrice) setLimitPrice(seeded);
  }

  const onPriceChange = useCallback((next: string) => {
    setPriceTouched(true);
    setLimitPrice(next);
  }, []);

  // Selling a coin can be entered in dollars: the box holds USD, the order size stays in the coin.
  const [usdMode, setUsdMode] = useState(false);
  const [usdText, setUsdText] = useState('');
  const baseKey = poolTickerForKey(currentNetwork, poolName).base;
  const baseScalar = orderbookCoinsForSdkNetwork(currentNetwork)[baseKey]?.scalar ?? 1e9;
  const baseDecimals = Math.max(0, Math.round(Math.log10(baseScalar)));
  const canUseUsd = side === 'sell' && orderType === 'market';
  const inUsd = usdMode && canUseUsd;
  const amountNum = parsePositiveNumber(amount);
  const limitPriceNum = parsePositiveNumber(limitPrice);

  const spendSymbol = side === 'buy' ? quoteSymbol : baseSymbol;
  // A market order is paid from the trading balance when it covers the order, otherwise straight
  // from the wallet, so either balance can fund it (not both at once). Limit orders rest on the
  // book and always use the trading balance.
  const marketBalance = (trading: number | null, wallet: number | null) =>
    trading == null && wallet == null ? null : Math.max(trading ?? 0, wallet ?? 0);
  const spendBase = orderType === 'market' ? marketBalance(baseBalance, walletBaseBalance) : baseBalance;
  const spendQuote = orderType === 'market' ? marketBalance(quoteBalance, walletQuoteBalance) : quoteBalance;
  const available = side === 'buy' ? (spendQuote ?? 0) : (spendBase ?? 0);
  const tradingAvailable = side === 'buy' ? quoteBalance : baseBalance;
  const walletAvailable = side === 'buy' ? walletQuoteBalance : walletBaseBalance;

  const usdPrice =
    side === 'sell' ? (bestBid ?? midPrice ?? 0) : (bestAsk ?? midPrice ?? 0);
  const onUsdChange = useCallback(
    (next: string) => {
      setUsdText(next);
      const usd = parsePositiveNumber(next);
      setAmount(usd > 0 && usdPrice > 0 ? floorToDecimals(usd / usdPrice, baseDecimals) : '');
    },
    [usdPrice, baseDecimals]
  );
  const sizeConversion = (() => {
    if (side === 'sell') {
      const usd = inUsd ? null : amountNum > 0 && usdPrice > 0 ? amountNum * usdPrice : 0;
      return {
        label: inUsd
          ? `≈ ${amountNum > 0 ? floorToDecimals(amountNum, baseDecimals) : '0'} ${baseSymbol}`
          : `≈ ${new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(usd ?? 0)}`,
        onToggle: canUseUsd && usdPrice > 0
          ? () => {
              if (!inUsd) setUsdText(amountNum > 0 ? (amountNum * usdPrice).toFixed(2) : '');
              setUsdMode(!inUsd);
            }
          : undefined,
        toggleLabel: inUsd ? `Enter size in ${baseSymbol}` : 'Enter size in US dollars',
      };
    }
    // Buying spends myUSD (dollars already): show what it buys.
    return {
      label: `≈ ${amountNum > 0 && usdPrice > 0 ? floorToDecimals(amountNum / usdPrice, baseDecimals) : '0'} ${baseSymbol}`,
    };
  })();

  const applyPercent = useCallback(
    (pct: number) => {
      if (available <= 0) return;
      const v = available * (pct / 100);
      const s = v >= 1 ? v.toFixed(6).replace(/\.?0+$/, '') : v.toFixed(8).replace(/\.?0+$/, '');
      setAmount(s);
    },
    [available]
  );

  /** Market: estimated asset received using best bid/ask. Limit: uses limit price. */
  const effectivePrice =
    orderType === 'market'
      ? side === 'buy'
        ? (bestAsk ?? midPrice ?? 0)
        : (bestBid ?? midPrice ?? 0)
      : limitPriceNum > 0
        ? limitPriceNum
        : (midPrice ?? 0);

  const estimatedReceiveStr = useMemo(() => {
    if (amountNum <= 0 || effectivePrice <= 0) return '0';
    if (side === 'buy') {
      const base = amountNum / effectivePrice;
      return base.toFixed(8).replace(/\.?0+$/, '') || '0';
    }
    const quote = amountNum * effectivePrice;
    return quote.toFixed(6).replace(/\.?0+$/, '') || '0';
  }, [amountNum, effectivePrice, side]);

  const estReceiveSymbol = side === 'buy' ? baseSymbol : quoteSymbol;

  const limitTotalLine = useMemo(() => {
    if (orderType !== 'limit' || amountNum <= 0 || limitPriceNum <= 0) return '—';
    if (side === 'buy') {
      return `${formatSummaryDecimal(amount)} ${quoteSymbol}`;
    }
    const quote = amountNum * limitPriceNum;
    const formatted = new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 }).format(quote);
    return `${formatted} ${quoteSymbol}`;
  }, [orderType, amountNum, limitPriceNum, side, amount, quoteSymbol]);

  const pctDisabled = available <= 0;

  const validation = useMemo(
    () =>
      validateOrderForSubmission(
        { side, orderType, amount: orderBaseQuantity(side, amountNum, effectivePrice), limitPrice: limitPriceNum || undefined },
        { bookParams, baseBalance: spendBase, quoteBalance: spendQuote, midPrice, bestBid, bestAsk }
      ),
    [side, orderType, amountNum, effectivePrice, limitPriceNum, bookParams, spendBase, spendQuote, midPrice, bestBid, bestAsk]
  );

  const canSubmit = !isSubmitting && validation.ok && amountNum > 0 && bookParams != null &&
    (side === 'buy' ? spendQuote != null : spendBase != null) && effectivePrice > 0;

  const handleSubmit = useCallback(() => {
    if (!canSubmit || !validation.ok) return;
    onSubmitOrder({
      side,
      orderType,
      amount: validation.roundedQuantity,
      limitPrice: orderType === 'limit' ? validation.roundedPrice : undefined,
      spendAmount: side === 'buy' ? amountNum : validation.roundedQuantity,
    });
  }, [canSubmit, validation, onSubmitOrder, side, orderType, amountNum]);

  const feeDisplay = useMemo(() => {
    if (takerFee == null) return '—';
    return `${(takerFee * 100).toFixed(4)}%`;
  }, [takerFee]);

  const youPay =
    amountNum > 0
      ? `${formatSummaryDecimal(amount)} ${spendSymbol}`
      : '—';
  const youReceive =
    amountNum > 0 && effectivePrice > 0
      ? `${formatSummaryDecimal(estimatedReceiveStr)} ${estReceiveSymbol}`
      : '—';

  const submitLabel = isSubmitting
    ? 'Submitting…'
    : `${side === 'buy' ? 'Buy' : 'Sell'} ${baseSymbol}`;

  return (
    <div className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto p-4', className)}>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Buy or sell">
        <button
          type="button"
          onClick={() => onSideChange?.('buy')}
          aria-pressed={side === 'buy'}
          className={cn(sideToggleClass, side === 'buy' ? tradeUpFillClass : buyIdleClass)}
        >
          <TrendingUp size={16} strokeWidth={2} aria-hidden />
          Buy
        </button>
        <button
          type="button"
          onClick={() => onSideChange?.('sell')}
          aria-pressed={side === 'sell'}
          className={cn(sideToggleClass, side === 'sell' ? tradeDownFillClass : sellIdleClass)}
        >
          <TrendingDown size={16} strokeWidth={2} aria-hidden />
          Sell
        </button>
      </div>

      <div className="mb-3 mt-3 space-y-1 text-xs text-muted-foreground">
        {(orderType === 'market'
          ? ([
              ['Wallet balance', walletAvailable],
              ['Trade balance', tradingAvailable],
            ] as const)
          : ([['Trade balance', tradingAvailable]] as const)
        ).map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-2">
            <span>{label}</span>
            <span className="tabular-nums font-medium text-foreground">
              {value != null && value > 0
                ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 }).format(value)
                : '0'}{' '}
              <span className="font-normal text-muted-foreground">{spendSymbol}</span>
            </span>
          </div>
        ))}
      </div>

      {orderType === 'limit' ? (
        <OrderInput
          id={priceInputId}
          label="Limit price"
          value={limitPrice}
          onChange={onPriceChange}
          symbol={quoteSymbol}
          inputLabel={`Limit price in ${quoteSymbol} per ${baseSymbol}`}
        />
      ) : null}

      <div className={orderType === 'limit' ? 'mt-3' : ''}>
        <OrderInput
          id={amountInputId}
          label="Size"
          value={inUsd ? usdText : amount}
          onChange={inUsd ? onUsdChange : setAmount}
          symbol={inUsd ? 'USD' : spendSymbol}
          inputLabel={`Order size in ${inUsd ? 'US dollars' : spendSymbol}`}
          conversion={sizeConversion}
        />
      </div>

      <div className="mt-2 grid grid-cols-5 gap-1">
        {[0, 25, 50, 75, 100].map((pct) => (
          <Button
            key={pct}
            type="button"
            variant="outline"
            size="sm"
            disabled={pct !== 0 && pctDisabled}
            className="h-10 lg:h-8 rounded-md border-trade-shell bg-transparent px-0 text-xs font-medium text-muted-foreground hover:bg-muted/40 hover:text-foreground"
            onClick={() => {
              // Percent buttons fill the size in the coin, so leave dollar entry.
              setUsdMode(false);
              if (pct === 0) setAmount('');
              else applyPercent(pct);
            }}
          >
            {pct === 100 ? 'Max' : `${pct}%`}
          </Button>
        ))}
      </div>

      <div className="mt-4 space-y-2 border-t border-trade-shell pt-3">
        <TicketRow label="You pay" value={youPay} />
        <TicketRow label="You receive" value={youReceive} />
        {orderType === 'limit' ? <TicketRow label="Total" value={limitTotalLine} /> : null}
        <TicketRow label="Taker fee" value={feeDisplay} />
      </div>

      {!validation.ok && amountNum > 0 ? (
        <p className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {validation.error}
        </p>
      ) : null}

      {dataError ? (
        <div
          role="alert"
          className="mt-3 flex items-start justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2"
        >
          <p className="min-w-0 break-words text-xs leading-relaxed text-destructive">
            {dataError}
          </p>
          {onRetryData ? (
            <button
              type="button"
              onClick={onRetryData}
              className="shrink-0 rounded-md border border-destructive/40 px-2 py-0.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4">
        <Button
          type="button"
          disabled={!canSubmit}
          onClick={handleSubmit}
          className={cn(
            tradeActionClass,
            'h-11 w-full rounded-md text-sm font-semibold',
            side === 'buy' ? tradeUpFillClass : tradeDownFillClass
          )}
        >
          {submitLabel}
          {isSubmitting ? (
            <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden />
          ) : (
            <ArrowRight size={16} aria-hidden />
          )}
        </Button>
      </div>
    </div>
  );
}
