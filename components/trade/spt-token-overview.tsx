'use client';

/**
 * The SPT detail page's overview, laid out like the DripDrop iOS token view: the token's
 * thumbnail with a thin reservation ring, a large percentage headline, the reservation
 * progress chart against the launch threshold, open dotted detail rows and top holders.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
import { animate, useReducedMotion } from 'framer-motion';
import { Check, ChevronRight, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Area, AreaChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip } from '@/components/ui/chart';
import { SlidingSegmentTabs, type SlidingSegmentItem } from '@/components/ui/sliding-segment-tabs';
import { chartAvatarDots, type ChartTrade } from '@/components/trade/spt-chart-avatars';
import { SptAvatarRing } from '@/components/trade/spt-avatar-ring';
import { formatWalletAddressForDisplay } from '@/components/trade/trade-nav-profile-menu';
import { tradeSptSwapSegmentShellClass } from '@/lib/trade-shell-styles';
import { cn } from '@/lib/utils';

const VIDEO_RE = /\.(mp4|mov|webm|m4v)(\?|#|$)/i;

/** Up to 2 decimals for small numbers, fewer as they grow: 4.76, 25, 1,250. */
export function formatMyso(value: number): string {
  const digits = Math.abs(value) >= 1000 ? 0 : Math.abs(value) >= 100 ? 1 : 2;
  return value.toLocaleString('en-US', { maximumFractionDigits: digits });
}

export function formatUsd(value: number): string {
  if (value > 0 && value < 0.01) return '<$0.01';
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
}

function TokenMedia({ src, alt }: { src: string | null; alt: string }) {
  if (!src) {
    return <div className="h-full w-full bg-gradient-to-br from-zinc-700/80 to-zinc-900" aria-hidden />;
  }
  if (VIDEO_RE.test(src)) {
    return <video src={src} className="h-full w-full object-cover" muted playsInline preload="metadata" aria-label={alt} />;
  }
  return <Image src={src} alt={alt} fill sizes="96px" className="object-cover" unoptimized />;
}

/**
 * Post SPTs: the post's media as a rounded card, square unless `height` is set. Profile SPTs: the
 * round avatar.
 * Both draw the reservation ring exactly like the nav bar's account avatar, scaled to `size`.
 */
export function SptTokenThumb({
  post,
  src,
  percent,
  size = 84,
  height = size,
  alt,
}: {
  post: boolean;
  src: string | null;
  percent: number | null;
  size?: number;
  /** Post SPTs only; round avatars are always `size` tall. */
  height?: number;
  alt: string;
}) {
  // Lighter than the nav avatar's ring: these thumbs are larger, so a scaled stroke reads heavy.
  const scale = size / 48;
  const stroke = Math.max(1.5, 1.3 * scale);
  const inset = stroke + 2.5 * scale;
  const ring = percent != null;
  return (
    <div className="group relative shrink-0" style={{ width: size, height: post ? height : size }}>
      {ring ? <SptAvatarRing photo={src} percent={percent} size={size} stroke={stroke} post={post} height={post ? height : undefined} /> : null}
      <div
        className={cn(
          'absolute overflow-hidden border border-border bg-muted transition-transform duration-150 group-hover:scale-105',
          post ? 'rounded-[4px]' : 'rounded-full'
        )}
        style={{ inset: ring ? inset : 0 }}
      >
        <TokenMedia src={src} alt={alt} />
      </div>
    </div>
  );
}

/** A unit label such as MySo or SPT, in the secondary gray. */
export function Unit({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>;
}

/** "19.04%" with a muted percent sign, and "4.7 of 25 MySo reserved" underneath. */
export function SptReservationHeadline({
  percent,
  reserved,
  threshold,
}: {
  percent: number;
  reserved: number;
  threshold: number;
}) {
  const [whole, decimals] = Math.min(100, Math.max(0, percent)).toFixed(2).split('.');
  return (
    <div className="min-w-0">
      <p className="text-4xl font-medium leading-none tracking-[-0.02em] tabular-nums md:text-5xl">
        {whole}.<span className="text-muted-foreground">{decimals}%</span>
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        <span className="font-medium tabular-nums text-foreground">{formatMyso(reserved)}</span> of{' '}
        <span className="font-medium tabular-nums text-foreground">{formatMyso(threshold)}</span> MySo reserved
      </p>
    </div>
  );
}

type Range = '1D' | '1W' | '1M' | 'MAX';
const RANGE_MS: Record<Range, number> = { '1D': 86_400_000, '1W': 604_800_000, '1M': 2_592_000_000, MAX: Infinity };
const rangeItems: SlidingSegmentItem[] = (['1D', '1W', '1M', 'MAX'] as Range[]).map((value) => ({
  value,
  label: value,
  triggerClassName: 'px-1.5 py-0 text-[11px] leading-tight min-w-0',
}));

/** A change in the reserved total: withdrawals are negative. */
export type ReservationPoint = { timeMs: number; amount: number };

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** Evenly spaced time labels for the whole range, so a sparse pool still reads as a timeline. */
function timeTicks(start: number, end: number, range: Range): number[] {
  const step = range === '1D' ? 4 * HOUR_MS : range === '1W' ? DAY_MS : range === '1M' ? 7 * DAY_MS : (end - start) / 4;
  if (!(step > 0)) return [start];
  const ticks: number[] = [];
  for (let t = start; t <= end + 1; t += step) ticks.push(t);
  return ticks;
}

function formatTick(ms: number, stepMs: number): string {
  const d = new Date(ms);
  return stepMs < DAY_MS
    ? d.toLocaleTimeString('en-US', { hour: 'numeric' })
    : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Total reserved over time as a step line, with the launch threshold drawn across it. */
export function SptReservationChart({
  points,
  total,
  threshold,
  startMs,
  trades = [],
}: {
  points: readonly ReservationPoint[];
  total: number;
  threshold: number;
  startMs: number | null;
  /** Reservations by the viewer and people they follow, drawn as avatars on the line. */
  trades?: readonly ChartTrade[];
}) {
  const [range, setRange] = useState<Range>('MAX');

  // While switching ranges, the chart's left edge on its way to the new range's start.
  const [zoomStart, setZoomStart] = useState<number | null>(null);
  const zoom = useRef<{ stop: () => void } | null>(null);
  const reduceMotion = useReducedMotion();
  useEffect(() => () => zoom.current?.stop(), []);

  const sorted = useMemo(
    () => [...points].filter((p) => Number.isFinite(p.timeMs)).sort((a, b) => a.timeMs - b.timeMs),
    [points]
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps -- picks up the current time on each new range or reservation
  const now = useMemo(() => Date.now(), [sorted, total, range]);
  const first = sorted[0]?.timeMs ?? now;
  const origin = Math.min(startMs ?? first, first);
  const rangeStart = (value: Range) => (value === 'MAX' ? origin : Math.max(origin, now - RANGE_MS[value]));
  const from = rangeStart(range);
  const start = zoomStart ?? from;

  const data = useMemo(() => {
    // Older rows can be missing; scale so the line still ends at the pool's on-chain total.
    const listed = sorted.reduce((sum, p) => sum + p.amount, 0);
    let running = Math.max(0, total - listed);
    const rows: Array<{ t: number; reserved: number }> = [];
    for (const p of sorted) {
      if (p.timeMs < start) {
        running += p.amount;
        continue;
      }
      if (rows.length === 0) rows.push({ t: start, reserved: running });
      running += p.amount;
      rows.push({ t: p.timeMs, reserved: running });
    }
    if (rows.length === 0) rows.push({ t: start, reserved: running });
    // A little room after now, so a reservation made just now isn't lost on the chart's edge.
    const last = Math.max(now, rows[rows.length - 1].t + 1);
    rows.push({ t: last + (now - from) * 0.04, reserved: total || running });
    return rows;
  }, [sorted, total, start, now, from]);
  const end = data[data.length - 1].t;

  const changeRange = (next: Range) => {
    zoom.current?.stop();
    setRange(next);
    const target = rangeStart(next);
    if (reduceMotion || target === start || end <= target || end <= start) {
      setZoomStart(null);
      return;
    }
    // Scale the visible span by a steady ratio, so 10 days to 1 day zooms evenly.
    const span = end - start;
    const ratio = (end - target) / span;
    setZoomStart(start);
    zoom.current = animate(0, 1, {
      duration: 0.5,
      ease: 'easeInOut',
      onUpdate: (progress) => setZoomStart(end - span * ratio ** progress),
      onComplete: () => setZoomStart(null),
    });
  };

  const top = Math.max(threshold, total) * 1.12 || 1;
  const placedTrades = trades
    .filter((trade) => trade.timeMs >= start && trade.timeMs <= end)
    .map((trade) => ({
      ...trade,
      x: trade.timeMs,
      // History times are whole seconds, so allow for rounding.
      y: data.reduce((value, row) => (row.t <= trade.timeMs + 1_000 ? row.reserved : value), data[0].reserved),
      at: end > start ? (trade.timeMs - start) / (end - start) : 0,
    }));
  // Labels are for the range being shown next; they fade in while the line moves.
  const xTicks = timeTicks(from, end, range);
  const xStep = xTicks.length > 1 ? xTicks[1] - xTicks[0] : DAY_MS;
  // Quarter marks up to the threshold; zero is left off so no label sits on the bottom edge.
  const yTicks = threshold > 0 ? [0.25, 0.5, 0.75].map((f) => threshold * f) : [];

  return (
    <div className="space-y-3 pb-3 sm:pb-4">
      <ChartContainer
        config={{ reserved: { label: 'Reserved', color: 'hsl(var(--primary))' } }}
        className="aspect-auto h-[min(48vw,300px)] min-h-[200px] w-full [&_.recharts-surface]:overflow-visible"
      >
        <AreaChart data={data} margin={{ left: 0, right: 0, top: 18, bottom: 0 }}>
          <defs>
            <linearGradient id="sptReservedFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-reserved)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--color-reserved)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.5} />
          <XAxis dataKey="t" type="number" scale="time" domain={[start, end]} hide />
          {/* Mirrored so the labels sit inside the plot and the line can still run edge to edge. */}
          <YAxis
            domain={[0, top]}
            ticks={yTicks}
            mirror
            axisLine={false}
            tickLine={false}
            width={0}
            tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))', dx: 12, dy: -8, textAnchor: 'start' }}
            tickFormatter={(v) => formatMyso(Number(v))}
          />
          {threshold > 0 ? (
            <ReferenceLine
              y={threshold}
              stroke="hsl(var(--muted-foreground))"
              strokeOpacity={0.5}
              strokeDasharray="4 4"
              label={({ viewBox }: { viewBox?: { x?: number; y?: number; width?: number } }) => (
                // A tag centred on the line, so it doesn't float between the line and the grid above.
                <foreignObject x={viewBox?.x ?? 0} y={(viewBox?.y ?? 0) - 11} width={viewBox?.width ?? 0} height={22}>
                  <div className="flex h-full items-center justify-center">
                    <span className="flex h-full items-center whitespace-nowrap rounded-md border border-border bg-popover px-2 text-[11px] leading-none tabular-nums text-muted-foreground">
                      Threshold · {formatMyso(threshold)} MySo
                    </span>
                  </div>
                </foreignObject>
              )}
            />
          ) : null}
          <ChartTooltip
            cursor={{ stroke: 'hsl(var(--border))', strokeDasharray: '4 4' }}
            content={({ active, payload }) => {
              const row = active ? (payload?.[0]?.payload as { t: number; reserved: number } | undefined) : undefined;
              if (!row) return null;
              return (
                <div className="rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md">
                  <p className="text-muted-foreground">
                    {new Date(Math.min(row.t, now)).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                  </p>
                  <p className="font-medium tabular-nums text-foreground">{formatMyso(row.reserved)} MySo</p>
                </div>
              );
            }}
          />
          <Area
            type="stepAfter"
            dataKey="reserved"
            stroke="var(--color-reserved)"
            strokeWidth={2}
            fill="url(#sptReservedFill)"
            dot={false}
            isAnimationActive={false}
          />
          {chartAvatarDots(placedTrades)}
        </AreaChart>
      </ChartContainer>
      {/* Time labels sit under the chart, so the line itself can run to the panel's sides. */}
      <div key={range} className="relative mx-3 h-4 text-xs text-muted-foreground tabular-nums motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500 sm:mx-4">
        {xTicks.map((t, i) => {
          const at = end > from ? (t - from) / (end - from) : 0;
          return (
            <span
              key={t}
              // Every other label drops on phones so a week of dates doesn't overlap.
              className={cn('absolute top-0 whitespace-nowrap', xTicks.length > 5 && i % 2 === 1 && 'hidden sm:inline')}
              style={{ left: `${at * 100}%`, transform: `translateX(-${at * 100}%)` }}
            >
              {formatTick(t, xStep)}
            </span>
          );
        })}
      </div>
      <SlidingSegmentTabs
        value={range}
        onValueChange={(v) => changeRange(v as Range)}
        className="mx-auto min-w-0 sm:max-w-[280px]"
        listClassName={cn(tradeSptSwapSegmentShellClass, 'grid h-9 w-full grid-cols-4')}
        aria-label="Chart range"
        draggable
        items={rangeItems}
      />
    </div>
  );
}

/** An open label … value row with a dotted leader, as iOS lists token details. */
export function DottedRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-2 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-4 flex-1 translate-y-[-3px] border-b border-dotted border-muted-foreground/40" aria-hidden />
      <span className="flex shrink-0 items-center gap-1.5 tabular-nums text-foreground">{children}</span>
    </div>
  );
}

export type TopHolder = {
  address: string;
  name: string;
  username: string | null;
  photo: string | null;
  amount: number;
};

/** Holders ranked by amount, with their share of the total. */
export function SptTopHolders({
  holders,
  limit = 5,
  className,
}: {
  holders: readonly TopHolder[];
  limit?: number;
  className?: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const total = holders.reduce((sum, h) => sum + h.amount, 0);
  const ranked = [...holders].sort((a, b) => b.amount - a.amount);
  const shown = showAll ? ranked : ranked.slice(0, limit);
  if (ranked.length === 0) return null;
  return (
    <section aria-labelledby="spt-top-holders" className={className}>
      <div className="mb-3 flex items-center justify-between px-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <h2 id="spt-top-holders">Top holders</h2>
        <span>Share</span>
      </div>
      <ol className="overflow-hidden rounded-2xl border border-trade-shell bg-foreground/[0.03]">
        {shown.map((h, i) => (
          <li key={h.address} className="border-b border-trade-shell last:border-b-0">
            <div className="flex items-center gap-3 px-4 py-3" title={h.address}>
              <span className="w-4 shrink-0 text-center text-xs tabular-nums text-muted-foreground">{i + 1}</span>
              <SptTokenThumb post={false} src={h.photo} percent={total > 0 ? (h.amount / total) * 100 : 0} size={40} alt="" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-foreground">{h.name}</span>
                {h.username ? <span className="block truncate text-xs text-muted-foreground">@{h.username}</span> : null}
              </span>
              <span className="shrink-0 text-sm font-medium tabular-nums text-foreground">
                {total > 0 ? `${((h.amount / total) * 100).toFixed(h.amount === total ? 0 : 1)}%` : '—'}
              </span>
            </div>
          </li>
        ))}
        {ranked.length > limit ? (
          <li>
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3 text-sm text-foreground transition-colors hover:bg-foreground/[0.04]"
            >
              {showAll ? 'Show less' : 'More'}
              <ChevronRight className={cn('h-4 w-4 text-muted-foreground transition-transform', showAll && '-rotate-90')} />
            </button>
          </li>
        ) : null}
      </ol>
    </section>
  );
}

/** A token address with a copy button, sized like the other detail values so it is not squeezed. */
export function CopyAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  const label = formatWalletAddressForDisplay(address, 8, 8);
  const onCopy = useCallback(() => {
    void navigator.clipboard.writeText(address).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      toast.success('Address copied to clipboard', { description: label });
    });
  }, [address, label]);
  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      onClick={onCopy}
      title={address}
      className="inline-flex items-center gap-2 whitespace-nowrap rounded-md text-foreground transition-colors hover:text-muted-foreground"
    >
      <Icon className={cn('h-3.5 w-3.5', copied ? 'text-green-500' : 'text-muted-foreground')} aria-hidden />
      {label}
      <span className="sr-only">Copy address</span>
    </button>
  );
}
