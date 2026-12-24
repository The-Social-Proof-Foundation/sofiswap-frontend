'use client';

/** Avatars on the SPT charts, marking when the signed-in user and people they follow traded. */

import { ReferenceDot } from 'recharts';

import type { ChartTrader } from '@/hooks/useSptChartTraders';
import { cn } from '@/lib/utils';

export type ChartTrade = { trader: ChartTrader; timeMs: number; action: 'reserved' | 'bought' | 'sold' };

/** A trade placed on the chart: its data coordinates, and how far across the plot it sits (0 to 1). */
export type PlacedTrade = ChartTrade & { x: number; y: number; at: number };

const SIZE = 28;
const OVERLAP = 10;
const GAP = 8;
const MAX_SHOWN = 3;
/** Trades closer together than this share of the plot are drawn as one stack. */
const STACK_WITHIN = 0.05;

function describe({ trader, action, timeMs }: ChartTrade): string {
  const when = new Date(timeMs).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return `${trader.name} ${action} · ${when}`;
}

function AvatarStack({ cx, cy, trades, at }: { cx: number; cy: number; trades: PlacedTrade[]; at: number }) {
  // Newest first, and one avatar per person however often they traded.
  const people = [...new Map(trades.map((t) => [t.trader.address, t.trader])).values()].reverse();
  const shown = people.slice(0, MAX_SHOWN);
  const extra = people.length - shown.length;
  const slots = shown.length + (extra > 0 ? 1 : 0);
  const width = SIZE + (slots - 1) * (SIZE - OVERLAP);
  // Centred on the trade, except at the plot's edges, where it would be cut off.
  const x = at < 0.05 ? cx + 2 : at > 0.95 ? cx - width - 2 : cx - width / 2;
  const label = trades.map(describe).join('\n');
  const chip = 'flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-border bg-muted text-[10px] font-medium text-foreground';
  return (
    <foreignObject x={x} y={Math.max(0, cy - SIZE - GAP)} width={width} height={SIZE}>
      <div className="flex" role="img" aria-label={label} title={label}>
        {shown.map((person, i) => (
          <span
            key={person.address}
            className={cn(chip, person.isViewer && 'border-primary')}
            style={{ width: SIZE, height: SIZE, marginLeft: i ? -OVERLAP : 0, zIndex: slots - i }}
          >
            {person.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={person.photo} alt="" className="h-full w-full object-cover" />
            ) : (
              person.name.slice(0, 1).toUpperCase()
            )}
          </span>
        ))}
        {extra > 0 ? (
          <span className={chip} style={{ width: SIZE, height: SIZE, marginLeft: -OVERLAP }}>+{extra}</span>
        ) : null}
      </div>
    </foreignObject>
  );
}

/** Recharts only draws its own elements, so call this inside a chart instead of rendering it as a component. */
export function chartAvatarDots(trades: readonly PlacedTrade[]) {
  const stacks: PlacedTrade[][] = [];
  for (const trade of [...trades].sort((a, b) => a.timeMs - b.timeMs)) {
    const stack = stacks[stacks.length - 1];
    if (stack && trade.at - stack[0].at < STACK_WITHIN) stack.push(trade);
    else stacks.push([trade]);
  }
  return stacks.map((stack) => {
    const { x, y, at } = stack[stack.length - 1];
    return (
      <ReferenceDot
        key={`${stack[0].timeMs}-${stack[0].trader.address}`}
        x={x}
        y={y}
        ifOverflow="visible"
        shape={({ cx, cy }: { cx?: number; cy?: number }) =>
          cx == null || cy == null ? <g /> : <AvatarStack cx={cx} cy={cy} trades={stack} at={at} />
        }
      />
    );
  });
}
