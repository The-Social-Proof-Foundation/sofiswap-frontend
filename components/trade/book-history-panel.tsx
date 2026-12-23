'use client';

import { useHistoryRows } from '@/hooks/useHistoryRows';

import { useCallback } from 'react';
import { useAdaptiveTradePollMs } from '@/hooks/useAdaptiveTradePollMs';
import { usePolledResource } from '@/hooks/usePolledResource';
import { useNetwork } from '@/lib/network-provider';
import { fetchPoolOrderUpdates } from '@/lib/orderbook-indexer/orders';
import { tradeTableHeadClass, tradeDownTextClass, tradeUpTextClass } from '@/lib/trade-shell-styles';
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
        className="w-full whitespace-nowrap text-center text-xs tabular-nums"
        aria-label="Latest 100 bid and ask updates"
      >
        <thead className={tradeTableHeadClass}>
          <tr>
            <th className="px-2 py-2 text-center font-medium">Order</th>
            <th className="px-1 font-medium">Price ({quoteSymbol})</th>
            <th className="px-2 font-medium">Size ({baseSymbol})</th>
          </tr>
        </thead>
        <tbody ref={body}>
          {data.map((row, i) => (
            <tr key={keys[i]} className="border-b border-trade-shell hover:bg-foreground/5">
              <td className="px-2 py-1 text-center leading-[14px]" title={`Order ${row.order_id}`}>
                <span className={row.type === 'buy' ? tradeUpTextClass : tradeDownTextClass}>
                  {row.type === 'buy' ? 'Bid' : 'Ask'}
                </span>
                <span className="block text-[11px] capitalize text-muted-foreground">
                  {row.status.replaceAll('_', ' ')}
                </span>
              </td>
              <td className="px-1 align-middle font-sans">
                {withCurrency(prices.format(row.price), quoteSymbol)}
              </td>
              <td className="px-2 font-sans">
                {withCurrency(formatOrderBookAmount(row.remaining_quantity, 8), baseSymbol)}
                <time
                  className="block font-sans text-[10px] text-muted-foreground"
                  title={new Date(row.timestamp).toLocaleString()}
                >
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
          ))}
        </tbody>
      </table>
    </div>
  );
}
