'use client';

import { History } from 'lucide-react';
import { MarketPair } from './token-mark';
import { useHistoryRows } from '@/hooks/useHistoryRows';

import {
  TradePanelCenteredState,
  TradePanelCenteredStateFrame,
} from '@/components/trade/trade-panel-centered-state';
import { tradeTableHeadClass, tradeDownTextClass, tradeUpTextClass } from '@/lib/trade-shell-styles';
import { cn } from '@/lib/utils';
import {
  withCurrency,
  isUsdQuoteSymbol,
  createOrderPriceFormat,
  formatOrderBookAmount,
  orderBookPriceDecimals,
} from '@/lib/trade/orderbook-format';
import type { TradePrint } from '@/lib/trade/orderbook-types';

import { useNetwork } from '@/lib/network-provider';
import { poolTickerForKey, spotAssetSymbolDisplay } from '@/lib/trade/trade-pool-catalog';

const cents = createOrderPriceFormat(2);
const timeFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function TradeHistoryPanel({
  className,
  poolName,
  trades,
  isLoading,
  error,
  emptyDetail,
}: {
  className?: string;
  poolName: string;
  trades: TradePrint[];
  isLoading?: boolean;
  error?: string | null;
  /** Muted subtext when there are no trades (indexer / catalog hints). */
  emptyDetail?: string | null;
}) {
  const { currentNetwork } = useNetwork();
  const pair = poolTickerForKey(currentNetwork, poolName);
  const base = spotAssetSymbolDisplay(pair.base);
  const quote = spotAssetSymbolDisplay(pair.quote);
  const prices = createOrderPriceFormat(orderBookPriceDecimals(trades.map((trade) => trade.price)));
  const busy = Boolean(isLoading);

  const { body, keys } = useHistoryRows(poolName, error || isLoading ? null : trades);
  if (error) {
    return (
      <div
        className={cn('flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden', className)}
        aria-busy={busy}
        aria-label="Trade history"
      >
        <TradePanelCenteredStateFrame>
          <TradePanelCenteredState headline="Unable to load trade history" message={error} />
        </TradePanelCenteredStateFrame>
      </div>
    );
  }

  return (
    <div className={cn('min-h-0 min-w-0 flex-1 overflow-auto', className)} aria-busy={busy}>
      {trades.length === 0 ? (
        <TradePanelCenteredStateFrame>
          <TradePanelCenteredState
            variant="muted"
            headline={busy ? 'Loading trades…' : 'No trades yet'}
            icon={busy ? undefined : History}
            message={emptyDetail ?? ''}
          />
        </TradePanelCenteredStateFrame>
      ) : (
        <table
          aria-label="Completed trades"
          className="w-full min-w-[42rem] whitespace-nowrap text-center text-xs tabular-nums"
        >
          <thead className={tradeTableHeadClass}>
            <tr>
              {['Market', 'Taker side', `Price (${quote})`, `Size (${base})`, `Total (${quote})`, 'Time'].map(
                (label) => (
                  <th
                    key={label}
                    scope="col"
                    className="px-2 py-2 text-center font-medium first:pl-4 first:text-left last:pr-4 last:text-right"
                  >
                    {label}
                  </th>
                )
              )}
            </tr>
          </thead>
          <tbody ref={body}>
            {trades.map((trade, i) => {
              const tone =
                trade.side === 'buy' ? tradeUpTextClass : trade.side === 'sell' ? tradeDownTextClass : '';
              return (
                <tr key={keys[i]} className="border-b border-trade-shell hover:bg-foreground/5">
                  <td className="py-1 pl-4 pr-2 text-left">
                    <MarketPair base={base} quote={quote} />
                  </td>
                  <td className={cn('px-2 font-medium capitalize', tone)}>{trade.side ?? '—'}</td>
                  <td className="px-2 text-center font-sans text-foreground dark:text-white">
                    {withCurrency((isUsdQuoteSymbol(quote) && trade.price >= 1 ? cents : prices).format(trade.price), quote)}
                  </td>
                  <td className="px-2 text-center font-sans">
                    {withCurrency(formatOrderBookAmount(trade.size, 8), base)}
                  </td>
                  <td className="px-2 text-center font-sans">
                    {/* A dollar total reads in cents; sub-cent totals keep their digits. */}
                    {withCurrency(
                      isUsdQuoteSymbol(quote) && Math.abs(trade.quoteVolume) >= 0.01
                        ? cents.format(trade.quoteVolume)
                        : formatOrderBookAmount(trade.quoteVolume, 6, 2),
                      quote
                    )}
                  </td>
                  <td className="py-1 pl-2 pr-4 text-right text-muted-foreground">
                    {trade.timestampMs == null ? '—' : timeFormat.format(trade.timestampMs)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
