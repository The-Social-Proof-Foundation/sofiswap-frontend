'use client';

import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  BellOff,
  CreditCard,
  TrendingUp,
  ChevronRight,
  Layers,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

import { useMySocialAuth } from '@/hooks/useMySocialAuth';
import { useTradingSetupStatus } from '@/hooks/useTradingSetupStatus';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { TokenMark } from './token-mark';
import { useAllTradeFunds, useTradeFunds, type CoinFunds } from '@/hooks/useTradeFunds';
import { useOrderbookMarketTicker } from '@/hooks/useOrderbookMarketTicker';
import { marketDisplayPrice } from '@/lib/orderbook-indexer/ticker';
import {
  tradePoolKeysForNetwork,
  poolTickerForKey,
  spotAssetSymbolDisplay,
  pairLabelForPoolKey,
} from '@/lib/trade/trade-pool-catalog';
import { useNetwork } from '@/lib/network-provider';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { TradeDepositDialog, type DepositDialogMode } from '@/components/trade/trade-deposit-dialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RollingNumber } from '@/components/ui/rolling-number';
import { cn } from '@/lib/utils';
import { useId, useState, type ReactNode } from 'react';

/** Match reference: secondary controls (charcoal in dark). */
/** Hover: a shade darker and a 1px lift; pressing settles it back. Off for reduced motion. */
const tradeNavHoverClass =
  'transition-[transform,background-color,filter] duration-150 ease-out hover:-translate-y-px hover:brightness-95 active:translate-y-0 active:brightness-90 motion-reduce:transform-none dark:hover:brightness-100 dark:active:brightness-100';

const tradeNavWalletSecondaryClass = cn(
  'rounded-xl border border-trade-shell font-semibold shadow-sm',
  'dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-900 dark:active:bg-zinc-950',
  tradeNavHoverClass
);

function FundsAction({
  icon: Icon,
  title,
  subtitle,
  href,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  href?: string;
  onClick: () => void;
}) {
  const className =
    'flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-muted/70 focus-visible:bg-muted';
  const content = (
    <>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-muted">
        <Icon size={17} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{subtitle}</span>
      </span>
      <ChevronRight size={15} className="text-muted-foreground" aria-hidden />
    </>
  );
  return href ? (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer" onClick={onClick}>
      {content}
    </a>
  ) : (
    <button className={className} type="button" onClick={onClick}>
      {content}
    </button>
  );
}

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const unitsByMagnitude = [
  { min: 1000, fmt: new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }) },
  { min: 1, fmt: new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }) },
  { min: 0, fmt: new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 }) },
];
/** Fewer decimals as amounts grow: 10,839.53 MySo, 29.7698 myUSD, 0.00136846 BTC. */
const formatUnits = (amount: number) =>
  unitsByMagnitude.find(({ min }) => Math.abs(amount) >= min)!.fmt.format(amount);

type BalanceRow = { symbol: string; funds: CoinFunds | null | undefined };

/** USD value per coin, from the coin's myUSD market. */
function useCoinPrices() {
  const { currentNetwork } = useNetwork();
  const { markets } = useOrderbookMarketTicker(currentNetwork);
  return (symbol: string) => {
    if (symbol.toUpperCase() === 'MYUSD') return 1;
    const market = markets.find((m) => m.trading_pairs.toUpperCase() === symbol.toUpperCase() + '_MYUSD');
    return market ? marketDisplayPrice(market) : null;
  };
}

/** Per-coin amounts and dollar values, plus wallet, trading and overall totals. */
function useBalanceTotals(rows: BalanceRow[]) {
  const priceOf = useCoinPrices();
  const table = rows.map((row) => {
    const price = priceOf(row.symbol);
    const cells = (['wallet', 'trading'] as const).map((source) => {
      const amount = row.funds?.[source] ?? null;
      return { source, amount, value: amount != null && price != null ? amount * price : null };
    });
    return { symbol: row.symbol, cells };
  });
  const [walletTotal, tradingTotal] = (['wallet', 'trading'] as const).map((source) => {
    const values = table.map((r) => r.cells.find((c) => c.source === source)?.value ?? null);
    return values.every((v) => v != null) ? values.reduce((a, b) => (a ?? 0) + (b ?? 0), 0) : null;
  });
  const total = walletTotal != null && tradingTotal != null ? walletTotal + tradingTotal : null;
  return { table, walletTotal, tradingTotal, total };
}

const WALLET_COLOR = '#6b8f7b';
const TRADING_COLOR = '#5b8def';
/** Any non-zero part gets at least this share of the ring, so a few cents still show. */
const MIN_ARC_SHARE = 0.08;

/**
 * A small two-part ring: wallet share in green, trading-account share in blue, with a clear gap
 * between them. Hovering it shows the dollar breakdown.
 */
function SplitRing({
  wallet,
  trading,
  align = 'end',
}: {
  wallet: number | null;
  trading: number | null;
  align?: 'start' | 'end';
}) {
  const size = 28;
  const stroke = 4;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const w = Math.max(wallet ?? 0, 0);
  const t = Math.max(trading ?? 0, 0);
  const sum = w + t;
  let walletShare = sum > 0 ? w / sum : 0;
  let tradingShare = sum > 0 ? t / sum : 0;
  if (walletShare > 0 && tradingShare > 0) {
    if (tradingShare < MIN_ARC_SHARE) tradingShare = MIN_ARC_SHARE;
    if (walletShare < MIN_ARC_SHARE) walletShare = MIN_ARC_SHARE;
    const norm = walletShare + tradingShare;
    walletShare /= norm;
    tradingShare /= norm;
  }
  const both = walletShare > 0 && tradingShare > 0;
  // Gap at each join, in path length, so the two colors read as separate parts.
  const gap = both ? 3 : 0;
  const arc = (share: number, start: number, color: string) => (
    <circle
      cx={size / 2}
      cy={size / 2}
      r={r}
      fill="none"
      stroke={color}
      strokeWidth={stroke}
      strokeDasharray={`${Math.max(share * c - gap, 0)} ${c}`}
      strokeDashoffset={-(start * c + gap / 2)}
      className="transition-[stroke-dasharray,stroke-dashoffset] duration-500"
    />
  );
  const usd = (v: number | null) => (v == null ? '—' : dollars.format(v));
  const [hoverOpen, setHoverOpen] = useState(false);
  const breakdownId = useId();

  return (
    // A plain positioned card rather than a tooltip portal: it opens on hover (or keyboard focus)
    // only, so a dialog or menu focusing the ring on open never pops it.
    <span
      className="relative shrink-0"
      onPointerEnter={() => setHoverOpen(true)}
      onPointerLeave={() => setHoverOpen(false)}
    >
      <button
        type="button"
        aria-label="Balance breakdown"
        aria-describedby={hoverOpen ? breakdownId : undefined}
        className="block rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setHoverOpen(true); }}
        onBlur={() => setHoverOpen(false)}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
          {sum > 0 ? (
            <>
              {walletShare > 0 && arc(walletShare, 0, WALLET_COLOR)}
              {tradingShare > 0 && arc(tradingShare, walletShare, TRADING_COLOR)}
            </>
          ) : (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke="currentColor"
              strokeWidth={stroke}
              className="text-muted"
            />
          )}
        </svg>
      </button>
      {hoverOpen && (
        <div
          id={breakdownId}
          role="tooltip"
          className={cn(
            'absolute top-full z-50 mt-2 grid grid-cols-2 gap-x-6 whitespace-nowrap rounded-lg border border-trade-shell bg-popover px-3.5 py-3 text-popover-foreground shadow-xl animate-in fade-in-0 duration-100',
            align === 'end' ? 'right-0' : 'left-0'
          )}
        >
          {(
            [
              ['Wallet', wallet, WALLET_COLOR],
              ['Trading', trading, TRADING_COLOR],
            ] as const
          ).map(([label, value, color]) => (
            <div key={label} className="min-w-[5.5rem]">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
                {label}
              </p>
              <p className="mt-1 text-sm font-semibold tabular-nums">{usd(value)}</p>
            </div>
          ))}
        </div>
      )}
    </span>
  );
}

/** "$1,234.56": rolling digits, with the cents muted and lighter. */
function RollingUsd({ value, isLoading }: { value: number | null; isLoading: boolean }) {
  if (value == null) return <span className="text-muted-foreground">{isLoading ? '…' : '—'}</span>;
  const [whole, cents] = dollars.format(value).split('.');
  return (
    <span className="inline-flex items-baseline">
      <RollingNumber value={whole} />
      {cents != null && <RollingNumber value={`.${cents}`} className="font-normal text-muted-foreground" />}
    </span>
  );
}

/** The ring, then the label and total beside it, left-aligned. Hover the ring for the split. */
function BalanceHeadline({
  label,
  walletTotal,
  tradingTotal,
  total,
  isLoading,
  aside,
}: {
  label: string;
  walletTotal: number | null;
  tradingTotal: number | null;
  total: number | null;
  isLoading: boolean;
  /** A control for the right side (the pair picker). The ring then sits beside the value. */
  aside?: ReactNode;
}) {
  const ring = <SplitRing wallet={walletTotal} trading={tradingTotal} align={aside ? 'start' : 'end'} />;
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <div className="mt-1 flex items-center gap-2.5">
          <p className="text-3xl font-semibold tabular-nums">
            <RollingUsd value={total} isLoading={isLoading} />
          </p>
          {aside && ring}
        </div>
      </div>
      {aside ?? ring}
    </div>
  );
}

/** Coin rows for one pair, in their own bordered table. */
function BalanceTable({ table, isLoading }: { table: ReturnType<typeof useBalanceTotals>['table']; isLoading: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-trade-shell bg-muted/25">
      <table aria-label="Asset balances" className="w-full whitespace-nowrap text-right text-sm tabular-nums">
        <thead className="border-b border-trade-shell bg-muted/60 text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="px-3 py-2 text-left font-normal">
              Asset
            </th>
            <th scope="col" className="px-3 py-2 font-normal">
              Wallet
            </th>
            <th scope="col" className="px-3 py-2 font-normal">
              Trading
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-trade-shell">
          {table.map((row) => (
            <tr key={row.symbol} className="transition-colors hover:bg-muted/40">
              <th scope="row" className="px-3 py-2.5 text-left font-medium">
                <span className="flex items-center gap-2">
                  <TokenMark symbol={row.symbol} className="h-5 w-5" />
                  {spotAssetSymbolDisplay(row.symbol)}
                </span>
              </th>
              {row.cells.map(({ source, amount, value }) => (
                <td key={source} className="px-3 py-2.5">
                  <span className={amount === 0 ? 'text-muted-foreground' : undefined}>
                    {amount == null ? (isLoading ? '…' : '—') : formatUnits(amount)}
                  </span>
                  {value != null && value > 0 && (
                    <span className="block text-[11px] text-muted-foreground">
                      {value < 0.01 ? '<$0.01' : dollars.format(value)}
                    </span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Every coin across SofiSwap's pairs, once each: bases first, then the shared quote. */
function useAllCoinKeys() {
  const { currentNetwork } = useNetwork();
  const pools = tradePoolKeysForNetwork(currentNetwork);
  const bases: string[] = [];
  const quotes: string[] = [];
  for (const key of pools) {
    const { base, quote } = poolTickerForKey(currentNetwork, key);
    if (base && !bases.includes(base)) bases.push(base);
    if (quote && quote !== '—' && !quotes.includes(quote)) quotes.push(quote);
  }
  return [...bases, ...quotes.filter((q) => !bases.includes(q))];
}

function TotalBalance({ owner, manager }: { owner?: string | null; manager?: string | null }) {
  const { currentNetwork } = useNetwork();
  const coins = useAllCoinKeys();
  const funds = useAllTradeFunds(currentNetwork, coins, owner, manager, true);
  const totals = useBalanceTotals(coins.map((symbol) => ({ symbol, funds: funds.data?.[symbol] })));
  return <BalanceHeadline label="Total balance" isLoading={funds.isLoading} {...totals} />;
}

function PoolBalances({
  pool,
  owner,
  manager,
  picker,
}: {
  pool: string;
  owner?: string | null;
  manager?: string | null;
  picker?: ReactNode;
}) {
  const { currentNetwork } = useNetwork();
  const funds = useTradeFunds(currentNetwork, pool, owner, manager, true);
  const pair = poolTickerForKey(currentNetwork, pool);
  const { table, ...totals } = useBalanceTotals(
    (['base', 'quote'] as const).map((side) => ({ symbol: pair[side], funds: funds.data?.[side] }))
  );
  return (
    <div className="space-y-4">
      <BalanceHeadline label="Pair balance" isLoading={funds.isLoading} aside={picker} {...totals} />
      <BalanceTable table={table} isLoading={funds.isLoading} />
    </div>
  );
}

/** Pair picker: the base coin's avatar beside the pair, so markets are easy to tell apart. */
function PairOption({ pool }: { pool: string }) {
  const { currentNetwork } = useNetwork();
  const { base, quote } = poolTickerForKey(currentNetwork, pool);
  return (
    <span className="flex items-center gap-2.5">
      <TokenMark symbol={base} className="h-6 w-6 shrink-0" />
      <span className="font-medium">
        {spotAssetSymbolDisplay(base)}
        {quote && quote !== '—' && (
          <span className="font-normal text-muted-foreground"> / {spotAssetSymbolDisplay(quote)}</span>
        )}
      </span>
    </span>
  );
}

/** Pick a pair, see its two coins, and move them in or out of the trading account. */
function LiquidityPoolsDialog({
  open,
  onOpenChange,
  pool,
  onPoolChange,
  owner,
  manager,
  blocked,
  onMove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pool: string;
  onPoolChange: (pool: string) => void;
  owner?: string | null;
  manager?: string | null;
  blocked: string | null;
  onMove: (mode: DepositDialogMode) => void;
}) {
  const { currentNetwork } = useNetwork();
  const pools = tradePoolKeysForNetwork(currentNetwork);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="trade-overlay max-w-[min(calc(100vw-2rem),28rem)] grid-cols-[minmax(0,1fr)] gap-0 rounded-xl border-trade-shell p-0">
        <DialogHeader className="px-5 pb-3 pt-5 text-left">
          <DialogTitle>Liquidity pools</DialogTitle>
          <DialogDescription>Move funds in and out of a trading pair.</DialogDescription>
        </DialogHeader>
        <div className="px-5 pb-4">
          {pool && (
            <PoolBalances
              pool={pool}
              owner={owner}
              manager={manager}
              picker={
                <Select value={pool} onValueChange={onPoolChange}>
                  <SelectTrigger
                    aria-label="Trading pair"
                    className="h-10 w-auto shrink-0 gap-2 rounded-lg border-trade-shell bg-muted/40 pl-2.5 pr-2"
                  >
                    <SelectValue>
                      <PairOption pool={pool} />
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent align="end" className="trade-overlay">
                    {pools.map((key) => (
                      <SelectItem key={key} value={key} className="py-2">
                        <PairOption pool={key} />
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              }
            />
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 px-5 pb-5">
          {(['deposit', 'withdraw'] as const).map((mode) => (
            <Button
              type="button"
              key={mode}
              variant={mode === 'deposit' ? 'default' : 'secondary'}
              disabled={Boolean(blocked)}
              onClick={() => onMove(mode)}
              className="h-10 gap-2 rounded-lg font-semibold"
            >
              {mode === 'deposit' ? <ArrowDownToLine size={15} aria-hidden /> : <ArrowUpRight size={15} aria-hidden />}
              {mode === 'deposit' ? 'Deposit' : 'Withdraw'}
            </Button>
          ))}
          {blocked && <p className="col-span-2 text-center text-xs text-muted-foreground">{blocked}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function TradeNavFundsBar({
  poolName,
  onOpenTradeSearch,
}: {
  poolName?: string;
  onOpenTradeSearch?: () => void;
}) {
  const { currentNetwork } = useNetwork();
  const { isAuthenticated, displayAddress, isLoading: authLoading } = useMySocialAuth();
  const trading = useTradingSetupStatus({
    isAuthenticated,
    displayAddress,
    authLoading,
    network: currentNetwork,
    enabled: isAuthenticated && !authLoading,
  });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<DepositDialogMode>('deposit');

  const [menuOpen, setMenuOpen] = useState(false);
  const [poolsOpen, setPoolsOpen] = useState(false);
  const [selectedPool, setSelectedPool] = useState('');
  const pools = tradePoolKeysForNetwork(currentNetwork);
  const defaultPool = poolName && pools.includes(poolName) ? poolName : (pools[0] ?? '');
  const pool = pools.includes(selectedPool) ? selectedPool : defaultPool;
  const blocked = !pool
    ? 'No market available'
    : trading.error
      ? 'Unable to load trading account. Try again later.'
      : !trading.primaryBalanceManagerId
        ? trading.isLoading
          ? 'Checking account…'
          : 'Complete trading setup first'
        : null;
  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
      <Button
        type="button"
        size="sm"
        aria-label="Deposit"
        onClick={() => {
          setSelectedPool(defaultPool);
          setDialogMode('deposit');
          if (blocked) setPoolsOpen(true);
          else setDialogOpen(true);
        }}
        className={cn(
          'h-9 shrink-0 gap-2 rounded-xl px-3.5 font-semibold shadow-sm md:gap-3',
          'dark:bg-zinc-200 dark:text-zinc-900 dark:hover:bg-zinc-300 dark:active:bg-zinc-400',
          tradeNavHoverClass
        )}
      >
        <ArrowDownToLine className="hidden h-4 w-4 shrink-0 md:block" strokeWidth={2} aria-hidden />
        Deposit
      </Button>

      <Popover
        open={menuOpen}
        onOpenChange={(open) => {
          if (open) {
            setSelectedPool(defaultPool);
            setDialogMode('deposit');
          }
          setMenuOpen(open);
        }}
      >
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-label="Manage funds"
            className={cn(
              'h-9 shrink-0 gap-2 px-2.5 sm:gap-3 sm:px-3 lg:gap-3 lg:px-3.5',
              tradeNavWalletSecondaryClass
            )}
          >
            <Wallet className="h-4 w-4 shrink-0 text-foreground/90" strokeWidth={2} aria-hidden />
            <span className="hidden whitespace-nowrap lg:inline">Manage funds</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={8}
          onOpenAutoFocus={(e) => {
            // Focus would land on the ring and pop its breakdown without a hover.
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus();
          }}
          className={cn(
            'trade-overlay w-[min(calc(100vw-2rem),23rem)] rounded-xl border border-trade-shell bg-popover p-0 shadow-xl',
            'max-h-[var(--radix-popover-content-available-height)] overflow-y-auto'
          )}
        >
          <div className="p-4">
            <TotalBalance owner={displayAddress} manager={trading.primaryBalanceManagerId} />
          </div>
          <div className="divide-y divide-trade-shell border-t border-trade-shell">
            <FundsAction
              icon={CreditCard}
              title="Card or bank"
              subtitle="Add or cash out in your MySocial wallet"
              href="https://www.mysocial.network/wallet"
              onClick={closeMenu}
            />
            <FundsAction
              icon={ArrowLeftRight}
              title="Bridge with Base"
              subtitle="Move USDC between Base and MySocial"
              href="https://www.mysocial.network/bridge"
              onClick={closeMenu}
            />
            <FundsAction
              icon={Layers}
              title="Liquidity pools"
              subtitle="Deposit or withdraw for a trading pair"
              onClick={() => {
                closeMenu();
                setSelectedPool(defaultPool);
                setPoolsOpen(true);
              }}
            />
            {onOpenTradeSearch && (
              <FundsAction
                icon={TrendingUp}
                title="Trade crypto"
                subtitle="Choose a market to buy or sell"
                onClick={() => {
                  closeMenu();
                  onOpenTradeSearch();
                }}
              />
            )}
          </div>
        </PopoverContent>
      </Popover>

      <LiquidityPoolsDialog
        open={poolsOpen}
        onOpenChange={setPoolsOpen}
        pool={pool}
        onPoolChange={setSelectedPool}
        owner={displayAddress}
        manager={trading.primaryBalanceManagerId}
        blocked={blocked}
        onMove={(mode) => {
          setDialogMode(mode);
          setPoolsOpen(false);
          setDialogOpen(true);
        }}
      />

      {pool ? (
        <TradeDepositDialog
          key={JSON.stringify([currentNetwork, displayAddress, pool])}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          poolName={pool}
          mode={dialogMode}
          onComplete={() => {
            void trading.refresh();
          }}
        />
      ) : null}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            className={cn('h-9 w-9 shrink-0', tradeNavWalletSecondaryClass)}
            aria-label="Notifications"
          >
            <Bell className="h-[18px] w-[18px] text-foreground/90" strokeWidth={1.75} aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={8}
          className={cn(
            'trade-overlay w-[min(calc(100vw-2rem),20rem)] rounded-xl border border-trade-shell bg-popover p-0 shadow-xl',
            'max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto'
          )}
        >
          <div role="status" className="flex flex-col items-center justify-center gap-2.5 px-4 py-14 text-center">
            <BellOff className="h-6 w-6 text-muted-foreground" strokeWidth={1.5} aria-hidden />
            <p className="text-sm text-muted-foreground">No notifications yet</p>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
