/**
 * Shared Tailwind class groups for `/trade` chrome — rails, SPT surfaces, route empty states.
 * Prefer these over copying long strings so borders, radii, and dark-mode tweaks stay consistent.
 */

import { cn } from '@/lib/utils';

/** Buy/sell + Exchange/SPT-style segment control: bordered inset track (see TradeTopNav, workspace rail). */
export const tradeRailSegmentListClass = cn(
  'grid grid-cols-2 grid-rows-1 items-stretch gap-0 overflow-hidden rounded-xl border border-trade-shell bg-muted/70 p-1 shadow-inner',
  'dark:bg-muted/40 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
);

/** Soft segment track inside SPT panels (no outer border — avoids border-on-border). */
export const tradeSptSwapSegmentShellClass = cn(
  'grid grid-rows-1 items-stretch gap-0 overflow-hidden rounded-xl bg-muted/45 p-1',
  'dark:bg-muted/25'
);

/**
 * Default SPT panels: mint-forward gradient + soft top highlight for depth (brand primary).
 */
const tradeSptSurfaceBase = cn(
  'rounded-2xl border border-trade-shell',
  'bg-gradient-to-br from-primary/[0.09] via-muted/30 to-muted/16',
  'shadow-[inset_0_1px_0_0_rgba(255,255,255,0.07)]',
  'dark:from-primary/[0.11] dark:via-muted/14 dark:to-muted/7',
  'dark:shadow-[inset_0_1px_0_0_rgba(154,225,157,0.07)]'
);

/** Default SPT content blocks (stats, about, tables, chart shell). */
export const tradeSptRoundedPanelClass = cn(tradeSptSurfaceBase, 'p-4 sm:p-5');

/**
 * Same shell as {@link tradeSptRoundedPanelClass} but no padding — use with a padded header + full-bleed table.
 */
export const tradeSptRoundedPanelShellClass = cn(tradeSptSurfaceBase, 'overflow-hidden');

/**
 * Reserve column: slightly stronger primary wash so it reads apart from the swap card.
 */
export const tradeSptTallCardReserveClass = cn(
  'flex h-full min-h-0 flex-col gap-4 p-4 md:p-5',
  'rounded-2xl border border-trade-shell',
  'bg-gradient-to-br from-primary/[0.13] via-muted/26 to-muted/12',
  'shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]',
  'dark:from-primary/[0.15] dark:via-muted/12 dark:to-muted/6',
  'dark:shadow-[inset_0_1px_0_0_rgba(154,225,157,0.09)]'
);

/**
 * Swap column: warm secondary-foreground tint (pairs with mint reserve for clear separation).
 */
export const tradeSptTallCardSwapClass = cn(
  'flex h-full min-h-0 flex-col gap-4 p-4 md:p-5',
  'rounded-2xl border border-trade-shell',
  'bg-gradient-to-br from-secondary-foreground/[0.11] via-muted/26 to-muted/12',
  'shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]',
  'dark:from-secondary-foreground/[0.13] dark:via-muted/12 dark:to-muted/6',
  'dark:shadow-[inset_0_1px_0_0_rgba(166,138,100,0.10)]'
);

/** @deprecated Prefer tradeSptTallCardReserveClass or tradeSptTallCardSwapClass. */
export const tradeSptTallCardClass = tradeSptTallCardReserveClass;

/** Compact centered aside when swap/reserve is unavailable. */
export const tradeSptEmptyAsideClass = cn(tradeSptSurfaceBase, 'p-5 text-center');

/**
 * Table region inside an SPT panel — no border; outer card supplies the only frame.
 */
export const tradeSptTableWellClass = cn('min-w-0 overflow-x-auto');

/**
 * Centered empty / loading shells for full-width trade routes (e.g. SPT gate states).
 * Add `gap-2` or `gap-3` for spacing between title and body copy.
 */
export const tradeWorkspaceRouteEmptyRootClass =
  'flex min-h-[40vh] flex-col items-center justify-center px-6 py-12 text-center font-satoshi';

export const tradeWorkspaceRouteLoadingClass =
  'flex min-h-[40vh] items-center justify-center px-6 font-satoshi text-sm text-muted-foreground';

/**
 * Tape colors for the exchange. Semantic `destructive` is too dark to read as text on the
 * charcoal shell, and stock emerald/rose sit outside the mint brand.
 */
export const tradeUpTextClass = 'text-[#3d6b48] dark:text-[#9AE19D]';
export const tradeDownTextClass = 'text-[#DC2626] dark:text-[#f07167]';
export const tradeActionClass =
  'gap-2 transition-[background-color,color,box-shadow,transform] duration-150 ease-out enabled:shadow-sm enabled:hover:shadow-md enabled:active:shadow-inner motion-safe:enabled:hover:-translate-y-px motion-safe:enabled:active:translate-y-px motion-reduce:transition-none';
export const tradeUpFillClass =
  'bg-[#3d6b48] text-[#f3faf4] hover:bg-[#43764f] active:bg-[#30563a] focus-visible:ring-[#3d6b48] dark:bg-[#9AE19D] dark:text-[#1c2820] dark:hover:bg-[#ade9b0] dark:active:bg-[#80cc86] dark:focus-visible:ring-[#9AE19D]';
export const tradeDownFillClass =
  'bg-[#c42d2d] text-white hover:bg-[#d13232] active:bg-[#a52323] focus-visible:ring-[#c42d2d] dark:bg-[#f07167] dark:text-[#2a1210] dark:hover:bg-[#f58b83] dark:active:bg-[#df6157] dark:focus-visible:ring-[#f07167]';
export const tradeUpDepthClass = 'bg-[#3d6b48]/12 dark:bg-[#9AE19D]/16';
export const tradeDownDepthClass = 'bg-[#DC2626]/10 dark:bg-[#f07167]/16';

/** Chart plot: the deepest well, so the candles sit behind the rails. */
export const tradeChartWellClass = 'bg-[#d5dbd8] dark:bg-[#1a1d1c]';
/** Order book and the activity band: one step under the page, above the chart. */
export const tradeRailWellClass = 'bg-[#e3e7e5] dark:bg-[#232725]';

export const tradePanelTabsClass = 'bg-[#f4f6f5] dark:bg-[#2d3330]';
export const tradeColumnHeaderClass =
  'bg-[#d6ded9] dark:bg-[#191e1c] text-[11px] leading-4 font-medium text-[#435049] dark:text-[#bdc9c2] shadow-[inset_0_-1px_0_var(--trade-shell-border)]';
export const tradeTableHeadClass = `sticky top-0 z-10 ${tradeColumnHeaderClass}`;
