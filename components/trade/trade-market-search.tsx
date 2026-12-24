'use client';

import { profileRingLayout, SptAvatarRing } from './spt-avatar-ring';

import type { SpotlightItem } from '@sehaj23/react-spotlight-search';
import { ChevronRight, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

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
  if (!isSpt) return <TokenMark symbol={symbol} image={item.icon} className="h-11 w-11" />;

  const { stroke, inset } = profileRingLayout(44);
  return (
    <span className="relative grid h-11 w-11 shrink-0 place-items-center" aria-hidden>
      {post ? (
        <TokenMark symbol={symbol} image={item.icon} square className="h-9 w-[27px] rounded-[3px]" />
      ) : (
        <span className="absolute flex" style={{ inset }}>
          <TokenMark symbol={symbol} image={item.icon} className="h-full w-full border border-border" />
        </span>
      )}
      <SptAvatarRing photo={item.icon} percent={reserved ?? 0} size={44} stroke={post ? 1.5 : stroke} post={post} />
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
  anchor,
}: {
  /** Viewport point to drop down from (under the pair button). Centered when omitted. */
  anchor?: { top: number; left: number } | null;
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
        overlayClassName={cn('duration-100', anchor ? 'bg-black/20' : 'bg-black/60 backdrop-blur-sm')}
        className={cn(
          'trade-overlay w-[calc(100%-1.5rem)] max-w-lg gap-0 duration-100 overflow-hidden rounded-xl border-trade-shell bg-popover p-0 shadow-2xl sm:[&>button]:hidden',
          anchor
            ? // Drop down from the anchor: no centering, and only a quick fade (no slide or zoom).
              'max-w-md translate-x-0 translate-y-0'
            : 'top-[6dvh] translate-y-0 sm:top-[12dvh]'
        )}
        style={
          anchor
            ? {
                // The list fills the space under the button, not past the bottom of the screen.
                ['--search-list-max' as string]: `max(10rem, calc(100dvh - ${anchor.top}px - 4.5rem))`,
                // The base dialog slides in from the screen's center and zooms; inline values beat those
                // classes, so the dropdown only fades in place.
                ['--tw-enter-translate-x' as string]: '0',
                ['--tw-enter-translate-y' as string]: '0',
                ['--tw-enter-scale' as string]: '1',
                ['--tw-exit-translate-x' as string]: '0',
                ['--tw-exit-translate-y' as string]: '0',
                ['--tw-exit-scale' as string]: '1',
                animationDuration: '90ms',
                top: anchor.top,
                // Keep the panel on screen when the button sits near the right edge.
                left: Math.max(12, Math.min(anchor.left, (typeof window === 'undefined' ? 0 : window.innerWidth) - 448 - 12)),
              }
            : undefined
        }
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
          <kbd className="hidden h-6 w-8 shrink-0 place-items-center rounded border border-trade-shell bg-foreground/[0.06] font-sans text-[11px] leading-none text-muted-foreground sm:grid">
            esc
          </kbd>
        </div>
        {unavailable && !loading && (
          <div role="status" className="flex items-center justify-between border-b border-trade-shell px-4 py-2 text-sm">
            Spot markets are unavailable
            <button type="button" className="p-2 text-primary" onClick={onRetry}>Retry</button>
          </div>
        )}
        <div id="trade-market-search-list" role="listbox" className={cn(
            'overflow-y-auto overscroll-contain',
            anchor ? 'max-h-[min(28.5rem,var(--search-list-max))]' : 'max-h-[min(28.5rem,65dvh)]'
          )}>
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
              const header = index < recentCount ? 'Recent' : query.trim() ? 'Results' : null;
              return (
                <div key={item.id}>
                  {showHeader && header ? (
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
                          ${formatTickerPrice(quote.price, true)}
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
