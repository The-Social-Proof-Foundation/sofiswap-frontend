'use client';

import { tradeTableHeadClass } from '@/lib/trade-shell-styles';
import { MarketPair } from './token-mark';
import { useHistoryRows } from '@/hooks/useHistoryRows';

import { withCurrency } from '@/lib/trade/orderbook-format';

import { spotAssetSymbolDisplay } from '@/lib/trade/trade-pool-catalog';
import { cn } from '@/lib/utils';
import type { UserTradeHistoryRow } from '@/lib/trade/activity-tables';

const th = 'text-center font-medium whitespace-nowrap';
const td = 'py-1 text-xs tabular-nums text-foreground';

export function TradeUserTradeHistoryTable({
  rows,
  className,
}: {
  rows: UserTradeHistoryRow[];
  className?: string;
}) {
  const { body, keys } = useHistoryRows(rows[0]?.market ?? '', rows);
  if (rows.length === 0) return null;

  return (
    <div className={cn('min-h-0 min-w-0 overflow-x-auto', className)}>
      <table className="w-full min-w-[960px] border-collapse text-center">
        <thead className={tradeTableHeadClass}>
          <tr>
            <th className={cn(th, 'py-2 pl-4 pr-2 text-left')}>Market</th>
            <th className={cn(th, 'py-2 px-2')}>Side</th>
            <th className={cn(th, 'py-2 px-2')}>Role</th>
            <th className={cn(th, 'py-2 px-2 text-center')}>Price</th>
            <th className={cn(th, 'py-2 px-2 text-center')}>Fee</th>
            <th className={cn(th, 'py-2 px-2')}>Fee Type</th>
            <th className={cn(th, 'py-2 px-2 text-center')}>Base Volume</th>
            <th className={cn(th, 'py-2 px-2 text-center')}>Quote Volume</th>
            <th className={cn(th, 'py-2 pl-2 pr-4 text-right')}>Time</th>
          </tr>
        </thead>
        <tbody ref={body}>
          {rows.map((row, i) => {
            const [base, quote] = row.market.split(/[_/-]/);
            return (
              <tr key={keys[i]} className="border-b border-trade-shell hover:bg-foreground/5">
                <td className={cn(td, 'pl-4 pr-2 text-left')}>
                  <MarketPair base={spotAssetSymbolDisplay(base)} quote={spotAssetSymbolDisplay(quote)} />
                </td>
                <td
                  className={cn(
                    'py-1 px-2 text-xs font-medium',
                    row.side === 'buy'
                      ? 'text-[#3d6b48] dark:text-[#9AE19D]'
                      : 'text-[#DC2626] dark:text-[#f07167]'
                  )}
                >
                  {row.side === 'buy' ? 'BUY' : 'SELL'}
                </td>
                <td className={cn(td, 'px-2')}>{row.role}</td>
                <td className={cn(td, 'px-2 text-center')}>{withCurrency(row.price, quote)}</td>
                <td className={cn(td, 'px-2 text-center')}>{withCurrency(row.fee, row.feeType)}</td>
                <td className={cn(td, 'px-2')}>{row.feeType}</td>
                <td className={cn(td, 'px-2 text-center')}>{withCurrency(row.baseVolume, base)}</td>
                <td className={cn(td, 'px-2 text-center')}>{withCurrency(row.quoteVolume, quote)}</td>
                <td className={cn(td, 'pl-2 pr-4 whitespace-nowrap text-right')}>{row.time}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
