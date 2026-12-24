'use client';

import type { SpotlightItem } from '@sehaj23/react-spotlight-search';
import { ChevronRight, Search } from 'lucide-react';
import { useRingGradientFromImage } from '@/hooks/useRingGradientFromImage';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { assetName, PairLabel, TokenMark } from './token-mark';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useOrderbookMarketTicker } from '@/hooks/useOrderbookMarketTicker';
import { useNetwork } from '@/lib/network-provider';
import { formatReservationPercent, reservationFillPercent } from '@/lib/graphql/spt-discovery';
import {
  formatTickerPrice,
  marketDisplayPrice,
  type OrderbookMarketSummary,
} from '@/lib/orderbook-indexer/ticker';
import { tradeDownTextClass, tradeUpTextClass } from '@/lib/trade-shell-styles';
import { cn } from '@/lib/utils';

const RECENT_KEY = 'sofiswap-market-search-recent';
const MAX_RECENT = 6;

function readRecentIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeRecentIds(ids: string[]) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(ids.slice(0, MAX_RECENT)));
  } catch {
    // Private mode can reject storage; search still works for this session.
  }
}

function baseSymbol(item: SpotlightItem): string {
  if (!item.id.startsWith('spt:') && !item.id.startsWith('owned:') && item.id.includes('_')) {
    return item.id.split('_')[0]?.toUpperCase() || item.name;
  }
  const word = item.name.split(/[·/]/)[0]?.trim() || item.name;
  return word.slice(0, 8);
}

function quoteFor(item: SpotlightItem, markets: OrderbookMarketSummary[]) {
  const market = markets.find((row) => row.trading_pairs === item.id);
  if (!market) return null;
  return {
    price: marketDisplayPrice(market),
    change: market.price_change_percent_24h ?? null,
  };
}

function SearchAvatar({ item, reserved }: { item: SpotlightItem; reserved: number | null }) {
  const symbol = baseSymbol(item);
  const isSpt = item.id.startsWith('spt:') || item.id.startsWith('owned:');
  const post = item.id.includes(':post:') || item.url.includes('/post/');
  const gradientId = useId().replace(/:/g, '');
  const { ringGradient } = useRingGradientFromImage(isSpt && reserved ? item.icon : null);

  if (!isSpt) return <TokenMark symbol={symbol} image={item.icon} className="h-10 w-10" />;

  const outline = post
    ? <rect x="5" y="1" width="30" height="38" rx="8" pathLength={100} />
    : <circle cx="20" cy="20" r="19" pathLength={100} />;

  return (
    <span className="relative grid h-10 w-10 shrink-0 place-items-center" aria-hidden>
      <TokenMark symbol={symbol} image={item.icon} square={post} className={post ? 'h-8 w-6' : undefined} />
      <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full" fill="none" strokeWidth={1.5}>
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop stopColor={ringGradient?.from ?? '#DFFFA8'} />
            <stop offset="1" stopColor={ringGradient?.to ?? '#9AE19D'} />
          </linearGradient>
        </defs>
        <g className="stroke-muted-foreground/35">{outline}</g>
        {reserved != null && reserved > 0 && (
          <g stroke={`url(#${gradientId})`} transform={post ? 'rotate(180 20 20)' : 'rotate(90 20 20)'}
            className="motion-safe:transition-[stroke-dasharray] motion-safe:duration-300"
            strokeLinecap="round" strokeDasharray={`${reserved} 100`}>
            {outline}
          </g>
        )}
      </svg>
    </span>
  );
}

export function TradeMarketSearch({
  open,
  items,
  loading,
  unavailable,
  onRetry,
  onClose,
  onSelect,
}: {
  open: boolean;
  items: SpotlightItem[];
  loading: boolean;
  unavailable: boolean;
  onRetry: () => void;
  onClose: () => void;
  onSelect: (item: SpotlightItem) => void;
}) {
  const { currentNetwork } = useNetwork();
  const { markets } = useOrderbookMarketTicker(currentNetwork);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    setRecentIds(readRecentIds());
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

  const recent = useMemo(
    () => recentIds.map((id) => byId.get(id)).filter((item): item is SpotlightItem => Boolean(item)),
    [byId, recentIds]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const haystack = [item.name, assetName(baseSymbol(item)), ...(item.tags ?? [])].join(' ').toLowerCase();
      return haystack.includes(q);
    });
  }, [items, query]);

  const rows = useMemo(() => {
    if (query.trim()) return filtered.slice(0, 24);
    const recentSet = new Set(recent.map((item) => item.id));
    return [...recent, ...filtered.filter((item) => !recentSet.has(item.id))].slice(0, 24);
  }, [filtered, query, recent]);

  useEffect(() => {
    setActive(0);
  }, [query, open]);

  useEffect(() => {
    if (open) document.getElementById(`market-option-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open, query]);

  const choose = (item: SpotlightItem) => {
    const next = [item.id, ...recentIds.filter((id) => id !== item.id)].slice(0, MAX_RECENT);
    setRecentIds(next);
    writeRecentIds(next);
    onSelect(item);
  };

  const recentCount = query.trim() ? 0 : Math.min(recent.length, rows.length);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        overlayClassName="bg-black/60 backdrop-blur-sm"
        className="trade-overlay top-[6dvh] w-[calc(100%-1.5rem)] max-w-lg translate-y-0 gap-0 overflow-hidden rounded-xl border-trade-shell bg-popover p-0 shadow-2xl sm:top-[12dvh] sm:[&>button]:hidden"
        aria-label="Search markets"
      >
        <DialogTitle className="sr-only">Search markets</DialogTitle>
        <div className="flex items-center gap-3 border-b border-trade-shell pl-4 pr-11 sm:pr-4">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActive((index) => Math.min(index + 1, Math.max(rows.length - 1, 0)));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActive((index) => Math.max(index - 1, 0));
              } else if (event.key === 'Enter' && rows[active]) {
                event.preventDefault();
                choose(rows[active]);
              }
            }}
            placeholder="Search markets and wallets"
            className="h-14 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
            role="combobox"
            aria-label="Search tokens, markets, and wallets"
            aria-expanded
            aria-activedescendant={rows[active] ? `market-option-${active}` : undefined}
            aria-autocomplete="list"
            aria-controls="trade-market-search-list"
          />
          <kbd className="hidden rounded border border-trade-shell px-1.5 py-0.5 font-sans text-[11px] text-muted-foreground sm:inline">
            esc
          </kbd>
        </div>
        {unavailable && !loading && (
          <div role="status" className="flex items-center justify-between border-b border-trade-shell px-4 py-2 text-sm">
            Spot markets are unavailable
            <button type="button" className="p-2 text-primary" onClick={onRetry}>Retry</button>
          </div>
        )}
        <div id="trade-market-search-list" role="listbox" className="max-h-[min(28.5rem,65dvh)] overflow-y-auto overscroll-contain">
          {rows.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted-foreground">
              {loading ? 'Loading markets…' : unavailable ? 'Search results may be incomplete.' : query.trim() ? 'No markets match that search.' : 'No markets on this network yet.'}
            </p>
          ) : (
            rows.map((item, index) => {
              const quote = quoteFor(item, markets);
              const reservedTag = item.tags?.find((tag) => tag.startsWith('reservation-pct:'));
              const reserved = reservationFillPercent(reservedTag?.slice('reservation-pct:'.length));
              const change = quote?.change;
              const pair = item.url === '/trade' ? item.name.split(' / ') : [];
              const subtype = item.name.match(/ (Profile SPT|Post SPT)$/)?.[1];
              const title = subtype ? item.name.slice(0, -subtype.length).trim() : item.name;
              const showHeader = index === 0 || (recentCount > 0 && index === recentCount);
              const header = index < recentCount ? 'Recent' : query.trim() ? 'Results' : 'Markets';
              return (
                <div key={item.id}>
                  {showHeader ? (
                    <p className="flex h-8 items-center border-b border-foreground/10 bg-foreground/[.03] px-4 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      {header}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    id={`market-option-${index}`}
                    tabIndex={-1}
                    role="option"
                    aria-selected={index === active}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => choose(item)}
                    className={cn(
                      'flex h-14 w-full items-center gap-2 border-b border-foreground/10 pl-3 pr-4 text-left',
                      index === active ? 'bg-primary/10' : 'hover:bg-foreground/5'
                    )}
                  >
                    <SearchAvatar item={item} reserved={reserved} />
                    <span className="min-w-0 flex-1 text-sm font-medium text-foreground">
                      <span className="block truncate">
                        {pair.length === 2 ? <PairLabel base={pair[0]} quote={pair[1]} /> : title}
                      </span>
                      {subtype && <span className="block text-xs font-normal text-muted-foreground">{subtype}</span>}
                    </span>
                    {quote?.price != null ? (
                      <span className="shrink-0 text-right">
                        <span className="block text-right text-[13px] tabular-nums text-foreground">
                          ${formatTickerPrice(quote.price)}
                        </span>
                        {change != null ? (
                          <span
                            className={cn(
                              'block font-sans text-[11px] tabular-nums',
                              change > 0 ? tradeUpTextClass : change < 0 ? tradeDownTextClass : 'text-muted-foreground'
                            )}
                          >
                            {change > 0 ? '+' : ''}
                            {change.toFixed(2)}%
                          </span>
                        ) : null}
                      </span>
                    ) : reserved != null ? (
                      <span className="shrink-0 text-right text-[13px] tabular-nums text-foreground">
                        {formatReservationPercent(reserved)}
                        <span className="block text-[11px] text-muted-foreground">Reserved</span>
                      </span>
                    ) : (
                      <span className="shrink-0 text-[11px] uppercase tracking-wide text-muted-foreground">
                        {item.id.startsWith('owned:') ? 'Held' : ''}
                      </span>
                    )}
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
