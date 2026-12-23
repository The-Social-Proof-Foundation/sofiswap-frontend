'use client';

import Link from 'next/link';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { useOrderbookMarketTicker } from '@/hooks/useOrderbookMarketTicker';
import { useNetwork } from '@/lib/network-provider';
import { NETWORK_LABELS } from '@/lib/network-utils';
import { formatTickerPrice, marketDisplayPrice } from '@/lib/orderbook-indexer/ticker';
import { poolTickerForKey } from '@/lib/trade/trade-pool-catalog';
import { tradePathWithPool } from '@/lib/trade-route-path';
import { tradeDownTextClass, tradeUpTextClass } from '@/lib/trade-shell-styles';
import { PairLabel, TokenMark } from '@/components/trade/token-mark';
import { withCurrency } from '@/lib/trade/orderbook-format';
import { MarketLatency } from './market-latency';

export function LandingMarkets() {
  const { currentNetwork } = useNetwork();
  const { markets, isLoading, error } = useOrderbookMarketTicker(currentNetwork);

  return (
    <section id="markets" className="landing-section scroll-mt-16 border-b border-border">
      <div className="mx-auto grid max-w-[82rem] items-center gap-10 px-5 sm:px-8 lg:grid-cols-[2fr_3fr] lg:gap-16 xl:gap-24">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.16em] text-primary">Native order book</p>
          <h2 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">Spot markets</h2>
          <p className="mt-5 max-w-sm leading-7 text-muted-foreground">
            Choose a pair to see its order book. Trade at the best available price or set a limit.
          </p>
          <Link
            href="/trade"
            className="mt-7 inline-flex items-center gap-2 font-medium text-foreground/80 transition-colors hover:text-primary"
          >
            Open exchange <ArrowRight size={17} />
          </Link>
        </div>
        <div className="min-w-0 overflow-hidden rounded-2xl border border-foreground/10 bg-card">
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-left text-sm tabular-nums sm:text-base">
              <caption className="sr-only">Spot markets on {NETWORK_LABELS[currentNetwork]}</caption>
              <thead className="bg-foreground/[.045] text-xs text-muted-foreground sm:text-sm">
                <tr>
                  <th scope="col" className="py-2 pl-3 pr-1 font-medium sm:pl-6">
                    Pair <span className="hidden sm:inline">on {NETWORK_LABELS[currentNetwork]}</span>
                  </th>
                  <th scope="col" className="px-2 text-right font-medium sm:px-4">Price</th>
                  <th scope="col" className="whitespace-nowrap pl-1 pr-3 text-right font-medium sm:pr-16">
                    24h<span className="sr-only sm:not-sr-only"> change</span>
                  </th>
                </tr>
              </thead>
              <tbody className="[&>tr>*]:border-t [&>tr>*]:border-border">
                {markets.length > 0 && !error ? (
                  markets.slice(0, 4).map((market) => {
                    const pair = market.trading_pairs;
                    const { base, quote } = poolTickerForKey(currentNetwork, pair);
                    const price = marketDisplayPrice(market);
                    const change = market.price_change_percent_24h;
                    return (
                      <tr
                        key={pair}
                        className="group relative font-medium transition-colors hover:bg-foreground/5 focus-within:bg-foreground/5"
                      >
                        <th scope="row" className="py-4 pl-3 pr-1 font-medium sm:py-5 sm:pl-6">
                          <Link
                            href={tradePathWithPool('/trade', pair)}
                            className="flex items-center gap-2 leading-5 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-primary sm:gap-3"
                          >
                            <TokenMark symbol={base} className="h-6 w-6 sm:h-8 sm:w-8" />
                            <PairLabel base={base} quote={quote} />
                          </Link>
                        </th>
                        <td className="whitespace-nowrap px-2 text-right sm:px-4">
                          {price == null ? '—' : withCurrency(formatTickerPrice(price), quote)}
                        </td>
                        <td className="whitespace-nowrap pl-1 pr-3 text-right sm:pr-6">
                          <span className={!change ? '' : change > 0 ? tradeUpTextClass : tradeDownTextClass}>
                            {change == null ? '—' : `${change > 0 ? '+' : ''}${change.toFixed(2)}%`}
                          </span>
                          <ChevronRight
                            aria-hidden
                            size={16}
                            className="ml-6 hidden text-muted-foreground group-hover:text-primary sm:inline-block"
                          />
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={3} className="px-4 py-10 text-center text-sm text-muted-foreground">
                      <span role="status">
                        {error
                          ? 'Market prices are temporarily unavailable.'
                          : isLoading
                            ? 'Loading markets…'
                            : 'No spot markets on this network yet.'}
                      </span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="border-t border-border bg-foreground/[.02] px-3 py-2 sm:px-6">
            <MarketLatency />
          </div>
        </div>
      </div>
    </section>
  );
}
