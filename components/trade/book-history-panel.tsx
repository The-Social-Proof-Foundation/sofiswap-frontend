'use client';

import { useHistoryRows } from '@/hooks/useHistoryRows';

import { ArrowDown, ArrowUp, ListOrdered } from 'lucide-react';
import { useCallback } from 'react';
import { useAdaptiveTradePollMs } from '@/hooks/useAdaptiveTradePollMs';
import { usePolledResource } from '@/hooks/usePolledResource';
import { useNetwork } from '@/lib/network-provider';
import { fetchPoolOrderUpdates } from '@/lib/orderbook-indexer/orders';
import { tradeTableHeadClass, tradeDownTextClass, tradeUpTextClass } from '@/lib/trade-shell-styles';
import { cn } from '@/lib/utils';
import {
  withCurrency,
  isUsdQuoteSymbol,
  createOrderPriceFormat,
  formatOrderBookAmount,
  orderBookPriceDecimals,
} from '@/lib/trade/orderbook-format';
import { TradePanelCenteredState, TradePanelCenteredStateFrame } from './trade-panel-centered-state';

const cents = createOrderPriceFormat(2);

export function BookHistoryPanel({
  poolName,
  baseSymbol,
  quoteSymbol,
}: {
  poolName: string;
  baseSymbol: string;
  quoteSymbol: string;
}) {
  const { currentNetwork } = useNetwork();
  const load = useCallback(() => fetchPoolOrderUpdates(currentNetwork, poolName), [currentNetwork, poolName]);
  const { data, error, isLoading, revalidate } = usePolledResource(
    `order-updates:${currentNetwork}:${poolName}`,
    load,
    useAdaptiveTradePollMs(3000)
  );

  const { body, keys } = useHistoryRows(`${currentNetwork}:${poolName}`, data);
  if (!data?.length) {
    return (
      <TradePanelCenteredStateFrame>
        <TradePanelCenteredState
          variant={error ? undefined : 'muted'}
          headline={
            error
              ? 'Order history unavailable'
              : isLoading
                ? 'Loading order updates…'
                : 'No indexed order updates yet'
          }
          message=""
          icon={error || isLoading ? undefined : ListOrdered}
          onRetry={error ? revalidate : undefined}
        />
      </TradePanelCenteredStateFrame>
    );
  }

  // Keep sub-dollar ticks distinct, especially MySocial's six-decimal quotes.
  const prices = isUsdQuoteSymbol(quoteSymbol) && data.every(row => row.price >= 1)
    ? cents
    : createOrderPriceFormat(orderBookPriceDecimals(data.map(row => row.price)));
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <table
        className="w-full whitespace-nowrap text-xs tabular-nums"
        aria-label="Latest 100 bid and ask updates"
      >
        <thead className={tradeTableHeadClass}>
          <tr>
            <th className="py-2 pl-2 pr-1 text-left font-medium">Price ({quoteSymbol})</th>
            <th className="px-1 text-right font-medium">Size ({baseSymbol})</th>
            <th className="pl-1 pr-2 text-right font-medium">Time</th>
          </tr>
        </thead>
        <tbody ref={body}>
          {data.map((row, i) => {
            const isBid = row.type === 'buy';
            const Arrow = isBid ? ArrowUp : ArrowDown;
            return (
              <tr
                key={keys[i]}
                className="border-b border-trade-shell hover:bg-foreground/5"
                title={`${isBid ? 'Bid' : 'Ask'} ${row.status.replaceAll('_', ' ')} · Order ${row.order_id}`}
              >
                <td className={cn('py-1.5 pl-2 pr-1 text-left font-sans', isBid ? tradeUpTextClass : tradeDownTextClass)}>
                  <span className="inline-flex items-center gap-0.5">
                    <Arrow className="h-3 w-3 shrink-0" aria-hidden />
                    <span className="sr-only">{isBid ? 'Bid' : 'Ask'}</span>
                    {withCurrency(prices.format(row.price), quoteSymbol)}
                  </span>
                </td>
                <td className="px-1 text-right font-sans">
                  {withCurrency(formatOrderBookAmount(row.remaining_quantity, 8), baseSymbol)}
                </td>
                <td className="pl-1 pr-2 text-right font-sans text-[11px] text-muted-foreground">
                  <time title={new Date(row.timestamp).toLocaleString()}>
                    {new Date(row.timestamp).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      hourCycle: 'h23',
                    })}
                  </time>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
