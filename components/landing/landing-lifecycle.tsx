'use client';

import Link from 'next/link';

import { useCallback, useMemo, useRef, useState } from 'react';
import { usePolledResource } from '@/hooks/usePolledResource';
import { useNetwork } from '@/lib/network-provider';
import { NETWORK_LABELS } from '@/lib/network-utils';
import { baseUnitsToDisplay, SPT_SCALE } from '@/lib/spt/amounts';
import {
  fetchLandingSpt,
  marginalPrice,
  reserveAt,
  priceAtReserve,
  type Subject,
} from '@/lib/graphql/landing-spt';

const format = (n: bigint) =>
  baseUnitsToDisplay(n, 9).replace(/^\d+/, (digits) => BigInt(digits).toLocaleString('en-US'));
type Snapshot = Omit<Awaited<ReturnType<typeof fetchLandingSpt>>, 'projection'>;

const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumSignificantDigits: 5,
});
const unit = <span className="font-medium text-muted-foreground">MySo</span>;

async function loadUsd() {
  const response = await fetch('/api/myso-price', { cache: 'no-store' });
  if (!response.ok) throw new Error('Price unavailable');
  const { priceUsd } = await response.json();
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) throw new Error('Invalid price');
  return priceUsd as number;
}

function Curve({ data, quote }: { data: Snapshot; quote: ReturnType<typeof usePolledResource<number>> }) {
  const [position, setPosition] = useState(0);
  const drag = useRef<{ id: number; x: number; start: number } | null>(null);
  const { data: usd, error, revalidate } = quote;
  const { launch, base, supply, coefficient, poolId } = data;
  const preview = !poolId;
  const reserving = preview && position <= 0;
  const reserved = (data.threshold * BigInt(1000 + Math.min(position, 0))) / BigInt(1000);
  const current = reserveAt(data, supply);
  const span = coefficient
    ? Math.sqrt((Number(base) * 10000) / Number(coefficient)) * Number(SPT_SCALE)
    : Number(launch);
  const max = launch + BigInt(Math.ceil(Math.max(span, Number(launch) / 2, Number(supply - launch) * 1.1)));
  const ceiling = reserveAt(data, max);
  const demand = ((position < 0 ? current : ceiling - current) * BigInt(position)) / BigInt(1000);
  const price = position === 0 ? marginalPrice(data, supply) : priceAtReserve(data, current + demand);
  const peak = marginalPrice(data, max);
  // Split the axis at zero demand, matching the slider's buy and sell ranges.
  const center = current > BigInt(0) ? 200 : 12;
  const cursor = center + (position / 1000) * (388 - center);
  const y = useCallback(
    (p: bigint) => (peak === base ? 122 : 122 - (108 * Number(p - base)) / Number(peak - base)),
    [peak, base],
  );
  const curve = useMemo(
    () =>
      Array.from({ length: 101 }, (_, i) => {
        const offset = current > BigInt(0) ? i - 50 : i;
        const volume =
          ((offset < 0 ? current : ceiling - current) * BigInt(offset)) /
          BigInt(current > BigInt(0) ? 50 : 100);
        const point = priceAtReserve(data, current + volume);
        return (i ? 'L' : 'M') + (12 + (376 * i) / 100).toFixed(2) + ' ' + y(point).toFixed(2);
      }).join(''),
    [data, current, ceiling, y],
  );
  const value = (n: bigint) => Number(n) / Number(SPT_SCALE);
  const delta = value(demand).toLocaleString('en-US', {
    maximumSignificantDigits: 5,
    signDisplay: 'exceptZero',
  });
  return (
    <>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-2 py-3">
        <div>
          <div className="text-xs text-muted-foreground">
            {reserving ? 'Projected launch price' : position || preview ? 'Simulated price' : 'Current price'}
          </div>
          <output htmlFor="demand" className="text-3xl font-bold tracking-tight text-primary">
            {usd ? dollars.format(value(price) * usd) : '$—'}{' '}
            <span className="text-sm font-medium text-muted-foreground">/ token</span>
          </output>
        </div>
        <div className="text-sm sm:text-right">
          {format(price)} {unit}
          <div className="text-xs text-muted-foreground">
            {usd ? (
              '1 MySo = ' + dollars.format(usd)
            ) : error ? (
              <button className="underline" onClick={revalidate}>
                Retry dollar price
              </button>
            ) : (
              'Fetching dollar price…'
            )}
          </div>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm tabular-nums">
        <div className="rounded-xl border border-foreground/10 bg-foreground/[.035] p-3">
          <dt className="text-xs leading-5 text-muted-foreground">Launch target</dt>
          <dd className="mt-1 break-words font-bold">
            {format(data.threshold)} {unit}
          </dd>
        </div>
        <div className="rounded-xl border border-foreground/10 bg-foreground/[.035] p-3">
          <dt className="flex flex-wrap items-center justify-between gap-x-1 text-xs leading-5 text-muted-foreground">
            Wallet cap
            <span
              className="whitespace-nowrap rounded-md bg-primary/10 px-1.5 text-[10px] font-bold text-primary"
              title="Maximum share of token supply per wallet after launch"
            >
              {data.holdPercent}% hold limit
            </span>
          </dt>
          <dd className="mt-1 break-words font-bold">
            <span className="sr-only">Reservation limit </span>
            {format(data.cap)} {unit}
          </dd>
        </div>
      </dl>
      <svg
        viewBox="0 0 400 142"
        className="my-1 w-full"
        role="img"
        aria-label={
          preview
            ? `Reservations have no trading gains. At ${format(data.threshold)} MySo the owner can launch. Trading begins after launch.`
            : 'Token price versus net demand'
        }
      >
        <defs>
          <linearGradient id="premium" x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".24" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[14, 68, 122].map((i) => (
          <path key={i} d={`M12 ${i}H388`} stroke="currentColor" opacity=".12" strokeDasharray="3 4" />
        ))}
        {preview && (
          <g fill="currentColor" fontSize="13" fontWeight="600">
            <rect x="6" y="3" width="194" height="128" rx="6" opacity=".045" />
            <text x="12" y="19" fontSize="10" className="text-muted-foreground">
              Target {format(data.threshold)} MySo
            </text>
            <path d="M12 25H194" stroke="currentColor" opacity=".45" strokeDasharray="4 4" />
            <text x="103" y="62" textAnchor="middle">
              Reservations only
            </text>
            <text x="103" y="82" textAnchor="middle" className="text-muted-foreground">
              No trading gains
            </text>
          </g>
        )}
        <g className="text-primary">
          <path d={curve + 'V122H12Z'} fill="url(#premium)" />
          <path d={curve} stroke="currentColor" strokeWidth="3" fill="none" />
          {preview && (
            <path d="M12 122H200" className="text-muted-foreground" stroke="currentColor" strokeWidth="3" />
          )}
          <path d={`M${center} 14V122`} stroke="currentColor" strokeDasharray="4 4" opacity=".6" />
          <circle cx={cursor} cy={y(price)} r="10" fill="currentColor" opacity=".2" />
          <circle cx={cursor} cy={y(price)} r="5" fill="currentColor" />
        </g>
        <text x={preview ? 210 : 12} y="28" className="text-muted-foreground" fontSize="10" fill="currentColor">
          {usd ? dollars.format(value(peak) * usd) : format(peak) + ' MySo'}
        </text>
      </svg>
      <div className="flex items-center justify-between text-sm">
        <label htmlFor="demand" className="font-bold">
          {reserving ? 'Simulated reservations' : 'Net demand'}
        </label>
        <div>
          {position !== 0 && (
            <button type="button" className="mr-3 text-xs text-primary" onClick={() => setPosition(0)}>
              Reset
            </button>
          )}
          {reserving ? format(reserved) : delta} {unit}
        </div>
      </div>
      <div
        className="demand-ruler"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          event.currentTarget.querySelector('input')?.focus({ preventScroll: true });
          drag.current = { id: event.pointerId, x: event.clientX, start: position };
        }}
        onPointerMove={(event) => {
          const origin = drag.current;
          if (!origin || origin.id !== event.pointerId) return;
          const next =
            origin.start + Math.round(((origin.x - event.clientX) * 1000) / event.currentTarget.clientWidth);
          setPosition(Math.max(current > BigInt(0) ? -1000 : 0, Math.min(1000, next)));
        }}
        onLostPointerCapture={(event) => {
          if (drag.current?.id === event.pointerId) drag.current = null;
        }}
      >
        <div aria-hidden className="demand-ticks" style={{ transform: `translateX(${-position / 20}%)` }} />
        <input
          id="demand"
          className="sr-only pointer-events-none"
          type="range"
          min={current > BigInt(0) ? -1000 : 0}
          max={1000}
          value={position}
          aria-valuetext={reserving ? format(reserved) + ' MySo reserved' : delta + ' MySo'}
          onChange={(e) => setPosition(e.currentTarget.valueAsNumber)}
        />
      </div>
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{preview ? 'Reserve' : 'Sell'}</span>
        {preview && <span>Owner launches</span>}
        <span>{preview ? 'Trade' : 'Buy'}</span>
      </div>
      {(poolId || !data.enabled) && (
        <p className="mt-2 text-xs text-muted-foreground">
          {poolId && (
            <span title={poolId}>
              Pool {poolId.slice(0, 8)} <span className="ml-2">Before fees</span>
            </span>
          )}
          {!data.enabled && <span className={poolId ? 'ml-2' : ''}>Trading paused</span>}
        </p>
      )}
    </>
  );
}

function useSubjectCurve(network: ReturnType<typeof useNetwork>['currentNetwork'], subject: Subject) {
  const load = useCallback(() => fetchLandingSpt(network, subject), [network, subject]);
  return usePolledResource(network + subject, load);
}

export function LandingLifecycle() {
  const { currentNetwork } = useNetwork();
  const [type, setType] = useState<Subject>('Post');
  const post = useSubjectCurve(currentNetwork, 'Post');
  const profile = useSubjectCurve(currentNetwork, 'Profile');
  const quote = usePolledResource('myso-usd', loadUsd, 30000);
  const selected = type === 'Post' ? post : profile;
  const { error, revalidate } = selected;
  const other = type === 'Post' ? 'Profile' : 'Post';
  const fallback = type === 'Post' ? profile : post;
  const data = selected.data ?? fallback.data;
  const displayed = selected.data || !data ? type : other;
  const key = currentNetwork + displayed;
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const showPreview = previewKey === key;
  return (
    <section id="social-proof" className="landing-section scroll-mt-16 border-b border-border px-5 sm:px-8">
      <div className="mx-auto grid max-w-[78rem] items-center gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-16 xl:gap-24">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-primary">Social Proof Tokens</p>
          <h2 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">How tokens launch</h2>
          <p className="mt-5 max-w-md leading-7 text-muted-foreground">
            Each Social Proof Token is tied to a creator’s profile or a single post.
          </p>
          <ol className="mt-6 max-w-md divide-y divide-border">
            {[
              ['Reserve', 'Reservations earn no trading gains. You can withdraw before launch.'],
              ['Launch', 'Hitting the target lets the owner launch. Trading starts only when they do.'],
              ['Trade', 'Price stays flat up to launch supply. Above it, prices rise on a quadratic curve.'],
            ].map(([title, copy], i) => (
              <li key={title} className="flex gap-4 py-4">
                <span className="text-primary">0{i + 1}</span>
                <div>
                  <h3 className="font-bold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{copy}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link href="/trade/spt" className="mt-6 inline-block font-medium text-foreground/80 transition-colors hover:text-primary">
            Explore Social Proof Tokens →
          </Link>
        </div>
        <div className="min-w-0 rounded-3xl border border-foreground/10 bg-foreground/[.035] p-4 sm:p-7 lg:order-first">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs text-muted-foreground">{NETWORK_LABELS[currentNetwork]}</p>
              <h3 className="text-xl font-bold">Token pricing</h3>
            </div>
            <div className="flex rounded-full border border-border p-1">
              {(['Post', 'Profile'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={displayed === k}
                  onClick={() => setType(k)}
                  className="rounded-full px-3 py-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-primary/10 aria-pressed:text-primary"
                >
                  {k}
                </button>
              ))}
            </div>
          </div>
          {data ? (
            <>
              {displayed !== type && (
                <div role="status" className="mt-2 text-xs text-muted-foreground">
                  {error ? (
                    <button className="underline" onClick={revalidate}>{type} unavailable. Retry</button>
                  ) : `Loading ${type}…`} Showing {displayed}
                </div>
              )}
              {data.poolId && (
                <button
                  type="button"
                  className="mt-2 text-sm font-medium text-primary hover:underline"
                  onClick={() => setPreviewKey(showPreview ? null : key)}
                >
                  {showPreview ? 'View live pool' : 'Preview launch stages'}
                </button>
              )}
              <Curve
                quote={quote}
                key={key + (showPreview ? 'preview' : data.poolId)}
                data={showPreview ? data.projection : data}
              />
            </>
          ) : (
            <div role="status" className="grid min-h-48 place-content-center gap-2 text-sm">
              {error ? (
                <>
                  Pool data unavailable
                  <button className="font-bold text-primary" onClick={revalidate}>
                    Retry
                  </button>
                </>
              ) : (
                'Loading pool data…'
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
